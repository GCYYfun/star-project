// Replays a sequence twice in isolated browser contexts. No React or screenshots
// are needed by the Svelte library, its demo or ordinary web tests.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { compile, launch, fontCSS, loadInter, pauseTimeline } from './browser.mjs';
import { measure } from './motion/pixels.mjs';
import { revision, git, checkout } from './reference.mjs';
import { scenarios } from './motion/scenarios.mjs';

const film = process.argv.includes('--video');
const directory = resolve(
  process.argv[4] && process.argv[4] !== '--video'
    ? process.argv[4]
    : film
      ? 'test-results/aui/film'
      : 'test-results/aui/motion'
);
const filter = new RegExp(process.env.ONLY || '');
const cases = scenarios.filter((s) => filter.test(s.name));
if (!cases.length) throw new Error('未匹配到测试场景');
const load = await compile(
  'scripts/motion/pair.jsx',
  [
    'thinking-orbs',
    'bot-avatars',
    'voice-ring',
    'liquid-gooey',
    'border-beam',
    'voice-glow',
    'distortion-waves',
    'metal-fx',
    'img-fx'
  ],
  true
);
const siteCSS = git('show', 'HEAD:sites/home/public/assets/examples.css');
const metalPage = git('show', 'HEAD:sites/home/metal.html');
const metalCSS =
  siteCSS.slice(siteCSS.indexOf('/* ── Metal examples:'), siteCSS.indexOf('/* ── Chat mock (Studio)')) +
  metalPage.slice(
    metalPage.indexOf('.metal-stage-row {'),
    metalPage.indexOf('</style>', metalPage.indexOf('.metal-stage-row {'))
  );
// Hide only the other gallery row. Each visible row comes from the public
// component, including its own mask, DOM measurements and cursor hooks.
const metalRow = (variant) =>
  '.detail-examples{width:100%}.mx-row{display:flex;align-items:center;justify-content:center;height:auto}.mx-row' +
  (variant === 'composer' ? '.mx-row--card' : ':not(.mx-row--card)') +
  '{display:none}';
const voiceCSS =
  siteCSS.slice(
    siteCSS.indexOf('/* ── Chat mock (Studio)'),
    siteCSS.indexOf('/* ── Chat mock — light')
  ) +
  siteCSS.slice(siteCSS.indexOf('/* Recording pill —'), siteCSS.indexOf('/* Light chat and pill')) +
  siteCSS.slice(
    siteCSS.indexOf('/* The phone is scaled with a transform'),
    siteCSS.indexOf('/* ── Bot avatars')
  ) +
  siteCSS.slice(siteCSS.indexOf('.mock-goo-host {'));
const lightVoiceCSS =
  siteCSS.slice(siteCSS.indexOf('/* ── Chat mock — light'), siteCSS.indexOf('/* Recording pill —')) +
  siteCSS.slice(
    siteCSS.indexOf('/* Light chat and pill'),
    siteCSS.indexOf('/* The phone is scaled with a transform')
  );
const ringPage = git('show', 'HEAD:sites/home/voice-ring.html');
const ringCSS =
  siteCSS.slice(siteCSS.indexOf('.example-row-full {'), siteCSS.indexOf('.example-row-split {')) +
  ringPage.slice(
    ringPage.indexOf('.vr-examples {'),
    ringPage.indexOf('\n', ringPage.indexOf('.vr-example-label {'))
  );
const beamPage = git('show', 'HEAD:sites/home/beam.html');
const publicBeam =
  siteCSS.slice(siteCSS.indexOf(':root {'), siteCSS.indexOf('/* The examples block')) +
  siteCSS.slice(siteCSS.indexOf('.mock-chat {'), siteCSS.indexOf('/* ─── Mock UI: Working task')) +
  siteCSS.slice(siteCSS.indexOf('.mock-icon-btn {'), siteCSS.indexOf('/* ─── Light theme: match')) +
  beamPage.slice(
    beamPage.indexOf('.beam-card {'),
    beamPage.indexOf('</style>', beamPage.indexOf('.beam-card {'))
  );
const publicExamples =
  siteCSS.slice(siteCSS.indexOf(':root {'), siteCSS.indexOf('/* The examples block')) +
  siteCSS.slice(siteCSS.indexOf('.t-shimmer {'), siteCSS.indexOf('/* ─── Mock UI: Subscribe')) +
  siteCSS.slice(siteCSS.indexOf('.ex-pill {'), siteCSS.indexOf('.ex-stack {')) +
  siteCSS.slice(siteCSS.indexOf('.ex-avatars-team {'), siteCSS.indexOf('/* Dev switches (localhost')) +
  siteCSS.slice(
    siteCSS.indexOf('.mock-bots {'),
    siteCSS.indexOf('\n', siteCSS.indexOf('.mock-thread-reply {'))
  );
