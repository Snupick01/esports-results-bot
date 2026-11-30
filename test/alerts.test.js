import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkAlerts, digestText, gamesForThisRun, MAX_GAMES_PER_RUN, newTopTierResults } from '../src/alerts.js';
import { ensureChat, resultsSince, saveChat } from '../src/db.js';
import { sendDigests } from '../src/index.js';
import { fakeD1 } from './fake-d1.js';
import { match, NOW } from './fixtures.js';

function setup(pandascore) {
  const env = { DB: fakeD1(), TELEGRAM_BOT_TOKEN: 't', PANDASCORE_TOKEN: 'p', ALLOWED_CHAT_IDS: '111, 222' };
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

afterEach(() => vi.unstubAllGlobals());

describe('choosing results', () => {
  it('keeps finished S- and A-tier matches from the last 3 hours, oldest first', () => {
    const found = [match(1, { minutesAgo: 10 }), match(2, { tier: 'b' }), match(3, { status: 'running' }),
      match(4, { minutesAgo: 60 * 5 }), match(5, { tier: 'a', minutesAgo: 30 })];
    expect(newTopTierResults(found, NOW).map((m) => m.id)).toEqual([5, 1]);
  });

  it('never checks more games per minute than the API budget allows', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n'];
    expect(gamesForThisRun(new Set(['cs2', 'lol']), NOW)).toEqual(['cs2', 'lol']);
    const first = gamesForThisRun(new Set(many), NOW);
    const next = gamesForThisRun(new Set(many), new Date(NOW.getTime() + 60000));
    expect(first).toHaveLength(MAX_GAMES_PER_RUN);
    expect(new Set([...first, ...next])).toEqual(new Set(many));
  });
});

describe('alerts', () => {
  it('sends each new result once, only to chats that follow the game and want the tier', async () => {
    const { env, telegram } = setup({ csgo: [match(10), match(11, { tier: 'a' })], dota2: [match(20)] });
    const me = await ensureChat(env, 111);                 // default games include cs2 and dota2
    const friend = await ensureChat(env, 222);
    await saveChat(env, { ...friend, games: ['cs2'], includeA: true });
    await ensureChat(env, 333);                             // not on the allowed list: gets nothing

    const first = await checkAlerts(env, NOW);
    const sentTo = telegram.map((t) => `${t.body.chat_id}:${t.body.caption.match(/<b>(.*?) · MATCH FINISHED<\/b>/)[1]}`);
    expect(sentTo.sort()).toEqual(['111:CS2', '111:DOTA 2', '222:CS2', '222:CS2']);
    expect(first.sent).toBe(4);
    expect(telegram[0].method).toBe('sendPhoto');
    expect(telegram[0].body.reply_markup.inline_keyboard[0][0].text).toBe('HLTV results');

    const second = await checkAlerts(env, NOW);              // same data a minute later: nothing new
    expect(second.sent).toBe(0);
    expect(me.games).toContain('cs2');
  });

  it('does nothing without tokens', async () => {
    const { env } = setup({});
    expect(await checkAlerts({ ...env, PANDASCORE_TOKEN: '' }, NOW)).toEqual({ checked: 0, sent: 0 });
  });
});

describe('daily recap', () => {
  it("lists yesterday's results per game for each chat's choices", async () => {
    const { env, telegram } = setup({ csgo: [match(10), match(11, { tier: 'a' })] });
    await ensureChat(env, 111);
    await checkAlerts(env, NOW);
    telegram.length = 0;

    await sendDigests(env, new Date(NOW.getTime() + 12 * 3600 * 1000));
    expect(telegram).toHaveLength(1);
    const text = telegram[0].body.text;
    expect(text).toContain("YESTERDAY'S TOP-TIER RESULTS");
    expect(text).toContain('🎮 <b>CS2</b>');
    expect(text).toContain('🏆 <b>Sample League Winter 2026</b>');
    expect(text.match(/<code>2 : 1<\/code>/g)).toHaveLength(1);   // the A-tier match is left out by default

    const rows = await resultsSince(env, '2026-11-29T00:00:00Z');
    expect(digestText({ games: ['lol'], includeA: false }, rows)).toBeNull();
  });
});
