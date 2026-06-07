# Comze Minecraft Server Panel

A professional management panel for operating a local Minecraft server environment. This project includes monitoring, server controls, file management, plugin handling, backups, and user security.

## Features

- Secure login, registration, and profile management
- Server start, stop, restart, kill, and auto-restart controls
- Live console view and command dispatch
- Resource monitoring for CPU, RAM, disk, and network
- File browser with upload, download, delete, edit, and folder creation
- Plugin manager with upload and removal operations
- Backup creation, restore, and downloadable archives
- Activity logs, audit logs, and role-aware security
- Responsive dark/light user interface

## Installation

```bash
cd minecraft-server-panel
chmod +x install.sh start.sh
./install.sh
```

## Run

```bash
./start.sh
```

Then open `http://localhost:3000` in your browser.

## Server Setup

Place your `server.jar` inside the `server/` directory and use the panel controls to manage the server.

## Directory Structure

- `index.html` - panel application shell
- `css/` - user interface styles
- `js/` - frontend application logic
- `assets/` - UI icons and branding
- `config/` - runtime configuration files
- `logs/` - activity and console logs
- `backups/` - stored server backups
- `server/` - local server installation area

## License

MIT License
