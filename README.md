# Esports Results Bot

A Telegram bot for **CS2, Dota 2 and Valorant**. It posts the result of every **tier-1 match** as soon as it finishes, answers commands with the latest results and upcoming matches (in Prague time), and can post a short daily digest. The alerts and the digest run on GitHub Actions, so no server has to stay on.

```
🎮 CS2 — latest results
✅ ALP 2 : 1 Beta Gaming — Sample League · Winter 2026 · Playoffs · BO3 · 28 Nov 18:00
⚠️ GAM vs DEL (forfeit) — Sample League · Group A · BO1 · 28 Nov 15:00
Source: PandaScore
```
*(Example output from the sample data in `tests/fixtures`. The teams are made up.)*

## Tier-1 match alerts

While the bot is running, it checks the latest finished CS2, Dota 2 and Valorant matches **every minute** and sends one message for each new result from a top-tier tournament:

```
🏁 CS2 — match finished
✅ ALP 2 : 0 BET — Sample League · Playoffs · BO3 · 30 Nov 20:40
Source: PandaScore
```

- "Tier 1" means PandaScore's **S-tier** tournaments. Set `NOTIFY_TIERS=s,a` to include A-tier events too.
- Each result is sent once: the bot remembers announced matches in a small state file, so restarts don't repeat them.
- Messages go to the chat in `TELEGRAM_CHAT_ID`: your private chat with the bot, a group it was added to, or a channel where it is an admin.
- One check costs 3 API requests, so a check every minute uses about 180 of PandaScore's free 1,000 requests an hour.
- To keep it running all the time, see [Run the bot on a server](docs/run-on-a-server.md) (a one-script install as a Linux service). Without a server, the `match alerts` GitHub workflow can do the same check on a schedule, but GitHub allows every 5 minutes at most and often starts scheduled runs late.

## Commands

| Command | What it does |
|---|---|
| `/cs2`, `/dota2`, `/valorant` | Last 5 finished matches, winner in bold |
| `/upcoming cs2` (or `dota2`, `valorant`) | Next 5 scheduled matches |
| `/all` | Latest results for all three games |
| `/help` | The list above |

## A personal bot

The bot only answers the chats you allow: `TELEGRAM_CHAT_ID` (your own chat) plus any ids in `ALLOWED_CHAT_IDS`. Anyone else who finds it gets "This is a private bot" and no data, and if someone adds it to a group or channel that isn't allowed, it leaves straight away. For a second lock, open @BotFather → `/mybots` → your bot → *Bot Settings* → *Allow Groups?* → *Turn groups off*.

## How it works

```
Telegram user ──/cs2──▶ bot.py ──▶ matches.py ──HTTPS──▶ PandaScore API
                           ◀── formatted message ◀──────┘

bot.py (every minute) ──▶ notify.py ──▶ matches.py ──▶ new tier-1 results ──▶ Telegram chat
GitHub Actions (every morning) ──▶ digest.py ──▶ matches.py ──▶ Telegram chat
```

- `matches.py` asks the [PandaScore](https://pandascore.co) API for past or upcoming matches, then turns each match into one line: teams, score, event, best-of and local time. It handles forfeits, draws, unknown opponents ("TBD") and API errors.
- `bot.py` is the Telegram side (python-telegram-bot). It answers commands, runs the alert check every minute and shows a friendly message if the data source is down.
- `deploy/install.sh` installs the bot as a service on a Linux server so it runs all the time.
- `notify.py` finds finished top-tier matches that haven't been announced yet, sends one message per match and remembers their ids. `bot.py` runs it every minute; `.github/workflows/match-alerts.yml` can run it by hand.
- `digest.py` sends one message with all three games and exits. `.github/workflows/daily-digest.yml` runs it every morning.
- `tests/` checks the formatting, the alert selection (tier, already sent, too old) and the API calls against made-up sample data, so the tests need no keys or internet. `.github/workflows/tests.yml` runs them on every push.

## Run it yourself

1. **Telegram bot token:** in Telegram, open @BotFather, send `/newbot`, follow the steps and copy the token.
2. **PandaScore token:** create a free account at pandascore.co and copy your API token from the dashboard. The free plan allows 1,000 requests an hour.
3. **Bot with live alerts (on your computer or a server):**
   ```
   pip install -r requirements.txt
   cp .env.example .env        # then put your two tokens in .env
   python bot.py
   ```
   Open your bot in Telegram and send `/cs2`. Commands and live alerts work while the script runs; to keep it running all the time, use the [server guide](docs/run-on-a-server.md).
4. **Daily digest (no computer needed):** in this repository go to *Settings → Secrets and variables → Actions* and add `TELEGRAM_BOT_TOKEN`, `PANDASCORE_TOKEN` and `TELEGRAM_CHAT_ID`. Then open *Actions → daily digest → Run workflow* to test it. To find a chat ID, send your bot a message (or add it to a group and write there) and open `https://api.telegram.org/bot<YOUR_TOKEN>/getUpdates`; group and channel ids start with a minus sign.

Tokens live only in `.env` (ignored by Git) or in GitHub secrets. Never commit them.

## How it was built

I designed the bot (what it should answer, how a result line should look, how errors are shown, which data source to use and how to keep the keys out of the code), then built it with Claude Code as my coding agent. The AI wrote most of the code; my part is the design, reviewing the changes and testing the bot in Telegram. I'm not a software developer. This project is how I work with AI tools: decide what's needed, steer the agent and verify the result.

## Data and terms

Match data comes from the PandaScore API, and every message shows "Source: PandaScore", as their terms require. This repository contains only code: no PandaScore data (the sample matches in `tests/fixtures` are made up).

The bot is meant for personal use: each person who wants it runs their own copy with their own free PandaScore token, and the alerts go to their own chat. It shows results only, not odds. A public bot or channel that serves many people would need PandaScore's permission, or a data source whose licence allows public sharing.

## Ideas for later

- `/subscribe` so any group can switch alerts on for itself (needs the bot running all the time on a server)
- `/team <name>` to follow one team
- Live scores for matches in progress (`/live`)
- A free Dota 2 fallback through the OpenDota API

## License

MIT
