require('../src/config');
const { createPool } = require('../src/db');

async function main() {
  const pool = createPool();
  try {
    await pool.execute(
      'DELETE FROM users WHERE email IN (?, ?, ?, ?)',
      ['testfinder@example.com', 'testuser@example.com', 'finder@example.com', 'user@example.com'],
    );
    process.stdout.write('Test accounts and cascaded reports removed.\n');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Test data cleanup failed: ${error.message}\n`);
  process.exitCode = 1;
});
