require('../src/config');
const { createPool } = require('../src/db');
const { hashPassword } = require('../src/auth');

async function main() {
  const pool = createPool();
  const email = (process.env.ADMIN_EMAIL || 'admin@claimback.local').toLowerCase();
  const phone = process.env.ADMIN_PHONE || '0780000000';
  const password = process.env.ADMIN_PASSWORD || 'AdminPass123';

  try {
    const [existing] = await pool.execute('SELECT user_id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      process.stdout.write(`Administrator already exists: ${email}\n`);
      return;
    }

    await pool.execute(
      'INSERT INTO users (full_name, email, phone, password, role, account_status) VALUES (?, ?, ?, ?, ?, ?)',
      ['System Administrator', email, phone, await hashPassword(password), 'ADMIN', 'ACTIVE'],
    );
    process.stdout.write(`Administrator created: ${email}\n`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Administrator setup failed: ${error.message}\n`);
  process.exitCode = 1;
});
