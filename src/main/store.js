// Local storage: settings, keys (encrypted by Windows), prompts and chats. Nothing leaves this PC from here.
const fs = require('fs');
const path = require('path');
const { byId } = require('./catalog');

const DEFAULTS = {
  theme: 'dark', textSize: 15, enterSends: true, instructions: '',
  models: {}, modes: {}, project: '', saveRoot: '', onAtHome: [],
  tray: false, startup: false, shortcut: false, menuOpen: true, version: ''
};
const STARTER_PROMPTS = [
  { id: 'p1', title: 'Fix this error', text: 'I got this error. Tell me what caused it in one sentence, then give me the exact steps to fix it:\n\n' },
  { id: 'p2', title: 'Explain this code', text: 'Explain what this code does, step by step, in plain English. Point out anything that looks wrong:\n\n' },
  { id: 'p3', title: 'Tidy up my writing', text: 'Fix the spelling and grammar and make this easier to read. Keep my tone and do not add anything new:\n\n' },
  { id: 'p4', title: 'Discord announcement', text: 'Write a Discord announcement using Discord formatting. Keep it short, start with the news, and end with what people should do next. The news is:\n\n' },
  { id: 'p5', title: 'Compare my options', text: 'Compare these options in a table: cost, main strength, main weakness, who it suits. Then pick one and say why:\n\n' }
];

const ID = /^[a-z0-9-]{4,64}$/i;

