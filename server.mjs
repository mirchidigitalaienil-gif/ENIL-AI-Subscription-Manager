import { template, records, inspectWorkbook, sheets } from './workbook.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { openStore, passwordHash, passwordMatches, seedDemo, withTotals } from './store.mjs';
import { currencies, statuses, addDays, dateGap, displayStatus, isLive, localDate, nextApprovalExpiry, renewalDueDate } from './public/shared.mjs';
import { buildReport, toCsv, toPdf } from './report.mjs';

const demo = process.argv.includes('--demo') && process.env.ENIL_TEST_FIXTURES === '1';
const localSetup = !demo && !process.env.ADMIN_EMAIL && !process.env.ADMIN_PASSWORD &&
  (!process.env.HOST || process.env.HOST === '127.0.0.1') && !process.env.APP_ORIGIN;
const needsSetup = () => localSetup && !get('SELECT id FROM users LIMIT 1');
const secure = process.env.SECURE_COOKIES === '1';
const timezone = process.env.APP_TIMEZONE || 'UTC';
localDate(timezone);
const project = fileURLToPath(new URL('.', import.meta.url));
const store = openStore(process.env.DATABASE_URL, timezone);
const { all, get, run, insert, transaction } = store;
const mode = demo ? 'demo' : 'production';
run("INSERT INTO settings VALUES ('mode', ?) ON CONFLICT DO NOTHING", mode);
if (get("SELECT value FROM settings WHERE key='mode'").value !== mode) {
  throw new Error('Choose a separate database for demo and production mode.');
}
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';
const SESSION_AGE = 12 * 60 * 60;
const dummyHash = passwordHash(randomBytes(32).toString('hex'));
const loginAttempts = new Map();
const brandFiles = ['enil-ai.svg','enil-icon.svg','chatgpt.svg','claude.svg','suno.svg',
  'elevenlabs.svg','higgsfield.png','github-copilot.svg','notion-ai.svg','perplexity.svg','grammarly.svg','finance-reco-hub.png'];
const publicFiles = new Map([
  ...brandFiles.map(file => ['/brands/' + file, ['brands/' + file, file.endsWith('.svg') ? 'image/svg+xml' : 'image/png']]),
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/smart.mjs', ['smart.mjs', 'text/javascript; charset=utf-8']],
  ['/app.mjs', ['app.mjs', 'text/javascript; charset=utf-8']],
  ['/shared.mjs', ['shared.mjs', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);

if (demo) seedDemo(store);
if (!demo && !needsSetup() && !get("SELECT id FROM users WHERE role='Admin' AND password IS NOT NULL")) {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) || !password || password.length < 12 || password.length > 128) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) to create the first admin, or run npm run demo.');
  }
  insert('users', { name: 'Administrator', email: email.trim().toLowerCase(), role: 'Admin', teamId: null, password: passwordHash(password) });
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function check(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}
function clean(value, label, max = 120, optional = false) {
  check(typeof value === 'string' && (optional || value.trim()) && value.trim().length <= max, `${label} must contain ${optional ? 'at most' : '1 to'} ${max} characters.`);
  return value.trim();
}
function checkedPassword(value, optional = false) {
  check(typeof value === 'string' && (optional || value.length > 0) && value.length <= 128, 'Enter a password of at most 128 characters.');
  return value;
}
function applicationUrl(value, label, protocols) {
  const input = clean(value, label, 2048, true);
  if (!input) return '';
  const url = URL.parse(input);
  check(url && protocols.includes(url.protocol) && !url.username && !url.password,
    `Enter a valid ${label.toLowerCase()} (${protocols.join(' or ')}).`);
  return input;
}
function number(value, label, min, max, integer = true) {
  check(typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)), `${label} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}.`);
  return value;
}
function choice(value, options, label) {
  check(options.includes(value), `Select a valid ${label}.`);
  return value;
}
function date(value, label) {
  check(typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && addDays(value, 0) === value, `${label} must be a valid date.`);
  return value;
}
function existing(table, id, label) {
  const row = get(`SELECT * FROM ${table} WHERE id=?`, id);
  check(row, `${label} was not found.`, 404);
  return row;
}
function update(table, id, row) {
  run(`UPDATE ${table} SET ${Object.keys(row).map(key => key + '=?').join(',')} WHERE id=?`, ...Object.values(row), id);
}
function account(row) {
  return { id: row.id, name: row.name, email: row.email, teamId: row.teamId, role: row.role };
}
function mustAdmin(actor) { check(actor.role === 'Admin', 'Administrator access is required.', 403); }
function mustWrite(actor) { check(['Admin', 'Manager'].includes(actor.role), 'Your account has read-only access.', 403); }
function teamAccess(actor, teamId) { return actor.role !== 'Manager' || actor.teamId === teamId; }
function scope(actor, subscription) {
  if (actor.role === 'Member') return Boolean(get("SELECT 1 FROM licenses WHERE subscriptionId=? AND userId=? AND status<>'Revoked'",subscription.id,actor.id));
  if (actor.role === 'Manager' && get("SELECT 1 FROM licenses JOIN users ON users.id=licenses.userId WHERE subscriptionId=? AND users.teamId=? AND licenses.status IN ('Active','Listed')",subscription.id,actor.teamId)) return true;
  return teamAccess(actor, subscription.teamId) || Boolean(get('SELECT 1 FROM allocations WHERE subscriptionId=? AND teamId=? AND seats>0', subscription.id, actor.teamId));
}
function owned(actor, subscription) {
  mustWrite(actor);
  check(teamAccess(actor, subscription.teamId), 'Only the owning department can edit this subscription.', 403);
}
function settings() {
  const rows = Object.fromEntries(all('SELECT * FROM settings').map(row => [row.key, row.value]));
  return { timezone: rows.timezone, leadTimes: JSON.parse(rows.leadTimes) };
}
function syncReminders() {
  const { timezone, leadTimes } = settings();
  const today = localDate(timezone);
  transaction(() => {
    // Keep sent and dismissed history when a subscription date or configuration changes.
    run('UPDATE reminders SET closed=1 WHERE closed=0');
    for (const sub of all("SELECT * FROM subscriptions WHERE status NOT IN ('Cancelled', 'Expired') AND endDate>=?", today)) {
      const due = renewalDueDate(sub);
      const targets = [['Renewal', due]];
      if (sub.endDate !== due) targets.push(['Expiry', sub.endDate]);
      const approvals = all("SELECT startDate,endDate,status FROM approvals WHERE subscriptionId=? AND status='Approved' AND endDate>=?", sub.id, today);
      const approvalEnd = nextApprovalExpiry(approvals, today);
      if (approvalEnd) targets.push(['Approval expiry', approvalEnd]);
      for (const [kind, target] of targets) {
        if (!target || target < today) continue;
        for (const lead of leadTimes) {
          run(`INSERT INTO reminders (subscriptionId,kind,targetDate,leadDays,dueDate,status)
            VALUES (?,?,?,?,?,'Pending') ON CONFLICT(subscriptionId,kind,targetDate,leadDays) DO UPDATE SET closed=0`,
          sub.id, kind, target, lead, addDays(target, -lead));
        }
      }
    }
    run("UPDATE reminders SET status='Sent', sentAt=? WHERE status='Pending' AND closed=0 AND dueDate<=?", new Date().toISOString(), today);
    run("DELETE FROM reminders WHERE status='Pending' AND closed=1");
  });
}
function teamUsage(subs, allocations, licenses, today) {
  const result = [];
  for (const sub of subs.filter(item => isLive(item, today))) {
    const rows = new Map();
    function department(teamId) {
      if (!rows.has(teamId)) rows.set(teamId, { teamId, subscriptionId:sub.id, allocated:0, used:0, recent:0 });
      return rows.get(teamId);
    }
    for (const item of allocations) {
      if (item.subscriptionId === sub.id) department(item.teamId).allocated = item.seats;
    }
    for (const license of licenses) {
      if (license.subscriptionId !== sub.id || license.status !== 'Active') continue;
      const row = department(license.teamId);
      row.used++;
      if (license.lastActive && dateGap(license.lastActive, today) < 30) row.recent++;
    }
    const owner = department(sub.teamId);
    const total = [...rows.values()].reduce((sum, row) => sum + row.allocated, 0);
    owner.unallocated = Math.max(0, sub.seats - total);
    const monthly = sub.cost / (sub.billingCycle === 'Annual' ? 12 : 1);
    for (const row of rows.values()) {
      row.monthly = monthly * (row.allocated + (row.unallocated || 0)) / Math.max(total, sub.seats);
      result.push(row);
    }
  }
  return result;
}

