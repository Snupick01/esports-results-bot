import { allowedChats } from './access.js';
import { allChats, claimResult, markRecapSent, resultsSince } from './db.js';
import { alertText, compactMatch, endedAt, escapeHtml, footer, groupedMatches, linkButton, matchLine, tierOf, winnerLogo } from './format.js';
import { GAMES } from './games.js';
import { fetchMatches } from './pandascore.js';
import { sendPhotoOrText, sendText } from './telegram.js';
import { localNow } from './timezones.js';

export const MAX_GAMES_PER_RUN = 11;          // 11 requests a minute = 660 an hour, under PandaScore's free 1,000
export const LOOKBACK_MS = 3 * 60 * 60 * 1000; // results that ended in the last 3 hours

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
  if (!env.TELEGRAM_BOT_TOKEN || !env.PANDASCORE_TOKEN) return { checked: 0, sent: 0 };
  const allowed = allowedChats(env);
  const chats = (await allChats(env)).filter((c) => allowed.has(c.chatId));
  const followed = new Set(chats.flatMap((c) => c.games));
  const games = gamesForThisRun(followed, now);

  let sent = 0;
  for (const game of games) {
    let matches;
    try {
      matches = await fetchMatches(env, game, 'past', 10);
    } catch (err) {
      console.log(`${game}: ${err.message}`);
      continue;
    }
    for (const m of newTopTierResults(matches, now)) {
      const tier = tierOf(m);
      if (!(await claimResult(env, m.id, game, tier, matchLine(m), endedAt(m).toISOString(), JSON.stringify(compactMatch(m))))) continue;
      for (const chat of chats) {
        if (!chat.games.includes(game) || !wantsTier(chat, tier)) continue;
        await sendPhotoOrText(env, chat.chatId, winnerLogo(m), alertText(game, m, chat.tz), linkButton(game));
        sent += 1;
      }
    }
  }
  return { checked: games.length, sent };
}

export function digestText(chat, rows, now = new Date()) {
  const mine = rows.filter((r) => chat.games.includes(r.game) && wantsTier(chat, r.tier));
  if (!mine.length) return null;
  const parts = ['☀️ <b>YESTERDAY\'S TOP-TIER RESULTS</b>'];
  for (const game of chat.games) {
    const rowsForGame = mine.filter((r) => r.game === game);
    if (!rowsForGame.length) continue;
    const matches = rowsForGame.filter((r) => r.data).map((r) => JSON.parse(r.data));
    const older = rowsForGame.filter((r) => !r.data).map((r) => r.line);   // saved before match details were kept
    const body = [matches.length ? groupedMatches(matches, 'past', chat.tz) : '', ...older].filter(Boolean).join('\n');
    parts.push(`━━━━━━━━━━━━━━\n🎮 <b>${escapeHtml(GAMES[game].name.toUpperCase())}</b>\n\n${body}`);
  }
  parts.push(footer(chat.tz, now));
  return parts.join('\n\n');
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
  let sent = 0;
  for (const chat of due) {
    await markRecapSent(env, chat.chatId, localNow(chat.tz, now).date);
    const text = digestText(chat, rows, now);
    if (text) {
      await sendText(env, chat.chatId, text);
      sent += 1;
    }
  }
  return sent;
}
