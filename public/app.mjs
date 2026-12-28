import { smartImport } from './smart.mjs';
import { addDays, dateGap, currencies, statuses, isLive, spendBetween, nextApprovalExpiry, renewalDueDate, upcomingRenewals } from './shared.mjs';

const app = document.querySelector('#app');
const modal = document.querySelector('#modal');
const toast = document.querySelector('#toast');
const icons = {
  logo: '<path d="M12 2v20M2 12h20M5 5l14 14M5 19 19 5" />',
  dashboard: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  shield: '<path d="M12 22s7-3.4 7-10V5l-7-3-7 3v7c0 6.6 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  teams: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4M16 3a4 4 0 0 1 0 8"/><circle cx="9" cy="7" r="4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  analytics: '<path d="M3 3v18h18M8 16v-4m5 4V8m5 8V5"/>',
  pulse: '<path d="M2 12h5l3-7 4 14 3-7h5"/>',
  report: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8m-8 4h8"/>',
  ledgers: '<path d="M6 17H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v2" opacity=".6"/><rect x="7" y="6" width="12" height="15" rx="1.5"/><path d="M10 10h6m-6 4h4m-4 3h2"/><circle cx="19" cy="18" r="4.5" fill="#182b48" stroke="none"/><path d="m16 18 2 2 4-4" stroke="#80e6bb" stroke-width="2"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m10 2-1 3-3 1-3 1 1 4-1 4 3 1 3 1 1 4h4l1-4 3-1 3-1-1-4 1-4-3-1-3-1-1-3Z"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 4 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  upRight: '<path d="m5 17 12-12M7 5h10v10"/>',
  dollar: '<path d="M12 2v20m5-15H9a3 3 0 0 0 0 6h6a3 3 0 1 1 0 6H6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  sort: '<path d="M8 19V5m-3 3 3-3 3 3m5-3v14m-3-3 3 3 3-3"/>',
  filter: '<path d="M4 7h16M7 12h10m-7 5h4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a16 16 0 0 1 0 18 16 16 0 0 1 0-18Z"/>',
  logout: '<path d="M10 3H4v18h6m-1-9h12m-4-4 4 4-4 4"/>',
  warning: '<path d="M12 3 2 20h20L12 3Zm0 6v4m0 3v1"/>'
};
const icon = (key, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${icons[key] || icons.layers}</svg>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const sum = values => values.reduce((total, value) => total + value, 0);
const initials = value => String(value ?? '').trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
const dateLabel = value => value || '—';
const monthLabel = value => new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));
const titleDate = value => new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));
const moment = value => value ? new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeStyle: 'short', timeZone: data.settings.timezone }).format(new Date(value)) : '—';
const currencyMoney = (amount, code = currency, decimals = 0) => amount == null || !code ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: code, minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount);
const monthly = sub => sub.cost / (sub.billingCycle === 'Annual' ? 12 : 1);
const percent = sub => sub.seats ? Math.round(sub.seatsUsed * 100 / sub.seats) : 0;
const teamName = id => data.teams.find(team => team.id === id)?.name || 'Unassigned';
const subName = id => data.subscriptions.find(sub => sub.id === id)?.name || 'Subscription';
const actor = () => data.actor;
const roleLabel = role => role === 'Manager' ? 'Team Lead' : role;
const admin = () => actor().role === 'Admin';
const writable = () => ['Admin','Manager'].includes(actor().role);
const owns = sub => writable() && (admin() || sub.teamId === actor().teamId);
const activeSubs = () => data.subscriptions.filter(item => isLive(item, data.today));
const renewals = () => upcomingRenewals(data.subscriptions, data.today);
const renewalLabel = sub => dateLabel(renewalDueDate(sub)) + (!sub.renewalDate && sub.endDate ? ' (end date)' : '');
const unread = () => data.reminders.filter(item => item.status === 'Sent').length;
const palette = {
  'ChatGPT': ['#e6f6ef', '#258465', '✳'], 'Claude': ['#f9eee8', '#c06748', '✹'], 'GitHub Copilot': ['#eeeafb', '#5e45b3', '◈'],
  'Midjourney': ['#eaf0fa', '#375d97', '♢'], 'Perplexity': ['#e6f5f4', '#258d90', '⌗'], 'Jasper': ['#f3ecfd', '#8b51ca', '✦'],
  'Notion AI': ['#eef0f3', '#282b3b', 'N'], 'Runway': ['#eaf1f6', '#345776', 'R'], 'Grammarly': ['#e7f4ed', '#228061', 'G'],
  'ElevenLabs': ['#eeeef3', '#323242', 'Ⅱ'], 'Gamma': ['#f1ebfb', '#754bcd', 'Γ'], 'Higgsfield': ['#f2f3da', '#737c27', 'H'],
  'Adobe Firefly': ['#fbe9ef', '#be3e6b', '✦']
};
const brandImages = new Map([
  ['chatgpt','chatgpt.svg'],['claude','claude.svg'],['suno','suno.svg'],
  ['elevenlabs','elevenlabs.svg'],['higgsfield','higgsfield.png'],['github copilot','github-copilot.svg'],
  ['notion ai','notion-ai.svg'],['perplexity','perplexity.svg'],['grammarly','grammarly.svg']
]);
function toolMark(name) {
  const normalized = String(name ?? '').trim().toLowerCase().replace(/\s*[-–]\s*enil trial plan$/, '');
  const file = brandImages.get(normalized) || (normalized.startsWith('eleven labs') ? 'elevenlabs.svg' : null);
  if (file) return `<span class="tool-mark brand-tool-mark"><img src="/brands/${file}" alt="" /></span>`;
  const [background, color, glyph] = (Object.hasOwn(palette, name) && palette[name]) || ['#eee9ff', '#7553df', initials(name)];
  return `<span class="tool-mark" style="--mark-bg:${background};--mark-color:${color}">${esc(glyph)}</span>`;
}
function badge(value) {
  const cls = { Active: 'green', Approved: 'green', Sent: 'purple', 'Expiring Soon': 'amber', 'Pending Approval': 'purple',
    Pending: 'amber', Expired: 'red', Cancelled: 'gray', Rejected: 'red', Revoked: 'gray', Dismissed: 'gray' }[value] || 'gray';
  return `<span class="badge ${cls}"><i></i>${esc(value)}</span>`;
}
function button(label, action, key, variant = 'secondary', more = '') {
  return `<button type="button" class="button ${variant}" data-action="${action}" ${more}>${key ? icon(key, 16) : ''}${esc(label)}</button>`;
}
function nav(label, route, key) {
  const selected = page === route || (route === 'subscriptions' && page === 'detail');
  return `<a class="nav-link ${selected ? 'selected' : ''}" href="#${route}" ${selected ? 'aria-current="page"' : ''}>${icon(key)}<span>${label}</span>${route === 'notifications' && unread() ? `<small>${unread()}</small>` : ''}</a>`;
}
const primaryNav = [['Overview','overview','dashboard'],['Subscriptions','subscriptions','layers'],['In-house Applications','applications','dashboard'],['Approvals','approvals','shield'],['Renewal Calendar','calendar','calendar'],['Teams','teams','teams'],['Users','users','user']];
const insightNav = [['Cost Analytics','costs','analytics'],['Usage Tracking','usage','pulse'],['Reports','reports','report']];
const otherNav = [['Notifications','notifications','bell'],['Settings','settings','settings']];
const memberNav = ['Member tools','members','teams'];
const billingNav = ['Billing documents','billing','report'];
const importNav = ['Excel import','bulk','download'];
const headNav = ['Team usage','leadership','analytics'];
const navItems = [billingNav,memberNav,importNav,headNav, ...primaryNav, ...insightNav, ...otherNav];
let data;
let sessionInfo;
let page = 'overview';
let detailId = 0;
let detailTab = 'summary';
let currency = 'USD';
let chartMonths = 6;
let calendarMonth = '';
let reminderFilter = 'Sent';
let filter = { query: '', status: '', team: '', sort: 'id', descending: false, page: 1 };
let flashTimer;
let sidebarOpen = false;
let fieldSequence = 0;

