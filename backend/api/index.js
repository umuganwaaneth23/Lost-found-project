const { createBaseApp } = require('../src/app');

// Keep liveness and documentation available without enabling unauthenticated access.
const missing = ['DATABASE_URL', 'APP_SECRET'].filter((key) => !process.env[key]?.trim());
if (missing.length) {
  const app = createBaseApp();
  app.use((req, res) => res.status(503).json({
    success: false,
    status: 'unavailable',
    message: 'The backend is missing required environment variables.',
    missing,
  }));
  module.exports = app;
} else {
  module.exports = require('../src/server');
}
