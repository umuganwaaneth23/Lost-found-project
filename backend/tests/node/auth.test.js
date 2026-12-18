const test = require('node:test');
const assert = require('node:assert/strict');
const { createToken, verifyToken, comparePasswordHash } = require('../../src/auth');

test('custom token claims and signature round-trip with the configured secret', () => {
  const secret = 'node-migration-test-secret';
  const user = { user_id: 42, role: 'FINDER' };
  const token = createToken(user, secret, 1_800_000_000);

  assert.deepEqual(verifyToken(token, secret, 1_799_999_999), {
    sub: 42,
    role: 'FINDER',
    exp: 1_800_086_400,
  });
  assert.equal(verifyToken(token, 'wrong-secret', 1_799_999_999), null);
  assert.equal(verifyToken(token, secret, 1_800_086_401), null);
});

test('password verification accepts existing bcrypt $2y$ hashes', async () => {
  const bcryptHash = '$2y$04$4XdnoBs/ksMHD5gDh8jsmOPPBJyuu/7JtiJgfzoUlKACoxtlF3Fk6';

  assert.equal(await comparePasswordHash('password', bcryptHash), true);
  assert.equal(await comparePasswordHash('not-the-password', bcryptHash), false);
});