async function api(url, method = 'GET', body) {
  const res = await fetch(url, {
    method, headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = await res.json();
  if (!res.ok) throw Object.assign(new Error(payload.error || 'Request failed.'), { status: res.status });
  return payload;
}
function notify(message, failure = false) {
  toast.textContent = message;
  toast.hidden = false;
  toast.className = `toast ${failure ? 'failure' : ''}`;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}
function empty(title, description, key = 'layers') {
  return `<div class="empty"><span class="empty-icon">${icon(key, 23)}</span><h3>${esc(title)}</h3><p>${esc(description)}</p></div>`;
}
function brand() {
  return `<img class="enil-logo" src="/brands/enil-ai.svg" alt="ENIL AI — Subscription Manager" />`;
}
function login(error = '') {
  if (sessionInfo?.setup) {
    app.innerHTML = `<main class="login-page"><section class="login-card"><div class="brand">${brand()}</div>
      <h1>Create your admin account</h1><p>Set up your empty workspace. You can add teams, users, and subscriptions after signing in.</p>
      <form data-form="setup"><div class="form-message" role="alert" hidden></div>
      ${field('Full name', input('name','','text','required maxlength="120" autocomplete="name"'))}
      ${field('Email address',input('email','','email','required maxlength="254" autocomplete="username"'))}
      ${field('Password (at least 12 characters)',input('password','','password','required minlength="12" maxlength="128" autocomplete="new-password"'))}
      <button class="button primary" type="submit">Create workspace</button></form></section></main>`;
    return;
  }
  app.innerHTML = `<main class="login-page"><section class="login-card"><div class="brand">${brand()}</div><h1>Sign in to Enil AI</h1><p>Manage your organization’s AI subscriptions.</p>
    <form data-form="login"><div class="form-message" role="alert" ${error ? '' : 'hidden'}>${esc(error)}</div>
      ${field('Email address', input('email', '', 'email', 'autocomplete="username" required'))}
      ${field('Password', input('password', '', 'password', 'autocomplete="current-password" required'))}
      <button class="button primary" type="submit">Sign in ${icon('arrow', 16)}</button>
    </form>${sessionInfo?.demo ? `<div class="login-demo"><span>Demo accounts</span><div>${['Admin','Manager','Viewer'].map(role => button(role, 'demo-login', '', 'secondary', `data-role="${role.toLowerCase()}"`)).join('')}</div></div>` : ''}</section></main>`;
}
async function boot() {
  try {
    sessionInfo = await api('/api/session');
    if (!sessionInfo.actor && sessionInfo.demo && !sessionStorage.getItem('enil-signed-out')) {
      sessionInfo = await api('/api/login', 'POST', { email: 'admin@enil.demo', password: 'EnilDemo2026!' });
    }
    if (!sessionInfo.actor) return login();
    await refresh();
    navigate();
  } catch (error) {
    if (error.status === 401) { login(error.message); return; }
    app.innerHTML = `<main class="boot">${empty('Could not load Enil AI', error.message, 'warning')}${button('Try again', 'retry')}</main>`;
  }
}
async function refresh() {
  data = await api('/api/data');
  const codes = [...new Set(data.subscriptions.map(item => item.currency).filter(Boolean))];
  if (codes.length && !codes.includes(currency)) currency = codes[0];
  if (!calendarMonth) calendarMonth = data.today.slice(0, 7) + '-01';
}
function navigate() {
  const [target, sub] = location.hash.slice(1).split('/');
  const nextId = target === 'subscriptions' ? Number(sub) : 0;
  if (nextId !== detailId) detailTab = 'summary';
  detailId = nextId;
  page = detailId ? 'detail' : navItems.some(item => item[1] === target) ? target : 'overview';
  if (page === 'billing' && !writable()) page = 'overview';
  if (page === 'bulk' && !admin()) page = 'overview';
  if (page === 'members' && !writable()) page = 'overview';
  if (page === 'leadership' && !data.teamUsage) page = 'overview';
  if (data.teamUsage && (!target || target === 'overview')) page = 'leadership';
  sidebarOpen = false;
  render();
  window.scrollTo(0, 0);
}
function render(content = {}) {
  if (!data) return;
  if (actor().role === 'Finance') {
    app.innerHTML = `<header class="topbar"><div class="brand">${brand()}</div>
      <div class="top-actions"><strong>Finance</strong>${button('Sign out','logout','logout')}</div></header>
      <main class="main">${billing()}</main>`;
    return;
  }
  const label = navItems.find(item => item[1] === page)?.[0] || 'Subscriptions';
  const view = ({ overview, billing, bulk, members, applications, leadership, subscriptions, detail, approvals, calendar, teams, users, costs, usage, reports, notifications, settings })[page];
  app.innerHTML = `<div class="shell ${sidebarOpen ? 'sidebar-open' : ''}"><a class="skip-link" href="#main-content">Skip to main content</a>
    <aside class="sidebar"><a href="#overview" class="brand">${brand()}</a>
      <nav aria-label="Main navigation">
        <div class="nav-group"><p>WORKSPACE</p>${(data.teamUsage ? [headNav,...primaryNav.slice(1)] : [...primaryNav,...(writable() ? [memberNav,billingNav] : []),...(admin() ? [importNav] : [])]).map(item => nav(...item)).join('')}</div>
        <div class="nav-group"><p>INSIGHTS</p>${insightNav.map(item => nav(...item)).join('')}</div>
        <div class="nav-group nav-preferences">${otherNav.map(item => nav(...item)).join('')}</div>
      </nav>
      <div class="sidebar-bottom"><button class="account" type="button" data-action="account"><span class="avatar">${esc(initials(actor().name))}</span><span class="account-copy"><strong>${esc(actor().name)}</strong><small>${actor().role === 'Admin' ? 'Administrator' : esc(roleLabel(actor().role))}</small></span>${icon('dots', 17)}</button></div>
    </aside>
    ${sidebarOpen ? '<button class="overlay" data-action="menu" aria-label="Close navigation"></button>' : ''}
    <div class="workspace"><header class="topbar"><div class="breadcrumb"><button type="button" class="icon-button mobile-toggle" data-action="menu" aria-label="Toggle navigation">${icon('menu')}</button><span>Workspace</span>${icon('right', 13)}<strong>${label}</strong></div>
      <div class="top-actions"><button type="button" class="top-search" data-action="search" aria-label="Search subscriptions">${icon('search', 17)}<span>Search subscriptions</span><kbd>Ctrl K</kbd></button>
        <a href="#notifications" class="icon-button bell-button" aria-label="Notifications${unread() ? ' (' + unread() + ' unread)' : ''}">${icon('bell', 20)}${unread() ? '<i></i>' : ''}</a><span class="top-divider"></span><button type="button" class="avatar top-avatar" data-action="account" aria-label="Account">${esc(initials(actor().name))}</button>
      </div></header>
      <main class="main" id="main-content" tabindex="-1">${view()}</main>
    </div></div>`;
  if (content.focusSearch) {
    const search = document.querySelector('#registry-search');
    search?.focus();
    if (content.cursor !== undefined) search?.setSelectionRange(content.cursor, content.cursor);
  }
}
function heading(title, description, actions = '', kicker = '') {
  return `<div class="page-heading"><div>${kicker ? `<div class="kicker">${kicker}</div>` : ''}<h1>${esc(title)}</h1><p>${esc(description)}</p></div>${actions ? `<div class="heading-actions">${actions}</div>` : ''}</div>`;
}
function metric(label, value, description, key, color, emphasis = '') {
  return `<article class="metric"><div class="metric-head"><span class="metric-icon ${color}">${icon(key, 19)}</span>${emphasis}</div><p class="metric-label">${esc(label)}</p><strong>${esc(value)}</strong><div class="metric-note">${description}</div></article>`;
}
function overview() {
  const live = activeSubs();
  const upcoming = renewals().filter(item => dateGap(data.today, renewalDueDate(item)) <= 30);
  const expiringCount = data.subscriptions.filter(sub => {
    if (['Cancelled', 'Expired'].includes(sub.displayStatus)) return false;
    const end = nextApprovalExpiry(data.approvals.filter(item => item.subscriptionId === sub.id), data.today);
    return end && dateGap(data.today, end) <= 30;
  }).length;
  const spare = sum(live.filter(item => !listedCount(item)).map(item => Math.max(item.seats - item.seatsUsed, 0)));
  const rate = sum(live.filter(item => item.currency === currency).map(monthly));
  const trend = trendData(2);
  const change = trend[0].value ? Math.round((trend[1].value / trend[0].value - 1) * 100) : null;
  return `${heading('Subscription overview', 'Track AI subscriptions, spending, and renewals across your workspace.',
    `${button('Export', 'export', 'download')}${writable() ? button('Add subscription', 'new-sub', 'plus', 'primary') : ''}`)}
    <section class="metrics" aria-label="Overview metrics">
      ${metric('Total subscriptions', data.subscriptions.length, `${live.length} active subscriptions`, 'layers', 'violet')}
      ${metric('Monthly spend', live.some(sub => sub.currency === currency) ? currencyMoney(rate) : '—', 'Monthly run rate · ' + currency, 'dollar', 'mint', change === null ? '' : `<span class="trend-chip" title="Current month to date vs. equivalent prior-month days">${icon('upRight', 11)} ${change > 0 ? '+' : ''}${change}%</span>`)}
      ${metric('Renewals due', upcoming.length, 'In the next 30 days', 'calendar', 'amber')}
      ${metric('Expiring approvals', expiringCount, 'In the next 30 days', 'shield', 'rose')}
      ${metric('Unused seats', live.some(item => listedCount(item)) ? '—' : spare, live.some(item => listedCount(item)) ? 'Seat assignments unconfirmed' : 'Across active subscriptions', 'teams', 'blue')}
    </section>
    <div class="chart-grid">${spendChart()}${usageChart(live)}</div>
    ${registry(true)}`;
}
function trendData(count = chartMonths) {
  const [year, month] = data.today.split('-').map(Number);
  const day = Number(data.today.slice(-2));
  const source = data.subscriptions.filter(item => item.currency === currency);
  return Array.from({ length: count }, (_, index) => {
    const offset = index - count + 1;
    const date = new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
    const last = new Date(Date.UTC(year, month + offset, 0));
    const end = count === 2 ? addDays(date, Math.min(day, last.getUTCDate()) - 1) : offset === 0 ? data.today : last.toISOString().slice(0, 10);
    return { date, value: sum(source.map(sub => spendBetween(sub, date, end))) };
  });
}
function spendChart() {
  if (data.subscriptions.length && !data.subscriptions.some(sub => sub.currency)) return panel('Spend trend','',empty('Costs not recorded','Enter subscription prices to see spending trends.','dollar'));
  const trend = trendData();
  const max = Math.max(100, ...trend.map(item => item.value));
  const step = Math.max(50, 10 ** Math.floor(Math.log10(max / 4)));
  const ceiling = Math.ceil(max / (step * 4)) * step * 4;
  const width = 610, plotLeft = 58, plotRight = 595, top = 13, bottom = 141;
  const points = trend.map((item, index) => [plotLeft + index * (plotRight - plotLeft) / (trend.length - 1), bottom - item.value / ceiling * (bottom - top)]);
  const line = points.slice(1).reduce((path, [x, y], index) => {
    const [prevX, prevY] = points[index];
    const mid = (prevX + x) / 2;
    return path + ` C${mid},${prevY} ${mid},${y} ${x},${y}`;
  }, `M${points[0].join(',')}`);
  return `<section class="panel chart-card"><div class="panel-head"><div><h2>Spend trend</h2><p>Scheduled subscription spend by month</p></div>
    <div class="chart-controls">${page === 'overview' && new Set(data.subscriptions.map(sub => sub.currency).filter(Boolean)).size > 1 ? currencySelect() : ''}${select('chart-period', [['6','Last 6 months'],['12','Last 12 months']], chartMonths, '', 'aria-label="Spend trend period" data-change="chart-period"')}</div></div>
    <div class="chart-legend"><span></span> Monthly spend · ${esc(currency)}</div>
    <svg class="spend-chart" viewBox="0 0 ${width} 166" role="img" aria-label="${esc(trend.map(item => monthLabel(item.date) + ' ' + currencyMoney(item.value)).join(', '))}">
      <defs><linearGradient id="chart-fill" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox"><stop offset="0%" stop-color="#9375ff" stop-opacity=".25"></stop><stop offset="100%" stop-color="#9375ff" stop-opacity=".025"></stop></linearGradient></defs>
      ${Array.from({ length: 5 }, (_, index) => { const y = top + index * (bottom - top) / 4; return `<line x1="${plotLeft}" x2="${plotRight}" y1="${y}" y2="${y}"/><text x="1" y="${y + 4}">${esc(currencyMoney(ceiling * (4 - index) / 4))}</text>`; }).join('')}
      <path d="${line} L${plotRight},${bottom} L${plotLeft},${bottom} Z" fill="url(#chart-fill)"></path>
      <path d="${line}" fill="none" stroke="#7853ee" stroke-width="2.7" stroke-linecap="round"></path>
      ${points.map(([x, y], index) => `<circle cx="${x}" cy="${y}" r="3.8" fill="#fff" stroke="#7853ee" stroke-width="2"><title>${esc(monthLabel(trend[index].date) + ': ' + currencyMoney(trend[index].value))}</title></circle>${chartMonths === 12 && index % 2 === 1 && index !== 11 ? '' : `<text x="${x}" y="162" text-anchor="${index === 0 ? 'start' : index === points.length - 1 ? 'end' : 'middle'}">${monthLabel(trend[index].date)}</text>`}`).join('')}
    </svg></section>`;
}
function usageChart(items) {
  if (items.length && items.every(item => listedCount(item))) {
    return panel('Listed users by tool','Seat assignments are unconfirmed.',table(['Tool','Listed users','Purchased seats'],
      items.map(item => [esc(item.name),listedCount(item),item.seats ?? '—'])));
  }
  const tools = items.filter(item => !listedCount(item)).slice().sort((a, b) => b.seatsUsed - a.seatsUsed).slice(0, 4);
  return `<section class="panel chart-card usage-card"><div class="panel-head"><div><h2>Seat utilization</h2><p>License usage by top AI tools</p></div><a class="inline-link" href="#usage">View usage ${icon('arrow', 14)}</a></div>
    ${tools.length ? `<div class="usage-items">${tools.map(item => `<div class="usage-item">${toolMark(item.name)}<div class="usage-fill"><div><strong>${esc(item.name)}</strong><span>${item.seatsUsed}/${item.seats} seats</span></div>${bar(percent(item))}</div><b>${percent(item)}%</b></div>`).join('')}</div>` : empty('No active tools', 'Seat utilization appears when subscriptions are active.', 'pulse')}</section>`;
}
function bar(value) {
  return `<div class="progress ${value < 50 ? 'low' : ''}" role="img" aria-label="${value}% utilization"><span style="width:${Math.min(value, 100)}%"></span></div>`;
}
function subscriptions() {
  return heading('Subscriptions', 'Manage plan details, renewals, and ownership for every AI tool.',
    `${button('Export', 'export', 'download')}${writable() ? button('Add subscription', 'new-sub', 'plus', 'primary') : ''}`) + registry(false);
}
function registry(compact) {
  const search = filter.query.trim().toLowerCase();
  const filtered = data.subscriptions.filter(sub => {
    const words = [sub.name, sub.vendor, sub.plan, sub.owner, teamName(sub.teamId)].join(' ').toLowerCase();
    return (!search || words.includes(search)) && (!filter.status || sub.displayStatus === filter.status) &&
      (!filter.team || sub.teamId === Number(filter.team));
  });
  const sort = filter.sort;
  const direction = filter.descending ? -1 : 1;
  filtered.sort((a, b) => {
    if (sort === 'renewalDate') return direction * renewalDueDate(a).localeCompare(renewalDueDate(b));
    if (sort === 'department') return direction * teamName(a.teamId).localeCompare(teamName(b.teamId));
    if (sort === 'cost' && a.currency !== b.currency) return direction * String(a.currency).localeCompare(String(b.currency));
    return direction * (typeof a[sort] === 'number' ? a[sort] - b[sort] : String(a[sort]).localeCompare(String(b[sort])));
  });
  const pageSize = compact ? 5 : 9;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  filter.page = Math.min(filter.page, pages);
  const start = (filter.page - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);
  const column = (label, key) => `<th scope="col" ${sort === key ? `aria-sort="${filter.descending ? 'descending' : 'ascending'}"` : ''}><button data-action="sort" data-sort="${key}">${label}${icon(sort === key ? 'down' : 'sort', 12)}</button></th>`;
  return `<section class="panel registry"><div class="panel-head registry-heading"><div><h2>Subscription registry</h2><p>Browse and manage your AI tool subscriptions.</p></div>${compact ? '<a class="inline-link" href="#subscriptions">View all subscriptions ' + icon('arrow', 14) + '</a>' : ''}</div>
    <div class="table-toolbar"><label class="table-search">${icon('search', 17)}<input type="search" placeholder="Search subscriptions..." id="registry-search" aria-label="Search subscriptions" value="${esc(filter.query)}"></label>
    <div class="table-filters">${select('status-filter', [...statuses,'Incomplete'].map(item => [item,item]), filter.status, 'All statuses', 'aria-label="Filter by status" data-change="status-filter"')}
    ${select('team-filter', data.teams.map(item => [item.id,item.name]), filter.team, 'All teams', 'aria-label="Filter by team" data-change="team-filter"')}</div></div>
    ${rows.length ? `<div class="table-scroll"><table><thead><tr>${column('Tool', 'name')}${column('Department','department')}${column('Status','displayStatus')}${column('Renewal due','renewalDate')}${column('Seats','seatsUsed')}${column('Cost / cycle','cost')}<th scope="col"><span class="sr-only">Details</span></th></tr></thead>
    <tbody>${rows.map(sub => `<tr><td><a class="tool-cell" href="#subscriptions/${sub.id}">${toolMark(sub.name)}<span><strong>${esc(sub.name)}</strong><small>${esc([sub.vendor,sub.plan].filter(Boolean).join(' · ') || sub.purpose || '')}</small></span></a></td>
      <td>${esc(teamName(sub.teamId))}</td><td>${badge(sub.displayStatus)}</td><td class="nowrap">${renewalLabel(sub)}</td><td>${sub.seatsUsed} / ${sub.seats ?? '—'}${listedCount(sub) ? `<small style="display:block">${listedCount(sub)} listed</small>` : ''}</td>
      <td class="cost-cell"><strong>${currencyMoney(sub.cost, sub.currency, sub.cost % 1 ? 2 : 0)}</strong><small>${sub.cost == null ? '' : sub.billingCycle === 'Annual' ? ' / yr' : ' / mo'}</small></td>
      <td><a href="#subscriptions/${sub.id}" class="icon-button" aria-label="Open ${esc(sub.name)}">${icon('dots', 17)}</a></td></tr>`).join('')}</tbody></table></div>
    <div class="table-footer"><span>Showing ${start + 1}–${start + rows.length} of ${filtered.length} subscriptions</span><div><button class="icon-button" data-action="table-prev" aria-label="Previous page" ${filter.page <= 1 ? 'disabled' : ''}>${icon('left', 16)}</button><span>${filter.page} / ${pages}</span><button class="icon-button" data-action="table-next" aria-label="Next page" ${filter.page >= pages ? 'disabled' : ''}>${icon('right', 16)}</button></div></div>`
    : empty('No subscriptions found', search || filter.status || filter.team ? 'Try a different search or filter.' : 'Add a subscription to start tracking your tools.')}</section>`;
}
function attributes(values) {
  return Object.entries(values).map(([key, value]) => ` ${key}="${esc(value)}"`).join('');
}
function input(name, value = '', type = 'text', extra = '') {
  return `<input ${attributes({ name, type, value })} ${extra}>`;
}
function select(name, options, selected = '', placeholder = '', extra = '') {
  return `<select name="${esc(name)}" ${extra}>${placeholder ? `<option value="">${esc(placeholder)}</option>` : ''}${options.map(([value, label]) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
}
function field(label, content, wide = false) {
  const control = /^<(input|textarea|select)\b/.exec(content);
  const id = 'field-' + ++fieldSequence;
  const labelMarkup = control ? `<label for="${id}">${esc(label)}</label>` : `<span>${esc(label)}</span>`;
  const markup = control ? content.replace(control[0], control[0] + ` id="${id}"`) : content;
  return `<div class="field ${wide ? 'wide' : ''}">${labelMarkup}${markup}</div>`;
}
function optionPairs(values) { return values.map(value => [value, value]); }
function notice(content) { return `<div class="notice">${icon('warning', 17)}<span>${esc(content)}</span></div>`; }
function panel(title, description, body, action = '') {
  return `<section class="panel module"><div class="panel-head"><div><h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}</div>${action}</div>${body}</section>`;
}
function table(headers, rows, emptyTitle = 'No records found', emptyDescription = 'Records will appear here when available.') {
  if (!rows.length) return empty(emptyTitle, emptyDescription);
  return `<div class="table-scroll"><table><thead><tr>${headers.map(key => `<th scope="col">${esc(key)}</th>`).join('')}</tr></thead><tbody>
  ${rows.map(row => `<tr>${row.map(value => `<td>${value}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function definition(values) {
  return `<dl class="definition">${values.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value ?? '—')}</dd></div>`).join('')}</dl>`;
}
function detail() {
  const sub = data.subscriptions.find(item => item.id === detailId);
  if (!sub) return empty('Subscription unavailable', 'The subscription could have been deleted or moved to another department.');
  return `<a class="back-link" href="#subscriptions">${icon('left', 15)} All subscriptions</a>
    <div class="detail-title">${toolMark(sub.name)}${heading(sub.name, sub.vendor + ' · ' + sub.plan,
      (owns(sub) ? button('Edit subscription', 'edit-sub', 'settings') : '') + (admin() ? button('Delete', 'delete-sub', '', 'danger') : ''))}</div>
    <div class="tabs" role="group" aria-label="Subscription sections">${[['summary','Details'],['approvals','Approvals'],['allocations','Team allocation'],['licenses','Assigned users'],...(owns(sub) ? [['documents','Invoices & receipts']] : [])].map(([id, label]) => `<button type="button" data-action="detail-tab" data-tab="${id}" aria-pressed="${detailTab === id}">${label}</button>`).join('')}</div>
    ${detailTab === 'documents' && owns(sub) ? subscriptionFiles(sub) : detailTab === 'summary' ? detailSummary(sub) : detailTab === 'approvals' ? detailApprovals(sub) : detailTab === 'allocations' ? detailAllocations(sub) : detailLicenses(sub)}`;
}
function listedCount(sub) {
  return data.licenses.filter(item => item.subscriptionId === sub.id && item.status === 'Listed').length;
}
function detailSummary(sub) {
  return `<div class="two-columns">${panel('Subscription details', '', `<div class="module-body">${badge(sub.displayStatus)}${definition([
    ['Tool',sub.name],['Purpose / usage',sub.purpose || '—'],['Vendor',sub.vendor || '—'],['Plan / tier',sub.plan],['Owner',sub.owner],['Department',teamName(sub.teamId)],
    ['Billing cycle',sub.billingCycle],['Start date',sub.startDate],['End date',sub.endDate],['Renewal due',renewalLabel(sub)],
    ['Cycle cost',currencyMoney(sub.cost,sub.currency,2)],['Term cost',currencyMoney(sub.totalCost,sub.currency,2)],['Currency', sub.currency]
  ])}</div>`)}${panel('Seat usage', 'Active assignments count toward occupied seats.', `<div class="module-body">${bar(percent(sub))}
  ${definition([['Listed users',listedCount(sub)],['Used',sub.seatsUsed],['Purchased',sub.seats],['Available',sub.seats && !listedCount(sub) ? Math.max(0, sub.seats-sub.seatsUsed) : '—'],
    ['Utilization',sub.seats && !listedCount(sub) ? percent(sub)+'%' : '—'],['Idle licenses',sub.idleSeats],['Active in last 30 days',sub.activeUsers]])}
    ${!listedCount(sub) && percent(sub) < 50 && isLive(sub,data.today) ? notice('Utilization is below 50%.') : ''}${sub.seatsUsed > sub.seats ? notice('Assigned licenses exceed purchased seats.') : ''}</div>`)}</div>`;
}
function detailApprovals(sub) {
  const items = data.approvals.filter(item => item.subscriptionId === sub.id).sort((a,b) => b.requestedAt.localeCompare(a.requestedAt) || b.id-a.id);
  const pending = items.some(item => item.status === 'Pending');
  const canRequest = owns(sub) && !pending && sub.status !== 'Cancelled';
  return panel('Approval timeline', 'Request dates, assigned reviewers, and decisions.', items.length ? `<ol class="timeline">${items.map(item => `<li>
    <div class="timeline-dot">${icon('shield', 16)}</div><div><div class="timeline-title"><h3>Approval requested</h3>${badge(item.status)}</div>
    <p>${esc(item.requester)} requested review from ${esc(item.reviewer)} · ${esc(moment(item.requestedAt))}</p>
    <p><strong>Approval period</strong> ${esc(item.startDate)} to ${esc(item.endDate)}</p>
    ${item.requestComments ? `<blockquote>${esc(item.requestComments)}</blockquote>` : ''}
    ${item.reviewedAt ? `<div class="timeline-decision"><p><strong>${item.status} by ${esc(item.reviewer)}</strong> · ${esc(moment(item.reviewedAt))}</p>${item.reviewComments ? `<blockquote>${esc(item.reviewComments)}</blockquote>` : ''}</div>` : ''}
    ${admin() ? button('Edit approval','edit-approval','','secondary',`data-id="${item.id}"`) : ''}
    ${admin() && item.status === 'Pending' && item.requesterId !== actor().id ? button('Review request', 'review', 'check', 'primary', `data-id="${item.id}"`) : ''}
    </div></li>`).join('')}</ol>` : empty('No approval requests', 'Requests and decisions will appear in this timeline.', 'shield'),
  canRequest ? button('Request approval', 'request', 'plus', 'primary') : '');
}
function detailAllocations(sub) {
  const allocation = data.allocations.filter(item => item.subscriptionId === sub.id);
  const total = sum(allocation.map(item => item.seats));
  const visible = allocation.filter(item => actor().role !== 'Manager' || item.teamId === actor().teamId);
  const body = `<div class="module-body">${definition([['Purchased',sub.seats],['Allocated',total],['Unallocated',Math.max(0, sub.seats-total)]])}
    ${total > sub.seats ? notice(`Over-allocated by ${total-sub.seats} ${total-sub.seats === 1 ? 'seat' : 'seats'}.`) : ''}</div>
    ${table(['Department','Allocated seats','In use',''], visible.map(item => {
      const used = data.licenses.filter(license => license.subscriptionId === sub.id && license.status === 'Active' && license.teamId === item.teamId).length;
      return [esc(teamName(item.teamId)), item.seats, `${used}${used > item.seats ? ' · Over capacity' : ''}`,
        admin() ? button('Edit', 'allocation', '', 'secondary', `data-id="${item.teamId}"`) : ''];
    }), 'No allocated seats', 'Allocate seats to departments to track capacity.')}`;
  return panel('Team allocation', 'Compare department allocations with purchased seats.', body, admin() ? button('Allocate seats', 'allocation', 'plus', 'primary') : '');
}
function detailLicenses(sub) {
  const licenses = data.licenses.filter(item => item.subscriptionId === sub.id);
  return panel('Assigned users', 'Listed users were named in the source. Only confirmed active assignments count as occupied seats.',
    table(['User','Subscription email','Department','Subscription role','License','Last active','Cost / cycle',''], licenses.map(item => {
      const user = data.users.find(entry => entry.id === item.userId);
      return [`<strong>${esc(user?.name)}</strong>`,esc(item.subscriptionEmail || '—'), esc(teamName(item.teamId)), esc(item.role), badge(item.status),
        dateLabel(item.lastActive), item.status === 'Active' && sub.cost != null ? currencyMoney(sub.cost / Math.max(sub.seatsUsed,1),sub.currency,2) : '—',
        writable() ? button('Edit', 'license', '', 'secondary', `data-id="${item.userId}"`) : ''];
    }), 'No assigned users', 'Assign a user to track their license and activity.',),
    writable() ? button('Assign user', 'license', 'plus', 'primary') : '');
}
function approvals() {
  const items = [...data.approvals].sort((a,b) => Number(b.status === 'Pending') - Number(a.status === 'Pending') || b.requestedAt.localeCompare(a.requestedAt));
  return heading('Approvals', 'Track approval requests, review decisions, and renewal periods.') +
    panel('Approval requests', `${items.filter(item => item.status === 'Pending').length} awaiting review`, table(
      ['Subscription','Requester','Reviewer','Approval period','Status',''],
      items.map(item => [`<a class="inline-link" href="#subscriptions/${item.subscriptionId}" data-action="approval-link">${esc(subName(item.subscriptionId))}</a>`, esc(item.requester), esc(item.reviewer),
        `<span class="nowrap">${esc(item.startDate)} → ${esc(item.endDate)}</span>`, badge(item.status),
        admin() && item.status === 'Pending' && item.requesterId !== actor().id
          ? button('Review', 'review', '', 'secondary', `data-id="${item.id}"`) : '']),
      'No approvals yet','Request approval from a subscription’s approval timeline.'));
}
function calendar() {
  const [year, month] = calendarMonth.split('-').map(Number);
  const first = new Date(Date.UTC(year, month-1, 1));
  const leading = (first.getUTCDay()+6)%7;
  const dayCount = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const items = data.subscriptions.filter(sub => !['Cancelled','Expired'].includes(sub.displayStatus));
  const records = items.flatMap(sub => {
    const due = renewalDueDate(sub);
    const renewal = [due, sub.renewalDate ? 'Renewal' : 'Renewal due (end date)', sub];
    return due === sub.endDate ? [renewal] : [renewal, [sub.endDate,'Expiry',sub]];
  });
  const monthRows = records.filter(([date]) => date?.startsWith(calendarMonth.slice(0,7))).sort((a,b) => a[0].localeCompare(b[0]));
  const cells = Array.from({ length: Math.ceil((leading + dayCount)/7)*7 }, (_, index) => {
    const day = addDays(calendarMonth, index-leading);
    const events = monthRows.filter(item => item[0] === day);
    return `<div class="calendar-day ${day === data.today ? 'today' : ''} ${day.slice(0,7) !== calendarMonth.slice(0,7) ? 'outside' : ''}"><span>${Number(day.slice(-2))}</span>
      ${events.map(([, label, sub]) => `<a class="calendar-event ${label === 'Expiry' ? 'expiry' : ''}" href="#subscriptions/${sub.id}" title="${esc(label + ': ' + sub.name)}">${esc(sub.name)} <small>${label}</small></a>`).join('')}</div>`;
  }).join('');
  const controls = `<div class="calendar-controls">${button('Today','calendar-today')}<button class="icon-button" data-action="calendar-prev" aria-label="Previous month">${icon('left')}</button><button class="icon-button" data-action="calendar-next" aria-label="Next month">${icon('right')}</button></div>`;
  return heading('Renewal calendar','See subscription renewals and end dates at a glance.') +
    panel(titleDate(calendarMonth), 'Dates use ' + data.settings.timezone, `<div class="calendar-scroll"><div class="calendar-grid">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => `<div class="weekday">${day}</div>`).join('')}${cells}</div></div>`, controls) +
    panel('Schedule for this month','', table(['Date','Subscription','Event','Cycle cost'],monthRows.map(([date, label, sub]) => [
      esc(date), `<a class="inline-link" href="#subscriptions/${sub.id}">${esc(sub.name)}</a>`, label, currencyMoney(sub.cost,sub.currency,2)
    ]),'No events this month','Navigate to another month or add an upcoming renewal.'));
}
function teams() {
  const teams = data.teams.filter(item => actor().role !== 'Manager' || item.id === actor().teamId);
  return heading('Teams','Track seat budgets and subscription ownership by department.', admin() ? button('Add department','team','plus','primary') : '') +
    `<div class="team-grid">${teams.length ? teams.map(team => {
      const allocated = data.allocations.filter(item => item.teamId === team.id);
      const used = data.licenses.filter(item => item.teamId === team.id && item.status === 'Active').length;
      const seats = sum(allocated.map(item => item.seats));
      return `<section class="panel team-card"><span class="metric-icon violet" style="color:${esc(team.color)}">${icon('teams',19)}</span><h2>${esc(team.name)}</h2>${admin() ? button('Edit team','edit-team','','secondary',`data-id="${team.id}"`) : ''}<p>${data.users.filter(user => user.teamId === team.id).length} people · ${allocated.length} subscriptions</p>
      ${bar(seats ? Math.round(used / seats * 100) : 0)}<div class="team-seat"><span>${used} in use</span><span>${seats} allocated</span></div>
      ${used > seats ? notice('Active assignments exceed team allocation.') : ''}<div class="team-tools">${allocated.map(item => `<a href="#subscriptions/${item.subscriptionId}" class="inline-link">${esc(subName(item.subscriptionId))}<small>${item.seats} seats</small></a>`).join('')}</div></section>`;
    }).join('') : empty('No departments','Add a department to organize subscriptions.','teams')}</div>`;
}
function userDetails(id) {
  const user = data.users.find(item => item.id === id);
  const back = `<a class="back-link" href="#users">${icon('left',15)} All users</a>`;
  if (!user) return back + empty('User unavailable','Return to the directory to choose another user.','user');
  const subscriptions = new Map(data.subscriptions.map(sub => [sub.id, sub]));
  const licenses = data.licenses.filter(item => item.userId === id && subscriptions.has(item.subscriptionId));
  const cards = licenses.map(license => {
    const sub = subscriptions.get(license.subscriptionId);
    const price = sub.cost == null ? '—' : currencyMoney(sub.cost,sub.currency,2) + ' ' + sub.currency;
    return `<article class="panel person-tool">
      <div class="panel-head">
        <a class="tool-cell" href="#subscriptions/${sub.id}">${toolMark(sub.name)}<strong>${esc(sub.name)}</strong></a>
        ${badge(sub.displayStatus)}
      </div>
      ${sub.purpose ? `<p class="form-help">${esc(sub.purpose)}</p>` : ''}
      ${definition([
        ['Subscription email',license.subscriptionEmail || '—'],['License status',license.status],['Tool role',license.role],['Last active',dateLabel(license.lastActive)],
        ['Plan',sub.plan || '—'],['Billing cycle',sub.billingCycle],['Subscription cost / cycle',price],
        ['Start date',dateLabel(sub.startDate)],['End date',dateLabel(sub.endDate)],['Renewal due',renewalLabel(sub)],
        ['Purchased seats',sub.seats ?? '—'],['Owner',sub.owner || '—'],['Department',teamName(sub.teamId)]
      ])}
      <a class="inline-link" href="#subscriptions/${sub.id}">View subscription ${icon('arrow',14)}</a>
    </article>`;
  });
  return back + heading(user.name,[teamName(user.teamId),roleLabel(user.role),user.email].filter(Boolean).join(' · '),
    admin() ? button('Edit user','user','','secondary',`data-id="${id}"`) : '') +
    `<div class="person-summary"><h2>Tools & subscriptions (${cards.length})</h2>
    ${licenses.some(item => item.status === 'Listed') ? '<p class="form-help">Listed means the user was named in the source data. Seat assignment and activity are unconfirmed.</p>' : ''}</div>` +
    (cards.length ? `<div class="person-tools">${cards.join('')}</div>` : empty('No tools assigned','This user has no visible subscription records.','layers'));
}

function users() {
  const id = Number(location.hash.split('/')[1]);
  if (id) return userDetails(id);
  return heading('Users','Select a user to see their tools and subscription details.',admin() ? '<button type="button" class="button secondary" data-action="bulk-assign" disabled>Assign selected</button>' + button('Add user','user','plus','primary') : '') +
    panel('User directory',`${data.users.length} people`,(admin() ? '<label class="select-all"><input type="checkbox" id="select-users"> Select all users</label>' : '') + table(['Name','Department','Role','Listed tools','Active licenses','Last activity',''],
      data.users.map(user => {
        const licenses = data.licenses.filter(item => item.userId === user.id && item.status === 'Active');
        const last = licenses.map(item => item.lastActive).filter(Boolean).sort().at(-1);
        return [`${admin() ? `<input type="checkbox" class="user-check" value="${user.id}" aria-label="Select ${esc(user.name)}">` : ''}<a class="tool-cell user-link" href="#users/${user.id}"><span class="avatar">${esc(initials(user.name))}</span><span><strong>${esc(user.name)}</strong><small>${esc(user.email)}</small></span></a>`,
          esc(teamName(user.teamId)), esc(roleLabel(user.role)), data.licenses.filter(item => item.userId === user.id && item.status === 'Listed').length, licenses.length, dateLabel(last),
          admin() ? [
            button('Edit', 'user', '', 'secondary', `data-id="${user.id}"`),
            user.id === actor().id ? '' : button('Delete', 'delete-user', '', 'danger',
              `data-id="${user.id}" aria-label="Delete ${esc(user.name)}"`)
          ].join(' ') : ''];
      }),'No users in this department','Add a user to start assigning licenses.'));
}
function currencySelect() {
  return select('currency',optionPairs([...new Set([...data.subscriptions.map(sub => sub.currency).filter(Boolean),currency])]),currency,'','aria-label="Report currency" data-change="currency"');
}
function costs() {
  const live = activeSubs().filter(item => item.currency === currency);
  const runRate = sum(live.map(monthly));
  const total = sum(data.subscriptions.filter(item => item.currency === currency).map(item => item.totalCost));
  const seatCount = sum(live.map(item => item.seats));
  const activeCount = data.activeUsersByCurrency[currency] || 0;
  const forecast = renewals().filter(item => item.currency === currency && dateGap(data.today,item.renewalDate) <= 30);
  const sharedSpend = new Map();
  for (const sub of live) {
    const allocated = data.allocations.filter(item => item.subscriptionId === sub.id);
    const count = sum(allocated.map(item => item.seats));
    const basis = Math.max(sub.seats,count);
    const add = (id, value) => sharedSpend.set(id,(sharedSpend.get(id) || 0)+value);
    allocated.forEach(item => add(item.teamId,monthly(sub)*item.seats/basis));
    add(sub.teamId,monthly(sub)*(basis-count)/basis);
  }
  return heading('Cost analytics','Review subscription spend, unit costs, and upcoming renewals.',currencySelect() + button('Export','export','download')) +
    `<section class="metrics">${metric('Total term spend',currencyMoney(total),'Across subscription terms','dollar','violet')}
    ${metric('Monthly run rate',currencyMoney(runRate),'Across live subscriptions','analytics','mint')}
    ${metric('Cost per seat',currencyMoney(seatCount ? runRate / seatCount : 0,currency,2),'Monthly · purchased seats','teams','blue')}
    ${metric('Cost per active user',currencyMoney(activeCount ? runRate / activeCount : 0,currency,2),'Monthly · distinct active users','user','rose')}
    ${metric('Renewal forecast',currencyMoney(sum(forecast.map(item => item.cost))),'In the next 30 days','calendar','amber')}</section>
    <div class="two-columns">${spendChart()}${panel('Spend by team','Monthly cost apportioned by seat allocation.',table(['Department','Monthly spend'],
      [...sharedSpend].filter(([id]) => actor().role !== 'Manager' || actor().teamId === id).sort((a,b) => b[1]-a[1]).map(([id,value]) => [esc(teamName(id)),currencyMoney(value,currency,2)]),
      'No team spend','Active subscriptions in this currency will appear here.'))}</div>
    ${panel('Spend by tool','Monthly run rate and costs per billing cycle.',table(['Tool','Billing cycle','Cycle cost','Monthly run rate'],live.sort((a,b) => monthly(b)-monthly(a)).map(item =>
      [`<a class="inline-link" href="#subscriptions/${item.id}">${esc(item.name)}</a>`,esc(item.billingCycle),currencyMoney(item.cost,currency,2),currencyMoney(monthly(item),currency,2)])))}
    ${panel('30-day renewal forecast','Projected charges at the recorded cycle prices.',table(['Tool','Renewal','Forecast cost'],forecast.map(item =>
      [`<a class="inline-link" href="#subscriptions/${item.id}">${esc(item.name)}</a>`,renewalLabel(item),currencyMoney(item.cost,currency,2)]),'No upcoming renewals','No renewals are scheduled in the next 30 days for this currency.'))}`;
}
function usage() {
  const pending = activeSubs().filter(item => listedCount(item));
  const items = activeSubs().filter(item => !listedCount(item));
  const purchases = sum(items.map(item => item.seats));
  const used = sum(items.map(item => item.seatsUsed));
  return heading('Usage tracking','Find unused seats and licenses that have been idle for 30 days or longer.') +
    `<section class="metrics four">${metric('Purchased seats',purchases,'Across live subscriptions','teams','violet')}
    ${metric('Seats in use',used,'Active license assignments','user','mint')}
    ${metric('Idle licenses',sum(items.map(item => item.idleSeats)),'30+ days or no last activity','clock','amber')}
    ${metric('Overall utilization',`${purchases ? Math.round(used/purchases*100) : 0}%`,'Assigned seats / purchased seats','pulse','blue')}</section>` +
    (pending.length ? panel('Unconfirmed seat assignments','Listed names may share licenses. Confirm assignments before calculating utilization.',
      table(['Tool','Listed users','Purchased seats'],pending.map(item => [esc(item.name),listedCount(item),item.seats ?? '—']))) : '') +
    panel('Utilization by tool','Subscriptions below 50% utilization are flagged.',table(['Tool','Purchased','Used','Available','Idle','Utilization',''],
      items.sort((a,b) => percent(a)-percent(b)).map(item => [`<a href="#subscriptions/${item.id}" class="tool-cell">${toolMark(item.name)}<strong>${esc(item.name)}</strong></a>`,
        item.seats,item.seatsUsed,Math.max(0,item.seats-item.seatsUsed),item.idleSeats,`<div class="mini-progress">${bar(percent(item))}<span>${percent(item)}%</span></div>`,
        item.seatsUsed > item.seats ? '<span class="badge red">Over capacity</span>' : percent(item) < 50 ? '<span class="badge amber">Low utilization</span>' : '<span class="badge green">Healthy</span>'
      ]),'No utilization data','Add an active subscription to track license utilization.'));
}
const reportTypes = [
  ['subscriptions','Subscription list','Export plans, owners, dates, seats, status, and costs.','layers'],
  ['costs','Cost report','Export term costs, monthly spending, unit costs, and the 30-day forecast.','analytics'],
  ['renewals','Renewal schedule','Export upcoming renewals by date, department, and forecast cost.','calendar']
];
function reportLinks(type, code = '') {
  const suffix = code ? '&currency=' + encodeURIComponent(code) : '';
  return ['csv','pdf'].map(format => `<a class="button secondary" href="/api/report?type=${type}&amp;format=${format}${esc(suffix)}" download>${icon('download', 16)} ${format.toUpperCase()}</a>`).join('');
}
function reports() {
  return heading('Reports','Download subscription, finance, and renewal records for your workspace.') +
    `<div class="team-grid reports">${reportTypes.map(([type,label,description,key]) => `<section class="panel team-card"><span class="metric-icon violet">${icon(key,20)}</span>
    <h2>${label}</h2><p>${description}</p><div class="report-actions">${reportLinks(type)}</div></section>`).join('')}</div>`;
}
function notifications() {
  const rows = data.reminders.filter(item => !reminderFilter || item.status === reminderFilter).sort((a,b) =>
    reminderFilter === 'Pending' ? a.dueDate.localeCompare(b.dueDate) : b.dueDate.localeCompare(a.dueDate));
  return heading('Notifications','Review in-app reminders for renewals, expiries, and approval periods.') +
    panel('Reminder center',`${unread()} unread reminders`,
      rows.length ? `<div class="notification-list">${rows.map(item => `<article class="notification"><span class="metric-icon ${item.kind === 'Approval expiry' ? 'rose' : 'violet'}">${icon(item.kind === 'Approval expiry' ? 'shield' : 'calendar',18)}</span>
      <div><h3><a href="#subscriptions/${item.subscriptionId}">${esc(subName(item.subscriptionId))}</a> · ${esc(item.kind)}</h3><p>
      ${item.leadDays ? item.leadDays + ' days ahead' : 'Same-day reminder'} · Event ${item.targetDate} · Reminder due ${item.dueDate}
      ${item.sentAt ? ' · Sent ' + esc(moment(item.sentAt)) : ''}</p></div>${badge(item.status)}
      ${item.status === 'Sent' ? button('Dismiss','dismiss','','secondary',`data-id="${item.id}"`) : ''}</article>`).join('')}</div>`
      : empty('No reminders to show','Reminders appear when a lead time is reached.','bell'),
      select('reminder-filter',optionPairs(['Sent','Pending','Dismissed']),reminderFilter,'All reminders','aria-label="Filter reminders" data-change="reminder-filter"'));
}
function settings() {
  const config = data.settings;
  return heading('Settings','Manage workspace time and renewal reminder preferences.') +
    panel('Workspace preferences','Calendar dates and reminder lead times are evaluated in the workspace timezone.',
      admin() ? `<form class="module-body settings-form" data-form="settings">
        <div class="form-message" role="alert" hidden></div>
        ${field('Workspace timezone',input('timezone',config.timezone,'text','required maxlength="80"'))}
        ${field('Reminder lead times (days)',input('leadTimes',config.leadTimes.join(', '),'text','required aria-describedby="lead-help"'))}
        <p class="form-help" id="lead-help">Use comma-separated whole numbers from 0 to 365. Zero sends a reminder on the event date.</p>
        <div><button class="button primary" type="submit">${icon('check',16)} Save preferences</button></div>
      </form>` : `<div class="module-body">${definition([['Timezone',config.timezone],['Reminder lead times',config.leadTimes.join(', ') + ' days']])}</div>`);
}
function showDialog(title, description, body, kind, context = {}, submitLabel = 'Save changes') {
  modal.innerHTML = `<div class="dialog-head"><div><h2 id="dialog-title">${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}</div>
    <button type="button" class="icon-button" data-action="close" aria-label="Close dialog">${icon('close')}</button></div>
    ${kind ? `<form data-form="${kind}" ${attributes(Object.fromEntries(Object.entries(context).map(([key,value]) => ['data-' + key,value])))}>
      <div class="dialog-body"><div class="form-message" role="alert" hidden></div>${body}</div>
      <div class="dialog-footer">${button('Cancel','close')}<button type="submit" class="button ${['delete', 'delete-user'].includes(kind) ? 'danger solid' : 'primary'}">${esc(submitLabel)}</button></div></form>`
      : `<div class="dialog-body">${body}</div>`}`;
  if (!modal.open) modal.showModal();
}
function subscriptionForm(sub) {
  const value = sub ?? { teamId: actor().role === 'Manager' ? actor().teamId : '', startDate: data.today,
    endDate: addDays(data.today, 30), status: admin() ? 'Active' : 'Pending Approval',
    currency, billingCycle: 'Monthly', seats: 1 };
  const teams = data.teams.filter(team => actor().role !== 'Manager' || team.id === actor().teamId);
  if (!teams.length) return showDialog('Add a department first', 'Each subscription needs a department and an owner.', button('Add department','team','plus','primary'));
  if (!data.users.some(user => user.teamId)) return showDialog('Choose a department for the owner', 'Assign yourself to a department before creating a subscription.', button('Edit my account','user','user','primary',`data-id="${actor().id}"`));
  const teamOptions = teams.map(item => [item.id,item.name]);
  const owners = data.users.filter(item => item.teamId === Number(value.teamId)).map(item => [item.id,item.name]);
  const text = 'required maxlength="120"';
  const requiredDate = 'required min="1000-01-01" max="9999-12-31"';
  showDialog(sub ? 'Edit subscription' : 'Add subscription','Record the plan, billing dates, and seat capacity for an AI tool.',
    `<div class="form-grid">
    ${field('Purpose / usage',input('purpose',value.purpose,'text','maxlength="1500"'),true)}
    ${field('Tool name',input('name',value.name,'text',text))}
    ${field('Vendor',input('vendor',value.vendor,'text',text))}
    ${field('Plan / tier',input('plan',value.plan,'text',text))}
    ${field('Status',admin() ? select('status',optionPairs(statuses),value.status,'','required') : `<span class="read-field">${esc(value.status)}</span>${input('status',value.status,'hidden')}`)}
    ${field('Department',select('teamId',teamOptions,value.teamId,'Select a department','required data-change="owner-options"'))}
    ${field('Owner',select('ownerId',owners,value.ownerId,'Select an owner','required'))}
    ${field('Start date',input('startDate',value.startDate,'date',requiredDate))}
    ${field('End date',input('endDate',value.endDate,'date',requiredDate))}
    ${field('Renewal date (defaults to end date)',input('renewalDate',value.renewalDate ?? '','date',requiredDate.replace('required ','')))}
    ${field('Billing cycle',select('billingCycle',optionPairs(['Monthly','Annual','Trial Plan']),value.billingCycle,'','required'))}
    ${field('Currency',select('currency',optionPairs(currencies),value.currency,'','required'))}
    ${field('Cost per cycle',input('cost',value.cost,'number','required min="0" max="1000000000" step=".01"'))}
    ${field('Seats purchased',input('seats',value.seats,'number','required min="1" max="1000000" step="1"'))}
    </div>`, 'subscription', { id: sub?.id ?? '' }, sub ? 'Save changes' : 'Add subscription');
}
function approvalForm(sub, item) {
  if (item) {
    return showDialog('Review approval',subName(item.subscriptionId),
      `${definition([['Requester',item.requester],['Approval start',item.startDate],['Approval end',item.endDate],['Request notes',item.requestComments || '—']])}
      ${field('Decision',select('status',[['Approved','Approve'],['Rejected','Reject']],'','Select a decision','required'))}
      ${field('Review comments','<textarea name="comments" maxlength="1500" rows="4" placeholder="Required when rejecting"></textarea>')}`,
      'review',{ id:item.id, sub:item.subscriptionId },'Submit decision');
  }
  const options = data.reviewers.filter(item => item.id !== actor().id).map(item => [item.id,item.name]);
  if (!options.length) return showDialog('Request approval',sub.name,notice('Add another administrator with sign-in access to review your request.'));
  showDialog('Request approval',sub.name,`<div class="form-grid">
    ${field('Reviewer',select('reviewerId',options,'','Select a reviewer','required'),true)}
    ${field('Approval start date',input('startDate',data.today,'date','required'))}
    ${field('Approval end date',input('endDate',sub.endDate >= data.today ? sub.endDate : addDays(data.today,30),'date','required'))}
    ${field('Request comments','<textarea name="comments" maxlength="1500" rows="4"></textarea>',true)}
    </div>`,'approval',{ sub:sub.id },'Send request');
}
function allocationForm(sub, teamId) {
  const item = data.allocations.find(entry => entry.subscriptionId === sub.id && entry.teamId === teamId);
  showDialog('Allocate seats',sub.name,`<div class="form-grid">
  ${field('Department',teamId ? `<span class="read-field">${esc(teamName(teamId))}</span>${input('teamId',teamId,'hidden')}` : select('teamId',
    data.teams.filter(team => !data.allocations.some(row => row.teamId === team.id && row.subscriptionId === sub.id)).map(team => [team.id,team.name]),'','Select a department','required'))}
  ${field('Allocated seats',input('seats',item?.seats ?? 1,'number','required min="0" max="1000000" step="1"'))}
  </div><p class="form-help">Set seats to zero to remove the allocation. Purchased capacity is ${sub.seats} seats.</p>`,'allocation',{ sub:sub.id });
}
function licenseForm(sub, userId) {
  const item = data.licenses.find(entry => entry.subscriptionId === sub.id && entry.userId === userId);
  const options = data.users.filter(user => !data.licenses.some(entry => entry.subscriptionId === sub.id && entry.userId === user.id))
    .map(user => [user.id,`${user.name} · ${teamName(user.teamId)}`]);
  showDialog(item ? 'Edit license' : 'Assign user',sub.name,`<div class="form-grid">
    ${field('User',userId ? `<span class="read-field">${esc(data.users.find(user => user.id === userId)?.name)}</span>${input('userId',userId,'hidden')}`
      : select('userId',options,'','Select a user','required'),true)}
    ${field('Subscription email',input('subscriptionEmail',item?.subscriptionEmail,'email','maxlength="254" placeholder="Email used to sign in to this tool"'),true)}
    ${field('License status',select('status',optionPairs(['Active','Revoked','Listed']),item?.status ?? 'Active','','required'))}
    ${field('Subscription role',select('role',optionPairs(['Admin','Member','Viewer']),item?.role ?? 'Member','','required'))}
    ${field('Last active date',input('lastActive',item?.lastActive,'date',`max="${data.today}"`))}
  </div>`,'license',{sub:sub.id},item ? 'Save changes' : 'Assign user');
}
function userForm(user) {
  const teams = data.teams.map(item => [item.id,item.name]);
  showDialog(user ? 'Edit user' : 'Add user','Set the user’s workspace role and department.',
    `<div class="form-grid">
    ${field('Full name',input('name',user?.name,'text','required maxlength="120"'))}
    ${field('Email address',input('email',user?.email,'email','required maxlength="254"'))}
    ${field('Department',select('teamId',teams,user?.teamId,'Unassigned'))}
    ${field('Role',select('role',[['Admin','Admin'],['Manager','Team Lead'],['Member','Member'],['Viewer','Viewer'],['Company Head','Company Head'],['Finance','Finance']],user?.role ?? 'Member','','required'))}
    ${field(user ? 'New password (optional)' : 'Password (optional)',input('password','','password','minlength="12" maxlength="128" autocomplete="new-password"'),true)}</div>
    <p class="form-help">${user ? 'Enter a new password to reset sign-in and revoke active sessions.' : 'Set a password to grant sign-in access. Use 12 characters or more.'}</p>`,'user',{ id:user?.id ?? '' }, user ? 'Save changes' : 'Add user');
}
function moveMonth(offset) {
  const [year,month] = calendarMonth.split('-').map(Number);
  calendarMonth = new Date(Date.UTC(year,month-1+offset,1)).toISOString().slice(0,10);
}
function markSession(newSession) {
  memberFilter = '';
  sessionInfo = newSession;
  sessionStorage.removeItem('enil-signed-out');
  location.hash = '#overview';
}
function showError(form, error) {
  const target = form.querySelector('.form-message');
  if (target) { target.hidden = false; target.textContent = error.message; }
  else notify(error.message,true);
}
let openApprovalsFor = 0;
document.addEventListener('click', async event => {
  if (event.target.closest('a[href="#members"]') && location.hash === '#members') {
    event.preventDefault();
    sidebarOpen = false;
    return reloadMembers();
  }
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const action = control.dataset.action;
  const id = Number(control.dataset.id);
  const sub = data?.subscriptions.find(item => item.id === detailId);
  try {
    if (action === 'retry') return boot();
    if (action === 'reload-members') return reloadMembers();
    if (action === 'demo-login') {
      const form = app.querySelector('[data-form="login"]');
      form.elements.email.value = control.dataset.role + '@enil.demo';
      form.elements.password.value = 'EnilDemo2026!';
      form.requestSubmit();
    } else if (action === 'account') {
      showDialog('Workspace account',actor().email,`${definition([['Name',actor().name],['Role',roleLabel(actor().role)],['Department',teamName(actor().teamId)]])}<div class="report-actions">${button('Sign out','logout','logout')}</div>`);
    } else if (action === 'logout') {
      await api('/api/logout','POST');
      sessionStorage.setItem('enil-signed-out','1');
      data = undefined;
      modal.close();
      login();
    } else if (action === 'menu') { sidebarOpen = !sidebarOpen; render(); }
    else if (action === 'search') {
      if (page !== 'subscriptions' && page !== 'overview') location.hash = '#subscriptions';
      setTimeout(() => document.querySelector('#registry-search')?.focus(), 30);
    } else if (action === 'export') {
      const preferred = page === 'costs' ? 'costs' : 'subscriptions';
      showDialog('Export reports','Choose a report and download format.',reportTypes.filter(([type]) => type === preferred || preferred !== 'costs')
        .map(([type,label]) => `<div class="export-row"><strong>${label}</strong><div class="report-actions">${reportLinks(type, page === 'costs' ? currency : '')}</div></div>`).join(''));
    } else if (action === 'application') applicationForm(data.applications.find(item => item.id === id));
    else if (action === 'remove-app') showDialog('Delete application',data.applications.find(item => item.id === id).name,'','remove-app',{id},'Delete application');
    else if (action === 'new-sub') subscriptionForm();
    else if (action === 'bulk-assign') assignmentForm();
    else if (action === 'upload-file') {
      const choices = data.subscriptions.filter(owns).map(item => [item.id,[item.name,item.plan,teamName(item.teamId),item.startDate].filter(Boolean).join(' · ')]);
      showDialog('Upload billing document',sub?.name || 'Choose the subscription for this document.',
        (sub ? '' : field('Subscription',select('subscriptionId',choices,'','Select subscription','required'))) +
        field('Document type',select('kind',optionPairs(['Invoice','Payment receipt']),control.dataset.kind)) +
        field('Choose file',input('file','','file','required accept=".pdf,.png,.jpg,.jpeg"')) +
        '<p class="form-help">PDF, PNG or JPEG up to 10 MB. Finance can view and download this file.</p>',
        'document',{sub:sub?.id || ''},'Upload');
    }
    else if (action === 'edit-sub' && sub) subscriptionForm(sub);
    else if (action === 'delete-sub' && sub) showDialog('Delete subscription',`Permanently remove ${sub.name} and its approval history, reminders, licenses, invoices and payment receipts.`,'','delete',{id:sub.id},'Delete subscription');
    else if (action === 'close') modal.close();
    else if (action === 'sort') {
      filter.descending = filter.sort === control.dataset.sort ? !filter.descending : false;
      filter.sort = control.dataset.sort; filter.page = 1; render();
      document.querySelector(`[data-sort="${filter.sort}"]`)?.focus();
    } else if (action === 'table-prev' || action === 'table-next') {
      filter.page = Math.max(1, filter.page + (action === 'table-next' ? 1 : -1)); render();
      (document.querySelector(`[data-action="${action}"]:enabled`) ?? document.querySelector('.table-footer button:enabled'))?.focus();
    } else if (action === 'detail-tab') { detailTab = control.dataset.tab; render(); document.querySelector(`[data-tab="${detailTab}"]`)?.focus(); }
    else if (action === 'request' && sub) approvalForm(sub);
    else if (action === 'edit-approval') {
      const item = data.approvals.find(row => row.id === id);
      const reviewers = data.reviewers.filter(user => user.id !== item.requesterId).map(user => [user.id,user.name]);
      showDialog('Edit approval',subName(item.subscriptionId),
        field('Start date',input('startDate',item.startDate,'date','required')) +
        field('End date',input('endDate',item.endDate,'date','required')) +
        field('Request comments',`<textarea name="comments" maxlength="1500">${esc(item.requestComments)}</textarea>`) +
        (item.status === 'Pending' ? field('Reviewer',select('reviewerId',reviewers,item.reviewerId,'Choose reviewer','required')) :
          field('Review comments',`<textarea name="reviewComments" maxlength="1500">${esc(item.reviewComments)}</textarea>`)),
        'edit-approval',{id,sub:item.subscriptionId});
    }
    else if (action === 'review') {
      const item = data.approvals.find(entry => entry.id === id);
      if (item) approvalForm(null,item);
    } else if (action === 'approval-link') {
      openApprovalsFor = Number(control.hash.split('/').at(-1));
    } else if (action === 'allocation' && sub) allocationForm(sub,id);
    else if (action === 'license' && sub) licenseForm(sub,id);
    else if (action === 'edit-team') teamForm(id);
    else if (action === 'team') showDialog('Add department','Create a team for subscription ownership and allocations.',
      field('Department name',input('name','','text','required maxlength="60"')),'team',{},'Add department');
    else if (action === 'delete-user') {
      const user = data.users.find(item => item.id === id);
      const assignments = data.licenses.filter(item => item.userId === id);
      const active = assignments.filter(item => item.status === 'Active').length;
      showDialog('Delete user', `${user.name} (${user.email})`,
        `<p>This permanently removes the account and ends its sessions.</p>
        ${assignments.length ? `<p>All ${assignments.length} tool assignments will be removed, freeing ${active} active seats.</p>` : ''}`,
        'delete-user', { id }, 'Delete user');
    } else if (action === 'user') userForm(data.users.find(user => user.id === id));
    else if (action === 'dismiss') {
      control.disabled = true;
      await api(`/api/reminders/${id}/dismiss`,'POST');
      await refresh(); render(); notify('Reminder dismissed.');
    } else if (action.startsWith('calendar-')) {
      if (action === 'calendar-today') calendarMonth = data.today.slice(0,7)+'-01';
      else moveMonth(action === 'calendar-prev' ? -1 : 1);
      render(); document.querySelector(`[data-action="${action}"]`)?.focus();
    }
  } catch (error) { control.disabled = false; notify(error.message,true); }
});
document.addEventListener('input', event => {
  if (event.target.name === 'department' && event.target.form?.dataset.form === 'application') {
    event.target.form.querySelector('#app-owner-options').innerHTML = applicationOwnerOptions(event.target.value);
  }
  if (event.target.id === 'billing-search') {
    document.querySelector('#billing-results').innerHTML = fileTable(data.documents,event.target.value);
    return;
  }
  if (event.target.id !== 'registry-search') return;
  const query = event.target.value;
  filter.query = query;
  filter.page = 1;
  const replacement = document.createElement('template');
  replacement.innerHTML = registry(page === 'overview');
  const current = document.querySelector('.registry');
  const next = replacement.content.querySelector('.registry');
  // Preserve the live search input, focus, and text selection while replacing the result area.
  current.querySelectorAll(':scope > :not(.panel-head, .table-toolbar)').forEach(node => node.remove());
  [...next.children].slice(2).forEach(node => current.append(node));
});
document.addEventListener('change', event => {
  const { target } = event;
  if (target.id === 'select-users' || target.matches('.user-check')) {
    const boxes = [...document.querySelectorAll('.user-check')];
    if (target.id === 'select-users') boxes.forEach(box => { box.checked = target.checked; });
    const count = boxes.filter(box => box.checked).length;
    const all = document.querySelector('#select-users');
    all.checked = count > 0 && count === boxes.length;
    all.indeterminate = count > 0 && count < boxes.length;
    const assign = document.querySelector('[data-action="bulk-assign"]');
    assign.disabled = !count;
    assign.textContent = count ? 'Assign selected (' + count + ')' : 'Assign selected';
    return;
  }
  const action = target.dataset.change;
  if (action === 'bulk-tool') {
    const tool = Number(target.value);
    const area = target.form.querySelector('.tool-emails');
    area.hidden = !tool;
    area.querySelectorAll('input').forEach(input => {
      const license = data.licenses.find(row => row.subscriptionId === tool && row.userId === Number(input.dataset.person));
      input.value = license?.subscriptionEmail || '';
    });
    return;
  }
  if (action === 'owner-options') {
    const owners = data.users.filter(item => item.teamId === Number(target.value)).map(item => [item.id,item.name]);
    const owner = target.form.elements.ownerId;
    owner.outerHTML = select('ownerId',owners,'','Select an owner',`required id="${owner.id}"`);
    return;
  }
  if (action === 'status-filter') { filter.status = target.value; filter.page = 1; }
  else if (action === 'team-filter') { filter.team = target.value; filter.page = 1; }
  else if (action === 'chart-period') chartMonths = Number(target.value);
  else if (action === 'member') memberFilter = target.value;
  else if (action === 'head-team') headTeam = target.value;
  else if (action === 'currency') currency = target.value;
  else if (action === 'reminder-filter') reminderFilter = target.value;
  else return;
  render();
  document.querySelector(`[data-change="${action}"]`)?.focus();
});
document.addEventListener('submit', async event => {
  const form = event.target;
  const kind = form.dataset.form;
  if (!kind) return;
  event.preventDefault();
  if (form.dataset.saving) return;
  const fields = Object.fromEntries(new FormData(form));
  const submit = form.querySelector('button[type="submit"]');
  const message = form.querySelector('.form-message');
  if (message) message.hidden = true;
  submit.disabled = true;
  form.dataset.saving = '1';
  const { id, sub } = form.dataset;
  let result = 'Changes saved.';
  try {
    if (kind === 'setup') {
      await api('/api/setup','POST',fields);
      sessionInfo.setup = false;
    }
    if (kind === 'login' || kind === 'setup') {
      markSession(await api('/api/login','POST',fields)); await refresh(); navigate(); return;
    }
    if (kind === 'document') {
      const file = fields.file;
      if (file.size > 10*1024*1024) throw new Error('Maximum file size is 10 MB.');
      const params = new URLSearchParams({kind:fields.kind,name:file.name});
      submit.textContent = 'Uploading...';
      const response = await fetch(`/api/subscriptions/${sub || fields.subscriptionId}/documents?${params}`,{
        method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file
      });
      submit.textContent = 'Upload';
      if (!response.ok) throw new Error((await response.json()).error);
      result = fields.kind + ' uploaded.';
    } else if (kind === 'bulk') {
      if (fields.file.size > 3*1024*1024) throw new Error('Maximum file size is 3 MB.');
      submit.textContent = 'Reading workbook...';
      const response = await fetch('/api/import/inspect',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:fields.file});
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      if (!form.isConnected) return;
      const root = document.createElement('div');
      root.className = 'module-body smart-import';
      form.replaceWith(root);
      smartImport(root,payload,data.users,{esc,select,api,complete:async count => {
        root.textContent = count + ' records imported.';
        await refresh();
        render();
        notify(count + ' records imported.');
      }});
      return;
    } else if (kind === 'bulk-assign') {
      const userIds = new FormData(form).getAll('person').map(Number);
      const emails = Object.fromEntries(userIds.map(userId => [userId,fields['email-'+userId]]));
      await api('/api/assignments','POST',{userIds,teamId:Number(fields.teamId),subscriptionId:Number(fields.subscriptionId),status:fields.status,emails});
      result = 'Updated '+userIds.length+' users.';
    } else if (kind === 'edit-team') {
      fields.userIds = new FormData(form).getAll('person').map(Number);
      await api('/api/teams/' + id,'PUT',fields);
    } else if (kind === 'subscription') {
      for (const key of ['teamId','ownerId','seats','cost']) fields[key] = Number(fields[key]);
      const response = await api('/api/subscriptions' + (id ? '/' + id : ''),id ? 'PUT' : 'POST',fields);
      if (!id) { location.hash = '#subscriptions/' + response.id; result = 'Subscription added.'; }
    } else if (kind === 'delete-user') {
      await api('/api/users/' + id, 'DELETE');
      result = 'User deleted.';
    } else if (kind === 'delete') {
      await api('/api/subscriptions/' + id,'DELETE'); location.hash = '#subscriptions'; result = 'Subscription deleted.';
    } else if (kind === 'approval') {
      fields.reviewerId = Number(fields.reviewerId);
      await api(`/api/subscriptions/${sub}/approvals`,'POST',fields); result = 'Approval requested.';
    } else if (kind === 'edit-approval') {
      await api(`/api/subscriptions/${sub}/approvals/${id}`,'PATCH',fields);
    } else if (kind === 'review') {
      await api(`/api/subscriptions/${sub}/approvals/${id}`,'PUT',fields); result = 'Decision recorded.';
    } else if (kind === 'allocation') {
      await api(`/api/subscriptions/${sub}/allocations/${fields.teamId}`,'PUT',{ seats:Number(fields.seats) });
    } else if (kind === 'license') {
      await api(`/api/subscriptions/${sub}/licenses/${fields.userId}`,'PUT',fields);
    } else if (kind === 'application') {
      const option = [...form.querySelector('#app-owner-options').options].find(item => item.value === fields.ownerName.trim());
      if (option) fields.ownerId = Number(option.dataset.id);
      await api('/api/applications' + (id ? '/' + id : ''),id ? 'PUT' : 'POST',fields);
    } else if (kind === 'remove-app') {
      await api('/api/applications/' + id,'DELETE');
      result = 'Application deleted.';
    } else if (kind === 'team') {
      await api('/api/teams','POST',fields); result = 'Department added.';
    } else if (kind === 'user') {
      fields.teamId = Number(fields.teamId) || null;
      await api('/api/users' + (id ? '/' + id : ''),id ? 'PUT' : 'POST',fields);
    } else if (kind === 'settings') {
      const leads = fields.leadTimes.split(',').map(value => value.trim());
      if (leads.some(value => !/^\d+$/.test(value))) throw new Error('Use comma-separated whole numbers for reminder lead times.');
      fields.leadTimes = leads.map(Number);
      await api('/api/settings','PUT',fields);
    }
    if (modal.open) modal.close();
    await refresh(); render(); notify(result);
  } catch (error) {
    if (error.status === 401 && kind !== 'login') {
      if (modal.open) modal.close();
      data = undefined; login(error.message);
    } else if (!form.isConnected || (modal.contains(form) && !modal.open)) notify(error.message,true);
    else showError(form,error);
  } finally { if (kind === 'bulk') submit.textContent = 'Read workbook'; submit.disabled = false; delete form.dataset.saving; }
});
document.addEventListener('keydown', event => {
  if (data && !modal.open && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    document.querySelector('[data-action="search"]')?.click();
  }
});
window.addEventListener('hashchange', () => {
  if (!data) return;
  if (location.hash === '#members') memberFilter = '';
  navigate();
  if (page === 'members') reloadMembers();
  if (openApprovalsFor && detailId === openApprovalsFor) {
    detailTab = 'approvals'; render();
  }
  openApprovalsFor = 0;
});
boot();

function applications() {
  const cards = data.applications.map(item => {
    const owner = data.users.find(user => user.id === item.ownerId);
    const attr = `data-id="${item.id}"`;
    const finance = teamName(item.teamId)?.toLowerCase() === 'finance';
    const financeRecoHub = finance && item.name.trim().toLowerCase() === 'finance reco hub';
    const fallback = financeRecoHub
      ? '<img class="application-logo" src="/brands/finance-reco-hub.png" alt="">'
      : icon(finance ? 'ledgers' : 'dashboard', finance ? 34 : 27);
    const thumbnail = item.thumbnailUrl
      ? `<img src="${esc(item.thumbnailUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '';
    const launch = item.launchUrl && item.status !== 'Retired'
      ? `<a class="button primary" href="${esc(item.launchUrl)}" target="_blank" rel="noopener noreferrer"
          aria-label="Open ${esc(item.name)} (opens in a new tab)">Open application ${icon('upRight', 14)}</a>` : '';
    const manage = writable() ? button('Edit','application','','secondary',attr) +
      button('Delete','remove-app','','danger',attr) : '';
    return `<article class="panel application-card">
      <div class="application-thumbnail${finance ? ' finance' : ''}" aria-hidden="true">
        ${fallback}${thumbnail}
      </div>
      <div class="application-copy">
        <div class="application-title"><h2>${esc(item.name)}</h2>${badge(item.status)}</div>
        <p>${esc(item.features)}</p>
        <small>${[teamName(item.teamId), owner?.name].filter(Boolean).map(esc).join(' · ')}</small>
      </div>
      ${launch || manage ? `<div class="application-actions">${launch}${manage}</div>` : ''}
    </article>`;
  });
  return heading('In-house Applications','Find and open your internal tools.',
    writable() ? button('Add application','application','plus','primary') : '') +
    (cards.length ? `<div class="application-list">${cards.join('')}</div>` :
      `<div class="panel">${empty('No in-house applications yet','Applications will appear here once added.')}</div>`);
}

