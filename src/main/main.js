const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage, protocol, net, session, Tray, Menu, globalShortcut, nativeTheme, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { AIS, byId, publicCatalog } = require('./catalog');
const { Store } = require('./store');
const api = require('./api');
const cli = require('./cli');
const terms = require('./terminals');
const P = require('./projects');
const { Updater, nice } = require('./updater');

const UI = path.join(__dirname, '..', '..', 'dist-ui');
const ICON = path.join(__dirname, '..', '..', 'build', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const NAME = 'Lipiks AI Tool';
const SHORTCUT = 'Control+Shift+Space';
const BARS = { dark: { color: '#111B2B', symbolColor: '#C3CFDF' }, light: { color: '#DFE7F1', symbolColor: '#24344A' } };

if (process.env.LIPIKS_DATA) app.setPath('userData', process.env.LIPIKS_DATA);
app.setAppUserModelId('com.lipiks.aitool');
protocol.registerSchemesAsPrivileged([{ scheme: 'lipiks', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (app.isPackaged) { delete process.env.LIPIKS_TEST_API; delete process.env.LIPIKS_TEST_UPDATES; }   // only the tests may point Lipiks at stand-in servers
const first = app.requestSingleInstanceLock();
if (!first) app.quit();

let win, store, tray, updates, quitting = false;
const running = new Map();        // replies being written right now
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

const shade = () => store.settings.theme === 'system' ? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light') : store.settings.theme;
function openOutside(url) {
  try { const u = new URL(url); if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(u.href); } catch { /* not a link */ }
}
const saveRoot = () => store.settings.saveRoot || path.join(app.getPath('documents'), NAME);
// Where coding agents work: the project's folder, or a "No project" folder of its own.
function workFolder(pid = store.settings.project) {
  const p = store.project(pid);
  if (p) { if (!fs.existsSync(p.path)) throw new api.ApiError(`The folder for “${p.name}” can’t be found. If it’s on another drive, plug that in, or find it on the Projects page.`, 'project'); return p.path; }
  const d = path.join(saveRoot(), 'No project');
  try { fs.mkdirSync(d, { recursive: true }); } catch { throw new api.ApiError(`Lipiks can’t save in ${saveRoot()}. Choose another place on the Projects page.`, 'project'); }
  return d;
}

function show() { if (!win) return createWindow(); if (win.isMinimized()) win.restore(); win.show(); win.focus(); }

function createWindow() {
  const light = shade() === 'light';
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 980, minHeight: 640, show: false, title: NAME, icon: ICON,
    backgroundColor: light ? '#F2F5FA' : '#18243A', titleBarStyle: 'hidden', titleBarOverlay: { ...BARS[light ? 'light' : 'dark'], height: 51 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: true, spellcheck: true }
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL('lipiks://app/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('lipiks://app/')) { e.preventDefault(); openOutside(url); } });
  // Website tabs: locked down, and only the official sites in the catalogue can be opened.
  win.webContents.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload; prefs.nodeIntegration = false; prefs.contextIsolation = true; prefs.sandbox = true;
    const allowed = AIS.some(a => a.web && a.web === params.src) || (process.env.LIPIKS_TEST_API && params.src.startsWith('http://127.0.0.1:'));
    if (!allowed || params.partition !== 'persist:web') e.preventDefault();
  });
  win.webContents.on('did-attach-webview', (_e, wc) => {
    wc.setWindowOpenHandler(({ url, disposition }) => {
      // Sign-in pop-ups stay in Lipiks so the site gets its answer back. Ordinary links go to your browser.
      if (disposition === 'new-window' && /^https:/.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 700, autoHideMenuBar: true, icon: ICON, webPreferences: { partition: 'persist:web', sandbox: true, contextIsolation: true, nodeIntegration: false } } };
      openOutside(url); return { action: 'deny' };
    });
    wc.on('context-menu', (_ev, p) => editMenu(wc, p));
  });
  win.webContents.on('context-menu', (_e, p) => editMenu(win.webContents, p));
  win.on('close', e => { if (!quitting && store.settings.tray) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; });
}

function editMenu(wc, p) {
  const items = [];
  if (p.misspelledWord) {
    for (const s of p.dictionarySuggestions.slice(0, 5)) items.push({ label: s, click: () => wc.replaceMisspelling(s) });
    items.push({ label: 'Add to dictionary', click: () => wc.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, { type: 'separator' });
  }
  if (p.linkURL) items.push({ label: 'Open link in browser', click: () => openOutside(p.linkURL) }, { label: 'Copy link', click: () => clipboard.writeText(p.linkURL) }, { type: 'separator' });
  if (p.isEditable) items.push({ role: 'undo' }, { role: 'cut', enabled: p.editFlags.canCut });
  if (p.isEditable || p.selectionText) items.push({ role: 'copy', enabled: p.editFlags.canCopy });
  if (p.isEditable) items.push({ role: 'paste' }, { role: 'selectAll' });
  if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
}

function applySettings() {
  nativeTheme.themeSource = store.settings.theme;
  if (win && win.setTitleBarOverlay) { try { win.setTitleBarOverlay({ ...BARS[shade()], height: 51 }); } catch { /* not on this system */ } }
  globalShortcut.unregisterAll();
  let shortcutOk = true;
  if (store.settings.shortcut) { try { shortcutOk = globalShortcut.register(SHORTCUT, () => (win && win.isFocused() ? win.minimize() : show())); } catch { shortcutOk = false; } }
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!store.settings.startup });
  if (store.settings.tray && !tray) {
    tray = new Tray(ICON); tray.setToolTip(NAME); tray.on('click', show);
    tray.setContextMenu(Menu.buildFromTemplate([{ label: `Open ${NAME}`, click: show }, { type: 'separator' }, { label: 'Quit', click: () => { quitting = true; app.quit(); } }]));
  } else if (!store.settings.tray && tray) { tray.destroy(); tray = null; }
  return shortcutOk;
}

const keyState = () => Object.fromEntries(AIS.filter(a => a.api).map(a => [a.id, store.hasKey(a.id)]));
const fail = e => ({ ok: false, error: e && e.message ? e.message : 'Something went wrong.', fix: (e && e.fix) || '' });
const handle = (ch, fn) => ipcMain.handle(ch, async (e, arg) => {
  if (!win || e.sender !== win.webContents) return fail(new Error('Blocked.'));
  try { return { ok: true, value: await fn(arg || {}) }; } catch (err) { return fail(err); }
});

function wire() {
  handle('boot', () => ({
    ais: publicCatalog, settings: store.settings, keys: keyState(), prompts: store.prompts, chats: store.index,
    projects: projectList(), root: saveRoot(), version: nice(app.getVersion()), updated: justUpdated(), system: `${os.version()} ${os.release()} (${process.arch})`, dark: nativeTheme.shouldUseDarkColors,
    windows: process.platform === 'win32', terminal: terms.available()
  }));
  handle('agents', () => cli.detect(AIS));
  handle('settings', patch => { const s = store.setSettings(patch); const shortcutOk = applySettings(); return { settings: s, dark: nativeTheme.shouldUseDarkColors, shortcutOk }; });
  handle('prompts', ({ list }) => store.setPrompts(list));

  handle('key:save', async ({ ai, key }) => {
    if (!byId[ai]?.api) throw new Error('That AI doesn’t use a key.');
    key = String(key || '').trim();
    if (key.length < 8 || /\s/.test(key)) throw new Error('That doesn’t look like a full key. Copy it again and paste the whole thing.');
    const models = await api.models({ aiId: ai, key, signal: AbortSignal.timeout(20000) });
    const kept = store.setKey(ai, key);
    return { keys: keyState(), models, kept };
  });
  handle('key:remove', ({ ai }) => { store.setKey(ai, ''); return { keys: keyState() }; });
  handle('models', ({ ai }) => { const key = store.getKey(ai); return key ? api.models({ aiId: ai, key, signal: AbortSignal.timeout(20000) }) : []; });

  handle('chat:get', ({ id }) => store.getChat(id));
  handle('chat:save', ({ chat }) => store.saveChat(chat));
  handle('chat:delete', ({ id }) => store.deleteChat(id));
  handle('chat:deleteAll', () => store.deleteAllChats());
  handle('chat:search', ({ q }) => store.search(String(q || '')));
  handle('chat:export', async ({ id }) => {
    const c = store.getChat(id); if (!c) throw new Error('That chat no longer exists.');
    const md = [`# ${c.title}`, ...c.lanes.flatMap(l => [`## ${byId[l.ai]?.name || l.ai}`, ...l.messages.map(m => `**${m.role === 'user' ? 'You' : byId[l.ai]?.name}:**\n\n${m.text}`)])].join('\n\n') + '\n';
    return saveText(c.title.replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 60).trim() || 'chat', 'md', md, c.project);
  });
  handle('text:save', ({ name, ext, text, project }) => saveText(String(name || 'code').replace(/[^\w.-]/g, ''), String(ext || 'txt').replace(/[^\w]/g, ''), String(text), project));

  handle('chat:move', ({ id, project }) => store.moveChat(id, project || ''));

  handle('send', async ({ req, ai, model, messages, session: sid, project }) => {
    const a = byId[ai]; if (!a) throw new Error('Unknown AI.');
    const ctl = new AbortController(); ctl.project = project || ''; running.set(req, ctl);
    let text = '', think = '', timer = null;
    const flush = () => { timer = null; send('reply', { req, text, think }); };
    const bump = () => { if (!timer) timer = setTimeout(flush, 45); };
    const onText = t => { text += t; bump(); }, onThinking = t => { think += t; bump(); };
    const instructions = store.settings.instructions.trim();
    try {
      let r;
      if (a.api) {
        const key = store.getKey(ai);
        if (!key) throw new api.ApiError(`Add your ${a.name} key to message it here.`, 'key');
        r = await api.send({ aiId: ai, key, model: model || a.api.model, instructions, messages, signal: ctl.signal, onText, onThinking, fetchFn: (u, o) => net.fetch(u, o) });
      } else {
        const last = messages[messages.length - 1];
        const files = (last.files || []).filter(f => f.kind === 'text').map(f => `File: ${f.name}\n\`\`\`\n${f.data}\n\`\`\`\n\n`).join('');
        r = await cli.send({ aiId: ai, text: files + last.text, session: sid, instructions, cwd: workFolder(project || ''), signal: ctl.signal, onText });
      }
      return { text, think, ...r };
    } catch (e) {
      if (ctl.signal.aborted) return { text, think, stopped: true };
      return { text, think, failed: { message: e.message, fix: e.fix || '' } };
    } finally { clearTimeout(timer); running.delete(req); }
  });
  handle('stop', ({ req }) => { running.get(req)?.abort(); });

  handle('term:start', ({ ai, job, cols, rows }) => { const cwd = job === 'install' ? app.getPath('home') : workFolder(); terms.start({ aiId: ai, job, cols, rows, cwd, send }); return { cwd }; });
  handle('term:stop', ({ ai }) => terms.stop(ai));
  handle('term:popout', ({ ai, job }) => terms.popOut(ai, job, workFolder()));
  ipcMain.on('term:write', (e, { ai, data }) => { if (win && e.sender === win.webContents) terms.write(ai, String(data)); });
  ipcMain.on('term:resize', (e, { ai, cols, rows }) => { if (win && e.sender === win.webContents) terms.resize(ai, cols | 0, rows | 0); });

  handle('app:launch', async ({ ai }) => { const p = cli.desktopApp(byId[ai]?.cli?.app); if (!p) throw new Error('That app isn’t installed on this PC.'); const err = await shell.openPath(p); if (err) throw new Error(err); });
  handle('update:check', () => updates.check());
  handle('update:get', () => updates.download());
  handle('update:install', ({ now }) => {
    if (!updates.file) throw new Error('The update hasn’t been downloaded yet.');
    if (!now && (running.size || terms.any())) return { waiting: true };     // don't cut off an AI that's working
    installUpdate(updates.file); return { installing: true };
  });
  // Discord has no link that opens a chat from a username, so this opens Discord itself: the app if it's installed, or the website.
  handle('support:discord', async () => { try { await shell.openExternal('discord://-/channels/@me'); } catch { await shell.openExternal('https://discord.com/channels/@me'); } });
  handle('open', ({ url }) => openOutside(url));
  // projects
  handle('projects:use', ({ id }) => { const s = store.setSettings({ project: store.project(id) ? id : '' }); return { settings: s, projects: projectList() }; });
  handle('projects:pickRoot', async ({ remember }) => {
    const r = await pickFolder(remember ? 'Choose where new projects are saved' : 'Choose where to save this project', saveRoot());
    if (!r) return null;
    allowed.add(r); if (remember) store.setSettings({ saveRoot: r });
    return { root: r, room: await P.free(r), settings: store.settings };
  });
  handle('projects:room', async () => ({ root: saveRoot(), room: await P.free(saveRoot()) }));
  handle('projects:create', async ({ name, root }) => {
    if (root && root !== saveRoot() && !allowed.has(root)) throw new Error('Choose the place again.');
    const dir = await P.make(name, root || saveRoot());
    return addProject(String(name).trim().slice(0, 80), dir);
  });
  handle('projects:add', async () => {
    const r = await pickFolder('Choose the project folder', saveRoot()); if (!r) return null;
    const dir = P.guard(r, special());
    if (store.projects.some(p => P.same(p.path, dir))) throw new Error('That folder is already one of your projects.');
    return addProject(path.basename(dir), dir);
  });
  handle('projects:locate', async ({ id }) => {
    const p = mine(id), r = await pickFolder(`Find the folder for ${p.name}`, saveRoot()); if (!r) return null;
    p.path = P.guard(r, special()); delete p.size; store.saveProjects(); store.reindex(); return after();
  });
  handle('projects:rename', ({ id, name }) => { const p = mine(id); name = String(name || '').trim().slice(0, 80); if (name) p.name = name; store.saveProjects(); return after(); });
  handle('projects:move', async ({ id }) => {
    const p = mine(id); idle(id); P.guard(p.path, special());
    const r = await pickFolder(`Choose where to move ${p.name}`, path.dirname(p.path)); if (!r) return null;
    const done = await P.move(p.path, r, () => send('moving', { id }));
    p.path = done.to || done; store.saveProjects();
    for (const s of store.index.filter(x => x.project === id)) { const c = store.getChat(s.id); if (c && c.lanes.some(l => l.session)) { c.lanes.forEach(l => { l.session = ''; }); store.putChat(c); } }
    store.reindex(); return { ...after(), left: !!done.left };
  });
  handle('projects:remove', ({ id }) => { mine(id); idle(id); store.projects = store.projects.filter(p => p.id !== id); return drop(id); });
  handle('projects:delete', async ({ id }) => {
    const p = mine(id); idle(id); P.guard(p.path, special());
    if (store.projects.some(x => x.id !== id && P.inside(x.path, p.path))) throw new Error('Another project is saved inside this one. Move that one out first.');
    if (fs.existsSync(p.path)) { try { await shell.trashItem(p.path); } catch { throw new Error('Windows couldn’t move this project to the Recycle Bin. Close anything using it, then try again.'); } }
    store.projects = store.projects.filter(x => x.id !== id); return drop(id);
  });
  handle('projects:open', ({ id }) => shell.openPath(id ? mine(id).path : workFolder('')));
  handle('projects:size', async ({ id }) => {
    const p = mine(id); if (!fs.existsSync(p.path)) return { missing: true };
    const turn = (scans.get(id) || 0) + 1; scans.set(id, turn);
    const size = await P.measure(p.path, { tick: (bytes, files) => send('size', { id, bytes, files }), cancelled: () => scans.get(id) !== turn });
    if (scans.get(id) !== turn) return null;
    const live = store.project(id); if (live) { live.size = size; store.saveProjects(); }
    return { size, room: await P.free(p.path) };
  });
  handle('space', async () => {
    const data = store.dir, [all, chats, web, loose] = await Promise.all([P.measure(data), P.measure(store.chatDir), P.measure(path.join(data, 'Partitions')), P.measure(path.join(saveRoot(), 'No project'))]);
    return { all: all.bytes, chats: chats.bytes, web: web.bytes, loose: loose.bytes };
  });
  handle('web:cache', async () => { const w = session.fromPartition('persist:web'); await w.clearCache(); await w.clearCodeCaches({}).catch(() => {}); });
  handle('data:open', () => shell.openPath(store.dir));
  handle('web:clear', async () => { await session.fromPartition('persist:web').clearStorageData(); });
}

