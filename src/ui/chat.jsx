import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Copy, RotateCcw, ChevronDown, Check, Forward, KeyRound, Globe, SquareTerminal, FileText, Maximize2, ExternalLink } from 'lucide-preact';
import * as S from './state.js';
import { render, EXT } from './md.js';
import { Composer } from './composer.jsx';
import { Pop, Tile } from './parts.jsx';

async function copy(text, what = 'Copied.') { await navigator.clipboard.writeText(text); S.toast(what); }

function mdClick(e) {
  const a = e.target.closest('a'); if (a) { e.preventDefault(); S.call('open', { url: a.href }); return; }
  const b = e.target.closest('button[data-do]'); if (!b) return;
  const fig = b.closest('figure'), code = fig.querySelector('code').textContent, lang = fig.dataset.lang;
  if (b.dataset.do === 'copy') { copy(code, 'Code copied.'); }
  else S.attempt(async () => { const p = await S.call('text:save', { name: 'code', ext: EXT[lang] || 'txt', text: code, project: fig.closest('[data-project]')?.dataset.project || '' }); if (p) S.toast('Code saved.'); });
}

function Fix({ ai, fix, c, i }) {
  const a = S.aiOf(ai);
  const redo = <button class="btn small" onClick={() => S.again(c, i)}>Try again</button>;
  if (fix === 'key') return <><button class="btn small" onClick={() => S.go({ page: 'settings', tab: 'keys', ai })}>Change the key</button>{redo}</>;
  if (fix === 'billing') return <><button class="btn small" onClick={() => S.call('open', { url: a.keyUrl })}>Open {a.maker}</button>{a.web && <button class="btn small" onClick={() => { S.setMode(ai, 'web'); S.openAi(ai); }}>Use the website instead</button>}{redo}</>;
  if (fix === 'signin' || fix === 'install') return <><button class="btn small" onClick={() => { S.setMode(ai, 'term'); S.openAi(ai); }}>Open the terminal</button>{redo}</>;
  if (fix === 'project') return <><button class="btn small" onClick={() => S.go({ page: 'projects' })}>Open Projects</button>{redo}</>;
  return redo;
}

function Message({ m, lane, c, i, last }) {
  const a = S.aiOf(lane.ai);
  if (m.role === 'user') return <div class="msg me"><div class="bubble">
    {m.files && <div class="files">{m.files.map((f, x) => f.kind === 'image' ? <img key={x} class="shot" src={f.data} alt={f.name} /> : <span key={x} class="file"><FileText size={16} /><span>{f.name}</span></span>)}</div>}
    {m.text}</div></div>;
  const others = S.ais.value.filter(x => x.id !== lane.ai && S.ready(x));
  return <div class="msg ai" aria-busy={!!m.writing}>
    {m.think && <details class="think" open={m.writing && !m.text}><summary>{m.writing && !m.text ? 'Thinking' : 'What it was thinking'}</summary><p>{m.think}</p></details>}
    {m.text ? <div class={'md' + (m.writing ? ' writing' : '')} onClick={mdClick} dangerouslySetInnerHTML={{ __html: render(m.text) }} />
      : m.writing && !m.think && <div class="dots" role="status" aria-label={`${a.name} is writing`}><i /><i /><i /></div>}
    {m.failed && <div class="problem" role="alert"><p>{m.failed.message}</p><div class="row">{last && <Fix ai={lane.ai} fix={m.failed.fix} c={c} i={i} />}<button class="btn small" onClick={() => S.go({ page: 'help' })}>Get help</button></div></div>}
    {m.stopped && <p class="quiet">You stopped this reply.</p>}
    {m.cut && <p class="quiet">This reply reached its length limit. Say “continue” to get the rest.</p>}
    {!m.writing && m.text && <div class="acts">
      <button class="icon" title="Copy reply" aria-label="Copy reply" onClick={() => copy(m.text)}><Copy size={15} /></button>
      {last && !m.failed && <button class="icon" title="Write it again" aria-label="Write it again" onClick={() => S.again(c, i)}><RotateCcw size={15} /></button>}
      {last && others.length > 0 && <Pop up button={p => <button class="icon" title="Ask another AI this" aria-label="Ask another AI this" aria-expanded={p.on} onClick={p.toggle}><Forward size={16} /></button>}>
        {close => <><p class="pop-title">Ask another AI this</p>{others.map(x => <button role="menuitem" key={x.id} onClick={() => { close(); S.handOver(c, i, x.id); }}><Tile ai={x} size={22} />{x.name}</button>)}</>}
      </Pop>}
      <span class="meta">{[m.model, m.ms && `${(m.ms / 1000).toFixed(1)} s`, m.tokens && `${m.tokens.toLocaleString()} tokens`].filter(Boolean).join(', ')}</span>
    </div>}
  </div>;
}

