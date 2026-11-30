import { checkAlerts, sendDueRecaps } from './alerts.js';
import { handleUpdate } from './commands.js';

// Compare the secret without leaking, through timing, how many characters matched.
export function sameSecret(given, expected) {
  if (!given || !expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export default {
  // Telegram sends every message and button press here (webhook).
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/telegram') {
      if (!sameSecret(request.headers.get('X-Telegram-Bot-Api-Secret-Token'), env.WEBHOOK_SECRET)) {
        return new Response('forbidden', { status: 403 });
      }
      let update;
      try {
        update = await request.json();
      } catch {
        return new Response('bad request', { status: 400 });
      }
      ctx.waitUntil(handleUpdate(env, update).catch((err) => console.log(`update failed: ${err.stack}`)));
      return new Response('ok');
    }
    return new Response('Esports results bot is running.');
  },

  // Cloudflare runs this every minute (wrangler.toml). Alerts and recaps are independent:
  // a failure in one never stops the other.
  async scheduled(event, env, ctx) {
    const job = (async () => {
      try { await checkAlerts(env); } catch (err) { console.log(`alerts failed: ${err.stack}`); }
      try { await sendDueRecaps(env); } catch (err) { console.log(`recaps failed: ${err.stack}`); }
    })();
    ctx.waitUntil(job);
  },
};