function billingFiles(actor) {
  if (!['Admin','Manager','Finance'].includes(actor.role)) return [];
  return all(`SELECT d.id,d.subscriptionId,d.kind,d.filename,d.uploadedAt,length(d.content) AS bytes,
    u.name AS uploader,s.teamId FROM documents d JOIN users u ON u.id=d.uploadedBy
    JOIN subscriptions s ON s.id=d.subscriptionId ORDER BY d.id DESC`)
    .filter(row => teamAccess(actor,row.teamId));
}

async function receiveDocument(req,actor,subscriptionId,params) {
  owned(actor,existing('subscriptions',subscriptionId,'Subscription'));
  const kind = choice(params.get('kind'),['Invoice','Payment receipt'],'document type');
  const filename = clean(params.get('name'),'File name',200);
  check(!/[\\/\x00-\x1f]/.test(filename),'Invalid file name.');
  check(req.headers['content-type'] === 'application/octet-stream','Choose a file.');
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    check(size <= 10*1024*1024,'Maximum file size is 10 MB.',413);
    parts.push(chunk);
  }
  const content = Buffer.concat(parts);
  const formats = [
    ['pdf','255044462d','application/pdf'],
    ['png','89504e470d0a1a0a','image/png'],
    ['jpg','ffd8ff','image/jpeg'],
    ['jpeg','ffd8ff','image/jpeg']
  ];
  const format = formats.find(([extension,signature]) => filename.toLowerCase().endsWith('.'+extension) &&
    content.subarray(0,8).toString('hex').startsWith(signature));
  check(format,'Upload a PDF, PNG or JPEG with a matching file extension.');
  const current = get('SELECT users.* FROM sessions JOIN users ON users.id=sessions.userId WHERE token=? AND expiresAt>?',session(req),Date.now());
  check(current && current.id === actor.id,'Sign in again.',401);
  owned(current,existing('subscriptions',subscriptionId,'Subscription'));
  return insert('documents',{subscriptionId,kind,filename,mime:format[2],content,uploadedBy:actor.id,uploadedAt:new Date().toISOString()});
}

