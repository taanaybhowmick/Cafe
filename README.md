# The Daily Brew – Cafe Menu Website (v1)

*Good Coffee. Good Food. Good Mood.*

A mobile-first digital menu website for customers, plus a simple owner dashboard for managing the menu, prices, photos, offers, banners, contact details and opening hours. You don't need to edit any code.

---

## Quick start

Requirements: **Node.js 22.13 or newer** (it includes the built-in SQLite database, so there's no separate database server to install).

```bash
npm install
npm start
```

- Customer website: http://localhost:3000
- Owner dashboard: http://localhost:3000/admin

**First run:** the server creates a `.env` file containing your owner email and a randomly generated password. Open `.env` to see them, log in, then change the password under **Dashboard → Account**. The `.env` file is private, so never share it or upload it anywhere public.

To view the site on your phone while it runs on your computer, open `http://<your-computer's-IP>:3000` on the same Wi-Fi.

---

## Owner guide

| I want to… | Go to |
|---|---|
| Add a new dish or drink | **Menu Items → + Add menu item** |
| Change a price | **Menu Items**: type the new price in the ₹ box and press Enter |
| Mark something sold out / available | **Menu Items**: flip the *Available* switch |
| Feature an item on the homepage | **Menu Items**: click **★ Popular** |
| Upload or change a photo | **Menu Items → Edit → Image** (JPG/PNG/WebP, up to 8 MB; it's resized and optimised automatically) |
| Hide an item without deleting it | **Archive** (restore it later from the *Archived* filter) |
| Add, rename, reorder or hide a menu section | **Categories** |
| Create a combo / discount | **Offers**: set dates and it appears and disappears from the site automatically |
| Change the big homepage photo and headline | **Home Banners**: the active banner with the lowest order number is the main hero |
| Update address, phone, WhatsApp, map, social links | **Cafe Info** |
| Change opening times or mark a day closed | **Opening Hours** |

Every change shows up on the website immediately.

---

## What's included

**Customer website**
- Homepage: logo, tagline, hero banner, welcome message, View Menu button, popular items, promo banners, current offers, contact details and hours with a live "Open now" indicator
- Menu: 8 categories, instant search, category chips, Veg/Non-veg filter, Popular filter, shareable filter links (e.g. `/menu?category=coffee`)
- Each item shows its photo, name, description, price in ₹, the Indian veg/non-veg mark and availability
- Offers page: only shows offers that are switched on and within their validity dates
- Visit Us page: address, tap-to-call, WhatsApp chat link, email, opening hours, embedded Google Map, social links
- SEO: page titles and descriptions, Open Graph tags, schema.org `CafeOrCoffeeShop` data, `sitemap.xml`, `robots.txt`

**Security**
- Passwords hashed with scrypt; sessions in HttpOnly, SameSite=Strict cookies that expire after 12 hours
- CSRF token required for every dashboard change; login rate limiting (8 attempts per 15 minutes)
- All inputs validated on the server; output escaped in templates
- Uploaded images are checked, re-encoded to WebP (which also removes phone GPS metadata) and saved under random file names
- Content Security Policy and other security headers through `helmet`
- No credentials or secrets ever reach the browser; the dashboard is hidden from search engines

---

## Project structure

```
server.js              App setup, security headers, routes
src/db.js              SQLite schema (tables for future features can be added here)
src/seed.js            Sample menu, offers, banners and placeholder contact details
src/data.js            Read helpers (menu, offers, hours, "open now")
src/auth.js            Password hashing, sessions, login rate limiting
src/validate.js        Input validation helpers
src/images.js          Upload handling and image optimisation (sharp)
src/routes/public.js   Customer pages
src/routes/admin.js    Owner login, dashboard and JSON API
views/                 EJS templates (customer pages + admin)
public/                CSS, JS, logo
uploads/               Uploaded images
data/                  SQLite database file
scripts/smoke-test.js  End-to-end test of customer and owner journeys
scripts/reset-db.js    Restore the sample data
```

## Useful commands

```bash
npm start                      # run the site
npm run dev                    # run with auto-restart on code changes
node scripts/smoke-test.js     # with the server running: tests 56 customer/owner journeys
npm run reset-db               # delete the database; sample data is re-created on next start
```

## Backups

Everything the owner manages lives in two folders: `data/` (the database) and `uploads/` (photos). Back these up regularly.

## Going live (later)

- Host on any Node.js-capable server or VPS, behind HTTPS (e.g. Nginx + Let's Encrypt, or a platform like Render/Railway with a persistent disk for `data/` and `uploads/`).
- Set `TRUST_PROXY=1` in `.env` when behind an HTTPS proxy, so secure cookies and HTTPS upgrades are enabled.
- Replace the sample photos (currently loaded from Unsplash) with your own by uploading them in the dashboard.

## Notes on sample content

All contact details (address, phone, WhatsApp, email, social links) are placeholders. Replace them under **Cafe Info**. Sample food photos are hot-linked from Unsplash and should be swapped for real photos of your dishes.

## Ready for future versions

The structure leaves room for the features deliberately left out of v1 (online ordering/cart, payments, delivery, inventory, staff accounts, loyalty, analytics, multiple branches). Add new tables in `src/db.js`, new routes in `src/routes/`, and new dashboard tabs in `views/admin/dashboard.ejs` + `public/js/admin.js`.
