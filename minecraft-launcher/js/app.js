const state = { user: null, section: 'overview', status: null, info: null };
const selectors = {
  nav: document.getElementById('sidebarNav'),
  sectionTitle: document.getElementById('sectionTitle'),
  sectionSubtitle: document.getElementById('sectionSubtitle'),
  accountInfo: document.getElementById('accountInfo'),
  loginPage: document.getElementById('loginPage'),
  registerPage: document.getElementById('registerPage'),
  overviewPage: document.getElementById('overviewPage'),
  accountsPage: document.getElementById('accountsPage'),
  profilesPage: document.getElementById('profilesPage'),
  versionsPage: document.getElementById('versionsPage'),
  modsPage: document.getElementById('modsPage'),
  settingsPage: document.getElementById('settingsPage'),
  loginForm: document.getElementById('loginForm'),
  registerForm: document.getElementById('registerForm'),
  showRegister: document.getElementById('showRegister'),
  showLogin: document.getElementById('showLogin'),
  logoutBtn: document.getElementById('logoutBtn'),
  refreshLauncher: document.getElementById('refreshLauncher'),
  installedVersionCount: document.getElementById('installedVersionCount'),
  profileCount: document.getElementById('profileCount'),
  activeTheme: document.getElementById('activeTheme'),
  launchProfile: document.getElementById('launchProfile'),
  launchVersion: document.getElementById('launchVersion'),
  launchButton: document.getElementById('launchButton'),
  launchProgress: document.getElementById('launchProgress'),
  launchMessage: document.getElementById('launchMessage'),
  newsList: document.getElementById('newsList'),
  activityLog: document.getElementById('activityLog'),
  accountsTable: document.getElementById('accountsTable'),
  accountCreateForm: document.getElementById('accountCreateForm'),
  profilesList: document.getElementById('profilesList'),
  createProfileButton: document.getElementById('createProfileButton'),
  versionIdInput: document.getElementById('versionIdInput'),
  installVersionButton: document.getElementById('installVersionButton'),
  versionsTable: document.getElementById('versionsTable'),
  modUploadInput: document.getElementById('modUploadInput'),
  resourceUploadInput: document.getElementById('resourceUploadInput'),
  shaderUploadInput: document.getElementById('shaderUploadInput'),
  assetUploadInput: document.getElementById('assetUploadInput'),
  uploadModButton: document.getElementById('uploadModButton'),
  uploadResourceButton: document.getElementById('uploadResourceButton'),
  uploadShaderButton: document.getElementById('uploadShaderButton'),
  uploadAssetButton: document.getElementById('uploadAssetButton'),
  modList: document.getElementById('modList'),
  resourceList: document.getElementById('resourceList'),
  shaderList: document.getElementById('shaderList'),
  assetList: document.getElementById('assetList'),
  settingsForm: document.getElementById('settingsForm'),
  crashLog: document.getElementById('crashLog')
};

const pages = {
  overview: selectors.overviewPage,
  accounts: selectors.accountsPage,
  profiles: selectors.profilesPage,
  versions: selectors.versionsPage,
  mods: selectors.modsPage,
  settings: selectors.settingsPage
};

const menuItems = [
  { key: 'overview', label: 'Overview' },
  { key: 'accounts', label: 'Accounts' },
  { key: 'profiles', label: 'Profiles' },
  { key: 'versions', label: 'Versions' },
  { key: 'mods', label: 'Mods' },
  { key: 'settings', label: 'Settings' }
];