function snapshot(actor) {
  const documents = billingFiles(actor);
  if (actor.role === 'Finance') return {
    actor, documents, settings:settings(), today:localDate(settings().timezone),
    teams:all('SELECT id,name FROM teams ORDER BY id'),
    subscriptions:all('SELECT id,name,vendor,plan,teamId,currency FROM subscriptions ORDER BY id')
  };
  const config = settings();
  const today = localDate(config.timezone);
  const subs = all('SELECT * FROM subscriptions ORDER BY id').filter(sub => scope(actor, sub));
  const ids = new Set(subs.map(sub => sub.id));
  const scopedRows = (table, order = 'id') => all(`SELECT * FROM ${table} ORDER BY ${order}`).filter(row => ids.has(row.subscriptionId));
  const approvals = scopedRows('approvals');
  const allocations = scopedRows('allocations', 'subscriptionId,teamId');
  const licenseRows = all('SELECT licenses.*, users.teamId FROM licenses JOIN users ON users.id=licenses.userId ORDER BY subscriptionId,userId')
    .filter(row => ids.has(row.subscriptionId));
  const licenses = licenseRows.filter(row => actor.role === 'Member' ? row.userId === actor.id : teamAccess(actor, row.teamId))
    .map(row => ({...row,subscriptionEmail: ['Admin','Manager'].includes(actor.role) || row.userId === actor.id ? row.subscriptionEmail : null}));
  const dismissals = new Set(all('SELECT reminderId FROM dismissals WHERE userId=?', actor.id).map(row => row.reminderId));
  const reminders = scopedRows('reminders')
    .filter(row => row.closed === 0 || row.status === 'Sent')
    .map(row => ({ ...row, status: dismissals.has(row.id) ? 'Dismissed' : row.status }));
  const people = all('SELECT id,name,email,teamId,role FROM users ORDER BY name');
  const names = new Map(people.map(person => [person.id, person.name]));
  const activePeople = new Map();
  const liveById = new Map(subs.filter(sub => isLive(sub, today)).map(sub => [sub.id, sub]));
  for (const license of licenseRows) {
    const sub = liveById.get(license.subscriptionId);
    if (!sub || license.status !== 'Active' || !license.lastActive || dateGap(license.lastActive, today) >= 30) continue;
    if (!activePeople.has(sub.currency)) activePeople.set(sub.currency, new Set());
    activePeople.get(sub.currency).add(license.userId);
  }
  const activeUsersByCurrency = Object.fromEntries([...activePeople].map(([currency, ids]) => [currency, ids.size]));
  return {
    ...(actor.role === 'Company Head' ? { teamUsage:teamUsage(subs, allocations, licenseRows, today) } : {}),
    applications: all('SELECT * FROM applications ORDER BY name').filter(item => actor.role === 'Member' ? item.teamId === actor.teamId : teamAccess(actor, item.teamId)),
    actor, demo, today, documents, activeUsersByCurrency, settings: config, teams: all('SELECT * FROM teams ORDER BY id'),
    users: people.filter(user => actor.role === 'Member' ? actor.id === user.id : teamAccess(actor, user.teamId)),
    reviewers: all("SELECT id,name FROM users WHERE role='Admin' AND password IS NOT NULL ORDER BY name"),
    subscriptions: subs.map(sub => ({
      ...withTotals(sub, licenseRows), owner: names.get(sub.ownerId), displayStatus: displayStatus(sub, today),
      idleSeats: licenseRows.filter(item => item.subscriptionId === sub.id && item.status === 'Active' &&
        (!item.lastActive || dateGap(item.lastActive, today) >= 30)).length,
      activeUsers: licenseRows.filter(item => item.subscriptionId === sub.id && item.status === 'Active' &&
        item.lastActive && dateGap(item.lastActive, today) < 30).length,
      scopedSeatsUsed: licenses.filter(item => item.subscriptionId === sub.id && item.status === 'Active').length
    })),
    approvals: approvals.map(item => ({ ...item, requester: names.get(item.requesterId), reviewer: names.get(item.reviewerId) })),
    allocations, licenses, reminders
  };
}
function saveSubscription(actor, sub, body) {
  mustWrite(actor);
  if (sub) owned(actor, sub);
  const teamId = existing('teams', number(body.teamId, 'Department', 1, 1e9), 'Department').id;
  check(teamAccess(actor, teamId), 'Use your assigned department.', 403);
  const owner = existing('users', number(body.ownerId, 'Owner', 1, 1e9), 'Owner');
  check(owner.teamId === teamId, 'Select an owner from the owning department.');
  const row = {
    purpose: clean(body.purpose ?? sub?.purpose ?? '', 'Purpose', 1500, true), name: clean(body.name, 'Tool name'), vendor: clean(body.vendor, 'Vendor'), plan: clean(body.plan, 'Plan'),
    teamId, ownerId: owner.id, startDate: date(body.startDate, 'Start date'),
    endDate: date(body.endDate, 'End date'), renewalDate: body.renewalDate ? date(body.renewalDate, 'Renewal date') : null,
    billingCycle: choice(body.billingCycle, ['Monthly', 'Annual', 'Trial Plan'], 'billing cycle'),
    cost: Math.round(number(body.cost, 'Cost per cycle', 0, 1e9, false) * 100) / 100,
    currency: choice(body.currency, currencies, 'currency'),
    seats: number(body.seats, 'Seats purchased', 1, 1e6),
    status: choice(body.status, statuses, 'status'), updatedAt: new Date().toISOString()
  };
  check(row.startDate <= row.endDate, 'End date must be on or after the start date.');
  check(!row.renewalDate || row.renewalDate >= row.startDate, 'Renewal date must be on or after the start date.');
  if (actor.role === 'Manager') {
    check(row.status === (sub?.status ?? 'Pending Approval'), 'An administrator manages subscription status.', 403);
  }
  if (sub) { update('subscriptions', sub.id, row); return sub.id; }
  return insert('subscriptions', { ...row, createdAt: row.updatedAt });
}

