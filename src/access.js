// Personal bot: only the chat ids listed in ALLOWED_CHAT_IDS (comma-separated) can use it.
export function allowedChats(env) {
  return new Set(
    String(env.ALLOWED_CHAT_IDS || '').split(',').map((s) => s.trim()).filter((s) => /^-?\d+$/.test(s)).map(Number),
  );
}

export const isAllowed = (env, chatId) => allowedChats(env).has(Number(chatId));
