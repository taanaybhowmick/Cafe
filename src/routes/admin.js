'use strict';
const express = require('express');
const { db } = require('../db');
const auth = require('../auth');
const data = require('../data');
const { makeValidator, ValidationError, slugify } = require('../validate');
const { acceptImage, saveImage, removeImage } = require('../images');

const router = express.Router();
const json = express.json({ limit: '100kb' });
const form = express.urlencoded({ extended: false, limit: '20kb' });

// Never cache admin responses.
router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

// ---------------------------------------------------------------- Login pages
router.get('/login', async (req, res) => {
  if (await auth.getSession(req)) return res.redirect('/admin');
  const ownerReady = await auth.ensureAdmin();
  res.status(ownerReady ? 200 : 503).render('admin/login', {
    error: ownerReady ? null : auth.OWNER_SETUP_MESSAGE, email: '', settings: await data.getSettings(),
  });
});

router.post('/login', form, async (req, res) => {
  const ip = req.ip;
  const email = String(req.body.email || '').trim();
  const password = String(req.body.password || '');
  const settings = await data.getSettings();
  const fail = (msg, status = 401) => res.status(status).render('admin/login', { error: msg, email, settings });

  if (!(await auth.ensureAdmin())) return fail(auth.OWNER_SETUP_MESSAGE, 503);
  if (!auth.loginAllowed(ip)) return fail('Too many failed attempts. Please wait 15 minutes and try again.', 429);
  if (!email || !password) return fail('Please enter your email and password.', 400);

  const admin = await db.get('SELECT * FROM admins WHERE email = ?', email);
  if (!admin || !auth.verifyPassword(password, admin.password_hash)) {
    auth.recordFailedLogin(ip);
    return fail('Incorrect email or password.');
  }
  auth.clearLoginAttempts(ip);
  auth.setSessionCookie(res, await auth.createSession(admin.id), req.secure);
  res.redirect('/admin');
});

router.post('/logout', form, async (req, res) => {
  await auth.destroySession(req, res);
  res.redirect('/admin/login');
});

// ---------------------------------------------------------------- Dashboard shell
router.get('/', auth.requireOwnerPage, async (req, res) => {
  res.render('admin/dashboard', {
    csrf: req.owner.csrf_token,
    email: req.owner.email,
    settings: await data.getSettings(),
  });
});

// ---------------------------------------------------------------- JSON API
const api = express.Router();
router.use('/api', auth.requireOwnerApi, api);

const notFound = (what) => Object.assign(new Error(`${what} not found. It may have been deleted.`), { status: 404 });
const idParam = (req) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw notFound('Record');
  return id;
};

async function listAll() {
  return {
    categories: await db.all(`SELECT c.*, (SELECT COUNT(*) FROM menu_items i WHERE i.category_id = c.id) AS item_count
      FROM categories c ORDER BY sort_order, name`),
    items: (await db.all('SELECT * FROM menu_items ORDER BY sort_order, name')).map(data.decorateItem),
    offers: (await db.all('SELECT * FROM offers ORDER BY sort_order, id')).map(data.decorateOffer),
    banners: await db.all('SELECT * FROM banners ORDER BY sort_order, id'),
    settings: await data.getSettings(),
    hours: await data.getHours(),
    today: data.cafeNow().date,
  };
}

api.get('/bootstrap', async (req, res) => res.json(await listAll()));

// ----- Menu items
async function validateItem(body) {
  const v = makeValidator(body)
    .text('name', 'Item name', { required: true, max: 80, min: 2 })
    .text('description', 'Description', { max: 300 })
    .price('price', 'Price')
    .int('category_id', 'Category', { required: true, min: 1, max: 1e9 })
    .bool('is_veg').bool('is_available').bool('is_popular')
    .int('sort_order', 'Display order', { max: 9999 })
    .image('image_url', 'Image link');
  const cat = await db.get('SELECT id FROM categories WHERE id = ?', v.values.category_id);
  v.check(!!cat, 'category_id', 'Please choose a category.');
  return v.done();
}

