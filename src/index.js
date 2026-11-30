import { checkAlerts, sendDueRecaps } from './alerts.js';
import { handleUpdate } from './commands.js';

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

  // Cloudflare runs this every minute (wrangler.toml): new results first, then any recaps that are due.
  async scheduled(event, env, ctx) {
    const job = checkAlerts(env).then(() => sendDueRecaps(env));
    ctx.waitUntil(job.catch((err) => console.log(`scheduled job failed: ${err.stack}`)));
  },
};
