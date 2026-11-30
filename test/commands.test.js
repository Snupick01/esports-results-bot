import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleUpdate, settingsKeyboard } from '../src/commands.js';
import { getChat } from '../src/db.js';
import worker, { sameSecret } from '../src/index.js';
import { fakeD1 } from './fake-d1.js';
import { match } from './fixtures.js';

function setup(pandascore = {}) {
  const env = { DB: fakeD1(), TELEGRAM_BOT_TOKEN: 't', PANDASCORE_TOKEN: 'p', ALLOWED_CHAT_IDS: '111', WEBHOOK_SECRET: 's3cret' };
  const telegram = [];
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://api.pandascore.co/')) {
      const slug = new URL(u).pathname.split('/')[1];
      return new Response(JSON.stringify(pandascore[slug] || []), { status: 200 });
    }
    telegram.push({ method: u.split('/').pop(), body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }));
  return { env, telegram };
}

const msg = (chatId, text, type = 'private') => ({ message: { chat: { id: chatId, type }, text } });

afterEach(() => vi.unstubAllGlobals());

describe('commands', () => {
  it('/start registers the chat with default games and shows the settings', async () => {
    const { env, telegram } = setup();
    await handleUpdate(env, msg(111, '/start'));
    expect((await getChat(env, 111)).games).toEqual(['cs2', 'dota2', 'lol', 'valorant']);
    expect(telegram.at(-1).body.reply_markup.inline_keyboard[0][0].text).toBe('✅ CS2');
  });

  it('tapping a game button turns it on or off', async () => {
    const { env, telegram } = setup();
    await handleUpdate(env, msg(111, '/start'));
    const press = (data) => handleUpdate(env, { callback_query: { id: 'q', data, message: { message_id: 5, chat: { id: 111 } } } });
    await press('g:pubg');
    await press('g:cs2');
    await press('t');
    const chat = await getChat(env, 111);
    expect(chat.games).toEqual(['dota2', 'lol', 'valorant', 'pubg']);
    expect(chat.includeA).toBe(true);
    expect(telegram.at(-1).method).toBe('editMessageReplyMarkup');
  });

  it('the time zone can be picked with buttons or typed', async () => {
    const { env, telegram } = setup();
    await handleUpdate(env, msg(111, '/start'));
    const press = (data) => handleUpdate(env, { callback_query: { id: 'q', data, message: { message_id: 5, chat: { id: 111 } } } });
    await press('z');
    expect(telegram.at(-1).body.reply_markup.inline_keyboard[0][0]).toEqual({ text: 'UTC', callback_data: 'z:UTC' });
    await press('z:America/New_York');
    expect((await getChat(env, 111)).tz).toBe('America/New_York');
    expect(telegram.at(-1).body.reply_markup.inline_keyboard.at(-1)[0].text).toBe('🕒 Time zone: New York (EST)');

    await handleUpdate(env, msg(111, '/timezone Asia/Tokyo'));
    expect((await getChat(env, 111)).tz).toBe('Asia/Tokyo');
    expect(telegram.at(-1).body.text).toContain('Asia/Tokyo');
    await handleUpdate(env, msg(111, '/timezone Mars/Olympus'));
    expect((await getChat(env, 111)).tz).toBe('Asia/Tokyo');
    expect(telegram.at(-1).body.text).toContain('I don\'t know the time zone');
  });

  it('ignores forged button data such as __proto__', async () => {
    const { env } = setup();
    await handleUpdate(env, msg(111, '/start'));
    for (const data of ['g:__proto__', 'g:constructor', 'r:__proto__', 'z:Not/AZone']) {
      await handleUpdate(env, { callback_query: { id: 'q', data, message: { message_id: 5, chat: { id: 111 } } } });
    }
    const chat = await getChat(env, 111);
    expect(chat.games).toEqual(['cs2', 'dota2', 'lol', 'valorant']);
    expect(chat.tz).toBe('Europe/Prague');
  });

  it('escapes what the user typed before echoing it', async () => {
    const { env, telegram } = setup();
    await handleUpdate(env, msg(111, '/timezone <b>x</b>'));
    expect(telegram.at(-1).body.text).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('/results cs2 shows only top-tier matches', async () => {
    const { env, telegram } = setup({ csgo: [match(1), match(2, { tier: 'c' })] });
    await handleUpdate(env, msg(111, '/results cs'));
    const text = telegram.at(-1).body.text;
    expect(text).toContain('🎮 <b>CS2 — RESULTS</b>');
    const asked = new URL(String(fetch.mock.calls[0][0]));
    expect(asked.pathname).toBe('/csgo/matches/past');
    expect(asked.searchParams.get('sort')).toBe('-end_at');
    expect(asked.searchParams.get('filter[status]')).toBe('finished');
    expect(asked.searchParams.get('per_page')).toBe('100');
    expect(text.match(/<code>2 : 1<\/code>/g)).toHaveLength(1);
  });

  it('strangers get the private-bot reply and no data', async () => {
    const { env, telegram } = setup({ csgo: [match(1)] });
    await handleUpdate(env, msg(999, '/cs2'));
    expect(telegram).toHaveLength(1);
    expect(telegram[0].body.text).toMatch(/^This is a private bot/);
    expect(await getChat(env, 999)).toBeNull();
  });

  it('leaves groups it was not invited to', async () => {
    const { env, telegram } = setup();
    await handleUpdate(env, { my_chat_member: { chat: { id: -100555, type: 'supergroup' }, new_chat_member: { status: 'member' } } });
    expect(telegram[0]).toEqual({ method: 'leaveChat', body: { chat_id: -100555 } });
  });

  it('the settings keyboard has every game plus the two switches', () => {
    const rows = settingsKeyboard({ games: ['cs2'], includeA: false, digest: true, tz: 'Europe/Prague' }).inline_keyboard;
    expect(rows.at(-3)[0].text).toBe('A-tier events: off');
    expect(rows.at(-2)[0].text).toBe('Daily recap (09:00): on');
    expect(rows.at(-1)[0].text).toBe('🕒 Time zone: Prague · Berlin · Paris (CET)');
    expect(rows.flat().filter((b) => b.callback_data.startsWith('g:'))).toHaveLength(14);
  });
});

describe('webhook', () => {
  it('rejects requests without the secret header', async () => {
    const { env } = setup();
    const res = await worker.fetch(new Request('https://bot.example/telegram', { method: 'POST', body: '{}' }), env, { waitUntil() {} });
    expect(res.status).toBe(403);
  });

  it('answers 400 to a body that is not JSON, and compares secrets exactly', async () => {
    const { env } = setup();
    const req = new Request('https://bot.example/telegram', {
      method: 'POST', body: 'not json', headers: { 'X-Telegram-Bot-Api-Secret-Token': 's3cret' },
    });
    expect((await worker.fetch(req, env, { waitUntil() {} })).status).toBe(400);
    expect(sameSecret('s3cret', 's3cret')).toBe(true);
    expect(sameSecret('s3creT', 's3cret')).toBe(false);
    expect(sameSecret('', '')).toBe(false);
    expect(sameSecret(null, 's3cret')).toBe(false);
  });

  it('accepts Telegram updates with the secret header', async () => {
    const { env, telegram } = setup();
    const jobs = [];
    const req = new Request('https://bot.example/telegram', {
      method: 'POST', body: JSON.stringify(msg(111, '/help')), headers: { 'X-Telegram-Bot-Api-Secret-Token': 's3cret' },
    });
    const res = await worker.fetch(req, env, { waitUntil: (p) => jobs.push(p) });
    await Promise.all(jobs);
    expect(res.status).toBe(200);
    expect(telegram[0].body.text).toContain('Esports results');
  });
});
