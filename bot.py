"""Telegram bot: /cs2, /dota2, /valorant show the latest results; /upcoming <game> shows the next matches.
While it runs, it also checks for newly finished tier-1 matches every minute and posts them to TELEGRAM_CHAT_ID.

Run:  python bot.py   (needs TELEGRAM_BOT_TOKEN and PANDASCORE_TOKEN; TELEGRAM_CHAT_ID turns the live alerts on)
"""
from __future__ import annotations

import asyncio
import logging
import os

from telegram import Update
from telegram.constants import ParseMode
from telegram.ext import Application, CommandHandler, ContextTypes

import matches
import notify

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


async def alert_job(context: ContextTypes.DEFAULT_TYPE) -> None:
    """Runs every CHECK_EVERY_SECONDS: post newly finished tier-1 matches."""
    data = context.job.data
    try:
        sent = await asyncio.to_thread(
            notify.run_check, data["token"], data["chat_id"], data["tiers"], data["state_file"]
        )
        if sent:
            log.info("Announced %s new match(es)", sent)
    except Exception:  # keep the bot alive whatever happens in one check
        log.exception("Alert check failed")


def build_app(token: str) -> Application:
    app = Application.builder().token(token).build()
    app.add_handler(CommandHandler(["start", "help"], start))
    for game in matches.GAMES:
        app.add_handler(CommandHandler(game, game_command(game)))
    app.add_handler(CommandHandler("upcoming", upcoming))
    app.add_handler(CommandHandler("all", all_games))

    chat_id = os.getenv("TELEGRAM_CHAT_ID")
    if chat_id:
        every = max(30, int(os.getenv("CHECK_EVERY_SECONDS", "60")))  # 3 API calls per check
        app.job_queue.run_repeating(
            alert_job, interval=every, first=10, name="tier1-alerts",
            data={"token": token, "chat_id": chat_id, "tiers": notify.tiers_from_env(),
                  "state_file": notify.state_file_from_env()},
        )
        log.info("Live tier-1 alerts on: checking every %s seconds", every)
    else:
        log.info("TELEGRAM_CHAT_ID is not set, so live alerts are off")
    return app


def main() -> None:
    load_dotenv()
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        raise SystemExit("Set TELEGRAM_BOT_TOKEN first (see README).")
    log.info("Bot is running. Press Ctrl+C to stop.")
    build_app(token).run_polling()


if __name__ == "__main__":
    main()
