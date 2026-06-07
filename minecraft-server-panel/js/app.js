const state = { user: null, section: 'dashboard' };
const selectors = {
  menuButtons: document.querySelectorAll('.panel-menu button'),
  pages: document.querySelectorAll('.page'),
  loginPage: document.getElementById('loginPage'),
  registerPage: document.getElementById('registerPage'),
  dashboardPage: document.getElementById('dashboardPage'),
  consolePage: document.getElementById('consolePage'),
  filesPage: document.getElementById('filesPage'),
  pluginsPage: document.getElementById('pluginsPage'),
  backupsPage: document.getElementById('backupsPage'),
  settingsPage: document.getElementById('settingsPage'),
  activityPage: document.getElementById('activityPage'),
  pageTitle: document.getElementById('pageTitle'),
  userBadge: document.getElementById('userBadge'),
  serverStatus: document.getElementById('serverStatus'),
  serverAutoRestart: document.getElementById('serverAutoRestart'),
  serverUptime: document.getElementById('serverUptime'),
  cpuLoad: document.getElementById('cpuLoad'),
  ramUsage: document.getElementById('ramUsage'),
  diskUsage: document.getElementById('diskUsage'),
  ramBar: document.getElementById('ramBar'),
  diskBar: document.getElementById('diskBar'),
  activityFeed: document.getElementById('activityFeed'),
  consoleOutput: document.getElementById('consoleOutput'),
  fileList: document.getElementById('fileList'),
  pluginList: document.getElementById('pluginList'),
  backupList: document.getElementById('backupList'),
  activityLog: document.getElementById('activityLog'),
  auditLog: document.getElementById('auditLog'),
  loginForm: document.getElementById('loginForm'),
  registerForm: document.getElementById('registerForm'),
  showRegister: document.getElementById('showRegister'),
  showLogin: document.getElementById('showLogin'),
  logoutButton: document.getElementById('logoutButton'),
  refreshButton: document.getElementById('refreshButton'),
  refreshConsole: document.getElementById('refreshConsole'),
  refreshFiles: document.getElementById('refreshFiles'),
  uploadInput: document.getElementById('uploadInput'),
  newFolderButton: document.getElementById('newFolderButton'),
  newFileButton: document.getElementById('newFileButton'),
  pluginInput: document.getElementById('pluginInput'),
  uploadPluginButton: document.getElementById('uploadPluginButton'),
  createBackupButton: document.getElementById('createBackupButton'),
  settingsForm: document.getElementById('settingsForm'),
  consoleForm: document.getElementById('consoleForm'),
  toggleTheme: document.getElementById('toggleTheme')
};

function setSection(name) {
  state.section = name;
  selectors.menuButtons.forEach((button) => button.classList.toggle('active', button.dataset.section === name));
  selectors.pages.forEach((page) => page.classList.add('hidden'));
  const target = document.getElementById(`${name}Page`);
  if (target) target.classList.remove('hidden');
  selectors.pageTitle.textContent = name.charAt(0).toUpperCase() + name.slice(1);
}

function fetchJson(url, options = {}) {
  return fetch(url, { credentials: 'include', ...options }).then(async (res) => {
    if (!res.ok) {
      const error = await res.json().catch(() => ({}));
      throw new Error(error.error || 'Request failed');
    }
    return res.json();
  });
}

async function refreshStatus() {
  const status = await fetchJson('/api/status');
  selectors.serverStatus.textContent = status.serverRunning ? 'Online' : 'Offline';
  selectors.serverAutoRestart.textContent = status.autoRestart ? 'On' : 'Off';
  selectors.serverUptime.textContent = `${Math.floor(status.uptime / 60)}m ${status.uptime % 60}s`;
  const ramUsed = status.memory.total - status.memory.free;
  const ramPercent = Math.round((ramUsed / status.memory.total) * 100);
  const diskPercent = Math.round((status.disk.used / status.disk.total) * 100);
  selectors.cpuLoad.textContent = `${Math.round(status.cpu * 100) / 100}%`;
  selectors.ramUsage.textContent = `${ramPercent}%`;
  selectors.diskUsage.textContent = `${diskPercent}%`;
  selectors.ramBar.style.width = `${ramPercent}%`;
  selectors.diskBar.style.width = `${diskPercent}%`;
}

async function refreshActivity() {
  const data = await fetchJson('/api/activity');
  selectors.activityFeed.innerHTML = data.activity.slice(0, 8).map((line) => `<li>${line}</li>`).join('');
}

async function refreshConsole() {
  const data = await fetchJson('/api/console');
  selectors.consoleOutput.textContent = data.lines.join('');
  selectors.consoleOutput.scrollTop = selectors.consoleOutput.scrollHeight;
}

async function refreshFiles() {
  const data = await fetchJson('/api/files?path=.');
  selectors.fileList.innerHTML = data.files.map((item) => `
    <tr>
      <td>${item.name}</td>
      <td>${item.isDirectory ? 'Folder' : 'File'}</td>
      <td>${item.size}</td>
      <td><button data-path="${item.path}" class="delete-file">Delete</button></td>
    </tr>
  `).join('');
  document.querySelectorAll('.delete-file').forEach((button) => {
    button.addEventListener('click', async () => {
      await fetchJson('/api/files/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: button.dataset.path }) });
      refreshFiles();
    });
  });
}

async function refreshPlugins() {
  const data = await fetchJson('/api/plugins');
  selectors.pluginList.innerHTML = data.plugins.map((name) => `
    <li>${name} <button data-name="${name}">Remove</button></li>
  `).join('');
  selectors.pluginList.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', async () => {
      await fetchJson('/api/plugins/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: button.dataset.name }) });
      refreshPlugins();
    });
  });
}

