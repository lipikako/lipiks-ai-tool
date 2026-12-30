// Stand-ins for the companies' APIs, in each one's own wire format.
const http = require('http');
const log = [];
const REPLY = n => `Hello from **${n}**. Here is a quick check:\n\n1. Open Task Manager with \`Ctrl + Shift + Esc\`\n2. Sort by memory\n\n\`\`\`powershell\nGet-Process | Sort-Object WS -Descending | Select-Object -First 5\n# shows the five biggest programs\n\`\`\`\n\n| Setting | Effect |\n| --- | --- |\n| Game Mode | Fewer background jobs |\n| HAGS | Depends on your card |\n\n<img src=x onerror="window.HACKED=1"> [docs](https://example.com)`;
const wait = ms => new Promise(r => setTimeout(r, ms));
http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d); q.on('end', async () => {
    const [, ai, ...rest] = q.url.split('?')[0].split('/'); const p = '/' + rest.join('/');
    const key = q.headers['x-api-key'] || (q.headers.authorization || '').replace('Bearer ', '');
    if (q.url === '/log') { r.end(JSON.stringify(log)); return; }
    if (q.url.startsWith('/site')) { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<title>Site</title><body style="font:20px sans-serif;padding:40px"><h1>Official site stand-in</h1><a href="https://example.com" target=_blank>out</a>'); return; }
    log.push({ url: q.url, key, headers: q.headers, body: b ? JSON.parse(b) : null });
    const j = (s, o) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    if (key.startsWith('bad')) return ai === 'gemini' ? j(400, [{ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }]) : j(401, { error: { message: 'Incorrect API key provided' } });
    if (p === '/models') {
      const m = { chatgpt: ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-image-3', 'text-embedding-3-large', 'gpt-6-luna-2026-08-01'], claude: ['claude-opus-5-6', 'claude-sonnet-5-6'], gemini: ['models/gemini-3.8-flash', 'models/gemini-3.1-flash-image'], grok: ['grok-4.6', 'grok-imagine'], deepseek: ['deepseek-flash', 'deepseek-v4-pro'], zcode: ['glm-5.3', 'glm-5.4'] }[ai];
      return j(200, { data: m.map(id => ({ id })) });
    }
    const B = JSON.parse(b), all = JSON.stringify(B);
    if (all.includes('NOCREDIT')) return j(429, { error: { message: 'You exceeded your current quota, please check your plan and billing details.' } });
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    const ev = (o, name) => r.write((name ? `event: ${name}\r\n` : '') + 'data: ' + JSON.stringify(o) + (name ? '\r\n\r\n' : '\n\n'));
    const text = all.includes('SHORT') ? 'Short answer.' : REPLY(ai), bits = text.match(/[\s\S]{1,14}/g), gap = all.includes('SLOW') ? 150 : 8;
    if (ai === 'claude') ev({ type: 'message_start', message: { usage: { input_tokens: 20 } } }, 'message_start');
    if (ai === 'deepseek') for (const t of ['Let me ', 'think. ']) { ev({ choices: [{ delta: { reasoning_content: t } }] }); await wait(20); }
    for (const t of bits) {
      if (r.destroyed) return;
      if (ai === 'chatgpt') ev({ type: 'response.output_text.delta', delta: t }, 'response.output_text.delta');
      else if (ai === 'claude') ev({ type: 'content_block_delta', delta: { type: 'text_delta', text: t } }, 'content_block_delta');
      else ev({ choices: [{ delta: { content: t } }] });
      await wait(gap);
    }
    if (ai === 'chatgpt') ev({ type: 'response.completed', response: { usage: { total_tokens: 120 } } }, 'response.completed');
    else if (ai === 'claude') { ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 90 } }, 'message_delta'); ev({ type: 'message_stop' }, 'message_stop'); }
    else { ev({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { total_tokens: 99 } }); r.write('data: [DONE]\n\n'); }
    r.end();
  });
}).listen(4998, '127.0.0.1');
