// Read the same revision even if the supplied checkout has local edits.
import { git, revision } from './reference.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const engines = fileURLToPath(new URL('../src/lib/engines/', import.meta.url));
const paths = new Set(git('ls-tree', '-r', '--name-only', revision, '--', 'packages').split('\n'));

// svelte-package resolves emitted ESM files using explicit .js and /index.js.
function normalize(text) {
  return text
    .trim()
    .replace(
      /(from |import\s*\(\s*)(['"])(\..*?)\2/g,
      (_, prefix, quote, specifier) =>
        prefix + quote + specifier.replace(/\.js$/, '').replace(/\/index$/, '') + quote
    );
}

console.log('Libraries.dev ' + revision);
let same = 0;
const adapted = [],
  added = [];
for (const pkg of readdirSync(engines).sort()) {
  let count = 0;
  const dir = join(engines, pkg);
  for (const name of readdirSync(dir, { recursive: true }).sort()) {
    if (!name.endsWith('.ts')) continue;
    const path = name.split(sep).join('/');
    const ref = 'packages/' + pkg + '/src/' + path;
    if (!paths.has(ref)) {
      added.push(pkg + '/' + path);
      continue;
    }
    const baseline = git('show', revision + ':' + ref);
    const port = readFileSync(join(dir, name), 'utf8');
    if (normalize(baseline) === normalize(port)) count++;
    else adapted.push(pkg + '/' + path);
  }
  console.log(pkg + '  ' + count);
  same += count;
}
console.log('同路径内容一致 ' + same + '，已适配 ' + adapted.length + '，单独提取 ' + added.length);
for (const path of adapted) console.log('适配  ' + path);
for (const path of added) console.log('提取  ' + path);
