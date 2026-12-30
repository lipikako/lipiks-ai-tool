import { signal, computed, batch } from '@preact/signals';

const L = window.lipiks;
export const boot = signal(null);
export const settings = signal({});
export const keys = signal({});
export const agents = signal({ npm: true, agents: {} });
export const agentsChecked = signal(false);
export const prompts = signal([]);
export const chats = signal([]);
export const projects = signal([]);
export const root = signal('');
export const osDark = signal(true);
export const route = signal({ page: 'home' });
export const palette = signal(false);
export const toasts = signal([]);
export const SUPPORT = 'lipik___';       // Discord username people message for help
export const lastProblem = signal(null);  // shown on the Help page, never sent anywhere
export const ask = signal(null);          // confirmation box
export const modelLists = signal({});
export const webOpen = signal([]);        // websites kept open in the background
export const rev = signal(0);             // bumps when any open chat changes
export const busy = signal({});           // "chat:lane" -> request id
export const drafts = {};
// In a narrow window the menu shrinks by itself; the button can still open it.
const slim = matchMedia('(max-width:1119px)');
export const narrow = signal(slim.matches), narrowOpen = signal(false);
slim.addEventListener('change', e => { narrow.value = e.matches; narrowOpen.value = false; });
const open = new Map();
const waiting = new Map();
let n = 0;
export const uid = () => `${Date.now().toString(36)}-${(++n).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export async function call(name, arg) {
  const r = await L.call(name, arg);
  if (!r.ok) { const e = new Error(r.error); e.fix = r.fix; throw e; }
  return r.value;
}
export const tell = L.tell, on = L.on;
export async function attempt(fn) { try { return await fn(); } catch (e) { toast(e.message, 'bad'); return undefined; } }

export function toast(text, kind = 'ok') {
  if (kind === 'bad') lastProblem.value = { text, at: Date.now() };
  const t = { id: uid(), text, kind };
  toasts.value = [...toasts.value.slice(-2), t];
  setTimeout(() => { toasts.value = toasts.value.filter(x => x.id !== t.id); }, kind === 'bad' ? 7000 : 3200);
}
export const confirmBox = q => new Promise(done => { ask.value = { ...q, done: v => { ask.value = null; done(v); } }; });

// Updates: what the button shows. step is '', checking, latest, new, getting, ready, waiting, installing or failed.
export const update = signal({ step: '' });
on('update', d => { update.value = d.failed ? { step: 'failed', text: d.failed } : update.value.step === 'getting' ? { ...update.value, got: d.got, size: d.size } : update.value; });
let quiet;
export async function checkUpdate(byItself) {
  if (['checking', 'getting', 'installing'].includes(update.value.step)) return;
  clearTimeout(quiet); if (!byItself) update.value = { step: 'checking' };
  try {
    const r = await call('update:check');
    if (r.state === 'new') { update.value = { step: 'new', version: r.version, size: r.size }; if (!byItself) await getUpdate(); return; }
    if (byItself) return;
    if (r.state === 'unset') { update.value = { step: '' }; toast('This copy of Lipiks isn’t connected to an update page yet.', 'bad'); return; }
    update.value = { step: 'latest' }; quiet = setTimeout(() => { if (update.value.step === 'latest') update.value = { step: '' }; }, 6000);
  } catch (e) { if (!byItself) { update.value = { step: '' }; toast(e.message, 'bad'); } }
}
export async function getUpdate() {
  const u = update.value; update.value = { step: 'getting', version: u.version, size: u.size, got: 0 };
  try { await call('update:get'); await installUpdate(); } catch (e) { update.value = { step: 'new', version: u.version, size: u.size }; toast(e.message, 'bad'); }
}
export async function installUpdate(now) {
  const u = update.value; update.value = { ...u, step: 'installing' };
  try { const r = await call('update:install', { now: !!now }); if (r.waiting) update.value = { ...u, step: 'waiting' }; } catch (e) { update.value = { ...u, step: 'new' }; toast(e.message, 'bad'); }
}

export const ais = computed(() => boot.value ? boot.value.ais : []);
export const activeProject = computed(() => projects.value.find(p => p.id === settings.value.project) || null);
export const aiOf = id => ais.value.find(a => a.id === id);
export const theme = computed(() => settings.value.theme === 'system' ? (osDark.value ? 'dark' : 'light') : settings.value.theme);
export const installed = id => !!agents.value.agents[id]?.installed;
export const hasApp = id => !!agents.value.agents[id]?.app;
// Can this AI be messaged from Lipiks' own chat right now?
export const ready = a => a.usesKey ? !!keys.value[a.id] : !!(a.cli && a.cli.chat && installed(a.id));
export const modelOf = id => settings.value.models?.[id] || aiOf(id)?.model || '';

export async function start() {
  const b = await call('boot');
  batch(() => { boot.value = b; settings.value = b.settings; keys.value = b.keys; prompts.value = b.prompts; chats.value = b.chats; projects.value = b.projects; root.value = b.root; osDark.value = b.dark; });
  on('theme', d => { osDark.value = d; });
  on('reply', ({ req, text, think }) => { const w = waiting.get(req); if (w) { w.msg.text = text; w.msg.think = think; rev.value++; } });
  checkAgents();
  if (b.updated) toast(`Lipiks is now version ${b.version}.`);
  setTimeout(() => checkUpdate(true), 4000); setInterval(() => checkUpdate(true), 6 * 36e5);
}
export async function checkAgents() { const r = await attempt(() => call('agents')); if (r) { agents.value = r; agentsChecked.value = true; } return r; }
export async function setSettings(patch) {
  settings.value = { ...settings.value, ...patch };
  const r = await attempt(() => call('settings', patch));
  if (r) { osDark.value = r.dark; if (patch.shortcut && !r.shortcutOk) toast('Another app is already using Ctrl + Shift + Space.', 'bad'); }
}
export const menuSmall = computed(() => narrow.value ? !narrowOpen.value : !settings.value.menuOpen);
export const toggleMenu = () => { if (narrow.value) narrowOpen.value = !narrowOpen.value; else setSettings({ menuOpen: !settings.value.menuOpen }); };
export const setModel = (ai, model) => setSettings({ models: { ...settings.value.models, [ai]: model } });
export async function loadModels(ai) {
  if (modelLists.value[ai] || !keys.value[ai]) return;
  try { const m = await call('models', { ai }); if (m.length) modelLists.value = { ...modelLists.value, [ai]: m }; } catch { /* the built-in list still works */ }
}
export async function saveKey(ai, key) {
  const r = await call('key:save', { ai, key });
  keys.value = r.keys;
  if (r.models.length) {
    modelLists.value = { ...modelLists.value, [ai]: r.models };
    if (!r.models.includes(modelOf(ai))) await setModel(ai, r.models[0]);
  }
  toast(r.kept ? `${aiOf(ai).name} is connected.` : `${aiOf(ai).name} is connected until you close Lipiks. Windows couldn't encrypt the key, so it wasn't saved.`);
}
export async function removeKey(ai) { const r = await attempt(() => call('key:remove', { ai })); if (r) { keys.value = r.keys; toast(`${aiOf(ai).name} key removed.`); } }

export const go = r => { route.value = r; };
export const openAi = id => go({ page: 'ai', ai: id, chat: null });
export function modeOf(a) {
  const m = settings.value.modes?.[a.id];
  if (m && a.modes.includes(m)) return m;
  return a.modes[0];
}
export const setMode = (id, mode) => setSettings({ modes: { ...settings.value.modes, [id]: mode } });

// projects
export function takeProjects(r) {
  const old = Object.fromEntries(projects.value.map(p => [p.id, p]));
  batch(() => { projects.value = r.projects.map(p => ({ ...p, room: old[p.id]?.room })); settings.value = r.settings; if (r.chats) { chats.value = r.chats; refresh(); } if (r.root) root.value = r.root; });
}
// Forget loaded copies of chats whose project changed, unless an AI is writing in them.
function refresh() {
  for (const [id, c] of open) { const s = chats.value.find(x => x.id === id); if (!Object.keys(busy.value).some(k => k.startsWith(id + ':')) && (!s || s.project !== c.project || c.lanes.some(l => l.session))) open.delete(id); }
  const r = route.value; if (r.chat && !chats.value.some(c => c.id === r.chat)) go({ page: 'home' });
  rev.value++;
}
export async function useProject(id) {
  const r = await attempt(() => call('projects:use', { id })); if (!r) return;
  takeProjects(r); toast(id ? `New chats and coding agents will use ${activeProject.value?.name}.` : 'New chats and coding agents aren’t in a project now.');
}
export async function moveChat(id, project) {
  if (Object.keys(busy.value).some(k => k.startsWith(id + ':'))) { toast('Wait for the reply to finish, or stop it first.', 'bad'); return; }
  const l = await attempt(() => call('chat:move', { id, project })); if (!l) return;
  open.delete(id); chats.value = l; await loadChat(id); rev.value++;
  toast(project ? `Chat moved to ${projects.value.find(p => p.id === project)?.name}.` : 'Chat taken out of its project.');
}

// chats
export async function loadChat(id) {
  if (!open.has(id)) { const c = await attempt(() => call('chat:get', { id })); if (!c) return null; open.set(id, c); rev.value++; }
  return open.get(id);
}
export const chatNow = id => open.get(id) || null;
export async function openChat(s) {
  const c = await loadChat(s.id); if (!c) { toast('That chat could not be opened.', 'bad'); return; }
  if (c.lanes.length === 1) { const a = aiOf(c.lanes[0].ai); if (a && modeOf(a) !== 'chat' && a.modes.includes('chat')) setMode(a.id, 'chat'); go({ page: 'ai', ai: c.lanes[0].ai, chat: c.id }); }
  else go({ page: 'group', chat: c.id });
}
async function save(c) { const list = await attempt(() => call('chat:save', { chat: c })); if (list) chats.value = list; }
export async function deleteChat(id) {
  const c = chats.value.find(x => x.id === id);
  if (!(await confirmBox({ title: 'Delete this chat?', text: `“${c?.title || 'This chat'}” will be removed from this PC. This can’t be undone.`, yes: 'Delete chat' }))) return;
  Object.entries(busy.value).forEach(([k, req]) => { if (k.startsWith(id + ':')) call('stop', { req }); });
  const list = await attempt(() => call('chat:delete', { id })); if (!list) return;
  open.delete(id); chats.value = list;
  const r = route.value; if (r.chat === id) go(r.page === 'group' ? { page: 'home' } : { ...r, chat: null });
}
export async function renameChat(id, title) { const c = await loadChat(id); if (c && title.trim()) { c.title = title.trim().slice(0, 80); rev.value++; save(c); } }

const titleFrom = (text, files) => (text.replace(/[#*`>_]/g, '').replace(/\s+/g, ' ').trim() || files?.[0]?.name || 'New chat').slice(0, 60);
export const isBusy = (id, lane) => !!busy.value[`${id}:${lane}`];

