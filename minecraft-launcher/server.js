const express = require('express');
const session = require('express-session');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const multer = require('multer');
const helmet = require('helmet');
const cors = require('cors');
const AdmZip = require('adm-zip');
const bcrypt = require('bcryptjs');

const root = path.resolve(__dirname);
const configPath = path.join(root, 'config', 'settings.json');
const accountsPath = path.join(root, 'config', 'accounts.json');
const profilesPath = path.join(root, 'config', 'profiles.json');
const newsPath = path.join(root, 'config', 'news.json');
const logsDir = path.join(root, 'logs');
const downloadsDir = path.join(root, 'downloads');
const versionDir = path.join(downloadsDir, 'versions');
const modsDir = path.join(downloadsDir, 'mods');
const resourcePacksDir = path.join(downloadsDir, 'resourcepacks');
const shaderPacksDir = path.join(downloadsDir, 'shaders');
const assetsDir = path.join(downloadsDir, 'assets');
const activityLog = path.join(logsDir, 'activity.log');
const crashLog = path.join(logsDir, 'crash.log');

const settings = fs.readJsonSync(configPath);
const app = express();
let launchProcess = null;
let latestLaunchStatus = { state: 'idle', progress: 0, message: 'Ready' };

const upload = multer({ dest: path.join(root, 'temp') });

app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: settings.secret,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }
}));

app.use('/css', express.static(path.join(root, 'css')));
app.use('/js', express.static(path.join(root, 'js')));
app.use('/assets', express.static(path.join(root, 'assets')));

function logEvent(entry) {
  const line = `[${new Date().toISOString()}] ${entry}\n`;
  fs.appendFileSync(activityLog, line);
}

function ensureDirectories() {
  fs.ensureDirSync(logsDir);
  fs.ensureDirSync(downloadsDir);
  fs.ensureDirSync(versionDir);
  fs.ensureDirSync(modsDir);
  fs.ensureDirSync(resourcePacksDir);
  fs.ensureDirSync(shaderPacksDir);
  fs.ensureDirSync(assetsDir);
  fs.ensureDirSync(path.join(root, 'temp'));
}

function getAccounts() {
  return fs.readJsonSync(accountsPath, { throws: false }) || [];
}

function saveAccounts(accounts) {
  fs.writeJsonSync(accountsPath, accounts, { spaces: 2 });
}

function getProfiles() {
  return fs.readJsonSync(profilesPath, { throws: false }) || [];
}

function saveProfiles(profiles) {
  fs.writeJsonSync(profilesPath, profiles, { spaces: 2 });
}

function getStorageList() {
  return [
    { key: 'mods', files: fs.readdirSync(modsDir) },
    { key: 'resourcepacks', files: fs.readdirSync(resourcePacksDir) },
    { key: 'shaders', files: fs.readdirSync(shaderPacksDir) },
    { key: 'assets', files: fs.readdirSync(assetsDir) }
  ];
}

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'Authentication required' });
}

