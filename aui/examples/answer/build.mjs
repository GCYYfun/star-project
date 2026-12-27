import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { build } from 'vite';
import {
  answerFrameSchema,
  chatAnswerVersion,
  chatAnswerFrameSchema,
  createAnswerPrompt,
  streamAnswer
} from 'aui/answer';

// Build against the public package exports. No preview app or live model is required.
const destination = resolve('.svelte-kit/answer-sdk');
mkdirSync(destination, { recursive: true });
const write = (name, data) => writeFileSync(resolve(destination, name), data);
const read = (name) => readFileSync(name, 'utf8');
const prompt = createAnswerPrompt();
const source = prompt.split('示例输出\n')[1];
if (!source) throw new Error('Missing authoring example');
const frames = [];
const terminal = await streamAnswer(
  {
    id: 'external-reader',
    signal: new AbortController().signal,
    running: (frame) => frames.push(frame)
  },
  source
);
frames.push(terminal);

const bundle = await build({
  configFile: false,
  plugins: [svelte({ configFile: false })],
  build: {
    write: false,
    lib: { entry: 'examples/answer/main.js', name: 'AuiAnswerExample', formats: ['iife'] },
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
if (!css || !js || js.imports.length || js.dynamicImports.length) {
  throw new Error('Expected a standalone Svelte example');
}

const manifest = JSON.parse(read('package.json'));
write(
  'README.md',
  read('examples/answer/README.md').replaceAll(
    'aui-0.0.1.tgz',
    manifest.name + '-' + manifest.version + '.tgz'
  )
);
write('ANSWER.md', read('ANSWER.md'));
write('AnswerLab.svelte', read('examples/answer/AnswerLab.svelte'));
write('agent-instructions.txt', prompt + '\n');
write('agent-instructions-v2.txt', createAnswerPrompt({}, chatAnswerVersion) + '\n');
write('aui-1.schema.json', JSON.stringify(answerFrameSchema, null, 2) + '\n');
write('aui-2.schema.json', JSON.stringify(chatAnswerFrameSchema, null, 2) + '\n');
write('example.ndjson', frames.map((frame) => JSON.stringify(frame)).join('\n') + '\n');
write(
  'answer-demo.html',
  `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>AUI 回答 SDK · 离线示例</title>
<style>${css}</style>
</head>
<body>
<div id="example"></div>
<noscript>此本地示例需要浏览器启用 JavaScript。</noscript>
<script>${js.code.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
<!-- Svelte
${read('node_modules/svelte/LICENSE.md')}
-->
`
);
console.log('AUI answer SDK files written to', destination);
