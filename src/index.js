import { allowedChats } from './access.js';
import { checkAlerts, digestText } from './alerts.js';
import { handleUpdate } from './commands.js';
import { allChats, resultsSince } from './db.js';
import { sendText } from './telegram.js';

export const DIGEST_CRON = '0 8 * * *';

export async function sendDigests(env, now = new Date()) {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const rows = await resultsSince(env, since);
  const allowed = allowedChats(env);
  for (const chat of await allChats(env)) {
    if (!chat.digest || !allowed.has(chat.chatId)) continue;
    const text = digestText(chat, rows);
    if (text) await sendText(env, chat.chatId, text);
  }
}

export default {
  // Telegram sends every message and button press here (webhook).
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/telegram') {
      if (!env.WEBHOOK_SECRET || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) {
        return new Response('forbidden', { status: 403 });
      }
      const update = await request.json();
      ctx.waitUntil(handleUpdate(env, update).catch((err) => console.log(`update failed: ${err.stack}`)));
      return new Response('ok');
    }
    return new Response('Esports results bot is running.');
  },

  // Cloudflare runs this on the schedule in wrangler.toml: alerts every minute, the recap once a day.
  async scheduled(event, env, ctx) {
    const job = event.cron === DIGEST_CRON ? sendDigests(env) : checkAlerts(env);
    ctx.waitUntil(job.catch((err) => console.log(`scheduled job failed: ${err.stack}`)));
  },
};