class Store {
  constructor(dir, safe) {
    this.dir = dir; this.safe = safe;
    this.chatDir = path.join(dir, 'chats');
    fs.mkdirSync(this.chatDir, { recursive: true });
    this.settings = { ...DEFAULTS, ...this.read('settings.json', {}) };
    this.prompts = this.read('prompts.json', STARTER_PROMPTS);
    this.vault = this.read('keys.json', {});
    this.memoryKeys = {};
    this.projects = this.read('projects.json', []);
    if (!this.project(this.settings.project)) this.settings.project = '';
    this.index = this.loadIndex();
  }
  read(name, fallback) {
    try { return JSON.parse(fs.readFileSync(path.join(this.dir, name), 'utf8')); } catch { return fallback; }
  }
  write(file, data) {
    const full = path.join(this.dir, file), tmp = full + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, full);
  }
  setSettings(patch) {
    for (const k of Object.keys(patch)) if (k in DEFAULTS) this.settings[k] = patch[k];
    this.write('settings.json', this.settings);
    return this.settings;
  }
  setPrompts(list) {
    this.prompts = list.slice(0, 500).map(p => ({ id: String(p.id), title: String(p.title).slice(0, 120), text: String(p.text).slice(0, 40000) }));
    this.write('prompts.json', this.prompts);
    return this.prompts;
  }
  // keys
  hasKey(id) { return !!(this.vault[id] || this.memoryKeys[id]); }
  getKey(id) {
    if (this.memoryKeys[id]) return this.memoryKeys[id];
    if (!this.vault[id]) return '';
    try { return this.safe.decryptString(Buffer.from(this.vault[id], 'base64')); } catch { return ''; }
  }
  setKey(id, value) {
    if (!value) { delete this.vault[id]; delete this.memoryKeys[id]; }
    else if (this.safe.isEncryptionAvailable()) this.vault[id] = this.safe.encryptString(value).toString('base64');
    else { this.memoryKeys[id] = value; return false; }   // never written to disk unencrypted
    this.write('keys.json', this.vault);
    return true;
  }
  // projects
  project(id) { return id ? this.projects.find(p => p.id === id) || null : null; }
  saveProjects() { this.write('projects.json', this.projects); }
  // A project's chats live inside the project's own folder, so moving, copying or deleting it takes them along.
  chatsIn(pid) { const p = this.project(pid); return p ? path.join(p.path, '.lipiks', 'chats') : this.chatDir; }
  prepare(pid) {
    const dir = this.chatsIn(pid);
    if (!pid) return dir;
    if (!fs.existsSync(this.project(pid).path)) throw new Error(`The folder for “${this.project(pid).name}” can’t be found, so this chat couldn’t be saved.`);
    fs.mkdirSync(dir, { recursive: true });
    const ignore = path.join(dir, '..', '.gitignore');            // keeps chats out of anyone's git uploads
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, '*\n');
    return dir;
  }
  // chats
  loadIndex() {
    const out = [], seen = new Set();
    for (const pid of ['', ...this.projects.map(p => p.id)]) {
      let names = []; try { names = fs.readdirSync(this.chatsIn(pid)); } catch { continue; }
      for (const f of names) {
        const id = f.replace(/\.json$/, ''); if (!f.endsWith('.json') || !ID.test(id) || seen.has(id)) continue;
        const c = this.readChat(id, pid); if (c) { seen.add(id); out.push(this.summary(c)); }
      }
    }
    return out.sort((a, b) => b.updated - a.updated);
  }
  reindex() { this.index = this.loadIndex(); return this.index; }
  readChat(id, pid) {
    try {
      const c = JSON.parse(fs.readFileSync(path.join(this.chatsIn(pid), id + '.json'), 'utf8'));
      if (c.id !== id || typeof c.title !== 'string' || !Array.isArray(c.lanes)) return null;
      c.lanes = c.lanes.filter(l => l && byId[l.ai] && Array.isArray(l.messages)).map(l => ({ ...l, messages: l.messages.filter(m => m && typeof m.text === 'string') }));
      c.project = pid || '';
      return c.lanes.length ? c : null;
    } catch { return null; }
  }
  summary(c) {
    return { id: c.id, title: c.title, created: c.created, updated: c.updated, project: c.project || '', ais: c.lanes.map(l => l.ai) };
  }
  getChat(id) { const s = this.index.find(x => x.id === id); return s ? this.readChat(id, s.project) : null; }
  putChat(c) {
    const dir = this.prepare(c.project), full = path.join(dir, c.id + '.json');
    fs.writeFileSync(full + '.tmp', JSON.stringify(c)); fs.renameSync(full + '.tmp', full);
  }
  saveChat(c) {
    if (!c || !ID.test(c.id) || !Array.isArray(c.lanes)) throw new Error('That chat could not be saved.');
    if (c.project && !this.project(c.project)) c.project = '';
    this.putChat(c);
    this.index = [this.summary(c), ...this.index.filter(x => x.id !== c.id)].sort((a, b) => b.updated - a.updated);
    return this.index;
  }
  moveChat(id, pid) {
    const c = this.getChat(id); if (!c) throw new Error('That chat no longer exists.');
    if (pid && !this.project(pid)) throw new Error('That project no longer exists.');
    if (c.project === pid) return this.index;
    const old = path.join(this.chatsIn(c.project), id + '.json');
    c.project = pid; for (const l of c.lanes) l.session = '';       // agents start fresh in the new folder
    this.putChat(c); fs.rmSync(old, { force: true });
    return this.reindex();
  }
  deleteChat(id) {
    const s = this.index.find(x => x.id === id); if (!s) return this.index;
    fs.rmSync(path.join(this.chatsIn(s.project), id + '.json'), { force: true });
    this.index = this.index.filter(x => x.id !== id);
    return this.index;
  }
  deleteAllChats() { for (const c of [...this.index]) this.deleteChat(c.id); return this.index; }
  search(q) {
    q = q.toLowerCase().trim(); if (!q) return [];
    const hits = [];
    for (const s of this.index) {
      const c = this.getChat(s.id); if (!c) continue;
      let snippet = c.title.toLowerCase().includes(q) ? '' : null;
      for (const l of c.lanes) for (const m of l.messages) {
        const i = m.text.toLowerCase().indexOf(q);
        if (i >= 0) { snippet = m.text.slice(Math.max(0, i - 40), i + 80).replace(/\s+/g, ' '); break; }
      }
      if (snippet !== null) hits.push({ ...s, snippet });
      if (hits.length >= 30) break;
    }
    return hits;
  }
}
module.exports = { Store };
