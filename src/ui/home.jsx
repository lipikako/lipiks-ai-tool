import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ais, ready, settings, setSettings, openAi, newChat, go, agentsChecked, installed, modelOf } from './state.js';
import { Composer } from './composer.jsx';

const note = a => {
  if (!a.usesKey && !agentsChecked.value) return 'Checking';
  if (ready(a)) return a.usesKey ? modelOf(a.id).replace(/^(claude|gemini|deepseek)-/, '') : 'Installed';
  if (a.usesKey) return 'No key yet';
  if (!a.cli.chat) return installed(a.id) ? 'Own terminal' : 'Not installed';
  return 'Not installed';
};

function Strip({ a, on, flip, innerRef }) {
  const ok = ready(a);
  return <div class={'strip' + (on ? ' on' : '') + (ok ? '' : ' cold')} style={{ '--ch': a.colour }} ref={innerRef}>
    <button class="strip-main" role={ok ? 'switch' : undefined} aria-checked={ok ? on : undefined}
      aria-label={ok ? `Send to ${a.name}` : `Open ${a.name}. ${note(a)}`} onClick={() => ok ? flip() : openAi(a.id)}>
      <span class="code">{a.code}</span>
      <span class="name">{a.name}</span>
      <span class="maker">{a.maker}</span>
      <span class="grow" />
      <span class="note">{note(a)}</span>
      {ok ? <span class="slot"><i /></span> : <span class="slot none" />}
    </button>
    <button class="strip-open" onClick={() => openAi(a.id)} aria-label={`Open ${a.name}`}>{ok || !a.usesKey ? 'Open' : 'Connect'}</button>
  </div>;
}

// Draws one line from each switched-on AI, round a corner, into the message box.
function Lines({ from, els, box, rows, stamp }) {
  const [d, set] = useState([]);
  useLayoutEffect(() => {
    const draw = () => {
      if (!box.current || !rows.current) return;
      const b = box.current.getBoundingClientRect(), H = b.height, w = b.width;
      const target = rows.current.getBoundingClientRect();
      const list = from.filter(x => els.current[x.id]).map(x => { const r = els.current[x.id].getBoundingClientRect(); return { ...x, x: r.left + r.width / 2 - b.left }; }).sort((p, q) => p.x - q.x);
      const left = target.left - b.left + 34, right = target.right - b.left - 34, gap = Math.min(46, (right - left) / Math.max(1, list.length - 1 || 1));
      const mid = (left + right) / 2, first = mid - gap * (list.length - 1) / 2;
      list.forEach((l, i) => { l.t = list.length === 1 ? Math.min(right, Math.max(left, l.x)) : first + gap * i; });
      const goR = list.filter(l => l.t > l.x + 1), goL = list.filter(l => l.t < l.x - 1).reverse();
      const level = (arr) => arr.forEach((l, i) => { l.y = H - 16 - i * ((H - 32) / Math.max(1, arr.length - 1 || 1)); if (arr.length === 1) l.y = H / 2; });
      level(goR); level(goL);
      set(list.map(l => {
        const s = Math.sign(l.t - l.x), dx = Math.abs(l.t - l.x);
        if (dx <= 1) return { ...l, p: `M${l.x} 0V${H}` };
        const r = Math.min(10, dx / 2, l.y, H - l.y);
        return { ...l, p: `M${l.x} 0V${l.y - r}Q${l.x} ${l.y} ${l.x + s * r} ${l.y}H${l.t - s * r}Q${l.t} ${l.y} ${l.t} ${l.y + r}V${H}` };
      }));
    };
    draw(); const ro = new ResizeObserver(draw); ro.observe(box.current); ro.observe(rows.current); return () => ro.disconnect();
  }, [stamp]);
  return <svg class="lines" aria-hidden="true">{d.map(l => <g key={l.id} style={{ '--ch': l.colour }}><path d={l.p} pathLength="1" /><circle cx={l.t} cy="100%" r="5" /></g>)}</svg>;
}

export function Home() {
  const list = ais.value, on = (settings.value.onAtHome || []).filter(id => { const a = list.find(x => x.id === id); return a && ready(a); });
  const anyReady = list.some(ready);
  const refs = useRef({}), box = useRef(), target = useRef();
  const flip = id => setSettings({ onAtHome: on.includes(id) ? on.filter(x => x !== id) : [...on, id] });
  const send = (text, files) => {
    const order = list.filter(a => on.includes(a.id)).map(a => a.id);
    const c = newChat(order, text, files);
    if (order.length === 1) { setSettings({ modes: { ...settings.value.modes, [order[0]]: 'chat' } }); go({ page: 'ai', ai: order[0], chat: c.id }); } else go({ page: 'group', chat: c.id });
  };
  const group = g => <div class="bank"><h2>{g === 'chat' ? 'Chat' : 'Coding agents'}</h2><div class="strips">{list.filter(a => a.group === g).map(a => <Strip key={a.id} a={a} on={on.includes(a.id)} flip={() => flip(a.id)} innerRef={el => { refs.current[a.id] = el; }} />)}</div></div>;
  return <section class="home">
    <h1>{anyReady ? 'Switch on who should answer, then type once.' : 'Open an AI to connect it.'}</h1>
    <div class="board">{group('chat')}{group('code')}</div>
    <div class="patch" ref={box}><Lines box={box} rows={target} els={refs} stamp={on.join() + list.length} from={list.filter(a => on.includes(a.id)).map(a => ({ id: a.id, colour: a.colour }))} /></div>
    <div class="home-composer" ref={target}>
      <Composer id="home" focus disabled={!on.length} onSend={send} vision={on.some(id => list.find(a => a.id === id).vision)}
        placeholder={on.length ? `Message ${on.length === 1 ? list.find(a => a.id === on[0]).name : `these ${on.length} AIs`}` : anyReady ? 'Switch on an AI above first' : 'Connected AIs can be messaged together from here'} />
    </div>
  </section>;
}
