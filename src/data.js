'use strict';
// Read helpers shared by the customer site and the admin API.
const { db } = require('./db');

const TIMEZONE = process.env.CAFE_TIMEZONE || 'Asia/Kolkata';
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const inrPaise = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
// ₹180 for whole rupees, ₹249.50 otherwise.
const formatPrice = (paise) => (paise % 100 === 0 ? inrWhole : inrPaise).format(paise / 100);

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/** Current date/time parts in the cafe's timezone. */
function cafeNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', weekday: 'long', hour12: false,
    }).formatToParts(new Date()).map((p) => [p.type, p.value])
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`,
    day: DAY_NAMES.indexOf(parts.weekday),
  };
}

function to12h(t) {
  const [h, m] = t.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function getHours() {
  const rows = db.prepare('SELECT * FROM opening_hours ORDER BY day').all();
  const now = cafeNow();
  return rows.map((r) => ({
    ...r,
    is_closed: !!r.is_closed,
    dayName: DAY_NAMES[r.day],
    label: r.is_closed ? 'Closed' : `${to12h(r.open_time)} – ${to12h(r.close_time)}`,
    isToday: r.day === now.day,
  }));
}

function openStatus(hours = getHours()) {
  const now = cafeNow();
  const today = hours.find((h) => h.day === now.day);
  if (!today || today.is_closed) return { open: false, text: 'Closed today' };
  const overnight = today.close_time <= today.open_time;
  const open = overnight
    ? now.time >= today.open_time || now.time < today.close_time
    : now.time >= today.open_time && now.time < today.close_time;
  return open
    ? { open: true, text: `Open now · until ${to12h(today.close_time)}` }
    : { open: false, text: now.time < today.open_time ? `Closed · opens ${to12h(today.open_time)}` : 'Closed for today' };
}

function decorateItem(i) {
  return {
    ...i,
    is_veg: !!i.is_veg,
    is_available: !!i.is_available,
    is_popular: !!i.is_popular,
    is_archived: !!i.is_archived,
    price: i.price_paise / 100,
    priceLabel: formatPrice(i.price_paise),
  };
}

/** Active categories with their visible (non-archived) items. */
function getPublicMenu() {
  const cats = db.prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order, name').all();
  const items = db.prepare(`SELECT i.*, c.slug AS category_slug, c.name AS category_name
    FROM menu_items i JOIN categories c ON c.id = i.category_id
    WHERE i.is_archived = 0 AND c.is_active = 1
    ORDER BY i.sort_order, i.name`).all().map(decorateItem);
  return cats.map((c) => ({ ...c, items: items.filter((i) => i.category_id === c.id) }));
}

function getPopularItems(limit = 8) {
  return db.prepare(`SELECT i.*, c.slug AS category_slug, c.name AS category_name
    FROM menu_items i JOIN categories c ON c.id = i.category_id
    WHERE i.is_archived = 0 AND i.is_popular = 1 AND c.is_active = 1
    ORDER BY i.is_available DESC, i.sort_order LIMIT ?`).all(limit).map(decorateItem);
}

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function decorateOffer(o) {
  let validity = '';
  if (o.valid_from && o.valid_until) validity = `Valid ${formatDate(o.valid_from)} – ${formatDate(o.valid_until)}`;
  else if (o.valid_until) validity = `Valid until ${formatDate(o.valid_until)}`;
  else if (o.valid_from) validity = `Valid from ${formatDate(o.valid_from)}`;
  return { ...o, is_active: !!o.is_active, validity };
}

/** Offers that are switched on and within their validity dates today. */
function getCurrentOffers() {
  const today = cafeNow().date;
  return db.prepare(`SELECT * FROM offers WHERE is_active = 1
      AND (valid_from IS NULL OR valid_from <= ?)
      AND (valid_until IS NULL OR valid_until >= ?)
    ORDER BY sort_order, id`).all(today, today).map(decorateOffer);
}

function getActiveBanners() {
  return db.prepare('SELECT * FROM banners WHERE is_active = 1 ORDER BY sort_order, id').all();
}

module.exports = {
  DAY_NAMES, formatPrice, getSettings, getHours, openStatus, cafeNow,
  getPublicMenu, getPopularItems, getCurrentOffers, getActiveBanners,
  decorateItem, decorateOffer,
};
