import { useEffect, useRef, useState, useLayoutEffect } from 'preact/hooks';
import { Download, RefreshCw, Check } from 'lucide-preact';
import { toasts, ask, aiOf, update, checkUpdate, getUpdate, installUpdate, confirmBox } from './state.js';

export const Logo = ({ size = 28 }) => (
  <svg class="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <rect width="64" height="64" rx="15" fill="#FFC53D" />
    <g fill="none" stroke="#14213A" stroke-width="6.6" stroke-linecap="round"><path d="M15.5 14V35.5A14.5 14.5 0 0 0 30 50H50" /><path d="M27 14V32.5A6 6 0 0 0 33 38.5H50" /></g>
    <circle cx="44" cy="20.5" r="7" fill="#14213A" />
  </svg>
);
export const Tile = ({ ai, size = 26 }) => { const a = typeof ai === 'string' ? aiOf(ai) : ai; return a ? <span class="tile" style={{ '--ch': a.colour, width: size + 'px', height: size + 'px', fontSize: size * .46 + 'px' }} aria-hidden="true">{a.code}</span> : null; };

export function Pop({ button, children, align = 'left', cls = '', up }) {
  const [on, set] = useState(false); const box = useRef();
  useEffect(() => {
    if (!on) return;
    const away = e => { if (!box.current?.contains(e.target)) set(false); };
    const key = e => {
      if (e.key === 'Escape') { set(false); box.current?.querySelector('button')?.focus(); e.stopPropagation(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const items = [...box.current.querySelectorAll('.pop [role=menuitem],.pop [role=menuitemradio]')]; if (!items.length) return;
        e.preventDefault(); const i = items.indexOf(document.activeElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
      }
    };
    document.addEventListener('mousedown', away); window.addEventListener('blur', () => set(false), { once: true }); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key, true); };
  }, [on]);
  return <div class={'popwrap ' + cls} ref={box}>{button({ on, toggle: () => set(!on) })}{on && <div class={`pop ${align} ${up ? 'up' : ''}`} role="menu">{children(() => set(false))}</div>}</div>;
}
export const Toggle = ({ on, set, label, hint, disabled }) => (
  <label class={'setrow' + (disabled ? ' off' : '')}><span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <input type="checkbox" class="toggle" checked={on} disabled={disabled} onChange={e => set(e.currentTarget.checked)} /></label>
);
// One button that walks through the whole update.
export function UpdateButton({ cls }) {
  const u = update.value, pc = u.size ? Math.min(100, Math.floor(100 * (u.got || 0) / u.size)) : 0;
  const now = async () => { if (await confirmBox({ title: 'Restart Lipiks now?', text: 'An AI or terminal is still working, and restarting will stop it. Your saved chats and projects are safe.', yes: 'Restart and update' })) installUpdate(true); };
  const [Icon, label, run] = {
    checking: [RefreshCw, 'Checking'], latest: [Check, 'You’re up to date', checkUpdate], new: [Download, `Update to ${u.version}`, getUpdate],
    getting: [Download, pc >= 100 ? 'Checking the file' : `Downloading ${pc}%`], installing: [RefreshCw, 'Restarting'], waiting: [Download, 'Restart to update', now], failed: [Download, 'Try the update again', () => checkUpdate()]
  }[u.step] || [RefreshCw, 'Check for updates', checkUpdate];
  const hot = ['new', 'getting', 'waiting', 'failed', 'installing'].includes(u.step);
  return <button class={`${cls} update ${hot ? 'hot' : ''} ${u.step}`} title={u.step === 'failed' ? u.text : label} aria-live="polite" aria-disabled={!run} onClick={() => run && run()} style={{ '--pc': (u.step === 'getting' ? pc : 100) + '%' }}><Icon size={cls === 'mi' ? 19 : 15} /><span class="lbl">{label}</span></button>;
}
export const Toasts = () => <div class="toasts" aria-live="polite">{toasts.value.map(t => <div key={t.id} class={'toast ' + t.kind}>{t.text}</div>)}</div>;

export function Confirm() {
  const q = ask.value, ref = useRef();
  useLayoutEffect(() => { if (q && ref.current && !ref.current.open) { ref.current.showModal(); } }, [q]);
  if (!q) return null;
  return <dialog ref={ref} class="confirm" onCancel={e => { e.preventDefault(); q.done(false); }} onClick={e => { if (e.target === ref.current) q.done(false); }}>
    <div><h2>{q.title}</h2><p>{q.text}</p><div class="row end"><button class="btn" autofocus onClick={() => q.done(false)}>Cancel</button><button class="btn danger" onClick={() => q.done(true)}>{q.yes}</button></div></div>
  </dialog>;
}
export const ago = t => { const d = (Date.now() - t) / 864e5, x = new Date(t); if (new Date().toDateString() === x.toDateString()) return x.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); return d < 6 ? x.toLocaleDateString([], { weekday: 'long' }) : x.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