async function refreshBackups() {
  const data = await fetchJson('/api/backups');
  selectors.backupList.innerHTML = data.backups.map((backup) => `
    <li>${backup} <button data-name="${backup}">Restore</button></li>
  `).join('');
  selectors.backupList.querySelectorAll('button').forEach((button) => {
    button.addEventListener('click', async () => {
      await fetchJson('/api/backups/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: button.dataset.name }) });
      refreshStatus();
    });
  });
}

async function refreshLogs() {
  const [activityData, auditData] = await Promise.all([fetchJson('/api/activity'), fetchJson('/api/audit')]);
  selectors.activityLog.textContent = activityData.activity.join('\n');
  selectors.auditLog.textContent = auditData.audit.join('\n');
}

async function refreshSettings() {
  const settings = await fetchJson('/api/settings');
  selectors.settingsForm.serverDir.value = settings.serverDir;
  selectors.settingsForm.autoRestart.checked = settings.autoRestart;
}

async function updateUserBadge() {
  if (!state.user) return;
  selectors.userBadge.textContent = state.user.username;
}

async function handleAuthState() {
  try {
    const profile = await fetchJson('/api/profile');
    state.user = profile.user;
    updateUserBadge();
    selectors.loginPage.classList.add('hidden');
    selectors.registerPage.classList.add('hidden');
    selectors.dashboardPage.classList.remove('hidden');
    setSection('dashboard');
    refreshStatus();
    refreshActivity();
    refreshConsole();
    refreshFiles();
    refreshPlugins();
    refreshBackups();
    refreshSettings();
    refreshLogs();
  } catch (error) {
    selectors.loginPage.classList.remove('hidden');
    selectors.registerPage.classList.add('hidden');
    selectors.dashboardPage.classList.add('hidden');
  }
}

selectors.menuButtons.forEach((button) => {
  button.addEventListener('click', () => setSection(button.dataset.section));
});

selectors.loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(selectors.loginForm);
  await fetchJson('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: form.get('username'), password: form.get('password') }), headers: { 'Content-Type': 'application/json' } });
  await handleAuthState();
});

selectors.registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(selectors.registerForm);
  await fetchJson('/api/auth/register', { method: 'POST', body: JSON.stringify({ username: form.get('username'), password: form.get('password') }), headers: { 'Content-Type': 'application/json' } });
  await fetchJson('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: form.get('username'), password: form.get('password') }), headers: { 'Content-Type': 'application/json' } });
  await handleAuthState();
});

selectors.showRegister.addEventListener('click', () => { selectors.loginPage.classList.add('hidden'); selectors.registerPage.classList.remove('hidden'); });
selectors.showLogin.addEventListener('click', () => { selectors.registerPage.classList.add('hidden'); selectors.loginPage.classList.remove('hidden'); });
selectors.logoutButton.addEventListener('click', async () => { await fetchJson('/api/auth/logout', { method: 'POST' }); window.location.reload(); });
selectors.refreshButton.addEventListener('click', refreshStatus);
selectors.refreshConsole.addEventListener('click', refreshConsole);
selectors.refreshFiles.addEventListener('click', refreshFiles);
selectors.consoleForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const command = new FormData(selectors.consoleForm).get('command');
  await fetchJson('/api/console', { method: 'POST', body: JSON.stringify({ command }), headers: { 'Content-Type': 'application/json' } });
  selectors.consoleForm.reset();
  refreshConsole();
});
selectors.uploadInput.addEventListener('change', async () => {
  const file = selectors.uploadInput.files[0];
  if (!file) return;
  const body = new FormData();
  body.append('file', file);
  body.append('path', '.');
  await fetch('/api/files/upload', { method: 'POST', body, credentials: 'include' });
  refreshFiles();
});
selectors.newFolderButton.addEventListener('click', async () => {
  const name = prompt('Folder name');
  if (!name) return;
  await fetchJson('/api/files/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: name, type: 'folder' }) });
  refreshFiles();
});
selectors.newFileButton.addEventListener('click', async () => {
  const name = prompt('File name');
  if (!name) return;
  await fetchJson('/api/files/create', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: name, type: 'file', content: '' }) });
  refreshFiles();
});
selectors.uploadPluginButton.addEventListener('click', async () => {
  const file = selectors.pluginInput.files[0];
  if (!file) return;
  const body = new FormData(); body.append('plugin', file);
  await fetch('/api/plugins/upload', { method: 'POST', body, credentials: 'include' });
  selectors.pluginInput.value = '';
  refreshPlugins();
});
selectors.createBackupButton.addEventListener('click', async () => { await fetchJson('/api/backups/create', { method: 'POST' }); refreshBackups(); });
selectors.settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(selectors.settingsForm);
  const update = { serverDir: form.get('serverDir'), autoRestart: form.get('autoRestart') === 'on' };
  await fetchJson('/api/settings', { method: 'POST', body: JSON.stringify(update), headers: { 'Content-Type': 'application/json' } });
  alert('Settings saved');
});
selectors.toggleTheme.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  document.documentElement.setAttribute('data-theme', current === 'light' ? 'dark' : 'light');
});

document.querySelectorAll('.action-grid button').forEach((button) => {
  button.addEventListener('click', async () => {
    await fetchJson('/api/control', { method: 'POST', body: JSON.stringify({ action: button.dataset.action }), headers: { 'Content-Type': 'application/json' } });
    refreshStatus();
  });
});

window.addEventListener('load', handleAuthState);
setInterval(() => { if (state.user) { refreshStatus(); refreshConsole(); refreshActivity(); } }, 10000);
