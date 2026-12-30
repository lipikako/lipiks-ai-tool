import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowLeft, ArrowRight, RotateCw, House, ExternalLink, FolderOpen, Square, Download, Play } from 'lucide-preact';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { signal } from '@preact/signals';
import * as S from './state.js';
import { ProjectPick } from './projects.jsx';

// Websites stay loaded when you switch away, so you come back to where you were.
export function Webs({ active }) {
  useEffect(() => { if (active && !S.webOpen.value.includes(active)) S.webOpen.value = [...S.webOpen.value, active]; }, [active]);
  return <>{S.webOpen.value.map(id => <Web key={id} a={S.aiOf(id)} shown={id === active} />)}</>;
}
function Web({ a, shown }) {
  const view = useRef(), [st, set] = useState({ busy: true, fail: '', url: a.web, back: false, fwd: false, note: !!a.webNote });
  const up = p => set(s => ({ ...s, ...p }));
  useEffect(() => {
    const v = view.current;
    const nav = () => { try { up({ url: v.getURL(), back: v.canGoBack(), fwd: v.canGoForward() }); } catch { /* not ready yet */ } };
    const h = { 'did-start-loading': () => up({ busy: true }), 'did-stop-loading': () => { up({ busy: false }); nav(); }, 'did-navigate': () => { up({ fail: '' }); nav(); }, 'did-navigate-in-page': nav,
      'did-fail-load': e => { if (e.isMainFrame && e.errorCode !== -3) up({ fail: `This page didn’t load. Check your internet connection. (${e.errorDescription})`, busy: false }); } };
    for (const k in h) v.addEventListener(k, h[k]);
    return () => { for (const k in h) v.removeEventListener(k, h[k]); };
  }, []);
  let host = ''; try { host = new URL(st.url).hostname; } catch { /* blank */ }
  return <div class={'web' + (shown ? '' : ' away')} aria-hidden={!shown}>
    <div class="webbar">
      <button class="icon" aria-label="Back" title="Back" disabled={!st.back} onClick={() => view.current.goBack()}><ArrowLeft size={17} /></button>
      <button class="icon" aria-label="Forward" title="Forward" disabled={!st.fwd} onClick={() => view.current.goForward()}><ArrowRight size={17} /></button>
      <button class="icon" aria-label="Reload" title="Reload" onClick={() => view.current.reload()}><RotateCw size={16} /></button>
      <button class="icon" aria-label={`${a.name} start page`} title={`${a.name} start page`} onClick={() => view.current.loadURL(a.web).catch(() => {})}><House size={16} /></button>
      <span class="host">{host}</span><span class="grow" />
      <button class="btn small" onClick={() => S.call('open', { url: a.web })}>Open in browser <ExternalLink size={14} /></button>
    </div>
    <div class={'load' + (st.busy ? ' on' : '')} />
    {st.note && <div class="webnote"><span>{a.webNote}</span><button class="btn small" onClick={() => up({ note: false })}>Hide</button></div>}
    <div class="webbody">
      <webview ref={view} src={a.web} partition="persist:web" allowpopups="true" />
      {st.fail && <div class="connect over"><h1>{a.name} didn’t load</h1><p class="lead">{st.fail}</p><div class="row"><button class="btn main" onClick={() => { up({ fail: '' }); view.current.reload(); }}>Reload</button><button class="btn" onClick={() => S.call('open', { url: a.web })}>Open in browser</button></div></div>}
    </div>
  </div>;
}

// Terminals
const terms = new Map();
const states = signal({});         // ai -> { job, live, code }
const mark = (ai, s) => { states.value = { ...states.value, [ai]: s }; };
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function termFor(ai) {
  if (terms.has(ai)) return terms.get(ai);
  const t = new Terminal({ fontFamily: '"JetBrains Mono Variable", Consolas, monospace', fontSize: 13.5, lineHeight: 1.15, cursorBlink: true, scrollback: 8000, allowProposedApi: false,
    theme: { background: '#0F1826', foreground: '#E3EAF4', cursor: css('--beacon'), selectionBackground: '#3C5A86', black: '#1B2A40', brightBlack: '#6F819C' } });
  const fit = new FitAddon(); t.loadAddon(fit);
  t.onData(d => S.tell('term:write', { ai, data: d }));
  t.attachCustomKeyEventHandler(e => {
    if (e.type !== 'keydown' || !e.ctrlKey) return true;
    if (e.code === 'KeyC' && t.hasSelection()) { navigator.clipboard.writeText(t.getSelection()); t.clearSelection(); return false; }
    if (e.code === 'KeyV') return false;
    return true;
  });
  const x = { t, fit, el: null }; terms.set(ai, x); return x;
}
S.on('term:data', ({ ai, data }) => termFor(ai).t.write(data));
S.on('term:exit', async ({ ai, job, code }) => {
  mark(ai, { ...states.value[ai], job, live: false, code });
  if (job === 'install') { const r = await S.checkAgents(); if (r?.agents[ai]?.installed) { S.toast(`${S.aiOf(ai).name} is installed.`); mark(ai, null); termFor(ai).t.reset(); } }
});
async function begin(ai, job) {
  const { t } = termFor(ai); t.reset(); mark(ai, { job, live: true });
  try { const r = await S.call('term:start', { ai, job, cols: t.cols, rows: t.rows }); if (job === 'run') mark(ai, { job, live: true, cwd: r.cwd }); setTimeout(() => t.focus(), 50); } catch (e) { mark(ai, { job, live: false, error: e.message }); }
}

