# Comze Minecraft Launcher

A production-ready local Minecraft launcher for version management, profiles, mods, resource packs, and server browsing.

## Features

- Offline account sign-in and account management
- Profile manager with multiple launch profiles
- Version installer using official Minecraft manifests
- Mod, resource pack, shader, and asset file management
- Java path selection and RAM allocation
- Launch progress tracking, crash capture, and activity logs
- Server favorites, news, and recent session history
- Dark mode / light mode theme support

## Installation

```bash
cd minecraft-launcher
chmod +x install.sh start.sh
./install.sh
```

## Run

```bash
./start.sh
```

Then open `http://localhost:4000`.

## Notes

- A valid Minecraft version install requires a client jar from the official manifest.
- Use the launcher UI to install versions, create profiles, and upload mods.

## Directory Structure

- `launcher.html` - frontend application shell
- `css/` - styles
- `js/` - user interface logic
- `assets/` - icons and branding
- `config/` - runtime configuration and storage files
- `downloads/` - cached versions, mods, and packs
- `logs/` - activity and crash logs

## License

MIT License