api.post('/items', acceptImage, async (req, res) => {
  const vals = await validateItem(req.body);
  const uploaded = await saveImage(req.file);
  const r = await db.run(`INSERT INTO menu_items
    (category_id, name, description, price_paise, image_url, is_veg, is_available, is_popular, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, 
    vals.category_id, vals.name, vals.description, vals.price, uploaded || vals.image_url,
    vals.is_veg, vals.is_available, vals.is_popular, vals.sort_order
  );
  res.status(201).json({ message: `"${vals.name}" was added to the menu.`, id: Number(r.lastInsertRowid) });
});

api.put('/items/:id', acceptImage, async (req, res) => {
  const id = idParam(req);
  const existing = await db.get('SELECT * FROM menu_items WHERE id = ?', id);
  if (!existing) throw notFound('Menu item');
  const vals = await validateItem(req.body);
  const uploaded = await saveImage(req.file);
  const image = uploaded || vals.image_url;
  await db.run(`UPDATE menu_items SET category_id = ?, name = ?, description = ?, price_paise = ?, image_url = ?,
      is_veg = ?, is_available = ?, is_popular = ?, sort_order = ?, updated_at = datetime('now') WHERE id = ?`, 
    vals.category_id, vals.name, vals.description, vals.price, image,
    vals.is_veg, vals.is_available, vals.is_popular, vals.sort_order, id
  );
  if (existing.image_url !== image) await removeImage(existing.image_url);
  res.json({ message: `"${vals.name}" was updated.` });
});

/** Quick toggles from the item list: availability, popular, archive, price. */
api.patch('/items/:id', json, async (req, res) => {
  const id = idParam(req);
  const existing = await db.get('SELECT * FROM menu_items WHERE id = ?', id);
  if (!existing) throw notFound('Menu item');
  const body = req.body || {};
  const sets = [];
  const params = [];
  for (const key of ['is_available', 'is_popular', 'is_archived']) {
    if (key in body) { sets.push(`${key} = ?`); params.push(body[key] ? 1 : 0); }
  }
  if ('price' in body) {
    const { price } = makeValidator(body).price('price', 'Price').done();
    sets.push('price_paise = ?'); params.push(price);
  }
  if (!sets.length) throw new ValidationError({ _: 'Nothing to update.' });
  await db.run(`UPDATE menu_items SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`, ...params, id);
  const item = data.decorateItem(await db.get('SELECT * FROM menu_items WHERE id = ?', id));
  let message = `"${item.name}" was updated.`;
  if ('is_archived' in body) message = item.is_archived ? `"${item.name}" was archived and hidden from the menu.` : `"${item.name}" was restored to the menu.`;
  else if ('is_available' in body) message = `"${item.name}" is now ${item.is_available ? 'available' : 'marked unavailable'}.`;
  else if ('price' in body) message = `Price of "${item.name}" changed to ${item.priceLabel}.`;
  res.json({ message, item });
});

api.delete('/items/:id', async (req, res) => {
  const id = idParam(req);
  const existing = await db.get('SELECT * FROM menu_items WHERE id = ?', id);
  if (!existing) throw notFound('Menu item');
  await db.run('DELETE FROM menu_items WHERE id = ?', id);
  await removeImage(existing.image_url);
  res.json({ message: `"${existing.name}" was permanently deleted.` });
});

// ----- Categories
async function validateCategory(body, id = 0) {
  const vals = makeValidator(body)
    .text('name', 'Category name', { required: true, max: 50, min: 2 })
    .int('sort_order', 'Display order', { max: 9999 })
    .bool('is_active')
    .done();
  vals.slug = slugify(vals.name);
  const clash = await db.get('SELECT id FROM categories WHERE (name = ? COLLATE NOCASE OR slug = ?) AND id != ?', vals.name, vals.slug, id);
  if (clash) throw new ValidationError({ name: 'A category with this name already exists.' });
  if (!vals.slug) throw new ValidationError({ name: 'Category name must contain letters or numbers.' });
  return vals;
}

api.post('/categories', json, async (req, res) => {
  const vals = await validateCategory(req.body);
  await db.run('INSERT INTO categories (name, slug, sort_order, is_active) VALUES (?, ?, ?, ?)', vals.name, vals.slug, vals.sort_order, vals.is_active);
  res.status(201).json({ message: `Category "${vals.name}" was created.` });
});

api.put('/categories/:id', json, async (req, res) => {
  const id = idParam(req);
  if (!await db.get('SELECT id FROM categories WHERE id = ?', id)) throw notFound('Category');
  const vals = await validateCategory(req.body, id);
  await db.run('UPDATE categories SET name = ?, slug = ?, sort_order = ?, is_active = ? WHERE id = ?', vals.name, vals.slug, vals.sort_order, vals.is_active, id);
  res.json({ message: `Category "${vals.name}" was updated.` });
});

api.delete('/categories/:id', async (req, res) => {
  const id = idParam(req);
  const cat = await db.get('SELECT * FROM categories WHERE id = ?', id);
  if (!cat) throw notFound('Category');
  const n = Number((await db.get('SELECT COUNT(*) AS n FROM menu_items WHERE category_id = ?', id)).n);
  if (n > 0) {
    throw new ValidationError({ _: `"${cat.name}" still has ${n} item(s). Move or delete them first, or hide the category instead.` });
  }
  await db.run('DELETE FROM categories WHERE id = ?', id);
  res.json({ message: `Category "${cat.name}" was deleted.` });
});

// ----- Offers
function validateOffer(body) {
  const v = makeValidator(body)
    .text('title', 'Offer title', { required: true, max: 80, min: 2 })
    .text('description', 'Description', { max: 400 })
    .text('discount_label', 'Discount label', { max: 30 })
    .date('valid_from', 'Start date')
    .date('valid_until', 'End date')
    .bool('is_active')
    .int('sort_order', 'Display order', { max: 9999 })
    .image('image_url', 'Image link');
  const { valid_from, valid_until } = v.values;
  v.check(!(valid_from && valid_until && valid_until < valid_from), 'valid_until', 'End date cannot be before the start date.');
  return v.done();
}

api.post('/offers', acceptImage, async (req, res) => {
  const vals = validateOffer(req.body);
  const uploaded = await saveImage(req.file, { maxWidth: 1200, maxHeight: 900 });
  await db.run(`INSERT INTO offers (title, description, discount_label, image_url, valid_from, valid_until, is_active, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, 
    vals.title, vals.description, vals.discount_label, uploaded || vals.image_url,
    vals.valid_from, vals.valid_until, vals.is_active, vals.sort_order
  );
  res.status(201).json({ message: `Offer "${vals.title}" was created.` });
});

api.put('/offers/:id', acceptImage, async (req, res) => {
  const id = idParam(req);
  const existing = await db.get('SELECT * FROM offers WHERE id = ?', id);
  if (!existing) throw notFound('Offer');
  const vals = validateOffer(req.body);
  const uploaded = await saveImage(req.file, { maxWidth: 1200, maxHeight: 900 });
  const image = uploaded || vals.image_url;
  await db.run(`UPDATE offers SET title = ?, description = ?, discount_label = ?, image_url = ?, valid_from = ?,
      valid_until = ?, is_active = ?, sort_order = ? WHERE id = ?`, 
    vals.title, vals.description, vals.discount_label, image, vals.valid_from, vals.valid_until,
    vals.is_active, vals.sort_order, id
  );
  if (existing.image_url !== image) await removeImage(existing.image_url);
  res.json({ message: `Offer "${vals.title}" was updated.` });
});

api.delete('/offers/:id', async (req, res) => {
  const id = idParam(req);
  const existing = await db.get('SELECT * FROM offers WHERE id = ?', id);
  if (!existing) throw notFound('Offer');
  await db.run('DELETE FROM offers WHERE id = ?', id);
  await removeImage(existing.image_url);
  res.json({ message: `Offer "${existing.title}" was removed.` });
});

// ----- Homepage banners
function validateBanner(body) {
  return makeValidator(body)
    .text('title', 'Banner title', { required: true, max: 90, min: 2 })
    .text('subtitle', 'Subtitle', { max: 200 })
    .text('button_text', 'Button text', { max: 30 })
    .link('button_link', 'Button link')
    .bool('is_active')
    .int('sort_order', 'Display order', { max: 9999 })
    .image('image_url', 'Image link')
    .done();
}
const BANNER_SIZE = { maxWidth: 1920, maxHeight: 1080 };

api.post('/banners', acceptImage, async (req, res) => {
  const vals = validateBanner(req.body);
  const uploaded = await saveImage(req.file, BANNER_SIZE);
  await db.run(`INSERT INTO banners (title, subtitle, image_url, button_text, button_link, is_active, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?)`, 
    vals.title, vals.subtitle, uploaded || vals.image_url, vals.button_text, vals.button_link, vals.is_active, vals.sort_order
  );
  res.status(201).json({ message: `Banner "${vals.title}" was created.` });
});

api.put('/banners/:id', acceptImage, async (req, res) => {
  const id = idParam(req);
  const existing = await db.get('SELECT * FROM banners WHERE id = ?', id);
  if (!existing) throw notFound('Banner');
  const vals = validateBanner(req.body);
  const uploaded = await saveImage(req.file, BANNER_SIZE);
  const image = uploaded || vals.image_url;
  await db.run(`UPDATE banners SET title = ?, subtitle = ?, image_url = ?, button_text = ?, button_link = ?,
      is_active = ?, sort_order = ? WHERE id = ?`, 
    vals.title, vals.subtitle, image, vals.button_text, vals.button_link, vals.is_active, vals.sort_order, id
  );
  if (existing.image_url !== image) await removeImage(existing.image_url);
  res.json({ message: `Banner "${vals.title}" was updated.` });
});

api.delete('/banners/:id', async (req, res) => {
  const id = idParam(req);
  const existing = await db.get('SELECT * FROM banners WHERE id = ?', id);
  if (!existing) throw notFound('Banner');
  await db.run('DELETE FROM banners WHERE id = ?', id);
  await removeImage(existing.image_url);
  res.json({ message: `Banner "${existing.title}" was deleted.` });
});

// ----- Cafe information
api.put('/settings', json, async (req, res) => {
  const vals = makeValidator(req.body)
    .text('cafe_name', 'Cafe name', { required: true, max: 60 })
    .text('tagline', 'Tagline', { max: 100 })
    .text('welcome_title', 'Welcome heading', { max: 100 })
    .text('welcome_message', 'Welcome message', { max: 800 })
    .text('address', 'Address', { required: true, max: 250 })
    .phone('phone', 'Phone number')
    .text('whatsapp', 'WhatsApp number', { max: 20 })
    .email('email', 'Email')
    .text('maps_query', 'Google Maps location', { max: 250 })
    .url('instagram_url', 'Instagram link')
    .url('facebook_url', 'Facebook link')
    .url('x_url', 'X (Twitter) link')
    .url('youtube_url', 'YouTube link')
    .done();
  vals.whatsapp = vals.whatsapp.replace(/\D/g, '');
  if (vals.whatsapp && (vals.whatsapp.length < 10 || vals.whatsapp.length > 15)) {
    throw new ValidationError({ whatsapp: 'WhatsApp number must include country code, e.g. 919876543210.' });
  }
  const up = 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value';
  await db.batch(Object.entries(vals).map(([k, v]) => [up, [k, v]]));
  res.json({ message: 'Cafe information saved.' });
});

// ----- Opening hours
api.put('/hours', json, async (req, res) => {
  const rows = Array.isArray(req.body) ? req.body : [];
  if (rows.length !== 7) throw new ValidationError({ _: 'Please provide hours for all 7 days.' });
  const clean = rows.map((r, i) => {
    const name = data.DAY_NAMES[i];
    const v = makeValidator(r).bool('is_closed');
    if (!v.values.is_closed || r.open_time || r.close_time) v.time('open_time', `${name} opening time`).time('close_time', `${name} closing time`);
    const vals = v.done();
    return { day: i, is_closed: vals.is_closed, open_time: vals.open_time || '09:00', close_time: vals.close_time || '21:00' };
  });
  const up = 'UPDATE opening_hours SET open_time = ?, close_time = ?, is_closed = ? WHERE day = ?';
  await db.batch(clean.map((r) => [up, [r.open_time, r.close_time, r.is_closed, r.day]]));
  res.json({ message: 'Opening hours saved.' });
});

// ----- Account
api.put('/account/password', json, async (req, res) => {
  const vals = makeValidator(req.body)
    .text('current_password', 'Current password', { required: true, max: 200 })
    .text('new_password', 'New password', { required: true, min: 10, max: 200 })
    .done();
  const admin = await db.get('SELECT * FROM admins WHERE id = ?', req.owner.admin_id);
  if (!auth.verifyPassword(vals.current_password, admin.password_hash)) {
    throw new ValidationError({ current_password: 'Current password is incorrect.' });
  }
  await db.run('UPDATE admins SET password_hash = ? WHERE id = ?', auth.hashPassword(vals.new_password), admin.id);
  // Sign out other devices.
  await db.run('DELETE FROM sessions WHERE admin_id = ? AND token_hash != ?', admin.id, req.owner.token_hash);
  res.json({ message: 'Password changed. Other devices have been signed out.' });
});

// API error handler: always JSON.
api.use((err, req, res, next) => {
  if (err instanceof ValidationError) return res.status(400).json({ error: err.message, errors: err.errors });
  if (err.status === 404) return res.status(404).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

module.exports = router;
