// Only the public script-driven presentations are loaded. No model, loader,
// media permission or device connection participates in this check.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { compile, launch, fontCSS, loadInter, pauseTimeline } from './browser.mjs';
import { revision, git } from './reference.mjs';
import { measure } from './motion/pixels.mjs';

const directory = resolve(process.argv[4] || 'test-results/aui/showcases');
mkdirSync(directory, { recursive: true });
const original = await compile('scripts/motion/official-demos.js', ['voice-ring'], true);
const port = await compile('scripts/motion/svelte-demos.js', ['voice-ring'], true);
// The cursor readout moves at fractional coordinates. Keep its text on
// the software rasterizer so a layer doesn't reuse a previous GPU tile.
const browser = await launch([
  '--disable-threaded-animation',
  '--disable-gpu-compositing',
  // Repaint complete tiles. Partial rasters around a focused input can
  // reuse an antialiased edge painted before its blurred background moved.
  '--disable-partial-raster',
  '--run-all-compositor-stages-before-draw'
]);
const frameDate = Date.UTC(2026, 0, 1);
const data = { revision, browser: browser.version(), results: [] };
const demos = {
  position: [
    320, 528, 672, 736, 1184, 1232, 1296, 1984, 3808, 5584, 5664, 6240, 6352, 6912, 7392, 8912, 11264,
    12000, 12608, 13808, 15408
  ],
  mood: [
    320, 1200, 2336, 2928, 3696, 5104, 6064, 6416, 7008, 7584, 8384, 10048, 10256, 11200, 12640, 13408,
    14848, 15168, 16016
  ]
};
async function pageFor(kind, width, reference, errors) {
  const height = Math.round((kind === 'position' ? 760 : 520) * Math.min(1, width / 880));
  const page = await browser.newPage({
    viewport: { width, height },
    colorScheme: 'dark',
    deviceScaleFactor: 1
  });
  page.on('pageerror', (e) => errors.push([kind, reference, e.message]));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (
      url.origin === 'https://fixture.invalid' &&
      /^\/assets\/voice-position\/(microphone-01|close)\.svg$/.test(url.pathname)
    )
      return route.fulfill({
        contentType: 'image/svg+xml',
        body: git('show', 'HEAD:sites/home/public' + url.pathname)
      });
    return route.abort();
  });
  const html = git(
    'show',
    'HEAD:sites/home/' + (kind === 'position' ? 'voice-position' : 'mood-recognition') + '.html'
  );
  const controls = html.slice(
    html.indexOf('    .mui-play {'),
    html.indexOf('    /* Below the showcase')
  );
  await page.setContent(`<!doctype html><base href="https://fixture.invalid/"><style>
    ${fontCSS}
    *{box-sizing:border-box}body,p{margin:0}body{font:16px/1.25 Inter,sans-serif;--font-sans:Inter,sans-serif;color:#ededed;background:#111}
    ${reference ? '.mui-stage{position:relative;overflow:hidden;border-radius:16px;background:#171717}' + controls : ''}
    </style><main data-kind="${kind}" class="${reference ? 'mui-stage' : ''}">${reference ? '<div id="' + kind + '-demo"></div>' : ''}</main>`);
  await loadInter(page);
  await pauseTimeline(page);
  await page.evaluate(() => {
    const raf = requestAnimationFrame.bind(window);
    window.present = () => new Promise((done) => raf(() => raf(done)));
  });
  await page.clock.install({ time: new Date(frameDate) });
  await page.clock.pauseAt(new Date(frameDate + 60000));
  await (reference ? original : port)(page);
  await page.evaluate(async () => {
    await window.present();
    let seed = 12;
    Math.random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const birth = new WeakMap();
    // Record the creation time of CSS transitions inside long virtual-time
    // steps (e.g. when the lock, disclosure, or payment state changes).
    const observer = new MutationObserver(() => window.seek());
    observer.observe(document.querySelector('main'), {
      attributes: true,
      subtree: true,
      attributeFilter: [
        'class',
        'data-live',
        'data-agreed',
        'data-state',
        'data-large',
        'data-paid',
        'data-locked',
        'data-resetting',
        'data-on',
        'data-pending',
        'data-playing'
      ]
    });
    // The pointer scales for 90 ms on press. Its changes are inline rather
    // than class-based. Observe opacity and the press separately from motion.
    const pointer = document.querySelector('.mood-pointer');
    if (pointer) {
      let previous;
      const press = new MutationObserver(() => {
        const key = [pointer.style.opacity, pointer.style.getPropertyValue('--press')].join('|');
        if (key !== previous) window.seek();
        previous = key;
      });
      press.observe(pointer, { attributeFilter: ['style'] });
    }
    window.seek = () => {
      for (const animation of document.getAnimations()) {
        if (!birth.has(animation)) {
          birth.set(animation, performance.now());
          animation.pause();
        }
        animation.currentTime = performance.now() - birth.get(animation);
      }
    };
    window.seek();
  });
  return page;
}

