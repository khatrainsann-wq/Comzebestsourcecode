const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs-extra');
const path = require('path');
const os = require('os');
const multer = require('multer');
const archiver = require('archiver');
const helmet = require('helmet');
const cors = require('cors');
const { exec, spawn } = require('child_process');

const root = path.resolve(__dirname);
const configPath = path.join(root, 'config', 'settings.json');
const usersPath = path.join(root, 'config', 'users.json');
const activityLog = path.join(root, 'logs', 'activity.log');
const consoleLog = path.join(root, 'logs', 'console.log');

let settings = fs.readJsonSync(configPath);
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, root),
  filename: (req, file, cb) => cb(null, file.originalname)
});
const upload = multer({ storage });
const app = express();
let serverProcess = null;
let autoRestartActive = settings.autoRestart;
let lastConsoleOutput = [];

app.use(helmet());
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: settings.secret,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: settings.sessionTimeout }
}));

app.use('/assets', express.static(path.join(root, 'assets')));
app.use('/css', express.static(path.join(root, 'css')));
app.use('/js', express.static(path.join(root, 'js')));

function logActivity(entry) {
  const line = `[${new Date().toISOString()}] ${entry}\n`;
  fs.appendFile(activityLog, line).catch(() => {});
}

function writeConsole(line) {
  const message = `[${new Date().toISOString()}] ${line}\n`;
  fs.appendFile(consoleLog, message).catch(() => {});
  lastConsoleOutput.push(message);
  if (lastConsoleOutput.length > settings.maxLogLines) {
    lastConsoleOutput.shift();
  }
}

function getUsers() {
  return fs.readJsonSync(usersPath, { throws: false }) || [];
}

function saveUsers(users) {
  fs.writeJsonSync(usersPath, users, { spaces: 2 });
}

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'Authentication required' });
}

function normalizeServerPath(p) {
  const resolved = path.resolve(root, p);
  if (!resolved.startsWith(path.resolve(root, settings.serverDir))) {
    throw new Error('Invalid path');
  }
  return resolved;
}

function monitorDisk(callback) {
  exec('df -k .', { cwd: root }, (err, stdout) => {
    if (err) return callback({ total: 0, used: 0, free: 0 });
    const lines = stdout.trim().split('\n');
    const parts = lines[lines.length - 1].split(/\s+/);
    callback({ total: Number(parts[1]) * 1024, used: Number(parts[2]) * 1024, free: Number(parts[3]) * 1024 });
  });
}

function updateSettings(newSettings) {
  const current = fs.readJsonSync(configPath);
  const merged = { ...current, ...newSettings };
  fs.writeJsonSync(configPath, merged, { spaces: 2 });
  settings = merged;
}

function ensureProjectDirectories() {
  fs.ensureDirSync(settings.serverDir);
  fs.ensureDirSync(settings.backupDir);
  fs.ensureDirSync(path.join(settings.serverDir, 'plugins'));
  fs.ensureDirSync(path.join(root, 'logs'));
}

ensureProjectDirectories();

function startServerProcess() {
  const jarPath = path.resolve(root, settings.serverDir, 'server.jar');
  if (!fs.existsSync(jarPath)) {
    throw new Error('Place your Minecraft server.jar inside the server directory.');
  }
  if (serverProcess) return;
  serverProcess = spawn('java', ['-Xmx2G', '-Xms1G', '-jar', jarPath, 'nogui'], {
    cwd: path.resolve(root, settings.serverDir),
    stdio: ['pipe', 'pipe', 'pipe']
  });
  serverProcess.stdout.on('data', (chunk) => writeConsole(chunk.toString()));
  serverProcess.stderr.on('data', (chunk) => writeConsole(chunk.toString()));
  serverProcess.on('exit', (code) => {
    writeConsole(`Server process exited with code ${code}`);
    serverProcess = null;
    if (autoRestartActive) {
      setTimeout(() => {
        try { startServerProcess(); writeConsole('Auto-restarting server'); } catch (ex) { writeConsole(ex.message); }
      }, 5000);
    }
  });
  writeConsole('Minecraft server launched');
}

