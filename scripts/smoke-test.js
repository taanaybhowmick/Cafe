'use strict';
// End-to-end smoke test of customer pages and the owner API.
// Usage: start the server, then `node scripts/smoke-test.js [baseUrl]`
const path = require('node:path');
const sharp = require('sharp');
process.loadEnvFile(path.join(__dirname, '..', '.env'));

const BASE = process.argv[2] || `http://localhost:${process.env.PORT || 3000}`;
let cookie = '';
let csrf = '';
let passed = 0;
let failed = 0;

function check(name, cond, extra = '') {
  if (cond) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; console.log(`  ✘ ${name} ${extra}`); }
}

async function req(method, url, { body, form, json, headers = {} } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  let payload;
  if (json !== undefined) { h['content-type'] = 'application/json'; payload = JSON.stringify(json); }
  else if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(form).toString(); }
  else if (body) payload = body;
  const res = await fetch(BASE + url, { method, headers: h, body: payload, redirect: 'manual' });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, text, data, headers: res.headers };
}
const api = (method, url, opts = {}) => req(method, `/admin/api${url}`, { ...opts, headers: { 'x-csrf-token': csrf, ...(opts.headers || {}) } });

(async () => {
  console.log('Customer pages');
  for (const p of ['/', '/menu', '/menu?category=coffee', '/offers', '/contact', '/robots.txt', '/sitemap.xml']) {
    const r = await req('GET', p);
    check(`GET ${p} → 200`, r.status === 200, r.status);
  }
  const home = await req('GET', '/');
  check('Homepage has tagline & JSON-LD', home.text.includes('Good Coffee. Good Food. Good Mood.') && home.text.includes('application/ld+json'));
  check('Homepage has meta description', /<meta name="description" content="[^"]{20,}/.test(home.text));
  check('404 page', (await req('GET', '/does-not-exist')).status === 404);

  console.log('Security');
  check('Dashboard redirects when logged out', (await req('GET', '/admin')).status === 302);
  check('API rejects when logged out', (await req('GET', '/admin/api/bootstrap')).status === 401);
  const bad = await req('POST', '/admin/login', { form: { email: process.env.ADMIN_EMAIL, password: 'wrong-password' } });
  check('Wrong password rejected', bad.status === 401 && bad.text.includes('Incorrect email or password'));
  check('No credentials in page source', !home.text.includes(process.env.ADMIN_PASSWORD));

  console.log('Owner login');
  const login = await req('POST', '/admin/login', { form: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD } });
  check('Login redirects to dashboard', login.status === 302 && login.headers.get('location') === '/admin');
  check('Session cookie is HttpOnly + SameSite', /HttpOnly/i.test(login.headers.get('set-cookie') || '') && /SameSite=Strict/i.test(login.headers.get('set-cookie') || ''));
  const dash = await req('GET', '/admin');
  csrf = (/name="csrf-token" content="([^"]+)"/.exec(dash.text) || [])[1];
  check('Dashboard loads with CSRF token', dash.status === 200 && !!csrf);
  const noCsrf = await req('PUT', '/admin/api/settings', { json: {} });
  check('Write without CSRF token rejected', noCsrf.status === 403);

  const boot = await api('GET', '/bootstrap');
  check('Bootstrap returns 8 categories', boot.data.categories.length === 8);
  const coffee = boot.data.categories.find((c) => c.slug === 'coffee');

  console.log('Menu management');
  const png = await sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#B98254' } }).png().toBuffer();
  const fd = new FormData();
  fd.set('name', 'Smoke Test Mocha');
  fd.set('description', 'Test item');
  fd.set('price', '199');
  fd.set('category_id', String(coffee.id));
  fd.set('is_veg', '1');
  fd.set('is_available', '1');
  fd.set('image', new Blob([png], { type: 'image/png' }), 'mocha.png');
  const created = await api('POST', '/items', { body: fd });
  check('Create item with image upload', created.status === 201, JSON.stringify(created.data));
  const id = created.data.id;
  let item = (await api('GET', '/bootstrap')).data.items.find((i) => i.id === id);
  check('Image stored as optimised WebP', /^\/uploads\/[a-f0-9]{32}\.webp$/.test(item.image_url));
  const imgRes = await fetch(BASE + item.image_url);
  const meta = await sharp(Buffer.from(await imgRes.arrayBuffer())).metadata();
  check(`Image resized (2400px → ${meta.width}px) and served`, imgRes.status === 200 && meta.width <= 1000 && meta.format === 'webp');

  let menu = await req('GET', '/menu');
  check('New item appears on customer menu', menu.text.includes('Smoke Test Mocha') && menu.text.includes('₹199'));

  check('Change price', (await api('PATCH', `/items/${id}`, { json: { price: '249.50' } })).status === 200);
  menu = await req('GET', '/menu');
  check('Price update visible to customers', menu.text.includes('₹249.50'));

  check('Mark unavailable', (await api('PATCH', `/items/${id}`, { json: { is_available: false } })).status === 200);
  menu = await req('GET', '/menu');
  check('Unavailable status visible', /Smoke Test Mocha[\s\S]{0,600}Unavailable/.test(menu.text));

  const fd2 = new FormData();
  for (const [k, v] of Object.entries({ name: 'Smoke Test Mocha Deluxe', description: 'Edited description', price: '260', category_id: coffee.id, is_veg: '0', is_available: '1', is_popular: '1', image_url: item.image_url })) fd2.set(k, String(v));
  check('Edit item (name, description, veg flag)', (await api('PUT', `/items/${id}`, { body: fd2 })).status === 200);
  home.text = (await req('GET', '/')).text;
  check('Popular item now on homepage', home.text.includes('Smoke Test Mocha Deluxe'));

  const invalid = await api('POST', '/items', { body: (() => { const f = new FormData(); f.set('name', ''); f.set('price', '-5'); f.set('category_id', '999'); return f; })() });
  check('Validation errors returned', invalid.status === 400 && invalid.data.errors.name && invalid.data.errors.price && invalid.data.errors.category_id, JSON.stringify(invalid.data));

  const notImg = new FormData();
  for (const [k, v] of Object.entries({ name: 'Bad image', price: '10', category_id: coffee.id })) notImg.set(k, String(v));
  notImg.set('image', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
  const ni = await api('POST', '/items', { body: notImg });
  check('Fake image rejected', ni.status === 400 && ni.data.errors.image, JSON.stringify(ni.data));

  check('Archive item', (await api('PATCH', `/items/${id}`, { json: { is_archived: true } })).status === 200);
  check('Archived item hidden from customers', !(await req('GET', '/menu')).text.includes('Smoke Test Mocha'));
  check('Delete item', (await api('DELETE', `/items/${id}`)).status === 200);
  check('Uploaded image removed on delete', (await fetch(BASE + item.image_url)).status === 404);

  console.log('Categories');
  const cat = await api('POST', '/categories', { json: { name: 'Smoke Specials', sort_order: '50', is_active: '1' } });
  check('Create category', cat.status === 201);
  check('Duplicate category rejected', (await api('POST', '/categories', { json: { name: 'smoke specials' } })).status === 400);
  const sc = (await api('GET', '/bootstrap')).data.categories.find((c) => c.name === 'Smoke Specials');
  check('Category with items cannot be deleted', (await api('DELETE', `/categories/${coffee.id}`)).status === 400);
  check('Delete empty category', (await api('DELETE', `/categories/${sc.id}`)).status === 200);

  console.log('Offers');
  const offer = new FormData();
  for (const [k, v] of Object.entries({ title: 'Smoke Weekend Deal', description: 'Buy one get one', discount_label: 'BOGO', valid_from: '2020-01-01', valid_until: '2099-12-31', is_active: '1' })) offer.set(k, v);
  check('Create offer', (await api('POST', '/offers', { body: offer })).status === 201);
  check('Offer shown on offers page', (await req('GET', '/offers')).text.includes('Smoke Weekend Deal'));
  const o = (await api('GET', '/bootstrap')).data.offers.find((x) => x.title === 'Smoke Weekend Deal');
  const expired = new FormData();
  for (const [k, v] of Object.entries({ title: 'Smoke Weekend Deal', valid_from: '2020-01-01', valid_until: '2020-02-01', is_active: '1' })) expired.set(k, v);
  check('Edit offer to expired dates', (await api('PUT', `/offers/${o.id}`, { body: expired })).status === 200);
  check('Expired offer hidden from customers', !(await req('GET', '/offers')).text.includes('Smoke Weekend Deal'));
  const badDates = new FormData();
  for (const [k, v] of Object.entries({ title: 'X offer', valid_from: '2025-05-10', valid_until: '2025-05-01' })) badDates.set(k, v);
  check('End-before-start rejected', (await api('POST', '/offers', { body: badDates })).status === 400);
  check('Delete offer', (await api('DELETE', `/offers/${o.id}`)).status === 200);

  console.log('Banners, info & hours');
  const banner = new FormData();
  for (const [k, v] of Object.entries({ title: 'Smoke Banner', subtitle: 'sub', button_text: 'Go', button_link: '/offers', is_active: '1', sort_order: '0' })) banner.set(k, v);
  check('Create banner', (await api('POST', '/banners', { body: banner })).status === 201);
  check('Lowest-order banner becomes hero', (await req('GET', '/')).text.includes('<h1>Smoke Banner</h1>'));
  const evil = new FormData();
  for (const [k, v] of Object.entries({ title: 'Evil', button_link: 'javascript:alert(1)' })) evil.set(k, v);
  check('javascript: link rejected', (await api('POST', '/banners', { body: evil })).status === 400);
  const b = (await api('GET', '/bootstrap')).data.banners.find((x) => x.title === 'Smoke Banner');
  check('Delete banner', (await api('DELETE', `/banners/${b.id}`)).status === 200);

  const settings = (await api('GET', '/bootstrap')).data.settings;
  const newSettings = { ...settings, phone: '+91 90000 11111' };
  check('Update cafe info', (await api('PUT', '/settings', { json: newSettings })).status === 200);
  check('New phone on contact page', (await req('GET', '/contact')).text.includes('+91 90000 11111'));
  check('Invalid email rejected', (await api('PUT', '/settings', { json: { ...settings, email: 'nope' } })).status === 400);
  await api('PUT', '/settings', { json: settings });

  const hours = (await api('GET', '/bootstrap')).data.hours;
  const nh = hours.map((h) => ({ open_time: h.open_time, close_time: h.close_time, is_closed: h.day === 6 }));
  check('Update hours (Sunday closed)', (await api('PUT', '/hours', { json: nh })).status === 200);
  check('Closed day shown', (await req('GET', '/contact')).text.includes('Closed'));
  check('Bad time rejected', (await api('PUT', '/hours', { json: nh.map((h, i) => (i === 0 ? { ...h, open_time: '25:00' } : h)) })).status === 400);
  await api('PUT', '/hours', { json: hours.map((h) => ({ open_time: h.open_time, close_time: h.close_time, is_closed: h.is_closed })) });

  console.log('Logout');
  await req('POST', '/admin/logout', { form: {} });
  check('API locked after logout', (await req('GET', '/admin/api/bootstrap')).status === 401);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