app.addEventListener('error', event => {
  if (event.target.matches('.application-thumbnail img')) event.target.hidden = true;
}, true);

function applicationOwners(department) {
  const team = data.teams.find(item => item.name.toLowerCase() === department.trim().toLowerCase());
  if (!team) return [];
  const owners = data.users.filter(user => user.teamId === team.id);
  return owners.map(user => {
    const duplicate = owners.some(other => other.id !== user.id && other.name.toLowerCase() === user.name.toLowerCase());
    return {id:user.id,label:duplicate ? `${user.name} · ${user.email || '#' + user.id}` : user.name};
  });
}

function applicationOwnerOptions(department) {
  return applicationOwners(department).map(owner => `<option data-id="${owner.id}" value="${esc(owner.label)}"></option>`).join('');
}

function applicationForm(item) {
  const departments = data.teams.filter(team => admin() || team.id === actor().teamId);
  const department = item ? teamName(item.teamId) : admin() ? '' : departments[0]?.name ?? '';
  const owner = item ? applicationOwners(department).find(option => option.id === item.ownerId)?.label : '';
  const help = admin()
    ? 'Select a department and owner or type their names. New names are added to the directory when you save.'
    : 'Use your department. Select an owner or type a new name to add a member.';
  showDialog(item ? 'Edit application' : 'Add application',help,`<div class="form-grid">
    ${field('Application name',input('name',item?.name,'text','required maxlength="120"'),true)}
    ${field('Description',`<textarea rows="3" required maxlength="1500" name="features">${esc(item?.features)}</textarea>`,true)}
    ${field('Application URL',input('launchUrl',item?.launchUrl,'url','maxlength="2048" placeholder="https://app.example.com"'),true)}
    ${field('Thumbnail URL (HTTPS)',input('thumbnailUrl',item?.thumbnailUrl,'url','maxlength="2048" placeholder="https://example.com/thumbnail.jpg"'),true)}
    ${field('Department',input('department',department,'text',`required maxlength="60" list="app-departments" ${admin() ? '' : 'readonly'}`))}
    <datalist id="app-departments">${departments.map(team => `<option value="${esc(team.name)}"></option>`).join('')}</datalist>
    ${field('Owner',input('ownerName',owner,'text','required list="app-owner-options"'))}
    <datalist id="app-owner-options">${applicationOwnerOptions(department)}</datalist>
    ${field('Status',select('status',optionPairs(['In development','Active','Retired']),item?.status || 'Active'))}
    </div>`,'application',{id:item?.id || ''},item ? 'Save changes' : 'Add application');
}

