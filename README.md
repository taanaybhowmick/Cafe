# The Daily Brew – Cafe Menu Website (v1)

*Good Coffee. Good Food. Good Mood.*

A mobile-first digital menu website for customers, plus a simple owner dashboard for managing the menu, prices, photos, offers, banners, contact details and opening hours. You don't need to edit any code.

---

## Quick start

Requirements: **Node.js 24** (it includes the built-in SQLite database, so there's no separate database server to install locally).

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
src/db.js              Database schema + driver: local SQLite file or Turso (add future tables here)
src/seed.js            Sample menu, offers, banners and placeholder contact details
src/data.js            Read helpers (menu, offers, hours, "open now")
src/auth.js            Password hashing, sessions, login rate limiting
src/validate.js        Input validation helpers
src/images.js          Upload handling, image optimisation (sharp), local or Vercel Blob storage
src/routes/public.js   Customer pages
src/routes/admin.js    Owner login, dashboard and JSON API
views/                 EJS templates (customer pages + admin)
public/                CSS, JS, logo
uploads/               Uploaded images (Vercel Blob is used on Vercel)
data/                  Local SQLite database file (Turso is used on Vercel)
vercel.json            Vercel settings (static file caching)
.env.example           List of all settings / environment variables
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

## Deploy to Vercel

The app is ready for Vercel: `server.js` exports the Express app, and `public/` is served by Vercel's CDN. Vercel's servers don't keep files between requests, so the live site stores its **data in Turso** (a hosted SQLite database with a free plan) and **photos in Vercel Blob**.

### 1. Create the database (Turso, about 2 minutes)
1. Sign up at [turso.tech](https://turso.tech) and create a database (pick a location near India, e.g. Mumbai if offered).
2. On the database page, copy the **Database URL** (starts with `libsql://`) and create an **auth token**.

### 2. Import the project in Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import the GitHub repository `taanaybhowmick/Cafe`.
2. Vercel detects **Express** automatically. Leave the build settings as they are.
3. Under **Environment Variables**, add:

   | Name | Value |
   |---|---|
   | `ADMIN_EMAIL` | the email you'll log in with |
   | `ADMIN_PASSWORD` | a long password (you can change it later in the dashboard) |
   | `TURSO_DATABASE_URL` | the `libsql://…` URL from step 1 |
   | `TURSO_AUTH_TOKEN` | the token from step 1 |

4. Click **Deploy**. On the first visit, the tables and sample menu are created automatically.

### 3. Turn on photo uploads (Vercel Blob)
1. In your Vercel project, open **Storage → Create → Blob**, and connect it to the project. This adds `BLOB_READ_WRITE_TOKEN` automatically.
2. **Redeploy** (Deployments → ⋯ → Redeploy) so the new setting takes effect.

### Good to know
- Until Turso and Blob are connected, the dashboard shows a yellow **"Setup needed"** bar. Without Turso the site still runs, but changes are lost when Vercel restarts it.
- `ADMIN_EMAIL`/`ADMIN_PASSWORD` only create the *first* owner account. Changing them later does nothing; change the password from **Dashboard → Account** instead.
- Large phone photos are shrunk in the browser before upload to stay within Vercel's 4.5 MB request limit.
- Every push to the `main` branch on GitHub redeploys the site automatically.
- See [`.env.example`](.env.example) for all settings.

## Backups

Locally, everything the owner manages lives in `data/` (the database) and `uploads/` (photos). On Vercel, the data is in Turso (which has its own backups and point-in-time restore) and photos are in Vercel Blob.

## Other hosting

- Any Node.js server or VPS works too, behind HTTPS (e.g. Nginx + Let's Encrypt). Set `TRUST_PROXY=1` in `.env` there so secure cookies are enabled.
- Replace the sample photos (currently loaded from Unsplash) with your own by uploading them in the dashboard.

## Notes on sample content

All contact details (address, phone, WhatsApp, email, social links) are placeholders. Replace them under **Cafe Info**. Sample food photos are hot-linked from Unsplash and should be swapped for real photos of your dishes.

## Ready for future versions

The structure leaves room for the features deliberately left out of v1 (online ordering/cart, payments, delivery, inventory, staff accounts, loyalty, analytics, multiple branches). Add new tables in `src/db.js`, new routes in `src/routes/`, and new dashboard tabs in `views/admin/dashboard.ejs` + `public/js/admin.js`.
