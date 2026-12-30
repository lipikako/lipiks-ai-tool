import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { Folder, FolderOpen, FolderPlus, Plus, Check, ChevronDown, ChevronRight, MoreHorizontal, HardDrive, Pencil, Trash2, FolderInput, X, RefreshCw, FolderSearch } from 'lucide-preact';
import * as S from './state.js';
import { Pop, Tile, ago } from './parts.jsx';

export const size = b => { if (!(b >= 0)) return ''; if (b < 1024) return `${b} bytes`; const u = ['KB', 'MB', 'GB', 'TB']; let i = -1; do { b /= 1024; i++; } while (b >= 1024 && i < 3); return `${b >= 100 || i === 0 ? Math.round(b) : b.toFixed(1)} ${u[i]}`; };
const room = r => r ? `${size(r.free)} free on ${r.drive}` : '';
const making = signal(false), live = signal({}), measuring = signal({}), moving = signal('');
S.on('size', d => { live.value = { ...live.value, [d.id]: d }; });
S.on('moving', d => { moving.value = d.id; });

async function measure(id) {
  measuring.value = { ...measuring.value, [id]: true };
  const r = await S.attempt(() => S.call('projects:size', { id }));
  const m = { ...measuring.value }; delete m[id]; measuring.value = m;
  const l = { ...live.value }; delete l[id]; live.value = l;
  if (r && r.size) S.projects.value = S.projects.value.map(p => p.id === id ? { ...p, size: r.size, room: r.room, missing: false } : p);
  else if (r && r.missing) S.projects.value = S.projects.value.map(p => p.id === id ? { ...p, missing: true } : p);
}

// Picks which project new chats and coding agents use.
export function ProjectPick({ cls = 'projpick' }) {
  const now = S.activeProject.value;
  return <Pop cls={cls} button={p => <button class="pick" aria-expanded={p.on} title={now ? now.path : 'New chats and coding agents aren’t in a project'} onClick={p.toggle}><Folder size={16} /><span>{now ? now.name : 'No project'}</span><ChevronDown size={14} /></button>}>
    {close => { const pick = id => { close(); S.useProject(id); }; return <><div class="scroll">
      <button role="menuitemradio" aria-checked={!now} onClick={() => pick('')}><span class="tick">{!now && <Check size={15} />}</span>No project</button>
      {S.projects.value.map(p => <button role="menuitemradio" aria-checked={now?.id === p.id} key={p.id} title={p.path} disabled={p.missing} onClick={() => pick(p.id)}><span class="tick">{now?.id === p.id && <Check size={15} />}</span><span class="cut">{p.name}</span></button>)}</div>
      <div class="popend"><button role="menuitem" onClick={() => { close(); making.value = true; }}><FolderPlus size={16} />New project</button><button role="menuitem" onClick={() => { close(); S.go({ page: 'projects' }); }}><HardDrive size={16} />See all and their space</button></div></>; }}
  </Pop>;
}