let headTeam = '';
function leadership() {
  const subs = new Map(data.subscriptions.map(sub => [sub.id,sub]));
  const records = data.teamUsage.filter(row => !headTeam || String(row.teamId ?? 'none') === headTeam)
    .sort((a,b) => teamName(a.teamId).localeCompare(teamName(b.teamId)));
  const options = data.teams.map(team => [team.id,team.name]);
  if (data.teamUsage.some(row => !row.teamId)) options.push(['none','Unassigned']);
  const controls = select('head-team',options,headTeam,'All teams','aria-label="Choose team" data-change="head-team"') + currencySelect();
  const spend = sum(records.filter(row => subs.get(row.subscriptionId).currency === currency).map(row => row.monthly));
  const rows = records.map(row => {
    const sub = subs.get(row.subscriptionId);
    return [esc(teamName(row.teamId)),`<a class="tool-cell" href="#subscriptions/${sub.id}">${toolMark(sub.name)}<strong>${esc(sub.name)}</strong></a>`,
      row.allocated, row.used, row.recent, row.used - row.recent,
      row.allocated ? Math.round(100 * row.used / row.allocated) + '%' : '—',
      currencyMoney(row.monthly,sub.currency,2) + ' ' + sub.currency];
  });
  return heading('Team usage','Company Head · Live subscriptions across departments',controls) +
    `<section class="metrics four">
      ${metric('Subscriptions',new Set(records.map(row => row.subscriptionId)).size,'Distinct live tools','layers','violet')}
      ${metric('Assigned seats',sum(records.map(row => row.used)),'Active licenses','teams','blue')}
      ${metric('Recently used',sum(records.map(row => row.recent)),'Licenses active in the last 30 days','pulse','mint')}
      ${metric('Monthly cost',currencyMoney(spend,currency,2),currency + ' subscriptions only','dollar','amber')}
    </section>` + panel('Subscriptions by team','Usage comes from recorded license activity. Monthly costs follow seat allocations, with unallocated costs charged to the owning team.',
      table(['Team','Subscription','Allocated','Assigned','Used in 30 days','Idle','Seat utilization','Monthly cost'],rows,
        'No live subscriptions','Team usage will appear when live subscriptions are added.'));
}