// Remembers the last version that ran, so Lipiks can say when an update has gone in.
let told;
function justUpdated() {
  if (told === undefined) { const last = store.settings.version, now = nice(app.getVersion()); told = !!last && last !== now; if (last !== now) store.setSettings({ version: now }); }
  const t = told; told = false; return t;
}
function installUpdate(file) {
  const args = ['--updated', '--force-run'];           // the installer waits for Lipiks to close, updates it, then opens it again
  if (process.env.LIPIKS_TEST_UPDATES) { globalThis.installed = [file, args]; return; }
  const child = require('child_process').spawn(file, args, { detached: true, stdio: 'ignore' });
  child.once('error', () => send('update', { failed: 'Windows wouldn’t start the update. Try again, or download the new version yourself.' }));
  child.once('spawn', () => { child.unref(); quitting = true; app.quit(); });
}
const allowed = new Set();         // places picked in a Windows folder window during this run
const scans = new Map();
const special = () => [...['documents', 'downloads', 'desktop', 'pictures', 'music', 'videos', 'userData'].map(k => app.getPath(k)), saveRoot()];
const projectList = () => store.projects.map(p => ({ ...p, missing: !fs.existsSync(p.path) }));
const mine = id => { const p = store.project(id); if (!p) throw new Error('That project no longer exists.'); return p; };
const after = () => ({ projects: projectList(), settings: store.settings, chats: store.index, root: saveRoot() });
function drop(id) { store.saveProjects(); if (store.settings.project === id) store.setSettings({ project: '' }); store.reindex(); return after(); }
function addProject(name, dir) {
  const p = { id: P.newId(), name, path: dir, created: Date.now() };
  store.projects.push(p); store.saveProjects(); store.setSettings({ project: p.id }); store.reindex();
  return { ...after(), id: p.id };
}
function idle(id) {
  const t = terms.using(store.project(id).path);
  if (t) throw new Error(`${byId[t].name} is working in this project. Close it first.`);
  if ([...running.values()].some(r => r.project === id)) throw new Error('An AI is still replying in this project. Wait for it to finish, or stop it.');
}
async function pickFolder(title, at) {
  while (!fs.existsSync(at) && path.dirname(at) !== at) at = path.dirname(at);
  const r = await dialog.showOpenDialog(win, { title, defaultPath: at, buttonLabel: 'Choose this folder', properties: ['openDirectory', 'createDirectory'] });
  return r.canceled || !r.filePaths[0] ? null : path.resolve(r.filePaths[0]);
}