export function NewProject() {
  const on = making.value, ref = useRef(), [name, setName] = useState(''), [at, setAt] = useState(null), [err, setErr] = useState(''), [wait, setWait] = useState(false);
  useEffect(() => { if (!on) return; setName(''); setErr(''); setWait(false); ref.current?.showModal(); S.attempt(async () => setAt(await S.call('projects:room'))); }, [on]);
  if (!on) return null;
  const close = () => { making.value = false; }, sep = S.boot.value.windows ? '\\' : '/';
  const clean = name.replace(/[<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim();
  const make = async e => { e.preventDefault(); setErr(''); setWait(true); try { const r = await S.call('projects:create', { name, root: at?.root }); S.takeProjects(r); close(); S.toast(`${clean} is ready. New chats and coding agents will use it.`); } catch (x) { setErr(x.message); setWait(false); } };
  const other = () => S.attempt(async () => { const r = await S.call('projects:add'); if (r) { S.takeProjects(r); close(); S.toast('Project added.'); } });
  return <dialog ref={ref} class="confirm newproj" onCancel={e => { e.preventDefault(); close(); }}><form onSubmit={make}>
    <h2>New project</h2>
    <label class="field"><b>Name</b><input autofocus value={name} maxLength={80} onInput={e => setName(e.currentTarget.value)} placeholder="For example, Server plugin" /></label>
    <div class="field"><b>Save it in</b><div class="where"><HardDrive size={18} /><span><b title={at?.root}>{at?.root || ''}</b><small>{room(at?.room)}</small></span>
      <button type="button" class="btn small" onClick={() => S.attempt(async () => { const r = await S.call('projects:pickRoot', {}); if (r) setAt(r); })}>Choose</button></div>
      {clean && at && <p class="quiet">Lipiks will make <span class="path">{at.root.replace(/[\\/]$/, '')}{sep}{clean}</span></p>}</div>
    {err && <p class="bad" role="alert">{err}</p>}
    <div class="row"><button type="button" class="link" onClick={other}>Add a folder you already have</button><span class="grow" /><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn main" disabled={!clean || !at || wait}>{wait ? 'Creating' : 'Create project'}</button></div>
  </form></dialog>;
}

function Row({ p, max }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(null);
  const now = S.activeProject.value?.id === p.id, busy = measuring.value[p.id], l = live.value[p.id], s = p.size, bytes = busy && l ? l.bytes : s?.bytes;
  const chats = S.chats.value.filter(c => c.project === p.id), shift = moving.value === p.id;
  const act = (label, fn) => S.attempt(async () => { const r = await fn(); moving.value = ''; if (r) { S.takeProjects(r); if (label) S.toast(r.left ? 'Project moved. Some old files were in use, so the old folder is still there. You can delete it.' : label); } return r; }).finally(() => { moving.value = ''; });
  const drive = async () => {
    moving.value = p.id; const r = await act('Project moved.', () => S.call('projects:move', { id: p.id })); if (r) measure(p.id);
  };
  return <li class={'proj' + (now ? ' now' : '')}>
    <div class="projtop">
      <button class="projmain" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronRight size={17} class={'turn' + (open ? ' down' : '')} />
        <span class="projname"><b>{p.name}{now && <em>In use</em>}</b><small title={p.path}>{shift ? 'Moving. Keep Lipiks open until it finishes.' : p.missing ? `Can’t find ${p.path}` : p.path}</small></span>
        <span class="projsize">{p.missing ? '' : <><b>{bytes >= 0 ? size(bytes) : 'Measuring'}</b><small>{busy ? 'Measuring' : s ? `${s.files.toLocaleString()} ${s.files === 1 ? 'file' : 'files'}` : ''}</small></>}</span></button>
      <Pop align="right" button={o => <button class="icon" aria-label={`Options for ${p.name}`} title="Options" aria-expanded={o.on} onClick={() => { setName(null); o.toggle(); }}><MoreHorizontal size={18} /></button>}>
        {close => name !== null ? <form class="own" onSubmit={e => { e.preventDefault(); close(); act('Renamed in Lipiks. The folder on your PC keeps its name.', () => S.call('projects:rename', { id: p.id, name })); }}><input autofocus value={name} aria-label="Project name" onInput={e => setName(e.currentTarget.value)} /><button class="btn small">Rename</button></form> : <>
          {!p.missing && <><button role="menuitem" onClick={() => { close(); S.call('projects:open', { id: p.id }); }}><FolderOpen size={16} />Open the folder</button>
            <button role="menuitem" onClick={() => { close(); drive(); }}><FolderInput size={16} />Move somewhere else</button></>}
          <button role="menuitem" onClick={() => setName(p.name)}><Pencil size={16} />Rename</button>
          <button role="menuitem" onClick={async () => { close(); if (await S.confirmBox({ title: `Take ${p.name} off this list?`, text: 'The folder and everything in it stays on your PC. You can add it back later.', yes: 'Take off the list' })) act('Taken off the list. Its files are still on your PC.', () => S.call('projects:remove', { id: p.id })); }}><X size={16} />Take off this list</button>
          {!p.missing && <button role="menuitem" class="bad" onClick={async () => { close(); if (await S.confirmBox({ title: `Delete ${p.name}?`, text: `The whole folder${s ? ` (${size(s.bytes)})` : ''} and its ${chats.length ? `${chats.length} ${chats.length === 1 ? 'chat' : 'chats'}` : 'files'} go to the Recycle Bin. The space comes back once you empty it.`, yes: 'Delete project' })) act('Project moved to the Recycle Bin.', () => S.call('projects:delete', { id: p.id })); }}><Trash2 size={16} />Delete project</button>}</>}
      </Pop>
    </div>
    {!p.missing && <div class={'meter' + (busy ? ' busy' : '')} aria-hidden="true"><i style={{ width: `${Math.max(bytes ? 0.6 : 0, Math.min(100, 100 * (bytes || 0) / (max || 1)))}%` }} /></div>}
    {p.missing && <div class="row lost"><p class="quiet">If it’s on another drive, plug that in. If you moved it, show Lipiks where it is now.</p><button class="btn small" onClick={() => act('Found it.', () => S.call('projects:locate', { id: p.id })).then(r => r && measure(p.id))}><FolderSearch size={15} /> Find the folder</button></div>}
    {open && !p.missing && <div class="projmore">
      <div><h3>What’s using the space</h3>{s ? s.top.length ? <table><tbody>{s.top.map(t => <tr key={t.name}><td>{t.dir ? <Folder size={15} /> : <span class="nofold" />}<span>{t.name === '.lipiks' ? 'Chats saved by Lipiks' : t.name}</span></td><td>{size(t.bytes)}</td></tr>)}</tbody></table> : <p class="quiet">This project is empty.</p> : <p class="quiet">Measuring</p>}
        {s?.changed > 0 && <p class="quiet">Last changed {ago(s.changed)}</p>}{s?.skipped > 0 && <p class="quiet">Windows wouldn’t let Lipiks look inside {s.skipped} {s.skipped === 1 ? 'item' : 'items'}, so the real size may be bigger.</p>}</div>
      <div><h3>Chats</h3>{chats.length ? <div class="projchats">{chats.slice(0, 6).map(c => <button key={c.id} onClick={() => S.openChat(c)}><Tile ai={c.ais[0]} size={20} /><span>{c.title}</span></button>)}{chats.length > 6 && <p class="quiet">And {chats.length - 6} more. Use Search to find them.</p>}</div> : <p class="quiet">None yet. New chats are saved here while this project is in use.</p>}
        {now ? <button class="btn small" onClick={() => S.useProject('')}>Stop using it</button> : <button class="btn small main" onClick={() => S.useProject(p.id)}>Use this project</button>}</div>
    </div>}
  </li>;
}

export function Projects() {
  const list = S.projects.value, [own, setOwn] = useState(null), [base, setBase] = useState(null);
  const own_ = async () => { const r = await S.attempt(() => S.call('space')); if (r) setOwn(r); };
  const all = async () => { own_(); S.attempt(async () => setBase(await S.call('projects:room'))); for (const p of S.projects.value) if (!p.missing) await measure(p.id); };
  useEffect(() => { all(); }, []);
  const ids = list.map(p => p.id).join();
  useEffect(() => { for (const p of S.projects.value) if (!p.missing && !p.size && !measuring.value[p.id]) measure(p.id); }, [ids]);
  const known = list.filter(p => p.size && !p.missing), total = known.reduce((n, p) => n + p.size.bytes, 0), max = Math.max(1, ...known.map(p => p.size.bytes));
  const sorted = [...list].sort((a, b) => (b.size?.bytes || 0) - (a.size?.bytes || 0));
  const busy = Object.keys(measuring.value).length > 0;
  return <section class="page projects"><div class="pagehead"><div><h1>Projects</h1><p class="lead">{known.length ? `${known.length === 1 ? 'Your project uses' : `Your ${known.length} projects use`} ${size(total)}.` : 'A project is a folder on your PC that keeps its files and chats together.'}</p></div>
    <div class="row">{list.length > 0 && <button class="btn" disabled={busy} onClick={all}><RefreshCw size={15} /> {busy ? 'Measuring' : 'Measure again'}</button>}<button class="btn main" onClick={() => { making.value = true; }}><Plus size={16} /> New project</button></div></div>
    {list.length ? <ul class="projlist">{sorted.map(p => <Row key={p.id} p={p} max={max} />)}</ul>
      : <div class="noproj"><p class="lead">While a project is in use, coding agents work in its folder and new chats are saved there.</p><button class="link" onClick={() => S.attempt(async () => { const r = await S.call('projects:add'); if (r) { S.takeProjects(r); S.toast('Project added.'); } })}>Add a folder you already have</button></div>}
    <div class="set">
      <div class="setrow"><span><b>Save new projects in</b><small class="path">{base?.root || S.root.value}</small><small>{room(base?.room)}</small></span><button class="btn small" onClick={() => S.attempt(async () => { const r = await S.call('projects:pickRoot', { remember: true }); if (r) { S.settings.value = r.settings; S.root.value = r.root; setBase(r); own_(); S.toast('New projects will be saved there.'); } })}>Change</button></div>
      <div class="setrow"><span><b>Files outside any project</b><small>{own ? size(own.loose) : 'Measuring'} made by coding agents while no project was in use</small></span><button class="btn small" onClick={() => S.attempt(() => S.call('projects:open', { id: '' }))}>Open the folder</button></div>
      <div class="setrow"><span><b>Lipiks itself</b><small>{own ? `${size(own.all)} in total: ${size(own.chats)} of chats outside projects, ${size(own.web)} from websites` : 'Measuring'}</small></span><button class="btn small" onClick={() => S.attempt(async () => { await S.call('web:cache'); await own_(); S.toast('Temporary website files cleared. You’re still signed in.'); })}>Clear website files</button></div>
    </div>
  </section>;
}