function setSection(section) {
  state.section = section;
  selectors.sectionTitle.textContent = menuItems.find((item) => item.key === section).label;
  selectors.sectionSubtitle.textContent = `Manage ${selectors.sectionTitle.textContent.toLowerCase()} and keep your launcher secure.`;
  Object.values(pages).forEach((page) => page.classList.add('hidden'));
  pages[section].classList.remove('hidden');
  document.querySelectorAll('.launcher-nav button').forEach((button) => button.classList.toggle('active', button.dataset.section === section));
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

async function loadLauncherInfo() {
  state.info = await fetchJson('/api/launcher/info');
  selectors.installedVersionCount.textContent = state.info.versions.length;
  selectors.profileCount.textContent = state.info.profiles.length;
  selectors.activeTheme.textContent = state.info.settings.theme;
  selectors.accountInfo.textContent = state.user.username;
  selectors.launchProfile.innerHTML = state.info.profiles.map((profile) => `<option value="${profile.id}">${profile.name}</option>`).join('');
  selectors.launchVersion.innerHTML = state.info.versions.map((version) => `<option value="${version}">${version}</option>`).join('');
  selectors.newsList.innerHTML = state.info.news.map((item) => `<li><strong>${item.title}</strong><p>${item.summary}</p><small>${item.publishedAt}</small></li>`).join('');
  selectors.activityLog.textContent = (await fetchJson('/api/logs/activity')).log.join('\n');
  selectors.settingsForm.javaPath.value = state.info.settings.javaPath;
  selectors.settingsForm.maxRamMb.value = state.info.settings.maxRamMb;
  selectors.settingsForm.theme.value = state.info.settings.theme;
  renderAccounts();
  renderProfiles();
  renderVersions();
  renderStorage();
  renderCrashLog();
}

function renderMenu() {
  selectors.nav.innerHTML = menuItems.map((item) => `<button data-section="${item.key}" class="${item.key === state.section ? 'active' : ''}">${item.label}</button>`).join('');
  selectors.nav.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => setSection(button.dataset.section)));
}

async function renderAccounts() {
  const data = await fetchJson('/api/accounts');
  selectors.accountsTable.innerHTML = data.accounts.map((account) => `
    <tr>
      <td>${account.username}</td>
      <td>${account.type}</td>
      <td>${new Date(account.createdAt).toLocaleDateString()}</td>
      <td><button data-username="${account.username}" class="delete-account">Remove</button></td>
    </tr>
  `).join('');
  selectors.accountsTable.querySelectorAll('.delete-account').forEach((button) => {
    button.addEventListener('click', async () => {
      await fetchJson(`/api/accounts/${button.dataset.username}`, { method: 'DELETE' });
      renderAccounts();
    });
  });
}

async function renderProfiles() {
  selectors.profilesList.innerHTML = state.info.profiles.map((profile) => `
    <div class="profile-card">
      <div>
        <strong>${profile.name}</strong>
        <div class="metadata">Version: ${profile.version} · RAM: ${profile.ramMb}MB</div>
      </div>
      <div>
        <button data-id="${profile.id}" class="edit-profile">Edit</button>
        <button data-id="${profile.id}" class="delete-profile">Delete</button>
      </div>
    </div>
  `).join('');
  selectors.profilesList.querySelectorAll('.delete-profile').forEach((button) => {
    button.addEventListener('click', async () => {
      await fetchJson(`/api/profiles/${button.dataset.id}`, { method: 'DELETE' });
      state.info.profiles = state.info.profiles.filter((profile) => profile.id !== button.dataset.id);
      renderProfiles();
    });
  });
}

