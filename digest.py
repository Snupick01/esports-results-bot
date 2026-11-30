"""Send one daily digest (results for all three games) to a Telegram chat, then exit.

Used by the scheduled GitHub Actions workflow, so no server has to stay on.
Needs TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID and PANDASCORE_TOKEN.
"""
from __future__ import annotations

import os
import sys

import requests

import matches


def main() -> int:
    bot_token = os.getenv("TELEGRAM_BOT_TOKEN")
    chat_id = os.getenv("TELEGRAM_CHAT_ID")
    if not (bot_token and chat_id and os.getenv("PANDASCORE_TOKEN")):
        print("Secrets are not set yet; skipping the digest.")
        return 0

    parts = []
    for game in matches.GAMES:
        try:
            parts.append(matches.build_message(game, matches.fetch_matches(game, "past", count=5)))
        except matches.ApiError as exc:
            parts.append(f"{matches.GAMES[game][0]}: results unavailable ({exc})")
    text = "\n\n".join(parts)

    response = requests.post(
        f"https://api.telegram.org/bot{bot_token}/sendMessage",
        json={"chat_id": chat_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True},
        timeout=15,
    )
    if response.status_code != 200:
        print(f"Telegram answered {response.status_code}")
        return 1
    print("Digest sent.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