let memberFilter = '';
let memberRequest = 0;
async function reloadMembers() {
  const request = ++memberRequest;
  const current = data;
  memberFilter = '';
  render();
  try {
    const latest = await api('/api/data');
    if (request !== memberRequest || current !== data || page !== 'members') return;
    data = latest;
    if (!writable()) return navigate();
    render();
  } catch (error) {
    if (error.status === 401) return boot();
    notify('Could not refresh member records. ' + error.message,true);
  }
}
function members() {
  const rows = [];
  if (!data.users.some(user => String(user.id) === memberFilter)) memberFilter = '';
  for (const user of data.users) {
    if (memberFilter && user.id !== Number(memberFilter)) continue;
    const licenses = data.licenses.filter(item => item.userId === user.id);
    const person = [`<a class="inline-link" href="#users/${user.id}">${esc(user.name)}</a>`,esc(teamName(user.teamId))];
    if (!licenses.length) rows.push([...person,'No assigned tools','—','—','—','—']);
    for (const license of licenses) {
      const tool = subName(license.subscriptionId);
      const link = `<a class="inline-link" href="#subscriptions/${license.subscriptionId}">${esc(tool)}</a>`;
      rows.push([...person,link,esc(license.subscriptionEmail || '—'),esc(license.role),badge(license.status),dateLabel(license.lastActive)]);
    }
  }
  return heading('Member tools',admin() ? 'License assignments across teams.' : teamName(actor().teamId) + ' · Your team’s license assignments',
    select('member',data.users.map(user => [user.id,user.name]),memberFilter,'All members','data-change="member" aria-label="Filter by member"') +
    button(memberFilter ? 'Show all members' : 'Refresh members','reload-members')) +
    panel('Tools by member',`Showing ${memberFilter ? 1 : data.users.length} of ${data.users.length} members · Select a name to view all their tools.`,
      table(['Member','Team','Tool','Subscription email','Tool role','License','Last active'],rows,'No team members','Add users to this team to view assignments.'));
}

