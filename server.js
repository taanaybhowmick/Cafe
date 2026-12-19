'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const ON_VERCEL = !!process.env.VERCEL;

// ---- Configuration ----
// Locally: settings live in .env (created with a random owner password on first run).
// On Vercel: set them under Project > Settings > Environment Variables instead.
const ENV_PATH = path.join(__dirname, '.env');
if (!ON_VERCEL && !fs.existsSync(ENV_PATH)) {
  const pwd = crypto.randomBytes(9).toString('base64url');
  fs.writeFileSync(ENV_PATH, [
    '# The Daily Brew – private configuration. Never share or commit this file.',
    'PORT=3000',
    '# Owner login (used only to create the first owner account).',
    '# After first login, change the password from Dashboard > Account.',
    'ADMIN_EMAIL=owner@thedailybrew.example',
    `ADMIN_PASSWORD=${pwd}`,
    '# Set to 1 when running behind HTTPS / a reverse proxy in production.',
    'TRUST_PROXY=0',
    '',
  ].join('\n'));
  console.log('Created .env with a new owner password. Open .env to see your login details.');
}
if (fs.existsSync(ENV_PATH)) process.loadEnvFile(ENV_PATH);

const express = require('express');
const helmet = require('helmet');
const { ready, storage } = require('./src/db');
const { ensureAdmin } = require('./src/auth');
const publicRoutes = require('./src/routes/public');
const adminRoutes = require('./src/routes/admin');
const { UPLOAD_DIR } = require('./src/images');

const HTTPS_PROXY = ON_VERCEL || process.env.TRUST_PROXY === '1';

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
if (HTTPS_PROXY) app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'default-src': ["'self'"],
      'img-src': ["'self'", 'data:', 'https:', 'blob:'],
      'style-src': ["'self'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'https://fonts.gstatic.com'],
      'frame-src': ['https://www.google.com', 'https://maps.google.com'],
      'script-src': ["'self'"],
      'form-action': ["'self'"],
      'upgrade-insecure-requests': HTTPS_PROXY ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
}));

// Static files. On Vercel, files in public/ are served by the CDN at the site root
// (e.g. public/css/site.css -> /css/site.css), so we mirror that locally.
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d', index: false }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));

// Template helpers.
app.locals.year = new Date().getFullYear();
// Cache-busting for CSS/JS: changes with every deployment / restart.
app.locals.v = (process.env.VERCEL_GIT_COMMIT_SHA || Date.now().toString(36)).slice(0, 8);
app.locals.storage = storage;

// Make sure tables and sample data exist before handling requests. (The owner account is
// checked separately, so a missing ADMIN_EMAIL/ADMIN_PASSWORD never takes the public site down.)
let setup = null;
app.use(async (req, res, next) => {
  if (!setup) {
    setup = ready()
      .then(() => ensureAdmin().catch((err) => console.error(err)))
      .catch((err) => { setup = null; throw err; });
  }
  await setup;
  next();
});

app.use('/admin', adminRoutes);
app.use('/', publicRoutes);

// 404
app.use(async (req, res) => {
  res.status(404).render('404', await publicRoutes.common(req, { page: '', title: 'Page not found' }));
});

// Fallback error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).type('text/plain').send(
    /TURSO|database/i.test(err.message || '')
      ? `Setup problem: ${err.message}`
      : 'Sorry, something went wrong. Please try again shortly.'
  );
});

// Vercel imports the app; locally we start a server.
module.exports = app;
if (require.main === module && !ON_VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`The Daily Brew is running at http://localhost:${port}`);
    console.log(`Owner dashboard: http://localhost:${port}/admin`);
    console.log(`Database: ${storage.database}`);
  });
}
