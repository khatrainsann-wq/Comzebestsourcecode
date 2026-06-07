#!/usr/bin/env bash
set -e
APP_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$APP_DIR"

if [ -x "$(command -v apt-get)" ]; then
  echo "Checking dependencies..."
  sudo apt-get update -qq
  sudo apt-get install -y nodejs npm unzip openjdk-17-jre-headless >/dev/null
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js and npm are required. Please install them and run this script again." >&2
  exit 1
fi

if ! command -v java >/dev/null 2>&1; then
  echo "Java not found in PATH. Please install Java and run this script again." >&2
  exit 1
fi

echo "Installing Node dependencies..."
npm install --silent

mkdir -p config downloads/versions downloads/mods downloads/resourcepacks downloads/shaders downloads/assets logs temp
chmod -R 755 config downloads logs temp

cat <<EOF

COMZE MINECRAFT LAUNCHER installed successfully.

Next steps:
  1. Run $APP_DIR/start.sh
  2. Open http://localhost:4000

Startup command:
  cd "$APP_DIR" && ./start.sh
EOF
