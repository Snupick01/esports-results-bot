"""Fetch and format esports match results from the PandaScore API.

One module, three jobs:
  1. fetch_matches()  - ask PandaScore for past or upcoming matches of one game
  2. format_match()   - turn one match into a single readable line
  3. build_message()  - put a title and several lines together for Telegram
"""
from __future__ import annotations

import html
import os
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import requests

API_URL = "https://api.pandascore.co"
LOCAL_TZ = ZoneInfo(os.getenv("BOT_TIMEZONE", "Europe/Prague"))

# Name shown to users -> PandaScore's slug for the game.
GAMES = {
    "cs2": ("CS2", "csgo"),
    "dota2": ("Dota 2", "dota2"),
    "valorant": ("Valorant", "valorant"),
}


class ApiError(Exception):
    """Raised when PandaScore can't be reached or answers with an error."""


def fetch_matches(game: str, kind: str = "past", count: int = 5, token: str | None = None) -> list[dict]:
    """Return the latest finished ("past") or next ("upcoming") matches for a game."""
    if game not in GAMES:
        raise ValueError(f"Unknown game: {game}")
    if kind not in ("past", "upcoming"):
        raise ValueError(f"Unknown kind: {kind}")
    token = token or os.getenv("PANDASCORE_TOKEN")
    if not token:
        raise ApiError("PANDASCORE_TOKEN is not set")

    slug = GAMES[game][1]
    params = {
        "per_page": count,
        # Newest results first; for upcoming matches, the soonest first.
        "sort": "-begin_at" if kind == "past" else "begin_at",
    }
    try:
        response = requests.get(
            f"{API_URL}/{slug}/matches/{kind}",
            params=params,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
            timeout=15,
        )
    except requests.RequestException as exc:
        raise ApiError(f"Could not reach PandaScore: {exc}") from exc
    if response.status_code != 200:
        raise ApiError(f"PandaScore answered {response.status_code}")
    return response.json()


def _team_names(match: dict) -> tuple[str, str, list]:
    """Short team names (acronym if there is one) and their ids, in PandaScore's order."""
    teams = [o.get("opponent") or {} for o in match.get("opponents") or []]
    names = [(t.get("acronym") or t.get("name") or "TBD") for t in teams] + ["TBD", "TBD"]
    return names[0], names[1], [t.get("id") for t in teams]


def _local_time(value: str | None) -> str:
    if not value:
        return "time TBD"
    when = datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(LOCAL_TZ)
    return when.strftime("%d %b %H:%M")


def _event(match: dict) -> str:
    league = (match.get("league") or {}).get("name")
    serie = (match.get("serie") or {}).get("full_name")
    tournament = (match.get("tournament") or {}).get("name")
    return " · ".join(part for part in (league, serie, tournament) if part)


def format_match(match: dict) -> str:
    """One line per match, e.g. '✅ NAVI 2 : 1 FaZe — ESL Pro League · BO3 · 28 Nov 18:00'."""
    a, b, ids = _team_names(match)
    a, b = html.escape(a), html.escape(b)
    bo = match.get("number_of_games")
    details = [_event(match), f"BO{bo}" if bo else "", _local_time(match.get("begin_at") or match.get("scheduled_at"))]
    tail = html.escape(" · ".join(d for d in details if d))

    if match.get("status") == "finished":
        scores = {r.get("team_id"): r.get("score") for r in match.get("results") or []}
        score_a = scores.get(ids[0]) if ids else None
        score_b = scores.get(ids[1]) if len(ids) > 1 else None
        if match.get("forfeit"):
            head = f"⚠️ {a} vs {b} (forfeit)"
        elif match.get("draw"):
            head = f"🤝 {a} {score_a} : {score_b} {b}"
        else:
            winner = match.get("winner_id")
            a = f"<b>{a}</b>" if winner is not None and len(ids) > 0 and winner == ids[0] else a
            b = f"<b>{b}</b>" if winner is not None and len(ids) > 1 and winner == ids[1] else b
            head = f"✅ {a} {score_a} : {score_b} {b}"
    else:
        head = f"🕒 {a} vs {b}"
    return f"{head} — {tail}"


def build_message(game: str, matches: list[dict], kind: str = "past") -> str:
    title = GAMES[game][0]
    header = f"🎮 <b>{title}</b> — {'latest results' if kind == 'past' else 'next matches'}"
    footer = "<i>Source: PandaScore</i>"  # attribution required by PandaScore's terms
    if not matches:
        return f"{header}\nNo matches found right now.\n{footer}"
    return "\n".join([header] + [format_match(m) for m in matches] + [footer])


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def match_tier(match: dict) -> str:
    """PandaScore rates every tournament: s (top), a, b, c, d. Missing -> ''."""
    return str((match.get("tournament") or {}).get("tier") or "").lower()


def ended_at(match: dict) -> datetime | None:
    value = match.get("end_at") or match.get("begin_at")
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def format_alert(game: str, match: dict) -> str:
    """Message sent when a top-tier match has just finished."""
    title = GAMES[game][0]
    return "\n".join([
        f"🏁 <b>{title}</b> — match finished",
        format_match(match),
        "<i>Source: PandaScore</i>",
    ])
