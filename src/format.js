import { GAMES } from './games.js';
import { DEFAULT_TZ, zoneLabel } from './timezones.js';
export const SOURCE = '<i>Source: PandaScore</i>';

export const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const tierOf = (match) => String(match?.tournament?.tier || '').toLowerCase();

export function endedAt(match) {
  const v = match?.end_at || match?.begin_at;
  return v ? new Date(v) : null;
}

function timeParts(value, tz) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(value)).map((p) => [p.type, p.value]));
}
export const dayLabel = (value, tz = DEFAULT_TZ) => (value ? (({ weekday, day, month }) => `${weekday} ${day} ${month}`)(timeParts(value, tz)) : 'Date TBD');
export const clock = (value, tz = DEFAULT_TZ) => (value ? (({ hour, minute }) => `${hour}:${minute}`)(timeParts(value, tz)) : 'TBD');

function teams(match) {
  const list = (match?.opponents || []).map((o) => o?.opponent || {});
  while (list.length < 2) list.push({});
  return list.slice(0, 2);
}

// Full team names read better than tags (e.g. "Team Liquid" instead of "TL").
const teamName = (t) => escapeHtml(t.name || t.acronym || 'TBD');

// "PGL Major Singapore 2026" (league + season) and "Stage 2 · BO3 · S-tier" (stage details)
export const eventTitle = (m) => [m?.league?.name, m?.serie?.full_name].filter(Boolean).join(' ') || 'Other events';
function stageLine(m, withBo = true) {
  const tier = tierOf(m);
  return [m?.tournament?.name, withBo && m?.number_of_games ? `BO${m.number_of_games}` : '',
    tier === 's' ? 'S-tier' : tier === 'a' ? 'A-tier' : ''].filter(Boolean).join(' · ');
}

// The core line of a match: "<b>Natus Vincere</b>  <code>2 : 1</code>  Ninjas in Pyjamas" (winner first)
export function matchLine(match) {
  const [a, b] = teams(match);
  if (match?.status !== 'finished') return `${teamName(a)}  <i>vs</i>  ${teamName(b)}`;
  if (match.forfeit) {
    const [w, l] = match.winner_id === b.id ? [b, a] : [a, b];
    return `<b>${teamName(w)}</b>  <i>win by forfeit vs</i>  ${teamName(l)}`;
  }
  const score = Object.fromEntries((match.results || []).map((r) => [r.team_id, r.score]));
  const [sa, sb] = [score[a.id] ?? '-', score[b.id] ?? '-'];
  if (match.draw) return `<b>${teamName(a)}</b>  <code>${sa} : ${sb}</code>  <b>${teamName(b)}</b>`;
  if (match.winner_id != null && match.winner_id === b.id) return `<b>${teamName(b)}</b>  <code>${sb} : ${sa}</code>  ${teamName(a)}`;
  return `<b>${teamName(a)}</b>  <code>${sa} : ${sb}</code>  ${teamName(b)}`;
}

/*
  A list grouped by event, then by day:

  🏆 <b>PGL Major Singapore 2026</b>
  <i>Stage 2 · BO3 · S-tier</i>

  📅 <b>Mon 30 Nov</b>
  <code>07:00</code>  Team Liquid  vs  MIBR
  <code>09:30</code>  FlyQuest  vs  Elevate
*/
export function groupedMatches(matches, kind, tz = DEFAULT_TZ) {
  const groups = new Map();
  for (const m of matches) {
    const key = `${eventTitle(m)}|${m?.tournament?.name || ''}|${tierOf(m)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const sections = [];
  for (const list of groups.values()) {
    const sameBo = new Set(list.map((m) => m.number_of_games)).size === 1;
    const lines = [`🏆 <b>${escapeHtml(eventTitle(list[0]))}</b>`];
    const stage = stageLine(list[0], sameBo);
    if (stage) lines.push(`<i>${escapeHtml(stage)}</i>`);
    let day = null;
    for (const m of list) {
      const when = kind === 'past' ? (m.end_at || m.begin_at) : (m.begin_at || m.scheduled_at);
      if (dayLabel(when, tz) !== day) {
        day = dayLabel(when, tz);
        lines.push('', `📅 <b>${day}</b>`);
      }
      const bo = !sameBo && m.number_of_games ? `  <i>BO${m.number_of_games}</i>` : '';
      lines.push(kind === 'past' ? `${matchLine(m)}${bo}` : `<code>${clock(when, tz)}</code>  ${matchLine(m)}${bo}`);
    }
    sections.push(lines.join('\n'));
  }
  return sections.join('\n\n');
}

export const footer = (tz, date = new Date()) => `<i>Times in ${escapeHtml(zoneLabel(tz, date))} · Source: PandaScore</i>`;

export function listText(gameKey, matches, kind, tz = DEFAULT_TZ, now = new Date()) {
  const title = `🎮 <b>${escapeHtml(GAMES[gameKey].name.toUpperCase())} — ${kind === 'past' ? 'RESULTS' : 'UPCOMING'}</b>`;
  if (!matches.length) return `${title}\n\nNo top-tier ${kind === 'past' ? 'results among the latest 100 matches' : 'matches among the next 100 scheduled'}.\n\n${SOURCE}`;
  return [title, groupedMatches(matches, kind, tz), footer(tz, now)].join('\n\n');
}

/*
  🏁 <b>CS2 · MATCH FINISHED</b>

  🏆 <b>Natus Vincere</b>  <code>2 : 1</code>  Ninjas in Pyjamas

  <b>PGL Major Singapore 2026</b>
  <i>Stage 2 · BO3 · S-tier</i>
  🕒 Mon 30 Nov · 14:40
*/
export function alertText(gameKey, match, tz = DEFAULT_TZ) {
  const when = match.end_at || match.begin_at;
  return [
    `🏁 <b>${escapeHtml(GAMES[gameKey].name.toUpperCase())} · MATCH FINISHED</b>`,
    '',
    `🏆 ${matchLine(match)}`,
    '',
    `<b>${escapeHtml(eventTitle(match))}</b>`,
    stageLine(match) ? `<i>${escapeHtml(stageLine(match))}</i>` : null,
    `🕒 ${when ? `${dayLabel(when, tz)} · ${clock(when, tz)} ${escapeHtml(zoneLabel(tz, new Date(when)))}` : 'time TBD'}`,
    '',
    SOURCE,
  ].filter((l) => l !== null).join('\n');
}

// Only what the recap needs, so the database stays small.
export function compactMatch(m) {
  return {
    id: m.id, status: m.status, forfeit: !!m.forfeit, draw: !!m.draw, winner_id: m.winner_id ?? null,
    number_of_games: m.number_of_games ?? null, begin_at: m.begin_at ?? null, end_at: m.end_at ?? null,
    opponents: teams(m).map((t) => ({ opponent: { id: t.id ?? null, name: t.name ?? null, acronym: t.acronym ?? null } })),
    results: (m.results || []).map((r) => ({ team_id: r.team_id, score: r.score })),
    league: { name: m.league?.name ?? null }, serie: { full_name: m.serie?.full_name ?? null },
    tournament: { name: m.tournament?.name ?? null, tier: m.tournament?.tier ?? null },
  };
}

export function winnerLogo(match) {
  const winner = teams(match).find((t) => t.id != null && t.id === match?.winner_id);
  return winner?.image_url || null;
}

export function linkButton(gameKey) {
  const link = GAMES[gameKey].link;
  return link ? { inline_keyboard: [[{ text: link[0], url: link[1] }]] } : undefined;
}