function Screen({ ai }) {
  const box = useRef();
  useEffect(() => {
    const x = termFor(ai);
    if (!x.el) { x.el = document.createElement('div'); x.el.className = 'xt'; box.current.appendChild(x.el); x.t.open(x.el); } else box.current.appendChild(x.el);
    const size = () => { try { x.fit.fit(); S.tell('term:resize', { ai, cols: x.t.cols, rows: x.t.rows }); } catch { /* hidden */ } };
    document.fonts.ready.then(size); size();
    const ro = new ResizeObserver(size); ro.observe(box.current);
    return () => { ro.disconnect(); x.el.remove(); };
  }, [ai]);
  return <div class="screen" ref={box} />;
}
function TermBox({ a }) {
  const [v, set] = useState('');
  const send = e => { e.preventDefault(); if (!v.trim()) return;
    S.tell('term:write', { ai: a.id, data: v.includes('\n') ? `\x1b[200~${v}\x1b[201~` : v }); setTimeout(() => S.tell('term:write', { ai: a.id, data: '\r' }), 120); set(''); };
  return <form class="termbox" onSubmit={send}><textarea rows={1} value={v} aria-label={`Message ${a.name}`} placeholder={`Message ${a.name}, or type straight into the terminal`} onInput={e => set(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) send(e); }} /><button class="btn main" disabled={!v.trim()}>Send</button></form>;
}
export function FolderRow() {
  const p = S.activeProject.value;
  return <div class="folder"><FolderOpen size={18} /><span><small>Works in this folder, and can change files there</small><b title={p ? p.path : S.root.value}>{p ? p.path : `${S.root.value}${S.boot.value.windows ? '\\' : '/'}No project`}</b></span><ProjectPick cls="projpick right" /></div>;
}
export function TermMode({ a }) {
  const st = states.value[a.id], inst = S.installed(a.id), npm = S.agents.value.npm;
  const canPop = S.boot.value.windows;
  if (st && (st.live || st.code !== undefined)) return <div class="termmode">
    {st.cwd && <p class="termcwd">Working in {st.cwd}</p>}
    <Screen ai={a.id} />
    {st.live ? <div class="termfoot">{st.job === 'run' ? <TermBox a={a} /> : <p class="quiet">Installing {a.name}. This can take a minute.</p>}<button class="btn" onClick={() => S.call('term:stop', { ai: a.id }).then(() => mark(a.id, null))}><Square size={13} /> {st.job === 'run' ? 'Close' : 'Cancel'}</button></div>
      : <div class="termfoot"><p class="quiet">{st.job === 'install' ? `The install didn’t finish. The reason is above.` : `${a.name} closed.`}</p><button class="btn main" onClick={() => begin(a.id, st.job)}>{st.job === 'install' ? 'Try again' : 'Start again'}</button><button class="btn" onClick={() => mark(a.id, null)}>Done</button></div>}
  </div>;
  let body;
  if (!S.agentsChecked.value) body = <p class="lead">Looking for {a.name} on this PC</p>;
  else if (inst) body = <><h1>Start {a.name}</h1><p class="lead">{a.signIn}</p><FolderRow />
    <div class="row"><button class="btn main" onClick={() => begin(a.id, 'run')}><Play size={15} /> Start {a.name}</button>{canPop && <button class="btn" onClick={() => S.attempt(() => S.call('term:popout', { ai: a.id, job: 'run' }))}>Open in its own window</button>}{S.hasApp(a.id) && <button class="btn" onClick={() => S.attempt(() => S.call('app:launch', { ai: a.id }))}>Open the {a.name} app</button>}</div></>;
  else if (a.cli.install && !npm) body = <><h1>{a.name} needs Node.js first</h1><p class="lead">Node.js is a free program that {a.name} runs on. Install it, then come back and press Check again.</p>
    <div class="row"><button class="btn main" onClick={() => S.call('open', { url: 'https://nodejs.org/en/download' })}>Get Node.js <ExternalLink size={14} /></button><button class="btn" onClick={S.checkAgents}>Check again</button></div></>;
  else if (a.cli.install) body = <><h1>Install {a.name}</h1><p class="lead">Lipiks will run this official install command and show you its progress.</p><code class="cmd">{a.cli.install}</code>
    <div class="row"><button class="btn main" onClick={() => begin(a.id, 'install')}><Download size={15} /> Install {a.name}</button><button class="btn" onClick={S.checkAgents}>Check again</button></div></>;
  else body = <><h1>{S.hasApp(a.id) ? `${a.name} is on this PC` : `Get ${a.name}`}</h1><p class="lead">{S.hasApp(a.id) ? `The desktop app is installed, but its terminal command isn’t, so it opens in its own window.` : `${a.maker} gives ${a.name} out as its own app. Once it’s installed you can open it from here.`}</p>
    <div class="row">{S.hasApp(a.id) ? <button class="btn main" onClick={() => S.attempt(() => S.call('app:launch', { ai: a.id }))}>Open {a.name}</button> : <button class="btn main" onClick={() => S.call('open', { url: a.cli.download })}>Get {a.name} <ExternalLink size={14} /></button>}<button class="btn" onClick={S.checkAgents}>Check again</button></div></>;
  return <div class="connect">{body}{st?.error && <p class="bad" role="alert">{st.error}</p>}</div>;
}
