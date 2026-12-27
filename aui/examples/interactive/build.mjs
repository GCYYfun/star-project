import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { build } from 'vite';
import {
  baseFrameSchema,
  chatVersion,
  programVersion,
  sceneVersion,
  sceneFrameSchema,
  programFrameSchema,
  chatFrameSchema,
  createInteractivePrompt,
  streamFrames
} from 'aui/interactive';

// Build against the public package exports. No preview app or live model is required.
const destination = resolve('.svelte-kit/interactive-sdk');
mkdirSync(destination, { recursive: true });
const write = (name, data) => writeFileSync(resolve(destination, name), data);
const read = (name) => readFileSync(name, 'utf8');
const prompt = createInteractivePrompt();
const source = prompt.split('示例输出\n')[1];
if (!source) throw new Error('Missing authoring example');
const frames = [];
const terminal = await streamFrames(
  {
    id: 'external-reader',
    signal: new AbortController().signal,
    running: (frame) => frames.push(frame)
  },
  source
);
frames.push(terminal);

// Keep the SDK's regular module Worker in apps. The file:// example has no
// asset server. A data URL also works for opaque origins where browsers
// cannot import a module Worker from a file-backed Blob URL.
let workerFile;
const bundle = await build({
  configFile: false,
  plugins: [svelte({ configFile: false })],
  experimental: {
    renderBuiltUrl(filename, { hostType }) {
      if (hostType !== 'js' || !filename.endsWith('.js')) return;
      if (workerFile && filename !== workerFile) throw new Error('Unexpected executable asset');
      workerFile = filename;
      return { runtime: 'auiExampleWorkerUrl' };
    }
  },
  build: {
    write: false,
    lib: { entry: 'examples/interactive/main.js', formats: ['es'] },
    cssCodeSplit: false,
    target: 'es2022'
  }
});
const files = [bundle].flat().flatMap((result) => result.output);
const js = files.find((file) => file.type === 'chunk' && file.isEntry);
const css = files
  .filter((file) => file.type === 'asset' && file.fileName.endsWith('.css'))
  .map((asset) => asset.source)
  .join('\n');
const worker = files.find((file) => file.type === 'asset' && file.fileName === workerFile);
if (!css || !js || !worker || js.imports.length || js.dynamicImports.length) {
  throw new Error('Expected a standalone Svelte example');
}

const workerBytes = Buffer.from(worker.source).toString('base64');
const script = `const auiExampleWorkerUrl="data:text/javascript;base64,${workerBytes}";\n${js.code}`;
const manifest = JSON.parse(read('package.json'));
write(
  'README.md',
  read('examples/interactive/README.md').replaceAll(
    'aui-0.0.1.tgz',
    manifest.name + '-' + manifest.version + '.tgz'
  )
);
write('INTERACTIVE.md', read('INTERACTIVE.md'));
write('InteractiveLab.svelte', read('examples/interactive/InteractiveLab.svelte'));
write('agent-instructions.txt', prompt + '\n');
write('agent-instructions-v2.txt', createInteractivePrompt({}, chatVersion) + '\n');
write('agent-instructions-v3.txt', createInteractivePrompt({}, programVersion) + '\n');
write('agent-instructions-v4.txt', createInteractivePrompt({}, sceneVersion) + '\n');
write('aui-4.schema.json', JSON.stringify(sceneFrameSchema, null, 2) + '\n');
write('aui-3.schema.json', JSON.stringify(programFrameSchema, null, 2) + '\n');
write('aui-1.schema.json', JSON.stringify(baseFrameSchema, null, 2) + '\n');
write('aui-2.schema.json', JSON.stringify(chatFrameSchema, null, 2) + '\n');
write('example.ndjson', frames.map((frame) => JSON.stringify(frame)).join('\n') + '\n');
write(
  'interactive-demo.html',
  `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; worker-src data:; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>AUI Interactive UI SDK · 离线示例</title>
<style>${css}</style>
</head>
<body>
<div id="example"></div>
<noscript>此本地示例需要浏览器启用 JavaScript。</noscript>
<script type="module">${script.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
<!-- Svelte
${read('node_modules/svelte/LICENSE.md')}
${read('THIRD_PARTY_NOTICES.md').split('### Lucide').at(-1)}
-->
`
);
console.log('Interactive UI SDK files written to', destination);
