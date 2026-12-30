import { useEffect, useRef, useState } from 'preact/hooks';
import { Plus, Trash2, Search, ExternalLink, MessageSquare, FileText, Settings2, House, HardDrive, LifeBuoy, Copy } from 'lucide-preact';
import * as S from './state.js';
import { Tile, Toggle, Logo, ago, UpdateButton } from './parts.jsx';
import { KeyForm } from './chat.jsx';
import { FolderRow } from './agent.jsx';

const TABS = [['keys', 'Connections'], ['look', 'Look'], ['chat', 'Chat'], ['agents', 'Coding agents'], ['app', 'App and data']];
export function Settings({ tab = 'keys', ai }) {
  const s = S.settings.value, set = S.setSettings;
  const [edit, setEdit] = useState(ai || ''), [ins, setIns] = useState(s.instructions);
  useEffect(() => { if (ai) setEdit(ai); }, [ai]);
  const withKeys = S.ais.value.filter(a => a.usesKey), withCli = S.ais.value.filter(a => a.cli);
  return <section class="page"><h1>Settings</h1>
    <div class="tabs" role="tablist">{TABS.map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => S.go({ page: 'settings', tab: k })}>{n}</button>)}</div>
    {tab === 'keys' && <div class="set">
      <p class="lead">A key lets you message an AI inside Lipiks. Keys are encrypted by Windows, stay on this PC, and are only sent to the company they belong to.</p>
      {withKeys.map(a => <div class="keyrow" key={a.id}><Tile ai={a} size={34} /><div class="keymain"><b>{a.name}</b><small>{S.keys.value[a.id] ? `Connected, using ${S.modelOf(a.id)}` : 'No key yet'}</small>
        {edit === a.id && <><KeyForm ai={a.id} focus done={() => setEdit('')} /><button class="link" onClick={() => S.call('open', { url: a.keyUrl })}>Get a key from {a.maker} <ExternalLink size={14} /></button></>}</div>
        <div class="row">{S.keys.value[a.id] && <button class="btn small" onClick={async () => { if (await S.confirmBox({ title: `Remove your ${a.name} key?`, text: 'You’ll need to paste it again to message this AI here. The key itself keeps working until you delete it on their site.', yes: 'Remove key' })) S.removeKey(a.id); }}>Remove</button>}
          <button class="btn small" aria-expanded={edit === a.id} onClick={() => setEdit(edit === a.id ? '' : a.id)}>{edit === a.id ? 'Cancel' : S.keys.value[a.id] ? 'Change' : 'Add key'}</button></div></div>)}
    </div>}
    {tab === 'look' && <div class="set">
      <div class="setrow"><span><b>Theme</b></span><div class="seg" role="radiogroup" aria-label="Theme">{[['dark', 'Dark'], ['light', 'Light'], ['system', 'Match Windows']].map(([k, n]) => <button key={k} role="radio" aria-checked={s.theme === k} onClick={() => set({ theme: k })}>{n}</button>)}</div></div>
      <label class="setrow"><span><b>Chat text size</b><small>{s.textSize} px</small></span><input type="range" min="13" max="20" value={s.textSize} onInput={e => set({ textSize: +e.currentTarget.value })} /></label>
      <Toggle label="Show the full menu" hint="Turn off to shrink it to icons" on={s.menuOpen} set={v => set({ menuOpen: v })} />
    </div>}
    {tab === 'chat' && <div class="set">
      <label class="field"><b>Your instructions</b><small>Sent with every chat inside Lipiks, to every AI. Websites and terminals don’t get this.</small>
        <textarea rows={6} value={ins} placeholder="For example: keep answers short, use British spelling, I’m on Windows 11." onInput={e => setIns(e.currentTarget.value)} onBlur={() => ins !== s.instructions && set({ instructions: ins })} /></label>
      <Toggle label="Enter sends the message" hint="When off, use Ctrl + Enter. Shift + Enter always adds a new line." on={s.enterSends} set={v => set({ enterSends: v })} />
    </div>}
    {tab === 'agents' && <div class="set"><FolderRow />
      {withCli.map(a => <div class="keyrow" key={a.id}><Tile ai={a} size={34} /><div class="keymain"><b>{a.name}</b><small>{!S.agentsChecked.value ? 'Checking' : S.installed(a.id) ? 'Installed' : S.hasApp(a.id) ? 'Desktop app installed' : 'Not installed'}</small></div>
        <button class="btn small" onClick={() => { S.setMode(a.id, 'term'); S.openAi(a.id); }}>{S.installed(a.id) ? 'Open' : 'Set up'}</button></div>)}
      <button class="btn" onClick={async () => { if (await S.checkAgents()) S.toast('Checked again.'); }}>Check again</button></div>}
    {tab === 'app' && <div class="set">
      <Toggle label="Open with Ctrl + Shift + Space" hint="Works from any app" on={s.shortcut} set={v => set({ shortcut: v })} />
      <Toggle label="Keep running when closed" hint="Lipiks stays by the clock until you quit it there" on={s.tray} set={v => set({ tray: v })} />
      <Toggle label="Start with Windows" on={s.startup} set={v => set({ startup: v })} />
      <div class="setrow"><span><b>Projects and space</b><small>Choose where projects are saved and see what’s using space</small></span><button class="btn small" onClick={() => S.go({ page: 'projects' })}>Open Projects</button></div>
      <div class="setrow"><span><b>Your chats</b><small>{S.chats.value.length} saved on this PC</small></span><div class="row"><button class="btn small" onClick={() => S.call('data:open')}>Open the folder</button>
        <button class="btn small danger" disabled={!S.chats.value.length} onClick={async () => { if (await S.confirmBox({ title: 'Delete every chat?', text: `All ${S.chats.value.length} chats will be removed from this PC, including the ones inside projects. Other project files stay. This can’t be undone.`, yes: 'Delete all chats' })) { const l = await S.attempt(() => S.call('chat:deleteAll')); if (l) { S.chats.value = l; S.toast('All chats deleted.'); } } }}>Delete all</button></div></div>
      <div class="setrow"><span><b>Website sign-ins</b><small>Signs you out of every website opened inside Lipiks</small></span><button class="btn small" onClick={async () => { if (await S.confirmBox({ title: 'Sign out of every website?', text: 'You’ll need to sign in again the next time you open one inside Lipiks.', yes: 'Sign out' })) { await S.attempt(() => S.call('web:clear')); S.webOpen.value = []; S.toast('Signed out of every website.'); } }}>Sign out</button></div>
      <div class="about"><Logo size={52} /><div><b>Lipiks AI Tool</b><p>Version {S.boot.value.version}</p><p>Lipiks is independent. The AIs belong to their own companies, and each has its own terms and prices.</p></div><UpdateButton cls="btn" /></div>
    </div>}
  </section>;
}

