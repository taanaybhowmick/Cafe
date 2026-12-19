'use strict';
// Image upload handling: accept common image types, re-encode to optimised WebP.
// Storage: Vercel Blob when BLOB_READ_WRITE_TOKEN is set (required on Vercel, whose disk is
// temporary), otherwise the local ./uploads folder.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const multer = require('multer');
const sharp = require('sharp');
const { ValidationError } = require('./validate');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const USE_BLOB = !!process.env.BLOB_READ_WRITE_TOKEN;
if (!USE_BLOB) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
// Vercel functions accept request bodies up to 4.5 MB; the dashboard shrinks big photos before upload.
const MAX_BYTES = (process.env.VERCEL ? 4 : 8) * 1024 * 1024;

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 30 },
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
      return next(new ValidationError({ image: `Image is too large. Please choose one under ${MAX_BYTES / 1024 / 1024} MB.` }));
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
  if (process.env.VERCEL && !USE_BLOB) {
    throw new ValidationError({ image: 'Photo uploads are not set up yet: connect a Vercel Blob store to this project (see README). You can paste an image web link instead.' });
  }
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
  if (USE_BLOB) {
    const { put } = require('@vercel/blob');
    const blob = await put(`menu/${name}`, out, {
      access: 'public', contentType: 'image/webp', addRandomSuffix: false, cacheControlMaxAge: 31536000,
    });
    return blob.url;
  }
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), out);
  return `/uploads/${name}`;
}

/** Delete a previously uploaded file. External links (e.g. sample photos) are left alone. */
async function removeImage(url) {
  if (!url) return;
  try {
    if (USE_BLOB && /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/menu\//.test(url)) {
      await require('@vercel/blob').del(url);
      return;
    }
    const m = /^\/uploads\/([a-f0-9]{32}\.webp)$/.exec(url);
    if (m) await fs.promises.unlink(path.join(UPLOAD_DIR, m[1]));
  } catch {
    // A missing file is not worth failing the request over.
  }
}

module.exports = { acceptImage, saveImage, removeImage, UPLOAD_DIR, MAX_BYTES };
