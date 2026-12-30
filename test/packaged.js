const { _electron } = require('playwright-core'); const fs = require('fs');
(async () => {
  fs.rmSync('/tmp/pk', { recursive: true, force: true }); fs.mkdirSync('/tmp/pk', { recursive: true }); fs.writeFileSync('/tmp/pk/settings.json', JSON.stringify({ project: 'proj-1' })); fs.writeFileSync('/tmp/pk/projects.json', JSON.stringify([{ id: 'proj-1', name: 'Mock project', path: '/tmp/octest/proj' }]));
  const app = await _electron.launch({ executablePath: process.argv[2], args: ['--no-sandbox', '--no-proxy-server', '--password-store=basic'], env: { ...process.env, NODE_OPTIONS: '', LIPIKS_DATA: '/tmp/pk', LIPIKS_TEST_API: 'http://127.0.0.1:1', PATH: __dirname + '/bin:' + process.env.PATH } });
  const w = await app.firstWindow(); await w.waitForSelector('.home', { timeout: 20000 }); await w.waitForTimeout(1500);
  console.log('packaged:', await app.evaluate(({ app }) => app.isPackaged), 'strips:', await w.locator('.strip').count(), 'fonts:', await w.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').length));
  console.log('test address ignored when packaged:', await app.evaluate(() => process.env.LIPIKS_TEST_API === undefined));
  await w.click('.menu >> text=Freebuff'); await w.click('.connect .btn.main'); await w.waitForSelector('.termbox'); await w.waitForTimeout(800); await w.fill('.termbox textarea', 'packed ok'); await w.keyboard.press('Enter'); await w.waitForTimeout(600);
  console.log('terminal:', (await w.evaluate(() => document.querySelector('.xterm-rows').textContent)).includes('you said: packed ok'));
  await w.click('.menu >> text=OpenCode'); await w.waitForTimeout(300); await w.screenshot({ path: '/tmp/shots/21-packaged.png' }); console.log((await w.textContent('main')).slice(0, 160));
  await w.click('.menu >> text=Projects'); await w.waitForSelector('.projsize b'); await w.waitForTimeout(800); console.log('project size:', await w.textContent('.projsize b'));
  await app.close(); process.exit(0);
})().catch(e => { console.log('CRASH', e.message.slice(0, 600)); process.exit(1); });
