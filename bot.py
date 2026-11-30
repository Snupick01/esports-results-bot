"""Telegram bot: /cs2, /dota2, /valorant show the latest results; /upcoming <game> shows the next matches.

Run:  python bot.py   (needs TELEGRAM_BOT_TOKEN and PANDASCORE_TOKEN in the environment or a .env file)
"""
from __future__ import annotations

import asyncio
import logging
import os

from telegram import Update
from telegram.constants import ParseMode
from telegram.ext import Application, CommandHandler, ContextTypes

import matches

logging.basicConfig(format="%(asctime)s %(levelname)s %(message)s", level=logging.INFO)
log = logging.getLogger("esports-bot")

HELP = (
    "Esports results for CS2, Dota 2 and Valorant.\n\n"
    "/cs2 · /dota2 · /valorant — latest finished matches\n"
    "/upcoming cs2 (or dota2, valorant) — next matches\n"
    "/all — latest results for all three games\n\n"
    "Times are shown in Prague time. Data: PandaScore."
)


def load_dotenv(path: str = ".env") -> None:
    """Read KEY=value lines from a local .env file (kept out of Git)."""
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip())


async def _reply(update: Update, game: str, kind: str) -> None:
    try:
        found = await asyncio.to_thread(matches.fetch_matches, game, kind)
        text = matches.build_message(game, found, kind)
    except matches.ApiError as exc:
        log.warning("API problem for %s: %s", game, exc)
        text = "Sorry, I couldn't get the results right now. Please try again in a minute."
    await update.message.reply_text(text, parse_mode=ParseMode.HTML, disable_web_page_preview=True)


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await update.message.reply_text(HELP)


def game_command(game: str):
    async def handler(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
        await _reply(update, game, "past")
    return handler


async def upcoming(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    game = (context.args[0].lower() if context.args else "")
    if game not in matches.GAMES:
        await update.message.reply_text("Which game? Try /upcoming cs2, /upcoming dota2 or /upcoming valorant.")
        return
    await _reply(update, game, "upcoming")


async def all_games(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    for game in matches.GAMES:
        await _reply(update, game, "past")


def main() -> None:
    load_dotenv()
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        raise SystemExit("Set TELEGRAM_BOT_TOKEN first (see README).")
    app = Application.builder().token(token).build()
    app.add_handler(CommandHandler(["start", "help"], start))
    for game in matches.GAMES:
        app.add_handler(CommandHandler(game, game_command(game)))
    app.add_handler(CommandHandler("upcoming", upcoming))
    app.add_handler(CommandHandler("all", all_games))
    log.info("Bot is running. Press Ctrl+C to stop.")
    app.run_polling()


if __name__ == "__main__":
    main()