export function Thread({ c, i }) {
  S.rev.value;
  const lane = c.lanes[i], box = useRef(), stick = useRef(true);
  useLayoutEffect(() => { const b = box.current; if (b && stick.current) b.scrollTop = b.scrollHeight; });
  useEffect(() => { stick.current = true; const b = box.current; b.scrollTop = b.scrollHeight; }, [c.id]);
  return <div class="thread" data-project={c.project || ''} ref={box} tabIndex={0} aria-label={`Chat with ${S.aiOf(lane.ai).name}`} onScroll={e => { const b = e.currentTarget; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60; }}>
    <div class="measure">{lane.messages.map((m, x) => <Message key={m.id} v={`${m.text.length}/${(m.think || '').length}/${!!m.writing}`} m={m} lane={lane} c={c} i={i} last={x === lane.messages.length - 1} />)}</div>
  </div>;
}

export function ModelPick({ ai, value, set }) {
  const [own, setOwn] = useState('');
  const a = S.aiOf(ai), list = S.modelLists.value[ai] || a.models;
  const all = list.includes(value) ? list : [value, ...list];
  return <Pop cls="modelpick" button={p => <button class="pick" aria-expanded={p.on} title="Choose a model" onClick={() => { S.loadModels(ai); p.toggle(); }}>{value}<ChevronDown size={15} /></button>}>
    {close => <><div class="scroll">{all.map(m => <button role="menuitemradio" aria-checked={m === value} key={m} onClick={() => { set(m); close(); }}><span class="tick">{m === value && <Check size={15} />}</span>{m}</button>)}</div>
      <form class="own" onSubmit={e => { e.preventDefault(); if (own.trim()) { set(own.trim()); close(); } }}><input value={own} onInput={e => setOwn(e.currentTarget.value)} placeholder="Another model name" aria-label="Another model name" /><button class="btn small" disabled={!own.trim()}>Use</button></form></>}
  </Pop>;
}

export function KeyForm({ ai, done, focus }) {
  const [v, set] = useState(''), [err, setErr] = useState(''), [wait, setWait] = useState(false);
  const a = S.aiOf(ai);
  const save = async e => { e.preventDefault(); setErr(''); setWait(true); try { await S.saveKey(ai, v); set(''); done && done(); } catch (x) { setErr(x.message); } setWait(false); };
  return <form class="keyform" onSubmit={save}>
    <div class="row"><input type="password" autocomplete="off" spellcheck={false} autofocus={focus} value={v} onInput={e => set(e.currentTarget.value)} placeholder={`Paste your ${a.maker} API key`} aria-label={`${a.maker} API key`} aria-invalid={!!err} />
      <button class="btn main" disabled={!v.trim() || wait}>{wait ? 'Checking' : 'Save key'}</button></div>
    {err && <p class="bad" role="alert">{err}</p>}
  </form>;
}

