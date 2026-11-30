// Thin wrapper around the Telegram Bot API.
export async function tg(env, method, payload) {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) console.log(`Telegram ${method} failed: ${data.description || res.status}`);
  return data;
}

export const sendText = (env, chatId, text, replyMarkup) =>
  tg(env, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: replyMarkup });

// Photo with the result as caption; falls back to a text message if Telegram can't use the image.
export async function sendPhotoOrText(env, chatId, photoUrl, text, replyMarkup) {
  if (photoUrl) {
    const sent = await tg(env, 'sendPhoto', { chat_id: chatId, photo: photoUrl, caption: text, parse_mode: 'HTML', reply_markup: replyMarkup });
    if (sent.ok) return sent;
  }
  return sendText(env, chatId, text, replyMarkup);
}
