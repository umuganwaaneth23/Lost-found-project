const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const { comparePasswordHash, createToken, hashPassword, verifyToken } = require('./auth');
const { calculateMatchScore } = require('./matching');
const { createCloudinaryImageStore } = require('./storage');
const { isValidEmail, itemFieldsValid, validateRequired } = require('./validation');

const IMAGE_LIMIT = 5 * 1024 * 1024;
const TOKEN_LIFETIME_SECONDS = 86400;
const ADMIN_STAT_TABLES = ['users', 'items', 'matches', 'notifications', 'activity_logs', 'admin_actions'];

function jsonResponse(res, status, body) {
  return res.status(status).json(body);
}

function apiNotFound(res) {
  return jsonResponse(res, 404, { success: false, message: 'API endpoint not found.' });
}

function inputJson(req) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return {};
  return req.body;
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function detectImageMime(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function getBearerToken(header = '') {
  const normalized = String(header).replace(/^(?:Bearer\s+)+/i, 'Bearer ');
  const match = normalized.match(/^Bearer\s+(.+)$/i);
  return match ? match[1] : null;
}

function createAuthenticationMiddleware(pool, secret) {
  return asyncHandler(async (req, res, next) => {
    const token = getBearerToken(req.get('Authorization'));
    const claims = token ? verifyToken(token, secret) : null;
    if (!claims) {
      return jsonResponse(res, 401, {
        success: false,
        message: 'Authentication required or token invalid.',
      });
    }

    const [users] = await pool.execute('SELECT * FROM users WHERE user_id = ?', [Number(claims.sub)]);
    const user = users[0];
    if (!user || user.account_status === 'SUSPENDED') {
      return jsonResponse(res, 401, {
        success: false,
        message: 'Authentication required or token invalid.',
      });
    }

    req.user = user;
    return next();
  });
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return jsonResponse(res, 403, {
        success: false,
        message: 'You are not authorized to perform this action.',
      });
    }
    return next();
  };
}

function requireActive(req, res, next) {
  if (req.user.account_status !== 'ACTIVE') {
    return jsonResponse(res, 403, {
      success: false,
      message: 'This account is not active.',
    });
  }
  return next();
}

async function logActivity(pool, userId, action, description) {
  await pool.execute(
    'INSERT INTO activity_logs (user_id, action, description) VALUES (?, ?, ?)',
    [userId, action, description],
  );
}

async function notify(pool, userId, title, message) {
  await pool.execute(
    'INSERT INTO notifications (user_id, title, message) VALUES (?, ?, ?)',
    [userId, title, message],
  );
}

async function createPossibleMatches(pool, item) {
  const opposite = item.report_type === 'LOST' ? 'FOUND' : 'LOST';
  const [others] = await pool.execute(
    "SELECT * FROM items WHERE report_type = ? AND status IN ('OPEN', 'MATCHED')",
    [opposite],
  );

  for (const other of others) {
    const lost = item.report_type === 'LOST' ? item : other;
    const found = item.report_type === 'FOUND' ? item : other;
    const score = calculateMatchScore(lost, found);
    if (score < 60) continue;

    const [insertedMatches] = await pool.execute(
      'INSERT INTO matches (lost_item_id, found_item_id, match_score) VALUES (?, ?, ?) ON CONFLICT (lost_item_id, found_item_id) DO NOTHING RETURNING match_id',
      [Number(lost.item_id), Number(found.item_id), score],
    );
    if (insertedMatches.length > 0) {
      await notify(
        pool,
        Number(lost.user_id),
        'Possible match found',
        'A found report may match your lost item. Review the match for confirmation.',
      );
      await pool.execute(
        "UPDATE items SET status = 'MATCHED', updated_at = CURRENT_TIMESTAMP WHERE item_id IN (?, ?)",
        [Number(lost.item_id), Number(found.item_id)],
      );
    }
  }
}