export function Connect({ a }) {
  if (!a.usesKey) return null;
  return <div class="connect">
    <h1>Two ways to use {a.name}</h1>
    <div class="ways">
      <div class="way"><Globe size={22} /><h2>Its website</h2><p>Sign in with the {a.id === 'zcode' ? 'Z.ai' : a.name} account you already have. Your normal plan applies, free or paid.</p>
        <button class="btn main" onClick={() => S.setMode(a.id, 'web')}>Open the website</button></div>
      <div class="way"><KeyRound size={22} /><h2>An API key</h2><p>Message {a.name} here and alongside the other AIs. {a.maker} charges for this separately from any subscription.</p>
        <KeyForm ai={a.id} /><button class="link" onClick={() => S.call('open', { url: a.keyUrl })}>Get a key from {a.maker} <ExternalLink size={14} /></button></div>
    </div>
    {a.cli && <button class="link" onClick={() => S.setMode(a.id, 'term')}><SquareTerminal size={15} /> Use the {a.name} program instead</button>}
  </div>;
}

export function Install({ a }) {
  return <div class="connect"><h1>{a.name} isn’t installed yet</h1><p class="lead">Lipiks sends your messages through {a.name}’s own program. It’s a one-time install.</p>
    <button class="btn main" onClick={() => S.setMode(a.id, 'term')}>Set up {a.name}</button></div>;
}

export function ChatMode({ a, chatId }) {
  S.rev.value;
  const c = chatId ? S.chatNow(chatId) : null;
  useEffect(() => { if (chatId && !c) S.loadChat(chatId); }, [chatId]);
  if (!S.ready(a) && !c) return a.usesKey ? <Connect a={a} /> : S.agentsChecked.value ? <Install a={a} /> : <div class="connect"><p class="lead">Looking for {a.name} on this PC</p></div>;
  const busy = c && S.isBusy(c.id, 0);
  const send = (t, f) => { if (c) S.post(c, t, f); else { const n = S.newChat([a.id], t, f); S.go({ page: 'ai', ai: a.id, chat: n.id }); } };
  return <div class="chatmode">
    {c ? <Thread c={c} i={0} /> : <div class="blank"><div class="big">{a.code}</div><h1>Message {a.name}</h1>
      <div class="starts">{S.prompts.value.slice(0, 5).map(p => <button key={p.id} onClick={() => { S.drafts['new:' + a.id] = { text: p.text, files: [] }; S.go({ ...S.route.value, bump: S.uid() }); }}>{p.title}</button>)}</div></div>}
    <div class="dock"><Composer key={S.route.value.bump} id={c ? c.id : 'new:' + a.id} focus busy={busy} onStop={() => S.stop(c.id, 0)} vision={a.vision} onSend={send} placeholder={`Message ${a.name}`} /></div>
  </div>;
}

export function Group({ id }) {
  S.rev.value;
  const c = S.chatNow(id);
  useEffect(() => { if (!c) S.loadChat(id); }, [id]);
  if (!c) return null;
  const any = c.lanes.some((_, i) => S.isBusy(c.id, i));
  return <section class="group">
    <div class="lanes" style={{ '--n': c.lanes.length }}>{c.lanes.map((l, i) => { const a = S.aiOf(l.ai); return <div class="lane" key={l.ai} style={{ '--ch': a.colour }}>
      <header><Tile ai={a} size={26} /><b>{a.name}</b>{a.usesKey && <ModelPick ai={a.id} value={l.model} set={m => S.setLaneModel(c, i, m)} />}<span class="grow" />
        <button class="icon" title={`Carry on with ${a.name} alone`} aria-label={`Carry on with ${a.name} alone`} disabled={S.isBusy(c.id, i)} onClick={() => S.splitOff(c, i)}><Maximize2 size={15} /></button></header>
      <Thread c={c} i={i} /></div>; })}</div>
    <div class="dock"><Composer id={c.id} focus busy={any} onStop={() => c.lanes.forEach((_, i) => S.stop(c.id, i))} vision={c.lanes.some(l => S.aiOf(l.ai).vision)} onSend={(t, f) => S.post(c, t, f)} placeholder={`Message all ${c.lanes.length}`} /></div>
  </section>;
}