app.post('/api/auth/register', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });
  const users = getUsers();
  if (users.some((user) => user.username === username)) {
    return res.status(409).json({ error: 'Username already exists' });
  }
  const hash = bcrypt.hashSync(password, 10);
  users.push({ username, passwordHash: hash, role: 'user', createdAt: new Date().toISOString() });
  saveUsers(users);
  logActivity(`User registered: ${username}`);
  return res.json({ success: true });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const users = getUsers();
  const user = users.find((entry) => entry.username === username);
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  req.session.user = { username: user.username, role: user.role };
  logActivity(`User logged in: ${username}`);
  res.json({ user: req.session.user });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  logActivity(`User logged out: ${req.session.user.username}`);
  req.session.destroy(() => res.json({ success: true }));
});

app.post('/api/auth/reset', requireAuth, (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ error: 'Password is required' });
  const users = getUsers();
  const user = users.find((entry) => entry.username === req.session.user.username);
  if (!user) return res.status(404).json({ error: 'User not found' });
  user.passwordHash = bcrypt.hashSync(password, 10);
  saveUsers(users);
  logActivity(`Password reset for user: ${req.session.user.username}`);
  res.json({ success: true });
});

app.get('/api/profile', requireAuth, (req, res) => {
  res.json({ user: req.session.user });
});

app.post('/api/profile', requireAuth, (req, res) => {
  const { displayName } = req.body;
  if (displayName) {
    req.session.user.displayName = displayName;
    logActivity(`User updated profile: ${req.session.user.username}`);
  }
  res.json({ user: req.session.user });
});

app.get('/api/status', requireAuth, (req, res) => {
  const memory = { total: os.totalmem(), free: os.freemem() };
  monitorDisk((disk) => {
    res.json({
      cpu: os.loadavg()[0],
      memory,
      disk,
      uptime: os.uptime(),
      network: os.networkInterfaces(),
      serverRunning: Boolean(serverProcess),
      autoRestart: autoRestartActive
    });
  });
});