function createItemHandlers(pool) {
  async function createReport(req, res, reportType, message, action) {
    const input = inputJson(req);
    const error = itemFieldsValid(input);
    if (error) return jsonResponse(res, 422, { success: false, message: error });

    const [result] = await pool.execute(
      "INSERT INTO items (user_id, item_name, category, report_type, description, location, item_date, image_path, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'OPEN') RETURNING item_id",
      [
        Number(req.user.user_id),
        String(input.item_name).trim(),
        String(input.category).trim(),
        reportType,
        String(input.description).trim(),
        String(input.location).trim(),
        input.item_date,
        input.image_path === undefined || input.image_path === null ? null : String(input.image_path),
      ],
    );
    const itemId = Number(result[0].item_id);
    const [items] = await pool.execute('SELECT * FROM items WHERE item_id = ?', [itemId]);
    if (items[0]) await createPossibleMatches(pool, items[0]);
    await logActivity(pool, Number(req.user.user_id), action, `Reported ${reportType.toLowerCase()} item ${itemId}.`);

    return jsonResponse(res, 201, {
      success: true,
      message,
      data: { item_id: itemId, report_type: reportType, status: 'OPEN' },
    });
  }

  async function itemByOwner(req, reportType) {
    if (!/^\d+$/.test(req.params.id)) return null;
    const [items] = await pool.execute(
      'SELECT * FROM items WHERE item_id = ? AND user_id = ? AND report_type = ?',
      [Number(req.params.id), Number(req.user.user_id), reportType],
    );
    return items[0] || null;
  }

  return { createReport, itemByOwner };
}

function createBaseApp(options = {}) {
  const publicDir = path.resolve(__dirname, '..', 'public');
  const allowedOrigins = new Set(
    String(options.corsOrigin || process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:4000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  const app = express();

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    });
    const origin = req.get('Origin');
    if (allowedOrigins.has('*')) {
      res.set('Access-Control-Allow-Origin', '*');
    } else if (origin && allowedOrigins.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.vary('Origin');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  });
  app.use(express.json({ limit: '8mb' }));
  app.use((error, req, res, next) => {
    if (error && error.type === 'entity.parse.failed') {
      req.body = {};
      return next();
    }
    return next(error);
  });

  app.get(['/', '/backend'], (req, res) => res.type('text').send('===BACKEND IS RUNNING======'));
  app.get(['/swagger', '/documentation'], (req, res) => res.redirect('/documentation/swagger.html'));
  app.use(express.static(publicDir));
  app.get('/api', (req, res) => res.json({
    success: true,
    service: 'ClaimBack Lost and Found API',
    api_base: '/api',
    health: '/api/health',
    documentation: '/documentation/swagger.html',
  }));
  return app;
}

