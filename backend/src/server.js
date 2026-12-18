require('./config');
const path = require('node:path');
const { createApp } = require('./app');
const { checkDatabaseConnection, createPool } = require('./db');

const pool = createPool();
const app = createApp({
  pool,
  secret: process.env.APP_SECRET,
  appEnv: process.env.VERCEL ? 'production' : process.env.APP_ENV || process.env.NODE_ENV,
  uploadsDir: process.env.UPLOAD_DIR || path.resolve(__dirname, '..', 'uploads'),
});
const port = Number(process.env.PORT || 4000);

async function start() {
  await checkDatabaseConnection(pool);
  const server = app.listen(port, '0.0.0.0', () => {
    process.stdout.write(`ClaimBack Node.js API listening on port ${port}\n`);
  });

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    });
  }
}

if (require.main === module) {
  start().catch(async (error) => {
    process.stderr.write(`Application startup failed: ${error.message}\n`);
    await pool.end();
    process.exitCode = 1;
  });
}

module.exports = app;
