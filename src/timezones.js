// Time zones offered in /timezone (any IANA zone can also be typed, e.g. /timezone Europe/Warsaw).
export const DEFAULT_TZ = 'Europe/Prague';

export const ZONES = [
  ['UTC', 'UTC'],
  ['London', 'Europe/London'],
  ['Prague · Berlin · Paris', 'Europe/Prague'],
  ['Kyiv · Athens', 'Europe/Kyiv'],
  ['Moscow · Istanbul', 'Europe/Moscow'],
  ['Dubai', 'Asia/Dubai'],
  ['India', 'Asia/Kolkata'],
  ['Singapore · Beijing', 'Asia/Singapore'],
  ['Tokyo · Seoul', 'Asia/Tokyo'],
  ['Sydney', 'Australia/Sydney'],
  ['São Paulo', 'America/Sao_Paulo'],
  ['New York', 'America/New_York'],
  ['Chicago', 'America/Chicago'],
  ['Los Angeles', 'America/Los_Angeles'],
];

export function isValidZone(zone) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return Boolean(zone);
  } catch {
    return false;
  }
}

// Short name shown after times: CET, BST, EST... or GMT+8 where there is no common abbreviation.
export function zoneLabel(zone, date = new Date()) {
  const name = (locale) => new Intl.DateTimeFormat(locale, { timeZone: zone, timeZoneName: 'short' })
    .formatToParts(date).find((p) => p.type === 'timeZoneName').value;
  const gb = name('en-GB');
  if (!gb.startsWith('GMT')) return gb;
  const us = name('en-US');
  return us.startsWith('GMT') ? gb : us;
}

export function zoneButtonLabel(zone) {
  const known = ZONES.find(([, z]) => z === zone);
  return known ? known[0] : zone;
}

// Local date (YYYY-MM-DD) and hour in a zone.
export function localNow(zone, date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) % 24 };
}
