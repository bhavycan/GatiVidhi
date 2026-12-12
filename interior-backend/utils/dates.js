// Calendar days in India time. Site work happens in IST, but the server may run in UTC,
// so "today" must not come from the server's local clock.
const IST_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const DAY_MS = 24 * 60 * 60 * 1000;

// YYYY-MM-DD of an instant, in India time.
const istDayKey = (date = new Date()) => IST_DAY.format(date);

// YYYY-MM-DD of a date-only value (stored as UTC midnight, e.g. from <input type="date">).
const dateOnlyKey = (value) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

// Whole days from key a to key b (positive when b is later).
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

const isDayKey = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const isMonthKey = (value) => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

module.exports = { istDayKey, dateOnlyKey, daysBetween, isDayKey, isMonthKey, DAY_MS };
