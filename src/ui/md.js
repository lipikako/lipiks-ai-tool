import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import powershell from 'highlight.js/lib/languages/powershell';
import dos from 'highlight.js/lib/languages/dos';
hljs.registerLanguage('powershell', powershell); hljs.registerLanguage('dos', dos);
hljs.registerAliases(['ps1', 'pwsh'], { languageName: 'powershell' });
hljs.registerAliases(['bat', 'cmd'], { languageName: 'dos' });

const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const marked = new Marked({ gfm: true, breaks: true });
marked.use({
  renderer: {
    code({ text, lang }) {
      const l = (lang || '').trim().split(/\s+/)[0].toLowerCase();
      const html = l && hljs.getLanguage(l) ? hljs.highlight(text, { language: l, ignoreIllegals: true }).value : esc(text);
      return `<figure class="code" data-lang="${esc(l)}"><figcaption><span>${esc(l || 'text')}</span><button type="button" data-do="save">Save</button><button type="button" data-do="copy">Copy</button></figcaption><pre><code>${html}</code></pre></figure>`;
    },
    // Pictures from the web are shown as links, so a reply can't make your PC load anything by itself.
    image({ href, text }) { return `<a href="${esc(href)}">${esc(text || href)}</a>`; },
    html({ text }) { return esc(text); }
  }
});
const cache = new Map();
export function render(text) {
  if (cache.has(text)) return cache.get(text);
  const html = DOMPurify.sanitize(marked.parse(text), { ADD_ATTR: ['data-do', 'data-lang'], FORBID_TAGS: ['style', 'form', 'input', 'iframe'] });
  if (cache.size > 300) cache.delete(cache.keys().next().value);
  cache.set(text, html); return html;
}
export const EXT = { javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts', python: 'py', py: 'py', csharp: 'cs', cs: 'cs', 'c#': 'cs', html: 'html', xml: 'xml', css: 'css', json: 'json', bash: 'sh', sh: 'sh', shell: 'sh', powershell: 'ps1', ps1: 'ps1', dos: 'bat', bat: 'bat', cmd: 'bat', cpp: 'cpp', c: 'c', java: 'java', go: 'go', rust: 'rs', lua: 'lua', sql: 'sql', yaml: 'yml', yml: 'yml', markdown: 'md', md: 'md', php: 'php', ruby: 'rb', kotlin: 'kt', swift: 'swift', ini: 'ini' };