function createApp(options = {}) {
  const pool = options.pool;
  if (!pool || typeof pool.execute !== 'function') {
    throw new TypeError('createApp requires a database adapter with an execute method.');
  }
  const appEnv = options.appEnv || process.env.APP_ENV || 'local';
  const registrationEnabled = options.registrationEnabled === undefined
    ? process.env.REGISTRATION_ENABLED !== 'false'
    : options.registrationEnabled;
  const secret = options.secret || process.env.APP_SECRET;
  if (!secret && appEnv === 'production') {
    throw new Error('APP_SECRET must be set when APP_ENV is production.');
  }
  const tokenSecret = secret || 'change-me';
  const uploadsDir = options.uploadsDir || path.resolve(__dirname, '..', 'uploads');
  const cloudinaryStore = options.cloudinaryStore === undefined
    ? createCloudinaryImageStore(process.env)
    : options.cloudinaryStore;
  const app = createBaseApp(options);
  const api = express.Router();
  const authenticate = createAuthenticationMiddleware(pool, tokenSecret);
  const { createReport, itemByOwner } = createItemHandlers(pool);
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: IMAGE_LIMIT } });

  app.use('/api/uploads', express.static(uploadsDir));

  api.get('/health', asyncHandler(async (req, res) => {
    await pool.query('SELECT 1');
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');
    return res.json({
      success: true,
      status: 'operational',
      service: 'ClaimBack API',
      database: 'connected',
      timestamp,
    });
  }));

  api.post('/auth/register', asyncHandler(async (req, res) => {
    if (!registrationEnabled) {
      return jsonResponse(res, 503, {
        success: false,
        message: 'Registration is temporarily disabled.',
      });
    }
    const input = inputJson(req);
    const requiredError = validateRequired(input, ['full_name', 'email', 'phone', 'password', 'role']);
    if (requiredError) return jsonResponse(res, 422, { success: false, message: requiredError });
    if (!['FINDER', 'NORMAL_USER'].includes(input.role)) {
      return jsonResponse(res, 422, {
        success: false,
        message: 'Public registration allows FINDER or NORMAL_USER only.',
      });
    }
    const email = String(input.email).trim().toLowerCase();
    if (!isValidEmail(email)) {
      return jsonResponse(res, 422, { success: false, message: 'A valid email address is required.' });
    }
    if (Buffer.byteLength(String(input.password), 'utf8') < 8) {
      return jsonResponse(res, 422, { success: false, message: 'Password must be at least 8 characters.' });
    }

    const [existing] = await pool.execute('SELECT 1 FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return jsonResponse(res, 409, { success: false, message: 'Email is already registered.' });
    }

    const status = input.role === 'FINDER' ? 'PENDING' : 'ACTIVE';
    const passwordHash = await hashPassword(String(input.password));
    const [result] = await pool.execute(
      'INSERT INTO users (full_name, email, phone, password, role, account_status) VALUES (?, ?, ?, ?, ?, ?) RETURNING user_id',
      [String(input.full_name).trim(), email, String(input.phone).trim(), passwordHash, input.role, status],
    );
    const userId = Number(result[0].user_id);
    await logActivity(pool, userId, 'USER_REGISTERED', `Registered as ${input.role}.`);

    return jsonResponse(res, 201, {
      success: true,
      message: status === 'PENDING'
        ? 'Registration successful. Waiting for administrator approval.'
        : 'Account created successfully.',
      data: { user_id: userId, role: input.role, account_status: status },
    });
  }));

  api.post('/auth/login', asyncHandler(async (req, res) => {
    const input = inputJson(req);
    const requiredError = validateRequired(input, ['email', 'password']);
    if (requiredError) return jsonResponse(res, 422, { success: false, message: requiredError });
    const email = String(input.email).trim().toLowerCase();
    const [users] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
    const user = users[0];
    if (!user || !(await comparePasswordHash(String(input.password), String(user.password)))) {
      return jsonResponse(res, 401, { success: false, message: 'Invalid email or password.' });
    }
    if (user.account_status === 'PENDING') {
      return jsonResponse(res, 403, { success: false, message: 'Your account is waiting for administrator approval.' });
    }
    if (user.account_status === 'REJECTED') {
      return jsonResponse(res, 403, { success: false, message: 'Your registration was rejected.' });
    }
    if (user.account_status === 'SUSPENDED') {
      return jsonResponse(res, 403, { success: false, message: 'Your account is suspended.' });
    }

    await logActivity(pool, Number(user.user_id), 'USER_LOGIN', 'Logged in successfully.');
    return res.json({
      success: true,
      message: 'Login successful.',
      data: {
        token: createToken(user, tokenSecret),
        token_type: 'Bearer',
        expires_in: TOKEN_LIFETIME_SECONDS,
        user: {
          user_id: user.user_id,
          full_name: user.full_name,
          email: user.email,
          role: user.role,
          account_status: user.account_status,
        },
      },
    });
  }));

  api.use(authenticate);
  api.post('/auth/logout', (req, res) => jsonResponse(res, 200, {
    success: true,
    message: 'Logout successful. Discard the bearer token.',
  }));
  api.get('/auth/profile', (req, res) => res.json({
    success: true,
    data: {
      user_id: req.user.user_id,
      full_name: req.user.full_name,
      email: req.user.email,
      phone: req.user.phone,
      role: req.user.role,
      account_status: req.user.account_status,
    },
  }));
  api.put('/auth/profile', asyncHandler(async (req, res) => {
    const input = inputJson(req);
    const error = validateRequired(input, ['full_name', 'phone']);
    if (error) return jsonResponse(res, 422, { success: false, message: error });
    await pool.execute(
      'UPDATE users SET full_name = ?, phone = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?',
      [String(input.full_name).trim(), String(input.phone).trim(), Number(req.user.user_id)],
    );
    await logActivity(pool, Number(req.user.user_id), 'PROFILE_UPDATED', 'Updated profile information.');
    return jsonResponse(res, 200, { success: true, message: 'Profile updated successfully.' });
  }));

  api.post('/uploads/image', requireActive, upload.single('image'), asyncHandler(async (req, res) => {
    if (!req.file) {
      return jsonResponse(res, 422, { success: false, message: 'An image file is required.' });
    }
    const mime = detectImageMime(req.file.buffer);
    const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
    if (!extensions[mime]) {
      return jsonResponse(res, 422, {
        success: false,
        message: 'Only JPEG, PNG and WebP images are allowed.',
      });
    }

    const filename = `${crypto.randomBytes(16).toString('hex')}.${extensions[mime]}`;
    let imagePath;
    try {
      if (cloudinaryStore) {
        imagePath = await cloudinaryStore(req.file.buffer);
      } else if (process.env.VERCEL) {
        return jsonResponse(res, 503, {
          success: false,
          message: 'Photo uploads are unavailable. You can submit the report without a photo.',
        });
      } else {
        await fs.mkdir(uploadsDir, { recursive: true });
        await fs.writeFile(path.join(uploadsDir, filename), req.file.buffer, { flag: 'wx', mode: 0o640 });
        imagePath = `/api/uploads/${filename}`;
      }
    } catch (error) {
      process.stderr.write(`Image storage failed: ${error.message}\n`);
      return jsonResponse(res, 500, { success: false, message: 'The image could not be stored.' });
    }
    await logActivity(pool, Number(req.user.user_id), 'IMAGE_UPLOADED', 'Uploaded an item image.');

    return jsonResponse(res, 201, {
      success: true,
      message: 'Image uploaded successfully.',
      data: { image_path: imagePath },
    });
  }));

  api.use('/admin', requireRole('ADMIN'), requireActive);
  api.get('/admin/dashboard', asyncHandler(async (req, res) => {
    const data = {};
    for (const table of ADMIN_STAT_TABLES) {
      const [rows] = await pool.query(`SELECT COUNT(*) AS count FROM ${table}`);
      data[table] = Number(rows[0].count);
    }
    return res.json({ success: true, data });
  }));
  api.get('/admin/users', asyncHandler(async (req, res) => {
    const [users] = await pool.query(
      'SELECT user_id, full_name, email, phone, role, account_status, created_at, updated_at FROM users ORDER BY created_at DESC',
    );
    return res.json({ success: true, users });
  }));
  api.get('/admin/finders/pending', asyncHandler(async (req, res) => {
    const [finders] = await pool.query(
      "SELECT user_id, full_name, email, phone, created_at FROM users WHERE role = 'FINDER' AND account_status = 'PENDING' ORDER BY created_at DESC",
    );
    return res.json({ success: true, finders });
  }));

  async function decideFinder(req, res, status) {
    if (!/^\d+$/.test(req.params.id)) return apiNotFound(res);
    const id = Number(req.params.id);
    const [finders] = await pool.execute(
      "SELECT * FROM users WHERE user_id = ? AND role = 'FINDER'",
      [id],
    );
    if (!finders[0]) return jsonResponse(res, 404, { success: false, message: 'Finder account not found.' });

    const reason = inputJson(req).reason;
    await pool.execute('UPDATE users SET account_status = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?', [status, id]);
    await pool.execute(
      'INSERT INTO admin_actions (admin_id, target_user_id, action_type, reason) VALUES (?, ?, ?, ?)',
      [
        Number(req.user.user_id),
        id,
        status === 'ACTIVE' ? 'APPROVE_FINDER' : 'REJECT_FINDER',
        reason === undefined ? 'Administrator decision' : String(reason).trim(),
      ],
    );
    await notify(
      pool,
      id,
      `Finder registration ${status}`,
      status === 'ACTIVE'
        ? 'Your Finder account has been approved.'
        : 'Your Finder registration was rejected.',
    );
    await logActivity(pool, Number(req.user.user_id), 'FINDER_DECISION', `Set Finder ${id} status to ${status}.`);
    return jsonResponse(res, 200, {
      success: true,
      message: `Finder account ${status === 'ACTIVE' ? 'approved' : 'rejected'} successfully.`,
      data: { user_id: id, account_status: status },
    });
  }
  api.patch('/admin/finders/:id/approve', asyncHandler((req, res) => decideFinder(req, res, 'ACTIVE')));
  api.patch('/admin/finders/:id/reject', asyncHandler((req, res) => decideFinder(req, res, 'REJECTED')));

  api.patch('/admin/users/:id/status', asyncHandler(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return apiNotFound(res);
    const input = inputJson(req);
    if (!['ACTIVE', 'SUSPENDED', 'REJECTED'].includes(input.status)) {
      return jsonResponse(res, 422, { success: false, message: 'Status must be ACTIVE, SUSPENDED or REJECTED.' });
    }
    const id = Number(req.params.id);
    await pool.execute('UPDATE users SET account_status = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?', [input.status, id]);
    await logActivity(
      pool,
      Number(req.user.user_id),
      'USER_STATUS_CHANGED',
      `Changed user ${id} status to ${input.status}.`,
    );
    return jsonResponse(res, 200, {
      success: true,
      message: 'User status updated.',
      data: { user_id: id, account_status: input.status },
    });
  }));

  api.get('/admin/items', asyncHandler(async (req, res) => {
    const [items] = await pool.query(
      'SELECT i.*, u.full_name, u.email FROM items i JOIN users u ON u.user_id = i.user_id ORDER BY i.created_at DESC',
    );
    return res.json({ success: true, items });
  }));
  api.delete('/admin/items/:id', asyncHandler(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return apiNotFound(res);
    await pool.execute("UPDATE items SET status = 'CLOSED', updated_at = CURRENT_TIMESTAMP WHERE item_id = ?", [Number(req.params.id)]);
    await logActivity(
      pool,
      Number(req.user.user_id),
      'ITEM_REMOVED',
      `Closed inappropriate item ${req.params.id}.`,
    );
    return jsonResponse(res, 200, { success: true, message: 'Report removed successfully.' });
  }));

  api.get('/admin/matches', asyncHandler(async (req, res) => {
    const [matches] = await pool.query(
      'SELECT ma.*, l.item_name AS lost_item_name, f.item_name AS found_item_name FROM matches ma JOIN items l ON l.item_id = ma.lost_item_id JOIN items f ON f.item_id = ma.found_item_id ORDER BY ma.created_at DESC',
    );
    return res.json({ success: true, matches });
  }));
  api.patch('/admin/matches/:id/review', asyncHandler(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return apiNotFound(res);
    const input = inputJson(req);
    if (!['REVIEWED', 'APPROVED', 'REJECTED'].includes(input.status)) {
      return jsonResponse(res, 422, { success: false, message: 'Status must be REVIEWED, APPROVED or REJECTED.' });
    }
    const id = Number(req.params.id);
    await pool.execute('UPDATE matches SET admin_status = ?, updated_at = CURRENT_TIMESTAMP WHERE match_id = ?', [input.status, id]);
    await logActivity(
      pool,
      Number(req.user.user_id),
      'MATCH_REVIEWED',
      `Reviewed match ${id} as ${input.status}.`,
    );
    return jsonResponse(res, 200, {
      success: true,
      message: 'Match reviewed successfully.',
      data: { match_id: id, admin_status: input.status },
    });
  }));
  api.get('/admin/activity-logs', asyncHandler(async (req, res) => {
    const [logs] = await pool.query(
      'SELECT l.*, u.full_name FROM activity_logs l LEFT JOIN users u ON u.user_id = l.user_id ORDER BY l.created_at DESC LIMIT 500',
    );
    return res.json({ success: true, logs });
  }));
  api.get('/admin/reports', asyncHandler(async (req, res) => {
    const queries = {
      pending_finders: "SELECT COUNT(*) AS count FROM users WHERE role = 'FINDER' AND account_status = 'PENDING'",
      open_lost_items: "SELECT COUNT(*) AS count FROM items WHERE report_type = 'LOST' AND status = 'OPEN'",
      open_found_items: "SELECT COUNT(*) AS count FROM items WHERE report_type = 'FOUND' AND status = 'OPEN'",
      confirmed_matches: "SELECT COUNT(*) AS count FROM matches WHERE finder_response = 'CONFIRMED'",
    };
    const data = {};
    for (const [key, sql] of Object.entries(queries)) {
      const [rows] = await pool.query(sql);
      data[key] = Number(rows[0].count);
    }
    return res.json({ success: true, data });
  }));
  api.get('/admin/actions', asyncHandler(async (req, res) => {
    const [actions] = await pool.query(
      'SELECT a.*, u.full_name AS admin_name FROM admin_actions a JOIN users u ON u.user_id = a.admin_id ORDER BY a.created_at DESC',
    );
    return res.json({ success: true, actions });
  }));

  api.use('/finder', requireRole('FINDER'), requireActive);
  api.get('/finder/lost-items', asyncHandler(async (req, res) => {
    const [items] = await pool.execute(
      "SELECT * FROM items WHERE report_type = 'LOST' AND user_id = ?",
      [Number(req.user.user_id)],
    );
    return res.json({ success: true, items });
  }));
  api.post('/finder/lost-items', asyncHandler((req, res) => createReport(
    req,
    res,
    'LOST',
    'Lost item reported successfully.',
    'LOST_ITEM_REPORTED',
  )));
  api.get('/finder/lost-items/:id', asyncHandler(async (req, res) => {
    const item = await itemByOwner(req, 'LOST');
    if (!item) return jsonResponse(res, 404, { success: false, message: 'Lost-item report not found.' });
    return res.json({ success: true, data: item });
  }));
  api.put('/finder/lost-items/:id', asyncHandler(async (req, res) => {
    const item = await itemByOwner(req, 'LOST');
    if (!item) return jsonResponse(res, 404, { success: false, message: 'Lost-item report not found.' });
    const input = inputJson(req);
    const error = itemFieldsValid(input);
    if (error) return jsonResponse(res, 422, { success: false, message: error });
    await pool.execute(
      'UPDATE items SET item_name = ?, category = ?, description = ?, location = ?, item_date = ?, updated_at = CURRENT_TIMESTAMP WHERE item_id = ?',
      [
        String(input.item_name).trim(),
        String(input.category).trim(),
        String(input.description).trim(),
        String(input.location).trim(),
        input.item_date,
        Number(item.item_id),
      ],
    );
    return jsonResponse(res, 200, { success: true, message: 'Lost-item report updated successfully.' });
  }));
  api.delete('/finder/lost-items/:id', asyncHandler(async (req, res) => {
    const item = await itemByOwner(req, 'LOST');
    if (!item) return jsonResponse(res, 404, { success: false, message: 'Lost-item report not found.' });
    await pool.execute('DELETE FROM items WHERE item_id = ?', [Number(item.item_id)]);
    return jsonResponse(res, 200, { success: true, message: 'Lost-item report deleted successfully.' });
  }));

  api.get('/finder/matches', asyncHandler(async (req, res) => {
    const [matches] = await pool.execute(
      'SELECT ma.match_id, ma.match_score, ma.finder_response, ma.admin_status, l.item_name AS lost_item_name, f.item_name AS found_item_name, f.location FROM matches ma JOIN items l ON l.item_id = ma.lost_item_id JOIN items f ON f.item_id = ma.found_item_id WHERE l.user_id = ? ORDER BY ma.created_at DESC',
      [Number(req.user.user_id)],
    );
    return res.json({ success: true, matches });
  }));
  api.get('/finder/matches/:id', asyncHandler(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return jsonResponse(res, 404, { success: false, message: 'Match not found.' });
    const [matches] = await pool.execute(
      'SELECT ma.*, l.item_name AS lost_item_name, l.description AS lost_description, l.location AS lost_location, l.item_date AS lost_date, f.item_name AS found_item_name, f.category AS found_category, f.description AS found_description, f.location AS found_location, f.item_date AS found_date, f.image_path FROM matches ma JOIN items l ON l.item_id = ma.lost_item_id JOIN items f ON f.item_id = ma.found_item_id WHERE ma.match_id = ? AND l.user_id = ?',
      [Number(req.params.id), Number(req.user.user_id)],
    );
    if (!matches[0]) return jsonResponse(res, 404, { success: false, message: 'Match not found.' });
    return res.json({ success: true, data: matches[0] });
  }));
  api.patch('/finder/matches/:id/response', asyncHandler(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return jsonResponse(res, 404, { success: false, message: 'Match not found.' });
    const input = inputJson(req);
    if (!['CONFIRMED', 'REJECTED'].includes(input.response)) {
      return jsonResponse(res, 422, { success: false, message: 'Response must be CONFIRMED or REJECTED.' });
    }
    const [matches] = await pool.execute(
      'SELECT ma.* FROM matches ma JOIN items l ON l.item_id = ma.lost_item_id WHERE ma.match_id = ? AND l.user_id = ?',
      [Number(req.params.id), Number(req.user.user_id)],
    );
    const match = matches[0];
    if (!match) return jsonResponse(res, 404, { success: false, message: 'Match not found.' });
    await pool.execute(
      'UPDATE matches SET finder_response = ?, updated_at = CURRENT_TIMESTAMP WHERE match_id = ?',
      [input.response, Number(req.params.id)],
    );
    await pool.execute(
      'UPDATE items SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE item_id = ?',
      [input.response === 'CONFIRMED' ? 'CONFIRMED' : 'OPEN', Number(match.lost_item_id)],
    );
    await logActivity(
      pool,
      Number(req.user.user_id),
      'MATCH_RESPONSE',
      `Match ${req.params.id} ${input.response}.`,
    );
    await notify(
      pool,
      Number(req.user.user_id),
      'Match confirmation received',
      input.response === 'CONFIRMED'
        ? 'Your match confirmation has been submitted.'
        : 'You rejected the suggested match.',
    );
    return jsonResponse(res, 200, {
      success: true,
      message: 'Your match response has been submitted.',
      data: { match_id: Number(req.params.id), finder_response: input.response },
    });
  }));

  api.use('/user', requireRole('NORMAL_USER'), requireActive);
  api.get('/user/found-items', asyncHandler(async (req, res) => {
    const [items] = await pool.execute(
      "SELECT * FROM items WHERE report_type = 'FOUND' AND user_id = ?",
      [Number(req.user.user_id)],
    );
    return res.json({ success: true, items });
  }));
  api.post('/user/found-items', asyncHandler((req, res) => createReport(
    req,
    res,
    'FOUND',
    'Found item reported successfully.',
    'FOUND_ITEM_REPORTED',
  )));
  api.get('/user/found-items/:id', asyncHandler(async (req, res) => {
    const item = await itemByOwner(req, 'FOUND');
    if (!item) return jsonResponse(res, 404, { success: false, message: 'Found-item report not found.' });
    return res.json({ success: true, data: item });
  }));
  api.put('/user/found-items/:id', asyncHandler(async (req, res) => {
    const item = await itemByOwner(req, 'FOUND');
    if (!item) return jsonResponse(res, 404, { success: false, message: 'Found-item report not found.' });
    const input = inputJson(req);
    const error = itemFieldsValid(input);
    if (error) return jsonResponse(res, 422, { success: false, message: error });
    await pool.execute(
      'UPDATE items SET item_name = ?, category = ?, description = ?, location = ?, item_date = ?, updated_at = CURRENT_TIMESTAMP WHERE item_id = ?',
      [
        String(input.item_name).trim(),
        String(input.category).trim(),
        String(input.description).trim(),
        String(input.location).trim(),
        input.item_date,
        Number(item.item_id),
      ],
    );
    return jsonResponse(res, 200, { success: true, message: 'Found-item report updated successfully.' });
  }));
  api.delete('/user/found-items/:id', asyncHandler(async (req, res) => {
    const item = await itemByOwner(req, 'FOUND');
    if (!item) return jsonResponse(res, 404, { success: false, message: 'Found-item report not found.' });
    await pool.execute('DELETE FROM items WHERE item_id = ?', [Number(item.item_id)]);
    return jsonResponse(res, 200, { success: true, message: 'Found-item report deleted successfully.' });
  }));

  api.get('/notifications', asyncHandler(async (req, res) => {
    const [notifications] = await pool.execute(
      'SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC',
      [Number(req.user.user_id)],
    );
    return res.json({ success: true, notifications });
  }));
  api.patch('/notifications/:id/read', asyncHandler(async (req, res) => {
    if (!/^\d+$/.test(req.params.id)) return apiNotFound(res);
    await pool.execute(
      'UPDATE notifications SET is_read = TRUE WHERE notification_id = ? AND user_id = ?',
      [Number(req.params.id), Number(req.user.user_id)],
    );
    return jsonResponse(res, 200, { success: true, message: 'Notification marked as read.' });
  }));
  api.use((req, res) => apiNotFound(res));

  app.use('/api', api);

  app.use((req, res) => res.status(404).json({ success: false, message: 'Not found.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return jsonResponse(res, 422, {
        success: false,
        message: 'Image size must not exceed 5 MB.',
      });
    }
    process.stderr.write(`Unhandled API error: ${error.message}\n`);
    const details = appEnv === 'local' ? error.message : null;
    return jsonResponse(res, 500, {
      success: false,
      message: 'An internal server error occurred.',
      error: details,
    });
  });

  return app;
}

module.exports = { createApp, createBaseApp, createPossibleMatches, detectImageMime };
