# Run the bot all the time on a Debian server

The live tier-1 alerts (a check every minute) and the `/cs2`-style commands work while `bot.py` is running. On a home server it can run all the time and restart by itself after a reboot or an error.

## One-time setup

On the server, open a terminal (or connect to it with `ssh your-user@server-address`) and run:

```
sudo apt update && sudo apt install -y git python3-venv
git clone https://github.com/Snupick01/esports-results-bot.git
cd esports-results-bot
bash deploy/install.sh
```

The first run creates a `.env` file and stops. Open it with `nano .env`, fill in the values (save with Ctrl+O, Enter, then exit with Ctrl+X), and run `bash deploy/install.sh` again:

| Setting | What to put |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Token from @BotFather |
| `PANDASCORE_TOKEN` | Token from your PandaScore dashboard |
| `TELEGRAM_CHAT_ID` | Your own chat ID: alerts go here, and only this chat can use the bot |
| `ALLOWED_CHAT_IDS` | Optional: other chat IDs allowed to use the bot, comma-separated |
| `CHECK_EVERY_SECONDS` | How often to check (60 by default, 30 at least) |
| `NOTIFY_TIERS` | `s` for S-tier only, `s,a` to add A-tier events |

The second run installs the Python packages and starts the bot as a service called `esports-bot`.

## Everyday commands

| To… | Run |
|---|---|
| See what the bot is doing | `journalctl -u esports-bot -f` (Ctrl+C to leave) |
| Restart it | `sudo systemctl restart esports-bot` |
| Stop it | `sudo systemctl stop esports-bot` |
| Get the newest version | `git pull && sudo systemctl restart esports-bot` |

## Notes

- One check costs 3 PandaScore requests (one per game), so checking every minute uses about 180 of the free 1,000 requests an hour.
- An alert arrives within about a minute of PandaScore marking the match as finished. PandaScore itself can take a few minutes to update after the last map.
- The bot remembers announced matches in `.state/sent_matches.json`, so a restart doesn't repeat them.
- If you use the server, keep the GitHub "match alerts" workflow on manual, or results are sent twice.
