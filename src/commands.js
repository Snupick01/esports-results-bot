import { isAllowed } from './access.js';
import { ensureChat, getChat, saveChat } from './db.js';
import { listText } from './format.js';
import { findGame, GAMES } from './games.js';
import { fetchMatches } from './pandascore.js';
import { wantsTier } from './alerts.js';
import { sendText, tg } from './telegram.js';
import { tierOf } from './format.js';

const PRIVATE = 'This is a private bot. You can run your own copy: github.com/Snupick01/esports-results-bot';

const HELP = [
  '<b>Esports results</b> — top-tier results for the games you choose.',
  '',
  '/games — choose games, A-tier events and the daily recap',
  '/results — latest top-tier results (e.g. /results cs2)',
  '/upcoming — next top-tier matches (e.g. /upcoming lol)',
  '/cs2 /dota2 /lol /valorant — quick results',
  '',
  'You get a message as soon as a top-tier match in your games finishes.',
].join('\n');

export function settingsKeyboard(chat) {
  const keys = Object.keys(GAMES);
  const rows = [];
  for (let i = 0; i < keys.length; i += 2) {
    rows.push(keys.slice(i, i + 2).map((k) => ({
      text: `${chat.games.includes(k) ? '✅' : '⬜'} ${GAMES[k].name}`, callback_data: `g:${k}`,
    })));
  }
  rows.push([{ text: `A-tier events: ${chat.includeA ? 'on' : 'off'}`, callback_data: 't' }]);
  rows.push([{ text: `Daily recap: ${chat.digest ? 'on' : 'off'}`, callback_data: 'd' }]);
  return { inline_keyboard: rows };
}

function pickGameKeyboard(chat, kind) {
  const keys = chat.games.length ? chat.games : Object.keys(GAMES);
  const rows = [];
  for (let i = 0; i < keys.length; i += 2) {
    rows.push(keys.slice(i, i + 2).map((k) => ({ text: GAMES[k].name, callback_data: `${kind}:${k}` })));
  }
  return { inline_keyboard: rows };
}

async function sendList(env, chat, game, kind) {
  try {
    const found = await fetchMatches(env, game, kind === 'r' ? 'past' : 'upcoming', 50);
    const top = found.filter((m) => wantsTier(chat, tierOf(m))).slice(0, 5);
    await sendText(env, chat.chatId, listText(game, top, kind === 'r' ? 'past' : 'upcoming'));
  } catch (err) {
    const text = err.status === 401 || err.status === 403
      ? `PandaScore didn't allow ${GAMES[game].name} data on this plan.`
      : 'Sorry, I couldn\'t get the results right now. Please try again in a minute.';
    await sendText(env, chat.chatId, text);
  }
}

async function onMessage(env, message) {
  const chatId = message.chat.id;
  const text = message.text || '';
  if (!text.startsWith('/')) return;
  if (!isAllowed(env, chatId)) {
    if (message.chat.type === 'private') await sendText(env, chatId, PRIVATE);
    return;
  }
  const [rawCommand, ...args] = text.trim().split(/\s+/);
  const command = rawCommand.slice(1).split('@')[0].toLowerCase();
  const chat = await ensureChat(env, chatId);

  if (command === 'start' || command === 'help') {
    await sendText(env, chatId, HELP);
    if (command === 'start') await sendText(env, chatId, 'Choose your games:', settingsKeyboard(chat));
  } else if (command === 'games' || command === 'settings') {
    await sendText(env, chatId, 'Choose your games:', settingsKeyboard(chat));
  } else if (command === 'results' || command === 'upcoming') {
    const kind = command === 'results' ? 'r' : 'u';
    const game = findGame(args.join(''));
    if (game) await sendList(env, chat, game, kind);
    else await sendText(env, chatId, 'Which game?', pickGameKeyboard(chat, kind));
  } else if (findGame(command)) {
    await sendList(env, chat, findGame(command), 'r');
  } else {
    await sendText(env, chatId, HELP);
  }
}

async function onCallback(env, query) {
  const chatId = query.message?.chat?.id;
  await tg(env, 'answerCallbackQuery', { callback_query_id: query.id });
  if (!chatId || !isAllowed(env, chatId)) return;
  const chat = (await getChat(env, chatId)) || (await ensureChat(env, chatId));
  const [kind, game] = String(query.data || '').split(':');

  if (kind === 'r' || kind === 'u') {
    if (game in GAMES) await sendList(env, chat, game, kind);
    return;
  }
  if (kind === 'g' && game in GAMES) {
    chat.games = chat.games.includes(game) ? chat.games.filter((g) => g !== game) : [...chat.games, game];
  } else if (kind === 't') {
    chat.includeA = !chat.includeA;
  } else if (kind === 'd') {
    chat.digest = !chat.digest;
  } else {
    return;
  }
  await saveChat(env, chat);
  await tg(env, 'editMessageReplyMarkup', {
    chat_id: chatId, message_id: query.message.message_id, reply_markup: settingsKeyboard(chat),
  });
}

// Someone added the bot to a group or channel: leave unless that chat is allowed.
async function onMembership(env, update) {
  const { chat, new_chat_member: member } = update;
  const joined = ['member', 'administrator'].includes(member?.status);
  if (joined && chat.type !== 'private' && !isAllowed(env, chat.id)) {
    await tg(env, 'leaveChat', { chat_id: chat.id });
  }
}

export async function handleUpdate(env, update) {
  if (update.message) return onMessage(env, update.message);
  if (update.callback_query) return onCallback(env, update.callback_query);
  if (update.my_chat_member) return onMembership(env, update.my_chat_member);
}
