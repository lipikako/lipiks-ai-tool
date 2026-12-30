// Runs each agent's own program in a real terminal shown inside Lipiks.
const { spawn } = require('child_process');
const path = require('path');
const { byId } = require('./catalog');
const { env, win } = require('./cli');

let pty = null, why = '';
try { pty = require('node-pty'); } catch (e) { why = String(e && e.message); }

const open = new Map();

// Only commands from the catalogue can run here. The window sends an AI's id, never a command.
function command(aiId, job) {
  const ai = byId[aiId];
  if (!ai || !ai.cli) return '';
  return job === 'install' ? (ai.cli.install || '') : ai.cli.run;
}

function start({ aiId, job, cols, rows, cwd, send }) {
  const cmd = command(aiId, job);
  if (!cmd) throw new Error('That program can’t be started from here.');
  if (!pty) throw new Error('The built-in terminal couldn’t load on this PC. Use “Open in its own window”.');
  stop(aiId);
  const file = win ? (process.env.ComSpec || 'cmd.exe') : '/bin/bash';
  const args = win ? `/d /s /c "${cmd}"` : ['-c', cmd];
  const p = pty.spawn(file, args, { name: 'xterm-256color', cols: cols || 100, rows: rows || 30, cwd, env: env({ TERM: 'xterm-256color', COLORTERM: 'truecolor', PWD: cwd }) });
  const item = { p, job, cwd };
  open.set(aiId, item);
  p.onData(d => send('term:data', { ai: aiId, data: d }));
  p.onExit(({ exitCode }) => { if (open.get(aiId) === item) open.delete(aiId); send('term:exit', { ai: aiId, job, code: exitCode }); });
}
function write(aiId, data) { const t = open.get(aiId); if (t) t.p.write(data); }
function resize(aiId, cols, rows) { const t = open.get(aiId); if (t && cols > 1 && rows > 1) { try { t.p.resize(cols, rows); } catch { /* closing */ } } }
function stop(aiId) { const t = open.get(aiId); if (t) { open.delete(aiId); try { t.p.kill(); } catch { /* already gone */ } } }
function stopAll() { for (const id of [...open.keys()]) stop(id); }

const using = dir => { for (const [ai, t] of open) if (t.job === 'run' && path.relative(dir, t.cwd).split(path.sep)[0] !== '..' && !path.isAbsolute(path.relative(dir, t.cwd))) return ai; return ''; };

// Same program in a normal Windows terminal window.
function popOut(aiId, job, cwd) {
  const cmd = command(aiId, job); if (!cmd) return;
  if (win) spawn('cmd.exe', ['/c', 'start', '""', 'cmd.exe', '/k', cmd], { cwd, env: env({ PWD: cwd }), detached: true, stdio: 'ignore', windowsVerbatimArguments: true }).unref();
}

module.exports = { using, any: () => open.size > 0, start, write, resize, stop, stopAll, popOut, available: () => !!pty, why: () => why };
