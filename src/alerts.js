import { allowedChats } from './access.js';
import { allChats, claimRecap, claimResult, knownResultIds, releaseRecap, resultsSince } from './db.js';
import { alertText, compactMatch, endedAt, escapeHtml, footer, groupedMatches, linkButton, matchLine, tierOf, winnerLogo } from './format.js';
import { GAMES } from './games.js';
import { fetchMatches } from './pandascore.js';
import { sendPhotoOrText, sendText } from './telegram.js';
import { localNow } from './timezones.js';

// Budgets that keep every run inside the free plans:
//  - PandaScore: 1,000 requests an hour -> at most 11 games a minute (660 an hour)
//  - Cloudflare Workers free: 50 outbound requests and 50 database queries per run
export const MAX_GAMES_PER_RUN = 11;
export const MAX_ALERTS_PER_RUN = 12;            // each alert is at most 2 Telegram calls (photo, then text fallback)
export const MAX_NEW_RESULTS_PER_RUN = 20;       // database writes per run; the rest are picked up a minute later
export const MAX_RECAP_MESSAGES_PER_RUN = 8;
export const LOOKBACK_MS = 3 * 60 * 60 * 1000;   // results that ended in the last 3 hours are recorded
export const ALERT_WINDOW_MS = 60 * 60 * 1000;   // ...but only those from the last hour trigger an alert
export const MAX_MESSAGE = 4000;                 // Telegram's limit is 4,096 characters

export const wantsTier = (chat, tier) => tier === 's' || (tier === 'a' && chat.includeA);

// With many games followed, check a different slice each minute so the API budget is never exceeded.
export function gamesForThisRun(games, now) {
  const list = [...games].sort();
  if (list.length <= MAX_GAMES_PER_RUN) return list;
  const start = (Math.floor(now.getTime() / 60000) * MAX_GAMES_PER_RUN) % list.length;
  return Array.from({ length: MAX_GAMES_PER_RUN }, (_, i) => list[(start + i) % list.length]);
}

export function newTopTierResults(matches, now) {
  return matches
    .filter((m) => m.status === 'finished' && ['s', 'a'].includes(tierOf(m)))
    .filter((m) => {
      const end = endedAt(m);
      return end && now - end <= LOOKBACK_MS;
    })
    .sort((x, y) => endedAt(x) - endedAt(y));
}

export async function checkAlerts(env, now = new Date()) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.PANDASCORE_TOKEN) return { checked: 0, sent: 0, deferred: 0 };
  const allowed = allowedChats(env);
  const chats = (await allChats(env)).filter((c) => allowed.has(c.chatId));
  const games = gamesForThisRun(new Set(chats.flatMap((c) => c.games)), now);
  if (!games.length) return { checked: 0, sent: 0, deferred: 0 };
  // One query for everything already recorded, so known results cost nothing on later runs.
  const known = await knownResultIds(env, new Date(now.getTime() - LOOKBACK_MS).toISOString());

  let sent = 0;
  let written = 0;
  let deferred = 0;
  for (const game of games) {
    let matches;
    try {
      matches = await fetchMatches(env, game, 'past', 10);
    } catch (err) {
      console.log(`${game}: ${err.message}`);
      continue;
    }
    for (const m of newTopTierResults(matches, now)) {
      if (known.has(m.id)) continue;
      const tier = tierOf(m);
      const fresh = now - endedAt(m) <= ALERT_WINDOW_MS;   // older results are recorded for the recap only
      const recipients = fresh ? chats.filter((c) => c.games.includes(game) && wantsTier(c, tier)) : [];
      if (written >= MAX_NEW_RESULTS_PER_RUN || sent + recipients.length > MAX_ALERTS_PER_RUN) {
        deferred += 1;                                     // still unrecorded, so the next run sends it
        continue;
      }
      if (!(await claimResult(env, m.id, game, tier, matchLine(m), endedAt(m).toISOString(), JSON.stringify(compactMatch(m))))) continue;
      written += 1;
      known.add(m.id);
      for (const chat of recipients) {
        await sendPhotoOrText(env, chat.chatId, winnerLogo(m), alertText(game, m, chat.tz), linkButton(game));
        sent += 1;
      }
    }
  }
  return { checked: games.length, sent, deferred };
}

// Split text into messages under Telegram's limit, breaking between lines.
export function splitMessage(text, limit = MAX_MESSAGE) {
  const parts = [];
  let current = '';
  for (const line of text.split('\n')) {
    const next = current ? `${current}\n${line}` : line;
    if (next.length <= limit) {
      current = next;
    } else {
      if (current) parts.push(current);
      current = line.slice(0, limit);
    }
  }
  if (current) parts.push(current);
  return parts;
}

// The daily recap: the top-tier results the bot recorded in the last 24 hours, one section per game,
// packed into as few messages as Telegram allows. Returns [] when there is nothing to report.
export function recapMessages(chat, rows, now = new Date()) {
  const mine = rows.filter((r) => chat.games.includes(r.game) && wantsTier(chat, r.tier));
  if (!mine.length) return [];
  const sections = [];
  for (const game of chat.games) {
    const rowsForGame = mine.filter((r) => r.game === game);
    if (!rowsForGame.length) continue;
    const matches = rowsForGame.filter((r) => r.data).map((r) => JSON.parse(r.data));
    const older = rowsForGame.filter((r) => !r.data).map((r) => r.line);   // saved before match details were kept
    const body = [matches.length ? groupedMatches(matches, 'past', chat.tz) : '', ...older].filter(Boolean).join('\n');
    sections.push(`━━━━━━━━━━━━━━\n🎮 <b>${escapeHtml(GAMES[game].name.toUpperCase())}</b>\n\n${body}`);
  }
  const messages = [];
  let current = '☀️ <b>TOP-TIER RESULTS, LAST 24 HOURS</b>';
  for (const section of [...sections, footer(chat.tz, now)]) {
    const next = `${current}\n\n${section}`;
    if (next.length <= MAX_MESSAGE) {
      current = next;
    } else {
      messages.push(current);
      const pieces = splitMessage(section);
      current = pieces.pop();
      messages.push(...pieces);
    }
  }
  messages.push(current);
  return messages;
}

export const RECAP_HOUR = 9;   // the recap goes out between 09:00 and 11:59 in each chat's own time zone

// Called every minute: send the daily recap to each chat once, after 09:00 local time.
export async function sendDueRecaps(env, now = new Date()) {
  if (!env.TELEGRAM_BOT_TOKEN) return 0;
  const allowed = allowedChats(env);
  const due = (await allChats(env)).filter((chat) => {
    if (!chat.digest || !allowed.has(chat.chatId)) return false;
    const local = localNow(chat.tz, now);
    return local.hour >= RECAP_HOUR && local.hour < RECAP_HOUR + 3 && chat.lastRecap !== local.date;
  });
  if (!due.length) return 0;
  const rows = await resultsSince(env, new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString());
  let budget = MAX_RECAP_MESSAGES_PER_RUN;
  let sent = 0;
  for (const chat of due) {
    const messages = recapMessages(chat, rows, now);
    if (messages.length > budget) break;                         // the next run carries on
    if (!(await claimRecap(env, chat.chatId, localNow(chat.tz, now).date))) continue;   // another run took it
    for (const [i, text] of messages.entries()) {
      const res = await sendText(env, chat.chatId, text);
      budget -= 1;
      if (!res.ok) {
        if (i === 0) await releaseRecap(env, chat.chatId, chat.lastRecap);   // nothing arrived: try again next minute
        break;
      }
      if (i === messages.length - 1) sent += 1;
    }
  }
  return sent;
}