function bulk() {
  return heading('Smart Excel import','Upload your own workbook, match columns and review records before saving.') +
    panel('Choose a workbook','Your original Excel file stays unchanged.',`
      <form data-form="bulk" class="module-body settings-form">
        <div class="form-message" role="alert" hidden></div>
        ${field('Excel workbook',input('file','','file','accept=".xlsx" required'))}
        <p class="form-help">.xlsx · Up to 3 MB and 2,000 records. New records only. New users need a password before signing in.</p>
        <div class="report-actions"><button class="button primary" type="submit">Read workbook</button>
        <a class="button secondary" href="/api/template" download>${icon('download',16)} Optional template</a></div>
      </form>`);
}

function fileTable(files,query = '') {
  const subs = new Map(data.subscriptions.map(sub => [sub.id,sub]));
  const rows = [];
  for (const file of files) {
    const sub = subs.get(file.subscriptionId);
    const team = teamName(sub.teamId);
    const text = [sub.name,sub.vendor,sub.plan,team,file.filename,file.kind,file.uploader].join(' ');
    if (!text.toLowerCase().includes(query.trim().toLowerCase())) continue;
    const url = '/api/documents/' + file.id;
    rows.push([
      `<div class="tool-cell"><span><strong>${esc(sub.name)}</strong><small>${esc([sub.vendor,sub.plan].filter(Boolean).join(' · ') || sub.purpose || '')}</small></span></div>`,
      esc(team),esc(file.kind),`<div class="feature-copy">${esc(file.filename)}</div>`,
      esc(file.uploader),esc(moment(file.uploadedAt)),
      `<div class="report-actions"><a class="button secondary" target="_blank" rel="noopener" href="${url}">View</a>
      <a class="button secondary" download href="${url}?download">${icon('download',15)} Download</a></div>`
    ]);
  }
  return table(['Subscription','Team','Document','File','Uploaded by','Uploaded','Actions'],rows,
    query ? 'No matching files' : 'No documents uploaded',query ? 'Try a different search.' : 'Invoices and payment receipts will appear here.');
}