const publicGooey = siteCSS.slice(
  siteCSS.indexOf('/* Morph: plus menu'),
  siteCSS.indexOf('/* ── Metal examples')
);
// Keep CSS transitions on the same timeline that getAnimations() seeks.
// Otherwise the compositor can present the previous opacity for one frame.
const browser = await launch([
  '--disable-threaded-animation',
  '--disable-gpu-compositing',
  // Repaint complete tiles. Partial rasters around a focused input can
  // reuse an antialiased edge painted before its blurred background moved.
  '--disable-partial-raster',
  '--run-all-compositor-stages-before-draw'
]);
const viewport = { width: 460, height: 360 };
const start = Date.UTC(2026, 0, 1);
const deviceScaleFactor = Number(process.env.DPR ?? 1);
const data = {
  revision,
  browser: browser.version(),
  viewport,
  deviceScaleFactor,
  webgl: process.env.AUI_WEBGL === 'metal' ? 'Metal' : undefined,
  results: []
};
mkdirSync(directory, { recursive: true });

async function open(
  { kind, props, name, viewport: size = viewport, surface = 'dark' },
  original,
  errors
) {
  const page = await browser.newPage({ viewport: size, deviceScaleFactor, colorScheme: surface });
  page.on('pageerror', (e) => errors.push([original, e.message, e.stack?.slice(0, 440)]));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push([original, msg.text().slice(0, 320)]);
  });
  // Use the original asset paths and each checkout’s own files. No external
  // requests participate in the comparison.
  const example = kind === 'ThinkingOrbLabel' || kind.endsWith('Demo') || /^Liquid.+/.test(kind);
  if (
    kind === 'VoiceBeamDemo' ||
    kind === 'BorderBeamDemo' ||
    kind === 'LiquidImages' ||
    kind === 'DistortionWaveDemo' ||
    props.images
  ) {
    await page.route('**/*', (route) => {
      const path = new URL(route.request().url()).pathname;
      if (/^\/assets\/icons\/(plus-16|mic-16|chevron-1[56]|voice-mic-20)\.svg$/.test(path))
        return route.fulfill({
          contentType: 'image/svg+xml',
          body: git('show', 'HEAD:sites/home/public' + path)
        });
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      if (/^\/assets\/wave-components\/[\w-]+\.(svg|png)$/.test(path))
        return route.fulfill({
          contentType: path.endsWith('.svg') ? 'image/svg+xml' : 'image/png',
          body: readFileSync(join(checkout, 'sites/home/public', path))
        });
      if (!/^\/images\/(gen-[123]|melt-[ab])\.jpg$/.test(path)) return route.abort();
      const file = original
        ? join(checkout, 'sites/home/public', path)
        : new URL('../static' + path, import.meta.url);
      return route.fulfill({ contentType: 'image/jpeg', body: readFileSync(file) });
    });
    await page.goto('https://fixture.invalid/');
  }
  await page.setContent(`<!doctype html><style>
    body{margin:0;background:#111;color:white;color-scheme:dark;font:16px/1.25 sans-serif}
    ${example ? fontCSS + ':root{--font-sans:Inter,sans-serif}body{font-family:var(--font-sans)}' : ''}
    ${kind === 'ThinkingOrbLabel' || kind === 'BotAvatarDemo' ? '*{box-sizing:border-box} :root{--text-muted:rgba(202,202,202,.7)}main{grid-template-columns:100%}' + (original ? publicExamples + ' .ex-orb-cell{display:flex}' : '') : ''}
    ${kind === 'MetalFxDemo' ? '*{box-sizing:border-box;margin:0;padding:0}:root{--text:#fff}main{grid-template-columns:100%}' + (original ? metalCSS + metalRow(props.variant) : '') : ''}
    ${kind === 'VoiceBeamDemo' ? '*{box-sizing:border-box}main{grid-template-columns:100%}.voice-fit{width:100%;max-width:371px}' + (props.type === 'mobile' ? 'main{display:flex!important;align-items:flex-start!important;justify-content:center;padding-top:48px}' : '') + (original ? voiceCSS : '') : ''}
    ${kind === 'VoiceRingDemo' ? '*{box-sizing:border-box}main{grid-template-columns:100%}.detail-examples{width:100%}' + (original ? publicExamples + ringCSS : '') : ''}
    ${kind === 'BorderBeamDemo' ? '*{box-sizing:border-box}body{color:white}' + (original ? publicBeam : '') : ''}
    main{display:grid;width:${size.width}px;height:${size.height}px;place-items:center}
    ${kind === 'DistortionWaveDemo' ? '*{box-sizing:border-box;margin:0;padding:0}main{container:wc-stage / inline-size; grid-template-columns:100%}' : ''}
    button{padding:0;border:none;display:block;font:inherit;color:inherit;cursor:pointer}
    ${kind.startsWith('Liquid') && kind !== 'Liquid' ? '*{box-sizing:border-box}' + (original ? publicGooey : '') : ''}
    .host{display:grid;place-items:center;width:260px;height:64px;background:#262629;border-radius:32px}
    .blue{background:#16468b}
    .transparent{background:transparent}
    .pool{display:flex;gap:4px;position:relative}
    .blob{height:54px;width:54px;display:block;object-fit:cover;border-radius:27px;background:transparent}
    ${kind === 'ImageGeneration' || kind === 'DistortionWave' ? '.host{height:160px;border-radius:28px}' : ''}
    ${props.images && kind === 'ImageGeneration' ? '.host{width:280px;height:280px;border-radius:20px}' : ''}
    ${kind === 'MetalFx' && props.variant === 'circle' ? '.host{width:96px;height:96px;border-radius:50%}' : ''}
    ${surface === 'light' ? 'body{background:#f2f2f3;color:#191919;color-scheme:light}.host:not(.transparent){background:white}' : ''}
    ${surface === 'light' && original && kind === 'VoiceBeamDemo' ? lightVoiceCSS : ''}
  </style><main></main>`);
  if (kind === 'VoiceBeamDemo')
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, surface);
  if (example) await loadInter(page);
  await pauseTimeline(page);
  // Frame callbacks and timers use the virtual clock. Native presentation
  // frames only wait for layout, image decoding, observers and GPU submission.
  await page.evaluate(() => {
    const frame = requestAnimationFrame.bind(window);
    window.present = () => new Promise((resolve) => frame(() => frame(() => resolve())));
  });
  await page.clock.install({ time: new Date(start) });
  await page.clock.pauseAt(new Date(start + 60000));
  await load(page);
  await page.evaluate(
    async (options) => {
      const birth = new WeakMap();
      window.seek = () => {
        for (const animation of document.getAnimations()) {
          if (!birth.has(animation)) {
            birth.set(animation, performance.now());
            animation.pause();
          }
          animation.currentTime = performance.now() - birth.get(animation);
          // A seek alone leaves paused Element.animate() promises pending.
          // Let the host run its normal finished callbacks at the endpoint.
          if (
            options.props.interactive &&
            animation.constructor === Animation &&
            animation.currentTime >= animation.effect.getComputedTiming().endTime
          )
            animation.finish();
        }
      };
      if (['DistortionWaveDemo', 'BotAvatarDemo'].includes(options.kind)) {
        // Some captions and the CTA release start in a timer, between two
        // screenshots. Freeze the CSS clock as soon as the class is applied.
        new MutationObserver(() => window.seek()).observe(document.querySelector('main'), {
          subtree: true,
          childList: true,
          attributes: true,
          // The two nested beams start fading on an attribute change,
          // independently of the button label and the WebGL clock.
          attributeFilter: ['class', 'data-fading', 'data-active']
        });
      }
      await window.stage(options);
      if (options.kind === 'VoiceBeamDemo') {
        const phone = document.querySelector('.mock-phone');
        if (phone)
          new MutationObserver(() => window.seek()).observe(phone, {
            subtree: true,
            childList: true,
            attributeFilter: ['style', 'data-hidden']
          });
      }
      // Materials finish on idle callbacks. Register the opacity transition
      // at the DOM change, before a slow render can outlast its 300 ms ramp.
      if (options.kind.startsWith('BotAvatar')) {
        const fades = new MutationObserver(() => window.seek());
        for (const canvas of document.querySelectorAll('main canvas')) {
          void getComputedStyle(canvas).opacity;
          fades.observe(canvas, { attributeFilter: ['style'] });
        }
      }
      await window.present();
      if (window.warmDemo) await window.warmDemo();
      window.seek();
    },
    { kind, props, original }
  );
  if (kind.startsWith('DistortionWave')) waves.add(page);
  return page;
}

