'use strict';
// Small, dependency-free input validation helpers.

class ValidationError extends Error {
  constructor(errors) {
    super(Object.values(errors)[0] || 'Please check the form and try again.');
    this.errors = errors;
    this.status = 400;
  }
}

function makeValidator(body = {}) {
  const errors = {};
  const out = {};
  const raw = (k) => (body[k] === undefined || body[k] === null ? '' : String(body[k]).trim());

  const v = {
    text(key, label, { required = false, max = 200, min = 0 } = {}) {
      const s = raw(key);
      if (required && !s) errors[key] = `${label} is required.`;
      else if (s.length > max) errors[key] = `${label} must be ${max} characters or fewer.`;
      else if (s && s.length < min) errors[key] = `${label} must be at least ${min} characters.`;
      out[key] = s;
      return v;
    },
    price(key, label) {
      const s = raw(key).replace(/[₹,\s]/g, '');
      const n = Number(s);
      if (!s) errors[key] = `${label} is required.`;
      else if (!Number.isFinite(n) || n < 0) errors[key] = `${label} must be a positive number.`;
      else if (n > 100000) errors[key] = `${label} looks too high (max ₹1,00,000).`;
      else if (!/^\d+(\.\d{1,2})?$/.test(s)) errors[key] = `${label} can have at most 2 decimal places.`;
      out[key] = Math.round(n * 100);
      return v;
    },
    int(key, label, { min = 0, max = 100000, required = false, def = 0 } = {}) {
      const s = raw(key);
      if (!s) {
        if (required) errors[key] = `${label} is required.`;
        out[key] = def;
        return v;
      }
      const n = Number(s);
      if (!Number.isInteger(n) || n < min || n > max) errors[key] = `${label} must be a whole number between ${min} and ${max}.`;
      out[key] = n;
      return v;
    },
    bool(key) {
      const s = raw(key).toLowerCase();
      out[key] = ['1', 'true', 'on', 'yes'].includes(s) ? 1 : 0;
      return v;
    },
    date(key, label) {
      const s = raw(key);
      if (s && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s)))) errors[key] = `${label} must be a valid date.`;
      out[key] = s || null;
      return v;
    },
    time(key, label) {
      const s = raw(key);
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) errors[key] = `${label} must be a time like 08:30.`;
      out[key] = s;
      return v;
    },
    /** http(s) URL or empty. */
    url(key, label, { max = 500 } = {}) {
      const s = raw(key);
      if (s) {
        let ok = false;
        try { ok = ['http:', 'https:'].includes(new URL(s).protocol); } catch { ok = false; }
        if (!ok || s.length > max) errors[key] = `${label} must be a full web address starting with https://`;
      }
      out[key] = s;
      return v;
    },
    /** Site-relative link (/menu) or http(s) URL. */
    link(key, label) {
      const s = raw(key);
      if (s && !(/^\/(?!\/)[\w\-./?=&%#]*$/.test(s))) return v.url(key, label);
      out[key] = s;
      return v;
    },
    /** Image path: an uploaded file (/uploads/...) or an https URL. */
    image(key, label) {
      const s = raw(key);
      if (s && !/^\/uploads\/[a-f0-9]{32}\.webp$/.test(s)) return v.url(key, label);
      out[key] = s || null;
      return v;
    },
    email(key, label, { required = false } = {}) {
      const s = raw(key);
      if (required && !s) errors[key] = `${label} is required.`;
      else if (s && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) || s.length > 200)) errors[key] = `${label} must be a valid email address.`;
      out[key] = s;
      return v;
    },
    phone(key, label) {
      const s = raw(key);
      if (s && !/^\+?[\d\s\-()]{7,20}$/.test(s)) errors[key] = `${label} must be a valid phone number.`;
      out[key] = s;
      return v;
    },
    check(cond, key, message) {
      if (!cond && !errors[key]) errors[key] = message;
      return v;
    },
    done() {
      if (Object.keys(errors).length) throw new ValidationError(errors);
      return out;
    },
    values: out,
    errors,
  };
  return v;
}

const slugify = (s) =>
  String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

module.exports = { makeValidator, ValidationError, slugify };
