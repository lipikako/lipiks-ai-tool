// Projects are ordinary folders on this PC. This file makes, moves, measures and removes them.
let ofs; try { ofs = require('original-fs'); } catch { ofs = require('fs'); }   // sees every file as it really is
const fs = ofs, fsp = ofs.promises;
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const win = process.platform === 'win32';
const same = (a, b) => win ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);
const inside = (child, parent) => { const r = path.relative(path.resolve(parent), path.resolve(child)); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };

// Whole drives, Windows itself and your main personal folders can hold projects, but can't be one.
function guard(dir, special) {
  const d = path.resolve(dir);
  const off = [os.homedir(), ...special].filter(Boolean);
  const system = win ? [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData].filter(Boolean) : ['/usr', '/etc', '/bin'];
  if (path.parse(d).root === d || off.some(x => same(d, x) || inside(x, d)) || system.some(x => same(d, x) || inside(d, x) || inside(x, d)))
    throw new Error('That folder is too important to use as a project. Pick or make a folder inside it instead.');
  return d;
}

function folderName(name) {
  let n = String(name || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n)) n = `${n} project`;
  return n;
}

async function free(dir) {
  let d = path.resolve(dir);
  while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  try { const s = await fsp.statfs(d); return { free: s.bavail * s.bsize, total: s.blocks * s.bsize, drive: win ? path.parse(d).root.replace(/\\$/, '') : path.parse(d).root }; } catch { return null; }
}

// Adds up every file. Links are counted as links, never followed, so nothing is counted twice.
async function measure(dir, { tick, cancelled } = {}) {
  const top = new Map(); let bytes = 0, files = 0, changed = 0, skipped = 0, last = 0;
  const queue = [[dir, '']];
  const work = async () => {
    for (;;) {
      if (cancelled && cancelled()) return;
      const next = queue.pop(); if (!next) return;
      const [at, group] = next; let list;
      try { list = await fsp.readdir(at, { withFileTypes: true }); } catch { skipped++; continue; }
      for (const e of list) {
        const full = path.join(at, e.name), g = group || e.name;
        if (e.isDirectory() && !e.isSymbolicLink()) { if (!group && !top.has(g)) top.set(g, { name: g, bytes: 0, dir: true }); queue.push([full, g]); continue; }
        try {
          const s = await fsp.lstat(full); bytes += s.size; files++; if (s.mtimeMs > changed) changed = s.mtimeMs;
          const t = top.get(g) || { name: g, bytes: 0, dir: false }; t.bytes += s.size; top.set(g, t);
        } catch { skipped++; }
      }
      const now = Date.now(); if (tick && now - last > 200) { last = now; tick(bytes, files); }
    }
  };
  // Keep going until the queue is truly empty: a worker can run dry while another is still finding folders.
  while (queue.length && !(cancelled && cancelled())) await Promise.all(Array.from({ length: 12 }, work));
  return { bytes, files, changed, skipped, top: [...top.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 6), at: Date.now() };
}

async function make(name, root) {
  const n = folderName(name); if (!n) throw new Error('Give the project a name first.');
  const dir = path.join(root, n);
  if (fs.existsSync(dir) && (await fsp.readdir(dir).catch(() => ['x'])).length) throw new Error(`There’s already a folder called “${n}” there. Use another name, or choose “Add a folder you already have”.`);
  try { await fsp.mkdir(dir, { recursive: true }); } catch { throw new Error('Windows wouldn’t let Lipiks make a folder there. Choose a different place.'); }
  return dir;
}

async function move(from, root, onProgress) {
  const to = path.join(root, path.basename(from));
  if (same(from, to)) throw new Error('The project is already saved there.');
  if (same(root, from) || inside(root, from)) throw new Error('A project can’t be moved inside itself.');
  if (fs.existsSync(to)) throw new Error(`There’s already a folder called “${path.basename(from)}” there.`);
  try { await fsp.rename(from, to); return to; } catch (e) { if (e.code !== 'EXDEV') throw new Error(e.code === 'EPERM' || e.code === 'EBUSY' || e.code === 'EACCES' ? 'A file in this project is open in another program. Close it, then try again.' : 'Windows couldn’t move this project. Nothing was changed.'); }
  // A different drive: copy, check the copy, and only then remove the original.
  const before = await measure(from), room = await free(root);
  if (room && room.free < before.bytes * 1.02) throw new Error('There isn’t enough space on that drive for this project.');
  const undo = () => fsp.rm(to, { recursive: true, force: true }).catch(() => {});
  try { onProgress && onProgress(); await fsp.cp(from, to, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true, errorOnExist: true, force: false }); }
  catch { await undo(); throw new Error('The copy didn’t finish, so the project was left where it was.'); }
  const after = await measure(to);
  if (before.skipped || after.files !== before.files || after.bytes !== before.bytes) { await undo(); throw new Error('The copy didn’t match the original, so the project was left where it was. Close anything using it, then try again.'); }
  try { await fsp.rm(from, { recursive: true, force: true, maxRetries: 3 }); } catch { return { to, left: true }; }
  return to;
}

module.exports = { guard, folderName, free, measure, make, move, same, inside, exists: fs.existsSync, newId: () => crypto.randomUUID() };
