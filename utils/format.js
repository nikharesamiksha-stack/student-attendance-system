/**
 * Small formatting helpers shared by routes and EJS views.
 * Keeping them in one place keeps the templates short and easy to read.
 */

function pad(number) {
  return String(number).padStart(2, '0');
}

/** Returns a local date as YYYY-MM-DD (used for "today" everywhere). */
function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Returns the first day of the current month as YYYY-MM-DD. */
function monthStartKey(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-01`;
}

/** Adds (or subtracts) days from a YYYY-MM-DD string safely. */
function addDaysKey(key, days) {
  const [year, month, day] = String(key).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function dateFromKey(key) {
  const [year, month, day] = String(key).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Formats a YYYY-MM-DD date string.
 * style: "short" (19 Dec) | "medium" (19 Dec 2026) | "long" (Sat, 19 Dec 2026)
 */
function formatDate(value, style = 'medium') {
  if (!value) return '—';
  const key = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return String(value);

  const optionsByStyle = {
    short: { day: 'numeric', month: 'short', timeZone: 'UTC' },
    medium: { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
    long: { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
  };

  return dateFromKey(key).toLocaleDateString('en-IN', optionsByStyle[style] || optionsByStyle.medium);
}

/** Converts "14:05" into "2:05 PM". */
function formatTime(value) {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return value || '';
  const [hours, minutes] = value.split(':').map(Number);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const hour12 = hours % 12 || 12;
  return `${hour12}:${pad(minutes)} ${suffix}`;
}

function formatTimeRange(start, end) {
  if (!start && !end) return '';
  return `${formatTime(start)} – ${formatTime(end)}`;
}

/** Formats a full JavaScript Date (for example, a "last login" timestamp). */
function formatDateTime(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function fullTodayLabel(date = new Date()) {
  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/** Picks one of five pastel avatar colours from a name. */
function avatarTone(name = '') {
  let sum = 0;
  for (let index = 0; index < String(name).length; index += 1) {
    sum += String(name).charCodeAt(index);
  }
  return (sum % 5) + 1;
}

function percentage(attended, total) {
  if (!total) return 0;
  return Math.round((attended / total) * 100);
}

/** Returns a label + CSS class for an attendance percentage. */
function performance(percent) {
  if (percent >= 85) return { label: 'Excellent', className: 'good' };
  if (percent >= 75) return { label: 'Good', className: 'fair' };
  if (percent >= 60) return { label: 'Low', className: 'warning' };
  return { label: 'Critical', className: 'danger' };
}

function attendanceLabel(status) {
  const labels = { present: 'Present', absent: 'Absent', late: 'Late' };
  return labels[status] || String(status || '');
}

function classStatusLabel(status) {
  const labels = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' };
  return labels[status] || String(status || '');
}

function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function pluralize(count, singular, plural) {
  return Number(count) === 1 ? singular : plural || `${singular}s`;
}

/** Builds an Error with an HTTP status code for our error handler. */
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/** Escapes a value so it is safe inside a regular expression. */
function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Wraps one CSV cell in quotes when needed. */
function csvCell(value) {
  let text = String(value ?? '');

  // A cell starting with = + - @ (or tab / carriage return) could be treated
  // as a formula by Excel or Google Sheets. Prefixing an apostrophe keeps it
  // as plain text. This is a simple first line of defence against CSV injection.
  if (/^[=+\-@\t\r]/.test(text.trimStart())) {
    text = `'${text}`;
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/** Builds a URL query string, skipping empty values. */
function buildQueryString(params = {}) {
  return Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

module.exports = {
  dateKey,
  monthStartKey,
  addDaysKey,
  dateFromKey,
  formatDate,
  formatTime,
  formatTimeRange,
  formatDateTime,
  fullTodayLabel,
  initials,
  avatarTone,
  percentage,
  performance,
  attendanceLabel,
  classStatusLabel,
  greeting,
  pluralize,
  escapeRegex,
  csvCell,
  httpError,
  buildQueryString,
};
