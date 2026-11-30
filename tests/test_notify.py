"""Tests for the 'tier 1 match finished' alerts, using made-up sample matches."""
from datetime import datetime, timedelta, timezone

import matches
import notify

NOW = datetime(2026, 11, 30, 20, 0, tzinfo=timezone.utc)


def sample(match_id, tier="s", minutes_ago=20, status="finished"):
    end = (NOW - timedelta(minutes=minutes_ago)).isoformat().replace("+00:00", "Z")
    return {
        "id": match_id, "status": status, "begin_at": end, "end_at": end, "number_of_games": 3,
        "winner_id": 1,
        "opponents": [{"opponent": {"id": 1, "acronym": "ALP"}}, {"opponent": {"id": 2, "acronym": "BET"}}],
        "results": [{"team_id": 1, "score": 2}, {"team_id": 2, "score": 0}],
        "league": {"name": "Sample League"}, "tournament": {"name": "Playoffs", "tier": tier},
    }


def test_only_new_top_tier_finished_matches_are_picked():
    found = [sample(1), sample(2, tier="b"), sample(3, status="running"), sample(4)]
    picked = notify.select_new(found, sent={4}, tiers={"s"}, now=NOW, first_run=False)
    assert [m["id"] for m in picked] == [1]


def test_old_results_are_ignored_and_first_run_is_stricter():
    found = [sample(1, minutes_ago=60 * 5), sample(2, minutes_ago=30)]
    assert [m["id"] for m in notify.select_new(found, set(), {"s"}, NOW, first_run=False)] == [1, 2]
    assert [m["id"] for m in notify.select_new(found, set(), {"s"}, NOW, first_run=True)] == [2]


def test_a_tier_can_be_switched_on():
    found = [sample(1, tier="a")]
    assert notify.select_new(found, set(), {"s"}, NOW, False) == []
    assert len(notify.select_new(found, set(), {"s", "a"}, NOW, False)) == 1


def test_alert_message():
    text = matches.format_alert("dota2", sample(1))
    assert text.splitlines()[0] == "🏁 <b>Dota 2</b> — match finished"
    assert "<b>ALP</b> 2 : 0 BET" in text
    assert text.endswith("<i>Source: PandaScore</i>")


def test_state_file_round_trip(tmp_path):
    path = tmp_path / "state" / "sent.json"
    assert notify.load_state(path) is None
    notify.save_state(path, list(range(600)))
    assert notify.load_state(path) == list(range(100, 600))  # keeps the last 500


def test_full_run_sends_once_and_remembers(monkeypatch, tmp_path):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "t")
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "c")
    monkeypatch.setenv("PANDASCORE_TOKEN", "p")
    monkeypatch.setenv("STATE_FILE", str(tmp_path / "sent.json"))
    monkeypatch.setattr(matches, "now_utc", lambda: NOW)
    monkeypatch.setattr(matches, "fetch_matches",
                        lambda game, kind, count: [sample(10 if game == "cs2" else 20, tier="s" if game == "cs2" else "c")])
    sent_texts = []
    monkeypatch.setattr(notify, "send", lambda token, chat, text: sent_texts.append(text) or True)

    notify.save_state(tmp_path / "sent.json", [])   # not the first run
    assert notify.main() == 0
    assert len(sent_texts) == 1 and "CS2" in sent_texts[0]
    assert notify.main() == 0                        # second run: nothing new
    assert len(sent_texts) == 1


def test_skips_quietly_without_secrets(monkeypatch, capsys):
    for name in ("TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "PANDASCORE_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    assert notify.main() == 0
    assert "skipping" in capsys.readouterr().out


def test_bot_schedules_the_alert_check_when_a_chat_is_set(monkeypatch):
    import bot
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "-1001234")
    monkeypatch.setenv("CHECK_EVERY_SECONDS", "5")   # too low: raised to the 30-second minimum
    app = bot.build_app("123456:TEST")
    jobs = app.job_queue.jobs()
    assert [j.name for j in jobs] == ["tier1-alerts"]
    assert jobs[0].trigger.interval.total_seconds() == 30


def test_bot_without_chat_id_has_no_alert_job(monkeypatch):
    import bot
    monkeypatch.delenv("TELEGRAM_CHAT_ID", raising=False)
    assert bot.build_app("123456:TEST").job_queue.jobs() == ()


def test_only_allowed_chats_are_served(monkeypatch):
    import bot
    monkeypatch.setenv("TELEGRAM_CHAT_ID", "111")
    monkeypatch.setenv("ALLOWED_CHAT_IDS", "222, -100333, nonsense")
    assert bot.allowed_chat_ids() == {111, 222, -100333}
    monkeypatch.delenv("TELEGRAM_CHAT_ID")
    monkeypatch.delenv("ALLOWED_CHAT_IDS")
    assert bot.allowed_chat_ids() == set()


def test_bot_leaves_groups_it_was_not_invited_to():
    import bot
    assert bot.should_leave("supergroup", -100999, {111}) is True
    assert bot.should_leave("channel", -100999, {111}) is True
    assert bot.should_leave("group", -100999, {111, -100999}) is False
    assert bot.should_leave("private", 555, {111}) is False