const waves = new WeakSet();
async function action(page, step) {
  const { pointer, click, down, up, method, options, props, ms } = step;
  if (step.input != null) {
    const input = page.locator('.mock-vchat-input,.mx-chat-input,.metal-search input');
    await input.fill(step.input);
    await input.blur();
  }
  if (pointer) await page.mouse.move(...pointer);
  if (step.cta) {
    const box = await page.locator('.wc-cta,.aui-wc-cta').boundingBox();
    // Make :active its own sample. WebGL submission can otherwise let one
    // page paint the press before mouseup and the other only after it.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.evaluate(() => window.seek());
    await page.mouse.down();
    await page.evaluate(() => window.seek());
  }
  if (click) await page.mouse.click(...(Array.isArray(click) ? click : [230, 180]));
  if (down) await page.mouse.down();
  if (up) await page.mouse.up();
  if (method) await page.evaluate((args) => window.call(args), [method, options]);
  if (props) await page.evaluate((data) => window.change(data), props);
  await page.evaluate(async () => {
    await window.present();
    window.seek();
  });
  // Do not enqueue seconds of full-resolution shader draws in one go.
  // Yield to the compositor without changing virtual time or dropping RAFs.
  if (ms && waves.has(page)) {
    for (let remaining = ms; remaining > 0; remaining -= 64) {
      await page.clock.runFor(Math.min(64, remaining));
      if (remaining > 64) await page.evaluate(() => window.present());
    }
  } else if (ms) await page.clock.runFor(ms);
  const state = await page.evaluate(async () => {
    window.seek();
    await window.present();
    window.seek();
    await window.present();
    return window.read();
  });
  const bytes = await page.screenshot();
  return { state, bytes };
}

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function differences(a, b) {
  return ['now', 'events', 'levels', 'hit', 'active', 'blobs', 'wave', 'demo'].filter(
    (key) => !equal(a[key], b[key])
  );
}

