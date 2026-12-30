import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { House, Search, FileText, Settings2, Plus, PanelLeft, MoreHorizontal, Trash2, Download, Pencil, Folder, FolderInput, HardDrive, LifeBuoy } from 'lucide-preact';
import '@fontsource-variable/funnel-display/wght.css';
import '@fontsource-variable/funnel-sans/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import '@xterm/xterm/css/xterm.css';
import './styles.css';
import * as S from './state.js';
import { Logo, Tile, Pop, Toasts, Confirm, UpdateButton } from './parts.jsx';
import { Home } from './home.jsx';
import { ChatMode, Group, ModelPick } from './chat.jsx';
import { Webs, TermMode } from './agent.jsx';
import { Settings, Prompts, Palette, Help } from './pages.jsx';
import { Projects, ProjectPick, NewProject } from './projects.jsx';

const MODE = { chat: 'Chat', web: 'Website', term: 'Terminal' };

function Recent({ list, active }) {
  const [all, setAll] = useState(false);
  return <div class="recent">{(all ? list : list.slice(0, 6)).map(c => <button key={c.id} aria-current={c.id === active} title={c.title} onClick={() => S.openChat(c)}>{c.title}</button>)}
    {list.length > 6 && <button class="more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${list.length}`}</button>}</div>;
}

function MenuBar() {
  const r = S.route.value, small = S.menuSmall.value;
  const groups = S.chats.value.filter(c => c.ais.length > 1);
  const row = (a) => { const on = r.page === 'ai' && r.ai === a.id, ok = S.ready(a) || (!a.usesKey && !a.cli.chat && S.installed(a.id)), mine = S.chats.value.filter(c => c.ais.length === 1 && c.ais[0] === a.id);
    return <div key={a.id} class={'mrow' + (on ? ' on' : '')} style={{ '--ch': a.colour }}>
      <button class="mi" aria-current={on ? 'page' : undefined} title={`${a.name}, Ctrl + ${S.ais.value.indexOf(a) + 1}`} onClick={() => S.openAi(a.id)}><Tile ai={a} /><span class="lbl">{a.name}</span>{ok && <span class="live" title="Ready to message" />}</button>
      {on && !small && mine.length > 0 && S.modeOf(a) === 'chat' && <Recent list={mine} active={r.chat} />}</div>; };
  const item = (page, I, label, on) => <button class="mi" aria-current={on ? 'page' : undefined} title={label} onClick={() => S.go({ page })}><I size={19} /><span class="lbl">{label}</span></button>;
  return <nav class={'menu' + (small ? ' small' : '')} aria-label="Main menu">
    {item('home', House, 'Home', r.page === 'home')}
    {!small && groups.length > 0 && (r.page === 'home' || r.page === 'group') && <Recent list={groups} active={r.chat} />}
    {item('projects', HardDrive, 'Projects', r.page === 'projects')}
    <h2>Chat</h2>{S.ais.value.filter(a => a.group === 'chat').map(row)}
    <h2>Coding agents</h2>{S.ais.value.filter(a => a.group === 'code').map(row)}
    <span class="grow" />
    <UpdateButton cls="mi" />
    {item('prompts', FileText, 'Saved prompts', r.page === 'prompts')}
    {item('help', LifeBuoy, 'Help', r.page === 'help')}
    {item('settings', Settings2, 'Settings', r.page === 'settings')}
  </nav>;
}

function ChatMenu({ id }) {
  const [name, setName] = useState(null), [mv, setMv] = useState(false); const c = S.chats.value.find(x => x.id === id);
  if (!c) return null;
  return <Pop align="right" button={p => <button class="icon" aria-label="Chat options" title="Chat options" aria-expanded={p.on} onClick={() => { setName(null); setMv(false); p.toggle(); }}><MoreHorizontal size={18} /></button>}>
    {close => mv ? <><p class="pop-title">Move this chat to</p><div class="scroll">{[{ id: '', name: 'No project' }, ...S.projects.value].filter(p => p.id !== c.project && !p.missing).map(p => <button role="menuitem" key={p.id} onClick={() => { close(); S.moveChat(id, p.id); }}><Folder size={16} /><span class="cut">{p.name}</span></button>)}</div></> : name !== null ? <form class="own" onSubmit={e => { e.preventDefault(); S.renameChat(id, name); close(); }}><input autofocus value={name} aria-label="Chat name" onInput={e => setName(e.currentTarget.value)} /><button class="btn small">Rename</button></form>
      : <><button role="menuitem" onClick={() => setName(c.title)}><Pencil size={16} />Rename</button>
        {S.projects.value.length > 0 && <button role="menuitem" onClick={() => setMv(true)}><FolderInput size={16} />Move to a project</button>}
        <button role="menuitem" onClick={() => { close(); S.attempt(async () => { if (await S.call('chat:export', { id })) S.toast('Chat saved.'); }); }}><Download size={16} />Save as a file</button>
        <button role="menuitem" class="bad" onClick={() => { close(); S.deleteChat(id); }}><Trash2 size={16} />Delete chat</button></>}
  </Pop>;
}

function AiPage({ a, chat }) {
  S.rev.value;
  const mode = S.modeOf(a), c = chat && S.chatNow(chat);
  const home = c && S.projects.value.find(p => p.id === c.project);
  return <section class="ai" style={{ '--ch': a.colour }}>
    <header class="head"><Tile ai={a} size={32} /><h1>{a.name}</h1>
      {mode === 'chat' && a.usesKey && (S.ready(a) || c) && <ModelPick ai={a.id} value={c ? c.lanes[0].model : S.modelOf(a.id)} set={m => { S.setModel(a.id, m); if (c) S.setLaneModel(c, 0, m); }} />}
      {mode === 'chat' && home && <span class="inproj" title={home.path}><Folder size={14} /><span>{home.name}</span></span>}
      <span class="grow" />
      {a.modes.length > 1 && <div class="seg" role="radiogroup" aria-label={`How to use ${a.name}`}>{a.modes.map(m => <button key={m} role="radio" aria-checked={mode === m} onClick={() => S.setMode(a.id, m)}>{MODE[m]}</button>)}</div>}
      {mode === 'chat' && chat && <><button class="btn" onClick={() => S.openAi(a.id)}><Plus size={16} /> New chat</button><ChatMenu id={chat} /></>}
    </header>
    <div class="body">{mode === 'chat' && <ChatMode a={a} chatId={chat} />}{mode === 'term' && <TermMode key={a.id} a={a} />}</div>
  </section>;
}

function App() {
  useEffect(() => { S.start(); }, []);
  const b = S.boot.value, r = S.route.value, th = S.theme.value;
  useEffect(() => { document.documentElement.dataset.theme = th || 'dark'; }, [th]);
  useEffect(() => { document.documentElement.style.setProperty('--chat', (S.settings.value.textSize || 15) + 'px'); }, [S.settings.value.textSize]);
  useEffect(() => {
    const h = e => {
      if (!e.ctrlKey || e.altKey || e.shiftKey) return;
      const k = e.key.toLowerCase(), list = S.ais.value;
      if (k === 'k') S.palette.value = !S.palette.value;
      else if (k === 'n') { const x = S.route.value; x.page === 'ai' ? S.openAi(x.ai) : S.go({ page: 'home' }); }
      else if (k === ',') S.go({ page: 'settings' });
      else if (k === '0') S.go({ page: 'home' });
      else if (/^[1-9]$/.test(k) && list[k - 1]) S.openAi(list[k - 1].id);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h);
  }, []);
  if (!b) return null;
  const a = r.page === 'ai' ? S.aiOf(r.ai) : null, web = a && S.modeOf(a) === 'web' ? a.id : null;
  const g = r.page === 'group' ? S.chats.value.find(c => c.id === r.chat) : null;
  return <div class="app">
    <div class="bar"><button class="icon" aria-label="Show or shrink the menu" title="Show or shrink the menu" onClick={S.toggleMenu}><PanelLeft size={18} /></button>
      <span class="brand"><Logo size={30} /><span class="names"><span><b>Lipiks</b> AI Tool</span><small>Version {b.version}</small></span></span>
      <ProjectPick />
      <button class="search" onClick={() => { S.palette.value = true; }}><Search size={15} /><span>Search</span><kbd>Ctrl K</kbd></button></div>
    <MenuBar />
    <main>
      {r.page === 'home' && <Home />}
      {a && <AiPage a={a} chat={r.chat} />}
      {r.page === 'group' && <><header class="head"><h1 class="t">{g?.title || 'Group chat'}</h1><span class="grow" /><button class="btn" onClick={() => S.go({ page: 'home' })}><Plus size={16} /> New chat</button><ChatMenu id={r.chat} /></header><Group id={r.chat} /></>}
      {r.page === 'projects' && <Projects />}
      {r.page === 'prompts' && <Prompts />}
      {r.page === 'help' && <Help />}
      {r.page === 'settings' && <Settings tab={r.tab} ai={r.ai} />}
      <Webs active={web} />
    </main>
    {S.palette.value && <Palette />}<NewProject /><Confirm /><Toasts />
  </div>;
}
render(<App />, document.getElementById('root'));
