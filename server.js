'use strict';
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

// ---- Load .env (creating one with a random owner password on first run) ----
const ENV_PATH = path.join(__dirname, '.env');
if (!fs.existsSync(ENV_PATH)) {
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
process.loadEnvFile(ENV_PATH);

const express = require('express');
const helmet = require('helmet');
const { ensureAdmin } = require('./src/auth');
const publicRoutes = require('./src/routes/public');
const adminRoutes = require('./src/routes/admin');
const { UPLOAD_DIR } = require('./src/images');

ensureAdmin();

const app = express();
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      'default-src': ["'self'"],
      'img-src': ["'self'", 'data:', 'https:'],
      'style-src': ["'self'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'https://fonts.gstatic.com'],
      'frame-src': ['https://www.google.com', 'https://maps.google.com'],
      'script-src': ["'self'"],
      'form-action': ["'self'"],
      'upgrade-insecure-requests': process.env.TRUST_PROXY === '1' ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
}));

app.use('/static', express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true }));

// Small helpers available in every template.
app.locals.year = new Date().getFullYear();
app.locals.v = Date.now().toString(36); // cache-busting for CSS/JS after updates

app.use('/admin', adminRoutes);
app.use('/', publicRoutes);

// 404
app.use((req, res) => {
  res.status(404).render('404', publicRoutes.common(req, { page: '', title: 'Page not found' }));
});

// Fallback error handler
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).type('text/plain').send('Sorry, something went wrong. Please try again shortly.');
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`The Daily Brew is running at http://localhost:${port}`);
  console.log(`Owner dashboard: http://localhost:${port}/admin`);
});
