import { GAMES } from './games.js';

const TZ = 'Europe/Prague';
export const SOURCE = '<i>Source: PandaScore</i>';

export const escapeHtml = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const tierOf = (match) => String(match?.tournament?.tier || '').toLowerCase();

export function endedAt(match) {
  const v = match?.end_at || match?.begin_at;
  return v ? new Date(v) : null;
}

// "Sat 28 Nov · 18:40" in Prague time
export function localTime(value) {
  if (!value) return 'time TBD';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.weekday} ${parts.day} ${parts.month} · ${parts.hour}:${parts.minute}`;
}

function teams(match) {
  const list = (match?.opponents || []).map((o) => o?.opponent || {});
  while (list.length < 2) list.push({});
  return list.slice(0, 2);
}

const teamName = (t) => escapeHtml(t.acronym || t.name || 'TBD');

export function eventName(match) {
  return [match?.league?.name, match?.serie?.full_name, match?.tournament?.name].filter(Boolean).join(' · ');
}

function detailLines(match, when) {
  const tier = tierOf(match);
  const badge = tier === 's' ? 'S-tier' : tier === 'a' ? 'A-tier' : '';
  const event = [eventName(match), badge].filter(Boolean).join(' · ');
  const bo = match?.number_of_games ? `BO${match.number_of_games}` : '';
  return [
    event ? `<i>${escapeHtml(event)}</i>` : null,
    `${when} ${escapeHtml([localTime(match?.end_at || match?.begin_at || match?.scheduled_at), bo].filter(Boolean).join(' · '))}`,
  ].filter(Boolean);
}

/*
  One block per match, e.g.

  🏆 <b>NAVI</b>   <code>2 : 1</code>   FaZe
  <i>IEM Katowice · Playoffs · S-tier</i>
  🕒 Sat 28 Nov · 20:40 · BO3
*/
export function resultBlock(match) {
  const [a, b] = teams(match);

  if (match?.status !== 'finished') {
    const upcoming = { ...match, end_at: null };
    return [`⚔️ <b>${teamName(a)}</b>  vs  <b>${teamName(b)}</b>`, ...detailLines(upcoming, '🗓')].join('\n');
  }
  if (match.forfeit) {
    const winner = match.winner_id === b.id ? b : a;
    const loser = winner === a ? b : a;
    return [`⚠️ <b>${teamName(winner)}</b> advance — ${teamName(loser)} forfeited`, ...detailLines(match, '🕒')].join('\n');
  }

  const score = Object.fromEntries((match.results || []).map((r) => [r.team_id, r.score]));
  const sa = score[a.id] ?? '-';
  const sb = score[b.id] ?? '-';
  let head;
  if (match.draw) {
    head = `🤝 <b>${teamName(a)}</b>   <code>${sa} : ${sb}</code>   <b>${teamName(b)}</b>`;
  } else if (match.winner_id != null && match.winner_id === b.id) {
    head = `🏆 <b>${teamName(b)}</b>   <code>${sb} : ${sa}</code>   ${teamName(a)}`;   // winner first
  } else {
    head = `🏆 <b>${teamName(a)}</b>   <code>${sa} : ${sb}</code>   ${teamName(b)}`;
  }
  return [head, ...detailLines(match, '🕒')].join('\n');
}

export function alertText(gameKey, match) {
  return [`🏁 <b>${escapeHtml(GAMES[gameKey].name.toUpperCase())} · MATCH FINISHED</b>`, '', resultBlock(match), '', SOURCE].join('\n');
}

export function listText(gameKey, matches, kind) {
  const title = `🎮 <b>${escapeHtml(GAMES[gameKey].name.toUpperCase())}</b>\n<i>${kind === 'past' ? 'Latest top-tier results' : 'Next top-tier matches'}</i>`;
  if (!matches.length) return `${title}\n\nNothing found right now.\n\n${SOURCE}`;
  return [title, ...matches.map(resultBlock), SOURCE].join('\n\n');
}

export function winnerLogo(match) {
  const winner = teams(match).find((t) => t.id != null && t.id === match?.winner_id);
  return winner?.image_url || null;
}

export function linkButton(gameKey) {
  const link = GAMES[gameKey].link;
  return link ? { inline_keyboard: [[{ text: link[0], url: link[1] }]] } : undefined;
}
