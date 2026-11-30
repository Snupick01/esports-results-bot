"""Send a Telegram message for every top-tier (tier 1) match that has just finished.

bot.py runs this check every minute while the bot is running (live alerts).
It can also run once from the command line or from .github/workflows/match-alerts.yml. Each check:
  1. asks PandaScore for the latest finished CS2, Dota 2 and Valorant matches (3 requests),
  2. keeps the ones from top-tier tournaments that it hasn't announced yet,
  3. sends one message per match and remembers its id in a small state file.

Needs TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID and PANDASCORE_TOKEN.
Optional: NOTIFY_TIERS (default "s"; use "s,a" to include A-tier events),
STATE_FILE (default .state/sent_matches.json).
"""
from __future__ import annotations

import json
import os
import sys
from datetime import timedelta
from pathlib import Path

import requests

import matches

LOOKBACK = timedelta(hours=12)     # ignore results older than this
FIRST_RUN_WINDOW = timedelta(hours=2)  # on the very first run, only announce very recent results
KEEP_IDS = 500


def load_state(path: Path) -> list[int] | None:
    if not path.exists():
        return None
    try:
        return list(json.loads(path.read_text(encoding="utf-8")).get("sent", []))
    except (ValueError, AttributeError):
        return None


def save_state(path: Path, sent: list[int]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"sent": sent[-KEEP_IDS:]}), encoding="utf-8")


def select_new(found: list[dict], sent: set[int], tiers: set[str], now, first_run: bool) -> list[dict]:
    """Finished top-tier matches not announced yet, oldest first."""
    window = FIRST_RUN_WINDOW if first_run else LOOKBACK
    picked = []
    for m in found:
        end = matches.ended_at(m)
        if (m.get("status") == "finished" and matches.match_tier(m) in tiers
                and m.get("id") not in sent and end is not None and now - end <= window):
            picked.append(m)
    return sorted(picked, key=lambda m: matches.ended_at(m))


def send(bot_token: str, chat_id: str, text: str) -> bool:
    response = requests.post(
        f"https://api.telegram.org/bot{bot_token}/sendMessage",
        json={"chat_id": chat_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True},
        timeout=15,
    )
    return response.status_code == 200


def run_check(bot_token: str, chat_id: str, tiers: set[str], state_file: Path) -> int:
    """One check: announce new top-tier results, update the state file. Returns how many were sent."""
    previous = load_state(state_file)
    first_run = previous is None
    sent = previous or []
    now = matches.now_utc()

    announced = 0
    for game in matches.GAMES:
        try:
            found = matches.fetch_matches(game, "past", count=30)
        except matches.ApiError as exc:
            print(f"{game}: {exc}")
            continue
        for m in select_new(found, set(sent), tiers, now, first_run):
            if send(bot_token, chat_id, matches.format_alert(game, m)):
                sent.append(m["id"])
                announced += 1
            else:
                print(f"Telegram refused the message for match {m.get('id')}")
        if first_run:
            # Remember everything already finished, so older results are never sent later.
            sent.extend(m["id"] for m in found if m.get("status") == "finished" and m.get("id") not in sent)

    save_state(state_file, sent)
    return announced


def tiers_from_env() -> set[str]:
    return {t.strip().lower() for t in (os.getenv("NOTIFY_TIERS") or "s").split(",") if t.strip()}


def state_file_from_env() -> Path:
    return Path(os.getenv("STATE_FILE", ".state/sent_matches.json"))


def main() -> int:
    bot_token = os.getenv("TELEGRAM_BOT_TOKEN")
    chat_id = os.getenv("TELEGRAM_CHAT_ID")
    if not (bot_token and chat_id and os.getenv("PANDASCORE_TOKEN")):
        print("Secrets are not set yet; skipping.")
        return 0
    tiers = tiers_from_env()
    announced = run_check(bot_token, chat_id, tiers, state_file_from_env())
    print(f"Announced {announced} new match(es); tiers: {','.join(sorted(tiers))}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
