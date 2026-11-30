import { GAMES } from './games.js';

const TZ = 'Europe/Prague';

export const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const tierOf = (match) => String(match?.tournament?.tier || '').toLowerCase();

export function endedAt(match) {
  const v = match?.end_at || match?.begin_at;
  return v ? new Date(v) : null;
}

export function localTime(value) {
  if (!value) return 'time TBD';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(value)).replace(',', '');
}

function teams(match) {
  const list = (match?.opponents || []).map((o) => o?.opponent || {});
  while (list.length < 2) list.push({});
  return list.slice(0, 2);
}

export function eventName(match) {
  return [match?.league?.name, match?.serie?.full_name, match?.tournament?.name].filter(Boolean).join(' · ');
}

// One line per match, e.g. "✅ NAVI 2 : 1 FaZe — IEM · Playoffs · BO3 · 28 Nov 18:00"
export function resultLine(match) {
  const [a, b] = teams(match);
  let nameA = escapeHtml(a.acronym || a.name || 'TBD');
  let nameB = escapeHtml(b.acronym || b.name || 'TBD');
  const bo = match?.number_of_games ? `BO${match.number_of_games}` : '';
  const tail = escapeHtml([eventName(match), bo, localTime(match?.begin_at || match?.scheduled_at)].filter(Boolean).join(' · '));

  if (match?.status !== 'finished') return `🕒 ${nameA} vs ${nameB} — ${tail}`;
  if (match.forfeit) return `⚠️ ${nameA} vs ${nameB} (forfeit) — ${tail}`;

  const score = Object.fromEntries((match.results || []).map((r) => [r.team_id, r.score]));
  const sa = score[a.id] ?? '-';
  const sb = score[b.id] ?? '-';
  if (match.draw) return `🤝 ${nameA} ${sa} : ${sb} ${nameB} — ${tail}`;
  if (match.winner_id != null && match.winner_id === a.id) nameA = `<b>${nameA}</b>`;
  if (match.winner_id != null && match.winner_id === b.id) nameB = `<b>${nameB}</b>`;
  return `✅ ${nameA} ${sa} : ${sb} ${nameB} — ${tail}`;
}

export const SOURCE = '<i>Source: PandaScore</i>';

export function alertText(gameKey, match) {
  return [`🏁 <b>${escapeHtml(GAMES[gameKey].name)}</b> — match finished`, resultLine(match), SOURCE].join('\n');
}

export function listText(gameKey, matches, kind) {
  const title = `🎮 <b>${escapeHtml(GAMES[gameKey].name)}</b> — ${kind === 'past' ? 'latest top-tier results' : 'next top-tier matches'}`;
  if (!matches.length) return `${title}\nNothing found right now.\n${SOURCE}`;
  return [title, ...matches.map(resultLine), SOURCE].join('\n');
}

export function winnerLogo(match) {
  const winner = teams(match).find((t) => t.id != null && t.id === match?.winner_id);
  return winner?.image_url || null;
}

export function linkButton(gameKey) {
  const link = GAMES[gameKey].link;
  return link ? { inline_keyboard: [[{ text: link[0], url: link[1] }]] } : undefined;
}