app.post('/api/control', requireAuth, (req, res) => {
  const { action } = req.body;
  try {
    if (action === 'start') { startServerProcess(); }
    else if (action === 'stop') {
      if (serverProcess) serverProcess.stdin.write('stop\n');
    }
    else if (action === 'restart') {
      if (serverProcess) serverProcess.stdin.write('stop\n');
      setTimeout(() => { try { startServerProcess(); } catch (e) { writeConsole(e.message); } }, 3000);
    }
    else if (action === 'kill') {
      if (serverProcess) serverProcess.kill('SIGKILL');
    }
    else if (action === 'toggleAutoRestart') {
      autoRestartActive = !autoRestartActive;
      updateSettings({ autoRestart: autoRestartActive });
    }
    else return res.status(400).json({ error: 'Invalid action' });
    logActivity(`Server control action: ${action} by ${req.session.user.username}`);
    res.json({ success: true, autoRestart: autoRestartActive });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/console', requireAuth, (req, res) => {
  const lines = lastConsoleOutput.slice(-settings.maxLogLines);
  res.json({ lines });
});

app.post('/api/console', requireAuth, (req, res) => {
  const { command } = req.body;
  if (!command) return res.status(400).json({ error: 'Command is required' });
  if (serverProcess) serverProcess.stdin.write(`${command}\n`);
  writeConsole(`Command: ${command}`);
  res.json({ success: true });
});

app.get('/api/files', requireAuth, async (req, res) => {
  const folder = req.query.path || '.';
  const rootFolder = normalizeServerPath(path.join(settings.serverDir, folder));
  const items = await fs.readdir(rootFolder, { withFileTypes: true });
  const result = await Promise.all(items.map(async (item) => ({
    name: item.name,
    path: path.relative(path.resolve(root, settings.serverDir), path.join(rootFolder, item.name)),
    isDirectory: item.isDirectory(),
    size: item.isFile() ? (await fs.stat(path.join(rootFolder, item.name))).size : 0
  })));
  res.json({ files: result });
});

app.post('/api/files/upload', requireAuth, upload.single('file'), async (req, res) => {
  const target = normalizeServerPath(path.join(settings.serverDir, req.body.path || '.', req.file.originalname));
  await fs.move(req.file.path, target, { overwrite: true });
  logActivity(`File uploaded: ${target}`);
  res.json({ success: true });
});

app.post('/api/files/delete', requireAuth, async (req, res) => {
  const target = normalizeServerPath(path.join(settings.serverDir, req.body.path));
  await fs.remove(target);
  logActivity(`Deleted file or folder: ${target}`);
  res.json({ success: true });
});

app.post('/api/files/create', requireAuth, async (req, res) => {
  const target = normalizeServerPath(path.join(settings.serverDir, req.body.path));
  if (req.body.type === 'folder') await fs.ensureDir(target);
  else await fs.writeFile(target, req.body.content || '', 'utf8');
  logActivity(`Created ${req.body.type}: ${target}`);
  res.json({ success: true });
});

app.post('/api/files/save', requireAuth, async (req, res) => {
  const target = normalizeServerPath(path.join(settings.serverDir, req.body.path));
  await fs.writeFile(target, req.body.content, 'utf8');
  logActivity(`Saved file: ${target}`);
  res.json({ success: true });
});

app.get('/api/files/download', requireAuth, (req, res) => {
  const target = normalizeServerPath(path.join(settings.serverDir, req.query.path));
  res.download(target);
});

app.get('/api/plugins', requireAuth, async (req, res) => {
  const pluginDir = path.resolve(root, settings.pluginDir);
  const items = await fs.readdir(pluginDir, { withFileTypes: true });
  res.json({ plugins: items.filter((item) => item.isFile()).map((item) => item.name) });
});

app.post('/api/plugins/upload', requireAuth, upload.single('plugin'), async (req, res) => {
  const pluginDir = path.resolve(root, settings.pluginDir);
  await fs.move(req.file.path, path.join(pluginDir, req.file.originalname), { overwrite: true });
  logActivity(`Plugin uploaded: ${req.file.originalname}`);
  res.json({ success: true });
});

app.post('/api/plugins/remove', requireAuth, async (req, res) => {
  const pluginPath = path.join(settings.pluginDir, req.body.name);
  await fs.remove(path.resolve(root, pluginPath));
  logActivity(`Plugin removed: ${req.body.name}`);
  res.json({ success: true });
});

app.get('/api/backups', requireAuth, async (req, res) => {
  const backups = await fs.readdir(path.resolve(root, settings.backupDir), { withFileTypes: true });
  res.json({ backups: backups.filter((item) => item.isDirectory()).map((item) => item.name) });
});

app.post('/api/backups/create', requireAuth, async (req, res) => {
  const name = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  const target = path.resolve(root, settings.backupDir, name);
  await fs.copy(path.resolve(root, settings.serverDir), target);
  logActivity(`Backup created: ${name}`);
  res.json({ success: true, name });
});

app.post('/api/backups/restore', requireAuth, async (req, res) => {
  const backupName = req.body.name;
  const source = path.resolve(root, settings.backupDir, backupName);
  if (!fs.existsSync(source)) return res.status(404).json({ error: 'Backup not found' });
  await fs.remove(path.resolve(root, settings.serverDir));
  await fs.copy(source, path.resolve(root, settings.serverDir));
  logActivity(`Backup restored: ${backupName}`);
  res.json({ success: true });
});

app.get('/api/backups/download', requireAuth, async (req, res) => {
  const backupName = req.query.name;
  const backupPath = path.resolve(root, settings.backupDir, backupName);
  if (!fs.existsSync(backupPath)) return res.status(404).json({ error: 'Backup not found' });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${backupName}.zip"`);
  const archive = archiver('zip');
  archive.directory(backupPath, false);
  archive.pipe(res);
  archive.finalize();
});

app.get('/api/settings', requireAuth, (req, res) => {
  res.json(settings);
});

app.post('/api/settings', requireAuth, (req, res) => {
  updateSettings(req.body);
  logActivity(`Settings updated by ${req.session.user.username}`);
  res.json({ success: true });
});

app.get('/api/activity', requireAuth, async (req, res) => {
  const raw = await fs.readFile(activityLog, 'utf8').catch(() => '');
  res.json({ activity: raw.trim().split('\n').reverse().slice(0, 30) });
});

app.get('/api/audit', requireAuth, async (req, res) => {
  const raw = await fs.readFile(consoleLog, 'utf8').catch(() => '');
  res.json({ audit: raw.trim().split('\n').reverse().slice(0, 50) });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(root, 'index.html'));
});

const port = process.env.PORT || settings.port;
app.listen(port, () => {
  console.log(`Comze Minecraft Server Panel running on http://localhost:${port}`);
});
