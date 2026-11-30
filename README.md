# Esports Results Bot

A personal Telegram bot that tells you **the moment a top-tier esports match finishes**, for the games you choose: CS2, Dota 2, League of Legends, Valorant and 10 more. It runs on **Cloudflare Workers** (free plan), so nothing has to run on your own computer.

```
🏁 CS2 · MATCH FINISHED

🏆 Alpha Esports   2 : 1   Beta Gaming

Sample League Winter 2026
Playoffs · BO3 · S-tier
🕒 Mon 30 Nov · 20:40

Source: PandaScore                         [ HLTV results ]
```
*(Example from the made-up sample data in `test/fixtures.js`. Real alerts come with the winning team's logo.)*

## What it does

- **Alerts:** every minute it checks the games you follow and sends one message per finished top-tier match, with the winner's logo and a link (HLTV for CS2, Liquipedia for Dota 2, LoL and Valorant).
- **Your choice of games:** `/games` opens buttons to switch each game on or off, to include A-tier events as well as S-tier, and to turn the daily recap on or off.
- **On demand:** `/results cs2`, `/upcoming lol`, or the shortcuts `/cs2` `/dota2` `/lol` `/valorant`.
- **Your time zone:** `/timezone` (or the button in `/games`) shows every time in your zone, e.g. CET, BST or EST. Telegram doesn't tell bots a user's time zone, so you pick it once; the default is Prague (CET).
- **Daily recap:** at 09:00 in your time zone, a summary of yesterday's top-tier results for your games.

Games: CS2, Dota 2, League of Legends, Valorant, Overwatch 2, Rainbow Six Siege, Rocket League, Call of Duty, PUBG, EA Sports FC, StarCraft II, Mobile Legends, LoL: Wild Rift, Honor of Kings.

"Top tier" means tournaments PandaScore rates **S** (and **A** if you switch it on).

## How it works

```
Telegram ── command / button ──▶ Cloudflare Worker (/telegram webhook) ──▶ PandaScore API
                                        │
Cloudflare cron (every minute) ─────────┤──▶ new top-tier results? ──▶ Telegram message + logo
                                        └──▶ 09:00 in a chat's time zone? ──▶ yesterday's results ──▶ recap
                                        │
                                 D1 database (SQLite): chats + their settings, announced results
```

- `src/alerts.js` picks finished S/A-tier matches from the last 3 hours and records each one in the database first (`ON CONFLICT DO NOTHING`), so a result is never sent twice.
- It checks at most 11 games a minute (660 API requests an hour, under PandaScore's free 1,000). If more games are followed, it rotates through them.
- `src/commands.js` handles commands and the settings buttons; `src/db.js` holds the SQL; `migrations/` defines the tables.
- `test/` runs the real SQL against Node's built-in SQLite and fakes the two APIs, so the tests need no keys or internet.
- `.github/workflows/deploy.yml` runs the tests on every push and, once Cloudflare is connected, creates the database, updates its tables, deploys the Worker, uploads the secrets and connects the Telegram webhook.

## A personal bot

The bot only serves the chat ids in `ALLOWED_CHAT_IDS`. Anyone else gets "This is a private bot" and no data, and it leaves any group or channel it's added to without permission. For a second lock, open @BotFather → `/mybots` → your bot → *Bot Settings* → *Allow Groups?* → *Turn groups off*.

## Set it up (about 15 minutes, all free)

1. **Telegram:** create a bot with @BotFather (`/newbot`) and keep the token. Get your chat id from @userinfobot.
2. **PandaScore:** create a free account at pandascore.co and copy your API token.
3. **Cloudflare:** create a free account, open *Workers & Pages* once (choose your workers.dev subdomain if asked), then:
   - copy your **Account ID** (shown on the Workers & Pages overview page);
   - create an **API token**: *My Profile → API Tokens → Create Token → "Edit Cloudflare Workers"* template, then *Add more* → *Account · D1 · Edit*, and create it.
4. **GitHub:** in this repository, *Settings → Secrets and variables → Actions*, add these secrets:

   | Secret | Value |
   |---|---|
   | `TELEGRAM_BOT_TOKEN` | from @BotFather |
   | `PANDASCORE_TOKEN` | from PandaScore |
   | `TELEGRAM_CHAT_ID` | your chat id (or `ALLOWED_CHAT_IDS` with several ids, comma-separated) |
   | `CLOUDFLARE_API_TOKEN` | the Cloudflare API token |
   | `CLOUDFLARE_ACCOUNT_ID` | the Cloudflare account id |

5. **Deploy:** *Actions → test and deploy → Run workflow*. When it's green, send `/start` to your bot.

Run the tests locally with `npm ci && npm test`.

## How it was built

I designed the bot (what it should do, which games and tiers, how a result should look, how to keep it personal and inside the data provider's terms, where to host it for free) and built it with Claude Code as my coding agent. The AI wrote most of the code; my part is the design, reviewing the changes and testing the bot in Telegram. I'm not a software developer. This project is how I work with AI tools: decide what's needed, steer the agent and check the result.

## Data and terms

Match data comes from the PandaScore API and every message says "Source: PandaScore", as their terms require. The bot is for personal use: each person who wants it runs their own copy with their own free PandaScore token. It shows results only, not odds. HLTV has no public API and doesn't allow copying its content, so the bot links to HLTV instead of using its images. This repository contains code only; the sample matches in the tests are made up.

## License

MIT
