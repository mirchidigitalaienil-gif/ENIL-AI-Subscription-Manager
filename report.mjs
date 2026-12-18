import { addDays, isLive, spendBetween, renewalDueDate, upcomingRenewals } from './public/shared.mjs';

const amount = (value, currency) => value == null ? '' : `${currency} ${value.toFixed(2)}`;
const renewalSource = sub => sub.renewalDate ? 'Recorded renewal date' : sub.endDate ? 'End date' : '';
const monthly = sub => sub.cost / (sub.billingCycle === 'Annual' ? 12 : 1);

export function buildReport(data, type, currency) {
  const subs = data.subscriptions.filter(sub => !currency || sub.currency === currency);
  const team = id => data.teams.find(item => item.id === id)?.name ?? 'Unassigned';
  const base = { subtitle: `As of ${data.today} (${data.settings.timezone})${currency ? ' | ' + currency : ''}` };
  if (type === 'subscriptions') return {
    ...base, title: 'Subscription registry',
    headers: ['Tool', 'Vendor', 'Plan', 'Owner', 'Department', 'Start', 'End', 'Renewal due', 'Renewal date source', 'Cycle', 'Cost per cycle', 'Total cost', 'Seats purchased', 'Seats used', 'Status', 'Purpose', 'Listed users'],
    rows: subs.map(sub => [sub.name, sub.vendor, sub.plan, sub.owner, team(sub.teamId), sub.startDate, sub.endDate, renewalDueDate(sub), renewalSource(sub),
      sub.billingCycle, amount(sub.cost, sub.currency), amount(sub.totalCost, sub.currency), sub.seats, sub.seatsUsed, sub.displayStatus, sub.purpose, data.licenses.filter(item => item.subscriptionId === sub.id && item.status === 'Listed').length])
  };
  if (type === 'renewals') return {
    ...base, title: 'Upcoming renewal schedule',
    headers: ['Renewal due', 'Date source', 'Tool', 'Department', 'Owner', 'Billing cycle', 'Forecast cost'],
    rows: upcomingRenewals(subs,data.today)
      .map(sub => [renewalDueDate(sub), renewalSource(sub), sub.name, team(sub.teamId), sub.owner, sub.billingCycle, amount(sub.cost, sub.currency)])
  };
  const current = subs.filter(sub => isLive(sub, data.today));
  const codes = [...new Set(subs.map(sub => sub.currency).filter(Boolean))];
  const rows = [];
  for (const code of codes) {
    const active = current.filter(item => item.currency === code);
    const sum = values => values.reduce((total, value) => total + value, 0);
    const runRate = sum(active.map(monthly));
    const seatCount = sum(active.map(item => item.seats));
    const userCount = data.activeUsersByCurrency[code] || 0;
    const renewalCost = sum(upcomingRenewals(subs,data.today).filter(item => item.currency === code &&
      renewalDueDate(item) <= addDays(data.today, 30)).map(item => item.cost));
    const totals = [
      ['Term total', sum(subs.filter(item => item.currency === code).map(item => item.totalCost))],
      ['Monthly run rate', runRate], ['Monthly cost per purchased seat', seatCount ? runRate / seatCount : 0],
      ['Monthly cost per active user', userCount ? runRate / userCount : 0], ['Next 30 days renewal forecast', renewalCost]
    ];
    for (const [label, value] of totals) rows.push(['Summary', label, amount(value, code)]);
    const [year, month] = data.today.split('-').map(Number);
    for (let offset = -5; offset <= 0; offset++) {
      const date = new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
      const end = offset === 0 ? data.today : new Date(Date.UTC(year, month + offset, 0)).toISOString().slice(0, 10);
      rows.push(['Scheduled spend', date.slice(0, 7), amount(sum(subs.filter(item => item.currency === code).map(item => spendBetween(item, date, end))), code)]);
    }
    const teams = new Map();
    for (const sub of active) {
      rows.push(['Tool monthly run rate', sub.name, amount(monthly(sub), code)]);
      const alloc = data.allocations.filter(item => item.subscriptionId === sub.id);
      const total = sum(alloc.map(item => item.seats));
      const basis = Math.max(sub.seats, total);
      for (const item of alloc) teams.set(item.teamId, (teams.get(item.teamId) ?? 0) + monthly(sub) * item.seats / basis);
      teams.set(sub.teamId, (teams.get(sub.teamId) ?? 0) + monthly(sub) * (basis - total) / basis);
    }
    for (const [id, value] of teams) {
      if (data.actor.role === 'Manager' && data.actor.teamId !== id) continue;
      rows.push(['Department monthly share', team(id), amount(value, code)]);
    }
  }
  return { ...base, title: 'Subscription cost report', headers: ['Category', 'Metric', 'Amount'], rows };
}

export function toCsv({ headers, rows }) {
  const cell = value => {
    const source = String(value ?? '');
    const safe = /^\s*[=+\-@\t\r]/.test(source) ? "'" + source : source;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + [headers, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function toPdf({ title, subtitle, headers, rows }) {
  const ascii = value => String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?').replace(/[\\()]/g, '\\$&');
  const pdfText = (value, x, y, size = 10) => `BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${ascii(value)}) Tj ET\n`;
  const lines = rows.length ? rows.flatMap((row, index) => {
    const detail = headers.map((header, column) => `${header}: ${row[column]}`).join('   |   ');
    return [`${index + 1}. ${row[0]}`, ...(detail.match(/.{1,108}(?:\s|$)|.{1,108}/g) || []), ''];
  }) : ['No records match this report.'];
  const pages = [];
  for (let index = 0; index < lines.length; index += 48) pages.push(lines.slice(index, index + 48));
  const objects = ['', '<< /Type /Catalog /Pages 2 0 R >>', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>'];
  const refs = [];
  pages.forEach((page, index) => {
    const pageId = objects.length;
    refs.push(pageId + ' 0 R');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 700 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`);
    const stream = pdfText('ENIL AI  /  ' + title, 30, 752, 18) + pdfText(subtitle, 30, 730) +
      page.map((line, row) => pdfText(line, 30, 698 - row * 13, 9)).join('') +
      pdfText(`Page ${index + 1} of ${pages.length}`, 30, 35);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`);
  });
  objects[2] = `<< /Type /Pages /Count ${pages.length} /Kids [${refs.join(' ')}] >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.slice(1).forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