async function renderVersions() {
  selectors.versionsTable.innerHTML = state.info.versions.map((version) => `
    <tr>
      <td>${version}</td>
      <td><button data-version="${version}" class="remove-version">Remove</button></td>
    </tr>
  `).join('');
  selectors.versionsTable.querySelectorAll('.remove-version').forEach((button) => {
    button.addEventListener('click', async () => {
      await fetchJson('/api/versions/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ versionId: button.dataset.version }) });
      state.info.versions = state.info.versions.filter((item) => item !== button.dataset.version);
      renderVersions();
    });
  });
}

function renderStorage() {
  const storage = state.info.storage || [];
  const map = Object.fromEntries(storage.map((item) => [item.key, item.files]));
  selectors.modList.innerHTML = (map.mods || []).map((name) => `<li>${name}<button data-type="mods" data-name="${name}">Remove</button></li>`).join('');
  selectors.resourceList.innerHTML = (map.resourcepacks || []).map((name) => `<li>${name}<button data-type="resourcepacks" data-name="${name}">Remove</button></li>`).join('');
  selectors.shaderList.innerHTML = (map.shaders || []).map((name) => `<li>${name}<button data-type="shaders" data-name="${name}">Remove</button></li>`).join('');
  selectors.assetList.innerHTML = (map.assets || []).map((name) => `<li>${name}<button data-type="assets" data-name="${name}">Remove</button></li>`).join('');
  document.querySelectorAll('button[data-name]').forEach((button) => {
    button.addEventListener('click', async () => {
      await fetchJson('/api/storage/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: button.dataset.type, name: button.dataset.name }) });
      loadLauncherInfo();
    });
  });
}

async function renderCrashLog() {
  const data = await fetchJson('/api/logs/crash');
  selectors.crashLog.textContent = data.log.join('\n');
}

async function handleLogin(event) {
  event.preventDefault();
  const form = new FormData(selectors.loginForm);
  await fetchJson('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) });
  state.user = { username: form.get('username') };
  initializeApp();
}

async function handleRegister(event) {
  event.preventDefault();
  const form = new FormData(selectors.registerForm);
  await fetchJson('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) });
  await fetchJson('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) });
  state.user = { username: form.get('username') };
  initializeApp();
}

async function uploadStorage(type, input) {
  const file = input.files[0];
  if (!file) return;
  const body = new FormData();
  body.append('file', file);
  body.append('type', type);
  await fetch('/api/storage/upload', { method: 'POST', body, credentials: 'include' });
  await loadLauncherInfo();
}

async function handleLaunch() {
  const profileId = selectors.launchProfile.value;
  const versionId = selectors.launchVersion.value;
  await fetchJson('/api/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profileId, versionId }) });
  selectors.launchMessage.textContent = 'Launching...';
}

function setTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
}

async function initializeApp() {
  document.body.classList.remove('logged-out');
  selectors.loginPage.classList.add('hidden');
  selectors.registerPage.classList.add('hidden');
  selectors.overviewPage.classList.remove('hidden');
  renderMenu();
  await refreshAll();
}

async function refreshAll() {
  try {
    const info = await fetchJson('/api/launcher/info');
    state.info = info;
    setTheme(info.settings.theme);
    renderMenu();
    await loadLauncherInfo();
    if (!pages[state.section]) state.section = 'overview';
    setSection(state.section);
  } catch (error) {
    selectors.loginPage.classList.remove('hidden');
    selectors.registerPage.classList.add('hidden');
    Object.values(pages).forEach((page) => page.classList.add('hidden'));
  }
}

selectors.showRegister.addEventListener('click', () => { selectors.loginPage.classList.add('hidden'); selectors.registerPage.classList.remove('hidden'); });
selectors.showLogin.addEventListener('click', () => { selectors.registerPage.classList.add('hidden'); selectors.loginPage.classList.remove('hidden'); });
selectors.loginForm.addEventListener('submit', handleLogin);
selectors.registerForm.addEventListener('submit', handleRegister);
selectors.logoutBtn.addEventListener('click', async () => { await fetchJson('/api/auth/logout', { method: 'POST' }); window.location.reload(); });
selectors.refreshLauncher.addEventListener('click', refreshAll);
selectors.accountCreateForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(selectors.accountCreateForm);
  await fetchJson('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: form.get('username'), password: form.get('password') }) });
  selectors.accountCreateForm.reset();
  renderAccounts();
});
selectors.createProfileButton.addEventListener('click', async () => { await fetchJson('/api/profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: `Profile ${Date.now()}` }) }); await refreshAll(); });
selectors.installVersionButton.addEventListener('click', async () => {
  const versionId = selectors.versionIdInput.value.trim();
  if (!versionId) return;
  await fetchJson('/api/versions/install', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ versionId }) });
  selectors.versionIdInput.value = '';
  await refreshAll();
});
selectors.uploadModButton.addEventListener('click', () => uploadStorage('mods', selectors.modUploadInput));
selectors.uploadResourceButton.addEventListener('click', () => uploadStorage('resourcepacks', selectors.resourceUploadInput));
selectors.uploadShaderButton.addEventListener('click', () => uploadStorage('shaders', selectors.shaderUploadInput));
selectors.uploadAssetButton.addEventListener('click', () => uploadStorage('assets', selectors.assetUploadInput));
selectors.launchButton.addEventListener('click', handleLaunch);
selectors.settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(selectors.settingsForm);
  const update = { javaPath: form.get('javaPath'), maxRamMb: Number(form.get('maxRamMb')), theme: form.get('theme') };
  await fetchJson('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(update) });
  await refreshAll();
});
selectors.themeToggle.addEventListener('click', async () => {
  const newTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  await fetchJson('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: newTheme }) });
  setTheme(newTheme);
  selectors.activeTheme.textContent = newTheme.charAt(0).toUpperCase() + newTheme.slice(1);
});

setInterval(async () => {
  if (state.user) {
    const status = await fetchJson('/api/launch/status');
    selectors.launchProgress.style.width = `${status.status.progress}%`;
    selectors.launchMessage.textContent = status.status.message;
    if (status.active) selectors.launchButton.textContent = 'Launching...'; else selectors.launchButton.textContent = 'Launch';
  }
}, 5000);

window.addEventListener('load', refreshAll);