function savePerson(actor, id, body) {
  mustAdmin(actor);
  const old = id ? existing('users', id, 'User') : null;
  const email = clean(body.email, 'Email', 254).toLowerCase();
  check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address.');
  check(!get('SELECT id FROM users WHERE email=? AND id<>?', email, id || 0), 'That email already belongs to a user.', 409);
  const teamId = body.teamId ? existing('teams', number(body.teamId, 'Department', 1, 1e9), 'Department').id : null;
  const role = choice(body.role, ['Admin', 'Manager', 'Member', 'Viewer', 'Company Head', 'Finance'], 'account role');
  check(role !== 'Manager' || teamId, 'A team lead needs an assigned department.');
  check(id !== actor.id || role === 'Admin', 'You cannot change your own administrator role.');
  if (old && old.teamId !== teamId) {
    check(!get("SELECT 1 FROM licenses WHERE userId=? AND status='Active' UNION ALL SELECT 1 FROM subscriptions WHERE ownerId=? UNION ALL SELECT 1 FROM applications WHERE ownerId=?", id, id, id),
      'Reassign owned subscriptions and applications and revoke active licenses before transferring this user.', 409);
  }
  const password = checkedPassword(body.password ?? '', true);
  check(!password || password.length >= 12, 'Account passwords must be at least 12 characters.');
  check(!['Company Head','Finance'].includes(role) || password || old?.password, 'Set a password for this account to sign in.');
  const row = { email, teamId, role, name: clean(body.name, 'Full name') };
  if (password) row.password = passwordHash(password);
  transaction(() => {
    if (!old) { insert('users', row); return; }
    update('users', id, row);
    if (password || old.role !== role || old.teamId !== teamId) run('DELETE FROM sessions WHERE userId=?', id);
  });
}

function deletePerson(actor, id) {
  mustAdmin(actor);
  check(id !== actor.id, 'You cannot delete your own account.', 409);
  transaction(() => {
    existing('users', id, 'User');
    const links = get(`
      SELECT
        EXISTS(SELECT 1 FROM subscriptions WHERE ownerId = ?) AS subscriptions,
        EXISTS(SELECT 1 FROM applications WHERE ownerId = ?) AS applications,
        EXISTS(SELECT 1 FROM approvals WHERE requesterId = ? OR reviewerId = ?) AS approvals,
        EXISTS(SELECT 1 FROM documents WHERE uploadedBy = ?) AS documents
    `, id, id, id, id, id);
    check(!links.subscriptions && !links.applications,
      'Reassign this user’s subscriptions and in-house applications before deleting them.', 409);
    check(!links.approvals && !links.documents,
      'This user is part of approval or billing history and must be retained.', 409);
    run('DELETE FROM licenses WHERE userId=?', id);
    run('DELETE FROM users WHERE id=?', id);
  });
}

function approvalRequest(actor, sub, body) {
  owned(actor, sub);
  check(sub.status !== 'Cancelled', 'Restore the subscription before requesting approval.', 409);
  const reviewer = existing('users', number(body.reviewerId, 'Reviewer', 1, 1e9), 'Reviewer');
  check(reviewer.role === 'Admin' && reviewer.password, 'The reviewer must have an administrator account.');
  check(reviewer.id !== actor.id, 'Select another administrator to review your request.');
  check(!get("SELECT 1 FROM approvals WHERE subscriptionId=? AND status='Pending'", sub.id), 'There is already a pending request.', 409);
  const startDate = date(body.startDate, 'Approval start date');
  const endDate = date(body.endDate, 'Approval end date');
  check(startDate <= endDate, 'Approval end date must be on or after the approval start date.');
  insert('approvals', {
    subscriptionId: sub.id, requesterId: actor.id, reviewerId: reviewer.id, startDate, endDate, status: 'Pending',
    requestComments: clean(body.comments ?? '', 'Comments', 1500, true), reviewComments: '', requestedAt: new Date().toISOString()
  });
}
function reviewApproval(actor, sub, id, body) {
  mustAdmin(actor);
  const item = existing('approvals', id, 'Approval');
  check(item.subscriptionId === sub.id, 'Approval was not found.', 404);
  check(item.status === 'Pending', 'This request has already been reviewed.', 409);
  check(item.requesterId !== actor.id, 'Another admin must review your request.', 403);
  const status = choice(body.status, ['Approved', 'Rejected'], 'decision');
  const reviewComments = clean(body.comments ?? '', 'Review notes', 1500, status !== 'Rejected');
  transaction(() => {
    update('approvals', id, { status, reviewerId:actor.id, reviewComments, reviewedAt: new Date().toISOString() });
    if (sub.status === 'Pending Approval') {
      update('subscriptions', sub.id, { status: status === 'Approved' ? 'Active' : 'Cancelled', updatedAt: new Date().toISOString() });
    }
  });
}
function saveAllocation(actor, sub, teamId, seats) {
  mustAdmin(actor);
  existing('teams', teamId, 'Department');
  number(seats, 'Allocated seats', 0, 1e6);
  if (!seats) run('DELETE FROM allocations WHERE subscriptionId=? AND teamId=?', sub.id, teamId);
  else run('INSERT INTO allocations VALUES (?,?,?) ON CONFLICT(subscriptionId,teamId) DO UPDATE SET seats=excluded.seats', sub.id, teamId, seats);
}
function saveLicense(actor, sub, userId, body) {
  mustWrite(actor);
  const user = existing('users', userId, 'User');
  check(teamAccess(actor, user.teamId), 'You can only assign users in your department.', 403);
  const status = choice(body.status, ['Active', 'Revoked', 'Listed'], 'license status');
  const role = choice(body.role ?? 'Member', ['Admin', 'Member', 'Viewer'], 'subscription role');
  const lastActive = body.lastActive ? date(body.lastActive, 'Last active date') : null;
  const today = localDate(settings().timezone);
  check(!lastActive || lastActive <= today, 'Last active date cannot be in the future.');
  if (status === 'Active') {
    const alreadyActive = get("SELECT 1 FROM licenses WHERE subscriptionId=? AND userId=? AND status='Active'", sub.id, userId);
    const count = get("SELECT COUNT(*) AS count FROM licenses WHERE subscriptionId=? AND status='Active'", sub.id).count;
    const teamCount = get("SELECT COUNT(*) AS count FROM licenses JOIN users ON users.id=licenses.userId WHERE subscriptionId=? AND status='Active' AND users.teamId=?", sub.id, user.teamId).count;
    const capacity = get('SELECT seats FROM allocations WHERE subscriptionId=? AND teamId=?', sub.id, user.teamId)?.seats ?? 0;
    check(alreadyActive || count < sub.seats, 'All purchased seats are in use.', 409);
    if (actor.role === 'Manager') {
      check(alreadyActive || teamCount < capacity, 'Your department has no available allocated seats.', 409);
    }
  }
  const subscriptionEmail = body.subscriptionEmail === undefined
    ? get('SELECT subscriptionEmail FROM licenses WHERE subscriptionId=? AND userId=?',sub.id,userId)?.subscriptionEmail ?? null
    : licenseEmail(body.subscriptionEmail);
  run(`INSERT INTO licenses (subscriptionId,userId,status,lastActive,role,subscriptionEmail) VALUES (?,?,?,?,?,?)
    ON CONFLICT(subscriptionId,userId) DO UPDATE SET status=excluded.status,lastActive=excluded.lastActive,
    role=excluded.role,subscriptionEmail=excluded.subscriptionEmail`, sub.id,userId,status,lastActive,role,subscriptionEmail);
}

