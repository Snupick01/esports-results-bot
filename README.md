# 🎮 Esports Results Bot

[![test and deploy](https://github.com/Snupick01/esports-results-bot/actions/workflows/deploy.yml/badge.svg)](https://github.com/Snupick01/esports-results-bot/actions/workflows/deploy.yml)
![Cloudflare Workers](https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

A personal Telegram bot that tells you **the moment a top-tier esports match finishes** — for the games you choose, in your own time zone. It runs 24/7 in the cloud on free plans, with no server to look after.

> **In short:** I wanted live results for the tournaments I follow (CS2 Majors, Dota 2, LoL Worlds…) without checking five websites. So I specified a bot, built it with an AI coding agent, put it on free cloud infrastructure and set up automatic tests and deployment.

---

## What it does

| | |
|---|---|
| 🏁 **Live alerts** | Checks every minute. When an S-tier match in your games finishes, you get the result with the winner's logo (plus an HLTV or Liquipedia link for CS2, Dota 2, LoL and Valorant). Each result is sent once. |
| 🎛️ **Your choice** | `/games` opens buttons: switch any of **14 games** on or off, include A-tier events, turn the daily recap on or off, pick your time zone. |
| 📅 **On demand** | `/results cs2`, `/upcoming lol` or the shortcuts `/cs2` `/dota2` `/lol` `/valorant`. Lists are grouped by tournament and day. |
| 🕒 **Your time zone** | Every time is shown in the zone you choose (CET, GMT, EST…). |
| ☀️ **Daily recap** | At 09:00 your time: the top-tier results of the last 24 hours for your games. |
| 🔒 **Personal** | Gives results only to the chats you allow (anyone else gets a one-line "private bot" reply) and leaves any group it's added to uninvited. |

**Games:** CS2 · Dota 2 · League of Legends · Valorant · Overwatch 2 · Rainbow Six Siege · Rocket League · Call of Duty · PUBG · EA Sports FC · StarCraft II · Mobile Legends · LoL: Wild Rift · Honor of Kings

### Example messages

```
🏁 CS2 · MATCH FINISHED

🏆 Alpha Esports   2 : 1   Beta Gaming

Sample League Winter 2026
Playoffs · BO3 · S-tier
🕒 Mon 30 Nov · 20:40 CET
                                              [ HLTV results ]
```

```
🎮 CS2 — UPCOMING

🏆 Sample League Winter 2026
Playoffs · BO3 · S-tier

📅 Tue 1 Dec
07:00  Alpha Esports  vs  Beta Gaming
09:30  Gamma Squad  vs  Delta Five

Times in CET · Source: PandaScore
```
*(Made-up example teams.)*

---

## How it works

```mermaid
flowchart LR
    U([Telegram user]) -- "/games, /results, buttons" --> W
    C[[Cloudflare cron<br/>every minute]] --> W
    subgraph Cloudflare [Cloudflare Workers · free plan]
      W[Worker<br/>src/index.js] <--> DB[(D1 database<br/>SQLite)]
    end
    W -- "latest matches" --> P[(PandaScore API)]
    W -- "alerts, lists, recap" --> U
    G[GitHub Actions] -- "test → deploy" --> Cloudflare
```

1. **Every minute** a cron trigger asks PandaScore for the latest finished matches of the games people follow, keeps the S/A-tier ones, records each in the database, and sends alerts.
2. **Commands and buttons** reach the Worker through a Telegram webhook (checked with a secret token).
3. **The database** stores each chat's settings (games, tiers, time zone, recap) and every announced result.
4. **On every push to `main`**, GitHub Actions runs the tests and, if they pass, creates or updates the database, deploys the Worker, uploads the secrets and connects Telegram. Pull requests only run the tests and never see the secrets.

## Key design decisions

| Question | Decision | Why |
|---|---|---|
| Where should it run? | Cloudflare Workers + D1 | Free, always on, can run every minute. Commands get instant replies. Nothing to run on my PC. |
| Where does the data come from? | PandaScore's official API | Reliable and allowed. HLTV has no public API and doesn't allow scraping, so the bot links to HLTV instead of copying it. |
| How to never send a result twice? | Record the match in the database *before* sending (`ON CONFLICT DO NOTHING`) | Even if two checks overlap, only the first one "claims" the match. |
| How to stay within the free API limit? | At most 11 games per minute, rotating if more are followed | 660 requests an hour, under PandaScore's 1,000. |
| How to stay within Cloudflare's free limits? | One database read per minute for results already sent; at most 12 alerts and 8 recap messages per run, the rest a minute later | The free plan allows 50 outbound requests and 50 database queries per run. |
| What about a burst of old results after a deploy? | Results older than an hour are recorded for the recap, not sent as alerts | Nobody wants 20 messages about yesterday. |
| Public or personal bot? | Personal, with an allow-list | PandaScore's free plan doesn't allow passing data on to third parties. Anyone can run their own copy. |
| Time zones? | Each user picks one | Telegram doesn't share a user's time zone with bots. |

## Security

- Tokens live only in GitHub Secrets and Cloudflare Worker secrets; nothing secret is in the code or the logs.
- Telegram's webhook calls are checked against a random secret that changes on every deploy.
- Only allowed chat ids get data; every database query uses bound parameters; anything echoed back to Telegram is HTML-escaped.
- The deploy workflow has a read-only GitHub token, gives the Cloudflare token only to the steps that need it, never runs two deploys at once, and keeps the bot's address out of the public logs.

## Tech

JavaScript (Cloudflare Workers) · Cloudflare D1 (SQLite) · Telegram Bot API (webhook, inline keyboards) · PandaScore REST API · GitHub Actions (CI/CD) · Vitest

```
src/          the bot: commands, alerts, formatting, database queries, time zones
migrations/   database tables (SQL)
test/         30 tests; the real SQL runs on Node's built-in SQLite, the APIs are faked
scripts/      creates the D1 database on the first deploy
.github/      test-and-deploy workflow
```

---

## Run your own copy (about 15 minutes, all free)

1. **Telegram:** create a bot with @BotFather (`/newbot`), keep the token. Get your chat id from @userinfobot.
2. **PandaScore:** create a free account at pandascore.co and copy your API token.
3. **Cloudflare:** create a free account and open *Compute → Workers & Pages* once (pick a workers.dev subdomain if asked). Copy your **Account ID** (it's in the dashboard URL) and create an **API token** with the *Edit Cloudflare Workers* template plus *Account · D1 · Edit*.
4. **GitHub:** fork this repository, turn on Actions in your fork's *Actions* tab, and add these secrets under *Settings → Secrets and variables → Actions*:

   | Secret | Value |
   |---|---|
   | `TELEGRAM_BOT_TOKEN` | from @BotFather |
   | `PANDASCORE_TOKEN` | from PandaScore |
   | `TELEGRAM_CHAT_ID` | your chat id (or `ALLOWED_CHAT_IDS`: several ids, comma-separated) |
   | `CLOUDFLARE_API_TOKEN` | the Cloudflare API token |
   | `CLOUDFLARE_ACCOUNT_ID` | the Cloudflare account id |

5. **Deploy:** *Actions → test and deploy → Run workflow*. When it's green, send `/start` to your bot.

Tests locally: `npm ci && npm test`

---

## How it was built

I designed the bot — what it should do, which games and tiers count, how a message should look, how to keep it within the data provider's terms, and where to host it for free — and built it with **Claude Code** as my coding agent. The AI wrote most of the code; my part was the specification, choosing between the options it proposed, setting up the accounts and secrets, and testing the bot in Telegram and asking for changes until the messages were easy to read. I'm not a software developer: this project shows how I work with AI tools — decide what's needed, steer the agent, and check the result.

## Data and terms

Match data © PandaScore; every message credits "Source: PandaScore", as their terms require. For personal use: results only, no odds. This repository contains code only — the sample matches in the tests are made up.

## License

MIT
