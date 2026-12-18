export const currencies = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY', 'SGD', 'CHF', 'AED'];
export const statuses = ['Active', 'Pending Approval', 'Expiring Soon', 'Expired', 'Cancelled'];
export const DAY = 86_400_000;

export function localDate(timezone = 'UTC', now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type).value).join('-');
}

export function addDays(date, days) {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

export function dateGap(from, to) {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY);
}

export const renewalDueDate = sub => sub.renewalDate || sub.endDate || '';

export function upcomingRenewals(subscriptions, today) {
  return subscriptions.filter(sub => !['Cancelled', 'Expired'].includes(sub.displayStatus) && renewalDueDate(sub) >= today)
    .sort((a,b) => renewalDueDate(a).localeCompare(renewalDueDate(b)));
}

export function displayStatus(subscription, today) {
  if (subscription.status === 'Cancelled') return subscription.status;
  if (!subscription.endDate) return 'Incomplete';
  if (subscription.endDate < today || subscription.status === 'Expired') return 'Expired';
  if (subscription.status === 'Pending Approval') return subscription.status;
  const upcoming = [subscription.renewalDate, subscription.endDate].some(date => {
    const days = dateGap(today, date);
    return days >= 0 && days <= 30;
  });
  return upcoming || subscription.status === 'Expiring Soon' ? 'Expiring Soon' : 'Active';
}

export function isLive(subscription, today) {
  return subscription.startDate <= today && ['Active', 'Expiring Soon'].includes(displayStatus(subscription, today));
}

export function nextApprovalExpiry(approvals, today) {
  const windows = approvals.filter(item => item.status === 'Approved' && item.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  let end = windows[0]?.endDate;
  for (const item of windows.slice(1)) {
    if (item.startDate > addDays(end, 1)) break;
    if (item.endDate > end) end = item.endDate;
  }
  return end;
}

function cycleDate(start, cycles, annual) {
  const [year, month, day] = start.split('-').map(Number);
  const offset = month - 1 + cycles * (annual ? 12 : 1);
  const last = new Date(Date.UTC(year, offset + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, offset, Math.min(day, last))).toISOString().slice(0, 10);
}

export function cycleTotal(start, end, cycle, cost) {
  const [startYear, startMonth] = start.split('-').map(Number);
  const [endYear, endMonth] = end.split('-').map(Number);
  const months = (endYear - startYear) * 12 + endMonth - startMonth;
  const lastCycle = Math.floor(months / (cycle === 'Annual' ? 12 : 1));
  const count = lastCycle + (cycleDate(start, lastCycle, cycle === 'Annual') <= end ? 1 : 0);
  return Math.round(cost * count * 100) / 100;
}

export function spendBetween(subscription, from, to) {
  if (subscription.status === 'Pending Approval' || subscription.startDate > to) return 0;
  const end = subscription.endDate < to ? subscription.endDate : to;
  const start = subscription.startDate;
  if (end < start || end < from) return 0;
  const until = cycleTotal(start, end, subscription.billingCycle, subscription.cost);
  return from <= start ? until : Math.round((until - cycleTotal(start, addDays(from, -1), subscription.billingCycle, subscription.cost)) * 100) / 100;
}
