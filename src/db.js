'use strict';
/*
 * Database access.
 *
 * - Locally (default): a SQLite file in ./data using Node's built-in node:sqlite.
 * - In production / on Vercel: a hosted libSQL database (Turso) when
 *   TURSO_DATABASE_URL is set. Vercel's filesystem is temporary, so a hosted
 *   database is required there.
 *
 * Both are exposed through the same small async API:
 *   await db.get(sql, ...args)    -> first row or undefined
 *   await db.all(sql, ...args)    -> array of rows
 *   await db.run(sql, ...args)    -> { changes, lastInsertRowid }
 *   await db.batch([[sql, args], ...])  -> runs statements in one transaction
 */
const path = require('node:path');
const fs = require('node:fs');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL UNIQUE,
  slug        TEXT NOT NULL UNIQUE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS menu_items (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id  INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  price_paise  INTEGER NOT NULL CHECK (price_paise >= 0),
  image_url    TEXT,
  is_veg       INTEGER NOT NULL DEFAULT 1,
  is_available INTEGER NOT NULL DEFAULT 1,
  is_popular   INTEGER NOT NULL DEFAULT 0,
  is_archived  INTEGER NOT NULL DEFAULT 0,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_items_category ON menu_items(category_id);
CREATE TABLE IF NOT EXISTS offers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  title          TEXT NOT NULL,
  description    TEXT NOT NULL DEFAULT '',
  discount_label TEXT NOT NULL DEFAULT '',
  image_url      TEXT,
  valid_from     TEXT,
  valid_until    TEXT,
  is_active      INTEGER NOT NULL DEFAULT 1,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS banners (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL,
  subtitle    TEXT NOT NULL DEFAULT '',
  image_url   TEXT,
  button_text TEXT NOT NULL DEFAULT '',
  button_link TEXT NOT NULL DEFAULT '',
  is_active   INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS opening_hours (
  day        INTEGER PRIMARY KEY CHECK (day BETWEEN 0 AND 6),
  open_time  TEXT NOT NULL DEFAULT '08:00',
  close_time TEXT NOT NULL DEFAULT '22:00',
  is_closed  INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  admin_id   INTEGER NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  csrf_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
`;

// node:sqlite and libSQL cannot bind booleans/undefined.
const norm = (args) => args.map((a) => (a === undefined ? null : typeof a === 'boolean' ? (a ? 1 : 0) : a));

function localDriver() {
  const { DatabaseSync } = require('node:sqlite');
  // On Vercel without Turso we can only write to /tmp, which is wiped regularly (demo mode).
  const dir = process.env.VERCEL ? '/tmp' : path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const file = process.env.DB_PATH || path.join(dir, 'dailybrew.db');
  const conn = new DatabaseSync(file);
  conn.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  return {
    kind: `SQLite file (${path.relative(process.cwd(), file)})`,
    async exec(sql) { conn.exec(sql); },
    async get(sql, ...a) { return conn.prepare(sql).get(...norm(a)); },
    async all(sql, ...a) { return conn.prepare(sql).all(...norm(a)); },
    async run(sql, ...a) {
      const r = conn.prepare(sql).run(...norm(a));
      return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
    },
    async batch(stmts) {
      conn.exec('BEGIN');
      try {
        for (const [sql, a = []] of stmts) conn.prepare(sql).run(...norm(a));
        conn.exec('COMMIT');
      } catch (e) {
        conn.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

function remoteDriver() {
  // The /web build uses plain HTTPS (no native binaries) – ideal for serverless.
  const { createClient } = require('@libsql/client/web');
  const client = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
  const toObjects = (rs) => rs.rows.map((row) => Object.fromEntries(rs.columns.map((c, i) => [c, row[i]])));
  const exec = (sql, a) => client.execute({ sql, args: norm(a) });
  return {
    kind: 'Turso (hosted libSQL)',
    async exec(sql) { await client.executeMultiple(sql); },
    async get(sql, ...a) { return toObjects(await exec(sql, a))[0]; },
    async all(sql, ...a) { return toObjects(await exec(sql, a)); },
    async run(sql, ...a) {
      const r = await exec(sql, a);
      return { changes: r.rowsAffected, lastInsertRowid: Number(r.lastInsertRowid ?? 0) };
    },
    async batch(stmts) {
      await client.batch(stmts.map(([sql, a = []]) => ({ sql, args: norm(a) })), 'write');
    },
  };
}

const db = process.env.TURSO_DATABASE_URL ? remoteDriver() : localDriver();

/** Where data lives, and whether it survives redeploys (shown as a warning in the dashboard). */
const storage = {
  database: db.kind,
  temporaryDatabase: !!process.env.VERCEL && !process.env.TURSO_DATABASE_URL,
  uploadsDisabled: !!process.env.VERCEL && !process.env.BLOB_READ_WRITE_TOKEN,
};

/** Creates tables and inserts sample data on first run. Safe to call many times. */
let readyPromise = null;
function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await db.exec(SCHEMA);
      const { n } = await db.get('SELECT COUNT(*) AS n FROM categories');
      if (Number(n) === 0) {
        try {
          await db.batch(require('./seed')());
        } catch (e) {
          // Another server instance may have seeded at the same moment.
          const again = await db.get('SELECT COUNT(*) AS n FROM categories');
          if (Number(again.n) === 0) throw e;
        }
      }
    })().catch((e) => { readyPromise = null; throw e; });
  }
  return readyPromise;
}

module.exports = { db, ready, storage };
