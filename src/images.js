'use strict';
// Image upload handling: accept common image types, re-encode to optimised WebP.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const multer = require('multer');
const sharp = require('sharp');
const { ValidationError } = require('./validate');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1, fields: 30 },
  fileFilter(req, file, cb) {
    if (!ALLOWED.includes(file.mimetype)) {
      return cb(new ValidationError({ image: 'Please upload a JPG, PNG or WebP image.' }));
    }
    cb(null, true);
  },
}).single('image');

/** Express middleware wrapper that turns multer errors into friendly messages. */
function acceptImage(req, res, next) {
  upload(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return next(new ValidationError({ image: 'Image is too large. Please choose one under 8 MB.' }));
    }
    next(err instanceof ValidationError ? err : new ValidationError({ image: 'Could not read the uploaded image.' }));
  });
}

/**
 * Resize and convert an uploaded image to WebP, save it, return its public path.
 * Re-encoding also strips metadata (e.g. GPS location in phone photos).
 */
async function saveImage(file, { maxWidth = 1000, maxHeight = 1000 } = {}) {
  if (!file) return null;
  let out;
  try {
    out = await sharp(file.buffer, { limitInputPixels: 50_000_000 })
      .rotate()
      .resize({ width: maxWidth, height: maxHeight, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
  } catch {
    throw new ValidationError({ image: 'That file does not look like a valid image.' });
  }
  const name = `${crypto.randomBytes(16).toString('hex')}.webp`;
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), out);
  return `/uploads/${name}`;
}

/** Delete a previously uploaded file (ignores external URLs). */
function removeImage(url) {
  const m = /^\/uploads\/([a-f0-9]{32}\.webp)$/.exec(url || '');
  if (!m) return;
  fs.promises.unlink(path.join(UPLOAD_DIR, m[1])).catch(() => {});
}

module.exports = { acceptImage, saveImage, removeImage, UPLOAD_DIR };
