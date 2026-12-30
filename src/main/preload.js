const { contextBridge, ipcRenderer } = require('electron');
const calls = ['boot', 'agents', 'settings', 'prompts', 'key:save', 'key:remove', 'models', 'chat:get', 'chat:save', 'chat:delete', 'chat:deleteAll', 'chat:search', 'chat:export',
  'text:save', 'send', 'stop', 'term:start', 'term:stop', 'term:popout', 'app:launch', 'open', 'support:discord', 'update:check', 'update:get', 'update:install', 'chat:move', 'projects:use', 'projects:pickRoot', 'projects:room', 'projects:create', 'projects:add', 'projects:locate', 'projects:rename', 'projects:move', 'projects:remove', 'projects:delete', 'projects:open', 'projects:size', 'space', 'web:cache', 'data:open', 'web:clear'];
const events = ['reply', 'term:data', 'term:exit', 'theme', 'size', 'moving', 'update'];
contextBridge.exposeInMainWorld('lipiks', {
  call: (name, arg) => calls.includes(name) ? ipcRenderer.invoke(name, arg) : Promise.resolve({ ok: false, error: 'Blocked.' }),
  tell: (name, arg) => { if (name === 'term:write' || name === 'term:resize') ipcRenderer.send(name, arg); },
  on: (name, fn) => { if (!events.includes(name)) return () => {}; const h = (_e, d) => fn(d); ipcRenderer.on(name, h); return () => ipcRenderer.removeListener(name, h); }
});
