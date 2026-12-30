// Finds the coding agents on this PC and sends them messages through their own command-line programs.
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { byId } = require('./catalog');
const { ApiError } = require('./api');

const win = process.platform === 'win32';
const strip = s => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)/g, '');

// npm's folder and the usual install folders, in case Windows hasn't refreshed PATH since an install.
function env(extra) {
  const e = { ...process.env, ...extra };
  const key = Object.keys(e).find(k => k.toUpperCase() === 'PATH') || 'PATH';
  const home = os.homedir();
  const more = win
    ? [path.join(e.APPDATA || '', 'npm'), path.join(home, '.local', 'bin'), path.join(home, '.opencode', 'bin'), path.join(home, '.qoder', 'bin'),
       path.join(e.ProgramFiles || 'C:\\Program Files', 'nodejs'), path.join(home, 'scoop', 'shims')]
    : [path.join(home, '.local', 'bin')];
  e[key] = [e[key], ...more].filter(Boolean).join(path.delimiter);
  delete e.ELECTRON_RUN_AS_NODE; delete e.NODE_OPTIONS;
  return e;
}

const which = bin => new Promise(done => {
  execFile(win ? 'where.exe' : 'which', [bin], { env: env(), windowsHide: true, timeout: 8000 },
    (err, out) => done(err ? '' : out.split(/\r?\n/)[0].trim()));
});

function desktopApp(name) {
  if (!win || !name) return '';
  for (const root of [path.join(process.env.LOCALAPPDATA || '', 'Programs'), process.env.ProgramFiles || '']) {
    const p = path.join(root, name, `${name}.exe`);
    if (root && fs.existsSync(p)) return p;
  }
  return '';
}

async function detect(ais) {
  const found = {};
  const [npm] = await Promise.all([which('npm'), ...ais.filter(a => a.cli).map(async a => {
    found[a.id] = { installed: !!(await which(a.cli.bin)), app: !!desktopApp(a.cli.app) };
  })]);
  return { npm: !!npm, agents: found };
}

function kill(child) {
  if (!child || child.exitCode !== null) return;
  if (win) execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else { try { process.kill(-child.pid, 'SIGTERM'); } catch { child.kill(); } }
}

const SESSION = /^[A-Za-z0-9_-]{6,80}$/;

// The message always goes in through stdin, never the command line, so nothing in it can be run as a command.
function send({ aiId, text, session, instructions, cwd, signal, onText }) {
  const ai = byId[aiId], kind = ai.cli.kind;
  if (session && !SESSION.test(session)) session = '';
  let args, id = session;
  if (kind === 'opencode') args = ['run', '--format', 'json', ...(session ? ['--session', session] : [])];
  else {
    if (!session) id = crypto.randomUUID();
    args = ['-p', '--output-format', 'text', ...(session ? ['--resume', session] : ['--session-id', id])];
  }
  if (instructions && !session) text = `${instructions}\n\n${text}`;
  return new Promise((resolve, reject) => {
    const child = spawn(ai.cli.bin, args, { cwd, env: env({ NO_COLOR: '1', PWD: cwd }), shell: win, windowsHide: true, detached: !win });
    let out = '', err = '', got = false, failure = '', tokens = 0;
    const stop = () => kill(child);
    signal.addEventListener('abort', stop, { once: true });
    child.on('error', () => reject(new ApiError(`${ai.name} isn't installed on this PC yet.`, 'install')));
    child.stdin.on('error', () => {});
    child.stdin.end(text);
    child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
    const line = l => {
      let e; try { e = JSON.parse(l); } catch { return; }
      if (e.sessionID) id = e.sessionID;
      if (e.type === 'text' && e.part?.text) { onText((got ? '\n\n' : '') + e.part.text); got = true; }
      if (e.type === 'tool_use' && e.part?.tool) { onText(`${got ? '\n\n' : ''}\`${e.part.tool}\` ${e.part.state?.title || ''}`.trimEnd()); got = true; }
      if (e.type === 'step_finish') tokens += e.part?.tokens?.total || 0;
      if (e.type === 'error') failure = e.error?.data?.message || e.error?.message || e.error?.name || 'unknown error';
    };
    child.stdout.on('data', d => {
      if (kind === 'opencode') { out += d; const parts = out.split('\n'); out = parts.pop(); parts.forEach(line); }
      else { const t = strip(d); out += t; if (t && !/^\s*Not logged in/i.test(out)) { got = got || !!t.trim(); onText(t); } }
    });
    child.stderr.on('data', d => { err = (err + d).slice(-4000); });
    child.on('close', code => {
      signal.removeEventListener('abort', stop);
      if (kind === 'opencode' && out) line(out);
      if (signal.aborted) return reject(new Error('stopped'));
      const all = strip(`${failure}\n${err}\n${kind === 'opencode' ? '' : out}`);
      if (/not logged in|please run \/login|unauthori[sz]ed|no provider|api key is missing/i.test(all)) return reject(new ApiError(`${ai.name} isn't signed in. ${ai.signIn}`, 'signin'));
      if (/not recognized as an internal|command not found/i.test(all)) return reject(new ApiError(`${ai.name} isn't installed on this PC yet.`, 'install'));
      if (failure || !got) return reject(new ApiError(`${ai.name} stopped without a reply${all.trim() ? `: ${all.trim().split('\n').pop().slice(0, 300)}` : ` (code ${code}).`}`, 'signin'));
      resolve({ session: id, tokens, cut: false });
    });
  });
}

module.exports = { detect, send, env, desktopApp, win };
