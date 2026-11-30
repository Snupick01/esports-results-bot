import { DEFAULT_GAMES, GAMES } from './games.js';

const toChat = (row) => row && {
  chatId: row.chat_id,
  games: row.games.split(',').filter((g) => g in GAMES),
  includeA: row.include_a === 1,
  digest: row.digest === 1,
};

export async function getChat(env, chatId) {
  return toChat(await env.DB.prepare('SELECT * FROM chats WHERE chat_id = ?').bind(chatId).first());
}

export async function ensureChat(env, chatId) {
  await env.DB.prepare('INSERT INTO chats (chat_id, games) VALUES (?, ?) ON CONFLICT(chat_id) DO NOTHING')
    .bind(chatId, DEFAULT_GAMES.join(',')).run();
  return getChat(env, chatId);
}

export async function saveChat(env, chat) {
  await env.DB.prepare('UPDATE chats SET games = ?, include_a = ?, digest = ? WHERE chat_id = ?')
    .bind(chat.games.join(','), chat.includeA ? 1 : 0, chat.digest ? 1 : 0, chat.chatId).run();
}

export async function allChats(env) {
  const { results } = await env.DB.prepare('SELECT * FROM chats').all();
  return results.map(toChat);
}

// Record a result once. Returns true only the first time, so a match is never announced twice.
export async function claimResult(env, matchId, game, tier, line, endedAtIso, data = null) {
  const res = await env.DB.prepare(
    'INSERT INTO results (match_id, game, tier, line, ended_at, data) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(match_id) DO NOTHING',
  ).bind(matchId, game, tier, line, endedAtIso, data).run();
  return res.meta.changes === 1;
}

export async function resultsSince(env, sinceIso) {
  const { results } = await env.DB.prepare('SELECT * FROM results WHERE ended_at >= ? ORDER BY ended_at')
    .bind(sinceIso).all();
  return results;
}
