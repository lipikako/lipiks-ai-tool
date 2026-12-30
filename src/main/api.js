// Talks to each company's official API and streams the reply back.
const { byId } = require('./catalog');

class ApiError extends Error { constructor(message, fix) { super(message); this.fix = fix || ''; } }

const base = ai => process.env.LIPIKS_TEST_API ? `${process.env.LIPIKS_TEST_API}/${ai.id}` : ai.api.base;

function headers(ai, key) {
  if (ai.api.kind === 'anthropic') return { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  return { 'content-type': 'application/json', authorization: `Bearer ${key}` };
}

const withFiles = m => (m.files || []).filter(f => f.kind === 'text')
  .map(f => `File: ${f.name}\n\`\`\`\n${f.data}\n\`\`\`\n\n`).join('') + m.text;
const images = m => (m.files || []).filter(f => f.kind === 'image');

function body(ai, model, instructions, messages) {
  const list = messages.filter(m => m.text || (m.files && m.files.length));
  if (ai.api.kind === 'responses') {
    return {
      model, stream: true, store: false, ...(instructions ? { instructions } : {}),
      input: list.map(m => m.role === 'assistant'
        ? { role: 'assistant', content: [{ type: 'output_text', text: m.text }] }
        : { role: 'user', content: [{ type: 'input_text', text: withFiles(m) }, ...images(m).map(f => ({ type: 'input_image', image_url: f.data }))] })
    };
  }
  if (ai.api.kind === 'anthropic') {
    return {
      model, stream: true, max_tokens: 16000, ...(instructions ? { system: instructions } : {}),
      messages: list.map(m => m.role === 'assistant'
        ? { role: 'assistant', content: m.text }
        : { role: 'user', content: [
            ...images(m).map(f => { const [, type, data] = /^data:([^;]+);base64,(.*)$/s.exec(f.data) || []; return { type: 'image', source: { type: 'base64', media_type: type, data } }; }),
            { type: 'text', text: withFiles(m) || ' ' }] })
    };
  }
  return {
    model, stream: true,
    messages: [
      ...(instructions ? [{ role: 'system', content: instructions }] : []),
      ...list.map(m => {
        const pics = m.role === 'user' ? images(m) : [];
        return { role: m.role, content: pics.length
          ? [{ type: 'text', text: withFiles(m) }, ...pics.map(f => ({ type: 'image_url', image_url: { url: f.data } }))]
          : withFiles(m) };
      })
    ]
  };
}

const path = ai => ({ responses: '/responses', anthropic: '/messages', openai: '/chat/completions' }[ai.api.kind]);

async function* sse(stream) {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of stream) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const data = block.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n');
      if (data && data !== '[DONE]') { try { yield JSON.parse(data); } catch { /* keep-alive or partial */ } }
    }
  }
}

function explain(ai, status, detail) {
  detail = String(detail || '').slice(0, 400);
  const low = detail.toLowerCase();
  if (status === 401 || status === 403 || /api key not valid|invalid.*api key|incorrect api key/.test(low))
    return new ApiError(`${ai.maker} refused your ${ai.name} key.`, 'key');
  if (status === 402 || /insufficient|credit balance|billing|exceeded your current quota/.test(low))
    return new ApiError(`Your ${ai.maker} account is out of API credit. Add credit on their site, then try again.`, 'billing');
  if (status === 429) return new ApiError(`${ai.name} is limiting how fast you can send. Wait a minute, then try again.`, 'retry');
  if (status === 404 || /model.*(not found|does not exist|not exist)/.test(low))
    return new ApiError(`Your account can't use that ${ai.name} model. Pick another one at the top.`, 'model');
  if (status >= 500) return new ApiError(`${ai.name} is having problems right now (error ${status}). Try again shortly.`, 'retry');
  return new ApiError(detail ? `${ai.name} said: ${detail}` : `${ai.name} returned error ${status}.`, 'retry');
}

async function readError(res) {
  const t = await res.text().catch(() => '');
  try {
    let j = JSON.parse(t); if (Array.isArray(j)) j = j[0];
    return (j.error && (j.error.message || j.error)) || j.message || j.msg || t;
  } catch { return t.replace(/<[^>]+>/g, ' ').trim(); }
}

async function send({ aiId, key, model, instructions, messages, signal, onText, onThinking, fetchFn = fetch }) {
  const ai = byId[aiId];
  let res;
  try {
    res = await fetchFn(base(ai) + path(ai), { method: 'POST', headers: headers(ai, key), body: JSON.stringify(body(ai, model, instructions, messages)), signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new ApiError(`Couldn't reach ${ai.name}. Check your internet connection, then try again.`, 'retry');
  }
  if (!res.ok) throw explain(ai, res.status, await readError(res));
  let tokens = 0, got = false, cut = false;
  for await (const e of sse(res.body)) {
    if (ai.api.kind === 'responses') {
      if (e.type === 'response.output_text.delta') { got = true; onText(e.delta); }
      else if (e.type === 'response.reasoning_summary_text.delta') onThinking(e.delta);
      else if (e.type === 'response.refusal.delta') { got = true; onText(e.delta); }
      else if (e.type === 'response.completed' || e.type === 'response.incomplete') {
        tokens = e.response?.usage?.total_tokens || 0; cut = e.type === 'response.incomplete';
      }
      else if (e.type === 'response.failed') throw explain(ai, 400, e.response?.error?.message);
      else if (e.type === 'error') throw explain(ai, 400, e.message || e.error?.message);
    } else if (ai.api.kind === 'anthropic') {
      if (e.type === 'content_block_delta') {
        if (e.delta.type === 'text_delta') { got = true; onText(e.delta.text); }
        else if (e.delta.type === 'thinking_delta') onThinking(e.delta.thinking);
      } else if (e.type === 'message_start') tokens += e.message?.usage?.input_tokens || 0;
      else if (e.type === 'message_delta') { tokens += e.usage?.output_tokens || 0; cut = e.delta?.stop_reason === 'max_tokens'; }
      else if (e.type === 'error') throw explain(ai, e.error?.type === 'overloaded_error' ? 529 : 400, e.error?.message);
    } else {
      if (e.error) throw explain(ai, 400, e.error.message || e.error);
      const c = e.choices && e.choices[0];
      if (c?.delta?.reasoning_content) onThinking(c.delta.reasoning_content);
      if (c?.delta?.content) { got = true; onText(c.delta.content); }
      if (c?.finish_reason === 'length') cut = true;
      if (e.usage?.total_tokens) tokens = e.usage.total_tokens;
    }
  }
  if (!got) throw new ApiError(`${ai.name} finished without sending a reply. Try again, or pick another model.`, 'retry');
  return { tokens, cut };
}

// Lists the models this key can use. Also how a new key is checked.
async function models({ aiId, key, fetchFn = fetch, signal }) {
  const ai = byId[aiId];
  let res;
  try { res = await fetchFn(base(ai) + '/models' + (ai.api.kind === 'anthropic' ? '?limit=100' : ''), { headers: headers(ai, key), signal }); }
  catch { throw new ApiError(`Couldn't reach ${ai.maker} to check the key. Check your internet connection.`, 'retry'); }
  if (!res.ok) throw explain(ai, res.status, await readError(res));
  const j = await res.json().catch(() => ({}));
  const ids = (j.data || j.models || []).map(m => String(m.id || m.name || '').replace(/^models\//, ''))
    .filter(id => ai.api.keep.test(id) && !ai.api.drop.test(id));
  return [...new Set(ids)].slice(0, 60);
}

module.exports = { send, models, ApiError };
