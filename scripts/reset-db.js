'use strict';
// Deletes the database so the sample data is re-created on next start.
// Uploaded images in /uploads are kept. The owner account is re-created from .env.
const fs = require('node:fs');
const path = require('node:path');
const dir = path.join(__dirname, '..', 'data');
for (const f of ['dailybrew.db', 'dailybrew.db-wal', 'dailybrew.db-shm']) {
  fs.rmSync(path.join(dir, f), { force: true });
}
console.log('Database reset. Start the server to re-create sample data.');
