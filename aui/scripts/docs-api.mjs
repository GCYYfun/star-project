import ts from 'typescript';
import assert from 'node:assert/strict';
import { interactiveModules, moduleHref } from '../src/routes/docs/interactive/catalog.ts';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, relative, isAbsolute } from 'node:path';
import {
  categories,
  components,
  relatedComponents,
  agentVariants
} from '../src/routes/docs/registry.ts';
import { families } from '../src/routes/catalog.ts';

const inPackage = (node) => {
  const path = relative('dist', node.getSourceFile().fileName);
  return !isAbsolute(path) && !path.startsWith('..');
};
const entry = resolve('dist/index.d.ts');
// Read the same type graph as a Svelte consumer, including re-exports and Liquid.Item.
const program = ts.createProgram([entry], {
  strict: true,
  skipLibCheck: true,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  module: ts.ModuleKind.ESNext,
  types: []
});
const checker = program.getTypeChecker();
const source = program.getSourceFile(entry);
if (!source) throw new Error('Missing dist/index.d.ts. Run pnpm docs:sync.');
const api = {};
for (const symbol of checker.getExportsOfModule(checker.getSymbolAtLocation(source))) {
  const type = checker.getTypeOfSymbolAtLocation(symbol, source);
  const signature = type.getCallSignatures()[0];
  if (!signature || signature.declaration?.parent.name?.getText() !== 'Component') continue;
  const props = signature.parameters[1];
  const bag = checker.getTypeOfSymbolAtLocation(props, source);
  // Exclude inherited DOM attributes. Keep component-specific overrides and callbacks.
  const fields = {};
  for (const prop of bag.getProperties()) {
    const declaration = prop.declarations?.find(inPackage);
    if (!declaration) continue;
    const spelling =
      declaration.type?.getText().replace(/\s+/g, ' ') ??
      checker.typeToString(
        checker.getTypeOfSymbolAtLocation(prop, source),
        source,
        ts.TypeFormatFlags.NoTruncation
      );
    fields[prop.name + (prop.flags & ts.SymbolFlags.Optional ? '?' : '')] = spelling;
  }
  if (!Object.keys(fields).length) throw new Error('No component props for ' + symbol.name);
  api[symbol.name] = fields;
}

const docs = 'src/routes/docs';
const examples = readdirSync(docs + '/examples')
  .filter((f) => f.endsWith('.svelte'))
  .map((f) => f.slice(0, -7));
const missing = Object.keys(api).filter((name) => !examples.includes(name));
const extra = examples.filter((name) => !Object.hasOwn(api, name));
if (!examples.length || missing.length || extra.length) {
  throw new Error(
    'Missing examples: ' + missing.join(', ') + '. Unregistered examples: ' + extra.join(', ')
  );
}
const catalogNames = components.map((item) => item.name);
if (
  new Set(components.map((c) => c.slug)).size !== components.length ||
  catalogNames.length !== examples.length ||
  examples.some((name) => !catalogNames.includes(name))
) {
  throw new Error('Each component must have one unique documentation route and category.');
}
if (
  new Set(families.map((f) => f.slug)).size !== families.length ||
  components.some((c) => !families.some((f) => f.slug === c.demo))
) {
  throw new Error('Each component must point to one existing family with a unique slug.');
}
for (const scene of families) {
  const members = relatedComponents(scene.slug);
  if (scene.kind === 'agent') {
    const variants = agentVariants(scene.slug);
    if (!variants.some((c) => c.name === scene.featured))
      throw new Error('Invalid featured component for ' + scene.slug);
    for (const item of members) {
      if (
        item.group !== scene.id ||
        (item.controlFor && !variants.some((c) => c.name === item.controlFor))
      )
        throw new Error('Inconsistent gallery role for ' + item.name);
    }
  }
  if (!members.length) throw new Error('Missing component reference for ' + scene.slug);
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const publicPaths = Object.keys(pkg.exports)
  .filter((key) => key === './interactive' || key.startsWith('./interactive/'))
  .map((key) => pkg.name + key.slice(1));
assert.deepEqual(
  interactiveModules.map((item) => item.path).sort(),
  publicPaths.sort(),
  'Check Interactive UI package exports against the SDK catalog.'
);
assert.equal(
  new Set(interactiveModules.map((item) => moduleHref(item.id))).size,
  publicPaths.length,
  'Each module must have a distinct reference.'
);
assert.equal(
  moduleHref('renderer'),
  '/docs/' + components.find((c) => c.name === 'InteractiveRenderer').slug
);
assert.deepEqual(
  readdirSync(docs + '/interactive/samples')
    .filter((name) => name.endsWith('.svelte'))
    .sort(),
  interactiveModules
    .filter((item) => item.id !== 'renderer')
    .map((item) => item.id + '.svelte')
    .sort(),
  'Each SDK chapter needs one runnable sample.'
);
const installation = [
  '需要 Svelte `' +
    pkg.peerDependencies.svelte +
    '`。把当前版本的压缩包放在使用方项目根目录，执行以下命令。',
  '',
  '```sh',
  'pnpm add ./' + pkg.name + '-' + pkg.version + '.tgz',
  '```'
].join('\n');
const table = [
  '| 分类 | 公开导出 |',
  '| --- | --- |',
  ...categories.map(
    (group) =>
      '| ' + group.title + ' | ' + group.items.map((item) => '`' + item.name + '`').join('、') + ' |'
  )
].join('\n');
function sync(path, value) {
  if (process.argv.includes('--write')) writeFileSync(path, value);
  else if (readFileSync(path, 'utf8') !== value) {
    throw new Error(path + ' is stale. Run pnpm docs:sync and review the changes.');
  }
}
let readme = readFileSync('README.md', 'utf8');
for (const [key, content] of [
  ['install', installation],
  ['catalog', table]
]) {
  const from = '<!-- aui:' + key + ' -->';
  const to = '<!-- /aui:' + key + ' -->';
  const start = readme.indexOf(from);
  const end = readme.indexOf(to);
  if (start < 0 || end < start) throw new Error('Missing README markers for ' + key);
  readme = readme.slice(0, start + from.length) + '\n' + content + '\n' + readme.slice(end);
}
sync('README.md', readme);
sync(docs + '/api.generated.json', JSON.stringify(api, null, 2) + '\n');
console.log(
  'AUI documentation matches ' +
    examples.length +
    ' public Svelte components and ' +
    publicPaths.length +
    ' Interactive UI exports.'
);
