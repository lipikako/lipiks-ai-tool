const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
const { newer, nice } = require('../src/main/updater');
let pass = 0, bad = 0; const ok = (n, c, x = '') => { c ? pass++ : bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + x)); };
ok('1.55 is newer than 1.54, 1.6 is not, 2.0 is', newer('v1.55', '1.54.0') && !newer('v1.6', '1.54.0') && newer('2.0', '1.54.0') && !newer('v1.54', '1.54.0') && newer('v1.54.1', '1.54.0') && !newer('junk', '1.54.0'));
ok('versions read naturally', nice('1.54.0') === '1.54' && nice('v1.54.2') === '1.54.2');
const data = '/tmp/lu-data', exe = crypto.randomBytes(6 * 1048576), sha = 'sha256:' + crypto.createHash('sha256').update(exe).digest('hex'), base = 'http://127.0.0.1:4997';
let mode = 'none', slow = 25;
http.createServer(async (q, r) => {
  if (q.url === '/repos/test/lipiks/releases/latest') {
    if (mode === 'none') { r.writeHead(404); return r.end('{}'); } if (mode === 'busy') { r.writeHead(403); return r.end('{}'); }
    const v = mode === 'same' ? 'v1.54' : 'v1.55', url = (mode === 'elsewhere' ? 'http://127.0.0.1:4996' : base) + `/test/lipiks/releases/download/${v}/Lipiks-AI-Tool-Setup.exe`;
    r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ tag_name: v, assets: mode === 'uploading' ? [] : [{ name: 'Lipiks-AI-Tool-Setup.exe', size: exe.length, digest: mode === 'nosum' ? null : sha, browser_download_url: url }] }));
  }
  if (q.url.includes('/releases/download/')) { r.writeHead(302, { location: base + '/blob' }); return r.end(); }
  if (q.url === '/blob') { r.writeHead(200); const f = Buffer.from(exe); if (mode === 'damaged') f[100] ^= 1; for (let i = 0; i < f.length; i += 262144) { if (mode === 'cut' && i > 2e6) return r.destroy(); r.write(f.subarray(i, i + 262144)); await new Promise(z => setTimeout(z, slow)); } return r.end(); }
  r.writeHead(404); r.end();
}).listen(4997, '127.0.0.1');
(async () => {
  fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data + '/updates', { recursive: true }); fs.writeFileSync(data + '/updates/old.exe', 'x'); fs.writeFileSync(data + '/settings.json', JSON.stringify({ version: '1.53', saveRoot: '/tmp/lu-docs' }));
  const app = await _electron.launch({ executablePath: path.join(__dirname, '../node_modules/electron/dist/electron'), args: ['--no-sandbox', '--no-proxy-server', '--password-store=basic', path.join(__dirname, '..')], env: { ...process.env, NODE_OPTIONS: '', LIPIKS_DATA: data, LIPIKS_TEST_UPDATES: base, PATH: `${path.join(__dirname, 'bin')}:${process.env.PATH}` } });
  const w = await app.firstWindow(), errs = []; w.on('pageerror', e => errs.push(e.message)); const shot = n => w.screenshot({ path: `/tmp/shots/${n}.png` });
  await w.waitForSelector('.home'); const btn = () => w.textContent('.menu .update'), inst = () => app.evaluate(() => globalThis.installed || null);
  ok('version is under the name', (await w.textContent('.names')) === 'Lipiks AI ToolVersion 1.54'); await w.waitForSelector('.toast'); ok('says when an update has gone in', (await w.textContent('.toast')).includes('now version 1.54')); ok('old downloads are cleared', !fs.existsSync(data + '/updates/old.exe'));
  await w.waitForTimeout(3600); await shot('u1');
  const press = async () => { await w.click('.menu .update'); await w.waitForTimeout(500); };
  await press(); ok('nothing published yet: up to date', (await btn()).includes('up to date')); 
  for (const m of ['same', 'uploading', 'nosum', 'elsewhere']) { mode = m; await press(); ok(`${m}: not offered`, (await btn()).includes('up to date'), await btn()); }
  mode = 'busy'; await press(); ok('GitHub limit explained', (await w.locator('.toast.bad').allTextContents()).join().includes('Try again in an hour'));
  mode = 'damaged'; await w.click('.menu .update'); await w.waitForSelector('.toast.bad:has-text("damaged")', { timeout: 15000 }); ok('damaged file is thrown away', !(await inst()) && !fs.existsSync(data + '/updates/Lipiks-AI-Tool-Setup.exe'));
  mode = 'cut'; await w.click('.menu .update'); await w.waitForSelector('.toast.bad:has-text("finish downloading")', { timeout: 15000 }); ok('lost connection is explained and can be retried', !(await inst()) && (await btn()) === 'Update to 1.55');
  // terminal open: don't cut it off
  await w.click('.menu >> text=Freebuff'); await w.click('.connect .btn.main'); await w.waitForSelector('.termbox');
  mode = 'good'; slow = 60; await w.click('.menu .update'); await w.waitForFunction(() => /Downloading [2-7]\d%/.test(document.querySelector('.menu .update').textContent), null, { timeout: 10000 }); await shot('u2'); ok('shows progress', true); await w.waitForSelector('.menu .update.waiting', { timeout: 15000 });
  ok('waits while a terminal is open', (await btn()) === 'Restart to update' && !(await inst())); await w.click('.menu .update'); await w.waitForSelector('.confirm'); await shot('u3'); await w.click('.confirm .danger'); await w.waitForTimeout(400);
  const i = await inst(); ok('starts the checked installer', i && i[1].join(' ') === '--updated --force-run' && fs.readFileSync(i[0]).equals(exe), JSON.stringify(i)); 
  await w.reload(); await w.waitForSelector('.home'); await w.waitForTimeout(4700); ok('finds updates by itself, without installing', (await btn()) === 'Update to 1.55'); await shot('u4'); await w.click('.menu >> text=Settings'); await w.click('[role=tab] >> text=App and data'); await w.locator('.about').scrollIntoViewIfNeeded(); await shot('u5');
  ok('no errors in the window', !errs.length, errs.join()); console.log(`\n${pass} passed, ${bad} failed`); await app.close(); process.exit(0);
})().catch(e => { console.log('CRASH', e.message.slice(0, 500), (e.stack.match(/update.js:\d+/) || [''])[0]); process.exit(1); });