function licenseEmail(value) {
  const email = clean(value ?? '', 'Subscription email',254,true);
  check(!email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),'Enter a valid subscription email.');
  return email || null;
}

function assignPeople(actor,body) {
  mustAdmin(actor);
  check(Array.isArray(body.userIds) && body.userIds.length > 0,'Select at least one person.');
  const team = body.teamId ? existing('teams',number(body.teamId,'Team',1,1e9),'Team') : null;
  const sub = body.subscriptionId ? existing('subscriptions',number(body.subscriptionId,'Tool',1,1e9),'Subscription') : null;
  check(team || sub,'Choose a department or a tool.');
  for (const id of new Set(body.userIds)) {
    const user = existing('users',number(id,'User',1,1e9),'User');
    if (team && user.teamId !== team.id) {
      check(!get('SELECT 1 FROM subscriptions WHERE ownerId=? UNION ALL SELECT 1 FROM applications WHERE ownerId=?',id,id),
        'Reassign tools owned by '+user.name+' before moving departments.',409);
      update('users',id,{teamId:team.id});
      if (user.role === 'Manager') run('DELETE FROM sessions WHERE userId=?',id);
    }
    if (!sub) continue;
    const old = get('SELECT * FROM licenses WHERE subscriptionId=? AND userId=?',sub.id,id);
    const email = body.emails?.[id];
    if (old && old.status !== 'Revoked') {
      if (email) run('UPDATE licenses SET subscriptionEmail=? WHERE subscriptionId=? AND userId=?',licenseEmail(email),sub.id,id);
      if (old.status === 'Active' || body.status !== 'Active') continue;
    }
    saveLicense(actor,sub,id,{status:choice(body.status,['Listed','Active'],'license status'),
      role:old?.role || 'Member',lastActive:old?.lastActive,subscriptionEmail:email || old?.subscriptionEmail || ''});
  }
}

function importRow(actor, {name,values}) {
  const [a,b,c,d,e,f,g,h,i,j,k,l,m] = values;
  const team = label => {
    const row = get('SELECT id FROM teams WHERE lower(name)=lower(?)',label);
    check(row,'Unknown team: '+label);
    return row.id;
  };
  const person = email => {
    const row = get('SELECT id,teamId FROM users WHERE email=?',email);
    check(row,'Unknown user: '+email);
    return row;
  };
  const matches = (tool,plan,email) => all('SELECT * FROM subscriptions WHERE lower(name)=lower(?) AND lower(plan)=lower(?) AND ownerId=?',tool,plan,person(email).id);
  if (name === 'Teams') {
    check(!get('SELECT id FROM teams WHERE lower(name)=lower(?)',a),'Team already exists.');
    insert('teams',{name:clean(a,'Team',60),color:'#7555e9'});
  } else if (name === 'Users') {
    choice(d,['Team Lead','Manager','Member','Viewer'],'role');
    savePerson(actor,null,{name:a,email:b,teamId:team(c),role:d === 'Team Lead' ? 'Manager' : d});
  } else if (name === 'Subscriptions') {
    check(!matches(a,c,e).length,'Subscription already exists.');
    saveSubscription(actor,null,{name:a,vendor:b,plan:c,teamId:team(d),ownerId:person(e).id,startDate:f,endDate:g,
      renewalDate:h,billingCycle:i,cost:Number(j),currency:k,seats:Number(l),status:m});
  } else if (name === 'Applications') {
    const owner = person(d);
    const teamId = team(c);
    check(owner.teamId === teamId,'Owner must belong to the team.');
    check(!get('SELECT id FROM applications WHERE lower(name)=lower(?) AND teamId=?',a,teamId),'Application already exists.');
    insert('applications',{name:clean(a,'Application'),features:clean(b,'Features',1500),teamId,ownerId:owner.id,
      status:choice(e,['In development','Active','Retired'],'application status')});
  } else {
    const list = matches(a,b,c);
    check(list.length === 1,'Tool, plan and owner must match exactly one subscription.');
    const sub = list[0];
    if (name === 'Allocations') {
      const id = team(d);
      check(!get('SELECT 1 FROM allocations WHERE subscriptionId=? AND teamId=?',sub.id,id),'Allocation already exists.');
      saveAllocation(actor,sub,id,number(Number(e),'Seats',1,1e6));
    } else {
      const id = person(d).id;
      check(!get('SELECT 1 FROM licenses WHERE subscriptionId=? AND userId=?',sub.id,id),'License already exists.');
      saveLicense(actor,sub,id,{role:e,status:f,lastActive:g});
    }
  }
}