function getInstalledVersions() {
  return fs.readdirSync(versionDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function getOsClassifier() {
  if (process.platform === 'win32') return 'windows';
  if (process.platform === 'darwin') return 'osx';
  return 'linux';
}

function isLibraryAllowed(library) {
  if (!library.rules) return true;
  let allowed = true;
  for (const rule of library.rules) {
    let applies = true;
    if (rule.os) {
      const osName = getOsClassifier();
      applies = rule.os.name === osName || rule.os.name === process.platform;
    }
    if (!applies) continue;
    allowed = rule.action === 'allow';
  }
  return allowed;
}

async function downloadLibraryFiles(library, librariesPath) {
  if (!isLibraryAllowed(library)) return [];
  if (library.downloads?.artifact) {
    const artifactPath = path.join(librariesPath, library.downloads.artifact.path);
    fs.ensureDirSync(path.dirname(artifactPath));
    await downloadFile(library.downloads.artifact.url, artifactPath);
  }
  if (library.natives && library.downloads?.classifiers) {
    const classifier = library.natives[getOsClassifier()];
    const classifierEntry = library.downloads.classifiers[classifier];
    if (classifierEntry) {
      const nativePath = path.join(librariesPath, classifierEntry.path);
      fs.ensureDirSync(path.dirname(nativePath));
      await downloadFile(classifierEntry.url, nativePath);
      return [nativePath];
    }
  }
  return [];
}

async function downloadAssets(versionPath, assetIndex) {
  const assetBase = path.join(versionPath, 'assets');
  fs.ensureDirSync(path.join(assetBase, 'objects'));
  await fs.writeJson(path.join(versionPath, 'assetIndex.json'), assetIndex, { spaces: 2 });
  const objectEntries = Object.entries(assetIndex.objects || {});
  for (let i = 0; i < objectEntries.length; i += 1) {
    const [name, object] = objectEntries[i];
    const hash = object.hash;
    const sub = hash.slice(0, 2);
    const assetDestination = path.join(assetBase, 'objects', sub, hash);
    if (fs.existsSync(assetDestination)) continue;
    fs.ensureDirSync(path.dirname(assetDestination));
    const assetUrl = `https://resources.download.minecraft.net/${sub}/${hash}`;
    await downloadFile(assetUrl, assetDestination);
  }
}

function extractNatives(natives, versionPath) {
  const nativesDir = path.join(versionPath, 'natives');
  fs.ensureDirSync(nativesDir);
  for (const artifact of natives) {
    if (!fs.existsSync(artifact)) continue;
    const zip = new AdmZip(artifact);
    zip.extractAllTo(nativesDir, true);
  }
  return nativesDir;
}

function buildLaunchClasspath(versionPath, metadata) {
  const classpath = [];
  const librariesPath = path.join(versionPath, 'libraries');
  for (const library of metadata.libraries || []) {
    if (!isLibraryAllowed(library)) continue;
    if (library.downloads?.artifact) {
      const artifactPath = path.join(librariesPath, library.downloads.artifact.path);
      if (fs.existsSync(artifactPath)) classpath.push(artifactPath);
    }
  }
  const clientJar = path.join(versionPath, 'client.jar');
  if (fs.existsSync(clientJar)) classpath.push(clientJar);
  return classpath.join(path.delimiter);
}

function substituteLaunchArguments(arg, values) {
  return arg.replace(/\$\{([a-zA-Z0-9_]+)\}/g, (_, token) => values[token] ?? ``);
}

async function downloadVersionContents(versionId, versionPath) {
  const metadata = await fetchVersionMetadata(versionId);
  fs.ensureDirSync(versionPath);
  await fs.writeJson(path.join(versionPath, 'version.json'), metadata, { spaces: 2 });
  await downloadFile(metadata.downloads.client.url, path.join(versionPath, 'client.jar'));

  const librariesPath = path.join(versionPath, 'libraries');
  const downloadedNatives = [];
  for (const library of metadata.libraries || []) {
    const downloaded = await downloadLibraryFiles(library, librariesPath);
    downloadedNatives.push(...downloaded.filter((item) => item.endsWith('.jar')));
  }

  const assetIndex = await fetch(metadata.assetIndex.url).then((res) => res.json());
  await downloadAssets(versionPath, assetIndex);
  extractNatives(downloadedNatives, versionPath);

  return metadata;
}

async function fetchVersionManifest() {
  const manifestUrl = 'https://launchermeta.mojang.com/mc/game/version_manifest_v2.json';
  const response = await fetch(manifestUrl);
  return response.json();
}

async function fetchVersionMetadata(versionId) {
  const manifest = await fetchVersionManifest();
  const entry = manifest.versions.find((item) => item.id === versionId);
  if (!entry) throw new Error('Unknown version');
  const response = await fetch(entry.url);
  return response.json();
}

async function downloadFile(url, destination) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed: ${res.statusText}`);
  const stream = fs.createWriteStream(destination);
  await new Promise((resolve, reject) => {
    res.body.pipe(stream);
    res.body.on('error', reject);
    stream.on('finish', resolve);
  });
}

ensureDirectories();

app.post('/api/auth/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });
  const accounts = getAccounts();
  if (accounts.some((user) => user.username === username)) return res.status(409).json({ error: 'User exists' });
  const passwordHash = bcrypt.hashSync(password, 10);
  accounts.push({ username, passwordHash, type: 'offline', createdAt: new Date().toISOString() });
  saveAccounts(accounts);
  logEvent(`Account created: ${username}`);
  res.json({ success: true });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const accounts = getAccounts();
  const user = accounts.find((account) => account.username === username);
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) return res.status(401).json({ error: 'Invalid credentials' });
  req.session.user = { username };
  logEvent(`User logged in: ${username}`);
  res.json({ user: req.session.user });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  logEvent(`User logged out: ${req.session.user.username}`);
  req.session.destroy(() => res.json({ success: true }));
});

app.get('/api/accounts', requireAuth, (req, res) => {
  res.json({ accounts: getAccounts().map(({ username, type, createdAt }) => ({ username, type, createdAt })) });
});

app.delete('/api/accounts/:username', requireAuth, (req, res) => {
  const accounts = getAccounts().filter((item) => item.username !== req.params.username);
  saveAccounts(accounts);
  logEvent(`Account deleted: ${req.params.username}`);
  res.json({ success: true });
});

app.get('/api/profiles', requireAuth, (req, res) => {
  res.json({ profiles: getProfiles() });
});

app.post('/api/profiles', requireAuth, (req, res) => {
  const profiles = getProfiles();
  const id = `profile-${Date.now()}`;
  const profile = { id, name: req.body.name || 'New Profile', version: '1.20.4', ramMb: 2048, javaPath: settings.javaPath, modsEnabled: true, resourcePacksEnabled: true, shaderPacksEnabled: false, favoriteServers: [], createdAt: new Date().toISOString() };
  profiles.push(profile);
  saveProfiles(profiles);
  logEvent(`Profile created: ${profile.name}`);
  res.json({ profile });
});

app.put('/api/profiles/:id', requireAuth, (req, res) => {
  const profiles = getProfiles();
  const index = profiles.findIndex((item) => item.id === req.params.id);
  if (index < 0) return res.status(404).json({ error: 'Profile not found' });
  profiles[index] = { ...profiles[index], ...req.body };
  saveProfiles(profiles);
  logEvent(`Profile updated: ${profiles[index].name}`);
  res.json({ profile: profiles[index] });
});

app.delete('/api/profiles/:id', requireAuth, (req, res) => {
  const profiles = getProfiles().filter((item) => item.id !== req.params.id);
  saveProfiles(profiles);
  logEvent(`Profile removed: ${req.params.id}`);
  res.json({ success: true });
});

app.get('/api/launcher/info', requireAuth, async (req, res) => {
  const manifest = await fetchVersionManifest().catch(() => null);
  const versionOptions = manifest ? manifest.versions.slice(-12).reverse().map(({ id, releaseTime }) => ({ id, releaseTime })) : [];
  res.json({ settings, versions: getInstalledVersions(), versionOptions, profiles: getProfiles(), news: fs.readJsonSync(newsPath), storage: getStorageList() });
});

app.get('/api/versions', requireAuth, (req, res) => {
  res.json({ versions: getInstalledVersions() });
});

app.post('/api/versions/install', requireAuth, async (req, res) => {
  const { versionId } = req.body;
  if (!versionId) return res.status(400).json({ error: 'Version id is required' });
  const versionPath = path.join(versionDir, versionId);
  try {
    latestLaunchStatus = { state: 'downloading', progress: 5, message: `Preparing installation for ${versionId}` };
    const metadata = await downloadVersionContents(versionId, versionPath);
    latestLaunchStatus = { state: 'installed', progress: 100, message: `${versionId} installed` };
    logEvent(`Version installed: ${versionId}`);
    res.json({ success: true, versionId, metadata });
  } catch (error) {
    latestLaunchStatus = { state: 'error', progress: 0, message: error.message };
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/versions/remove', requireAuth, (req, res) => {
  const { versionId } = req.body;
  if (!versionId) return res.status(400).json({ error: 'Version id is required' });
  fs.removeSync(path.join(versionDir, versionId));
  logEvent(`Version removed: ${versionId}`);
  res.json({ success: true });
});

app.get('/api/storage/list', requireAuth, (req, res) => {
  const folders = [
    { key: 'mods', path: modsDir },
    { key: 'resourcepacks', path: resourcePacksDir },
    { key: 'shaders', path: shaderPacksDir },
    { key: 'assets', path: assetsDir }
  ];
  const result = folders.map(({ key, path: folderPath }) => ({ key, files: fs.readdirSync(folderPath) }));
  res.json({ storage: result });
});

app.post('/api/storage/upload', requireAuth, upload.single('file'), async (req, res) => {
  const { type } = req.body;
  if (!['mods', 'resourcepacks', 'shaders', 'assets'].includes(type)) return res.status(400).json({ error: 'Invalid storage type' });
  const dest = path.join(downloadsDir, type, req.file.originalname);
  await fs.move(req.file.path, dest, { overwrite: true });
  logEvent(`Uploaded file to ${type}: ${req.file.originalname}`);
  res.json({ success: true });
});

app.post('/api/storage/remove', requireAuth, (req, res) => {
  const { type, name } = req.body;
  if (!name || !['mods', 'resourcepacks', 'shaders', 'assets'].includes(type)) return res.status(400).json({ error: 'Invalid request' });
  fs.removeSync(path.join(downloadsDir, type, name));
  logEvent(`Removed ${type} item: ${name}`);
  res.json({ success: true });
});

app.post('/api/settings', requireAuth, (req, res) => {
  const current = fs.readJsonSync(configPath);
  const updated = { ...current, ...req.body };
  fs.writeJsonSync(configPath, updated, { spaces: 2 });
  logEvent('Settings updated');
  res.json({ success: true, settings: updated });
});

app.post('/api/launch', requireAuth, async (req, res) => {
  const { profileId, versionId } = req.body;
  const profiles = getProfiles();
  const profile = profiles.find((item) => item.id === profileId);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  const selectedVersion = versionId || profile.version;
  const versionPath = path.join(versionDir, selectedVersion);
  const versionJsonPath = path.join(versionPath, 'version.json');
  if (!fs.existsSync(versionJsonPath)) return res.status(404).json({ error: 'Version metadata not installed' });
  const metadata = fs.readJsonSync(versionJsonPath);
  const jarPath = path.join(versionPath, 'client.jar');
  if (!fs.existsSync(jarPath)) return res.status(404).json({ error: 'Version client.jar missing' });
  if (launchProcess) return res.status(400).json({ error: 'Another game session is active' });

  const gameDir = path.join(versionPath, 'game');
  const assetsDir = path.join(versionPath, 'assets');
  const nativesDir = path.join(versionPath, 'natives');
  fs.ensureDirSync(gameDir);

  const username = req.session.user.username || 'Player';
  const assetIndex = metadata.assetIndex?.id || metadata.assetIndex?.name || selectedVersion;
  const classpath = buildLaunchClasspath(versionPath, metadata);
  const javaPath = profile.javaPath || settings.javaPath || 'java';
  const launchArgs = [
    `-Xmx${profile.ramMb}M`,
    `-Djava.library.path=${nativesDir}`,
    '-cp', classpath,
    metadata.mainClass || 'net.minecraft.client.main.Main'
  ];

  if (Array.isArray(metadata.arguments?.game)) {
    const values = {
      auth_player_name: username,
      version_name: selectedVersion,
      game_directory: gameDir,
      assets_root: assetsDir,
      asset_index_name: assetIndex,
      auth_uuid: '0',
      auth_access_token: '0',
      user_type: 'legacy',
      version_type: 'custom',
      user_properties: '{}',
      resolution_width: '854',
      resolution_height: '480'
    };
    const gameArgs = metadata.arguments.game.map((arg) => substituteLaunchArguments(arg, values));
    launchArgs.push(...gameArgs);
  } else {
    launchArgs.push(
      '--username', username,
      '--version', selectedVersion,
      '--gameDir', gameDir,
      '--assetsDir', assetsDir,
      '--assetIndex', assetIndex,
      '--uuid', '0',
      '--accessToken', '0',
      '--userType', 'legacy',
      '--versionType', 'custom'
    );
  }

  try {
    latestLaunchStatus = { state: 'launching', progress: 10, message: 'Starting Minecraft' };
    launchProcess = spawn(javaPath, launchArgs, { cwd: versionPath });
    latestLaunchStatus = { state: 'running', progress: 40, message: 'Minecraft is running' };
    launchProcess.stdout.on('data', (data) => {
      latestLaunchStatus = { ...latestLaunchStatus, message: data.toString().slice(0, 120) };
    });
    launchProcess.stderr.on('data', (data) => {
      latestLaunchStatus = { ...latestLaunchStatus, message: data.toString().slice(0, 120) };
    });
    launchProcess.on('exit', (code) => {
      logEvent(`Launch process exited with ${code}`);
      latestLaunchStatus = { state: 'exited', progress: 100, message: `Exited with code ${code}` };
      if (code !== 0) {
        fs.appendFileSync(crashLog, `[${new Date().toISOString()}] Exit code ${code}\n`);
      }
      launchProcess = null;
    });
    logEvent(`Launch requested for profile ${profile.name} / version ${selectedVersion}`);
    res.json({ success: true });
  } catch (error) {
    latestLaunchStatus = { state: 'error', progress: 0, message: error.message };
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/launch/status', requireAuth, (req, res) => {
  res.json({ status: latestLaunchStatus, active: Boolean(launchProcess) });
});

app.get('/api/logs/activity', requireAuth, (req, res) => {
  const content = fs.readFileSync(activityLog, 'utf8', { encoding: 'utf8' }).trim();
  res.json({ log: content.split('\n').reverse().slice(0, 80) });
});

app.get('/api/logs/crash', requireAuth, (req, res) => {
  const content = fs.readFileSync(crashLog, 'utf8', { encoding: 'utf8' }).trim();
  res.json({ log: content.split('\n').reverse().slice(0, 80) });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(root, 'launcher.html'));
});

const port = process.env.PORT || settings.port;
app.listen(port, () => {
  console.log(`Comze Minecraft Launcher running on http://localhost:${port}`);
});