async function saveText(name, ext, text, pid) {
  const p = store.project(pid), at = p && fs.existsSync(p.path) ? p.path : app.getPath('downloads');
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(at, `${name}.${ext}`) });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, text); return r.filePath;
}

app.on('second-instance', show);
app.on('before-quit', () => { quitting = true; terms.stopAll(); for (const c of running.values()) c.abort(); });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  if (!first) return;
  store = new Store(app.getPath('userData'), safeStorage);
  const test = process.env.LIPIKS_TEST_UPDATES;
  updates = new Updater({ dir: path.join(app.getPath('userData'), 'updates'), version: app.getVersion(), fetchFn: (u, o) => net.fetch(u, o), tell: d => send('update', d), ...(test ? { repo: 'test/lipiks', api: test, files: test } : {}) });
  protocol.handle('lipiks', req => {
    const p = path.normalize(path.join(UI, decodeURIComponent(new URL(req.url).pathname)));
    if (!p.startsWith(UI + path.sep)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(p).href);
  });
  const web = session.fromPartition('persist:web');
  web.setPermissionRequestHandler((_wc, perm, cb, d) => {
    if (perm === 'clipboard-sanitized-write' || perm === 'fullscreen') return cb(true);
    if (perm !== 'media') return cb(false);
    const wants = (d.mediaTypes || []).includes('video') ? 'camera' : 'microphone';
    dialog.showMessageBox(win, { type: 'question', message: `Let ${new URL(d.requestingUrl).hostname} use your ${wants}?`, buttons: ['Allow this time', 'Don’t allow'], defaultId: 1, cancelId: 1 }).then(r => cb(r.response === 0));
  });
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'clipboard-sanitized-write'));
  Menu.setApplicationMenu(null);
  wire(); applySettings(); createWindow();
  nativeTheme.on('updated', () => { applyBar(); send('theme', nativeTheme.shouldUseDarkColors); });
});
function applyBar() { if (win && win.setTitleBarOverlay) { try { win.setTitleBarOverlay({ ...BARS[shade()], height: 51 }); } catch { /* not on this system */ } } }
