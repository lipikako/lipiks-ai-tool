// Every AI Lipiks can reach, and the ways it can be reached.
// chat  = message it inside Lipiks (API key, or the AI's own command-line program)
// web   = its official website, inside Lipiks
// term  = its own terminal program, inside Lipiks
const AIS = [
  {
    id: 'chatgpt', name: 'ChatGPT', maker: 'OpenAI', code: 'Ch', group: 'chat', colour: '#46C7A2',
    modes: ['chat', 'web'], vision: true,
    api: {
      kind: 'responses', base: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys',
      models: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'], model: 'gpt-6.2-sol',
      keep: /^(gpt-|o\d|chat-latest)/, drop: /(image|audio|realtime|transcribe|tts|live|embedding|moderation|search|instruct|codex|cyber|\d{4}-\d{2}-\d{2})/
    },
    web: 'https://chatgpt.com/'
  },
  {
    id: 'claude', name: 'Claude', maker: 'Anthropic', code: 'Cl', group: 'chat', colour: '#F0976B',
    modes: ['chat', 'web'], vision: true,
    api: {
      kind: 'anthropic', base: 'https://api.anthropic.com/v1', keyUrl: 'https://platform.claude.com/settings/keys',
      models: ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2'], model: 'claude-sonnet-5-6',
      keep: /^claude-/, drop: /^$/
    },
    web: 'https://claude.ai/'
  },
  {
    id: 'gemini', name: 'Gemini', maker: 'Google', code: 'Ge', group: 'chat', colour: '#74A3FF',
    modes: ['chat', 'web'], vision: true,
    api: {
      kind: 'openai', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keyUrl: 'https://aistudio.google.com/apikey',
      models: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview'], model: 'gemini-3.8-flash',
      keep: /^gemini-/, drop: /(image|tts|audio|live|embedding|robotics|computer-use|omni|native)/
    },
    web: 'https://gemini.google.com/app',
    webNote: 'Google often blocks its sign-in inside other apps. If that happens, open Gemini in your browser.'
  },
  {
    id: 'grok', name: 'Grok', maker: 'xAI', code: 'Gr', group: 'chat', colour: '#CBD3DF',
    modes: ['chat', 'web'], vision: true,
    api: {
      kind: 'openai', base: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai/team/default/api-keys',
      models: ['grok-4.6', 'grok-4.5'], model: 'grok-4.6',
      keep: /^grok-/, drop: /(image|video|voice|imagine|embedding)/
    },
    web: 'https://grok.com/'
  },
  {
    id: 'deepseek', name: 'DeepSeek', maker: 'DeepSeek', code: 'De', group: 'chat', colour: '#8C93FF',
    modes: ['chat', 'web'], vision: false,
    api: {
      kind: 'openai', base: 'https://api.deepseek.com', keyUrl: 'https://platform.deepseek.com/api_keys',
      models: ['deepseek-flash', 'deepseek-v4-pro'], model: 'deepseek-flash',
      keep: /^deepseek-/, drop: /^$/
    },
    web: 'https://chat.deepseek.com/'
  },
  {
    id: 'opencode', name: 'OpenCode', maker: 'Open source', code: 'Oc', group: 'code', colour: '#B9D977',
    modes: ['chat', 'term'], vision: false,
    cli: { bin: 'opencode', run: 'opencode', install: 'npm install -g opencode-ai', kind: 'opencode' },
    site: 'https://opencode.ai/',
    signIn: 'Open the terminal and type /connect to choose a provider.'
  },
  {
    id: 'freebuff', name: 'Freebuff', maker: 'Codebuff', code: 'Fr', group: 'code', colour: '#F58BB6',
    modes: ['term'], vision: false,
    cli: { bin: 'freebuff', run: 'freebuff', install: 'npm install -g freebuff' },
    site: 'https://freebuff.com/',
    signIn: 'If it asks you to sign in, follow the steps it shows.'
  },
  {
    id: 'qoder', name: 'Qoder', maker: 'Qoder', code: 'Qo', group: 'code', colour: '#5CCBEA',
    modes: ['chat', 'term'], vision: false,
    cli: { bin: 'qodercli', run: 'qodercli', install: 'npm install -g @qoder-ai/qodercli', kind: 'qoder' },
    site: 'https://qoder.com/',
    signIn: 'Open the terminal and type /login.'
  },
  {
    id: 'zcode', name: 'ZCode', maker: 'Z.ai', code: 'Zc', group: 'code', colour: '#BC9BFF',
    modes: ['chat', 'web', 'term'], vision: false,
    api: {
      kind: 'openai', base: 'https://api.z.ai/api/paas/v4', keyUrl: 'https://z.ai/manage-apikey/apikey-list',
      models: ['glm-5.4', 'glm-5.3', 'glm-5.3-flash'], model: 'glm-5.3',
      keep: /^glm-/, drop: /(image|ocr|asr|tts|voice)/
    },
    web: 'https://chat.z.ai/',
    cli: { bin: 'zcode', run: 'zcode', download: 'https://zcode.z.ai/en', app: 'ZCode' },
    site: 'https://zcode.z.ai/en',
    signIn: 'If it asks you to sign in, follow the steps it shows.'
  }
];

const byId = Object.fromEntries(AIS.map(a => [a.id, a]));

// What the window is allowed to know (no regexes, no functions).
const publicCatalog = AIS.map(a => ({
  id: a.id, name: a.name, maker: a.maker, code: a.code, group: a.group, colour: a.colour,
  modes: a.modes, vision: a.vision, signIn: a.signIn || '', webNote: a.webNote || '',
  usesKey: !!a.api, keyUrl: a.api ? a.api.keyUrl : '',
  models: a.api ? a.api.models : [], model: a.api ? a.api.model : '',
  web: a.web || '',
  cli: a.cli ? { bin: a.cli.bin, install: a.cli.install || '', download: a.cli.download || '', chat: !!a.cli.kind } : null
}));

module.exports = { AIS, byId, publicCatalog };
