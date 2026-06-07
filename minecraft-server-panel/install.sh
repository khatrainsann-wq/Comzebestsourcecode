#!/usr/bin/env bash
set -e
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"

if [ -x "$(command -v apt-get)" ]; then
  echo "Checking required packages..."
  sudo apt-get update -qq
  sudo apt-get install -y nodejs npm unzip >/dev/null
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js and npm are required. Please install them and run this script again." >&2
  exit 1
fi

echo "Installing Node dependencies..."
npm install --silent

mkdir -p config logs backups server/plugins
chmod -R 755 config logs backups server

if [ ! -f config/settings.json ]; then
  cp config/settings.example.json config/settings.json 2>/dev/null || true
fi

cat <<EOF

COMZE MINECRAFT SERVER PANEL installed successfully.

Next steps:
  1. Place your Minecraft server.jar in $APP_DIR/server
  2. Run $APP_DIR/start.sh

Startup command:
  cd "$APP_DIR" && ./start.sh
EOF