export function Prompts() {
  const list = S.prompts.value, [sel, setSel] = useState(list[0]?.id || '');
  const p = list.find(x => x.id === sel);
  const save = l => { S.prompts.value = l; clearTimeout(save.t); save.t = setTimeout(() => S.attempt(() => S.call('prompts', { list: S.prompts.value })), 400); };
  const edit = patch => save(list.map(x => x.id === sel ? { ...x, ...patch } : x));
  const add = () => { const n = { id: S.uid(), title: 'New prompt', text: '' }; save([n, ...list]); setSel(n.id); };
  return <section class="page wide"><div class="pagehead"><div><h1>Saved prompts</h1><p class="lead">Type / in any message box to use one.</p></div><button class="btn main" onClick={add}><Plus size={16} /> New prompt</button></div>
    {list.length ? <div class="prompts"><div class="plist">{list.map(x => <button key={x.id} aria-current={x.id === sel} onClick={() => setSel(x.id)}><b>{x.title || 'Untitled'}</b><span>{x.text.slice(0, 80) || 'Empty'}</span></button>)}</div>
      {p && <div class="pedit"><label class="field"><b>Name</b><input value={p.title} onInput={e => edit({ title: e.currentTarget.value })} /></label><label class="field fill"><b>Prompt</b><textarea value={p.text} placeholder="Write what the AI should do. Your own text goes after it." onInput={e => edit({ text: e.currentTarget.value })} /></label>
        <div class="row"><button class="btn danger" onClick={async () => { if (await S.confirmBox({ title: 'Delete this prompt?', text: `“${p.title}” will be removed. This can’t be undone.`, yes: 'Delete prompt' })) { const l = list.filter(x => x.id !== p.id); save(l); setSel(l[0]?.id || ''); } }}><Trash2 size={15} /> Delete</button></div></div>}</div>
      : <div class="connect"><h1>No saved prompts</h1><p class="lead">Save the things you ask often, then reuse them with any AI.</p></div>}
  </section>;
}

