import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkAlerts, gamesForThisRun, MAX_ALERTS_PER_RUN, MAX_GAMES_PER_RUN, MAX_MESSAGE, newTopTierResults, recapMessages, sendDueRecaps, splitMessage } from '../src/alerts.js';
import { ensureChat, getChat, resultsSince, saveChat } from '../src/db.js';
import { fakeD1 } from './fake-d1.js';
import { match, NOW } from './fixtures.js';

function setup(pandascore, { telegramOk = () => true } = {}) {
  const env = { DB: fakeD1(), TELEGRAM_BOT_TOKEN: 't', PANDASCORE_TOKEN: 'p', ALLOWED_CHAT_IDS: '111, 222' };
  const telegram = [];
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    const u = String(url);
    if (u.startsWith('https://api.pandascore.co/')) {
      const slug = new URL(u).pathname.split('/')[1];
      return new Response(JSON.stringify(pandascore[slug] || []), { status: 200 });
    }
    const call = { method: u.split('/').pop(), body: JSON.parse(init.body) };
    telegram.push(call);
    return new Response(JSON.stringify({ ok: telegramOk(call) }), { status: 200 });
  }));
  return { env, telegram };
}

// Count the SQL statements a run sends to the database.
function countQueries(env) {
  const seen = [];
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => { seen.push(sql); return prepare(sql); };
  return seen;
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

  it('costs one database read on a quiet minute: known results are not written again', async () => {
    const { env } = setup({ csgo: [match(10), match(11)] });
    await ensureChat(env, 111);
    await checkAlerts(env, NOW);
    const seen = countQueries(env);
    await checkAlerts(env, NOW);
    expect(seen.filter((q) => q.startsWith('INSERT'))).toHaveLength(0);
    expect(seen).toHaveLength(2);                             // the chats, then the recorded result ids
  });

  it('sends at most a fixed number of alerts per run and the rest a minute later', async () => {
    const many = Array.from({ length: MAX_ALERTS_PER_RUN + 3 }, (_, i) => match(100 + i, { minutesAgo: 10 + i }));
    const { env, telegram } = setup({ csgo: many });
    await ensureChat(env, 111);
    const first = await checkAlerts(env, NOW);
    expect(first).toMatchObject({ sent: MAX_ALERTS_PER_RUN, deferred: 3 });
    const second = await checkAlerts(env, new Date(NOW.getTime() + 60000));
    expect(second).toMatchObject({ sent: 3, deferred: 0 });
    expect(new Set(telegram.map((t) => t.body.caption)).size).toBe(MAX_ALERTS_PER_RUN + 3);   // each match sent once
    expect(telegram).toHaveLength(MAX_ALERTS_PER_RUN + 3);
  });

  it('records results older than an hour for the recap without alerting (no burst after a deploy)', async () => {
    const { env, telegram } = setup({ csgo: [match(10, { minutesAgo: 150 }), match(11, { minutesAgo: 20 })] });
    await ensureChat(env, 111);
    const res = await checkAlerts(env, NOW);
    expect(res.sent).toBe(1);
    expect(telegram).toHaveLength(1);
    expect((await resultsSince(env, '2026-11-30T00:00:00Z')).map((r) => r.match_id).sort()).toEqual([10, 11]);
  });

  it('does nothing without tokens', async () => {
    const { env } = setup({});
    expect(await checkAlerts({ ...env, PANDASCORE_TOKEN: '' }, NOW)).toEqual({ checked: 0, sent: 0, deferred: 0 });
  });
});

describe('daily recap', () => {
  it("is sent once, after 09:00 in each chat's own time zone", async () => {
    const { env, telegram } = setup({ csgo: [match(10), match(11, { tier: 'a' })] });
    const prague = await ensureChat(env, 111);                    // Europe/Prague by default
    const ny = await ensureChat(env, 222);
    await saveChat(env, { ...ny, tz: 'America/New_York' });
    await checkAlerts(env, NOW);
    telegram.length = 0;

    const nineInPrague = new Date('2026-12-01T08:05:00Z');        // 09:05 Prague, 03:05 New York
    expect(await sendDueRecaps(env, nineInPrague)).toBe(1);
    expect(telegram.map((t) => t.body.chat_id)).toEqual([111]);
    const text = telegram[0].body.text;
    expect(text).toContain('TOP-TIER RESULTS, LAST 24 HOURS');
    expect(text).toContain('🎮 <b>CS2</b>');
    expect(text).toContain('🏆 <b>Sample League Winter 2026</b>');
    expect(text.match(/<code>2 : 1<\/code>/g)).toHaveLength(1);   // the A-tier match is left out by default
    expect(text).toContain('Times in CET');

    expect(await sendDueRecaps(env, new Date('2026-12-01T08:30:00Z'))).toBe(0);   // not twice the same day
    expect(prague.tz).toBe('Europe/Prague');

    const rows = await resultsSince(env, '2026-11-29T00:00:00Z');
    expect(recapMessages({ games: ['lol'], includeA: false, tz: 'UTC' }, rows)).toEqual([]);
  });

  it('two overlapping runs send it only once', async () => {
    const { env, telegram } = setup({ csgo: [match(10)] });
    await ensureChat(env, 111);
    await checkAlerts(env, NOW);
    telegram.length = 0;
    const at = new Date('2026-12-01T08:05:00Z');
    const [a, b] = await Promise.all([sendDueRecaps(env, at), sendDueRecaps(env, at)]);
    expect(a + b).toBe(1);
    expect(telegram).toHaveLength(1);
  });

  it('is retried next minute if Telegram rejected it', async () => {
    let fail = true;
    const { env, telegram } = setup({ csgo: [match(10)] }, { telegramOk: (c) => !(fail && c.method === 'sendMessage') });
    await ensureChat(env, 111);
    await checkAlerts(env, NOW);
    expect(await sendDueRecaps(env, new Date('2026-12-01T08:05:00Z'))).toBe(0);
    expect((await getChat(env, 111)).lastRecap).toBeNull();
    fail = false;
    expect(await sendDueRecaps(env, new Date('2026-12-01T08:06:00Z'))).toBe(1);
    expect(telegram.filter((t) => t.method === 'sendMessage')).toHaveLength(2);
  });

  it("splits a long recap into messages under Telegram's limit", () => {
    const rows = [];
    for (const game of ['cs2', 'dota2', 'lol', 'valorant']) {
      for (let i = 0; i < 40; i += 1) {
        const m = { ...match(1000 + rows.length), league: { name: `League ${i}` } };
        rows.push({ game, tier: 's', line: '', data: JSON.stringify(m), ended_at: m.end_at });
      }
    }
    const messages = recapMessages({ games: ['cs2', 'dota2', 'lol', 'valorant'], includeA: false, tz: 'Europe/Prague' }, rows, NOW);
    expect(messages.length).toBeGreaterThan(1);
    for (const m of messages) expect(m.length).toBeLessThanOrEqual(MAX_MESSAGE);
    expect(messages.join('\n').match(/<code>2 : 1<\/code>/g)).toHaveLength(160);
    expect(messages.at(-1)).toContain('Source: PandaScore');
    expect(splitMessage('a\nb\nc', 3)).toEqual(['a\nb', 'c']);
  });
});
