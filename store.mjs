import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { localDate, addDays, cycleTotal } from './public/shared.mjs';

export function passwordHash(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}

export function passwordMatches(password, hash) {
  if (!hash) return false;
  return timingSafeEqual(Buffer.from(hash), Buffer.from(passwordHash(password, hash.split(':')[0])));
}

export function openStore(path, timezone) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS teams (id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, color TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE COLLATE NOCASE, teamId INTEGER REFERENCES teams(id), role TEXT NOT NULL, password TEXT);
    CREATE TABLE IF NOT EXISTS subscriptions (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, vendor TEXT NOT NULL, plan TEXT NOT NULL,
      teamId INTEGER NOT NULL REFERENCES teams(id), ownerId INTEGER NOT NULL REFERENCES users(id),
      startDate TEXT NOT NULL, endDate TEXT NOT NULL, renewalDate TEXT NOT NULL, billingCycle TEXT NOT NULL,
      cost REAL NOT NULL, currency TEXT NOT NULL, seats INTEGER NOT NULL, status TEXT NOT NULL,
      createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subscriptionId INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, filename TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL,
      uploadedBy INTEGER NOT NULL REFERENCES users(id), uploadedAt TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS documents_subscription ON documents(subscriptionId);
    CREATE TABLE IF NOT EXISTS approvals (
      id INTEGER PRIMARY KEY, subscriptionId INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      requesterId INTEGER NOT NULL REFERENCES users(id), reviewerId INTEGER NOT NULL REFERENCES users(id),
      startDate TEXT NOT NULL, endDate TEXT NOT NULL, status TEXT NOT NULL, requestComments TEXT NOT NULL,
      reviewComments TEXT NOT NULL, requestedAt TEXT NOT NULL, reviewedAt TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending_approval ON approvals(subscriptionId) WHERE status = 'Pending';
    CREATE TABLE IF NOT EXISTS allocations (
      subscriptionId INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      teamId INTEGER NOT NULL REFERENCES teams(id), seats INTEGER NOT NULL, PRIMARY KEY(subscriptionId, teamId)
    );
    CREATE TABLE IF NOT EXISTS licenses (
      subscriptionId INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      userId INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL, lastActive TEXT, role TEXT NOT NULL DEFAULT 'Member', PRIMARY KEY(subscriptionId, userId)
    );
    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, features TEXT NOT NULL,
      teamId INTEGER NOT NULL REFERENCES teams(id), ownerId INTEGER NOT NULL REFERENCES users(id),
      status TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY, subscriptionId INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, targetDate TEXT NOT NULL, leadDays INTEGER NOT NULL, dueDate TEXT NOT NULL,
      status TEXT NOT NULL, sentAt TEXT, closed INTEGER NOT NULL DEFAULT 0, UNIQUE(subscriptionId, kind, targetDate, leadDays)
    );
    CREATE TABLE IF NOT EXISTS dismissals (
      userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reminderId INTEGER NOT NULL REFERENCES reminders(id) ON DELETE CASCADE, dismissedAt TEXT NOT NULL, PRIMARY KEY(userId, reminderId)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, userId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expiresAt INTEGER NOT NULL
    );
  `);
  // Imported directory entries may lack emails, and contracts may be incomplete.
  if (!db.prepare('PRAGMA table_info(subscriptions)').all().some(column => column.name === 'purpose')) {
    db.exec('PRAGMA foreign_keys=OFF; BEGIN IMMEDIATE');
    try {
      for (const table of ['users','subscriptions']) {
        const original = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name=?").get(table).sql;
        const optional = table === 'users' ? ['email'] :
          ['teamId','ownerId','startDate','endDate','renewalDate','cost','currency','seats'];
        let schema = original.replace(table,table+'_next');
        for (const field of optional) {
          schema = schema.replace(new RegExp('('+field+' [A-Z ]+?) NOT NULL','i'),'$1');
        }
        db.exec(schema);
        db.exec(`INSERT INTO ${table}_next SELECT * FROM ${table};
          DROP TABLE ${table};
          ALTER TABLE ${table}_next RENAME TO ${table};`);
      }
      db.exec("ALTER TABLE subscriptions ADD COLUMN purpose TEXT NOT NULL DEFAULT ''");
      if (db.prepare('PRAGMA foreign_key_check').get()) throw Error('Invalid references during migration');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    } finally {
      db.exec('PRAGMA foreign_keys=ON');
    }
  }
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const insert = (table, row) => {
    const keys = Object.keys(row);
    return Number(run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...Object.values(row)).lastInsertRowid);
  };
  const transaction = action => {
    if (db.isTransaction) return action();
    db.exec('BEGIN IMMEDIATE');
    try {
      const value = action();
      db.exec('COMMIT');
      return value;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  transaction(() => {
    const columns = all('PRAGMA table_info(applications)');
    if (!columns.some(column => column.name === 'launchUrl')) {
      run("ALTER TABLE applications ADD COLUMN launchUrl TEXT NOT NULL DEFAULT ''");
    }
    if (!columns.some(column => column.name === 'thumbnailUrl')) {
      run("ALTER TABLE applications ADD COLUMN thumbnailUrl TEXT NOT NULL DEFAULT ''");
    }
  });
  if (!all('PRAGMA table_info(licenses)').some(column => column.name === 'role')) {
    run("ALTER TABLE licenses ADD COLUMN role TEXT NOT NULL DEFAULT 'Member'");
  }
  if (!all('PRAGMA table_info(licenses)').some(column => column.name === 'subscriptionEmail')) {
    transaction(() => {
      run('ALTER TABLE licenses ADD COLUMN subscriptionEmail TEXT');
      run("UPDATE users SET role='Member' WHERE role='Viewer' AND email IS NULL AND password IS NULL");
    });
  }
  run("INSERT OR IGNORE INTO settings VALUES ('timezone', ?), ('leadTimes', '[30,14,7,1]')", timezone);
  return { db, get, all, run, insert, transaction };
}

export function seedDemo(store) {
  const { get, insert, transaction } = store;
  if (get('SELECT id FROM users LIMIT 1')) return;
  transaction(() => {
    const now = new Date().toISOString();
    const today = localDate(get("SELECT value FROM settings WHERE key='timezone'").value);
    const teams = ['Engineering', 'Design', 'Marketing', 'Product', 'Operations'];
    const colors = ['#7555e9', '#ee7ca2', '#42b59a', '#f0a24d', '#5e95ed'];
    teams.forEach((name, index) => insert('teams', { name, color: colors[index] }));
    const names = ['Alex Morgan', 'Jordan Lee', 'Taylor Kim', 'Sam Rivera', 'Casey Chen', 'Maya Patel', 'Elliot Park', 'Nina Brooks', 'Theo James', 'Amara Singh', 'Luca Rossi', 'Ivy Santos', 'Miles Reed', 'Zoe Martin', 'Isaac King', 'Leah Ali', 'Jules Brown', 'Riya Kapoor', 'Avery Morgan', 'Noah Wilson', 'Sofia Garcia', 'Kai Lewis', 'Drew Hall', 'Remy Scott'];
    names.forEach((name, index) => {
      const email = ['admin', 'manager', 'viewer'][index] ?? name.toLowerCase().replace(' ', '.');
      insert('users', {
        name, email: email + '@enil.demo', teamId: index < 3 ? 1 : index % 5 + 1,
        role: index === 5 ? 'Admin' : (['Admin', 'Manager', 'Viewer'][index] ?? 'Viewer'),
        password: index < 3 || index === 5 ? passwordHash('EnilDemo2026!') : null
      });
    });
    const tools = [
      ['ChatGPT', 'OpenAI', 'Team', 1, 600, 20, 17, 8],
      ['Claude', 'Anthropic', 'Team', 4, 450, 15, 12, 16],
      ['GitHub Copilot', 'GitHub', 'Business', 1, 380, 20, 16, 48],
      ['Midjourney', 'Midjourney', 'Pro', 2, 240, 4, 3, 22],
      ['Perplexity', 'Perplexity AI', 'Enterprise', 5, 400, 10, 7, 54],
      ['Jasper', 'Jasper AI', 'Pro', 3, 345, 5, 2, 76],
      ['Notion AI', 'Notion', 'Business', 4, 1920, 12, 9, 123],
      ['Runway', 'Runway AI', 'Standard', 2, 144, 8, 3, 87],
      ['Grammarly', 'Grammarly', 'Business', 5, 1800, 10, 6, 111],
      ['ElevenLabs', 'ElevenLabs', 'Growth', 3, 110, 5, 2, 28],
      ['Gamma', 'Gamma Tech', 'Plus', 4, 90, 9, 4, 91],
      ['Higgsfield', 'Higgsfield AI', 'Creator', 3, 129, 3, 0, 146],
      ['Adobe Firefly', 'Adobe', 'Premium', 2, 200, 5, 0, -12]
    ];
    const people = store.all('SELECT id, teamId FROM users');
    tools.forEach(([name, vendor, plan, teamId, cost, seats, used, remaining], index) => {
      const ownerId = people.find(user => user.teamId === teamId).id;
      const startDate = addDays(today, -(180 - index * 13));
      const endDate = addDays(today, remaining + (remaining > 0 ? 4 : 0));
      const renewalDate = addDays(today, remaining);
      const status = index === 11 ? 'Pending Approval' : 'Active';
      const subscriptionId = insert('subscriptions', {
        name, vendor, plan, teamId, ownerId, startDate, endDate, renewalDate,
        billingCycle: [6, 8].includes(index) ? 'Annual' : 'Monthly',
        cost, currency: 'USD', seats, status, createdAt: now, updatedAt: now
      });
      const next = teamId % 5 + 1;
      const second = next % 5 + 1;
      const teamOrder = [teamId, next, second, second % 5 + 1, (second + 1) % 5 + 1];
      const candidates = teamOrder.flatMap(id => people.filter(user => user.teamId === id)).slice(0, used);
      const allocated = new Map([[teamId, seats - candidates.filter(user => user.teamId !== teamId).length]]);
      candidates.forEach(({ id, teamId: assignedTeam }, userIndex) => {
        if (assignedTeam !== teamId) allocated.set(assignedTeam, (allocated.get(assignedTeam) ?? 0) + 1);
        insert('licenses', { subscriptionId, userId: id, status: 'Active', role: userIndex === 0 ? 'Admin' : userIndex % 7 === 0 ? 'Viewer' : 'Member', lastActive: addDays(today, -(userIndex % 6 === 5 ? 42 : userIndex % 9)) });
      });
      if (index === 5) allocated.set(teamId, seats + 1);
      for (const [id, count] of allocated) insert('allocations', { subscriptionId, teamId: id, seats: count });
      insert('approvals', {
        subscriptionId, requesterId: ownerId, reviewerId: 1, startDate, endDate: addDays(endDate, index === 3 ? -7 : 0),
        status: index === 11 ? 'Pending' : 'Approved',
        requestComments: index === 11 ? 'Requesting seats for the creative production team.' : 'Budget confirmed with the department lead.',
        reviewComments: index === 11 ? '' : 'Approved within the team software budget.',
        requestedAt: startDate + 'T10:00:00.000Z', reviewedAt: index === 11 ? null : startDate + 'T13:00:00.000Z'
      });
    });
  });
}

export function withTotals(subscription, licenses) {
  const active = licenses.filter(item => item.subscriptionId === subscription.id && item.status === 'Active').length;
  return { ...subscription, seatsUsed: active, totalCost: subscription.cost == null || !subscription.startDate || !subscription.endDate ? null : cycleTotal(subscription.startDate, subscription.endDate, subscription.billingCycle, subscription.cost) };
}
