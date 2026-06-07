#!/usr/bin/env bash
set -e
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT_DIR"

function print_header() {
  cat <<EOF
====================
COMZE MINECRAFT SUITE

1. Minecraft Server Panel
2. Minecraft Launcher
EOF
}

function verify_environment() {
  echo "Verifying environment..."
  if [ -x "$(command -v apt-get)" ]; then
    sudo apt-get update -qq
    sudo apt-get install -y nodejs npm unzip >/dev/null
  fi
  if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "Node.js and npm are required. Please install them and run this script again." >&2
    exit 1
  fi
}

function run_install() {
  local project="$1"
  local target="$ROOT_DIR/$project"
  if [ ! -f "$target/install.sh" ]; then
    echo "Project install script not found: $project" >&2
    exit 1
  fi
  echo "\nInstalling $project..."
  "$target/install.sh"
  echo "\n$project installed successfully."
}

print_header
verify_environment
read -rp "Choose a project to install (1 or 2): " choice
case "$choice" in
  1) run_install "minecraft-server-panel" ;;
  2) run_install "minecraft-launcher" ;;
  *) echo "Invalid selection." >&2; exit 1 ;;
esac