function subscriptionFiles(sub) {
  const files = data.documents.filter(file => file.subscriptionId === sub.id);
  const actions = ['Invoice','Payment receipt'].map(kind =>
    button('Upload '+kind.toLowerCase(),'upload-file','plus','secondary',`data-kind="${kind}"`)).join('');
  return panel('Invoices & receipts','Upload a separate file for each billing cycle.',
    fileTable(files),`<div class="report-actions">${actions}</div>`);
}

function billing() {
  return heading('Billing documents','View and download invoices and payment receipts across subscriptions.',
    writable() && data.subscriptions.some(owns) ? button('Upload document','upload-file','plus','primary','data-kind="Invoice"') : '') +
    panel('Invoices & receipts',data.documents.length + ' files',`
      <div class="module-body"><label class="table-search">${icon('search',16)}
        <input type="search" id="billing-search" aria-label="Search billing documents" placeholder="Search tool, team or file...">
      </label></div><div id="billing-results">${fileTable(data.documents)}</div>`);
}

function teamForm(id) {
  const members = data.users.filter(user => user.teamId === id);
  const choices = data.users.filter(user => user.teamId !== id);
  const picker = choices.map(user => `<label><input type="checkbox" name="person" value="${user.id}">
    ${esc(user.name)} <small>${esc(teamName(user.teamId))}</small></label>`).join('');
  showDialog('Edit team','Selected people will move into this department.',
    field('Team name',input('name',teamName(id),'text','required maxlength="60"')) +
    `<p class="form-help">Current members · ${esc(members.map(user => user.name).join(', ') || 'None')}</p>
      <fieldset class="team-picker"><legend>Add members</legend>${picker || 'All users are already on this team.'}</fieldset>`,
    'edit-team',{id});
}

