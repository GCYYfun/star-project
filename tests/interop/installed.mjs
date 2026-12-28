/** Verify the distributable in a clean pnpm project, without workspace resolution. */
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const target = await mkdtemp(join(tmpdir(), 'swp-consumer-'));
const store = execFileSync('pnpm', ['store', 'path'], { encoding: 'utf8' }).trim();
const tarball = resolve(process.argv[2] || 'dist/star-swp-0.1.0.tgz');
const run = (name, args) => execFileSync(name, args, { cwd: target, stdio: 'inherit' });

try {
  const manifest = {
    private: true,
    type: 'module',
    dependencies: { '@star/swp': 'file:' + tarball },
    devDependencies: { typescript: '5.9.3' }
  };
  await writeFile(join(target, 'package.json'), JSON.stringify(manifest));
  await writeFile(
    join(target, 'index.ts'),
    `import { Connection, type Envelope, decode, encode, protocol } from '@star/swp';
const request: Envelope = decode(JSON.stringify({
  id: 'q1', sender: 'reader', recipient: 'station', type: 'capability',
  payload: {type: 'request', content: {request_id: 'r1',method:'list',input:{}}}
}));
const roundtrip = decode(encode(request));
if (typeof Connection.connect !== 'function' || protocol !== 'swp.0.1.json' || roundtrip.id !== 'q1')
  throw new Error('invalid published SDK');
console.log('Published TypeScript declarations and Node ESM round trip OK');
`
  );
  run('pnpm', ['install', '--prefer-offline', '--ignore-scripts', '--store-dir', resolve(store, '..')]);
  run('pnpm', ['exec', 'tsc', '--strict', '--module', 'nodenext', '--target', 'es2022', 'index.ts']);
  run(process.execPath, ['index.js']);
} finally {
  await rm(target, { recursive: true, force: true });
}
