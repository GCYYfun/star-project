// Ship the same WS contract as Python without a runtime dependency on its package.
import { readFile, writeFile } from 'node:fs/promises';
const source = new URL('../src/star_world_protocol/swp.schema.json', import.meta.url);
const { $defs, $schema } = JSON.parse(await readFile(source, 'utf8'));
const used = {};
function include(value) {
  if (typeof value !== 'object' || value === null) return;
  if ('$ref' in value) {
    const name = value.$ref.slice('#/$defs/'.length);
    if (!Object.hasOwn(used, name)) {
      if (!$defs[name]) throw new Error('Missing schema ' + name);
      used[name] = $defs[name];
      include(used[name]);
    }
  }
  for (const child of Object.values(value)) include(child);
}
const root = { $schema, $ref: '#/$defs/WS' };
include(root);
await writeFile(
  new URL('./dist/schema.js', import.meta.url),
  'export const document=' + JSON.stringify({ ...root, $defs: used }) + ';\n'
);
