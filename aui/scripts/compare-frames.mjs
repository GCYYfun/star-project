import { compile, launch } from './browser.mjs';
const load = await compile('scripts/frames.js', ['thinking-orbs', 'bot-avatars', 'voice-ring']);
const browser = await launch();
try {
  const page = await browser.newPage({
    viewport: { width: 920, height: 360 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce'
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setContent(`<!doctype html><style>
    body{display:flex;margin:0;background:#111;color-scheme:dark}
    main{display:grid;width:460px;height:360px;place-items:center}
  </style><main id="reference"></main><main id="svelte"></main>`);
  await load(page);
  for (const group of ['ThinkingOrb', 'BotAvatar', 'VoiceOrb', 'VoiceRing']) {
    if (group === 'VoiceOrb') await page.emulateMedia({ reducedMotion: 'no-preference' });
    const count = await page.evaluate((group) => window.compareFrames(group), group);
    console.log(group + '  ' + count + ' 组非空画面像素一致');
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser.close();
}
