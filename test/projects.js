const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path'), { spawn, execSync } = require('child_process');
let pass = 0, bad = 0; const ok = (n, c, x = '') => { c ? pass++ : bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + x)); };
const data = '/tmp/lp-data', docs = '/tmp/lp-docs', other = '/dev/shm/lp-drive', shot = n => w.screenshot({ path: `/tmp/shots/${n}.png` }); let w;
for (const d of ['/dev/shm/lp-moved', '/dev/shm/lp-bin']) fs.rmSync(d, { recursive: true, force: true });
for (const d of [data, docs, other]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }
(async () => {
  const mock = spawn('node', [path.join(__dirname, 'mock.js')], { stdio: 'ignore' }); process.on('exit', () => mock.kill());
  fs.writeFileSync(data + '/settings.json', JSON.stringify({ saveRoot: docs }));
  const app = await _electron.launch({ executablePath: path.join(__dirname, '../node_modules/electron/dist/electron'), args: ['--no-sandbox', '--no-proxy-server', '--password-store=basic', path.join(__dirname, '..')], env: { ...process.env, NODE_OPTIONS: '', LIPIKS_DATA: data, LIPIKS_TEST_API: 'http://127.0.0.1:4998', PATH: `${path.join(__dirname, 'bin')}:${process.env.PATH}` } });
  w = await app.firstWindow(); const errs = []; w.on('pageerror', e => errs.push(e.message)); w.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  const pick = p => app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: !p, filePaths: p ? [p] : [] }); }, p);
  const menu = async (name, item) => { await w.click(`[aria-label="Options for ${name}"]`); await w.click(`.pop >> text=${item}`); };
  const list = () => JSON.parse(fs.readFileSync(data + '/projects.json', 'utf8'));
  await w.waitForSelector('.home'); await w.waitForTimeout(1200);
  await w.click('.menu >> text=Projects'); await w.waitForTimeout(500); await shot('p1-empty');
  // create in the default place
  await w.click('.pagehead >> text=New project'); await w.fill('.newproj input', 'Server: plugin?'); await w.waitForTimeout(300); await shot('p2-new');
  ok('shows free space before saving', /free on/.test(await w.textContent('.where small')));
  await w.click('.newproj >> text=Create project'); await w.waitForSelector('.proj'); ok('makes the folder with a safe name', fs.existsSync(docs + '/Server plugin'), fs.readdirSync(docs).join());
  // create somewhere else
  await pick(other); await w.click('.pagehead >> text=New project'); await w.fill('.newproj input', 'Clips'); await w.click('.where >> text=Choose'); await w.waitForFunction(() => document.querySelector('.where b').textContent.includes('lp-drive')); await w.click('.newproj >> text=Create project'); await w.waitForTimeout(500);
  ok('saves where you picked', fs.existsSync(other + '/Clips')); ok('new project becomes the one in use', (await w.textContent('.bar .projpick')).includes('Clips'));
  await w.click('.pagehead >> text=New project'); await w.fill('.newproj input', 'NUL'); await w.click('.newproj >> text=Create project'); await w.waitForTimeout(400); ok('reserved Windows names are avoided', fs.existsSync(docs + '/NUL project'));
  // a page can't choose a folder that was never picked
  const sneaky = await w.evaluate(() => window.lipiks.call('projects:create', { name: 'x', root: '/etc' })); ok('unpicked places are refused', !sneaky.ok && !fs.existsSync('/etc/x'));
  // sizes
  const P = docs + '/Server plugin'; fs.mkdirSync(P + '/node_modules/a/b', { recursive: true }); fs.writeFileSync(P + '/node_modules/a/b/big.bin', Buffer.alloc(7 * 1048576)); fs.writeFileSync(P + '/node_modules/app.asar', Buffer.alloc(3 * 1048576)); fs.writeFileSync(P + '/main.cs', 'x'.repeat(2048)); fs.symlinkSync('/usr', P + '/loop'); for (let i = 0; i < 400; i++) { fs.mkdirSync(`${P}/many/${i}`, { recursive: true }); fs.writeFileSync(`${P}/many/${i}/f.txt`, 'hello'); }
  fs.writeFileSync(other + '/Clips/clip.mp4', Buffer.alloc(24 * 1048576));
  await w.click('text=Measure again'); await w.waitForTimeout(1500);
  const real = +execSync(`find '${P}' -type f -printf '%s\n' | awk '{s+=$1} END {print s}'`).toString(), got = list().find(p => p.path === P).size;
  ok('size matches the real total exactly', Math.abs(got.bytes - real - 4) < 1 && got.files === 404, `${got.bytes} vs ${real}, ${got.files}`);
  await w.click('.proj:has-text("Server") .projmain'); await w.waitForTimeout(300); ok('shows what uses the space', (await w.textContent('.projmore table')).startsWith('node_modules10.0 MB'), await w.textContent('.projmore table')); 
  // chats go in the project in use
  await w.evaluate(() => window.lipiks.call('key:save', { ai: 'claude', key: 'good-key-1' })); await w.reload(); await w.waitForSelector('.home'); await w.waitForTimeout(800);
  await w.click('.bar .projpick .pick'); await w.waitForTimeout(150); await shot('p3-picker'); await w.click('.pop >> text=Server: plugin?'); await w.waitForTimeout(300);
  await w.click('.menu >> text=Claude'); await w.fill('.composer textarea', 'SHORT hi'); await w.keyboard.press('Enter'); await w.waitForSelector('.acts'); await w.waitForTimeout(300);
  ok('chat is saved inside the project folder', fs.readdirSync(P + '/.lipiks/chats').length === 1); ok('chat shows its project', (await w.textContent('.inproj')).includes('Server')); await shot('p4-chat');
  await w.click('.menu >> text=Projects'); await w.waitForTimeout(1200); await w.click('.proj:has-text("Server") .projmain'); await w.waitForTimeout(300); await shot('p5-projects');
  // move a chat
  await w.click('.projchats button'); await w.waitForSelector('.acts'); await w.click('[aria-label="Chat options"]'); await w.click('.pop >> text=Move to a project'); await w.click('.pop >> text=Clips'); await w.waitForTimeout(500);
  ok('chat moves between projects', fs.readdirSync(other + '/Clips/.lipiks/chats').length === 1 && fs.readdirSync(P + '/.lipiks/chats').length === 0 && (await w.textContent('.inproj')).includes('Clips') && await w.locator('.acts').count() === 1);
  // terminal works in the project and blocks moving it
  await w.click('.menu >> text=Freebuff'); await w.click('.connect .btn.main'); await w.waitForSelector('.termcwd'); ok('terminal says where it works', (await w.textContent('.termcwd')).includes(P)); await w.waitForTimeout(500);
  await w.click('.menu >> text=Projects'); await w.waitForTimeout(600); await pick(other); await menu('Server: plugin?', 'Move somewhere else'); await w.waitForSelector('.toast.bad'); ok('won’t move a project that’s being worked in', (await w.textContent('.toast.bad')).includes('Freebuff is working in this project') && fs.existsSync(P));
  await w.click('.menu >> text=Freebuff'); await w.click('.termfoot >> text=Close'); await w.click('.menu >> text=Projects'); await w.waitForTimeout(600);
  // move across drives
  await menu('Server: plugin?', 'Move somewhere else'); await w.waitForFunction(() => /lp-drive/.test([...document.querySelectorAll('.proj')].find(x => x.textContent.includes('Server')).textContent), null, { timeout: 15000 });
  const to = other + '/Server plugin'; ok('moves to another drive, whole', !fs.existsSync(P) && fs.existsSync(to + '/node_modules/app.asar') && fs.lstatSync(to + '/loop').isSymbolicLink() && fs.readdirSync(to + '/many').length === 400);
  await w.waitForTimeout(700); await menu('Clips', 'Move somewhere else'); await w.waitForTimeout(500); ok('same place is refused', (await w.locator('.toast.bad').allTextContents()).join().includes('already saved there') && fs.existsSync(other + '/Clips'));
  // important folders
  await pick('/tmp/lp-docs'); const g = await w.evaluate(() => window.lipiks.call('projects:add')); ok('main folders can’t become a project', !g.ok && g.error.includes('too important'), JSON.stringify(g)); await pick('/'); ok('a whole drive can’t either', !(await w.evaluate(() => window.lipiks.call('projects:add'))).ok);
  // drive unplugged, then found
  fs.renameSync(to, '/dev/shm/lp-moved'); await w.click('.menu >> text=Home'); await w.click('.menu >> text=Projects'); await w.waitForSelector('.lost'); await shot('p6-missing'); ok('missing drive explained', (await w.textContent('.lost')).includes('plug that in'));
  await pick('/dev/shm/lp-moved'); await w.click('text=Find the folder'); await w.waitForTimeout(900); ok('can point it at the new place', !(await w.locator('.lost').count()));
  // take off the list, delete
  await menu('Server: plugin?', 'Take off this list'); await w.click('.confirm .danger'); await w.waitForTimeout(400); ok('taking it off the list keeps the files', fs.existsSync('/dev/shm/lp-moved/main.cs') && list().length === 2);
  await app.evaluate(({ shell }) => { shell.trashItem = async p => { process.mainModule.require('fs').renameSync(p, '/dev/shm/lp-bin'); }; }).catch(() => {}); fs.rmSync('/dev/shm/lp-bin', { recursive: true, force: true });
  await menu('Clips', 'Delete project'); await w.waitForTimeout(200); await shot('p7-delete'); await w.click('.confirm .danger'); await w.waitForTimeout(700); ok('delete sends the folder to the bin', !fs.existsSync(other + '/Clips') && fs.existsSync('/dev/shm/lp-bin/clip.mp4') && list().length === 1, fs.readdirSync(other).join());
  ok('its chats leave the list too', !(await w.evaluate(async () => (await window.lipiks.call('boot')).value.chats.length)));
  await pick(other); await w.click('.set .setrow >> text=Change'); await w.waitForTimeout(400); ok('default place can be changed', JSON.parse(fs.readFileSync(data + '/settings.json')).saveRoot === other);
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async u => { globalThis.opened.push(u); if (u.startsWith('discord:')) throw new Error('no app'); }; });
  await w.click('.menu >> text=Claude'); await w.fill('.composer textarea', 'NOCREDIT'); await w.keyboard.press('Enter'); await w.waitForSelector('.problem'); await w.click('.problem >> text=Get help'); await w.waitForSelector('.help'); await w.waitForTimeout(300); await shot('h1-help');
  ok('help page shows the exact username', (await w.textContent('.handle b')) === 'lipik___');
  await app.evaluate(({ clipboard }) => clipboard.writeText('')); await w.click('text=Copy username'); await w.waitForTimeout(200); ok('username is copied exactly', (await app.evaluate(({ clipboard }) => clipboard.readText())) === 'lipik___');
  await w.click('text=Copy details'); await w.waitForTimeout(200); const det = await app.evaluate(({ clipboard }) => clipboard.readText()); ok('details have the problem but no key or chat text', det.includes('out of API credit') && det.includes('Lipiks AI Tool 1.54') && !det.includes('good-key') && !det.includes('NOCREDIT'), det);
  await w.click('text=Open Discord'); await w.waitForTimeout(200); const op = await app.evaluate(() => globalThis.opened); ok('opens the Discord app, or the website without it', op[0].startsWith('discord://') && op[1] === 'https://discord.com/channels/@me', op.join());
  await w.click('.menu >> text=Settings'); await w.click('[role=tab] >> text=Look'); await w.click('[role=radio] >> text=Light'); await w.click('.menu >> text=Help'); await w.waitForTimeout(3500); await shot('h2-help-light');
  ok('no errors in the window', !errs.length, errs.slice(0, 4).join('\n')); console.log(`\n${pass} passed, ${bad} failed`);
  await app.close(); process.exit(0);
})().catch(async e => { console.log('CRASH', e.message.slice(0, 500), (e.stack.match(/projects.js:\d+/) || [''])[0]); await shot('crash').catch(() => {}); process.exit(1); });