function assignmentForm() {
  const ids = new Set([...document.querySelectorAll('.user-check:checked')].map(box => Number(box.value)));
  const people = data.users.filter(person => ids.has(person.id));
  if (!people.length) return;
  const toolOptions = data.subscriptions.map(item => [item.id,[item.name,item.plan,item.startDate].filter(Boolean).join(' · ')]);
  const inputs = people.map(person => field(person.name,input('email-'+person.id,'','email',`data-person="${person.id}" maxlength="254" placeholder="Subscription email (optional)"`))).join('');
  showDialog('Assign '+people.length+' users','Choose a department, a tool, or both.',
    `<p class="form-help">${esc(people.map(person => person.name).join(', '))}</p>
    ${people.map(person => input('person',person.id,'hidden')).join('')}
    ${field('Department',select('teamId',data.teams.map(team => [team.id,team.name]),'','Keep current department'))}
    ${field('Tool',select('subscriptionId',toolOptions,'','Keep current tools','data-change="bulk-tool"'))}
    <div class="tool-emails" hidden>
      ${field('License status',select('status',optionPairs(['Listed','Active']),'Listed'))}
      <p class="form-help">Active uses purchased seats. Existing active licenses stay active. Leave an email blank to keep its current value.</p>
      ${inputs}
    </div>`,'bulk-assign',{},'Apply assignments');
}