function session(req) {
  const token = /(?:^|;\s*)enil_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  return token && createHash('sha256').update(token).digest('hex');
}
function setCookie(res, token, age) {
  res.setHeader('Set-Cookie', `enil_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure ? '; Secure' : ''}`);
}
async function readBody(req, limit = 32768) {
  check(req.headers['content-type']?.split(';')[0] === 'application/json', 'Send a JSON request.', 415);
  let text = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    text += chunk;
    check(Buffer.byteLength(text) <= limit, 'Request is too large.', 413);
  }
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {}
  throw new HttpError(400, 'Invalid JSON request.');
}
function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function handle(req, res) {
  const { pathname, searchParams } = new URL(req.url, 'http://localhost');
  const method = req.method;
  if (method === 'GET' && publicFiles.has(pathname)) {
    const [filename, type] = publicFiles.get(pathname);
    const contents = await readFile(resolve(project, 'public', filename));
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    return res.end(contents);
  }
  check(pathname.startsWith('/api/'), 'Page not found.', 404);
  if (method !== 'GET') {
    check(req.headers['sec-fetch-site'] !== 'cross-site', 'Cross-site request refused.', 403);
    if (req.headers.origin) {
      const expectedOrigin = process.env.APP_ORIGIN;
      const origin = new URL(req.headers.origin);
      check(expectedOrigin ? origin.origin === expectedOrigin : origin.host === req.headers.host, 'Cross-site request refused.', 403);
    }
  }
  const token = session(req);
  const signedIn = token ? get('SELECT users.* FROM sessions JOIN users ON users.id=sessions.userId WHERE token=? AND expiresAt>?', token, Date.now()) : null;
  if (method === 'GET' && pathname === '/api/session') return json(res, { actor: signedIn ? account(signedIn) : null, demo, setup: needsSetup() });
  if (method === 'POST' && pathname === '/api/setup') {
    check(req.socket.remoteAddress === '127.0.0.1' && ['127.0.0.1', 'localhost'].includes(req.headers.host?.split(':')[0]), 'Local setup only.', 403);
    const body = await readBody(req);
    check(needsSetup(), 'Workspace already configured. Refresh to sign in.', 409);
    const password = checkedPassword(body.password);
    check(password.length >= 12, 'Use at least 12 characters.');
    savePerson({role:'Admin'}, null, {name:body.name, email:body.email, password, role:'Admin'});
    return json(res, {ok:true}, 201);
  }
  if (method === 'POST' && pathname === '/api/login') {
    const body = await readBody(req);
    const email = clean(body.email, 'Email', 254).toLowerCase();
    const password = checkedPassword(body.password);
    const key = req.socket.remoteAddress;
    const now = Date.now();
    const attempts = loginAttempts.get(key);
    const rate = attempts?.until > now ? attempts : { count: 0, until: now + 60_000 };
    check(rate.count < 15, 'Too many sign-in attempts. Try again in a minute.', 429);
    const user = get('SELECT * FROM users WHERE email=?', email);
    const matches = passwordMatches(password, user?.password ?? dummyHash);
    if (!matches || !user?.password) {
      rate.count += 1;
      loginAttempts.set(key, rate);
      throw new HttpError(401, 'Email or password is incorrect.');
    }
    const secret = randomBytes(32).toString('hex');
    if (token) run('DELETE FROM sessions WHERE token=?', token);
    insert('sessions', { token: createHash('sha256').update(secret).digest('hex'), userId: user.id, expiresAt: now + SESSION_AGE * 1000 });
    setCookie(res, secret, SESSION_AGE);
    return json(res, { actor: account(user), demo });
  }
  check(signedIn, 'Sign in to continue.', 401);
  const actor = account(signedIn);
  if (method === 'POST' && pathname === '/api/logout') {
    run('DELETE FROM sessions WHERE token=?', token);
    setCookie(res, '', 0);
    return json(res, { ok: true });
  }
  if (method === 'GET' && pathname === '/api/data') return json(res, snapshot(actor));
  const download = /^\/api\/documents\/(\d+)$/.exec(pathname);
  if (download && method === 'GET') {
    check(['Admin','Manager','Finance'].includes(actor.role),'Access denied.',403);
    const file = get('SELECT * FROM documents WHERE id=?',Number(download[1]));
    check(file && teamAccess(actor,existing('subscriptions',file.subscriptionId,'Subscription').teamId),'Document unavailable.',404);
    const disposition = searchParams.has('download') ? 'attachment' : 'inline';
    res.writeHead(200,{'Content-Type':file.mime,'Cache-Control':'private, no-store',
      'Content-Length':file.content.length,'Cross-Origin-Resource-Policy':'same-origin',
      'Content-Disposition':disposition + "; filename*=UTF-8''" + encodeURIComponent(file.filename).replaceAll("'","%27")});
    return res.end(file.content);
  }
  check(actor.role !== 'Finance','Finance access is limited to billing documents.',403);
  const upload = /^\/api\/subscriptions\/(\d+)\/documents$/.exec(pathname);
  if (upload && method === 'POST') {
    const id = await receiveDocument(req,actor,Number(upload[1]),searchParams);
    return json(res,{id},201);
  }
  if (method === 'GET' && pathname === '/api/report') {
    const type = choice(searchParams.get('type'), ['subscriptions', 'costs', 'renewals'], 'report');
    const format = choice(searchParams.get('format'), ['csv', 'pdf'], 'format');
    const currency = searchParams.has('currency') ? choice(searchParams.get('currency'), currencies, 'currency') : null;
    const report = buildReport(snapshot(actor), type, currency);
    res.writeHead(200, {
      'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/pdf',
      'Content-Disposition': `attachment; filename="enil-${type}.${format}"`, 'Cache-Control': 'no-store'
    });
    return res.end(format === 'csv' ? toCsv(report) : toPdf(report));
  }
  if (pathname === '/api/template' && method === 'GET') {
    mustAdmin(actor);
    const bytes = await template();
    res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':'attachment; filename="Enil-Import.xlsx"'});
    return res.end(bytes);
  }
  if (['/api/import/check','/api/import/confirm'].includes(pathname) && method === 'POST') {
    mustAdmin(actor);
    const {rows} = await readBody(req, 12*1024*1024);
    check(Array.isArray(rows) && rows.length && rows.length <= 2000,'Select between 1 and 2,000 records.');
    const problems = [];
    const preview = pathname.endsWith('/check');
    const rollback = new Error('Preview complete');
    try {
      transaction(() => {
        for (const [index,row] of rows.entries()) {
          check(row && Object.hasOwn(sheets,row.name) && Array.isArray(row.values) &&
            row.values.length === sheets[row.name].length && row.values.every(value => typeof value === 'string'),'Invalid mapped row.');
          try {
            const values = row.values.map(value => value.trim());
            const missing = sheets[row.name].filter((key,i) => !values[i] && !['Last active','Renewal date'].includes(key));
            check(!missing.length,'Missing '+missing.join(', '));
            importRow(actor,{name:row.name,values});
          } catch (error) {
            if (!(error instanceof HttpError)) throw error;
            problems.push({index,message:error.message});
          }
        }
        if (preview || problems.length) throw rollback;
        syncReminders();
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
    return json(res,{problems,count:rows.length});
  }
  if (['/api/import','/api/import/inspect'].includes(pathname) && method === 'POST') {
    mustAdmin(actor);
    check(req.headers['content-type'] === 'application/octet-stream','Upload an Excel workbook.');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      check(size <= 3*1024*1024,'Maximum file size is 3 MB.',413);
      chunks.push(chunk);
    }
    if (pathname.endsWith('/inspect')) {
      try { return json(res,await inspectWorkbook(Buffer.concat(chunks))); }
      catch (error) { throw new HttpError(400,'Cannot read this .xlsx workbook. '+error.message); }
    }
    let rows;
    try { rows = await records(Buffer.concat(chunks)); }
    catch (error) { throw new HttpError(400,'Check your Excel file. '+error.message); }
    transaction(() => {
      for (const row of rows) {
        try { importRow(actor,row); }
        catch (error) { throw new HttpError(400,row.label+': '+error.message); }
      }
      syncReminders();
    });
    return json(res,{count:rows.length});
  }
  if (pathname === '/api/assignments' && method === 'POST') {
    const body = await readBody(req,1024*1024);
    transaction(() => assignPeople(actor,body));
    return json(res,{ok:true});
  }
  const teamMatch = /^\/api\/teams\/(\d+)$/.exec(pathname);
  if (teamMatch && method === 'PUT') {
    mustAdmin(actor);
    const team = existing('teams',Number(teamMatch[1]),'Team');
    const body = await readBody(req,1024*1024);
    const name = clean(body.name,'Team name',60);
    check(!get('SELECT id FROM teams WHERE lower(name)=lower(?) AND id<>?',name,team.id),'Team already exists.');
    transaction(() => {
      update('teams',team.id,{name});
      if (body.userIds?.length) assignPeople(actor,{teamId:team.id,userIds:body.userIds});
    });
    return json(res,{ok:true});
  }
  const application = /^\/api\/applications(?:\/(\d+))?$/.exec(pathname);
  if (application) {
    mustWrite(actor);
    const body = method === 'DELETE' ? null : await readBody(req);
    const old = application[1] ? existing('applications', Number(application[1]), 'Application') : null;
    if (old) owned(actor, old);
    if (old && method === 'DELETE') {
      run('DELETE FROM applications WHERE id=?', old.id);
      return json(res, {ok:true});
    }
    check(method === (old ? 'PUT' : 'POST'), 'Invalid operation.', 405);
    const name = clean(body.name,'Application name');
    const features = clean(body.features,'Features',1500);
    const launchUrl = applicationUrl(body.launchUrl ?? old?.launchUrl ?? '', 'Application URL', ['http:', 'https:']);
    const thumbnailUrl = applicationUrl(body.thumbnailUrl ?? old?.thumbnailUrl ?? '', 'Thumbnail URL', ['https:']);
    const status = choice(body.status,['In development','Active','Retired'],'status');
    transaction(() => {
      let teamId;
      if (body.department === undefined) {
        teamId = existing('teams',number(body.teamId,'Department',1,1e9),'Department').id;
      } else {
        const department = clean(body.department,'Department',60);
        teamId = get('SELECT id FROM teams WHERE lower(name)=lower(?)',department)?.id;
        if (!teamId) {
          check(actor.role === 'Admin','Only an admin can add a new department.',403);
          teamId = insert('teams',{name:department,color:'#7555e9'});
        }
      }
      check(teamAccess(actor, teamId), 'Choose your own department.', 403);
      let ownerId;
      if (body.ownerId) {
        const owner = existing('users',number(body.ownerId,'Owner',1,1e9),'Owner');
        check(owner.teamId === teamId,'Choose an owner from this department.');
        ownerId = owner.id;
      } else {
        const ownerName = clean(body.ownerName,'Owner');
        const matches = all('SELECT id FROM users WHERE teamId=? AND lower(name)=lower(?)',teamId,ownerName);
        check(matches.length <= 1,'More than one owner matches. Select the person from the suggestions.');
        ownerId = matches[0]?.id ?? insert('users',{name:ownerName,teamId,role:'Member'});
      }
      const row = {name,features,teamId,ownerId,status,launchUrl,thumbnailUrl};
      if (old) update('applications',old.id,row);
      else insert('applications',row);
    });
    return json(res,{ok:true});
  }
  if (method === 'POST' && pathname === '/api/subscriptions') {
    const id = saveSubscription(actor, null, await readBody(req));
    syncReminders();
    return json(res, { id }, 201);
  }
  if (method === 'POST' && pathname === '/api/users') {
    savePerson(actor, null, await readBody(req));
    return json(res, { ok: true }, 201);
  }
  if (method === 'POST' && pathname === '/api/teams') {
    mustAdmin(actor);
    const body = await readBody(req);
    const name = clean(body.name, 'Department name', 60);
    check(!get('SELECT id FROM teams WHERE lower(name)=lower(?)', name), 'That department already exists.', 409);
    insert('teams', { name, color: '#7555e9' });
    return json(res, { ok: true }, 201);
  }
  let match = /^\/api\/users\/(\d+)$/.exec(pathname);
  if (match && method === 'DELETE') {
    deletePerson(actor, Number(match[1]));
    return json(res, { ok: true });
  }
  if (match && method === 'PUT') {
    savePerson(actor, Number(match[1]), await readBody(req));
    return json(res, { ok: true });
  }
  if (method === 'PUT' && pathname === '/api/settings') {
    mustAdmin(actor);
    const body = await readBody(req);
    check(Array.isArray(body.leadTimes) && body.leadTimes.length >= 1 && body.leadTimes.length <= 12, 'Add between one and twelve lead times.');
    const lead = [...new Set(body.leadTimes.map(value => number(value, 'Lead time', 0, 365)))].sort((a, b) => b - a);
    const zone = clean(body.timezone, 'Timezone', 80);
    try { localDate(zone); } catch { throw new HttpError(400, 'Use a valid IANA timezone such as Asia/Kolkata.'); }
    transaction(() => {
      run("UPDATE settings SET value=? WHERE key='leadTimes'", JSON.stringify(lead));
      run("UPDATE settings SET value=? WHERE key='timezone'", zone);
    });
    syncReminders();
    return json(res, { ok: true });
  }
  match = /^\/api\/reminders\/(\d+)\/dismiss$/.exec(pathname);
  if (match && method === 'POST') {
    const item = existing('reminders', Number(match[1]), 'Reminder');
    check(scope(actor, existing('subscriptions', item.subscriptionId, 'Subscription')), 'Reminder was not found.', 404);
    check(item.status === 'Sent', 'Only sent reminders can be dismissed.', 409);
    run('INSERT INTO dismissals VALUES (?,?,?) ON CONFLICT DO NOTHING', actor.id, item.id, new Date().toISOString());
    return json(res, { ok: true });
  }
  match = /^\/api\/subscriptions\/(\d+)(?:\/(approvals|allocations|licenses)(?:\/(\d+))?)?$/.exec(pathname);
  if (match) {
    const body = method === 'PUT' || method === 'POST' ? await readBody(req) : null;
    const sub = existing('subscriptions', Number(match[1]), 'Subscription');
    check(scope(actor, sub), 'Subscription was not found.', 404);
    const [, , resource, value] = match;
    const id = Number(value);
    if (!resource && method === 'DELETE') {
      mustAdmin(actor);
      run('DELETE FROM subscriptions WHERE id=?', sub.id);
    } else if (!resource && method === 'PUT') saveSubscription(actor, sub, body);
    else if (resource === 'approvals' && !id && method === 'POST') approvalRequest(actor, sub, body);
    else if (resource === 'approvals' && id && method === 'PATCH') {
      mustAdmin(actor);
      const approval = existing('approvals',id,'Approval');
      check(approval.subscriptionId === sub.id,'Approval not found.',404);
      const startDate = date(body.startDate,'Start date');
      const endDate = date(body.endDate,'End date');
      check(endDate >= startDate,'End date must follow the start date.');
      const changes = {startDate,endDate,requestComments:clean(body.comments,'Comments',1500,true)};
      if (approval.status === 'Pending') {
        const reviewer = existing('users',Number(body.reviewerId),'Reviewer');
        check(reviewer.role === 'Admin' && reviewer.password && reviewer.id !== approval.requesterId,'Select another administrator.');
        changes.reviewerId = reviewer.id;
      } else {
        changes.reviewComments = clean(body.reviewComments,'Review notes',1500,approval.status !== 'Rejected');
      }
      update('approvals',id,changes);
    }
    else if (resource === 'approvals' && id && method === 'PUT') reviewApproval(actor, sub, id, body);
    else if (resource === 'allocations' && id && method === 'PUT') saveAllocation(actor, sub, id, body.seats);
    else if (resource === 'licenses' && id && method === 'PUT') saveLicense(actor, sub, id, body);
    else throw new HttpError(404, 'Endpoint not found.');
    syncReminders();
    return json(res, { ok: true });
  }
  throw new HttpError(404, 'Endpoint not found.');
}

syncReminders();
setInterval(() => {
  try {
    syncReminders();
    run('DELETE FROM sessions WHERE expiresAt<=?', Date.now());
    for (const [key, rate] of loginAttempts) if (rate.until <= Date.now()) loginAttempts.delete(key);
  } catch (error) { console.error('Scheduled maintenance failed', error); }
}, 60_000).unref();

const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  handle(req, res).catch(error => {
    if (res.headersSent) { res.destroy(); return; }
    if (!(error instanceof HttpError)) console.error(error);
    json(res, { error: error instanceof HttpError ? error.message : 'Something went wrong. Please try again.' }, error.status || 500);
  });
});
server.requestTimeout = 20_000;
server.headersTimeout = 10_000;
server.listen(port, host, () => console.log(`Enil AI listening on http://${host}:${server.address().port}${demo ? ' (demo)' : ''}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => { store.db.close(); process.exit(0); }));
}