export function Help() {
  const b = S.boot.value, p = S.lastProblem.value;
  const names = f => S.ais.value.filter(f).map(a => a.name).join(', ') || 'none';
  const details = [`Lipiks AI Tool ${b.version}`, b.system, `Keys added: ${names(a => S.keys.value[a.id])}`, `Programs installed: ${names(a => a.cli && S.installed(a.id))}`, ...(b.terminal ? [] : ['Built-in terminal: not working']),
    `Last problem: ${p ? `${p.text} (${new Date(p.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})` : 'none since opening'}`].join('\n');
  const copy = async (t, m) => { await navigator.clipboard.writeText(t); S.toast(m); };
  return <section class="page help"><h1>Need help?</h1><p class="lead">Message Lipiks on Discord.</p>
    <div class="handle"><b>{S.SUPPORT}</b><button class="btn" onClick={() => copy(S.SUPPORT, 'Username copied.')}><Copy size={15} /> Copy username</button><button class="btn main" onClick={() => S.attempt(() => S.call('support:discord'))}>Open Discord <ExternalLink size={14} /></button></div>
    <p class="quiet">In Discord, choose Add Friend and paste the username. It ends in three underscores. You can message once the request is accepted, or straight away if you share a server.</p>
    <h2>Send these details too</h2><p class="lead">They help find the problem faster. Your keys and chats aren’t included, and nothing is sent until you paste it.</p>
    <pre class="details">{details}</pre><button class="btn" onClick={() => copy(details, 'Details copied. Paste them into your Discord message.')}><Copy size={15} /> Copy details</button>
  </section>;
}

export function Palette() {
  const [q, setQ] = useState(''), [hits, setHits] = useState([]), [at, setAt] = useState(0), ref = useRef(), list = useRef();
  useEffect(() => { ref.current.showModal(); }, []);
  useEffect(() => { let live = true; const t = setTimeout(async () => { const r = q.trim() ? await S.attempt(() => S.call('chat:search', { q })) : S.chats.value.slice(0, 6); if (live) { setHits(r || []); } }, q ? 120 : 0); setAt(0); return () => { live = false; clearTimeout(t); }; }, [q]);
  const close = () => { S.palette.value = false; };
  const has = t => t.toLowerCase().includes(q.toLowerCase().trim());
  const items = [
    ...S.ais.value.filter(a => has(a.name)).map((a, i) => ({ k: a.id, icon: <Tile ai={a} size={24} />, t: a.name, h: `Ctrl + ${S.ais.value.indexOf(a) + 1}`, go: () => S.openAi(a.id) })),
    ...[['Home', House, () => S.go({ page: 'home' }), 'Ctrl + 0'], ['Projects', HardDrive, () => S.go({ page: 'projects' }), ''], ['Saved prompts', FileText, () => S.go({ page: 'prompts' }), ''], ['Help', LifeBuoy, () => S.go({ page: 'help' }), ''], ['Settings', Settings2, () => S.go({ page: 'settings' }), 'Ctrl + ,']].filter(x => has(x[0])).map(([t, I, go, h]) => ({ k: t, icon: <I size={18} />, t, h, go })),
    ...S.prompts.value.filter(p => q.trim() && has(p.title)).slice(0, 5).map(p => ({ k: p.id, icon: <FileText size={18} />, t: p.title, h: 'Saved prompt', go: () => S.go({ page: 'prompts' }) })),
    ...hits.map(c => ({ k: c.id, icon: c.ais.length === 1 ? <Tile ai={c.ais[0]} size={24} /> : <MessageSquare size={18} />, t: c.title, s: c.snippet, h: ago(c.updated), go: () => S.openChat(c) }))
  ];
  const run = i => { if (items[i]) { close(); items[i].go(); } };
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [at]);
  return <dialog class="palette" ref={ref} onCancel={close} onClick={e => { if (e.target === ref.current) close(); }}><div>
    <label class="find"><Search size={18} /><input autofocus value={q} onInput={e => setQ(e.currentTarget.value)} placeholder="Search AIs, chats and prompts" aria-label="Search AIs, chats and prompts"
      onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt(Math.min(at + 1, items.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setAt(Math.max(at - 1, 0)); } if (e.key === 'Enter') run(at); }} /></label>
    <div class="hits" ref={list} role="listbox">{items.map((x, i) => <button key={x.k} role="option" aria-selected={i === at} onMouseMove={() => at !== i && setAt(i)} onClick={() => run(i)}>{x.icon}<span><b>{x.t}</b>{x.s && <small>{x.s}</small>}</span><kbd>{x.h}</kbd></button>)}
      {!items.length && <p class="quiet">Nothing matches “{q}”.</p>}</div>
  </div></dialog>;
}
