'use strict';
const express = require('express');
const data = require('../data');

const router = express.Router();

/** Values every customer page needs (header, footer, SEO). */
async function common(req, extra = {}) {
  const [settings, hours] = await Promise.all([data.getSettings(), data.getHours()]);
  const base = `${req.protocol}://${req.get('host')}`;
  const place = encodeURIComponent(settings.maps_query || settings.address || '');
  return {
    settings,
    hours,
    status: data.openStatus(hours),
    canonical: base + req.path,
    baseUrl: base,
    path: req.path,
    mapsLink: `https://www.google.com/maps/search/?api=1&query=${place}`,
    mapsEmbed: `https://www.google.com/maps?q=${place}&output=embed`,
    whatsappLink: settings.whatsapp
      ? `https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(`Hi ${settings.cafe_name}!`)}`
      : '',
    telLink: settings.phone ? `tel:${settings.phone.replace(/[^\d+]/g, '')}` : '',
    ...extra,
  };
}

// Customer pages always show the latest menu, so don't let CDNs/browsers cache the HTML for long.
router.use((req, res, next) => {
  res.set('Cache-Control', 'public, max-age=0, must-revalidate');
  next();
});

router.get('/', async (req, res) => {
  const [banners, popular, offers] = await Promise.all([
    data.getActiveBanners(), data.getPopularItems(8), data.getCurrentOffers(),
  ]);
  res.render('home', await common(req, {
    page: 'home',
    title: null,
    banners,
    popular,
    offers,
    ogImage: banners[0]?.image_url,
  }));
});

router.get('/menu', async (req, res) => {
  const menu = await data.getPublicMenu();
  const wanted = String(req.query.category || '');
  const selected = menu.some((c) => c.slug === wanted) ? wanted : 'all';
  res.render('menu', await common(req, {
    page: 'menu',
    title: 'Menu',
    description: 'Explore the full menu at The Daily Brew – coffee, tea, breakfast, burgers, mains, desserts and fresh bakes, with prices in ₹.',
    menu,
    selected,
    itemCount: menu.reduce((n, c) => n + c.items.length, 0),
  }));
});

router.get('/offers', async (req, res) => {
  res.render('offers', await common(req, {
    page: 'offers',
    title: 'Special Offers',
    description: 'Current combos, discounts and special offers at The Daily Brew.',
    offers: await data.getCurrentOffers(),
  }));
});

router.get('/contact', async (req, res) => {
  res.render('contact', await common(req, {
    page: 'contact',
    title: 'Visit Us',
    description: 'Address, opening hours, phone, WhatsApp and directions to The Daily Brew.',
  }));
});

router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /admin\nSitemap: ${req.protocol}://${req.get('host')}/sitemap.xml\n`);
});

router.get('/sitemap.xml', (req, res) => {
  const base = `${req.protocol}://${req.get('host')}`;
  const urls = ['/', '/menu', '/offers', '/contact']
    .map((p) => `<url><loc>${base}${p}</loc><changefreq>weekly</changefreq></url>`).join('');
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
});

router.common = common;
module.exports = router;
