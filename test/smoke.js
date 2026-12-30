// Quick check that the app really works on this kind of computer. Runs on Windows before every release.
const { _electron } = require('playwright-core'); const fs = require('fs'), os = require('os'), path = require('path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lipiks-')), out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
const need = (n, c, x = '') => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + x)); if (!c) throw new Error(n); };
(async () => {
  const env = { ...process.env, NODE_OPTIONS: '', LIPIKS_DATA: path.join(tmp, 'data') }, key = Object.keys(env).find(k => k.toUpperCase() === 'PATH'); env[key] = path.join(__dirname, 'bin') + path.delimiter + env[key];
  fs.mkdirSync(path.join(tmp, 'data')); fs.mkdirSync(path.join(tmp, 'work')); fs.writeFileSync(path.join(tmp, 'data', 'settings.json'), JSON.stringify({ saveRoot: path.join(tmp, 'work') }));
  const app = await _electron.launch({ executablePath: require('electron'), args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), path.join(__dirname, '..')], env });
  const w = await app.firstWindow(), errs = [], shot = n => w.screenshot({ path: path.join(out, n + '.png') }); w.on('pageerror', e => errs.push(e.message));
  await w.waitForSelector('.home', { timeout: 60000 }); need('opens with nine AIs', await w.locator('.strip').count() === 9); await w.waitForTimeout(3000); await shot('home');
  if (await w.locator('.menu.small').count()) await w.click('[aria-label="Show or shrink the menu"]');      // small screens start with the menu shrunk
  if (process.platform === 'win32') need('Windows can encrypt keys', await app.evaluate(({ safeStorage }) => safeStorage.isEncryptionAvailable()));
  await w.click('.menu >> text=Projects'); await w.click('.pagehead >> text=New project'); await w.fill('.newproj input', 'Smoke test'); await w.waitForTimeout(500); need('shows free space', /free on/.test(await w.textContent('.where small'))); await w.click('.newproj >> text=Create project'); await w.waitForSelector('.proj');
  const dir = path.join(tmp, 'work', 'Smoke test'); need('makes the project folder', fs.existsSync(dir)); fs.writeFileSync(path.join(dir, 'a.bin'), Buffer.alloc(5 * 1048576)); await w.click('text=Measure again'); await w.waitForFunction(() => document.querySelector('.projsize b')?.textContent === '5.0 MB', null, { timeout: 15000 }); need('measures its size', true); await shot('projects');
  await w.click('.menu >> text=Freebuff'); await w.click('.connect .btn.main'); await w.waitForSelector('.termbox', { timeout: 15000 }); await w.waitForTimeout(2500); await w.fill('.termbox textarea', 'hello there'); await w.keyboard.press('Enter'); await w.waitForTimeout(2000); await shot('terminal');
  const text = await w.evaluate(() => document.querySelector('.xterm-rows').textContent); need('terminal starts and takes messages', /you said:\s*hello there/.test(text.replace(/\u00a0/g, ' ')), text.slice(0, 400));
  await w.click('.termfoot >> text=Close'); await w.waitForTimeout(500); await w.click('.menu >> text=Help'); need('help page', (await w.textContent('.handle b')) === 'lipik___'); await shot('help');
  need('no errors', !errs.length, errs.join()); await app.close(); process.exit(0);
})().catch(e => { console.log('CRASH', e.message.slice(0, 800)); process.exit(1); });
