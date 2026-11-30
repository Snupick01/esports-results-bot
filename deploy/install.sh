#!/usr/bin/env bash
# Install the bot as a service on a Debian/Ubuntu server, so it runs all the time and restarts by itself.
# Usage (from the repository folder):  bash deploy/install.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DIR="$(pwd)"
USER_NAME="$(whoami)"

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created $DIR/.env. Fill in your tokens and chat ID (nano .env), then run this script again."
  exit 1
fi

echo "Installing Python packages..."
python3 -m venv .venv
.venv/bin/pip install --quiet -r requirements.txt

echo "Creating the service (needs your sudo password)..."
sudo tee /etc/systemd/system/esports-bot.service > /dev/null <<UNIT
[Unit]
Description=Esports results Telegram bot
After=network-online.target
Wants=network-online.target

[Service]
User=$USER_NAME
WorkingDirectory=$DIR
ExecStart=$DIR/.venv/bin/python bot.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now esports-bot
echo "Done. The bot is running. Live log: journalctl -u esports-bot -f"
