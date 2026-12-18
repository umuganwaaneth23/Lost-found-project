const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../../src/app');
const {
  checkDatabaseConnection,
  createPostgresPoolConfig,
  createPrismaAdapter,
  createPostgresSslOptions,
  postgresPlaceholders,
} = require('../../src/db');

test('Swagger and the API index point to the working health endpoint', async (t) => {
  const app = createApp({
    pool: {
      execute: async () => [[], []],
      query: async () => [[], []],
    },
    secret: 'test-secret',
    appEnv: 'test',
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  const { port } = server.address();

  const origin = `http://127.0.0.1:${port}`;
  const root = await fetch(origin);
  assert.equal(await root.text(), '===BACKEND IS RUNNING======');
  const index = await (await fetch(`${origin}/api`)).json();
  assert.equal(index.api_base, '/api');
  assert.equal(index.documentation, '/documentation/swagger.html');
  const swaggerResponse = await fetch(new URL(index.documentation, origin));
  assert.equal(swaggerResponse.status, 200);
  const swagger = await swaggerResponse.text();
  assert.match(swagger, /SwaggerUIBundle/);
  for (const asset of ['swagger-ui.css', 'swagger-ui-bundle.js']) {
    const assetResponse = await fetch(new URL(`./vendor/${asset}`, swaggerResponse.url));
    assert.equal(assetResponse.status, 200);
    await assetResponse.body.cancel();
  }
  const specPath = swagger.match(/url:\s*['"]([^'"]+openapi\.json)['"]/)[1];
  const openApiResponse = await fetch(new URL(specPath, swaggerResponse.url));
  assert.equal(openApiResponse.status, 200);
  const openApi = await openApiResponse.json();
  assert.equal(openApi.servers[0].url, index.api_base);
  assert.ok(openApi.paths['/auth/login'].post);
  assert.ok(openApi.paths['/health'].get);
  const health = new URL(`${openApi.servers[0].url}/health`, openApiResponse.url);
  assert.equal(health.pathname, index.health);
  const response = await fetch(health);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, 'operational');
});

test('registration can be held closed while the database is being migrated', async (t) => {
  const app = createApp({
    pool: {
      execute: async () => {
        throw new Error('registration should not query the database while disabled');
      },
      query: async () => [[], []],
    },
    secret: 'test-secret',
    appEnv: 'test',
    registrationEnabled: false,
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  const { port } = server.address();

  const response = await fetch(`http://127.0.0.1:${port}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).message, 'Registration is temporarily disabled.');
});

test('CORS only reflects configured frontend origins', async (t) => {
  const app = createApp({
    pool: {
      execute: async () => [[], []],
      query: async () => [[], []],
    },
    secret: 'test-secret',
    appEnv: 'test',
    corsOrigin: 'https://app.example',
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  const { port } = server.address();

  const allowed = await fetch(`http://127.0.0.1:${port}/api/health`, {
    headers: { Origin: 'https://app.example' },
  });
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'https://app.example');

  const preflight = await fetch(`http://127.0.0.1:${port}/api/auth/profile`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://app.example',
      'Access-Control-Request-Method': 'PUT',
      'Access-Control-Request-Headers': 'authorization,content-type',
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://app.example');
  assert.match(preflight.headers.get('access-control-allow-methods'), /PUT/);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization, Content-Type/i);

  const denied = await fetch(`http://127.0.0.1:${port}/api/health`, {
    headers: { Origin: 'https://untrusted.example' },
  });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('production configuration refuses to start without an application signing secret', () => {
  assert.throws(
    () => createApp({ pool: { execute() {} }, appEnv: 'production' }),
    /APP_SECRET must be set/,
  );
});

test('Vercel keeps the banner available but blocks API access when secrets are missing', async (t) => {
  const saved = { ...process.env };
  delete process.env.DATABASE_URL;
  delete process.env.APP_SECRET;
  const entry = require.resolve('../../api/index.js');
  t.after(() => {
    delete require.cache[entry];
    for (const key of ['DATABASE_URL', 'APP_SECRET']) {
      if (saved[key] !== undefined) process.env[key] = saved[key];
    }
  });
  const server = require(entry).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}`;
  assert.equal(await (await fetch(`${origin}/backend`)).text(), '===BACKEND IS RUNNING======');
  for (const path of ['/api/health', '/api/auth/profile']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 503);
    assert.deepEqual((await response.json()).missing, ['DATABASE_URL', 'APP_SECRET']);
  }
});

test('PostgreSQL TLS verifies certificates and accepts a provider CA', () => {
  assert.equal(createPostgresSslOptions({ PG_SSL: 'false' }), undefined);
  assert.deepEqual(createPostgresSslOptions({
    PG_SSL: 'true',
    PG_SSL_CA: '-----BEGIN CERTIFICATE-----\\nCA DATA\\n-----END CERTIFICATE-----',
  }), {
    rejectUnauthorized: true,
    ca: '-----BEGIN CERTIFICATE-----\nCA DATA\n-----END CERTIFICATE-----',
  });
});

test('PostgreSQL query placeholders are numbered in order', () => {
  assert.equal(postgresPlaceholders('SELECT * FROM users WHERE email = ? AND user_id = ?'), 'SELECT * FROM users WHERE email = $1 AND user_id = $2');
});

test('Prisma adapter preserves query results and normalizes PostgreSQL values', async () => {
  const calls = [];
  const prisma = {
    $queryRawUnsafe: async (sql, ...parameters) => {
      calls.push({ sql, parameters });
      return [{
        user_id: 17n,
        item_date: new Date('2026-01-02T00:00:00.000Z'),
        created_at: new Date('2026-01-02T03:04:05.000Z'),
      }];
    },
    $executeRawUnsafe: async (sql, ...parameters) => {
      calls.push({ sql, parameters });
      return 1;
    },
    $disconnect: async () => {},
  };
  const adapter = createPrismaAdapter(prisma);

  const [rows] = await adapter.execute(
    'INSERT INTO users (user_id) VALUES (?) RETURNING user_id',
    [17],
  );

  assert.deepEqual(calls[0], {
    sql: 'INSERT INTO users (user_id) VALUES ($1) RETURNING user_id',
    parameters: [17],
  });
  assert.deepEqual(rows[0], {
    user_id: 17,
    item_date: '2026-01-02',
    created_at: '2026-01-02 03:04:05',
  });
});

test('execute returns rows for login lookups and counts for writes', async () => {
  const adapter = createPrismaAdapter({
    async $queryRawUnsafe(sql, email) {
      assert.equal(sql, 'SELECT user_id FROM users WHERE email = $1');
      assert.equal(email, 'tester@example.com');
      return [{ user_id: 17n }];
    },
    async $executeRawUnsafe(sql, id) {
      assert.equal(sql, 'UPDATE users SET updated_at = NOW() WHERE user_id = $1');
      assert.equal(id, 17);
      return 1;
    },
  });
  const [users] = await adapter.execute('SELECT user_id FROM users WHERE email = ?', ['tester@example.com']);
  assert.deepEqual(users, [{ user_id: 17 }]);
  const [, result] = await adapter.execute('UPDATE users SET updated_at = NOW() WHERE user_id = ?', [17]);
  assert.equal(result.affectedRows, 1);
});

test('database startup check verifies every required application table', async () => {
  const calls = [];
  const prisma = {
    $queryRawUnsafe: async (sql, ...parameters) => {
      calls.push({ sql, parameters });
      return [];
    },
    $disconnect: async () => {},
  };
  const adapter = createPrismaAdapter(prisma);
  await checkDatabaseConnection(adapter);

  assert.deepEqual(calls.map(({ sql }) => sql), [
    'SELECT 1 FROM "users" LIMIT 0',
    'SELECT 1 FROM "items" LIMIT 0',
    'SELECT 1 FROM "matches" LIMIT 0',
    'SELECT 1 FROM "notifications" LIMIT 0',
    'SELECT 1 FROM "activity_logs" LIMIT 0',
    'SELECT 1 FROM "admin_actions" LIMIT 0',
  ]);
});

test('Neon connection strings enable channel binding in node-postgres', () => {
  const config = createPostgresPoolConfig({
    DATABASE_URL: 'postgresql://user:pass@example.neon.tech/db?sslmode=require&channel_binding=require',
    PG_SSL: 'true',
  });

  assert.equal(config.enableChannelBinding, true);
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(new URL(config.connectionString).searchParams.has('sslmode'), false);
  assert.equal(new URL(config.connectionString).searchParams.has('channel_binding'), false);
});
