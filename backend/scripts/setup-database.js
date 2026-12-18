require('../src/config');
const { checkDatabaseConnection, createPool } = require('../src/db');

async function main() {
  const pool = createPool();
  try {
    await checkDatabaseConnection(pool);
    process.stdout.write('PostgreSQL connection and required tables are ready.\n');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Database setup failed: ${error.message}\n`);
  process.exitCode = 1;
});
