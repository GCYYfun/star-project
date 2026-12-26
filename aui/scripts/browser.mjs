// This optional check uses the reference checkout's React runtime. It never
// installs React in AUI or includes the comparison fixture in the package.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { checkout, git, revision } from './reference.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
// Use the gallery's local Inter for public examples. Load it before the
// initial measurements, especially for the two wave snapshot surfaces.
const inter = readFileSync(
  join(root, 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')
).toString('base64');
export const fontCSS = `@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${inter}) format('woff2')}`;
export async function loadInter(page) {
  await page.evaluate(async () => {
    for (const weight of [400, 500, 600]) {
      if (!(await document.fonts.load(weight + ' 16px Inter')).length)
        throw Error('Inter failed to load');
    }
    await document.fonts.ready;
  });
}

// A Playwright clock controls JS callbacks. CSS and Element.animate normally
// still use wall time, so a slow GPU submission can consume a whole fade
// before the test ever gets a chance to seek it.
export async function pauseTimeline(page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Animation.setPlaybackRate', { playbackRate: 0 });
}

export async function compile(entry, names, site = false) {
  const packages = names.map((pkg) => 'packages/' + pkg + '/src');
  if (site)
    packages.push(
      'sites/home/src',
      'sites/home/public/assets/wave-components',
      'sites/home/public/images'
    );
  if (
    git('rev-parse', 'HEAD').trim() !== revision ||
    git('status', '--porcelain', '--', ...packages).trim()
  ) {
    throw new Error('请使用源码未修改的 Libraries.dev ' + revision + ' 检出目录');
  }
  const source = createRequire(join(resolve(process.argv[3] ?? checkout), 'package.json'));
  const alias = {
    '@original': join(checkout, 'packages'),
    '@home': join(checkout, 'sites/home/src'),
    ...Object.fromEntries(names.map((pkg) => [pkg, join(checkout, 'packages', pkg, 'src/index.ts')]))
  };
  for (const name of ['react', 'react-dom']) {
    const manifest = source.resolve(name + '/package.json');
    if (source(manifest).version !== '18.3.1') throw new Error('基准需要 ' + name + ' 18.3.1');
    alias[name] = dirname(manifest);
  }
  const local = resolve(root, '../test-results/pw-browsers');
  if (existsSync(local)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= local;

  const result = await build({
    root,
    configFile: false,
    logLevel: 'error',
    plugins: [
      svelte({ configFile: false }),
      {
        name: 'public-showcase-fixtures',
        enforce: 'pre',
        transform(source, id) {
          if (!id.startsWith(join(checkout, 'sites/home/src/'))) return;
          // Expose the page-local examples to the reference fixture only.
          if (id.endsWith('/metal.tsx')) return source + '\nexport { StageV2 };';
          if (id.endsWith('/voice.tsx')) return source + '\nexport { ChatExample, PhoneExample };';
          if (id.endsWith('/voice-ring.tsx')) return source + '\nexport { Examples as RingExamples };';
          if (id.endsWith('/avatars.tsx')) return source + '\nexport { Team };';
          if (id.endsWith('/orbs.tsx')) {
            const start = source.indexOf('        <div className="ex-orb-heroes">');
            const end = source.indexOf('      <p className="detail-playground-label">', start);
            if (start < 0 || end < 0) throw Error('上游粒子标签结构变化');
            const body = source.slice(start, end).trimEnd();
            return (
              source +
              '\nexport function Status({which}:{which:OrbState}){return <div>' +
              body
                .replace('HERO_PILLS.map', 'HERO_PILLS.filter(s=>s.state===which).map')
                .replace('CHIP_STATES.map', 'CHIP_STATES.filter(s=>s===which).map') +
              ';}'
            );
          }
        }
      }
    ],
    resolve: { alias, dedupe: ['svelte', 'three', '@paper-design/shaders'] },
    oxc: { jsx: { runtime: 'automatic' } },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      write: false,
      lib: { entry: join(root, entry), name: 'frames', formats: ['iife'] },
      rolldownOptions: { output: { codeSplitting: false } }
    }
  });
  const output = (Array.isArray(result) ? result[0] : result).output;

  return async function load(page) {
    for (const file of output)
      if (file.type === 'asset' && file.fileName.endsWith('.css'))
        await page.addStyleTag({ content: String(file.source) });
    const bundle = output.find((file) => file.type === 'chunk' && file.isEntry);
    await page.addScriptTag({ content: bundle.code });
  };
}
export async function launch(args = []) {
  const { chromium } = await import('playwright');
  // High-DPI wave captures are expensive on SwiftShader. On macOS this
  // opt-in affects both sides and leaves CSS compositing settings intact.
  const metal = process.env.AUI_WEBGL === 'metal';
  if (metal && process.platform !== 'darwin') throw Error('Metal 对照需要 macOS');
  const browser = await chromium.launch({
    channel: process.env.STAR_BROWSER || undefined,
    args: metal ? [...args, '--use-gl=angle', '--use-angle=metal', '--enable-gpu'] : args
  });
  if (metal) {
    try {
      const probe = await browser.newPage();
      const renderer = await probe.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const debug = gl?.getExtension('WEBGL_debug_renderer_info');
        return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : '';
      });
      await probe.close();
      if (!renderer.includes('Metal')) throw Error('未检测到 Metal 渲染器');
    } catch (e) {
      await browser.close();
      throw e;
    }
  }
  return browser;
}
