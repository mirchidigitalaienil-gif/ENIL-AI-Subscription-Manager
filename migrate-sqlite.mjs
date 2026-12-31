// Copies an existing SQLite workspace into an empty PostgreSQL database.
//   DATABASE_URL=postgresql://... node migrate-sqlite.mjs path/to/enil.sqlite
// The SQLite file is only read. Stop the app first so nothing changes mid-copy.
// Sign-in sessions are not copied: everyone signs in again.
import { DatabaseSync } from 'node:sqlite';
import { openStore } from './store.mjs';

const TABLES = ['teams', 'users', 'subscriptions', 'documents', 'approvals', 'allocations',
  'licenses', 'applications', 'settings', 'reminders', 'dismissals'];
const WITH_ID = ['teams', 'users', 'subscriptions', 'documents', 'approvals', 'applications', 'reminders'];

const source = process.argv[2];
if (!source) throw new Error('Usage: node migrate-sqlite.mjs path/to/enil.sqlite');
const old = new DatabaseSync(source, { readOnly: true });
const { db, get, run, transaction } = openStore(process.env.DATABASE_URL, process.env.APP_TIMEZONE || 'UTC');
const count = table => get(`SELECT count(*) AS n FROM ${table}`).n;

try {
  transaction(() => {
    const used = TABLES.filter(table => table !== 'settings' && count(table));
    if (used.length) throw new Error('The PostgreSQL database already has data in: ' + used.join(', '));
    run('DELETE FROM settings');
    const present = new Set(old.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
    for (const table of TABLES) {
      const rows = present.has(table) ? old.prepare(`SELECT * FROM ${table}`).all() : [];
      for (const row of rows) {
        const columns = Object.keys(row);
        run(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
          ...columns.map(column => row[column] instanceof Uint8Array ? Buffer.from(row[column]) : row[column]));
      }
      if (count(table) !== rows.length) throw new Error(`Row count differs for ${table}`);
      // New rows must be numbered after the copied ones.
      if (WITH_ID.includes(table) && rows.length) {
        get(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT max(id) FROM ${table}))`);
      }
      console.log(`${table}: ${rows.length}`);
    }
  });
  console.log('Copy complete.');
} finally {
  old.close();
  db.close();
}