async function advance(page, ms, kind) {
  if (ms === 'toggle') await page.locator('.mui-play').evaluate((el) => el.click());
  else if (kind === 'mood') {
    // Let Chromium present each fractional pointer position. Skipping paints
    // can change the cached glyph origin for the HUD even on two copies of
    // the very same page. Keep both pages' own styles and text untouched.
    for (let remaining = ms; remaining > 0; remaining -= 16) {
      await page.clock.runFor(Math.min(remaining, 16));
      if (remaining > 16) await page.evaluate(() => window.present());
    }
  } else await page.clock.runFor(ms);
  const state = await page.evaluate(async () => {
    window.seek();
    await window.present();
    window.seek();
    await window.present();
    const node = (s) => document.querySelector(s);
    const text = (s) => node(s)?.textContent.trim().replace(/\s+/g, ' ');
    const kind = document.querySelector('main').dataset.kind;
    return {
      animations: document
        .getAnimations()
        .map((a) => [a.transitionProperty ?? a.animationName, a.currentTime]),
      playing: node('.mui-play')?.dataset.playing,
      stage: node('.vp-stage')?.getBoundingClientRect().toJSON(),
      ...(kind === 'mood'
        ? {
            state: node('.mood-screen')?.dataset.state,
            agreed: node('.mood-pay')?.dataset.agreed,
            paid: node('.mood-btn')?.dataset.paid,
            position: node('.mood-pointer')?.style.transform,
            opacity: getComputedStyle(node('.mood-pointer')).opacity,
            pressed: getComputedStyle(node('.mood-arrow')).transform,
            reading: text('.hud-label'),
            // Include the moving reticle, hit markers and individual particle
            // paths so tiny raster differences can be distinguished from drift.
            overlays: node('.hud-svg')?.innerHTML,
            readout: node('.hud-label')?.getBoundingClientRect().toJSON(),
            headline: node('.hud-l1')?.getBoundingClientRect().toJSON(),
            clipping: getComputedStyle(node('.hud-l1')).clipPath,
            transform: getComputedStyle(node('.hud-l1')).transform,
            pointer: node('.mood-pointer')?.style.getPropertyValue('--press')
          }
        : {
            clock: text('.vp-clock'),
            label: node('.vp-emitter-label')?.getBoundingClientRect().toJSON(),
            source: text('.vp-emitter-label'),
            live: node('.vp-emitter')?.dataset.live,
            large: node('.vp-composer')?.dataset.large,
            values: [...document.querySelectorAll('.vp-read,.vp-pct')].map((el) => el.textContent),
            canvas: node('.vp-ring canvas')?.width
          })
    };
  });
  return { state, frame: (await page.screenshot()).toString('base64') };
}

try {
  for (const [kind, times] of Object.entries(demos)) {
    if (!new RegExp(process.env.ONLY || '').test(kind)) continue;
    const width = Number(process.env.WIDTH ?? 880),
      errors = [];
    const pages = await Promise.all([true, false].map((ref) => pageFor(kind, width, ref, errors)));
    const frames = [];
    let previous = 0;
    for (const at of [
      ...times,
      'toggle',
      times.at(-1) + 384,
      'toggle',
      times.at(-1) + 928,
      times.at(-1) + 2032
    ]) {
      const step = at === 'toggle' ? at : at - previous;
      if (at !== 'toggle') previous = at;
      const [a, b] = await Promise.all(pages.map((page) => advance(page, step, kind)));
      const { screen, ...pixels } = await pages[0].evaluate(measure, [a.frame, b.frame]);
      const file = kind + '-' + String(frames.length + 1).padStart(2, '0') + '.png';
      writeFileSync(join(directory, file), Buffer.from(screen, 'base64'));
      const diff = Object.keys(a.state).filter(
        (key) => key !== 'animations' && JSON.stringify(a.state[key]) !== JSON.stringify(b.state[key])
      );
      console.log(kind, at, pixels.changed, pixels.large, pixels.mean, diff.join(','));
      if (diff.length || !pixels.left || !pixels.right || pixels.changed) process.exitCode = 1;
      frames.push({ file, at, pixels, diff, original: a.state, svelte: b.state });
      if (errors.length || !a.state.stage || !b.state.stage) throw new Error(JSON.stringify(errors));
    }
    data.results.push({ name: kind, width, frames });
    writeFileSync(join(directory, 'results.json'), JSON.stringify(data));
    await Promise.all(pages.map((p) => p.close()));
  }
  if (!data.results.length) throw new Error('未匹配到测试演示');
} finally {
  await browser.close();
}
