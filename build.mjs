import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'fs';
rmSync('dist-ui', { recursive: true, force: true }); mkdirSync('dist-ui');
await build({
  entryPoints: { app: 'src/ui/app.jsx' }, bundle: true, minify: true, outdir: 'dist-ui', format: 'iife', target: 'chrome140',
  jsx: 'automatic', jsxImportSource: 'preact', loader: { '.woff2': 'file' }, assetNames: 'fonts/[name]', legalComments: 'none', logLevel: 'info'
});
cpSync('src/ui/index.html', 'dist-ui/index.html');
