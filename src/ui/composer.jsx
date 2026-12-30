import { useEffect, useRef, useState } from 'preact/hooks';
import { ArrowUp, Square, Paperclip, X, FileText, Slash } from 'lucide-preact';
import { drafts, settings, prompts, toast } from './state.js';

const MAX = 6, PIC = 5e6, TXT = 3e5;
const readAs = (f, how) => new Promise((y, n) => { const r = new FileReader(); r.onload = () => y(r.result); r.onerror = n; r[how](f); });

export function Composer({ id, onSend, busy, onStop, placeholder, vision, disabled, focus, label = 'Your message' }) {
  const saved = drafts[id] || { text: '', files: [] };
  const [text, setT] = useState(saved.text), [files, setF] = useState(saved.files), [pick, setPick] = useState(0), [drag, setDrag] = useState(false);
  const area = useRef(), input = useRef();
  const set = t => { setT(t); drafts[id] = { ...(drafts[id] || { files }), text: t }; };
  const setFiles = f => { setF(f); drafts[id] = { ...(drafts[id] || { text }), files: f }; };
  useEffect(() => { const s = drafts[id] || { text: '', files: [] }; setT(s.text); setF(s.files); if (focus) area.current?.focus(); }, [id]);
  useEffect(() => { const a = area.current; if (!a) return; a.style.height = 'auto'; a.style.height = Math.min(a.scrollHeight, 260) + 'px'; }, [text]);

  const slash = /^\/([^\n]*)$/.exec(text);
  const found = slash ? prompts.value.filter(p => p.title.toLowerCase().includes(slash[1].toLowerCase().trim())).slice(0, 7) : [];
  const use = p => { set(p.text); setPick(0); requestAnimationFrame(() => { const a = area.current; a.focus(); a.selectionStart = a.selectionEnd = a.value.length; }); };

  async function add(given) {
    const list = [...given];
    const out = [...files];
    for (const f of list) {
      if (out.length >= MAX) { toast(`You can add up to ${MAX} files to one message.`, 'bad'); break; }
      if (/^image\/(png|jpeg|webp|gif)$/.test(f.type)) {
        if (!vision) { toast('This AI can’t look at pictures here. Text and code files work.', 'bad'); continue; }
        if (f.size > PIC) { toast(`${f.name} is over 5 MB.`, 'bad'); continue; }
        out.push({ kind: 'image', name: f.name || 'picture', data: await readAs(f, 'readAsDataURL') });
      } else {
        if (f.size > TXT) { toast(`${f.name} is too big. Text files can be up to 300 KB.`, 'bad'); continue; }
        const t = await readAs(f, 'readAsText');
        if (t.includes('\u0000')) { toast(`${f.name} isn’t a text file or a picture, so it can’t be added.`, 'bad'); continue; }
        out.push({ kind: 'text', name: f.name, data: t });
      }
    }
    setFiles(out);
  }
  const can = !disabled && !busy && (text.trim() || files.length);
  function go() { if (!can || slash && found.length) return; onSend(text.trim(), files); set(''); setFiles([]); }
  function key(e) {
    if (e.isComposing) return;
    if (found.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick((pick + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); use(found[Math.min(pick, found.length - 1)]); return; }
      if (e.key === 'Escape') { set(''); return; }
    }
    if (e.key === 'Enter' && !e.shiftKey && (settings.value.enterSends || e.ctrlKey)) { e.preventDefault(); go(); }
  }
  return <div class={'composer' + (drag ? ' drag' : '') + (disabled ? ' disabled' : '')}
    onDragOver={e => { if (!disabled) { e.preventDefault(); setDrag(true); } }} onDragLeave={() => setDrag(false)}
    onDrop={e => { e.preventDefault(); setDrag(false); if (!disabled) add(e.dataTransfer.files); }}>
    {found.length > 0 && <div class="slash" role="listbox" aria-label="Saved prompts">{found.map((p, i) => <button key={p.id} role="option" aria-selected={i === pick} onMouseEnter={() => setPick(i)} onClick={() => use(p)}><b>{p.title}</b><span>{p.text.slice(0, 90)}</span></button>)}</div>}
    {files.length > 0 && <div class="files">{files.map((f, i) => <span class="file" key={i}>{f.kind === 'image' ? <img src={f.data} alt="" /> : <FileText size={16} />}<span>{f.name}</span><button aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, x) => x !== i))}><X size={14} /></button></span>)}</div>}
    <textarea ref={area} rows={1} aria-label={label} placeholder={placeholder} value={text} disabled={disabled} onInput={e => { set(e.currentTarget.value); setPick(0); }} onKeyDown={key}
      onPaste={e => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } }} />
    <div class="tools">
      <button class="icon" aria-label="Add files" title="Add files" disabled={disabled} onClick={() => input.current.click()}><Paperclip size={18} /></button>
      <button class="icon" aria-label="Use a saved prompt" title="Use a saved prompt" disabled={disabled || !!text} onClick={() => { set('/'); area.current.focus(); }}><Slash size={17} /></button>
      <input ref={input} type="file" multiple hidden onChange={e => { add(e.currentTarget.files); e.currentTarget.value = ''; }} />
      <span class="grow" />
      {busy ? <button class="send stop" aria-label="Stop" title="Stop" onClick={onStop}><Square size={14} fill="currentColor" /></button>
        : <button class="send" aria-label="Send" title="Send" disabled={!can} onClick={go}><ArrowUp size={19} strokeWidth={2.4} /></button>}
    </div>
  </div>;
}
