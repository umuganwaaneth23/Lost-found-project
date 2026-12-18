const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const TOKEN_LIFETIME_SECONDS = 86400;

function base64UrlEncode(value) {
  return Buffer.from(value).toString('base64url');
}

function createToken(user, secret, now = Math.floor(Date.now() / 1000)) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify({
    sub: Number(user.user_id),
    role: user.role,
    exp: now + TOKEN_LIFETIME_SECONDS,
  }));
  const signingInput = `${header}.${payload}`;
  const signature = crypto.createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

function verifyToken(token, secret, now = Math.floor(Date.now() / 1000)) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [header, payload, signature] = parts;
    const expected = crypto.createHmac('sha256', secret).update(`${header}.${payload}`).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!claims || typeof claims !== 'object' || (claims.exp ?? 0) < now) return null;
    return claims;
  } catch {
    return null;
  }
}

async function comparePasswordHash(password, storedHash) {
  const compatibleHash = storedHash.replace(/^\$2y\$/, '$2b$');
  return bcrypt.compare(password, compatibleHash);
}

async function hashPassword(password) {
  return bcrypt.hash(password, 10);
}

module.exports = {
  TOKEN_LIFETIME_SECONDS,
  comparePasswordHash,
  createToken,
  hashPassword,
  verifyToken,
};
