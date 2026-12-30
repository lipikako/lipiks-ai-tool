// Takes the pictures for the GitHub page, using made-up example chats and projects.
const { _electron } = require('playwright-core'); const fs = require('fs'), os = require('os'), path = require('path');
const out = path.join(__dirname, '../pictures'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lipiks-pics-'));
const MB = 1048576, H = 36e5, now = Date.now(), root = 'C:\\Users\\You\\Documents\\Lipiks AI Tool';
const proj = (id, name, p, mb, files, ago, top) => ({ id, name, path: p, created: now, missing: false, size: { bytes: Math.round(mb * MB), files, changed: now - ago, skipped: 0, at: now, top: top.map(([n, m, dir]) => ({ name: n, bytes: Math.round(m * MB), dir: dir !== 0 })) }, room: { free: 214e9, total: 1e12, drive: 'C:' } });
const projects = [
  proj('p1', 'Game server plugin', root + '\\Game server plugin', 1331, 8412, 2 * H, [['node_modules', 842], ['builds', 371], ['maps', 96.4], ['src', 18.2], ['.lipiks', 2.1], ['README.md', .01, 0]]),
  proj('p2', 'Discord bot', root + '\\Discord bot', 214.6, 3120, 30 * H, [['node_modules', 208]]),
  proj('p3', 'Portfolio website', 'D:\\Projects\\Portfolio website', 86.3, 412, 80 * H, [['images', 71]])];
const Q = 'My PC takes ages to start up. What should I check first?';
const A = {
  chatgpt: 'Start with what opens alongside Windows.\n\n1. Press `Ctrl + Shift + Esc` to open Task Manager\n2. Open **Startup apps**\n3. Disable anything you don’t need straight away\n\nThen restart and see how it feels. If it’s still slow, check whether Windows is installed on a hard drive or an SSD.',
  claude: 'Two things cause most slow startups, so I’d check them in this order:\n\n**Startup apps.** Task Manager lists each one with its startup impact. Turn off the ones marked High that you don’t need.\n\n**The drive.** If Windows is on an older hard drive, moving it to an SSD will help more than any setting.\n\nWhich one do you have?',
  gemini: 'Here’s a quick order to work through:\n\n| Check | Where |\n| --- | --- |\n| Startup apps | Task Manager |\n| Free space | Settings, Storage |\n| Updates waiting | Windows Update |\n\nStartup apps are the usual cause, and turning them off is easy to undo.'
};
const CODE = 'Here’s a script that lists your biggest folders, so you can see what to clear first. It only reads sizes and doesn’t delete anything.\n\n```powershell\nGet-ChildItem $HOME -Directory | ForEach-Object {\n    $bytes = (Get-ChildItem $_.FullName -Recurse -File -ErrorAction SilentlyContinue |\n        Measure-Object Length -Sum).Sum\n    [pscustomobject]@{ Folder = $_.Name; GB = [math]::Round($bytes / 1GB, 2) }\n} | Sort-Object GB -Descending | Select-Object -First 10\n```\n\nPaste it into PowerShell and press **Enter**. It can take a minute if you have a lot of files.';
(async () => {
  fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify({ version: '1.54' }));
  const app = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--force-device-scale-factor=2', '--lang=en-GB', path.join(__dirname, '..')], env: { ...process.env, NODE_OPTIONS: '', LIPIKS_DATA: tmp } });
  const w = await app.firstWindow(); await w.waitForSelector('.home');
  const boot = (await w.evaluate(() => window.lipiks.call('boot'))).value;
  const chat = (id, title, ais, project = '') => ({ id, title, created: now, updated: now - H, ais, project });
  Object.assign(boot, { windows: true, terminal: true, root, projects, updated: false, keys: { chatgpt: true, claude: true, gemini: true, grok: true, deepseek: true, zcode: true },
    settings: { ...boot.settings, project: 'p1', onAtHome: ['chatgpt', 'claude', 'gemini', 'opencode'] },
    chats: [chat('c1', 'Plan the weekend event', ['claude'], 'p1'), chat('c2', 'Tidy up the config loader', ['claude'], 'p1'), chat('c3', 'Explain this error', ['chatgpt'], 'p1')] });
  await app.evaluate(({ ipcMain }, d) => {
    const set = (n, f) => { ipcMain.removeHandler(n); ipcMain.handle(n, async (_e, a) => ({ ok: true, value: await f(a || {}) })); };
    set('boot', () => d.boot); set('agents', () => ({ npm: true, agents: { opencode: { installed: true }, freebuff: { installed: true }, qoder: { installed: true }, zcode: { installed: false } } }));
    set('update:check', () => ({ state: 'latest' })); set('chat:save', ({ chat: c }) => { d.boot.chats = [{ id: c.id, title: c.title, created: c.created, updated: c.updated, ais: c.lanes.map(l => l.ai), project: c.project }, ...d.boot.chats.filter(x => x.id !== c.id)]; return d.boot.chats; });
    set('settings', p => { Object.assign(d.boot.settings, p); return { settings: d.boot.settings, dark: true, shortcutOk: true }; });
    set('projects:room', () => ({ root: d.boot.root, room: d.boot.projects[0].room })); set('projects:size', ({ id }) => { const p = d.boot.projects.find(x => x.id === id); return { size: p.size, room: p.room }; });
    set('space', () => ({ all: 148 * 1048576, chats: 3.2 * 1048576, web: 121 * 1048576, loose: 12 * 1048576 }));
    set('send', ({ ai, messages }) => new Promise(r => setTimeout(() => r({ text: messages[0].text.includes('folders') ? d.CODE : d.A[ai] || d.A.chatgpt, think: '', cut: false }), 300)));
  }, { boot, A, CODE });
  await w.reload(); await w.waitForSelector('.home');
  // Windows draws its own window buttons over the top bar, so add the same three here. Reply times are hidden because these replies are examples.
  const dress = () => w.addStyleTag({ content: '.meta{visibility:hidden}.wb{position:fixed;top:0;right:0;height:51px;display:flex;z-index:9;color:var(--fog)}.wb i{width:46px;display:grid;place-items:center}*{caret-color:transparent!important}' }).then(() => w.evaluate(() => { const d = document.createElement('div'); d.className = 'wb'; d.innerHTML = ['M0 5.5H10', 'M.5 .5H9.5V9.5H.5Z', 'M0 0L10 10M10 0L0 10'].map(p => `<i><svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor"><path d="${p}"/></svg></i>`).join(''); document.body.append(d); }));
  await dress(); await w.waitForTimeout(1500);
  const shot = async n => { await w.mouse.move(700, 850); await w.evaluate(() => document.activeElement?.blur()); await w.waitForTimeout(600); await w.screenshot({ path: path.join(out, n + '.png') }); console.log(n); };
  await shot('home');
  await w.click('[role=switch][aria-label="Send to OpenCode"]'); await w.fill('.composer textarea', Q); await w.keyboard.press('Enter'); await w.waitForFunction(() => document.querySelectorAll('.lane .acts').length === 3); await shot('side-by-side');
  await w.click('.menu >> text=Projects'); await w.waitForTimeout(500); await w.click('.proj:has-text("Game server") .projmain'); await shot('projects');
  await w.click('.menu >> text=Claude'); await w.fill('.composer textarea', 'Write me a script that shows which folders are using the most space.'); await w.keyboard.press('Enter'); await w.waitForSelector('.acts'); await shot('chat');
  await w.click('.menu >> text=Settings'); await w.click('[role=tab] >> text=Look'); await w.click('[role=radio] >> text=Light'); await w.click('.menu >> text=Home'); await w.waitForTimeout(500);
  await w.click('[role=switch][aria-label="Send to OpenCode"]'); await shot('light');
  await app.close(); process.exit(0);
})().catch(e => { console.log('CRASH', e.message.slice(0, 700)); process.exit(1); });