export function newChat(aiIds, text, files) {
  const c = { id: uid(), title: titleFrom(text, files), project: settings.value.project || '', created: Date.now(), updated: Date.now(), lanes: aiIds.map(ai => ({ ai, model: modelOf(ai), session: '', messages: [] })) };
  open.set(c.id, c);
  post(c, text, files);
  return c;
}
export function post(c, text, files, only) {
  c.lanes.forEach((lane, i) => {
    if ((only !== undefined && only !== i) || isBusy(c.id, i)) return;
    lane.messages.push({ id: uid(), role: 'user', text, files: files?.length ? files : undefined, at: Date.now() });
    reply(c, i);
  });
}
async function reply(c, i) {
  const lane = c.lanes[i], key = `${c.id}:${i}`, req = uid();
  let history = lane.messages.filter(m => !m.failed || m.text);
  if (!aiOf(lane.ai).usesKey && !lane.session && history.length > 1) {       // a coding agent that hasn't seen this chat yet
    const last = history[history.length - 1], past = history.slice(0, -1).map(m => `${m.role === 'user' ? 'Me' : 'AI'}: ${m.text}`).join('\n\n');
    history = [{ ...last, text: `Earlier in this chat:\n\n${past}\n\nNow answer this:\n\n${last.text}` }];
  }
  const msg = { id: uid(), role: 'assistant', text: '', think: '', model: lane.model, at: Date.now(), writing: true };
  lane.messages.push(msg);
  waiting.set(req, { msg });
  c.updated = Date.now();
  busy.value = { ...busy.value, [key]: req }; rev.value++;
  save(clean(c));
  let r;
  try { r = await call('send', { req, ai: lane.ai, model: lane.model, session: lane.session, project: c.project || '', messages: history.map(m => ({ role: m.role, text: m.text, files: m.files })) }); }
  catch (e) { r = { text: '', think: '', failed: { message: e.message, fix: '' } }; }
  waiting.delete(req);
  Object.assign(msg, { text: r.text, think: r.think || undefined, writing: undefined, ms: Date.now() - msg.at, tokens: r.tokens || undefined, cut: r.cut || undefined, stopped: r.stopped, failed: r.failed });
  if (r.failed) lastProblem.value = { text: r.failed.message, at: Date.now() };
  if (r.session) lane.session = r.session;
  const b = { ...busy.value }; delete b[key]; busy.value = b;
  c.updated = Date.now(); rev.value++;
  if (open.has(c.id)) save(clean(c));
}
const clean = c => ({ ...c, lanes: c.lanes.map(l => ({ ...l, messages: l.messages.filter(m => !(m.writing && !m.text)).map(({ writing, ...m }) => m) })) });
export const stop = (id, i) => { const req = busy.value[`${id}:${i}`]; if (req) call('stop', { req }); };
export function again(c, i) {
  const lane = c.lanes[i];
  while (lane.messages.length && lane.messages[lane.messages.length - 1].role === 'assistant') lane.messages.pop();
  if (lane.messages.length) reply(c, i);
}
export function setLaneModel(c, i, model) { c.lanes[i].model = model; rev.value++; save(clean(c)); }
// Carry a conversation over to a different AI.
export function handOver(c, i, ai) {
  const src = c.lanes[i], last = [...src.messages].reverse().find(m => m.role === 'user');
  if (!last) return;
  const upTo = src.messages.slice(0, src.messages.lastIndexOf(last) + 1).map(m => ({ ...m, id: uid() }));
  const n = { id: uid(), title: c.title, project: c.project || '', created: Date.now(), updated: Date.now(), lanes: [{ ai, model: modelOf(ai), session: '', messages: upTo }] };
  open.set(n.id, n); reply(n, 0); openChat(n);
}
// Take one AI out of a group chat and carry on with it alone.
export function splitOff(c, i) {
  const l = c.lanes[i];
  const n = { id: uid(), title: c.title, project: c.project || '', created: Date.now(), updated: Date.now(), lanes: [{ ...l, messages: l.messages.filter(m => !m.writing).map(m => ({ ...m })) }] };
  open.set(n.id, n); save(clean(n)).then(() => openChat(n));
}
