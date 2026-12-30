const { _electron } = require('playwright-core'); const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const shots = '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const data = '/tmp/lipiks-data'; if (!process.argv.includes('keep')) fs.rmSync(data, { recursive: true, force: true });
let pass = 0, failN = 0; const ok = (n, c, x = '') => { c ? pass++ : failN++; console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  ' + x)); };
(async () => {
  const mock = spawn('node', [path.join(__dirname, 'mock.js')], { stdio: 'ignore' }), oc = spawn('node', ['/tmp/octest/mock.js'], { stdio: 'ignore' }); process.on('exit', () => { mock.kill(); oc.kill(); });
  fs.mkdirSync(data, { recursive: true }); fs.rmSync('/tmp/octest/proj/.lipiks', { recursive: true, force: true }); fs.writeFileSync(data + '/settings.json', JSON.stringify({ project: 'proj-1', shortcut: false })); fs.writeFileSync(data + '/projects.json', JSON.stringify([{ id: 'proj-1', name: 'Mock project', path: '/tmp/octest/proj' }]));
  const app = await _electron.launch({ executablePath: path.join(__dirname, '../node_modules/electron/dist/electron'), args: ['--no-sandbox', '--no-proxy-server', '--password-store=basic', path.join(__dirname, '..')],
    env: { ...process.env, NODE_OPTIONS: '', LIPIKS_DATA: data, LIPIKS_TEST_API: 'http://127.0.0.1:4998', PATH: `${path.join(__dirname, 'bin')}:/tmp/cli/node_modules/.bin:/tmp/cli2/node_modules/.bin:${process.env.PATH}` } });
  app.process().stderr.on('data', d => { const s = String(d); if (/Error|error/.test(s) && !/dbus|gpu|viz|NODE_OPTION|vaapi|ozone/i.test(s)) console.log('[main]', s.slice(0, 400)); });
  const w = await app.firstWindow(); const errs = []; globalThis.W = w; globalThis.E = errs; w.on('pageerror', e => errs.push(e.message)); w.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await w.waitForSelector('.home'); await w.waitForTimeout(2500);
  const shot = n => w.screenshot({ path: `${shots}/${n}.png` });
  await shot('01-first-run');
  ok('nine AIs on the board', await w.locator('.strip').count() === 9);
  ok('nine AIs in the menu', await w.locator('.mrow').count() === 9);
  // connect
  await w.click('.menu >> text=ChatGPT'); await w.waitForSelector('.connect'); await shot('02-connect');
  await w.fill('.keyform input', 'bad-key-12345'); await w.click('text=Save key'); await w.waitForSelector('.keyform .bad');
  ok('bad key is refused in plain words', (await w.textContent('.keyform .bad')).includes('OpenAI refused your ChatGPT key'), await w.textContent('.keyform .bad'));
  for (const n of ['ChatGPT', 'Claude', 'Gemini', 'Grok', 'DeepSeek', 'ZCode']) {
    await w.click(`.menu >> text=${n}`); await w.fill('.keyform input', 'good-key-' + n); await w.click('text=Save key'); await w.waitForSelector('.blank');
  }
  ok('keys encrypted or memory only, never plain', !fs.existsSync(data + '/keys.json') || !fs.readFileSync(data + '/keys.json', 'utf8').includes('good-key'));
  await shot('03-new-chat');
  // single chats, every API
  for (const n of ['ChatGPT', 'Claude', 'Gemini', 'Grok', 'DeepSeek', 'ZCode']) {
    await w.click(`.menu >> text=${n}`); await w.fill('.composer textarea', `Which programs use the most memory? ${n}`); await w.keyboard.press('Enter');
    await w.waitForSelector('.acts', { timeout: 15000 });
    const t = await w.textContent('.md'); ok(`${n} replies and streams`, t.includes('Hello from') && t.includes('Get-Process') && t.includes('Depends on your card'));
  }
  ok('HTML in a reply cannot run', !(await w.evaluate(() => window.HACKED)));
  await w.click('.menu >> text=DeepSeek'); await w.click('.recent button'); await w.waitForSelector('.think'); ok('thinking is shown', true);
  await w.click('.menu >> text=ChatGPT'); await w.click('.recent button'); await w.waitForSelector('.acts'); await shot('04-chat');
  await w.fill('.composer textarea', 'SHORT follow up'); await w.keyboard.press('Enter'); await w.waitForFunction(() => document.querySelectorAll('.acts').length === 2);
  let log = await (await fetch('http://127.0.0.1:4998/log')).json(); let last = log[log.length - 1];
  ok('follow-up carries the conversation', last.body.input.length === 3 && last.body.input[1].role === 'assistant', JSON.stringify(last.body).slice(0, 300));
  ok('OpenAI told not to store', last.body.store === false);
  ok('image model hidden from picker', await (async () => { await w.click('.modelpick .pick'); const t = await w.textContent('.pop'); await w.keyboard.press('Escape'); return t.includes('gpt-6-luna') && !t.includes('image') && !t.includes('embedding') && !t.includes('2026-08'); })());
  // billing error + stop
  await w.click('.head >> text=New chat'); await w.fill('.composer textarea', 'NOCREDIT'); await w.keyboard.press('Enter'); await w.waitForSelector('.problem');
  ok('no credit explained', (await w.textContent('.problem')).includes('out of API credit')); await shot('05-error');
  await w.click('.head >> text=New chat'); await w.fill('.composer textarea', 'SLOW please'); await w.keyboard.press('Enter'); await w.waitForSelector('.md.writing'); await w.waitForTimeout(500); await w.click('.send.stop'); await w.waitForSelector('text=You stopped this reply.');
  ok('stop keeps the partial reply', (await w.textContent('.msg.ai .md')).length > 5);
  // attachments
  await w.click('.menu >> text=Claude'); fs.writeFileSync('/tmp/notes.txt', 'the magic word is plum'); fs.copyFileSync(path.join(__dirname, '../build/icon.png'), '/tmp/pic.png');
  await w.setInputFiles('.composer input[type=file]', ['/tmp/notes.txt', '/tmp/pic.png']); await w.waitForSelector('.file img'); await w.fill('.composer textarea', 'SHORT look at these'); await w.keyboard.press('Enter'); await w.waitForSelector('.acts');
  log = await (await fetch('http://127.0.0.1:4998/log')).json(); last = log[log.length - 1]; const c0 = last.body.messages[0].content;
  ok('files reach Claude in its format', c0[0].type === 'image' && c0[0].source.media_type === 'image/png' && c0[1].text.includes('plum'));
  // slash prompts
  await w.fill('.composer textarea', '/fix'); await w.waitForSelector('.slash'); await w.keyboard.press('Enter'); ok('slash inserts a saved prompt', (await w.inputValue('.composer textarea')).startsWith('I got this error'));
  await w.fill('.composer textarea', '');
  // home: several at once
  await w.keyboard.press('Control+0'); await w.waitForSelector('.home'); await w.waitForTimeout(300);
  for (const n of ['ChatGPT', 'Claude', 'Grok', 'OpenCode', 'ZCode']) await w.click(`[role=switch][aria-label="Send to ${n}"]`);
  await w.waitForTimeout(700); await shot('06-switchboard');
  ok('five lines drawn', await w.locator('.lines path').count() === 5);
  await w.fill('.composer textarea', 'Which programs use the most memory? & "quotes" %PATH%'); await w.keyboard.press('Enter'); await w.waitForSelector('.lanes');
  await w.waitForFunction(() => document.querySelectorAll('.lane .acts').length === 5, null, { timeout: 60000 }).catch(() => {});
  ok('all five lanes answered', await w.locator('.lane .acts').count() === 5, await w.locator('.lane .problem').allTextContents().then(x => x.join('|')));
  await shot('07-group');
  ok('OpenCode answered through its own program', (await w.locator('.lane').nth(3).textContent()).includes('Hello from the mock model'));
  await w.fill('.composer textarea', 'SHORT second'); await w.keyboard.press('Enter'); await w.waitForFunction(() => document.querySelectorAll('.lane .acts').length === 10, null, { timeout: 60000 }).catch(() => {});
  ok('group follow-up', await w.locator('.lane .acts').count() === 10);
  const saved = fs.readdirSync('/tmp/octest/proj/.lipiks/chats').map(f => JSON.parse(fs.readFileSync('/tmp/octest/proj/.lipiks/chats/' + f))).find(c => c.lanes.length === 5);
  ok('group saved with OpenCode session', /^ses_/.test(saved.lanes[3].session) && saved.lanes.every(l => l.messages.length === 4));
  await w.locator('.lane').nth(1).locator('[aria-label^="Carry on"]').click(); await w.waitForSelector('.ai .thread'); ok('split off one AI', (await w.textContent('.head h1')) === 'Claude');
  // hand over
  await w.locator('.acts').last().locator('[aria-label="Ask another AI this"]').click(); await w.waitForTimeout(200); await shot('08-handover'); await w.click('.pop >> text=Gemini'); await w.waitForFunction(() => document.querySelector('.head h1')?.textContent === 'Gemini'); await w.waitForSelector('.acts'); ok('hand over to another AI', true);
  // qoder not signed in
  await w.click('.menu >> text=Qoder'); await w.fill('.composer textarea', 'hi'); await w.keyboard.press('Enter'); await w.waitForSelector('.problem', { timeout: 60000 }); ok('Qoder sign-in explained', (await w.textContent('.problem')).includes('isn’t signed in') || (await w.textContent('.problem')).includes("isn't signed in"), await w.textContent('.problem'));
  // freebuff terminal
  await w.click('.menu >> text=Freebuff'); await w.waitForSelector('text=Start Freebuff'); await shot('09-term-start'); await w.click('.btn.main'); await w.waitForSelector('.termbox'); await w.waitForTimeout(900);
  await w.fill('.termbox textarea', 'hello terminal'); await w.click('.termbox .btn'); await w.waitForTimeout(700); await shot('10-terminal');
  const scr = () => w.evaluate(() => document.querySelector('.xterm-rows')?.textContent || ''); ok('message box types into the terminal', (await scr()).includes('you said: hello terminal'), await scr());
  await w.click('.menu >> text=Home'); await w.click('.menu >> text=Freebuff'); await w.waitForTimeout(400); ok('terminal survives switching away', (await scr()).includes('hello terminal'));
  await w.fill('.termbox textarea', 'quit'); await w.keyboard.press('Enter'); await w.waitForSelector('text=Freebuff closed.'); ok('terminal end is noticed', true);
  // zcode terminal page, website
  await w.click('.menu >> text=ZCode'); await w.click('.seg >> text=Terminal'); await w.waitForSelector('text=Get ZCode'); await shot('11-zcode');
  await w.click('.menu >> text=Grok'); await w.click('.seg >> text=Website'); await w.waitForTimeout(2500); await shot('12-website');
  ok('website view attached', await app.evaluate(({ webContents }) => webContents.getAllWebContents().some(x => x.getType() === 'webview')));
  ok('blocked guest addresses', await w.evaluate(async () => { const v = document.createElement('webview'); v.src = 'https://evil.example/'; v.partition = 'persist:web'; document.body.append(v); let hit = false; v.addEventListener('did-attach', () => { hit = true; }); await new Promise(r => setTimeout(r, 800)); v.remove(); return !hit; }));
  // palette, prompts, settings
  await w.keyboard.press('Control+k'); await w.waitForSelector('.palette'); await w.fill('.find input', 'memory'); await w.waitForTimeout(500); await shot('13-search'); ok('search finds chats', await w.locator('.hits button').count() >= 6); await w.keyboard.press('Escape');
  await w.click('.menu >> text=Saved prompts'); await shot('14-prompts'); await w.click('.menu >> text=Settings'); await shot('15-settings');
  await w.click('[role=tab] >> text=Chat'); await w.fill('.field textarea', 'Use British spelling.'); await w.click('[role=tab] >> text=App and data'); await shot('16-settings-app');
  await w.click('.menu >> text=ChatGPT'); await w.click('.head .btn >> text=New chat').catch(() => {}); await w.fill('.composer textarea', 'SHORT hi'); await w.keyboard.press('Enter'); await w.waitForSelector('.acts'); log = await (await fetch('http://127.0.0.1:4998/log')).json(); ok('instructions are sent', log[log.length - 1].body.instructions === 'Use British spelling.');
  // delete chat
  const before = await w.locator('.recent button').count(); await w.click('[aria-label="Chat options"]'); await w.click('.pop >> text=Delete chat'); await w.waitForSelector('.confirm'); await shot('17-confirm'); await w.click('.confirm .danger'); await w.waitForTimeout(400); ok('delete a chat', await w.locator('.recent button').count() === before - 1);
  // light
  await w.click('.menu >> text=Settings'); await w.click('[role=tab] >> text=Look'); await w.click('[role=radio] >> text=Light'); await w.waitForTimeout(300); await w.keyboard.press('Control+0'); await w.waitForTimeout(700); await shot('18-light-home'); ok('lines come back when you return Home', await w.locator('.lines path').count() === 5);
  await w.click('.menu >> text=Claude'); await w.click('.recent button >> nth=0'); await w.waitForSelector('.acts'); await shot('19-light-chat');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 640)); await w.keyboard.press('Control+0'); await w.waitForTimeout(700); await shot('20-small');
  ok('names fit in the smallest window', await w.evaluate(() => [...document.querySelectorAll('.strip .name')].every(n => n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().right <= n.closest('.strip').getBoundingClientRect().right))); const over = await w.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.querySelector('.home').scrollHeight > document.querySelector('.home').clientHeight + 1); ok('home fits the smallest window', !over);
  ok('no errors in the window', errs.length === 0, errs.slice(0, 6).join('\n'));
  console.log(`\n${pass} passed, ${failN} failed`);
  await app.close(); process.exit(0);
})().catch(async e => { console.error('CRASH', e.message.slice(0, 500), (e.stack.match(/e2e.js:\d+/)||[''])[0]); if (globalThis.W) { await W.screenshot({ path: '/tmp/shots/crash.png' }).catch(() => {}); console.log((await W.textContent('main').catch(() => '')).slice(0, 700), E.slice(0,5)); } process.exit(1); });
