import ExcelJS from 'exceljs';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { test } from 'node:test';
import { addDays, cycleTotal, displayStatus, localDate } from './public/shared.mjs';

test('calendar dates use the workspace timezone and billing cycles clamp month-end dates', () => {
  assert.equal(localDate('Asia/Kolkata', new Date('2026-12-16T20:00:00Z')), '2026-12-17');
  assert.equal(cycleTotal('2024-01-31', '2024-02-29', 'Monthly', 25), 50);
  assert.equal(displayStatus({ status:'Active', endDate:'2026-12-17', renewalDate:'2026-12-17' }, '2026-12-18'), 'Expired');
});

test('demo API enforces access and persists the approval, seat, reminder, and reporting workflows', { timeout: 20000 }, async t => {
  // Needs a PostgreSQL server whose user may create databases.
  const server = process.env.TEST_DATABASE_URL;
  assert.ok(server, 'Set TEST_DATABASE_URL to a throwaway PostgreSQL server.');
  const database = 'enil_test_' + randomBytes(6).toString('hex');
  const owner = new pg.Client({ connectionString: server });
  await owner.connect();
  await owner.query('CREATE DATABASE ' + database);
  const databaseUrl = Object.assign(new URL(server), { pathname: '/' + database }).href;
  const child = spawn(process.execPath, ['server.mjs', '--demo'], {
    env: { ...process.env, ENIL_TEST_FIXTURES: '1', DATABASE_URL: databaseUrl, PORT: '0', HOST: '127.0.0.1', SECURE_COOKIES: '0', APP_ORIGIN: '' }
  });
  let url;
  const ready = new Promise((resolve, reject) => {
    let output = '';
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolve(match[0]);
    });
    child.stderr.on('data', chunk => { output += chunk; });
    child.once('error', reject);
    child.once('exit', code => reject(new Error(`Server exited (${code}): ${output}`)));
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) { const closed = once(child,'exit'); child.kill(); await closed; }
    await owner.query(`DROP DATABASE ${database} WITH (FORCE)`);
    await owner.end();
  });
  url = await ready;
  const req = (path, cookie, method = 'GET', body) => fetch(url + '/api' + path, {
    method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type':'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  async function signIn(role) {
    const response = await req('/login', null, 'POST', { email: role + '@enil.demo', password:'EnilDemo2026!' });
    assert.equal(response.status, 200);
    return response.headers.get('set-cookie').split(';')[0];
  }
  assert.equal((await req('/data')).status, 401);
  const [admin, manager, viewer] = await Promise.all(['admin','manager','viewer'].map(signIn));
  const initial = await (await req('/data',admin)).json();
  assert.ok(initial.subscriptions.length >= 12 && initial.teams.length >= 5 && initial.users.length >= 20);
  const extra = { name:'Extra user', email:'extra@enil.demo', role:'Viewer', password:'EnilDemo2026!' };
  assert.equal((await req('/users',admin,'POST',extra)).status,201);
  const extraSession = await signIn('extra');
  const directoryView = await (await req('/data',admin)).json();
  const extraId = directoryView.users.find(user => user.email === extra.email).id;
  const extraPath = '/users/' + extraId;
  assert.equal((await req(extraPath,viewer,'DELETE')).status,403);
  assert.equal((await req(extraPath,manager,'DELETE')).status,403);
  assert.equal((await req('/users/' + initial.actor.id,admin,'DELETE')).status,409);
  assert.equal((await req('/users/' + initial.subscriptions[0].ownerId,admin,'DELETE')).status,409);
  assert.equal((await req(extraPath,admin,'DELETE')).status,200);
  assert.equal((await req('/data',extraSession)).status,401);
  assert.equal((await req(extraPath,admin,'DELETE')).status,404);
  const teamView = await (await req('/data',manager)).json();
  assert.ok(teamView.subscriptions.length < initial.subscriptions.length);
  assert.ok(teamView.users.every(user => user.teamId === teamView.actor.teamId));
  const headAccount = {name:'Test Head',email:'head@enil.demo',role:'Company Head',password:'EnilDemo2026!'};
  assert.equal((await req('/users',admin,'POST',headAccount)).status,201);
  const head = await signIn('head');
  for (const cookie of [admin,viewer,manager]) {
    assert.equal((await (await req('/data',cookie)).json()).teamUsage,undefined);
  }
  const headView = await (await req('/data',head)).json();
  const chat = headView.teamUsage.filter(row => row.subscriptionId === 1);
  assert.equal(chat.reduce((total,row) => total + row.used,0),17);
  assert.equal(chat.reduce((total,row) => total + row.monthly,0),600);
  const app = {name:'Internal tool',features:'Review documents',teamId:1,ownerId:1,status:'Active'};
  const links = {launchUrl:'http://finance.internal:8084',thumbnailUrl:'https://assets.example.org/finance.jpg'};
  assert.equal((await req('/applications',head,'POST',app)).status,403);
  assert.equal((await req('/applications',manager,'POST',{...app,launchUrl:'javascript:void(0)'})).status,400);
  assert.equal((await req('/applications',manager,'POST',{...app,...links})).status,200);
  const saved = (await (await req('/data',head)).json()).applications[0];
  assert.equal(saved.features,app.features);
  assert.equal(saved.launchUrl,links.launchUrl);
  assert.equal(saved.thumbnailUrl,links.thumbnailUrl);
  assert.equal((await req('/applications/' + saved.id,admin,'PUT',{...app,status:'Retired'})).status,200);
  const retired = (await (await req('/data',head)).json()).applications[0];
  assert.equal(retired.launchUrl,links.launchUrl);
  assert.equal(retired.thumbnailUrl,links.thumbnailUrl);
  assert.equal((await req('/applications/' + saved.id,admin,'DELETE')).status,200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await (await req('/template',admin)).arrayBuffer());
  const upload = async cookie => fetch(url+'/api/import',{method:'POST',headers:{cookie,'content-type':'application/octet-stream'},body:await workbook.xlsx.writeBuffer()});
  workbook.getWorksheet('Teams').addRow(['Finance']);
  workbook.getWorksheet('Users').addRow(['New Lead','lead@example.org','Finance','Team Lead']);
  workbook.getWorksheet('Subscriptions').addRow(['Research','Vendor','Premium','Finance','lead@example.org',initial.today,addDays(initial.today,45),addDays(initial.today,40),'Monthly',100,'USD',4,'Active']);
  workbook.getWorksheet('Allocations').addRow(['Research','Premium','lead@example.org','Finance',4]);
  const license = workbook.getWorksheet('Licenses').addRow(['Research','Premium','lead@example.org','unknown@example.org','Admin','Active',initial.today]);
  workbook.getWorksheet('Applications').addRow(['Review','Document review','Finance','lead@example.org','Active']);
  assert.equal((await upload(manager)).status,403);
  assert.match((await (await upload(admin)).json()).error,/Licenses row 2/);
  assert.equal((await (await req('/data',admin)).json()).teams.length,initial.teams.length);
  license.getCell(4).value = 'lead@example.org';
  assert.deepEqual(await (await upload(admin)).json(),{count:6});
  assert.equal((await upload(admin)).status,400);
  const restricted = await (await req('/data',manager)).json();
  assert.ok(restricted.licenses.every(item => item.teamId === restricted.actor.teamId));
  assert.ok(!restricted.users.some(user => user.email === 'lead@example.org'));
  const financeAccount = {name:'Accounts',email:'finance@enil.demo',role:'Finance',password:'EnilDemo2026!'};
  assert.equal((await req('/users',admin,'POST',financeAccount)).status,201);
  const finance = await signIn('finance');
  const bytes = await (await req('/report?type=costs&format=pdf',admin)).arrayBuffer();
  const attach = (cookie,kind,body=bytes) => fetch(url+'/api/subscriptions/1/documents?name=Bill.pdf&kind='+encodeURIComponent(kind),{
    method:'POST', headers:{cookie,'content-type':'application/octet-stream'},body
  });
  assert.equal((await attach(finance,'Invoice')).status,403);
  assert.equal((await attach(admin,'Invoice','invalid')).status,400);
  assert.equal((await attach(manager,'Payment receipt')).status,201);
  const bill = await (await attach(admin,'Invoice')).json();
  const financeView = await (await req('/data',finance)).json();
  assert.equal(financeView.documents.length,2);
  assert.equal(financeView.users,undefined);
  const filePath = '/documents/'+bill.id;
  assert.equal((await req(filePath,viewer)).status,403);
  assert.equal((await req(filePath,head)).status,403);
  assert.equal((await req(filePath,null)).status,401);
  assert.match((await req(filePath,finance)).headers.get('content-disposition'),/^inline/);
  const download = await req(filePath+'?download',finance);
  assert.match(download.headers.get('content-disposition'),/^attachment/);
  assert.deepEqual(await download.arrayBuffer(),bytes);
  const mapped = {rows:[{name:'Teams',values:['Preview only']}]};
  const validate = await req('/import/check',admin,'POST',mapped);
  assert.deepEqual(await validate.json(),{problems:[],count:1});
  assert.ok(!(await (await req('/data',admin)).json()).teams.some(team => team.name === 'Preview only'));
  assert.equal((await req('/import/confirm',manager,'POST',mapped)).status,403);
  assert.equal((await req('/import/confirm',admin,'POST',mapped)).status,200);
  assert.equal((await (await req('/import/confirm',admin,'POST',mapped)).json()).problems.length,1);
  const pair = {userIds:[2,3],subscriptionId:1,status:'Listed',emails:{2:'shared@example.org',3:'bad'}};
  assert.equal((await req('/assignments',manager,'POST',pair)).status,403);
  assert.equal((await req('/assignments',admin,'POST',pair)).status,400);
  const getLicense = async cookie => (await (await req('/data',cookie)).json()).licenses.find(row => row.userId === 2 && row.subscriptionId === 1);
  assert.equal((await getLicense(admin)).subscriptionEmail,null);
  pair.emails[3] = 'shared@example.org';
  assert.equal((await req('/assignments',admin,'POST',pair)).status,200);
  assert.equal((await getLicense(manager)).subscriptionEmail,'shared@example.org');
  assert.equal((await getLicense(admin)).status,'Active');
  assert.equal((await getLicense(viewer)).subscriptionEmail,null);
  const outside = initial.subscriptions.find(sub => !teamView.subscriptions.some(visible => visible.id === sub.id));
  const base = {
    name:'Test tool', vendor:'Test vendor', plan:'Team', teamId:1, ownerId:1, startDate:initial.today,
    endDate:addDays(initial.today, 90), renewalDate:addDays(initial.today, 28), billingCycle:'Monthly',
    cost:30, currency:'USD', seats:2, status:'Pending Approval'
  };
  assert.equal((await req('/subscriptions',viewer,'POST',base)).status,403);
  assert.equal((await req('/subscriptions/' + outside.id,manager,'PUT',base)).status,404);
  assert.equal((await req('/subscriptions',manager,'POST',{...base, status:'Active'})).status,403);
  assert.equal((await req('/subscriptions',manager,'POST',{...base, endDate:'2026-02-31'})).status,400);
  const create = await req('/subscriptions',manager,'POST',base);
  assert.equal(create.status,201);
  const { id } = await create.json();
  const path = '/subscriptions/' + id;
  const request = { reviewerId:1, startDate:initial.today, endDate:addDays(initial.today, 65), comments:'For engineering work.' };
  assert.equal((await req(path + '/approvals',manager,'POST',request)).status,200);
  assert.equal((await req(path + '/approvals',manager,'POST',request)).status,409);
  const pending = (await (await req('/data',admin)).json()).approvals.find(item => item.subscriptionId === id);
  assert.equal((await req(path + '/approvals/' + pending.id,manager,'PUT',{ status:'Approved' })).status,403);
  assert.equal((await req(path + '/approvals/' + pending.id,admin,'PUT',{ status:'Approved', comments:'Budget confirmed.' })).status,200);
  assert.equal((await req(path + '/licenses/2',manager,'PUT',{ status:'Active' })).status,409);
  assert.equal((await req(path + '/allocations/1',admin,'PUT',{ seats:3 })).status,200);
  assert.equal((await req(path + '/licenses/2',manager,'PUT',{ status:'Active', lastActive:initial.today })).status,200);
  const updated = await (await req('/data',admin)).json();
  assert.equal(updated.subscriptions.find(sub => sub.id === id).seatsUsed,1);
  const reminder = updated.reminders.find(item => item.subscriptionId === id && item.status === 'Sent');
  assert.ok(reminder);
  assert.equal((await req('/reminders/' + reminder.id + '/dismiss',viewer,'POST')).status,200);
  const viewerData = await (await req('/data',viewer)).json();
  assert.equal(viewerData.reminders.find(item => item.id === reminder.id).status,'Dismissed');
  assert.equal((await (await req('/data',admin)).json()).reminders.find(item => item.id === reminder.id).status,'Sent');
  for (const type of ['subscriptions','costs','renewals']) {
    assert.match(await (await req(`/report?type=${type}&format=csv`,admin)).text(), /Test tool/);
    const pdf = await req(`/report?type=${type}&format=pdf`,admin);
    assert.equal(pdf.headers.get('content-type'),'application/pdf');
    assert.match(await pdf.text(), /^%PDF-1\.4/);
  }
  assert.equal((await req(path,manager,'DELETE')).status,403);
  assert.equal((await req(path,admin,'DELETE')).status,200);
  assert.equal((await (await req('/data',admin)).json()).subscriptions.some(sub => sub.id === id),false);
  const typed = {name:'Manual application',features:'Internal reporting',department:'Manual department',ownerName:'Manual owner',status:'Active'};
  assert.equal((await req('/applications',manager,'POST',typed)).status,403);
  await req('/applications',admin,'POST',{...typed,ownerName:''});
  assert.ok(!(await (await req('/data',admin)).json()).teams.some(row => row.name === typed.department));
  assert.equal((await req('/applications',admin,'POST',typed)).status,200);
  const appDirectory = await (await req('/data',admin)).json();
  const manual = appDirectory.applications.find(row => row.name === typed.name);
  assert.equal(appDirectory.teams.find(row => row.id === manual.teamId).name,typed.department);
  const manualOwner = appDirectory.users.find(row => row.id === manual.ownerId);
  assert.equal(manualOwner.name,typed.ownerName);
  assert.equal(manualOwner.email,null);
  assert.equal((await req('/applications/'+manual.id,admin,'PUT',{...typed,ownerId:manual.ownerId,status:'Retired'})).status,200);
});
