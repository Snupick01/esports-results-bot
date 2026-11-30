"""Tests use saved sample data (tests/fixtures), so they run without any API keys or internet."""
import json
from pathlib import Path

import pytest

import digest
import matches

FIXTURES = Path(__file__).parent / "fixtures"


def load(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def test_finished_match_shows_score_and_bold_winner():
    line = matches.format_match(load("past_matches.json")[0])
    assert line.startswith("✅ <b>ALP</b> 2 : 1 Beta Gaming")
    assert "Sample League · Winter 2026 · Playoffs" in line
    assert "BO3" in line
    assert "28 Nov 18:00" in line  # 17:00 UTC is 18:00 in Prague in winter


def test_forfeit_is_marked():
    line = matches.format_match(load("past_matches.json")[1])
    assert line.startswith("⚠️ GAM vs DEL (forfeit)")


def test_upcoming_match_with_unknown_opponent_and_html_escaping():
    line = matches.format_match(load("upcoming_matches.json")[0])
    assert line.startswith("🕒 &lt;Tag&gt; vs TBD")
    assert "01 Dec 13:30" in line  # falls back to scheduled_at


def test_build_message_has_title_and_one_line_per_match():
    text = matches.build_message("cs2", load("past_matches.json"))
    lines = text.split("\n")
    assert lines[0] == "🎮 <b>CS2</b> — latest results"
    assert len(lines) == 4
    assert lines[-1] == "<i>Source: PandaScore</i>"


def test_build_message_when_nothing_found():
    assert "No matches found" in matches.build_message("valorant", [], "upcoming")


def test_fetch_needs_a_token(monkeypatch):
    monkeypatch.delenv("PANDASCORE_TOKEN", raising=False)
    with pytest.raises(matches.ApiError):
        matches.fetch_matches("cs2")


def test_unknown_game_is_rejected():
    with pytest.raises(ValueError):
        matches.fetch_matches("chess", token="x")


class FakeResponse:
    def __init__(self, status, payload):
        self.status_code = status
        self._payload = payload

    def json(self):
        return self._payload


def test_fetch_calls_the_right_endpoint(monkeypatch):
    seen = {}

    def fake_get(url, params, headers, timeout):
        seen.update(url=url, params=params, auth=headers["Authorization"])
        return FakeResponse(200, load("past_matches.json"))

    monkeypatch.setattr(matches.requests, "get", fake_get)
    result = matches.fetch_matches("cs2", "past", count=2, token="secret")
    assert seen["url"] == "https://api.pandascore.co/csgo/matches/past"
    assert seen["params"] == {"per_page": 2, "sort": "-begin_at"}
    assert seen["auth"] == "Bearer secret"
    assert len(result) == 2


def test_api_error_status_raises(monkeypatch):
    monkeypatch.setattr(matches.requests, "get", lambda *a, **k: FakeResponse(401, {}))
    with pytest.raises(matches.ApiError):
        matches.fetch_matches("dota2", token="bad")


def test_digest_skips_quietly_without_secrets(monkeypatch, capsys):
    for name in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "PANDASCORE_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    assert digest.main() == 0
    assert "skipping" in capsys.readouterr().out