async function compare(scenario) {
  const { name, steps } = scenario,
    frames = [],
    errors = [];
  let first,
    movedA = false,
    movedB = false;
  const pages = await Promise.all([true, false].map((original) => open(scenario, original, errors)));
  try {
    for (const [i, step] of steps.entries()) {
      const [a, b] = await Promise.all(pages.map((page) => action(page, step)));
      if (!first) first = [a.bytes, b.bytes];
      movedA ||= !first[0].equals(a.bytes);
      movedB ||= !first[1].equals(b.bytes);
      const { screen, ...pixels } = await pages[0].evaluate(
        measure,
        [a, b].map((r) => r.bytes.toString('base64'))
      );
      const diff = differences(a.state, b.state);
      const file = name + '-' + String(i + 1).padStart(2, '0') + '.png';
      writeFileSync(join(directory, file), Buffer.from(screen, 'base64'));
      frames.push({ file, step, pixels, diff, original: a.state, svelte: b.state });
      if (errors.length) throw new Error(JSON.stringify(errors));
    }
    if (!movedA || !movedB || !frames.some((f) => f.pixels.left && f.pixels.right))
      throw new Error(name + ' 未观察到双侧实际变化');
    if (
      scenario.kind.startsWith('DistortionWave') &&
      !frames.some((f) => f.original.wave?.[3] && f.original.wave?.[1])
    )
      throw new Error(name + ' 未启用 WebGL 转场');
    if (
      scenario.kind === 'ImageGeneration' &&
      !frames.some((f) => f.original.events.some((e) => e[1] === 'visible'))
    )
      throw new Error(name + ' 未完成显影');
    if (name === 'ImageGeneration-gallery-cycle') {
      for (const state of ['original', 'svelte']) {
        const log = frames.at(-1)[state].events;
        const images = log.filter((e) => e[1] === 'visible');
        const hide = log.find((e) => e[1] === 'hide');
        if (images.length < 2 || images[0][2] === images[1][2] || hide?.[0] - images[0][0] !== 2000)
          throw new Error(name + ' 图集未按默认时长轮换图片');
      }
    }
    const changes = frames.map((f) => f.pixels.changed);
    const keys = [...new Set(frames.flatMap((f) => f.diff))];
    console.log(
      name +
        ' ' +
        changes.filter((n) => !n).length +
        '/' +
        steps.length +
        '  ' +
        changes.join(',') +
        '  ' +
        keys.join(',')
    );
    if (keys.length || changes.some(Boolean)) process.exitCode = 1;
    data.results.push({
      name,
      surface: scenario.surface,
      viewport: scenario.viewport,
      kind: scenario.kind,
      props: scenario.props,
      frames
    });
    writeFileSync(join(directory, 'results.json'), JSON.stringify(data));
  } finally {
    await Promise.all(pages.map((page) => page.close()));
  }
}
try {
  if (film) {
    const { record } = await import('./motion/film.mjs');
    await record({
      browser,
      open,
      action,
      cases,
      directory,
      ratio: deviceScaleFactor,
      revision,
      differences
    });
  } else for (const scenario of cases) await compare(scenario);
} finally {
  await browser.close();
}
