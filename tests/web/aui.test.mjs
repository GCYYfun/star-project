import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, fork } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const local = resolve('test-results/pw-browsers');
if (existsSync(local)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= local;
const { chromium } = await import('playwright');
const cwd = resolve('aui');
const { compile } = createRequire(resolve(cwd, 'package.json'))('svelte/compiler');
let browser, server, urls;

before(async () => {
  execFileSync('pnpm', ['build'], { cwd, stdio: 'inherit', timeout: 90000 });
  server = fork('tests/preview.mjs', { cwd });
  [urls] = await Promise.race([
    once(server, 'message'),
    once(server, 'exit').then(() => {
      throw new Error('AUI preview stopped');
    })
  ]);
  browser = await chromium.launch({ channel: process.env.STAR_BROWSER || undefined });
});
after(async () => {
  if (server?.connected) server.disconnect();
  await browser?.close();
});

async function visit(t, options = {}) {
  const context = await browser.newContext({
    baseURL: urls.site,
    viewport: { width: 1280, height: 860 },
    ...options
  });
  const errors = [];
  context.on('weberror', (e) => errors.push(e.error().message));
  const page = await context.newPage();
  page.on('console', (m) => {
    if (/hydration_mismatch/.test(m.text())) errors.push(m.text());
  });
  page.setDefaultNavigationTimeout(45000);
  page.setDefaultTimeout(15000);
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  return page;
}

const stage = (page) => page.locator('[data-stage]');
const open = async (page, slug) => {
  const response = await page.goto('/' + slug);
  assert.equal(response.status(), 200);
  await stage(page).waitFor();
  // The server renders the stage before the client attaches its listeners.
  // An enabled playback control is the first observable interactive state.
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => true));
};
const button = (page, name) => page.getByRole('button', { name, exact: true });
async function chooseAppearance(scope, group, label) {
  const field = scope.getByRole('group', { name: group, exact: true });
  const option = button(field, label);
  await option.click();
  assert.equal(await option.getAttribute('aria-pressed'), 'true');
  assert.equal(await field.locator('button[aria-pressed=true]').count(), 1);
}
async function shortcut(page, name) {
  const trigger = button(page, '更多提问');
  await trigger.click();
  const option = button(page, name);
  const title = await option.getAttribute('title');
  await option.click();
  return title;
}

async function frame(locator) {
  return locator.screenshot({ caret: 'hide' });
}

async function painted(page, selector) {
  await page.waitForFunction((selector) => {
    const c = document.querySelector('[data-stage] ' + selector);
    if (!c?.width || !c.height) return false;
    const pixels = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
    return pixels?.some((channel, i) => i % 4 === 3 && channel > 0);
  }, selector);
}

async function checkPresets(page, group, selector, count) {
  const values = page.locator('[data-key="' + group + '"] button');
  assert.equal(await values.count(), count, group);
  const frames = new Set();
  for (const choice of await values.all()) {
    await choice.click();
    assert.equal(await choice.getAttribute('aria-pressed'), 'true');
    await painted(page, selector);
    frames.add(
      await stage(page)
        .locator(selector)
        .evaluate((el) => el.toDataURL())
    );
    compile(await page.locator('pre code').innerText(), { filename: group + '.svelte' });
  }
  assert.equal(frames.size, count, group + ' presets produce distinct stills');
}

test('Svelte consumers compose independent effects', async (t) => {
  execFileSync('pnpm', ['exec', 'tsc', '--project', 'tests/tsconfig.public.json'], {
    cwd,
    stdio: 'inherit',
    timeout: 60000
  });
  const page = await visit(t);
  const html = await (await page.request.get(urls.consumer)).text();
  assert.match(html, /Count 0/);
  await page.goto(urls.consumer);
  const input = page.getByLabel('Message');
  await input.fill('hello');
  await button(page, 'Count 0').click();
  await button(page, 'Add').click();
  await button(page, 'Count 2').waitFor();
  // A replacement props object must not orphan the unbound group's SVG.
  await page.waitForFunction(() => {
    const host = document.querySelector('[data-liquid-probe]');
    const shape = host?.querySelector('[data-gooey-svg] g[filter] rect');
    const item = host?.querySelector('[data-liquid-item]');
    return (
      shape &&
      shape.getBBox().width > 0 &&
      item &&
      [shape, item].every((el) => new DOMMatrix(getComputedStyle(el).transform).e === 22)
    );
  });
  const probe = page.locator('[data-liquid-probe]');
  const surface = probe.locator('[data-liquid-item] > span');
  for (const [radius, tag] of [
    ['1px 2px 3px 4px', 'path'],
    ['999px', 'rect']
  ]) {
    await surface.evaluate((el, value) => (el.style.borderRadius = value), radius);
    const shape = probe.locator('g[filter] > ' + tag);
    await shape.waitFor({ state: 'attached' });
    assert.equal(await probe.locator('g[filter] > *').count(), 1);
    assert.equal(await shape.evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).e), 22);
    if (tag === 'rect') {
      assert.ok(await shape.evaluate((node) => node.rx.baseVal.value === node.getBBox().height / 2));
    }
  }
  assert.equal(await input.inputValue(), 'hello');
  const ids = await page.locator('filter[id]').evaluateAll((nodes) => nodes.map((n) => n.id));
  assert.ok(ids.length >= 2);
  assert.equal(new Set(ids).size, ids.length);
  await button(page, 'Show metals').click();
  await page.waitForFunction(() => {
    const surfaces = [...document.querySelectorAll('.metal-fx-root .metal-fx-canvas')];
    return (
      surfaces.length === 2 &&
      surfaces.every((c) => {
        const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        return px.some((alpha, i) => i % 4 === 3 && alpha > 0);
      })
    );
  });
  const pixels = () =>
    page.locator('.metal-fx-canvas').evaluateAll((els) => els.map((el) => el.toDataURL()));
  const [first, second] = await pixels();
  assert.ok(first !== second, 'two material presets produce distinct pixels');
  await button(page, 'Second').click();
  await page.waitForFunction(
    (prev) => document.querySelectorAll('.metal-fx-canvas')[1].toDataURL() !== prev,
    second
  );
  assert.ok((await pixels())[0] === first, 'updating one material leaves its neighbour intact');
});

test('animation clocks and host events follow actual playback', async (t) => {
  const page = await visit(t);
  const origin = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: new Date(origin) });
  await page.goto(urls.consumer);
  await page.clock.pauseAt(new Date(origin + 60000));
  const press = (name) => button(page, name).evaluate((el) => el.click());
  await press('Test playback');
  await page.getByRole('region', { name: 'Playback' }).waitFor();
  const log = async () => (await page.getByLabel('Log').textContent()).split(',').filter(Boolean).sort();
  // Hold the actual CSS fades. Advancing timers or finishing a child's
  // animation should not announce that the wrapper has finished.
  const fades = async (direction, finish = false) =>
    page.evaluate(
      ([direction, finish]) => {
        const active = document
          .getAnimations()
          .filter((a) => a.animationName?.includes('-fade-' + direction + '-'));
        for (const animation of active) {
          if (finish) animation.finish();
          else animation.pause();
        }
        return active.length;
      },
      [direction, finish]
    );
  assert.equal(await fades('in'), 3);
  await press('Inside');
  await button(page, 'Inside').evaluate((el) =>
    el.dispatchEvent(
      new AnimationEvent('animationend', {
        animationName: 'beam-fade-in-' + el.parentElement.dataset.beam,
        bubbles: true
      })
    )
  );
  await page.clock.runFor(720);
  assert.deepEqual(await log(), ['host']);
  await press('Mount another orb');
  await page.clock.runFor(80);
  const pair = async (selector) =>
    page.locator(selector).evaluateAll((nodes) => {
      const images = nodes.map((canvas) => canvas.toDataURL());
      return { same: images.length === 2 && images[0] === images[1], first: images[0] };
    });
  assert.equal((await pair('[data-orb]')).same, true, 'separately mounted orbs share the same phase');
  const level = () =>
    page
      .locator('[data-voice-beam]')
      .evaluateAll((nodes) =>
        nodes.map((el) => Number(el.style.getPropertyValue('--vb-level-' + el.dataset.voiceBeam)))
      );
  const idle = await pair('[data-voice-orb]');
  assert.equal(idle.same, true);
  await press('Input');
  const immediate = await pair('[data-voice-orb]');
  assert.ok(immediate.same && immediate.first === idle.first, 'prop writes do not integrate extra time');
  await page.clock.runFor(96);
  const loud = await pair('[data-voice-orb]');
  assert.ok(loud.same && loud.first !== idle.first);
  const [attack, reference] = await level();
  assert.ok(attack > 0 && attack < 0.94);
  assert.equal(attack, reference, 'manual and sampled levels have the same attack');
  await press('Input');
  await page.clock.runFor(256);
  const [release, sampled] = await level();
  assert.ok(release > 0 && release < attack);
  assert.equal(release, sampled);
  assert.ok((await pair('[data-voice-orb]')).same);
  assert.equal(await fades('in', true), 3);
  await page.getByLabel('Log').filter({ hasText: 'voice-in' }).waitFor();
  assert.deepEqual(await log(), ['border-in', 'host', 'voice-in']);
  await press('Toggle beams');
  assert.equal(await fades('out'), 3);
  await press('Toggle beams');
  await page.clock.runFor(720);
  assert.deepEqual(await log(), ['border-in', 'host', 'voice-in']);
  assert.equal(await fades('out', true), 3);
  await page.getByLabel('Log').filter({ hasText: 'voice-out' }).waitFor();
  assert.deepEqual(await log(), ['border-in', 'border-out', 'host', 'voice-in', 'voice-out']);
  assert.equal(await fades('in', true), 3);
  await page
    .getByLabel('Log')
    .filter({ hasText: /voice-in.*voice-in/ })
    .waitFor();
  assert.deepEqual(await log(), [
    'border-in',
    'border-in',
    'border-out',
    'host',
    'voice-in',
    'voice-in',
    'voice-out'
  ]);
});

test('visual effects respond to playback and interaction', async (t) => {
  const page = await visit(t);
  const surfaces = {
    'thinking-orbs': 'canvas[data-orb]',
    'bot-avatars': 'canvas[data-bot-avatar]',
    'liquid-metal': '.metal-fx-root .metal-fx-canvas'
  };
  for (const slug of ['border-beam', 'thinking-orbs', 'bot-avatars', 'liquid-metal']) {
    await open(page, slug);
    if (surfaces[slug]) await painted(page, surfaces[slug]);
    const a = await frame(stage(page));
    await wait(350);
    assert.ok(!a.equals(await frame(stage(page))), slug + ' animates');
    await button(page, '暂停动效').click();
    await page.mouse.move(1, 1);
    await wait(320);
    const b = await frame(stage(page));
    await wait(250);
    assert.ok(b.equals(await frame(stage(page))), slug + ' paused');
    if (slug === 'thinking-orbs') {
      await checkPresets(page, 'orb', 'canvas[data-orb]', 9);
      await button(page, '状态标签').click();
      await checkPresets(page, 'orb', 'canvas[data-orb]', 9);
      await button(page, '聆听').click();
      await stage(page).getByText('Agent listening…').waitFor();
      await button(page, '求解').click();
      await stage(page).getByText('Solving….').waitFor();
      const sampling = await stage(page)
        .locator('canvas')
        .evaluate((el) => [el.clientWidth, el.width]);
      assert.deepEqual(sampling, [56, 64], 'the large status keeps its 64px backing canvas');
      const before = await frame(stage(page));
      await wait(150);
      assert.ok(before.equals(await frame(stage(page))), 'pausing also freezes label shimmer');
    }
    if (slug === 'bot-avatars') {
      await checkPresets(page, 'avatar', 'canvas[data-bot-avatar]', 18);
      await checkPresets(page, 'shading', 'canvas[data-bot-avatar]', 5);
      await checkPresets(page, 'pose', 'canvas[data-bot-avatar]', 3);
      await button(page, '皇冠').click();
      await button(page, '墨镜').click();
      await painted(page, 'canvas[data-bot-avatar]');
      await button(page, '组合').click();
      const group = stage(page).locator('canvas[data-bot-avatar]');
      assert.equal(await group.count(), 4);
      await group.nth(1).hover();
      assert.equal(await group.nth(1).getAttribute('data-state'), 'working');
      await group.first().hover();
      assert.equal(await group.nth(1).getAttribute('data-state'), 'default');
      await button(page, '列表').click();
      assert.deepEqual(await group.evaluateAll((nodes) => nodes.map((node) => node.dataset.state)), [
        'default',
        'default',
        'sleeping'
      ]);
      await button(page, '对话').click();
      await stage(page).getByText('Thinking…').waitFor();
      assert.equal(await group.getAttribute('data-state'), 'working');
      const bubble = stage(page).getByText('Can you summarise the thread with Acme?');
      const top = (await bubble.boundingBox()).y;
      await button(page, '播放动效').click();
      await stage(page).locator('.t-stream-w.is-in').first().waitFor();
      assert.equal(await group.getAttribute('data-state'), 'default');
      const words = stage(page).locator('.t-stream-w');
      await words.last().waitFor({ state: 'attached' });
      const count = await words.count();
      assert.ok(count > 12);
      await page.waitForFunction(
        (n) => document.querySelectorAll('[data-stage] .t-stream-w.is-in').length === n,
        count
      );
      assert.equal((await bubble.boundingBox()).y, top);
      await stage(page).getByText('Thinking…').waitFor();
      await button(page, '暂停动效').click();
      await button(page, '64 px').click();
      assert.equal(await group.count(), 1);
      // The overscan buffer accommodates leaning and is cancelled by margins.
      const footprint = () =>
        group.evaluate((el) => {
          const css = getComputedStyle(el);
          return (
            el.getBoundingClientRect().width + parseFloat(css.marginLeft) + parseFloat(css.marginRight)
          );
        });
      assert.equal(await footprint(), 64);
      await button(page, '96 px').click();
      assert.equal(await footprint(), 96);
    }
    if (slug === 'border-beam') {
      // Reproduce the invisible starting angle of the paused dither line.
      await page.evaluate(() => {
        window.savedRandom = Math.random;
        Math.random = () => 0;
      });
      await button(page, '像素').click();
      for (const label of ['卡片', '按钮', '底线', '内脉冲', '外脉冲']) {
        await button(page, label).click();
        await painted(page, '[data-beam-dither] canvas:last-child');
      }
      await page.evaluate(() => {
        Math.random = window.savedRandom;
        delete window.savedRandom;
      });
      await button(page, '柔光').click();
      assert.equal(await stage(page).locator('[data-beam-dither]').count(), 0);
      await button(page, '底线').click();
      const visibleLine = () =>
        stage(page)
          .locator('[data-beam]')
          .evaluate((el) =>
            getComputedStyle(el)
              .getPropertyValue('--beam-edge-' + el.dataset.beam)
              .trim()
          );
      assert.equal(await visibleLine(), '1');
      await stage(page).getByRole('img', { name: '搜索框边光' }).waitFor();
      await button(page, '演示卡片').click();
      const card = stage(page).getByRole('img', { name: '边光卡片' });
      assert.equal((await card.boundingBox()).width, 250);
      await button(page, '开启边光').click();
      await stage(page).locator('[data-beam][data-active]').waitFor();
      await button(page, '关闭边光').click();
      await stage(page).locator('[data-beam][data-active]').waitFor({ state: 'detached' });
      await button(page, '可输入').click();
      await stage(page).getByRole('searchbox').fill('AUI');
      assert.equal(await stage(page).getByRole('searchbox').inputValue(), 'AUI');
    }
    if (slug === 'liquid-metal') {
      await stage(page).getByRole('searchbox').waitFor();
      await button(page, '输入栏').click();
      const composer = stage(page).getByRole('textbox', { name: 'Build anything...' });
      await composer.fill('Describe this image.');
      await stage(page).getByRole('button', { name: '发送' }).click();
      assert.equal(await composer.inputValue(), 'Describe this image.');
      await stage(page).locator('.mx-chip [data-metal-fx-reflection]').waitFor({ state: 'attached' });
      await button(page, '按钮').click();
      await button(page, '切换选中状态').click();
      await stage(page).getByText('Selected').waitFor();
      for (const label of ['圆形', '文字', '徽章']) {
        await button(page, label).click();
        await painted(page, '.metal-fx-root .metal-fx-canvas');
        if (label === '圆形' || label === '文字') {
          const mirror = stage(page).locator('[data-metal-fx-reflection]');
          await mirror.waitFor({ state: 'attached' });
          if (label === '圆形') {
            const search = stage(page).getByRole('searchbox');
            await search.fill('demo');
            assert.equal(await search.inputValue(), 'demo');
          } else
            await page.waitForFunction(() =>
              document.querySelector('[data-metal-fx-reflection]')?.style.maskImage.includes('url(')
            );
          await page.locator('[data-key="reflection"]').getByText('关闭').click();
          await mirror.waitFor({ state: 'detached' });
          await page.locator('[data-key="reflection"]').getByText('开启').click();
        }
      }
    }
    await button(page, '播放动效').click();
  }
  await open(page, 'gooey');
  await stage(page).getByRole('button', { name: '展开菜单' }).click();
  await wait(850);
  assert.ok(
    await stage(page)
      .locator('svg[data-gooey-svg]')
      .evaluate((svg) => {
        const f = svg.querySelector('filter');
        const circles = svg.querySelectorAll('g[filter] rect');
        const x = f.x.baseVal.value,
          y = f.y.baseVal.value;
        return (
          circles.length === 4 &&
          [...circles].every((p) => {
            const b = p.getBoundingClientRect();
            const bounds = svg.getBoundingClientRect();
            return (
              p.rx.baseVal.value === 20 &&
              b.width > 0 &&
              b.height > 0 &&
              b.left >= bounds.left + x &&
              b.top >= bounds.top + y &&
              b.right <= bounds.left + x + f.width.baseVal.value &&
              b.bottom <= bounds.top + y + f.height.baseVal.value
            );
          })
        );
      }),
    'all four expanded shapes are within the filter'
  );
  await stage(page).getByRole('button', { name: '添加图片' }).click();
  await stage(page).getByText('已选择图片').waitFor();
  // The public slider and card are two different gestures. Pin the
  // thumb to its endpoints and check the card both held and released.
  async function grab(el) {
    const rect = await el.boundingBox();
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    return async (dx, dy) => page.mouse.move(x + dx, y + dy, { steps: 4 });
  }
  await button(page, '移动').click();
  const slider = stage(page).getByRole('slider', { name: '移动滑块' });
  assert.equal(await slider.getAttribute('aria-valuenow'), '45');
  const slide = await grab(slider);
  await slide(-225, 24);
  assert.equal(await slider.getAttribute('aria-valuenow'), '0');
  const start = (await slider.boundingBox()).x;
  await slide(214, -48);
  await page.mouse.up();
  assert.equal(await slider.getAttribute('aria-valuenow'), '100');
  assert.equal(Math.round((await slider.boundingBox()).x - start), 188);
  await slider.press('Home');
  await slider.press('ArrowRight');
  assert.equal(await slider.getAttribute('aria-valuenow'), '1');
  assert.ok((await stage(page).locator('g[filter] rect').count()) > 0);
  await button(page, '弯曲').click();
  const card = button(page, '拖动卡片');
  const origin = await card.boundingBox();
  const pull = await grab(card);
  await pull(146, 62);
  const dragged = await card.boundingBox();
  assert.ok(dragged.x - origin.x > 120 && dragged.y - origin.y > 55);
  await page.mouse.up();
  assert.match(await card.evaluate((el) => el.style.transition), /0.4s|400ms/);
  await wait(580);
  const returned = await card.boundingBox();
  assert.ok(Math.hypot(origin.x - returned.x, origin.y - returned.y) < 1, 'card returned home');
  assert.ok((await stage(page).locator('g[filter] rect').count()) > 0);
  await button(page, '图片融化').click();
  const pictures = stage(page).getByRole('button', { name: '切换图片间距' });
  assert.equal(await pictures.count(), 2);
  const x = await pictures.first().boundingBox();
  await pictures.first().click();
  await wait(900);
  assert.ok(Math.abs((await pictures.first().boundingBox()).x - x.x) > 20);
  await stage(page).locator('pattern image').first().waitFor({ state: 'attached' });
  const first = await pictures.first().boundingBox();
  const second = await pictures.last().boundingBox();
  const place = await grab(pictures.first());
  await place(122, 22);
  await page.mouse.up();
  const moved = await pictures.first().boundingBox();
  assert.ok(Math.abs(moved.x - first.x - 122) < 1.1 && Math.abs(moved.y - first.y - 22) < 1.1);
  assert.deepEqual(await pictures.last().boundingBox(), second, 'a drag must not also toggle spacing');
  await pictures.last().press('ArrowLeft');
  assert.equal((await pictures.last().boundingBox()).x, second.x - 8);
  await open(page, 'distortion-waves');
  await button(page, '语音消息').click();
  await button(page, '确认发送').click();
  await stage(page).locator('canvas[data-dw-skip]').waitFor({ state: 'attached' });
  await button(page, '再发一次').click();
  await button(page, '确认发送').waitFor();
  await button(page, '斜向').click();
  assert.equal(await button(page, '单色').getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('pre code').first().innerText(), /source=\{\{.*-1/);
  await button(page, '确认发送').click();
  await button(page, '再发一次').waitFor();
});

test('wave examples keep triggers and handoffs in their own scene', async (t) => {
  const page = await visit(t);
  await open(page, 'distortion-waves');
  const sample = stage(page);
  const foreground = sample.locator('[data-dw-layer=content]');
  const cta = (name) => sample.getByRole('button', { name, exact: true });
  const innerGlow = sample.locator('[data-beam] [data-beam] > [data-beam-bloom]');
  assert.match(await innerGlow.evaluate((el) => getComputedStyle(el).backgroundImage), /conic-gradient/);
  await cta('Confirm').click();
  await cta('Done').waitFor();
  await sample.locator('canvas[data-dw-live]').first().waitFor({ state: 'attached' });
  assert.equal(await sample.locator('[data-dw-layer=overlay] button').count(), 1);
  await button(page, '中心扩散').click();
  await cta('Buy $20 tokens').click();
  await cta('Processing...').waitFor();
  await cta('Done').waitFor();
  await button(page, '横向').click();
  assert.equal(await button(page, '绿色').getAttribute('aria-pressed'), 'true');
  await sample.locator('[role=status]').getByText('Sending 11.054 USDC').first().waitFor();
  await sample.locator('canvas[data-dw-skip]').waitFor({ state: 'attached' });
  await button(page, '斜向').click();
  await cta('Rewrite').click();
  await cta('Rewriting...').waitFor();
  await cta('Rewrite').waitFor();
  await foreground.getByText('A strong third quarter').waitFor({ timeout: 25000 });
  assert.equal(await foreground.getAttribute('inert'), null);
  await button(page, '暂停动效').click();
  await button(page, '纵向').click();
  await cta('Confirm').click();
  await cta('Done').waitFor();
  await cta('Done').click();
  await cta('Confirm').waitFor();
  assert.equal(await foreground.getAttribute('inert'), null);
  await page.setViewportSize({ width: 375, height: 812 });
  const rect = await sample.boundingBox();
  const inner = await foreground.boundingBox();
  assert.ok(
    inner.x >= rect.x && inner.x + inner.width <= rect.x + rect.width,
    'the card fits the stage'
  );
});

async function monitorAudio(page) {
  await page.addInitScript(() => {
    window.requests = 0;
    window.tracks = [];
    navigator.mediaDevices.getUserMedia = async () => {
      if (++window.requests === 1) throw new DOMException('denied', 'NotAllowedError');
      const audio = new AudioContext();
      const output = audio.createMediaStreamDestination();
      const tone = audio.createOscillator();
      tone.connect(output);
      tone.start();
      window.tracks.push(...output.stream.getTracks());
      if (window.requests === 3)
        await new Promise((resolve) => {
          window.grant = resolve;
        });
      return output.stream;
    };
  });
}

test('voice inputs and owned tracks follow explicit actions', async (t) => {
  const page = await visit(t);
  await page.goto(urls.consumer);
  const quiet = await Promise.all((await page.locator('canvas').all()).slice(0, 2).map(frame));
  await button(page, 'Loud').click();
  assert.equal(quiet.length, 2);
  for (const [i, before] of quiet.entries())
    assert.ok(!before.equals(await frame(page.locator('canvas').nth(i))));
  await button(page, 'Connect').click();
  await page.locator('[data-listening]').waitFor();
  await button(page, 'Disconnect').click();
  await page.locator('[data-listening]').waitFor({ state: 'detached' });
  await button(page, 'Check').click();
  assert.equal(await page.locator('output').textContent(), 'live');
  await monitorAudio(page);
  for (const slug of ['voice', 'voice-ring']) {
    await open(page, slug);
    assert.equal(await page.evaluate(() => window.requests), 0);
    await button(page, '暂停动效').click();
    if (slug === 'voice-ring') {
      await checkPresets(page, 'ring', 'canvas[data-voice-orb]', 7);
      await button(page, '彩环').click();
      await button(page, '状态对照').click();
      assert.equal(await stage(page).locator('canvas[data-voice-orb]').count(), 4);
      await stage(page).getByText('Mono: Processing').waitFor();
      await button(page, '单个').click();
      await page.locator('[data-key="hoverRing"]').getByText('开启').click();
    } else {
      await button(page, '像素').click();
      await painted(page, '[data-voice-beam-surface]');
      await button(page, '处理中').click();
      await stage(page).getByText('处理中').waitFor();
      await button(page, '聆听').click();
      await button(page, '柔光').click();
      const draft = stage(page).getByRole('textbox', { name: '消息' });
      await draft.fill('Hello AUI');
      await draft.press('Enter');
      assert.equal(await draft.inputValue(), 'Hello AUI');
      await button(page, '新建消息').click();
      assert.equal(await draft.inputValue(), '');
      await button(page, '播放动效').click();
      const controls = stage(page).locator('.mock-goo-host');
      await button(page, '暂停演示').click();
      await stage(page).locator('.mock-goo-host[data-goo][data-closed]').waitFor();
      assert.equal(await draft.getAttribute('placeholder'), 'Ask me anything..');
      await button(page, '继续演示').click();
      await stage(page).locator('.mock-goo-host:not([data-goo]):not([data-closed])').waitFor();
      assert.equal(await controls.getByRole('button', { name: '演示静音' }).isEnabled(), true);
      assert.equal(await draft.getAttribute('placeholder'), 'Listening...');
      await button(page, '暂停动效').click();
      await button(page, '胶囊').click();
      await stage(page).getByText('00:00').waitFor();
      await button(page, '播放动效').click();
      await stage(page).getByText('00:01').waitFor();
      await button(page, '暂停演示').click();
      const held = await stage(page).innerText();
      await wait(1150);
      assert.equal(await stage(page).innerText(), held);
      await button(page, '继续演示').click();
      await button(page, '移动端').click();
      const words = stage(page).getByLabel('模拟文本');
      await words.getByText('Set', { exact: true }).waitFor();
      await button(page, '演示静音').click();
      await page.waitForFunction(
        () => document.querySelector('[aria-label="模拟文本"]').dataset.hidden === 'true'
      );
      await button(page, '取消演示静音').click();
      await button(page, '暂停演示').click();
      await stage(page).locator('.mock-goo-host[data-closed]:not([data-goo])').waitFor();
      assert.equal(await controls.locator('[data-goo-part="mic"]').isVisible(), false);
      await button(page, '继续演示').click();
      await stage(page).locator('.mock-goo-host:not([data-closed]):not([data-goo])').waitFor();
      await button(page, '暂停动效').click();
      assert.equal(await page.evaluate(() => window.requests), 0);
    }
    await button(page, '播放动效').click();
    await button(page, '启用麦克风').click();
    await page.getByText(/无法使用麦克风/).waitFor();
    await button(page, '启用麦克风').click();
    await button(page, '关闭麦克风').click();
    assert.equal(await page.evaluate(() => window.tracks[0].readyState), 'ended');
    await button(page, '启用麦克风').click();
    await page.waitForFunction(() => !!window.grant);
    await page.getByRole('link', { name: '返回组件库' }).click();
    await page.evaluate(() => window.grant());
    await page.waitForFunction(
      () => window.tracks.length === 2 && window.tracks.every((t) => t.readyState === 'ended')
    );
  }
});

test('image reveals handle errors and stale loads', async (t) => {
  const page = await visit(t);
  await page.goto(urls.consumer);
  const input = page.getByLabel('Source');
  const svg = (color) => ({
    contentType: 'image/svg+xml',
    body: `<svg width="80" height="80" xmlns="http://www.w3.org/2000/svg"><rect width="80" height="80" fill="${color}"/></svg>`
  });
  await page.route('**/missing.svg', (r) => r.abort());
  const old = Promise.withResolvers();
  await page.route('**/old.svg', (r) => old.resolve(r));
  await page.route('**/new.svg', (r) => r.fulfill(svg('green')));
  await input.fill('/missing.svg');
  await page.getByRole('alert').waitFor();
  assert.match(await page.getByRole('alert').innerText(), /missing.svg/);
  const oldRequest = page.waitForRequest('**/old.svg');
  await input.fill('/old.svg');
  await oldRequest;
  const delayed = await old.promise;
  await input.fill('/new.svg');
  await page.locator('[aria-busy="false"] img[alt="Target"]').waitFor();
  await delayed.fulfill(svg('red'));
  await wait(600);
  assert.match(await page.getByAltText('Target').getAttribute('src'), /new.svg/);
  assert.deepEqual(
    await page.getByAltText('Target').evaluate((img) => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(img, 0, 0);
      return [...ctx.getImageData(10, 10, 1, 1).data];
    }),
    [0, 128, 0, 255]
  );
  assert.equal(await page.getByRole('alert').count(), 0);
  // Replay inside the 300 ms fade, even if the driver is busy for a frame.
  // Arm on the target itself so a different instance cannot satisfy this test.
  const toggle = button(page, 'Toggle target');
  await toggle.evaluate((trigger) => {
    const host = document.querySelector('img[alt="Target"]').closest('[data-phase]');
    const observer = new MutationObserver(() => {
      if (host.dataset.phase !== 'hide') return;
      observer.disconnect();
      trigger.click();
      window.restartedDuringHide = true;
    });
    observer.observe(host, { attributeFilter: ['data-phase'] });
  });
  await toggle.click();
  await page.waitForFunction(() => window.restartedDuringHide === true);
  await page.locator('[aria-busy="false"] img[alt="Target"]').waitFor();
  assert.match(await page.getByAltText('Target').getAttribute('src'), /new.svg/);
  await open(page, 'image-generation');
  await button(page, '自动循环').click();
  const automatic = await page.locator('pre code').first().innerText();
  assert.match(automatic, /autoReveal/);
  assert.doesNotMatch(automatic, /revealInitialDelay|revealDelayRange|revealHoldMs/);
  for (const name of ['机械像素', '渐变扫光', '有机像素']) {
    await button(page, name).click();
    await stage(page).locator('[aria-busy="true"]').waitFor();
    await stage(page).locator('[aria-busy="false"] img').waitFor();
  }
  await button(page, '重新显影').click();
  await stage(page).locator('[aria-busy="true"]').waitFor();
  await stage(page).locator('[aria-busy="false"] img').waitFor();
  await button(page, '手动控制').click();
  // A click retry on the disabled toggle can scroll the image out of view,
  // which intentionally suspends the renderer. Wait for the hide to complete.
  const reveal = page.getByRole('button', { name: '显示图片', exact: true, disabled: false });
  await reveal.click();
  await stage(page).locator('[aria-busy="false"] img').waitFor();
  await button(page, '隐藏图片').click();
  await stage(page).locator('[aria-busy="true"]').waitFor();
  assert.equal(
    await button(page, '重新生成').isDisabled(),
    true,
    'regeneration requires an active image'
  );
  await reveal.click();
  await stage(page).locator('[aria-busy="false"] img').waitFor();
  assert.equal(await button(page, '重新生成').isEnabled(), true);
  const activeImage = stage(page).locator('[aria-busy="false"] img');
  const previousPhoto = await activeImage.getAttribute('src');
  assert.match(previousPhoto, /\/images\/gen-[1-3]\.jpg/);
  await button(page, '重新生成').click();
  await stage(page).locator('[aria-busy="true"]').waitFor();
  await stage(page).locator('[aria-busy="false"] img').waitFor();
  assert.notEqual(
    await activeImage.getAttribute('src'),
    previousPhoto,
    'regeneration picks a different photo'
  );
  const currentPhoto = await activeImage.getAttribute('src');
  await button(page, '暂停动效').click();
  assert.equal(await activeImage.getAttribute('src'), currentPhoto);
  await button(page, '查看加载画面').click();
  await stage(page).locator('[aria-busy="true"]').waitFor();
  await button(page, '查看目标图片').click();
  await stage(page).locator('[aria-busy="false"] img').waitFor();
});

test('content stays usable without WebGL', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.includes('webgl') ? null : getContext.call(this, type, ...args);
    };
  });
  await open(page, 'liquid-metal');
  await button(page, '播放动效').waitFor();
  await button(page, '按钮').click();
  await button(page, '切换选中状态').click();
  await stage(page).locator('[data-metal-fx-unsupported]').getByText('Selected').waitFor();
  await open(page, 'image-generation');
  await stage(page).locator('[data-image-fallback] img').waitFor();
  await button(page, '雪山').click();
  await stage(page).getByAltText('雪山上的月光').waitFor();
  assert.equal(await stage(page).getByRole('img').getAttribute('alt'), '雪山上的月光');
  await button(page, '沙丘').click();
  await stage(page).getByAltText('夕阳下的沙丘').waitFor();
});

test('model views render supplied data without inference', async (t) => {
  const page = await visit(t);
  await monitorAudio(page);
  for (const slug of ['magnetic-ui', 'voice-position', 'mood-recognition']) {
    await open(page, slug);
    await page
      .getByText(/模拟输入/)
      .first()
      .waitFor();
    const a = await frame(stage(page));
    const slider = page.getByRole('slider').first();
    await slider.press('Home');
    const b = await frame(stage(page));
    await slider.press('End');
    const c = await frame(stage(page));
    assert.ok(!a.equals(b) && !c.equals(b));
    const labels = {
      'magnetic-ui': '磁场，位置 100%, 50%',
      'voice-position': '声源 58°，距离 1.1 米',
      'mood-recognition': 'confused 100%'
    };
    assert.equal(await stage(page).getByRole('img').getAttribute('aria-label'), labels[slug]);
    assert.equal(await page.evaluate(() => window.requests), 0);
  }
});

test('simulated showcases follow the public interaction sequences', async (t) => {
  const page = await visit(t);
  await monitorAudio(page);
  const origin = Date.UTC(2026, 0, 1);
  await page.clock.install({ time: new Date(origin) });
  await page.clock.pauseAt(new Date(origin + 60000));
  const advance = (ms) => page.clock.runFor(ms);
  const read = (selector, key) =>
    stage(page)
      .locator(selector)
      .getAttribute('data-' + key);
  const play = async (name) => button(page, name).evaluate((el) => el.click());
  await open(page, 'magnetic-ui');
  const pad = stage(page).getByRole('button', { name: /模拟磁吸/ });
  const parts = () =>
    stage(page)
      .locator('[data-part]')
      .evaluateAll((list) => list.map((el) => el.style.transform));
  const rest = await parts();
  assert.equal(rest.length, 7);
  const bounds = await pad.boundingBox();
  await page.mouse.move(bounds.x + bounds.width * 0.7, bounds.y + bounds.height * 0.4);
  await page.mouse.down();
  await advance(448);
  const right = await parts();
  assert.equal(await pad.getAttribute('aria-pressed'), 'true');
  await page.keyboard.press('Shift');
  assert.equal(await pad.getAttribute('aria-pressed'), 'true');
  assert.notDeepEqual(right, rest);
  await page.mouse.move(bounds.x + bounds.width * 0.31, bounds.y + bounds.height * 0.38);
  await advance(600);
  const left = await parts();
  assert.notDeepEqual(left, right);
  assert.match(left[3], /translate\(-/);
  await page.mouse.up();
  await advance(80);
  assert.equal(await pad.getAttribute('aria-pressed'), 'false');
  const returning = await parts();
  assert.notDeepEqual(returning, left);
  assert.notDeepEqual(returning, rest);
  await advance(1408);
  assert.deepEqual(await parts(), rest);
  await pad.focus();
  await page.keyboard.down('ArrowLeft');
  await advance(320);
  assert.notDeepEqual(await parts(), rest);
  await page.keyboard.press('Shift');
  assert.equal(await pad.getAttribute('aria-pressed'), 'true');
  await page.keyboard.up('ArrowLeft');
  await advance(1500);
  assert.deepEqual(await parts(), rest);
  assert.equal(await page.evaluate(() => window.requests), 0);

  await open(page, 'voice-position');
  await advance(608);
  assert.equal(await read('.vp-emitter', 'live'), 'false');
  await advance(192);
  assert.equal(await read('.vp-emitter', 'live'), 'true');
  assert.equal(await stage(page).locator('.vp-read').first().innerText(), '−63°');
  await advance(600);
  assert.equal(await stage(page).locator('.vp-read').last().innerText(), '< 70 cm');
  await advance(4300);
  assert.equal(await read('.vp-emitter', 'live'), 'false');
  assert.match(await stage(page).locator('.vp-emitter-label').innerText(), /FRONT/);
  await advance(900);
  assert.equal(await read('.vp-composer', 'large'), 'false');
  await advance(400);
  assert.equal(await read('.vp-composer', 'large'), 'true');
  assert.equal(await page.evaluate(() => window.requests), 0);

  await open(page, 'mood-recognition');
  await advance(3104);
  assert.equal(await read('.mood-screen', 'state'), '2');
  const position = () =>
    stage(page)
      .locator('.mood-pointer')
      .evaluate((el) => el.style.transform);
  const held = await position();
  await play('暂停模拟演示');
  await button(page, '播放动效').waitFor();
  await advance(2400);
  assert.equal(await position(), held);
  await play('播放动效');
  assert.equal(await read('.mui-play', 'playing'), 'true');
  await advance(3472);
  assert.equal(await read('.mood-screen', 'state'), '3');
  assert.notEqual(await position(), held);
  assert.equal(await read('.mood-pay', 'agreed'), 'false');
  await advance(3712);
  assert.equal(await read('.mood-pay', 'agreed'), 'true');
  assert.equal(await read('.mood-btn', 'paid'), 'false');
  await advance(2400);
  assert.equal(await read('.mood-btn', 'paid'), 'true');
  await advance(3200);
  assert.equal(await read('.mood-btn', 'paid'), 'false');
  assert.equal(await read('.mood-pay', 'agreed'), 'false');
  assert.equal(await page.evaluate(() => window.requests), 0);
});

const catalog = {
  'border-beam': 'BorderBeam',
  'thinking-orbs': 'ThinkingOrb',
  gooey: 'LiquidMenu',
  voice: 'VoiceBeam',
  'voice-ring': 'VoiceRing',
  'distortion-waves': 'DistortionWave',
  'bot-avatars': 'BotAvatar',
  'liquid-metal': 'MetalFx',
  'image-generation': 'ImageGeneration',
  'magnetic-ui': 'MagneticUI',
  'voice-position': 'VoicePosition',
  'mood-recognition': 'MoodRecognition'
};
test('catalog and examples stay usable on narrow screens', async (t) => {
  const page = await visit(t, {
    viewport: { width: 375, height: 812 },
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write']
  });
  await page.goto('/');
  await page.getByRole('heading', { level: 1, name: '组件库' }).waitFor();
  const cards = page.locator('a[data-card]');
  assert.equal(await cards.count(), 16);
  await button(page, '播放动效').waitFor();
  await button(page, 'Agent 交互').click();
  assert.equal(await cards.count(), 4);
  await button(page, '输入可视化').click();
  assert.equal(await cards.count(), 3);
  await button(page, '视觉动效').click();
  assert.equal(await cards.count(), 9);
  await button(page, '全部').click();
  await button(page, '切换到浅色').click();
  await button(page, '切换到深色').waitFor();
  await page.getByRole('searchbox').fill('voice');
  assert.deepEqual(await cards.evaluateAll((nodes) => nodes.map((a) => a.dataset.card)), [
    'voice',
    'voice-ring',
    'agent-input',
    'voice-position'
  ]);
  await page.getByRole('searchbox').clear();
  for (const [slug, component] of Object.entries(catalog)) {
    await page.locator('a[data-card="' + slug + '"]').click();
    await stage(page).waitFor();
    const code = page.locator('pre code').first();
    const initial = await code.innerText();
    assert.ok(initial.includes(component), slug);
    compile(initial, { filename: component + '.svelte' });
    if (slug === 'border-beam') {
      const backdrop = () => stage(page).evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.equal(await backdrop(), 'rgb(17, 17, 17)', 'preserve the dark mock background');
      await button(page, '可输入').click();
      assert.equal(await backdrop(), 'rgb(242, 242, 243)', 'the editable example follows light mode');
      await button(page, '原版示例').click();
    }
    await page.locator('[data-controls] button[aria-pressed="false"]').first().click();
    const changed = await code.innerText();
    assert.notEqual(changed, initial, slug);
    compile(changed, { filename: component + '.svelte' });
    await button(page, '复制代码').first().click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), changed);
    await button(page, '重置参数').click();
    assert.equal(await code.innerText(), initial);
    if (slug === 'bot-avatars') {
      await page.waitForURL('**/bot-avatars');
      assert.equal(await button(page, '经典').getAttribute('aria-pressed'), 'true');
      assert.equal(await stage(page).locator('[data-motif]').count(), 0);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), slug);
    await page.getByRole('link', { name: '返回组件库' }).click();
    await cards.first().waitFor();
  }
  await page.getByRole('link', { name: '使用指南' }).click();
  await page.getByRole('heading', { name: '来源和范围' }).waitFor();
  await page.getByRole('link', { name: '第三方许可与声明' }).click();
  await page.waitForURL('**/licenses.txt');
  const text = await page.locator('body').innerText();
  for (const author of ['Jakub Antalik', 'Inter Project Authors', 'Lucide Icons'])
    assert.ok(text.includes(author), author);
});

test('chat preview keeps local conversations independent', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.goto('/');
  await button(page, '切换到浅色').click();
  await page.getByRole('link', { name: 'AUI Chat' }).click();
  await page.waitForURL('**/chat');
  await button(page, '播放动效').waitFor();
  await button(page, '切换到深色').waitFor();
  await page.getByText(/本地模拟回复/).waitFor();
  const input = page.getByRole('textbox', { name: '消息' });
  const log = page.getByRole('log');
  const send = button(page, '发送消息');
  await input.fill('   ');
  assert.equal(await send.count(), 0);
  await button(page, '语音对话').waitFor();
  await input.press('Enter');
  await input.fill('  你好');
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await input.press('Shift+Enter');
  await input.pressSequentially('AUI');
  assert.equal(await input.inputValue(), '  你好\nAUI');
  assert.equal(await log.count(), 0);

  // Keep the first reply pending while changing conversations.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await input.press('Enter');
  assert.equal(await log.getByText('你好 AUI').textContent(), '  你好\nAUI');
  await log.locator('[data-phase=thinking] [data-orb="solving"]').waitFor();
  assert.equal(await input.inputValue(), '');
  await button(page, '新对话').click();
  assert.equal(await log.count(), 0);
  await page.clock.runFor(1600);
  assert.equal(await log.count(), 0);

  await page.setViewportSize({ width: 320, height: 650 });
  await shortcut(page, '头脑风暴');
  assert.equal(await page.locator('[data-thinking]').getAttribute('data-thinking'), 'standard');
  assert.equal(await page.getByRole('button', { name: /选择助手/ }).count(), 0);
  const prompt = await input.inputValue();
  assert.ok(prompt.includes('播客'));
  await page.getByRole('combobox', { name: '文字速度' }).selectOption('2');
  await send.click();
  await page.clock.runFor(1600);
  await log.getByText(/星期八电台/).waitFor();
  assert.equal(await log.getByText('你好 AUI').count(), 0);
  await input.fill('保留这一份草稿');
  await button(page, '历史对话').click();
  await button(page, '你好 AUI').click();
  assert.equal(await input.inputValue(), '');
  await log
    .getByText(/XingLingAvatar/)
    .first()
    .waitFor();
  assert.equal(await log.getByText(prompt).count(), 0);
  await button(page, '重新回复').click();
  await button(page, '停止回复').click();
  await page.clock.runFor(1600);
  await log.getByText('已停止回复').waitFor();
  await button(page, '历史对话').click();
  await button(page, prompt).click();
  assert.equal(await input.inputValue(), '保留这一份草稿');
  assert.ok(
    await page.evaluate(() =>
      [
        document.documentElement,
        document.querySelector('main'),
        document.querySelector('[role=log]')
      ].every((el) => el.scrollWidth <= el.clientWidth)
    )
  );
  await page.clock.resume();
  await page.reload();
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await button(page, '历史对话').click();
  await page.getByText('还没有对话').waitFor();
  assert.equal(await input.inputValue(), '');
});

test('chat preview shows images and readable code on small screens', async (t) => {
  const page = await visit(t, {
    viewport: { width: 320, height: 600 },
    permissions: ['clipboard-read', 'clipboard-write']
  });
  await page.goto('/chat');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await page.getByRole('img', { name: '个人助手' }).waitFor();
  await shortcut(page, '编写代码');
  await button(page, '发送消息').click();
  const log = page.getByRole('log');
  const code = log.locator('pre');
  await code.waitFor();
  assert.ok(await code.evaluate((el) => el.scrollWidth <= el.clientWidth));
  const start = await log.getByText('AUI', { exact: true }).boundingBox();
  assert.ok(start.y >= (await log.boundingBox()).y, 'the answer starts in view');
  await button(page, '复制代码片段').click();
  await button(page, '已复制').waitFor();
  const snippet = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(snippet, await code.textContent());
  compile(snippet, { filename: 'Example.svelte' });

  await button(page, '新对话').click();
  await shortcut(page, '图片灵感');
  await button(page, '发送消息').click();
  await log.locator('[aria-busy="false"] img[alt="夕阳下的沙丘"]').waitFor();
  await button(page, '重新回复').click();
  await log.locator('[aria-busy="false"] img[alt="月光下的雪山"]').waitFor();
  const file = page.locator('input[type=file]');
  await file.setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await page.locator('form img[alt="本地图片"]').waitFor();
  await button(page, '移除附件').click();
  assert.equal(await button(page, '发送消息').count(), 0);
  await button(page, '语音对话').waitFor();
  await file.setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await button(page, '发送消息').click();
  const picture = log.locator('img[alt="本地图片"]');
  await picture.evaluate((img) => img.decode());
  assert.match(await picture.getAttribute('src'), /^blob:/);
});

test('chat collects picked dropped and pasted files per conversation', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const revoke = URL.revokeObjectURL;
    window.released = [];
    URL.revokeObjectURL = (url) => {
      window.released.push(url);
      revoke.call(URL, url);
    };
  });
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  const form = page.locator('[data-composer]');
  const input = form.getByRole('textbox');
  const names = () =>
    form.locator('li[data-file]').evaluateAll((nodes) => nodes.map((n) => n.dataset.file));
  await input.fill('本轮资料');
  await button(form, '添加附件').click();
  const choosing = page.waitForEvent('filechooser');
  await button(page, '添加图片或文件').click();
  const picker = await choosing;
  assert.ok(picker.isMultiple());
  await picker.setFiles(['gen-1.jpg', 'gen-2.jpg'].map((name) => resolve(cwd, 'static/images', name)));
  const thumbs = form.getByRole('img', { name: '本地图片' });
  await thumbs.last().waitFor();
  const oldUrl = await thumbs.first().getAttribute('src');
  await button(form, '查看图片 gen-1.jpg').click();
  const dialog = page.getByRole('dialog', { name: 'gen-1.jpg' });
  await dialog.locator('img').evaluate((image) => image.decode());
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });

  const transfer = (event, files) =>
    input.evaluate(
      (el, { event, files }) => {
        const data = new DataTransfer();
        data.setData('text/plain', '剪贴板文本');
        for (const [name, content, type = 'text/plain'] of files)
          data.items.add(new File([content], name, { type }));
        const init = { bubbles: true, cancelable: true };
        return !el.dispatchEvent(
          event === 'paste'
            ? new ClipboardEvent(event, { ...init, clipboardData: data })
            : new DragEvent(event, { ...init, dataTransfer: data })
        );
      },
      { event, files }
    );
  assert.equal(await transfer('paste', []), false);
  assert.equal(await transfer('dragover', []), false);
  const docs = [
    ['memo.md', 'original'],
    ['plan.csv', 'a,b']
  ];
  assert.ok(await transfer('dragover', docs));
  const hint = form.getByText('松开添加附件');
  await hint.waitFor();
  await transfer('dragleave', docs);
  await hint.waitFor({ state: 'hidden' });
  assert.ok(await transfer('dragover', docs));
  assert.ok(await transfer('drop', docs));
  await hint.waitFor({ state: 'hidden' });
  assert.ok(
    await transfer('paste', [
      ['memo.md', 'edited'],
      ['todo.txt', 'call']
    ])
  );
  assert.deepEqual(await names(), [
    'gen-1.jpg',
    'gen-2.jpg',
    'memo.md',
    'plan.csv',
    'memo.md',
    'todo.txt'
  ]);
  await button(form, '移除附件 3 memo.md').click();
  const kept = ['gen-1.jpg', 'gen-2.jpg', 'plan.csv', 'memo.md', 'todo.txt'];
  assert.deepEqual(await names(), kept);
  assert.equal(await input.inputValue(), '本轮资料');
  assert.ok(await input.evaluate((el) => document.activeElement === el));

  await button(page, '新对话').click();
  await button(form, '语音对话').waitFor();
  assert.deepEqual(await names(), []);
  await page.waitForFunction((url) => window.released.includes(url), oldUrl);
  await button(page, '历史对话').click();
  await button(page, '本轮资料').click();
  assert.deepEqual(await names(), kept);
  const draftUrl = await thumbs.first().getAttribute('src');
  await input.fill('');
  await button(form, '发送消息').click();
  const sent = page.getByRole('group', { name: '消息附件' });
  await sent.waitFor();
  await page.waitForFunction((url) => window.released.includes(url), draftUrl);
  assert.deepEqual(await names(), []);
  assert.equal(await sent.getByRole('img').count(), 2);
  assert.deepEqual(
    await sent.locator('a').evaluateAll((nodes) => nodes.map((n) => n.download)),
    kept.slice(2)
  );
  // Two consecutive documents should fit alongside the thumbnails. At phone
  // widths the same cards wrap below the images without a sideways page scroll.
  const layout = () =>
    sent.evaluate((group) => {
      const rect = (node) => node.getBoundingClientRect().toJSON();
      const photo = rect(group.querySelector('img'));
      const cards = Array.from(group.querySelectorAll('[data-file-card]'), rect);
      return {
        photo,
        cards,
        fits:
          group.scrollWidth <= group.clientWidth && document.documentElement.scrollWidth <= innerWidth
      };
    });
  const wide = await layout();
  assert.ok(wide.fits && wide.cards[0].left >= wide.photo.right);
  assert.equal(wide.cards[0].top, wide.photo.top);
  assert.equal(wide.cards[1].bottom, wide.photo.bottom);
  await page.setViewportSize({ width: 360, height: 720 });
  const narrow = await layout();
  assert.ok(narrow.fits && narrow.cards.every((card) => card.top >= narrow.photo.bottom));
  const link = sent.locator('a[download="memo.md"]');
  assert.equal(await link.evaluate(async (a) => (await fetch(a.href)).text()), 'edited');
  await transfer('paste', [
    ['next.md', 'new'],
    ['capture.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', 'image/svg+xml']
  ]);
  await thumbs.evaluate((img) => img.decode());
  assert.deepEqual(await names(), ['next.md', 'capture.svg']);
  assert.equal(await sent.getByText('next.md').count(), 0);
  assert.equal(await sent.getByRole('img').count(), 2);
  const sentUrl = await link.getAttribute('href');
  await button(page, '新对话').click();
  await page.waitForFunction((url) => window.released.includes(url), sentUrl);
});

test('chat browses images per draft and sent message', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.goto('/chat?demo=preview');
  const form = page.locator('[data-composer]');
  const draft = form.getByRole('textbox');
  const first = button(form, '查看图片 松林.jpg');
  await first.waitFor();
  await draft.fill('比较这几张照片');
  const dialog = page.getByRole('dialog');
  const picture = dialog.locator('img');
  const photo = async (name, position) => {
    await dialog.getByText(position, { exact: true }).waitFor();
    await picture.evaluate((el) => el.decode());
    assert.equal(await picture.getAttribute('alt'), name);
    assert.equal(await dialog.getAttribute('aria-label'), name);
  };
  const zoom = button(dialog, '重置缩放');
  await first.click();
  await photo('松林.jpg', '1 / 3');
  assert.equal(await dialog.evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  const fit = await picture.boundingBox();
  await button(dialog, '放大').click();
  assert.equal(await zoom.innerText(), '150%');
  const enlarged = await picture.boundingBox();
  assert.ok(enlarged.width > fit.width * 1.45);
  await page.mouse.move(fit.x + fit.width / 2, fit.y + fit.height / 2);
  await page.mouse.down();
  await page.mouse.move(fit.x + fit.width / 2, fit.y + fit.height / 2 + 100, { steps: 4 });
  await page.mouse.up();
  assert.ok((await picture.boundingBox()).y > enlarged.y + 90);
  await button(dialog, '下一张').click();
  await photo('肖像.jpg', '2 / 3');
  assert.equal(await zoom.innerText(), '100%');
  await picture.dblclick();
  assert.equal(await zoom.innerText(), '200%');
  await page.keyboard.press('0');
  assert.equal(await zoom.innerText(), '100%');
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(
    () => document.querySelector('dialog [aria-label="重置缩放"]').textContent !== '100%'
  );
  await zoom.click();
  await button(dialog, '放大').click();
  await button(dialog, '缩小').click();
  assert.ok(await button(dialog, '缩小').isDisabled());
  assert.ok(await dialog.evaluate((node) => node.contains(document.activeElement)));
  await page.keyboard.press('ArrowRight');
  await photo('峡谷.jpg', '3 / 3');
  await page.keyboard.press('ArrowLeft');
  await photo('肖像.jpg', '2 / 3');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await first.evaluate((node) => document.activeElement === node));
  assert.equal(await draft.inputValue(), '比较这几张照片');

  // Append a photo after three documents. Inspect it while its transfer is in flight.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await form.locator('input[type=file]').setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await page.clock.fastForward(400);
  await button(form, '查看图片 gen-1.jpg').press('Enter');
  await photo('gen-1.jpg', '4 / 4');
  await page.clock.fastForward(6200);
  await button(dialog, '下一张').click();
  await photo('松林.jpg', '1 / 4');
  await button(dialog, '关闭预览').click();
  await page.clock.resume();
  const send = button(form, '发送消息');
  assert.ok(await send.isEnabled());
  await send.click();
  const sent = page.getByRole('group', { name: '消息附件' });
  await sent.waitFor();
  await form.locator('input[type=file]').setInputFiles(resolve(cwd, 'static/images/gen-3.jpg'));
  await button(sent, '查看图片 松林.jpg').click();
  await button(dialog, '上一张').click();
  await photo('gen-1.jpg', '4 / 4');
  await page.keyboard.press('Escape');
  await button(sent, '预览文件 排版.csv').click();
  await dialog.getByRole('cell', { name: '峡谷' }).waitFor();
  await page.keyboard.press('Escape');
  await button(form, '查看图片 gen-3.jpg').click();
  await dialog.waitFor();
  assert.equal(await button(dialog, '下一张').count(), 0);
});

test('composer previews local documents and preserves original files', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const revoke = URL.revokeObjectURL;
    window.released = [];
    URL.revokeObjectURL = (url) => {
      window.released.push(url);
      revoke.call(URL, url);
    };
  });
  await open(page, 'agent-input?component=chat-composer');
  const form = stage(page).locator('[data-composer]');
  const dialog = page.getByRole('dialog');
  const preview = async (name) => {
    await button(form, '预览文件 ' + name).click();
    await page.getByRole('dialog', { name, exact: true }).waitFor();
  };
  const close = async (dismiss = () => page.keyboard.press('Escape')) => {
    const url = await dialog.locator('a[download]').first().getAttribute('href');
    await dismiss();
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForFunction((v) => window.released.includes(v), url);
  };
  const file = (name, content, mimeType = 'text/plain') => ({
    name,
    mimeType,
    buffer: Buffer.from(content)
  });
  const html = '<b>example</b><script>window.executed = true</script>';
  const files = [
    file('notes.md', '# 项目记录\n\n- 封面\n- 内容\n\n~~~txt\n# 保留井号\n~~~'),
    file('source.html', html, 'text/html'),
    file('theme.json', '{"theme":"dark"}'),
    file('plan.csv', '名称,说明\r\n"图,文","首行\n第二行""注"""'),
    file('table.tsv', 'A\tB\n1\t2'),
    file('long.txt', 'x'.repeat(262144) + 'tail'),
    file('archive.zip', 'original', 'application/zip'),
    file('broken.pdf', html, 'application/pdf'),
    file('broken.webm', 'invalid', 'video/webm')
  ];
  await form.locator('input[type=file]').setInputFiles(files);
  await preview('notes.md');
  await dialog.getByRole('heading', { name: '项目记录' }).waitFor();
  assert.deepEqual(await dialog.getByRole('listitem').allTextContents(), ['封面', '内容']);
  assert.equal(await dialog.locator('pre').textContent(), '# 保留井号');
  await close();
  await preview('source.html');
  assert.equal(await dialog.locator('pre').textContent(), html);
  assert.equal(await dialog.locator('script,b').count(), 0);
  assert.equal(await page.evaluate(() => window.executed), undefined);
  await close();
  await preview('theme.json');
  assert.equal(await dialog.locator('pre').textContent(), '{\n  "theme": "dark"\n}');
  await close();
  await preview('plan.csv');
  await dialog.getByRole('columnheader', { name: '说明' }).waitFor();
  assert.deepEqual(await dialog.getByRole('cell').allTextContents(), ['图,文', '首行\n第二行"注"']);
  await close();
  await preview('table.tsv');
  await dialog.getByRole('cell', { name: '2' }).waitFor();
  const grid = await dialog.getByRole('table').boundingBox();
  await close(() => page.mouse.click(grid.x + grid.width / 2, grid.y - 24));
  await preview('long.txt');
  await dialog.getByText(/仅预览部分内容/).waitFor();
  assert.equal(await dialog.locator('pre').evaluate((el) => el.textContent.length), 262144);
  assert.equal(
    await dialog
      .locator('a[download]')
      .evaluate(async (a) => (await (await fetch(a.href)).text()).slice(-4)),
    'tail'
  );
  await close();
  await preview('archive.zip');
  await dialog.getByText('暂不支持预览此格式').waitFor();
  const download = page.waitForEvent('download');
  await dialog.getByRole('link', { name: '下载文件' }).click();
  const result = await download;
  assert.equal(result.suggestedFilename(), 'archive.zip');
  assert.equal(readFileSync(await result.path(), 'utf8'), 'original');
  await close();
  for (const name of ['broken.pdf', 'broken.webm']) {
    await preview(name);
    await dialog.getByText('无法预览此文件').waitFor();
    assert.equal(await dialog.locator('object,iframe').count(), 0);
    await close();
  }
  assert.equal(await form.locator('li[data-file]').count(), files.length);
});

test('attachment viewer respects motion preferences and touch gestures', async (t) => {
  const page = await visit(t, {
    reducedMotion: 'no-preference',
    hasTouch: true,
    viewport: { width: 360, height: 720 }
  });
  await page.goto('/docs/chat-composer');
  await page.locator('a[href="/chat?demo=preview"]').waitFor();
  await page.locator('a[href="/agent-input?component=chat-composer&preset=preview"]').click();
  const trigger = button(page, '查看图片 封面 1.svg');
  const dialog = page.getByRole('dialog');
  // Capture the intermediate positions inside a frame, independent of Playwright round-trips.
  const motion = (target) =>
    target.evaluate(async (el) => {
      el.click();
      await new Promise(requestAnimationFrame);
      const d = document.querySelector('dialog[open]');
      const animation = d
        ?.getAnimations({ subtree: true })
        .find(
          (a) =>
            a.effect.target.parentElement === d &&
            a.effect.getKeyframes().some((k) => k.transform?.includes('translate'))
        );
      if (!animation) return null;
      const duration = animation.effect.getTiming().duration;
      animation.currentTime = duration / 2;
      const scale = new DOMMatrix(getComputedStyle(animation.effect.target).transform).a;
      return { scale, rate: animation.playbackRate };
    });
  await trigger.waitFor();
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const opening = await motion(trigger);
  assert.ok(opening?.scale > 0 && opening.scale < 1 && opening.rate > 0);
  await dialog.locator('img').evaluate((el) => el.decode());
  await dialog.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...points) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id }))
    });
  await touch('touchStart', [270, 340]);
  await touch('touchMove', [120, 340]);
  await touch('touchEnd');
  await dialog.getByText('2 / 3', { exact: true }).waitFor();
  await touch('touchStart', [150, 340], [210, 340]);
  await touch('touchMove', [120, 340], [240, 340]);
  await touch('touchEnd');
  await page.waitForFunction(
    () => parseInt(document.querySelector('dialog [aria-label="重置缩放"]').textContent) > 150
  );
  await button(dialog, '重置缩放').tap();
  assert.equal(await button(dialog, '重置缩放').innerText(), '100%');
  const closing = await motion(button(dialog, '关闭预览'));
  assert.ok(closing?.scale > 0 && closing.scale < 1 && closing.rate < 0, JSON.stringify(closing));
  await dialog.waitFor({ state: 'hidden' });
  await button(page, '暂停动效').click();
  await trigger.tap();
  await button(dialog, '下一张').tap();
  await dialog.getByText('2 / 3', { exact: true }).waitFor();
  assert.equal(await dialog.evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= innerWidth));
  await button(dialog, '关闭预览').tap();
  await dialog.waitFor({ state: 'hidden' });
});

test('chat uploads independently and requires explicit send after retry', async (t) => {
  const page = await visit(t, { reducedMotion: 'no-preference' });
  await page.goto('/chat');
  await page.locator('header button[aria-label="暂停动效"]:enabled').waitFor();
  const form = page.locator('[data-composer]');
  const draft = form.getByRole('textbox');
  const send = button(form, '发送消息');
  const progress = form.getByRole('progressbar');
  const card = (name) => form.locator('li[data-file="' + name + '"]');
  const log = page.getByRole('log');
  await draft.fill('整理这些资料');
  await button(form, '添加附件').click();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await button(page, '模拟多附件上传').click();
  await page.clock.runFor(600);
  const values = await progress.evaluateAll((nodes) =>
    nodes.map((node) => Number(node.getAttribute('aria-valuenow')))
  );
  assert.equal(new Set(values).size, 3);
  assert.ok(values.every((n) => n > 0 && n < 100));
  assert.ok(
    await form
      .locator('circle.value')
      .first()
      .evaluate((node) => getComputedStyle(node).transitionDuration !== '0s')
  );
  assert.ok(await send.isDisabled());
  await draft.press('Enter');
  assert.equal(await log.count(), 0);
  const geometry = () =>
    form.evaluate((el) => {
      const pos = (node) => {
        const box = node.getBoundingClientRect();
        return [box.x, box.y, box.width, box.height];
      };
      return [...el.querySelectorAll('li[data-file],textarea')].map(pos);
    });
  await form.evaluate(async (el) =>
    Promise.allSettled(
      el
        .getAnimations({ subtree: true })
        .filter((a) => a.effect.getTiming().iterations === 1)
        .map((a) => a.finished)
    )
  );
  const before = await geometry();
  await button(form, '取消上传 封面.svg').click();
  await page.clock.fastForward(3000);
  assert.equal(await card('封面.svg').getAttribute('data-upload'), 'cancelled');
  assert.equal(await card('项目说明.md').getAttribute('data-upload'), 'complete');
  await card('排期.csv').getByText('上传失败').waitFor();
  assert.deepEqual(await geometry(), before);
  await button(form, '重试上传 排期.csv').click();
  assert.equal(await progress.count(), 1);
  await page.clock.fastForward(2600);
  assert.equal(await card('排期.csv').getAttribute('data-upload'), 'complete');
  assert.ok(await send.isDisabled());
  await button(form, '重试上传 封面.svg').click();
  await page.clock.fastForward(2600);
  assert.deepEqual(await geometry(), before);
  assert.equal(await log.count(), 0);
  assert.equal(await draft.inputValue(), '整理这些资料');
  assert.ok(await send.isEnabled());
  await page.clock.resume();
  await draft.press('Enter');
  const sent = log.getByRole('group', { name: '消息附件' });
  await sent.getByRole('img').evaluate((img) => img.decode());
  assert.deepEqual(await sent.locator('a').evaluateAll((nodes) => nodes.map((n) => n.download)), [
    '项目说明.md',
    '排期.csv'
  ]);
  await log.getByText('整理这些资料', { exact: true }).waitFor();
  assert.equal(await form.locator('li[data-file]').count(), 0);
});

test('chat preserves upload attempts across drafts', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  const form = page.locator('[data-composer]');
  const draft = form.getByRole('textbox');
  const picker = form.locator('input[type=file]');
  const file = { name: '排期.csv', mimeType: 'text/csv', buffer: Buffer.from('x,y') };
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await draft.fill('原对话');
  await picker.setInputFiles([file, file]);
  await page.clock.fastForward(800);
  const progress = form.getByRole('progressbar');
  assert.equal(await progress.count(), 2);
  const value = Number(await progress.last().getAttribute('aria-valuenow'));
  await button(form, '移除附件 1 排期.csv').click();
  assert.equal(await progress.count(), 1);
  await button(page, '新对话').click();
  await picker.setInputFiles(file);
  await button(form, '取消上传 排期.csv').click();
  await page.clock.fastForward(1300);
  await button(page, '历史对话').click();
  await button(page, '原对话').click();
  assert.ok(Number(await progress.getAttribute('aria-valuenow')) > value);
  await page.clock.fastForward(4200);
  assert.equal(await form.locator('[data-upload=complete]').count(), 1);
  assert.ok(await button(form, '发送消息').isEnabled());
  await button(page, '历史对话').click();
  await button(page, '排期.csv').click();
  await form.getByText('已取消', { exact: true }).waitFor();
  await button(form, '移除附件').click();
  await button(form, '语音对话').waitFor();
  await page.clock.resume();
});

test('upload controller ignores late progress and settlements', async (t) => {
  const page = await visit(t);
  await page.goto(urls.consumer);
  await page.evaluate(() => {
    window.transfers = [];
    window.addEventListener('test-upload', (e) => window.transfers.push(e.detail));
  });
  await button(page, 'Test uploads').click();
  const host = page.getByRole('region', { name: 'Composer host' });
  const picker = host.locator('input[type=file]');
  const file = { name: 'demo.txt', mimeType: 'text/plain', buffer: Buffer.from('test') };
  await picker.setInputFiles(file);
  const progress = host.getByRole('progressbar');
  const send = button(host, '发送消息');
  await page.evaluate(() => {
    const first = window.transfers[0];
    first.report(0.63);
    first.report(0.21);
    first.report(NaN);
  });
  assert.equal(await progress.getAttribute('aria-valuenow'), '63');
  await button(host, '取消上传 demo.txt').click();
  await button(host, '重试上传 demo.txt').click();
  assert.deepEqual(
    await page.evaluate(() => window.transfers.map((job) => [job.attempt, job.signal.aborted])),
    [
      [1, true],
      [2, false]
    ]
  );
  await page.evaluate(() => {
    const [old, current] = window.transfers;
    current.report(0.34);
    old.report(0.94);
    old.resolve();
  });
  assert.equal(await progress.getAttribute('aria-valuenow'), '34');
  await page.evaluate(() => window.transfers[1].report(1));
  assert.ok(await send.isDisabled());
  await page.evaluate(() => window.transfers[1].reject(new Error('offline')));
  await host.getByText('上传失败').waitFor();
  await button(host, '重试上传 demo.txt').click();
  await button(host, '移除附件').click();
  assert.equal(await page.evaluate(() => window.transfers[2].signal.aborted), true);
  await picker.setInputFiles(file);
  await page.evaluate(() => window.transfers[2].reject(new Error('late error')));
  assert.equal(await progress.getAttribute('aria-valuenow'), '0');
  await button(page, 'Test playback').click();
  await page.waitForFunction(() => window.transfers[3].signal.aborted);
});

test('composer documents accessible concurrent uploads and recovery', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce', viewport: { width: 320, height: 800 } });
  await open(page, 'agent-input?component=chat-composer&preset=upload');
  const form = page.locator('[data-composer]').first();
  const send = button(form, '发送消息');
  await form.getByText('上传失败').waitFor();
  assert.ok(await send.isDisabled());
  const retry = button(form, '重试上传 排期.csv');
  await button(form, '定位未完成的附件').click();
  assert.ok(
    await retry.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return (
        document.activeElement === el &&
        el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
      );
    })
  );
  await retry.press('Enter');
  const meter = form.getByRole('progressbar', { name: '上传 排期.csv' });
  await meter.waitFor();
  assert.equal(
    await form
      .locator('circle.value')
      .first()
      .evaluate((node) => getComputedStyle(node).transitionDuration),
    '0s'
  );
  await form.getByText('3/3', { exact: true }).waitFor();
  assert.ok(await send.isEnabled());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.goto('/docs/chat-composer');
  await button(page, '播放动效').waitFor();
  await form.getByText('上传失败').waitFor();
  await button(page, '重置演示').click();
  assert.equal(await form.getByRole('progressbar').count(), 3);
  assert.match(
    await page.locator('#usage pre code').innerText(),
    /createAttachmentUploads\(\(\) => files, upload\)/
  );
  await page.getByRole('table', { name: '组件属性' }).getByText('uploads', { exact: true }).waitFor();
  assert.equal(await page.locator('a[href="/chat?demo=upload"]').count(), 1);
});

test('chat preview records voice notes only on request', async (t) => {
  const page = await visit(t);
  await monitorAudio(page);
  await page.goto('/chat');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const record = async () => {
    await button(page, '添加附件').click();
    await button(page, '录制语音').click();
  };
  const cancel = button(page, '取消录音');
  const draft = page.locator('form audio[controls]');
  const sent = page.locator('[role=log] audio[controls]');
  const trackStates = () => page.evaluate(() => window.tracks.map((track) => track.readyState));
  assert.equal(await page.evaluate(() => window.requests), 0);

  await record();
  await page.getByText(/无法使用麦克风/).waitFor();
  await button(page, '重试录音').click();
  await page.getByText('本地录音中').waitFor();
  assert.deepEqual(await trackStates(), ['live']);
  await cancel.click();
  await button(page, '添加附件').waitFor();
  assert.deepEqual(await trackStates(), ['ended']);
  assert.equal(await draft.count(), 0);

  // The third request resolves after cancellation and must never start a recording.
  await record();
  await page.waitForFunction(() => !!window.grant);
  await cancel.click();
  await page.evaluate(() => window.grant());
  await page.waitForFunction(() => window.tracks[1].readyState === 'ended');
  assert.equal(await draft.count(), 0);

  await page.locator('input[type=file]').setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await record();
  await page.getByRole('timer').filter({ hasNotText: '00:00' }).waitFor();
  await button(page, '完成录音').click();
  await draft.waitFor();
  assert.deepEqual(await trackStates(), ['ended', 'ended', 'ended']);
  assert.equal(await sent.count(), 0);
  await button(page, '发送消息').click();
  await sent.waitFor();
  assert.equal(await draft.count(), 0);
  await page.locator('[role=log] img[alt="本地图片"]').waitFor();
  await sent.evaluate(async (audio) => {
    audio.muted = true;
    await audio.play();
  });
  await page.waitForFunction(() => document.querySelector('[role=log] audio').currentTime > 0);

  await record();
  await page.getByText('本地录音中').waitFor();
  assert.equal((await trackStates()).at(-1), 'live');
  await button(page, '新对话').click();
  await button(page, '添加附件').waitFor();
  assert.deepEqual(await trackStates(), ['ended', 'ended', 'ended', 'ended']);
  assert.equal(await draft.count(), 0);
  // Starting afresh must release the microphone even in a still-empty conversation.
  await record();
  await page.getByText('本地录音中').waitFor();
  await button(page, '新对话').click();
  await button(page, '添加附件').waitFor();
  assert.equal((await trackStates()).at(-1), 'ended');
});

test('agent activity follows the host without restarting on streamed content', async (t) => {
  const page = await visit(t);
  const html = await (await page.request.get(urls.consumer)).text();
  assert.match(html, /Writing/);
  assert.match(html, /Review required/);
  await page.goto(urls.consumer);
  const host = page.getByRole('region', { name: 'Assistant' });
  const active = host.locator('[data-phase="streaming"]');
  const output = active.locator('p');
  const canvas = active.locator('canvas');
  const pixels = () => canvas.evaluate((el) => el.toDataURL());
  const original = await canvas.elementHandle();
  await canvas.scrollIntoViewIfNeeded();
  const start = await pixels();
  await page.waitForFunction(([el, first]) => el.toDataURL() !== first, [original, start]);
  assert.equal(await host.getByRole('progressbar').count(), 0);
  for (let i = 0; i < 3; i++) await button(host, 'Receive text').click();
  assert.equal(await output.textContent(), 'Draft text text text');
  assert.equal(await active.getByRole('status').innerText(), 'Writing');
  assert.equal(await original.evaluate((el) => el.isConnected), true);
  assert.equal(await canvas.evaluate((el, first) => el === first, original), true);
  await button(host, 'Half done').click();
  assert.equal(await host.getByRole('progressbar').evaluate((el) => el.value), 0.5);
  await button(host, 'Toggle motion').click();
  const paused = await pixels();
  await button(host, 'Receive text').click();
  await button(host, 'Unknown progress').click();
  await wait(120);
  assert.equal(await pixels(), paused);
  assert.equal(await host.getByRole('progressbar').count(), 0);
  assert.equal(await output.textContent(), 'Draft text text text text');
  await button(host, 'Stop writing').press('Enter');
  assert.equal(
    await host
      .getByRole('status')
      .allTextContents()
      .then((labels) => labels.join('|')),
    'Stopped|Review required'
  );
  assert.equal(await original.evaluate((el) => el.isConnected), false);
  assert.equal(await host.locator('canvas').count(), 0);
  await button(host, 'Resume writing').click();
  await canvas.waitFor();
  assert.equal(await output.textContent(), 'Draft text text text text');
  assert.equal(
    await host.locator('[data-phase="waiting"]').getByRole('status').innerText(),
    'Review required'
  );
});

test('interaction patterns keep decisions usable with reduced motion', async (t) => {
  const page = await visit(t, {
    viewport: { width: 320, height: 800 },
    reducedMotion: 'reduce',
    permissions: ['clipboard-write', 'clipboard-read']
  });
  await page.goto('/');
  await page.getByRole('link', { name: '使用指南' }).click();
  await page.getByRole('combobox', { name: '指南目录' }).selectOption('/guide#patterns');
  await page.waitForURL('**/guide#patterns');
  await button(page, '播放动效').waitFor();
  const example = page.getByRole('region', { name: '任务状态示例' });
  const choose = example.getByRole('combobox');
  const state = async (phase, label) => {
    const item = example.locator('[data-phase="' + phase + '"]');
    assert.equal(await item.getByRole('status').innerText(), label);
    const visible = ['thinking', 'searching', 'executing', 'streaming'].includes(phase);
    assert.equal(await item.locator('canvas').count(), Number(visible));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await state('searching', '正在检索文档');
  const orb = example.locator('canvas');
  const still = await orb.evaluate((el) => el.toDataURL());
  await wait(160);
  assert.equal(await orb.evaluate((el) => el.toDataURL()), still);
  assert.equal(await example.getByRole('progressbar').evaluate((el) => el.value), 1 / 3);
  await button(example, '下一步').click();
  await state('waiting', '等你确认');
  assert.equal(await example.getByRole('progressbar').count(), 0);
  assert.equal(await button(example, '下一步').count(), 0);
  await button(example, '拒绝').press('Space');
  await state('cancelled', '已停止');
  await button(example, '重试').click();
  await button(example, '下一步').click();
  await button(example, '同意读取').press('Enter');
  await state('executing', '正在读取文档');
  assert.equal(await example.getByRole('progressbar').evaluate((el) => el.value), 2 / 3);
  await button(example, '下一步').click();
  await state('streaming', '正在撰写摘要');
  await button(example, '停止').click();
  await state('cancelled', '已停止');
  await choose.selectOption('failed');
  await state('failed', '文档读取失败');
  await button(example, '重试').click();
  await state('searching', '正在检索文档');
  await choose.selectOption('streaming');
  await button(example, '下一步').click();
  await state('completed', '摘要已完成');
  await button(example, '重新开始').click();
  await state('thinking', '正在理解问题');
  await button(page, '切换到浅色').click();
  const source = page.locator('#patterns details');
  await source.locator('summary').click();
  await button(source, '复制代码').click();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(code, /from 'aui'/);
  assert.ok(!code.includes('#lib'));
  compile(code, { filename: 'ActivityExample.svelte' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('tool, permission and stream widgets remain host controlled', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  const html = await (await page.request.get(urls.consumer)).text();
  assert.match(html, /Read sample/);
  const ssr = await page.evaluate((source) => {
    const dom = new DOMParser().parseFromString(source, 'text/html');
    const content = dom.querySelector('[data-stream] [aria-live=off]');
    return [content.textContent, content.querySelectorAll('em').length];
  }, html);
  assert.deepEqual(ssr, ['<em>raw</em>\n  text', 0]);
  await page.goto(urls.consumer);
  const host = page.getByRole('region', { name: 'Tools' });
  const request = host.locator('[data-permission]');
  const allow = button(request, '仅允许这一次');
  const deny = button(request, '拒绝');
  await allow.press('Enter');
  assert.equal(await host.locator('[data-choice]').innerText(), 'allow');
  assert.equal(await request.getAttribute('data-permission'), 'pending');
  assert.ok((await allow.isDisabled()) && (await deny.isDisabled()));
  await deny.dispatchEvent('click');
  await button(host, 'Acknowledge').click();
  assert.equal(await request.getAttribute('data-permission'), 'approved');
  assert.equal(await request.getByRole('button').count(), 0);
  await button(host, 'Ask again').click();
  await deny.click();
  assert.equal(await host.locator('[data-choice]').innerText(), 'deny');
  await button(host, 'Acknowledge').click();
  await host.locator('[data-permission=denied]').waitFor();

  const tool = host.locator('[data-tool]');
  await tool.locator('summary').press('Space');
  await tool.getByText('Timed out').waitFor();
  await tool.getByText('A & B').waitFor();
  // Native details queues its toggle event after the content becomes visible.
  await host.locator('[data-open]').filter({ hasText: 'true' }).waitFor();
  assert.doesNotMatch(await tool.textContent(), /Matches|Rendered result/);
  await button(tool, '重试').click();
  assert.equal(await tool.getAttribute('data-tool'), 'running');
  assert.doesNotMatch(await tool.textContent(), /Timed out|Matches/);
  await button(host, 'Resolve').click();
  await tool.getByText('Matches').waitFor();
  await tool.getByText('Rendered result').waitFor();
  await button(host, 'Cancel lookup').click();
  assert.doesNotMatch(await tool.textContent(), /Matches|Rendered result/);

  const stream = host.locator('[data-stream]');
  const text = stream.locator('[aria-live=off]');
  const prefix = '<em>raw</em>\n  text';
  assert.equal(await text.textContent(), prefix);
  assert.equal(await text.locator('em').count(), 0);
  assert.equal(await text.getAttribute('aria-busy'), 'true');
  await button(host, 'Append').click();
  await button(host, 'Interrupt stream').click();
  assert.equal(await text.textContent(), prefix + '!');
  assert.equal(await text.getAttribute('aria-busy'), 'false');
  assert.equal(await stream.getByRole('status').innerText(), '回复中断');
});

test('chat isolates calls, decisions and partial messages', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce', viewport: { width: 320, height: 700 } });
  await page.goto('/chat');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  const advance = (ms) => page.clock.runFor(ms);
  const press = (name) => button(page, name).click();
  const log = page.getByRole('log');
  const text = log.locator('[data-stream] [aria-live=off]');
  const pending = log.locator('[data-permission=pending]');
  const tool = log.locator('[data-tool]');
  const goBack = async (title) => {
    await press('历史对话');
    await press(title);
  };
  const retry = async () => {
    await press('重新回复');
    await advance(500);
  };
  const question = await shortcut(page, '查看日历');
  await advance(5200);
  await pending.waitFor();
  assert.equal(await tool.count(), 0);
  assert.doesNotMatch(await log.innerText(), /14:00|17:00/);
  await press('拒绝');
  await advance(3000);
  assert.equal(await tool.getAttribute('data-tool'), 'denied');
  assert.match(await log.innerText(), /没有读取日程/);
  assert.equal(await text.count(), 0);
  await retry();
  await press('仅允许这一次');
  await log.locator('[data-tool=running]').waitFor();
  await press('停止回复');
  await advance(2000);
  assert.equal(await tool.getAttribute('data-tool'), 'cancelled');
  assert.doesNotMatch(await log.innerText(), /14:00|17:00/);
  await retry();
  await pending.waitFor();
  await press('新对话');
  const search = await button(page, '查找组件').getAttribute('title');
  await press('查找组件');
  await advance(600);
  await tool.locator('summary').click();
  assert.equal(await tool.getAttribute('data-tool'), 'running');
  assert.equal(await tool.getByRole('link').count(), 0);
  await goBack(question);
  await pending.waitFor();
  await press('仅允许这一次');
  await advance(1200);
  assert.equal(await tool.getAttribute('data-tool'), 'success');
  await tool.locator('summary').click();
  assert.match(await tool.innerText(), /15:00–17:00/);
  await advance(4800);
  assert.match(await text.textContent(), /14:00–15:00 和 17:00–18:00/);
  await retry();
  await pending.waitFor();
  await press('停止回复');
  await goBack(search);
  assert.equal(await tool.getAttribute('data-tool'), 'success');
  assert.equal(await tool.evaluate((el) => el.open), false);
  await log.locator('[data-sources] a[href="/docs/voice-beam"]').waitFor();
  await tool.locator('summary').click();
  assert.match(await tool.innerText(), /输入\s+voice\s+结果\s+匹配到 \d+ 个组件/);
  assert.equal(await log.locator('[data-sources] a[href="/docs/voice-beam"]').innerText(), 'VoiceBeam');
  assert.equal(await tool.getByRole('link').count(), 0);
  assert.match(await text.textContent(), /VoiceBeam/);
  assert.doesNotMatch(await log.innerText(), /日历/);
  await press('新对话');
  await shortcut(page, '写封短笺');
  await advance(820);
  const first = await text.textContent();
  assert.match(first, /清晨/);
  await advance(400);
  const partial = await text.textContent();
  assert.ok(partial.startsWith(first) && partial.length > first.length);
  await press('停止回复');
  await advance(6500);
  await log.locator('[data-stream=stopped]').waitFor();
  assert.equal(await text.textContent(), partial);
  await retry();
  await advance(6700);
  await log.locator('[data-stream=complete]').waitFor();
  assert.ok((await text.textContent()).startsWith(partial));
  assert.match(await text.textContent(), /面包店开始走/);
  assert.ok(await log.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await page.clock.resume();
});

test('interactive documentation maps package exports to reachable examples', async (t) => {
  const page = await visit(t, {
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write']
  });
  const ready = () => page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const gallery = '/agent-messages?component=interactive-renderer';
  const renderer = '/docs/interactive-renderer';
  const sdk = '/docs/interactive';
  const source = page.locator('#usage pre code');
  const pkg = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8'));
  const paths = Object.keys(pkg.exports)
    .filter((k) => k.startsWith('./interactive'))
    .map((k) => pkg.name + k.slice(1));
  await page.goto('/');
  await ready();
  for (const term of ['Interactive UI', 'Intelligent UI', 'aui/interactive/state']) {
    await page.getByRole('searchbox').fill(term);
    assert.equal(await page.locator('a[data-card]').getAttribute('href'), gallery);
  }
  await page.locator('a[data-card]').click();
  await stage(page).locator('[data-variant="InteractiveRenderer"]').waitFor();
  await button(page.locator('[data-controls]'), '比较配图').click();
  await stage(page).getByRole('img', { name: '夕阳下的沙丘' }).waitFor();
  await page.locator('[data-controls] a').click();
  const preset = page.getByRole('combobox', { name: '回答示例' });
  await preset.waitFor();
  assert.equal(await preset.inputValue(), 'pictures');
  const preview = page.locator('#preview');
  assert.equal(await preview.getByRole('img').count(), 2);
  for (const [id, selector] of [
    ['minutes', 'input[aria-label=时长]'],
    ['area', 'input[aria-label=边长]'],
    ['visual', 'path.curve'],
    ['bars', '[data-answer-bar]'],
    ['prism', 'input[aria-label=底面边数]'],
    ['geometry', 'input[aria-label=宽度]'],
    ['schedule', 'input[type=radio]']
  ]) {
    await preset.selectOption(id);
    await preview.locator(selector).first().waitFor({ state: 'attached' });
    if (id === 'prism') {
      await preview.getByRole('slider', { name: '底面边数' }).press('ArrowRight');
      await preview.getByText('18', { exact: true }).waitFor();
    }
    if (id === 'geometry') await preview.getByText('52.36%', { exact: true }).waitFor();
    assert.ok((await source.innerText()).includes("initial = '" + id + "'"));
  }
  await preview.getByRole('radio', { name: /周四/ }).check();
  assert.match(await preview.innerText(), /周四 16:00 一起评审/);
  await page
    .getByRole('navigation', { name: '相关示例' })
    .getByRole('link', { name: '邀请草稿' })
    .click();
  await page.locator('[data-scene=schedule]').waitFor();
  assert.equal(
    await page.getByRole('link', { name: '交互回答', exact: true }).getAttribute('href'),
    gallery + '&preset=schedule'
  );
  assert.equal(
    await page.getByRole('link', { name: '在 Chat 中体验' }).getAttribute('href'),
    '/chat?demo=schedule'
  );
  await page.goto('/guide');
  await ready();
  await page.getByRole('link', { name: 'Interactive UI 接入指南' }).click();
  const modules = page.locator('#modules a');
  await modules.first().waitFor();
  const items = await modules.evaluateAll((nodes) =>
    nodes.map((a) => [a.querySelector('code').textContent, a.getAttribute('href')])
  );
  assert.deepEqual(items.map(([path]) => path).sort(), paths.sort());
  assert.equal(await page.locator('.tree .items a[aria-current=page]').getAttribute('href'), sdk);
  await page.getByRole('link', { name: '组件总览', exact: true }).click();
  const search = page.getByRole('searchbox', { name: '搜索组件' });
  await search.fill('Intelligent UI');
  assert.equal(await page.locator('a[data-component]').getAttribute('href'), renderer);
  await page
    .getByRole('navigation', { name: '交互回答' })
    .getByRole('link', { name: 'Interactive UI SDK' })
    .click();
  await modules.first().waitFor();
  await page.setViewportSize({ width: 360, height: 780 });
  const mobile = page.getByRole('combobox', { name: '组件分类' });
  for (const [path, href] of items) {
    if (path === 'aui/interactive/renderer') {
      assert.equal(href, renderer);
      await mobile.selectOption(href);
      await preset.waitFor();
      assert.equal(await preset.inputValue(), 'minutes');
      continue;
    }
    if (path !== 'aui/interactive') {
      await mobile.selectOption(href);
      await page.waitForURL('**' + href);
    } else assert.equal(href, '#usage');
    await source.waitFor({ state: 'attached' });
    const code = await source.innerText();
    assert.ok(code.includes("from '" + path + "'"), path);
    assert.doesNotMatch(code, /#lib/);
    for (const [, dep] of code.matchAll(/from '(aui[^']+)'/g)) assert.ok(paths.includes(dep), dep);
    compile(code, { filename: 'Example.svelte' });
    assert.ok((await page.locator('#api dt').count()) >= 3, path);
    if (path.endsWith('/protocol')) {
      assert.deepEqual(
        (await page.locator('#versions dt').allTextContents()).map((label) => label.split(' ')[0]),
        ['aui/1', 'aui/2', 'aui/3', 'aui/4']
      );
      const { chatFrameSchema } = await import(resolve(cwd, 'dist/interactive/protocol/index.js'));
      const fields = Object.fromEntries(
        chatFrameSchema.$defs.block.oneOf
          .filter((block) => !['text', 'notice'].includes(block.properties.type.const))
          .map(({ properties, required }) => [
            properties.type.const,
            Object.keys(properties)
              .filter((key) => key !== 'type')
              .map((key) => (required.includes(key) ? key : key + '?'))
              .sort()
          ])
      );
      const documented = await page
        .locator('#declarations dl div')
        .evaluateAll((rows) =>
          Object.fromEntries(
            rows.map((row) => [
              row.querySelector('dt code').textContent,
              row.querySelector('dd code').textContent.split(', ').sort()
            ])
          )
        );
      assert.deepEqual(documented, fields);
    }
    await button(page, '复制代码').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
  }
});

test('interactive guides distinguish model output and lazy host views', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce', viewport: { width: 360, height: 820 } });
  const ready = () => page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const preview = page.locator('#preview');
  await page.goto('/docs/interactive');
  await ready();
  const guides = page.getByRole('navigation', { name: '生成与扩展' });
  const link = (name) => guides.getByRole('link', { name });
  assert.equal(await link(/预制组件/).getAttribute('href'), '/docs/interactive/protocol#declarations');
  assert.equal(await link(/自定义模块/).getAttribute('href'), '/docs/interactive/custom');
  await link(/模型生成/).click();
  const version = preview.getByRole('combobox', { name: '协议版本' });
  const instructions = preview.getByLabel('生成的模型提示');
  for (const value of ['aui/1', 'aui/2', 'aui/3', 'aui/4']) {
    await version.selectOption(value);
    const prompt = await instructions.textContent();
    assert.match(prompt, /@ui /);
    assert.equal(prompt.includes('@app '), value === 'aui/3' || value === 'aui/4');
    assert.equal(prompt.includes('@show'), value === 'aui/4');
  }
  await page.getByRole('combobox', { name: '组件分类' }).selectOption('/docs/interactive/custom');
  await page.getByRole('heading', { name: '自定义模块', level: 1 }).waitFor();
  const source = page.locator('article pre code');
  const code = await source.allInnerTexts();
  assert.equal(code.length, 2);
  for (const snippet of code) {
    compile(snippet, { filename: 'View.svelte' });
    assert.doesNotMatch(snippet, /#lib/);
  }
  assert.match(code[0], /import\('\.\/SamplePlot\.svelte'\)/);
  const slider = preview.getByRole('slider', { name: '频率' });
  const choice = preview.getByRole('combobox', { name: '图表样式' });
  const curve = preview.locator('path.curve');
  const chart = preview.getByRole('img', { name: /采样图/ });
  const sample = () => choice.selectOption({ label: '自定义模块 · 采样图' });
  await slider.press('ArrowRight');
  const original = await curve.getAttribute('d');
  const reading = preview.locator('output');
  const top = (await reading.boundingBox()).y;
  // Hold the first module request until we have operated the existing slider.
  const gate = Promise.withResolvers();
  let imports = 0;
  await page.route('**/*.js', async (route) => {
    imports++;
    await gate.promise;
    await route.continue();
  });
  try {
    await sample();
    await preview.locator('[data-interactive-loading=inline]').waitFor();
    assert.ok(Math.abs((await reading.boundingBox()).y - top) < 2);
    await slider.press('ArrowRight');
    assert.equal(await preview.locator('output').innerText(), '8 个');
  } finally {
    gate.resolve();
  }
  await chart.waitFor();
  assert.ok(imports > 0);
  const count = imports;
  assert.ok(Math.abs((await reading.boundingBox()).y - top) < 2);
  const drawing = await chart.innerHTML();
  await slider.press('ArrowLeft');
  assert.notEqual(await chart.innerHTML(), drawing);
  assert.equal(await preview.locator('output').innerText(), '6 个');
  assert.ok(await slider.evaluate((node) => node === document.activeElement));
  await choice.selectOption({ index: 0 });
  assert.equal(await curve.getAttribute('d'), original);
  await sample();
  await chart.waitFor();
  assert.equal(imports, count);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.unroute('**/*.js');

  // A failed local module must leave a functional default plot.
  await page.reload();
  await ready();
  await page.route('**/*.js', (route) => route.abort());
  await sample();
  await preview.getByText(/采样图加载失败/).waitFor();
  assert.equal(await chart.count(), 0);
  assert.equal(await preview.locator('[data-interactive-loading]').count(), 0);
  await slider.press('ArrowRight');
  assert.equal(await curve.getAttribute('d'), original);
  assert.equal(await preview.locator('output').innerText(), '6 个');
});

test('interactive loading follows motion preferences and presentation', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.goto('/docs/interactive-loading');
  await button(page, '播放动效').waitFor();
  const preview = page.locator('#preview');
  const canvas = preview.locator('canvas');
  const sample = () => canvas.evaluate((c) => c.toDataURL());
  const ready = () =>
    page.waitForFunction(() => {
      const c = document.querySelector('#preview canvas');
      const pixels = c?.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
      return pixels?.some((channel, i) => i % 4 === 3 && channel > 72 && pixels[i - 2] > 60);
    });
  await ready();
  const paused = await sample();
  await wait(130);
  assert.equal(await sample(), paused);
  assert.equal(await preview.getByRole('status', { name: '', exact: true }).innerText(), '正在生成');
  const region = preview.locator('[data-interactive-region]');
  const before = (await region.boundingBox()).height;
  await button(preview, '补充图表').click();
  await page.waitForFunction((h) => {
    const c = document.querySelector('#preview canvas');
    const box = c.parentElement.getBoundingClientRect();
    return (
      box.height > h + 80 && Math.abs(c.height - box.height) < 2 && Math.abs(c.width - box.width) < 2
    );
  }, before);
  await preview.getByRole('slider', { name: '每天阅读' }).press('End');
  assert.equal(await preview.locator('output').innerText(), '60 页');
  await button(preview, '完成绘制').click();
  assert.equal(await preview.getByRole('status', { name: '', exact: true }).innerText(), '已完成');
  assert.equal(await preview.locator('canvas, [data-interactive-ripple]').count(), 0);
  await button(preview, '重新生成').click();
  await ready();
  await button(page, '播放动效').click();
  await page.waitForFunction(
    (last) => document.querySelector('#preview canvas').toDataURL() !== last,
    paused
  );
  await button(page, '暂停动效').click();
  const still = await sample();
  await wait(130);
  assert.equal(await sample(), still);
  await button(page, '切换到浅色').click();
  await page.waitForFunction(
    (last) => document.querySelector('#preview canvas').toDataURL() !== last,
    still
  );
  await ready();
  await page.setViewportSize({ width: 320, height: 730 });
  for (const [mode, text] of [
    ['inline', '正在加载图表'],
    ['region', '正在生成']
  ]) {
    await preview.getByRole('combobox', { name: '展示位置' }).selectOption(mode);
    await preview.locator('[data-interactive-loading=' + mode + ']').waitFor();
    if (mode === 'region') await ready();
    else assert.equal(await canvas.count(), 0);
    assert.equal(
      await preview
        .getByRole('status', { name: '', exact: true })
        .textContent()
        .then((s) => s.trim()),
      text
    );
    assert.ok((await page.locator('#usage pre code').innerText()).includes("initial = '" + mode + "'"));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});

test('interactive documentation runs local streams and state examples', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  const requests = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' || new URL(request.url()).origin !== new URL(urls.site).origin)
      requests.push(request.url());
  });
  page.on('websocket', (socket) => requests.push(socket.url()));
  const preview = page.locator('#preview');
  const slider = (name) => preview.getByRole('slider', { name });
  const show = async (topic = '') => {
    await page.goto('/docs/interactive' + topic);
    await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  };
  await show();
  const curve = preview.locator('path.curve');
  const path = await curve.getAttribute('d');
  await slider('频率').press('ArrowRight');
  assert.notEqual(await curve.getAttribute('d'), path);
  assert.equal(await preview.locator('output').innerText(), '6 个');
  await button(preview, '重置演示').click();
  assert.equal(await curve.getAttribute('d'), path);
  await show('/protocol');
  await slider('半径').press('ArrowRight');
  await button(preview, '接收下一段').click();
  await preview.getByText(String(Math.round(Math.PI * 65 * 65)), { exact: true }).waitFor();
  assert.equal(await slider('半径').inputValue(), '65');
  await show('/prompt');
  const prompt = preview.getByLabel('生成的模型提示');
  assert.match(await preview.locator('output').innerText(), /cover/);
  assert.doesNotMatch(await prompt.textContent(), /dunes\.svg/);
  await preview.getByRole('checkbox').uncheck();
  assert.doesNotMatch(await prompt.textContent(), /cover/);
  await show('/compiler');
  assert.doesNotMatch(await preview.innerText(), /总页数|@ui/);
  await slider('印刷份数').press('ArrowRight');
  await button(preview, '接收剩余内容').click();
  assert.equal(await preview.locator('output').innerText(), '96 页');
  await slider('印刷份数').press('ArrowLeft');
  assert.equal(await preview.locator('output').innerText(), '72 页');
  await button(preview, '重置演示').click();
  assert.equal(await preview.locator('output').count(), 0);
  await show('/runtime');
  const wed = preview.getByRole('radio', { name: /周三/ });
  await wed.check();
  await preview.getByText('查看纯文本').click();
  assert.match(await preview.locator('details output').innerText(), /周三 10:00 一起评审初稿/);
  await button(preview, '停止接收').click();
  assert.ok((await wed.isChecked()) && (await wed.isDisabled()));
  await button(preview, '重置演示').click();
  assert.ok((await wed.isEnabled()) && !(await wed.isChecked()));
  await show('/state');
  await slider('参加人数').press('ArrowRight');
  assert.match(await preview.locator('.sample-controls output').innerText(), /4 组/);
  await show('/swp');
  await button(preview, '接收回答').click();
  await preview.locator('[data-aui-interactive=complete]').waitFor();
  assert.match(await preview.innerText(), /净增加 12 箱/);
  assert.equal(await preview.locator('[data-answer-bar]').count(), 2);
  assert.deepEqual(requests, []);
});

test('developer docs cover every public component and runnable example', async (t) => {
  const page = await visit(t, {
    reducedMotion: 'reduce',
    permissions: ['clipboard-write', 'clipboard-read']
  });
  await page.goto('/');
  await page.getByRole('link', { name: '使用文档' }).click();
  const cards = page.locator('a[data-component]');
  await cards.first().waitFor();
  // Server-rendered cards can precede the window shortcut listener on a cold navigation.
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const names = await cards.evaluateAll((nodes) => nodes.map((a) => a.dataset.component));
  // Liquid and LiquidItem are imported separately to expose Liquid.Item as an alias.
  const barrel = readFileSync(resolve(cwd, 'src/lib/index.ts'), 'utf8');
  const api = JSON.parse(readFileSync(resolve(cwd, 'src/routes/docs/api.generated.json'), 'utf8'));
  const publicNames = [...barrel.matchAll(/default as (\w+)/g)].map((m) => m[1]);
  publicNames.push('Liquid', 'LiquidItem');
  assert.deepEqual([...names].sort(), publicNames.sort());
  assert.deepEqual(Object.keys(api).sort(), publicNames);
  assert.ok(api.XingLingAvatar && api.XingLingPicker);
  assert.doesNotMatch(barrel + JSON.stringify(api), /\b[Mm]int[A-Z]/);
  assert.doesNotMatch(readFileSync(resolve(cwd, 'dist/index.d.ts'), 'utf8'), /\b[Mm]int[A-Z]/);
  const search = page.getByRole('searchbox', { name: '搜索组件' });
  await page.keyboard.press('/');
  assert.ok(await search.evaluate((el) => document.activeElement === el));
  await search.fill('no such component');
  await page.getByText('没有匹配的组件').waitFor();
  await search.fill('权限');
  assert.equal(await cards.count(), 1);
  assert.equal(await cards.getAttribute('data-component'), 'PermissionRequest');
  await search.fill('TOOL-call');
  assert.equal(await cards.getAttribute('data-component'), 'ToolCall');
  await search.press('Escape');
  const nav = page.getByRole('navigation', { name: '文档分类' });
  await nav.getByRole('link', { name: /对话输入/ }).click();
  await page.waitForURL('**/docs?group=input');
  assert.equal(await cards.count(), 4);
  await cards.first().click();

  for (const [index, name] of names.entries()) {
    await page.getByRole('heading', { name, exact: true, level: 1 }).waitFor();
    const preview = page.locator('[data-preview="' + name + '"]');
    await preview.locator('.frame > *').first().waitFor({ state: 'attached' });
    const rows = await page
      .getByRole('table', { name: '组件属性' })
      .locator('tbody tr')
      .evaluateAll((nodes) =>
        nodes.map((tr) => {
          const [field, type, note] = tr.cells;
          return [
            field.querySelector('code').textContent + (field.textContent.includes('必填') ? '' : '?'),
            type.textContent,
            note.textContent.trim()
          ];
        })
      );
    assert.ok(rows.length > 0 && rows.every(([, type, note]) => type && note), name);
    assert.equal(new Set(rows.map(([field]) => field)).size, rows.length, name);
    assert.deepEqual(Object.fromEntries(rows), api[name], name);
    if (name === 'VoiceBeam') {
      const filter = page.getByRole('searchbox', { name: '筛选属性' });
      await filter.fill('onDeactivate');
      assert.equal(await page.locator('tbody tr').count(), 1);
      await filter.press('Escape');
      assert.equal(await page.locator('tbody tr').count(), rows.length);
    }
    const snippet = await page.locator('#usage pre code').innerText();
    const source = readFileSync(resolve(cwd, 'src/routes/docs/examples', name + '.svelte'), 'utf8');
    const expected = source
      .replace("from '#lib'", "from 'aui'")
      .replace("from '#lib/interactive/index.js'", "from 'aui/interactive'");
    assert.equal(snippet, expected.trim(), name);
    assert.doesNotMatch(snippet, /#lib/);
    if (name === 'InteractiveRenderer') assert.match(snippet, /from 'aui\/interactive'/);
    compile(snippet, { filename: name + '.svelte' });
    if (name === 'ToolCall') {
      assert.equal(await button(preview, '模拟失败').count(), 0);
      await preview.locator('[data-tool=error]').waitFor();
      await button(preview, '重试').click();
      await preview.locator('[data-tool=running]').waitFor();
      await preview.locator('[data-tool=success]').waitFor();
      await button(page, '复制代码').click();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), snippet);
    }
    if (name === 'PermissionRequest') {
      await button(preview, '拒绝').click();
      await preview.locator('[data-permission=denied]').waitFor();
      await button(page, '重置演示').click();
      await button(preview, '仅允许这一次').click();
      await preview.locator('[data-permission=approved]').waitFor();
    }
    if (name === 'StreamingMessage') {
      await button(preview, '停止').click();
      await preview.locator('[data-stream=stopped]').waitFor();
      await button(preview, '重新播放').click();
      await preview.locator('[data-stream=streaming]').waitFor();
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    if (index < names.length - 1) await page.locator('a[rel=next]').click();
  }
  await page.setViewportSize({ width: 320, height: 710 });
  await page.getByRole('combobox', { name: '组件分类' }).selectOption('/docs?group=requests');
  await search.fill('权限');
  assert.equal(await cards.count(), 1);
  await page.locator('[data-component=PermissionRequest]').click();
  await button(page, '仅允许这一次').waitFor();
  await button(page, '拒绝').click();
  await page.locator('[data-permission=denied]').waitFor();
  await button(page, '重置演示').click();
  await page.locator('[data-permission=pending]').waitFor();
  await button(page, '复制代码').click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    await page.locator('pre code').innerText()
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('link', { name: '在 Chat 中体验' }).click();
  await page.waitForURL(urls.site.replace(/\/$/, '') + '/chat');
  await page.getByRole('log').locator('[data-permission=pending]').waitFor();
  await page.goto('/chat?demo=stream');
  await page.locator('[data-stream=streaming]').waitFor();
  await page.goto('/chat?demo=tools');
  await page.locator('[data-tool=success]').waitFor();
  await page.locator('[data-tool] summary').click();
  await page.locator('a[href="/docs/voice-ring"]').waitFor();
  assert.equal((await page.request.get('/docs/no-such-component')).status(), 404);
});

test('task events preserve approval identity and reconcile receipts', async () => {
  const { createTask, applyTaskEvent } = await import(resolve(cwd, 'dist/task.js'));
  const spec = {
    id: 'one',
    conversationId: 'chat',
    agentId: 'assistant',
    title: 'Review',
    steps: [{ id: 'review', title: 'Prepare' }],
    createdAt: 10
  };
  assert.throws(() => createTask({ ...spec, steps: [...spec.steps, ...spec.steps] }), TypeError);
  let task = createTask(spec);
  function step(change, state) {
    const before = task;
    const event = {
      taskId: task.id,
      revision: task.revision + 1,
      at: task.updatedAt + 1,
      label: change.type,
      ...change
    };
    task = applyTaskEvent(task, event);
    if (!state) {
      assert.equal(task, before, 'ignored ' + change.type);
      return;
    }
    assert.equal(task.status, state);
    assert.equal(task.revision, before.revision + 1);
    assert.equal(task.events.length, task.revision);
    assert.equal(before.events.length, before.revision);
    assert.equal(applyTaskEvent(task, event), task);
  }
  step({ type: 'start', taskId: 'other' });
  step({ type: 'start', revision: 2 });
  step({ type: 'start', at: 0 });
  step({ type: 'start' }, 'running');
  step({ type: 'tool_start', tool: { id: 'calendar', name: 'Check' } }, 'running');
  step({ type: 'tool_start', tool: { id: 'calendar', name: 'Duplicate' } });
  step({ type: 'complete' });
  step({ type: 'pause' }, 'paused');
  step({ type: 'tool_result', toolId: 'calendar', output: 'too late' });
  step({ type: 'resume' }, 'running');
  const busy = task;
  step({ type: 'fail', reason: 'Service unavailable' }, 'failed');
  assert.equal(task.tools[0].status, 'cancelled');
  step({ type: 'resume' });
  task = busy;
  step({ type: 'tool_error', toolId: 'calendar', error: 'No connection' }, 'running');
  assert.equal(task.tools[0].error, 'No connection');
  const choice = {
    id: 'time',
    title: 'When?',
    options: [
      { id: 'm', label: 'Mon', disabled: true },
      { id: 't', label: 'Tue' }
    ]
  };
  step({ type: 'ask', choice }, 'waiting_input');
  choice.options[0].disabled = false;
  step({ type: 'choose', requestId: 'time', optionId: 'm' });
  step({ type: 'choose', requestId: 'old', optionId: 't' });
  step({ type: 'choose', requestId: 'time', optionId: 't' }, 'running');
  assert.equal('choice' in task, false);
  const action = { id: 'v1', title: 'Invite', fields: [{ label: 'Day', value: 'Tue' }] };
  step({ type: 'review', action }, 'waiting_approval');
  action.fields[0].value = 'Mon';
  assert.equal(task.action.fields[0].value, 'Tue');
  assert.throws(() => {
    task.action.fields[0].value = 'Thu';
  }, TypeError);
  step({ type: 'ask', choice });
  step({ type: 'ask', choice: { ...choice, id: 'revised' } }, 'waiting_input');
  step({ type: 'submit', actionId: 'v1' });
  step({ type: 'choose', requestId: 'revised', optionId: 'm' }, 'running');
  step({ type: 'review', action });
  step({ type: 'review', action: { ...action, id: 'v2' } }, 'waiting_approval');
  step({ type: 'submit', actionId: 'v1' });
  step({ type: 'receipt', receipt: { actionId: 'v2', status: 'success', detail: 'premature' } });
  step({ type: 'submit', actionId: 'v2' }, 'submitted');
  step({ type: 'cancel' });
  step({ type: 'submit', actionId: 'v2' });
  step({ type: 'receipt', receipt: { actionId: 'v2', status: 'unknown', detail: 'lost' } }, 'unknown');
  step({ type: 'submit', actionId: 'v2' });
  step({ type: 'receipt', receipt: { actionId: 'v1', status: 'success', detail: 'stale' } });
  const unknown = task;
  for (const status of ['rejected', 'expired', 'failed', 'success']) {
    task = unknown;
    const receipt = { actionId: 'v2', status, detail: status };
    step({ type: 'receipt', receipt }, status === 'success' ? 'completed' : 'failed');
    assert.deepEqual(task.receipt, receipt);
    step({ type: 'receipt', receipt: { ...receipt, status: 'unknown' } });
    step({ type: 'cancel' });
  }
  task = createTask({ ...spec, steps: [...spec.steps, { id: 'summarize', title: 'Summarize' }] });
  step({ type: 'start' }, 'running');
  step({ type: 'complete' });
  step({ type: 'review', action }, 'waiting_approval');
  step({ type: 'submit', actionId: action.id }, 'submitted');
  step(
    { type: 'receipt', receipt: { actionId: action.id, status: 'success', detail: 'Sent' } },
    'running'
  );
  assert.equal(task.stepIndex, 1);
  assert.equal('action' in task, false);
  step({ type: 'advance' });
  step({ type: 'complete' }, 'completed');
});

test('task components report choices without owning execution', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce', viewport: { width: 360, height: 750 } });
  const html = await (await page.request.get(urls.consumer)).text();
  assert.match(html, /Meeting plan/);
  assert.match(html, /Awaiting receipt/);
  await page.goto(urls.consumer);
  const host = page.getByRole('region', { name: 'Task host' });
  const intent = () => host.locator('[data-intent]').textContent();
  await button(host, '暂停任务').press('Enter');
  assert.equal(await intent(), 'pause');
  assert.ok(await host.locator('[data-plan=running]').isVisible());
  await host.locator('[data-host-events] > summary').press('Space');
  assert.ok(await host.getByText('Plan started', { exact: false }).isVisible());
  await host.locator('[data-plan] button[aria-expanded]').press('Enter');
  assert.ok(await host.locator('[data-tool=success]').isVisible());
  assert.ok(await button(host, 'Busy').isDisabled());
  await button(host, 'Free').press('Enter');
  assert.equal(await intent(), 'day/b');
  assert.ok(await button(host, 'Free').isEnabled());
  await button(host, 'Revise').press('Space');
  assert.equal(await intent(), 'edit/invite');
  await button(host, '确认').press('Enter');
  assert.equal(await intent(), 'allow/invite');
  assert.ok(await host.locator('[data-permission=pending]').isVisible());
  await button(host, '拒绝').press('Space');
  assert.equal(await intent(), 'deny/invite');
  await button(host, '核对结果').press('Enter');
  assert.equal(await intent(), 'check/previous');
  assert.ok(await host.locator('[data-receipt=unknown]').isVisible());
  await page.goto('/docs?group=tasks');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  assert.equal(await page.locator('a[data-component]').count(), 3);
  await page.getByRole('link', { name: '任务生命周期', exact: true }).last().click();
  const expected = [
    'queued',
    'running',
    'waiting_input',
    'running',
    'waiting_approval',
    'submitted',
    'unknown',
    'completed'
  ];
  for (const [index, status] of expected.entries()) {
    if (index) await button(page, '下一事件').click();
    assert.equal(await page.locator('output').innerText(), 'v' + index + ' · ' + status);
    assert.equal(await page.locator('[data-timeline] [data-event]').count(), index);
  }
  await button(page, '上一步').click();
  assert.ok(await page.locator('[data-plan=unknown]').isVisible());
  await button(page, '下一事件').click();
  await button(page, '重新播放').click();
  assert.ok(await page.locator('[data-plan=queued]').isVisible());
  const snippet = await page.locator('pre code').innerText();
  assert.match(snippet, /from 'aui'/);
  compile(snippet, { filename: 'LifecycleExample.svelte' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('link', { name: '体验安排会议' }).click();
  await page.locator('[data-task]').waitFor();
});

async function meetingPage(t, width, delayed = false) {
  const page = await visit(t, { reducedMotion: 'reduce', viewport: { width, height: 730 } });
  await page.goto('/chat');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  const press = (name) => button(page, name).click();
  const prompt = await button(page, '安排会议').getAttribute('title');
  if (delayed) {
    await page.goto('/chat?demo=meeting&delivery=delayed');
    await page.waitForURL('**/chat');
  }
  const task = page.getByRole('log').locator('[data-task]');
  return {
    page,
    task,
    prompt,
    press,
    advance: (ms) => page.clock.runFor(ms),
    choose: (day) => task.getByRole('button', { name: day }).click()
  };
}

test('personal agent runs a meeting from plan to receipt', async (t) => {
  const { page, task, press, advance, choose } = await meetingPage(t, 320);
  const pose = async (expected) =>
    assert.equal(await page.locator('[data-answer] [data-motif]').getAttribute('data-state'), expected);
  await press('安排会议');
  assert.equal(await task.getAttribute('data-status'), 'queued');
  await pose('thinking');
  await advance(620);
  await pose('tool');
  const toggle = task.locator('[data-plan] button[aria-expanded]');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(await task.locator('[data-tool]:visible').count(), 0);
  assert.match(await toggle.innerText(), /查询联系人/);
  await toggle.press('Space');
  assert.equal(await task.locator('[data-tool=running]:visible').count(), 2);
  await task.locator('[data-tool=running] summary').first().press('Enter');
  assert.match(await task.locator('[data-tool]').first().innerText(), /Alex/);
  await press('暂停任务');
  await advance(4200);
  assert.equal(await task.getAttribute('data-status'), 'paused');
  await pose('default');
  assert.equal(await task.locator('[data-tool=running]').count(), 2);
  assert.match(await task.locator('[data-tool-group]').innerText(), /已暂停/);
  await press('继续任务');
  await advance(780);
  await pose('tool');
  assert.equal(await task.locator('[data-tool=success]').count(), 1);
  assert.equal(await task.locator('[data-tool=running]').count(), 1);
  await advance(2350);
  assert.equal(await task.locator('[data-tool=success]').count(), 3);
  assert.equal(await task.getAttribute('data-status'), 'waiting_input');
  await pose('waiting');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.doesNotMatch(await task.innerText(), /执行记录|比对双方日历/);
  const request = task.locator('[data-choice-request]');
  const first = await request.getAttribute('data-choice-request');
  await choose(/下周二/);
  await pose('waiting');
  const preview = task.locator('[data-action]');
  assert.equal(await task.locator('[data-permission=pending][data-action]').count(), 1);
  assert.equal(await task.getByRole('checkbox').count(), 0);
  const old = await preview.getAttribute('data-action');
  assert.match(await preview.innerText(), /下周二 14:00/);
  assert.match(await preview.innerText(), /alex@example.com/);
  assert.equal(await task.locator('[data-receipt], [data-phase=executing]').count(), 0);
  await advance(100);
  assert.ok(
    await button(task, '修改时间').evaluate(
      (el) => el.getBoundingClientRect().top >= el.closest('[role=log]').getBoundingClientRect().top
    )
  );
  await press('修改时间');
  assert.notEqual(await request.getAttribute('data-choice-request'), first);
  await choose(/下周三/);
  assert.match(await preview.innerText(), /下周三 10:00/);
  const selected = await preview.getAttribute('data-action');
  assert.notEqual(selected, old);
  await press('确认发送');
  assert.equal(await task.getAttribute('data-status'), 'submitted');
  await pose('tool');
  assert.ok(await button(page, '正在等待回执').isDisabled());
  assert.equal(await task.locator('[data-receipt]').count(), 0);
  await advance(1300);
  await pose('streaming');
  assert.equal(await task.locator('[data-receipt=success]').getAttribute('data-action-id'), selected);
  const stream = page.locator('[data-stream] [aria-live=off]');
  const partial = await stream.innerText();
  assert.ok(partial.length);
  await advance(4100);
  const text = await stream.innerText();
  assert.ok(text.startsWith(partial) && text.length > partial.length);
  assert.match(text, /下周三 10:00/);
  assert.doesNotMatch(text, /下周二/);
  assert.equal(await task.getAttribute('data-status'), 'completed');
  await pose('default');
  assert.equal(await button(page, '重新回复').count(), 0);
  assert.equal(await task.locator('[data-timeline]').count(), 0);
  assert.doesNotMatch(await task.innerText(), /ACK-|执行记录|模拟回执/);
  assert.equal(await task.locator('[data-receipt]').count(), 1);
  await toggle.click();
  assert.equal(await task.locator('[data-tool=success]:visible').count(), 3);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('personal tasks isolate cancellation, stale approvals and uncertain delivery', async (t) => {
  const { page, task, press, advance, choose, prompt } = await meetingPage(t, 1050, true);
  await advance(600);
  const stopped = await task.getAttribute('data-task');
  await press('停止回复');
  await advance(4000);
  assert.equal(await task.locator('[data-tool=cancelled]').count(), 2);
  assert.equal(await task.locator('[data-choice-request]').count(), 0);
  await press('重新回复');
  assert.notEqual(await task.getAttribute('data-task'), stopped);
  await advance(3600);
  await choose(/下周二/);
  await press('拒绝');
  assert.match(await task.innerText(), /没有发送邀请/);
  assert.equal(await task.locator('[data-receipt], [data-phase=executing]').count(), 0);
  await press('重新回复');
  await advance(3600);
  await choose(/下周四/);
  const selected = await task.locator('[data-action]').getAttribute('data-action');
  assert.equal(await task.getByRole('checkbox').count(), 0);
  await press('确认发送');
  await press('新对话');
  const other = await button(page, '查找组件').getAttribute('title');
  await press('查找组件');
  await advance(1800);
  assert.equal(await task.count(), 0);
  assert.equal(await page.locator('[data-tool=success]').count(), 1);
  await press('历史对话');
  await press(prompt);
  const receipt = task.locator('[data-receipt=unknown]');
  assert.equal(await receipt.getAttribute('data-action-id'), selected);
  assert.equal(await page.locator('[data-stream]').count(), 0);
  for (const name of ['停止回复', '重新回复', '确认发送'])
    assert.equal(await button(page, name).count(), 0);
  await press('核对结果');
  assert.ok(await button(task, '核对中…').isDisabled());
  await advance(4200);
  assert.equal(await task.locator('[data-receipt=success]').getAttribute('data-action-id'), selected);
  assert.match(await task.innerText(), /未重复提交/);
  assert.equal(await task.locator('[data-receipt]').count(), 1);
  assert.doesNotMatch(await task.innerText(), /ACK-|执行记录/);
  await press('历史对话');
  await press(other);
  assert.equal(await task.count(), 0);
  assert.doesNotMatch(await page.getByRole('log').innerText(), /Alex|下周四/);
});

test('XingLingAvatar stays live across Chat and its public example', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  const glassAvatar = 'canvas[data-shading=glass]';
  const team = page.locator('.portrait');
  const bot = team.locator(glassAvatar);
  await page.waitForFunction((selector) => {
    const c = document.querySelector(selector);
    return c?.width && c.getContext('2d').getImageData(c.width / 2, c.height * 0.56, 1, 1).data[3] > 240;
  }, '.portrait ' + glassAvatar);
  // Sample positions in the same 100-unit space as the public path.
  const pixels = await bot.evaluate((canvas) => {
    const ctx = canvas.getContext('2d');
    const sample = (x, y) => [
      ...ctx.getImageData(
        Math.round((canvas.width * (75 + x)) / 150),
        Math.round((canvas.height * (85 + y)) / 150),
        1,
        1
      ).data
    ];
    return {
      center: sample(0, 0),
      eyes: [sample(-11, -2), sample(11, -2)],
      tips: [
        [0, -39],
        [39, 0],
        [0, 39],
        [-39, 0]
      ].map(([x, y]) => sample(x, y)[3]),
      corners: [
        [-34, -34],
        [-34, 34],
        [34, -34],
        [34, 34]
      ].map(([x, y]) => sample(x, y)[3])
    };
  });
  assert.ok(pixels.center[1] > pixels.center[0] + 65 && pixels.center[2] > pixels.center[0] + 45);
  assert.ok(pixels.eyes.flat().every((value) => value > 240));
  assert.ok(pixels.tips.every((alpha) => alpha > 240) && pixels.corners.every((alpha) => alpha === 0));
  const frozen = await bot.evaluate((el) => el.toDataURL());
  await bot.click();
  await wait(200);
  assert.equal(await bot.evaluate((el) => el.toDataURL()), frozen);
  assert.equal(await team.locator('canvas').count(), 1);
  await button(team, '自定义形象').click();
  await chooseAppearance(team, '配饰', '光环');
  await page.keyboard.press('Escape');
  assert.equal(
    await team.getByRole('img', { name: '个人助手', exact: true }).getAttribute('data-motif'),
    'halo'
  );
  assert.equal(await page.locator('form [data-motif]').count(), 0);
  await shortcut(page, '写封短笺');
  await page
    .getByRole('log')
    .locator('[data-motif=halo]:is([data-state=thinking], [data-state=streaming]) ' + glassAvatar)
    .waitFor();
  await button(page, '停止回复').click();
  await page
    .getByRole('log')
    .locator('[data-motif=halo][data-state=default] ' + glassAvatar)
    .waitFor();
  await page.goto('/docs/bot-avatar');
  const example = page.locator('[data-preview=BotAvatar] ' + glassAvatar);
  await button(page, '播放动效').waitFor();
  assert.match(await page.locator('pre code').innerText(), /xingLingBot/);
  await button(page, '休息').click();
  assert.equal(await example.getAttribute('data-state'), 'sleeping');
  await button(page, '唤醒').click();
  await button(page, '播放动效').click();
  const before = await example.evaluate((c) => c.toDataURL());
  await example.click();
  await page.waitForFunction(
    (previous) => document.querySelector('[data-preview=BotAvatar] canvas').toDataURL() !== previous,
    before
  );
});

test('XingLing keeps slow expression changes at high refresh rates', async () => {
  const { createXingLingScene } = await import(resolve(cwd, 'dist/engines/bot-avatars/xingLing.js'));
  const { restPose } = await import(resolve(cwd, 'dist/engines/bot-avatars/engine.js'));
  const rest = restPose('default');
  function waitAt(fps, speed) {
    let state = 'default';
    const scene = createXingLingScene(
      () => state,
      () => 'plain',
      () => 144
    );
    let pose = scene.pose(rest, 0, false);
    state = 'waiting';
    // Compare the same 300 ms of animation, including the slowest picker setting.
    for (let i = 0; i < Math.round((0.3 * fps) / speed); i++)
      pose = scene.pose(rest, speed / fps, false);
    return pose.roll;
  }
  const reference = waitAt(60, 1);
  assert.ok(reference > rest.roll + 0.1);
  for (const fps of [60, 120, 240]) {
    assert.ok(Math.abs(waitAt(fps, 0.15) - reference) < 1e-6, fps + ' Hz');
  }
});

test('XingLing states and orbital layers share one motion clock', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await open(page, 'bot-avatars?series=xingling');
  const controls = page.locator('[data-controls]');
  const avatar = stage(page).getByRole('img');
  const canvas = avatar.locator('canvas');
  const choose = (name) => button(controls, name).click();
  const snapshot = () => canvas.evaluate((c) => c.toDataURL());
  const first = await snapshot();
  const frames = new Set([first]);
  for (const [state, label] of [
    ['thinking', '思考'],
    ['tool', '调用工具'],
    ['waiting', '待确认'],
    ['streaming', '写回复'],
    ['listening', '聆听'],
    ['speaking', '说话']
  ]) {
    await choose(label);
    assert.equal(await avatar.getAttribute('data-state'), state);
    assert.equal(
      await avatar.evaluate(
        (el) => document.getElementById(el.getAttribute('aria-describedby'))?.textContent
      ),
      label
    );
    const code = await page.locator('pre code').first().innerText();
    assert.ok(code.includes('state="' + state + '"'));
    compile(code, { filename: 'XingLingState.svelte' });
    frames.add(await snapshot());
  }
  assert.equal(frames.size, 7, 'all activities should be distinguishable without motion or accessories');
  await choose('待机');
  assert.ok((await snapshot()) === first, 'no residual activity after reset to idle');
  const sample = () =>
    canvas.evaluate((c) => {
      const ctx = c.getContext('2d');
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
      // Sample in the renderer's 100-unit space, excluding eyes and shadow.
      let front = 0,
        back = 0,
        sides = 0,
        bright = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const x = ((((i / 4) % c.width) + 0.5) * 150) / c.width - 75;
        const y = ((Math.floor(i / 4 / c.width) + 0.5) * 150) / c.height - 85;
        const [r, g, b, a] = pixels.subarray(i, i + 4);
        if (Math.abs(x) < 9 && Math.abs(y) > 18 && Math.abs(y) < 29) {
          if (y > 0) front += r;
          else back += r;
        }
        if (Math.abs(x) > 51 && a > 50) {
          sides += a;
          if (r > 240 && g > 240 && b > 240 && a > 220) bright++;
        }
      }
      return { front, back, sides, bright };
    });
  const plain = await sample();
  await choose('光环');
  const halo = await sample();
  assert.ok(halo.sides > plain.sides && halo.front > plain.front, 'the near arc crosses the lower body');
  assert.equal(halo.back, plain.back, 'the body hides the far arc');
  assert.ok(halo.bright > 0, 'a luminous bead starts at the edge');
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await button(page, '播放动效').click();
  await page.clock.runFor(820);
  assert.equal((await sample()).bright, 0, 'the beads have moved away from the two ends');
  await page.clock.runFor(1200);
  assert.ok((await sample()).bright > 0, 'a bead returns to the other end');
  for (const label of ['光环', '量子', '纠缠', '叠加']) {
    await choose(label);
    await page.clock.runFor(40);
    const before = await sample();
    await page.clock.runFor(400);
    assert.notEqual((await sample()).sides, before.sides, label);
  }
  await choose('光环');
  await button(page, '暂停动效').click();
  const held = await snapshot();
  await controls.getByRole('slider', { name: '速度' }).press('End');
  await page.clock.runFor(1000);
  assert.ok(held === (await snapshot()), 'speed edits preserve a paused frame');
  await choose('待确认');
  const changed = await snapshot();
  assert.ok(held !== changed, 'a paused avatar still reflects a new state');
  await page.clock.runFor(480);
  assert.ok(changed === (await snapshot()));
  await button(page, '播放动效').click();
  await page.clock.runFor(480);
  assert.ok(changed !== (await snapshot()));
});

test('XingLing follows live Chat activity and voice interruptions', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce', viewport: { width: 375, height: 760 } });
  await monitorAudio(page);
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  const press = (name) => button(page, name).click();
  const advance = (ms) => page.clock.runFor(ms);
  const replies = page.locator('[data-answer] [data-motif]');
  const pose = async (name) => assert.equal(await replies.last().getAttribute('data-state'), name);
  await shortcut(page, '查看日历');
  await pose('thinking');
  await advance(520);
  await pose('waiting');
  assert.equal(await page.locator('[data-tool]').count(), 0);
  await press('仅允许这一次');
  await pose('tool');
  await advance(1150);
  await pose('streaming');
  await press('停止回复');
  await pose('default');
  await press('重新回复');
  await pose('thinking');
  await advance(520);
  await press('拒绝');
  await pose('default');
  await page.getByRole('textbox', { name: '消息' }).fill('写一封短笺');
  await press('发送消息');
  assert.equal(await replies.count(), 2);
  const old = replies.first().locator('canvas');
  const still = await old.evaluate((c) => c.toDataURL());
  await advance(630);
  await pose('streaming');
  assert.equal(await replies.first().getAttribute('data-state'), 'default');
  assert.ok(still === (await old.evaluate((c) => c.toDataURL())));
  await advance(10000);
  await pose('default');
  await page.goto('/chat?demo=voice');
  const panel = page.locator('[data-voice-mode]');
  const portrait = panel.locator('[data-motif=halo]');
  await panel.waitFor();
  const voice = async (value) => assert.equal(await portrait.getAttribute('data-state'), value);
  await voice('default');
  await press('语音示例');
  await voice('listening');
  const start = await portrait.boundingBox();
  await advance(1150);
  await voice('thinking');
  await advance(470);
  await voice('speaking');
  assert.equal(await replies.count(), 1);
  assert.ok(
    Math.abs((await portrait.boundingBox()).y - start.y) < 2,
    'the transcript does not displace the live portrait'
  );
  await press('打断');
  await voice('default');
  await press('语音示例');
  await advance(1150);
  await voice('thinking');
  await press('打断');
  await advance(5000);
  await voice('default');
  assert.equal(await replies.count(), 1);
  assert.equal(await page.evaluate(() => window.requests), 0);
  await press('结束对话');
  assert.equal(await panel.count(), 0);
  await pose('default');
});

test('stream effects animate only unseen graphemes and settle on interruption', async (t) => {
  const page = await visit(t, { reducedMotion: 'no-preference' });
  await page.goto(urls.consumer);
  const host = page.getByRole('region', { name: 'Arrivals' });
  const input = host.getByLabel('Text prefix');
  const text = host.locator('[aria-live=off]');
  const units = text.locator('.unit');
  const press = (name) => button(host, name).click();
  const update = async (value) => {
    await input.fill(value);
    assert.equal(await text.textContent(), value);
  };
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  assert.equal(await units.count(), 0);
  let value = 'abc';
  for (const [mode, name] of Object.entries({
    typewriter: null,
    fade: 'dissolve',
    scale: 'grow',
    rise: 'rise',
    wave: 'wave'
  })) {
    await host.getByLabel('Effect').selectOption(mode);
    assert.equal(await units.count(), 0);
    value += '天👩🏽‍💻空';
    await update(value);
    if (!name) {
      assert.equal(await units.count(), 0);
      continue;
    }
    assert.deepEqual(await units.allTextContents(), ['天', '👩🏽‍💻', '空']);
    const style = await units.evaluateAll((els) =>
      els.map((el) => [
        getComputedStyle(el).animationName,
        parseFloat(getComputedStyle(el).animationDelay)
      ])
    );
    assert.ok(
      style.every(([animation]) => animation.endsWith(name)),
      mode
    );
    assert.ok(style[2][1] > style[1][1] && style[1][1] > style[0][1]);
    const first = await units.first().elementHandle();
    value += '。';
    await update(value);
    assert.ok(await first.evaluate((el) => el.isConnected), 'old glyphs remain mounted');
  }
  await update('new');
  assert.equal(await units.count(), 0);
  await update('new👩');
  await update('new👩🏽‍💻');
  assert.deepEqual(await units.allTextContents(), ['👩🏽‍💻']);
  await update('new👩🏽‍💻\n <b>  plain </b>');
  assert.equal(await text.locator('b').count(), 0);
  await press('Freeze text motion');
  assert.equal(await units.count(), 0);
  await update('new👩🏽‍💻\n <b>  plain </b>z');
  await press('Freeze text motion');
  assert.equal(await units.count(), 0);
  await update('new👩🏽‍💻\n <b>  plain </b>z\u0301');
  assert.equal(await units.count(), 0, 'a combining mark stays with a settled glyph');
  await update('x');
  const long = 'x' + '山'.repeat(200);
  await update(long);
  assert.ok((await units.count()) <= 64);
  await press('Finish text');
  await page.clock.runFor(1250);
  assert.equal(await units.count(), 0);
  assert.equal(await text.textContent(), long);
  let prefix = long;
  for (const label of ['Stop text', 'Fail text']) {
    await press('Write text');
    prefix += 'end';
    await update(prefix);
    assert.ok(await units.count());
    await press(label);
    assert.equal(await units.count(), 0);
    assert.equal(await text.textContent(), prefix);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await press('Write text');
  await update(prefix + '!');
  assert.equal(await units.count(), 0);
});

test('stream choices play in chat and documentation without replaying actions', async (t) => {
  const page = await visit(t, { viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' });
  const ready = () => page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await page.goto('/docs/streaming-message');
  await ready();
  const stream = page.locator('[data-stream]');
  const text = stream.locator('[aria-live=off]');
  const modes = { typewriter: '打字机', fade: '淡入', scale: '缩放', rise: '上浮', wave: '波浪' };
  for (const [mode, label] of Object.entries(modes)) {
    await button(page, label).click();
    assert.equal(await stream.getAttribute('data-effect'), mode);
    await text.filter({ hasText: '清晨' }).waitFor();
    assert.equal(await text.locator('.unit').count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await button(page, '同屏对比').click();
  await text.last().filter({ hasText: '清晨' }).waitFor();
  assert.deepEqual(
    await stream.evaluateAll((els) => els.map((el) => el.dataset.effect)),
    Object.keys(modes)
  );
  await button(page, '停止').click();
  assert.equal(new Set(await text.allTextContents()).size, 1);
  await button(page, '单项预览').click();
  assert.equal(await stream.count(), 1);
  await page.goto('/chat?demo=stream&effect=wave');
  await ready();
  await stream.waitFor();
  const select = page.getByRole('combobox', { name: '文字动效' });
  assert.equal(await select.inputValue(), 'wave');
  assert.equal(await stream.getAttribute('data-effect'), 'wave');
  const first = await text.innerText();
  await select.selectOption('scale');
  assert.equal(await stream.getAttribute('data-effect'), 'scale');
  assert.ok((await text.innerText()).startsWith(first));
  await button(page, '停止回复').click();
  const partial = await text.innerText();
  await select.selectOption('rise');
  assert.equal(await text.innerText(), partial);
  assert.equal(await stream.getAttribute('data-stream'), 'stopped');
  assert.equal(await page.locator('[data-answer]').count(), 1);
  await button(page, '新对话').click();
  await button(page, '安排会议').click();
  const task = page.locator('[data-task]');
  await task.locator('[data-choice-request]').waitFor();
  await task.getByRole('button', { name: /下周二/ }).click();
  const draft = await task.locator('[data-action]').getAttribute('data-action');
  await select.selectOption('fade');
  assert.equal(await task.locator('[data-action]').getAttribute('data-action'), draft);
  assert.equal(await task.locator('[data-receipt], [data-phase=executing]').count(), 0);
  await button(page, '确认发送').click();
  await stream.waitFor();
  await select.selectOption('typewriter');
  assert.equal(await stream.getAttribute('data-effect'), 'typewriter');
  assert.equal(await task.locator('[data-receipt]').count(), 1);
  assert.equal(await task.locator('[data-receipt=success]').getAttribute('data-action-id'), draft);
});

test('paced stream uses elapsed frames, supports live speed and never adds a cursor', async (t) => {
  const page = await visit(t, { reducedMotion: 'no-preference' });
  await page.goto('/chat');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  const speed = page.getByRole('combobox', { name: '文字速度' });
  assert.deepEqual(await speed.locator('option').allTextContents(), [
    '0.5×',
    '0.75×',
    '1×',
    '1.25×',
    '1.5×',
    '2×'
  ]);
  await speed.selectOption('0.5');
  await shortcut(page, '写封短笺');
  await page.clock.runFor(490);
  const line = page.locator('[data-stream] [aria-live=off]');
  const lengths = [];
  for (let n = 0; n < 12; n++) {
    await page.clock.runFor(40);
    lengths.push((await line.textContent()).length);
  }
  assert.ok(lengths.at(-1) >= 7 && lengths.at(-1) <= 9, lengths.join(','));
  assert.ok(
    lengths.every((k, i) => !i || k - lengths[i - 1] <= 1),
    'no chunk-sized jumps at half speed'
  );
  const prefix = await line.textContent();
  const first = await line.locator('.unit').first().elementHandle();
  const duration = (el) => getComputedStyle(el).animationDuration;
  assert.equal(await first.evaluate(duration), '0.88s');
  await speed.selectOption('2');
  await page.clock.runFor(470);
  const fast = await line.textContent();
  assert.ok(
    fast.startsWith(prefix) && fast.length - prefix.length >= 28 && fast.length - prefix.length <= 32,
    fast
  );
  assert.ok(await first.evaluate((el) => el.isConnected));
  assert.equal(await first.evaluate(duration), '0.88s');
  assert.equal(await line.locator('.unit').last().evaluate(duration), '0.22s');
  assert.equal(await line.locator('i, [data-cursor], .cursor').count(), 0);
  await button(page, '停止回复').click();
  await page.clock.runFor(1100);
  assert.equal(await line.textContent(), fast);
  assert.equal(await line.locator('.unit').count(), 0);
});

test('personal series shares a single identity and preserves thinking per turn', async (t) => {
  const page = await visit(t, { viewport: { width: 320, height: 680 }, reducedMotion: 'reduce' });
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  const press = (name) => button(page, name).click();
  const input = page.getByLabel('消息', { exact: true });
  const level = page.locator('[data-thinking]');
  const chooseLevel = async (name) => {
    await level.click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
  };
  const portrait = page.getByRole('img', { name: '个人助手', exact: true });
  assert.equal(await portrait.count(), 1);
  assert.doesNotMatch(await page.locator('form').innerText(), /助手/);
  await input.fill('保留这一份内容');
  await press('自定义形象');
  await chooseAppearance(page, '配色', '鸢尾');
  const panel = page.locator('#appearance-picker');
  assert.equal(await panel.locator('select').count(), 0);
  assert.equal(
    await panel.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
    }),
    true
  );
  await chooseAppearance(page, '配饰', '纠缠');
  await page.keyboard.press('Escape');
  assert.equal(await portrait.getAttribute('data-tone'), 'iris');
  assert.equal(await portrait.getAttribute('data-motif'), 'entangled');
  assert.equal(await input.inputValue(), '保留这一份内容');
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  await chooseLevel('快速');
  await press('发送消息');
  await chooseLevel('深入');
  await page.clock.runFor(200);
  await page.locator('[data-effort=quick]').waitFor();
  await page.locator('[data-stream=streaming]').waitFor();
  await page.clock.runFor(1600);
  await input.fill('你好');
  await press('发送消息');
  await page.clock.runFor(800);
  assert.equal(await page.locator('[data-stream]').count(), 1);
  await page.getByText('正在深入思考…').waitFor();
  await page.clock.runFor(2000);
  assert.deepEqual(await page.locator('[data-effort]').allTextContents(), ['快速思考', '深入思考']);
  assert.equal(await page.locator('[data-answer] [data-motif=entangled][data-tone=iris]').count(), 2);
  await press('新对话');
  assert.equal(await level.getAttribute('data-thinking'), 'standard');
  assert.equal(await portrait.getAttribute('data-motif'), 'entangled');
  assert.ok(await page.locator('form').evaluate((el) => el.scrollWidth <= el.clientWidth));
  await press('历史对话');
  await press('保留这一份内容');
  assert.equal(await level.getAttribute('data-thinking'), 'deep');
});

test('dictation edits drafts while voice sessions exchange separate turns', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    window.sessions = [];
    window.utterances = [];
    window.SpeechSynthesisUtterance = class {
      constructor(text) {
        this.text = text;
      }
    };
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        getVoices: () => [
          { lang: 'zh-CN', localService: false },
          { lang: 'zh-CN', localService: true }
        ],
        speak: (utterance) => window.utterances.push(utterance),
        cancel: () => (window.utterances.at(-1).cancelled = true)
      }
    });
    window.SpeechRecognition = class Local {
      processLocally = false;
      start() {
        window.sessions.push(this);
      }
      stop() {
        this.onend();
      }
      abort() {
        this.closed = true;
      }
    };
  });
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  const press = (name) => button(page, name).click();
  const draft = page.getByRole('textbox', { name: '消息' });
  const sessions = () => page.evaluate(() => window.sessions.length);
  const emit = (text, finish = true) =>
    page.evaluate(
      ([text, finish]) => {
        const rec = window.sessions.at(-1);
        rec.onresult({ results: [[{ transcript: text }]] });
        if (finish) rec.onend();
      },
      [text, finish]
    );
  await draft.fill('原始草稿');
  await press('听写');
  assert.equal(await sessions(), 0);
  await press('开始听写');
  assert.deepEqual(await page.evaluate(() => window.sessions.map((s) => [s.lang, s.processLocally])), [
    ['zh-CN', true]
  ]);
  await emit('迟到', false);
  await press('取消听写');
  assert.ok(await page.evaluate(() => window.sessions[0].closed));
  await emit('不应写入');
  assert.equal(await draft.inputValue(), '原始草稿');
  await press('听写');
  await press('开始听写');
  await emit('听写片段', false);
  await press('完成听写');
  await press('插入草稿');
  assert.equal(await draft.inputValue(), '原始草稿听写片段');
  assert.equal(await page.getByRole('log').count(), 0);
  assert.equal(await button(page, '语音对话').count(), 0);
  await press('新对话');
  await draft.fill('   ');
  await press('语音对话');
  assert.equal(await sessions(), 2);
  await press('开始说话');
  await emit('不要回复');
  await press('打断');
  await press('语音示例');
  await page.locator('[data-voice-mode=speaking]').waitFor();
  await press('打断');
  assert.equal(await sessions(), 3);
  assert.equal(await page.locator('[data-answer]').count(), 1);
  await page
    .getByRole('log')
    .getByText(/星期八电台/)
    .waitFor();
  assert.equal(await page.evaluate(() => window.utterances.length), 0);
  await press('开始说话');
  await emit('你好');
  await page.locator('[data-voice-mode=speaking]').waitFor();
  assert.ok(await page.evaluate(() => window.utterances[0].voice.localService));
  assert.equal(await page.locator('[data-answer]').count(), 2);
  await press('结束对话');
  assert.ok(await page.evaluate(() => window.utterances[0].cancelled));
  assert.equal(await draft.inputValue(), '   ');
  await press('历史对话');
  await press('原始草稿听写片段');
  assert.equal(await draft.inputValue(), '原始草稿听写片段');
  await press('新对话');
  await press('语音对话');
  await press('开始说话');
  await press('新对话');
  assert.ok(await page.evaluate(() => window.sessions.at(-1).closed));
  await emit('迟到的语音回复');
  await page.evaluate(() => {
    window.SpeechRecognition = class {
      start() {
        throw new Error('must not call');
      }
    };
  });
  await press('听写');
  await press('开始听写');
  await page.getByText(/本机语音识别不可用/).waitFor();
  await press('听写示例');
  await press('插入草稿');
  assert.equal(await sessions(), 5);
  assert.equal(await draft.inputValue(), '帮我安排下周的设计评审。');
  assert.equal(await page.getByRole('log').count(), 0);
});

test('personal controls are reusable in the docs without microphone access', async (t) => {
  const page = await visit(t, { viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' });
  await monitorAudio(page);
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      constructor() {
        window.requests++;
      }
    };
  });
  const openDoc = async (slug) => {
    await page.goto('/docs/' + slug);
    await button(page, '播放动效').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), slug);
    assert.equal(await page.evaluate(() => window.requests), 0);
  };
  const preview = page.locator('[data-preview]');
  const press = (name) => button(preview, name).click();
  await openDoc('xing-ling-avatar');
  const design = page.locator('#design');
  assert.match(await design.innerText(), /轮廓/);
  assert.match(await design.innerText(), /双眼/);
  assert.equal(await preview.locator('select').count(), 0);
  assert.equal(await preview.getByRole('img').count(), 1);
  await chooseAppearance(preview, '配色', '鸢尾');
  await chooseAppearance(preview, '配饰', '纠缠');
  const avatar = preview.getByRole('img').first();
  assert.equal(await avatar.getAttribute('data-tone'), 'iris');
  assert.equal(await avatar.getAttribute('data-motif'), 'entangled');
  assert.equal(await avatar.getAttribute('aria-label'), '星灵 · 鸢尾 · 纠缠');
  for (const [tone, label] of Object.entries({
    mint: '薄荷',
    sky: '晴空',
    iris: '鸢尾',
    rose: '蔷薇',
    apricot: '杏橙'
  })) {
    await chooseAppearance(preview, '配色', label);
    assert.equal(await avatar.getAttribute('data-tone'), tone);
  }
  const frames = new Set();
  for (const [motif, label] of Object.entries({
    plain: '原形',
    halo: '光环',
    quantum: '量子',
    entangled: '纠缠',
    superposition: '叠加'
  })) {
    await chooseAppearance(preview, '配饰', label);
    assert.equal(await avatar.getAttribute('data-motif'), motif);
    assert.equal(await avatar.locator('canvas').count(), 1);
    frames.add(await avatar.locator('canvas').evaluate((canvas) => canvas.toDataURL()));
  }
  assert.equal(frames.size, 5, 'each accessory must render a different frame even when paused');
  await openDoc('xing-ling-picker');
  await chooseAppearance(preview, '配色', '晴空');
  await chooseAppearance(preview, '配饰', '光环');
  await preview.getByText('晴空 · 光环').waitFor();
  await openDoc('mint-avatar');
  assert.equal(new URL(page.url()).pathname, '/docs/xing-ling-avatar');
  await openDoc('mint-picker');
  assert.equal(new URL(page.url()).pathname, '/docs/xing-ling-picker');
  await openDoc('thinking-level');
  await preview.locator('[data-thinking]').click();
  await preview.getByRole('menuitemradio', { name: '深入' }).click();
  await preview.getByText('下一轮将使用深入思考').waitFor();
  await openDoc('dictation');
  await press('听写示例');
  await press('完成听写');
  await press('插入草稿');
  assert.match(await preview.getByLabel('消息', { exact: true }).inputValue(), /评审/);
  assert.equal(await page.evaluate(() => window.requests), 0);
  await openDoc('voice-mode');
  await press('语音示例');
  await press('打断');
  await press('结束对话');
  await press('重新进入语音对话');
  assert.equal(await page.evaluate(() => window.requests), 0);
  await openDoc('streaming-message');
  await preview.getByRole('combobox', { name: '文字速度' }).selectOption('0.75');
  await press('同屏对比');
  assert.equal(await preview.locator('[data-stream]').count(), 5);
});

test('personal preview composes parameters in one avatar and resets', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.goto('/docs?group=personal');
  await button(page, '播放动效').waitFor();
  const preview = page.locator('[data-preview]');
  const pick = page.getByLabel('演示组件', { exact: true });
  assert.equal(await pick.locator('option:checked').innerText(), '星灵系列 · XingLingAvatar');
  await preview.locator('[data-motif]').waitFor();
  assert.equal(await preview.count(), 1);
  await chooseAppearance(preview, '配色', '晴空');
  await chooseAppearance(preview, '配饰', '量子');
  await chooseAppearance(preview, '状态', '睡眠');
  const avatar = preview.locator('[data-motif=quantum][data-tone=sky]');
  await avatar.locator('canvas[data-state=sleeping]').waitFor();
  assert.equal(await preview.locator('canvas').count(), 1);
  await button(page, '重置演示').click();
  await preview.locator('[data-motif=plain][data-tone=mint]').waitFor();
  assert.equal(await pick.locator('option').count(), 2);
  for (const name of ['xing-ling-picker', 'xing-ling-avatar']) {
    await pick.selectOption(name);
    await page
      .locator('a[href="/docs/' + name + '"]')
      .filter({ hasText: '组件用法' })
      .waitFor();
    await preview.locator('.frame > *').first().waitFor({ state: 'attached' });
    assert.equal(await preview.count(), 1);
  }
  await page.getByRole('link', { name: '组件用法' }).click();
  await page.getByRole('link', { name: /Bot avatars · 星灵系列/ }).click();
  await stage(page).locator('[data-motif=plain]').waitFor();
  const controls = page.locator('[data-controls]');
  const code = page.locator('pre code').first();
  const first = await code.innerText();
  await chooseAppearance(controls, '配色', '蔷薇');
  await chooseAppearance(controls, '配饰', '叠加');
  await chooseAppearance(controls, '状态', '工作');
  const size = button(controls, '96 px');
  await size.focus();
  await size.press('Space');
  assert.equal(await size.getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('#design').innerText(), /叠加.*半透明/);
  assert.equal(await controls.locator('select').count(), 0);
  await controls.getByRole('slider', { name: '速度' }).press('End');
  const combined = stage(page).locator('[data-motif=superposition][data-tone=rose]');
  await combined.locator('canvas[data-state=working]').waitFor();
  assert.equal(await combined.evaluate((e) => e.style.width), '96px');
  assert.equal(await combined.evaluate((e) => e.style.getPropertyValue('--pace')), '2.5');
  assert.match(
    await code.innerText(),
    /tone="rose" motif="superposition"\s+size=\{96\} state="working" speed=\{2.5\}/
  );
  assert.match(await code.innerText(), /import \{ XingLingAvatar \} from 'aui'/);
  compile(await code.innerText(), { filename: 'XingLingCombination.svelte' });
  async function parameterNames() {
    const range = controls.getByRole('slider', { name: '速度' });
    const group = (name) => controls.getByRole('group', { name, exact: true }).locator('button');
    return {
      sizes: (await group('头像尺寸').allTextContents()).map((value) => value.trim()),
      poses: (await group('状态').allTextContents()).map((value) => value.trim()),
      range: await range.evaluate((input) => [input.min, input.max, input.step])
    };
  }
  const parameters = await parameterNames();
  assert.deepEqual(parameters.sizes, ['32 px', '64 px', '96 px', '144 px']);
  const commonPoses = ['待机', '工作', '睡眠'];
  assert.deepEqual(parameters.poses, [
    ...commonPoses,
    '思考',
    '调用工具',
    '待确认',
    '聆听',
    '说话',
    '写回复'
  ]);
  await button(page, '经典').click();
  assert.deepEqual(await parameterNames(), { ...parameters, poses: commonPoses });
  await button(page, '组合').click();
  assert.equal(await stage(page).locator('canvas').count(), 4);
  await button(page, '星灵系列').click();
  await page.waitForURL('**/bot-avatars?series=xingling');
  assert.equal(await combined.count(), 1);
  await button(page, '重置参数').click();
  assert.equal(await code.innerText(), first);
  await button(page, '经典').click();
  await page.waitForURL('**/bot-avatars');
  await button(page, '重置参数').click();
  await page.waitForURL('**/bot-avatars?series=xingling');
  await stage(page).locator('[data-motif=plain][data-tone=mint]').waitFor();
  assert.equal(await code.innerText(), first);
  await page.goto('/bot-avatars?series=mint');
  await page.waitForURL('**/bot-avatars?series=xingling');
  await stage(page).locator('[data-motif=plain]').waitFor();
  await page.setViewportSize({ width: 320, height: 700 });
  await chooseAppearance(controls, '配饰', '光环');
  await chooseAppearance(controls, '状态', '调用工具');
  const star = await stage(page).locator('[data-motif=halo][data-state=tool]').boundingBox();
  assert.ok(
    star.y > 0 && star.y + star.height < 700,
    'keep the live preview visible above mobile controls'
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('chat sky follows the avatar and pauses outside the welcome state', async (t) => {
  const page = await visit(t, { viewport: { width: 375, height: 720 }, reducedMotion: 'reduce' });
  await page.goto('/chat');
  const sky = page.locator('[data-sky]');
  await button(page, '播放动效').waitFor();
  const animations = () =>
    sky.evaluate((e) => e.getAnimations({ subtree: true }).map((a) => a.playState));
  const paused = await animations();
  assert.ok(paused.length > 1 && paused.every((x) => x === 'paused'));
  assert.equal(await sky.evaluate((e) => getComputedStyle(e).pointerEvents), 'none');
  await button(page, '播放动效').click();
  await page.waitForFunction(() =>
    document
      .querySelector('[data-sky]')
      .getAnimations({ subtree: true })
      .every((a) => a.playState === 'running' && a.currentTime > 0)
  );
  const color = () => sky.evaluate((e) => getComputedStyle(e).color);
  const mint = await color();
  await button(page, '自定义形象').click();
  await chooseAppearance(page, '配色', '蔷薇');
  await page.keyboard.press('Escape');
  const rose = await color();
  assert.notEqual(mint, rose);
  assert.equal(await sky.getAttribute('data-sky'), 'rose');
  await button(page, '切换到浅色').click();
  assert.notEqual(await color(), rose);
  await button(page, '暂停动效').click();
  assert.ok((await animations()).every((x) => x === 'paused'));
  await button(page, '语音对话').click();
  await page.locator('[data-voice-mode]').waitFor();
  assert.equal(await sky.count(), 0);
  await button(page, '结束对话').click();
  await sky.waitFor();
  await shortcut(page, '写封短笺');
  assert.equal(await sky.count(), 0);
  await button(page, '新对话').click();
  await sky.waitFor();
  assert.equal(await sky.getAttribute('data-sky'), 'rose');
});

test('composer follows content and keeps effort beside send', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  const form = page.getByRole('form', { name: '聊天输入' });
  const input = form.getByRole('textbox');
  const layout = async (expanded) => {
    await page.locator(`[data-composer][data-expanded="${expanded}"]`).waitFor();
    const [box, add, text, level, mic, action] = await Promise.all(
      [
        form,
        button(form, '添加附件'),
        input,
        form.locator('[data-thinking]'),
        button(form, '听写'),
        form.getByRole('button', { name: /语音对话|发送消息/ })
      ].map((el) => el.boundingBox())
    );
    assert.ok(add.x < level.x && level.x + level.width <= mic.x && mic.x + mic.width <= action.x);
    const right = box.x + box.width - action.x - action.width;
    assert.ok(right >= 0 && right < 16);
    for (const item of [add, level, mic, action]) {
      assert.ok(Math.abs(item.y + item.height / 2 - action.y - action.height / 2) < 1);
      const bottom = box.y + box.height - item.y - item.height;
      assert.ok(bottom >= 0 && bottom < 16);
    }
    if (expanded) {
      assert.ok(text.y + text.height <= level.y && text.width > box.width * 0.8);
    } else {
      assert.ok(add.x + add.width <= text.x && text.x + text.width <= level.x);
      assert.ok(box.height <= 60 && text.height <= 28);
    }
    return box.height;
  };
  const empty = await layout(false);
  await input.focus();
  assert.equal(await layout(false), empty);
  await form.locator('[data-thinking]').click();
  await page.getByRole('menuitemradio', { name: '深入' }).click();
  await input.fill('今天下午');
  assert.equal(await layout(false), empty);
  await input.press('Shift+Enter');
  const two = await layout(true);
  assert.ok(two > empty);
  await input.press('Shift+Enter');
  assert.ok((await layout(true)) > two);
  assert.equal(await input.inputValue(), '今天下午\n\n');

  // Changing glyph width or available space can change the layout at the same character count.
  await input.fill('W'.repeat(48));
  await layout(true);
  await input.fill('i'.repeat(48));
  assert.equal(await layout(false), empty);
  const draft = '明天上午有哪些空闲时段？';
  await input.fill(draft);
  await page.setViewportSize({ width: 320, height: 680 });
  await layout(true);
  await page.setViewportSize({ width: 980, height: 740 });
  assert.equal(await layout(false), empty);
  assert.ok(await input.evaluate((el) => el === document.activeElement));
  assert.equal(await input.inputValue(), draft);

  await page.locator('input[type=file]').setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  const image = form.getByRole('img', { name: '本地图片' });
  await image.waitFor();
  const photo = await image.boundingBox();
  assert.ok((await layout(true)) >= empty + photo.height);
  assert.ok(photo.y + photo.height <= (await input.boundingBox()).y);
  await button(form, '移除附件').click();
  assert.equal(await layout(false), empty);
  assert.equal(await input.inputValue(), draft);

  await page.setViewportSize({ width: 390, height: 455 });
  await input.fill(draft.repeat(80));
  const tall = await layout(true);
  await input.fill(draft.repeat(120));
  assert.equal(await layout(true), tall);
  assert.ok(await input.evaluate((el) => el.scrollHeight > el.clientHeight));
  await page.locator('input[type=file]').setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await image.waitFor();
  await layout(true);
  const submit = await button(form, '发送消息').boundingBox();
  const main = await page.getByRole('main').boundingBox();
  assert.ok(submit.y + submit.height <= main.y + main.height);
  await button(form, '移除附件').click();
  await input.fill('');
  await layout(false);
  await button(form, '思考程度，深入').waitFor();
  await button(form, '语音对话').waitFor();
});

test('composer moves the live editor and attachment space continuously', async (t) => {
  const page = await visit(t, { viewport: { width: 360, height: 680 }, reducedMotion: 'no-preference' });
  await page.goto('/chat');
  // SSR draws the toolbar before the composer and portrait have mounted.
  await page.locator('header button[aria-label="暂停动效"]:enabled').waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const composer = page.locator('[data-composer]').first();
  const editor = composer.getByRole('textbox');

  // Start before the real keyboard or file event. Sampling just the final
  // geometry would miss a jump on the first frame followed by a small easing.
  const trace = async (change) => {
    const stop = await composer.evaluateHandle((form) => {
      const input = form.querySelector('textarea');
      const action = form.querySelector('[data-thinking]');
      const read = () => {
        const box = form.getBoundingClientRect();
        const text = input.getBoundingClientRect();
        return {
          height: box.height,
          x: text.x,
          y: text.y,
          toolbar: action.getBoundingClientRect().y,
          inertPreview: !!form.querySelector('[inert] [aria-label="移除附件"]'),
          voice: !!form.querySelector('[aria-label="语音对话"]')
        };
      };
      const frames = [];
      let id;
      const capture = () => {
        frames.push(read());
        id = requestAnimationFrame(capture);
      };
      capture();
      return async () => {
        // Include the sizing pass for the new line, then settle any retargeted transitions.
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        await Promise.allSettled(form.getAnimations({ subtree: true }).map((a) => a.finished));
        cancelAnimationFrame(id);
        frames.push(read());
        return { frames, focused: document.activeElement === input };
      };
    });
    await change();
    const { frames, focused } = await stop.evaluate((finish) => finish());
    await stop.dispose();
    assert.ok(focused);
    const start = frames[0];
    const end = frames.at(-1);
    for (const key of ['height', 'x', 'toolbar']) {
      const low = Math.min(start[key], end[key]);
      const high = Math.max(start[key], end[key]);
      assert.ok(
        frames.some((f) => f[key] > low + 1 && f[key] < high - 1),
        key + ' snapped'
      );
    }
    // On short screens the greeting and shortcut rows also give up space.
    assert.ok(
      frames.every((f) => f.y >= Math.min(start.y, end.y) - 3 && f.y <= Math.max(start.y, end.y) + 3)
    );
    return frames;
  };
  await editor.fill('明天见');
  const opening = await trace(() => editor.press('Shift+Enter'));
  assert.ok(opening.at(-1).height > opening[0].height);
  assert.equal(await editor.evaluate((el) => el.selectionStart), 4);
  const closing = await trace(() => editor.press('Backspace'));
  assert.equal(closing.at(-1).height, opening[0].height);
  assert.equal(await editor.inputValue(), '明天见');
  await editor.fill('');
  const attached = await trace(() =>
    page.locator('input[type=file]').setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'))
  );
  assert.ok(attached.at(-1).height > opening.at(-1).height);
  const removed = await trace(() => button(composer, '移除附件').click());
  assert.ok(removed.some((f) => f.inertPreview && f.voice));
  assert.equal(removed.at(-1).height, opening[0].height);

  await open(page, 'agent-input');
  await editor.fill('草稿');
  // Reverse while in flight. The next transition must start at the displayed position.
  const reversal = await editor.evaluate(async (el) => {
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const left = () => el.getBoundingClientRect().left;
    const start = left();
    const edit = (text) => {
      el.value = text;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    edit('草稿\n第二行');
    for (let n = 0; n < 20 && left() > start - 5; n++) await frame();
    const before = left();
    edit('草稿');
    await Promise.resolve();
    const after = left();
    await frame();
    await Promise.allSettled(el.getAnimations().map((a) => a.finished));
    return [start, before, after, left()];
  });
  assert.ok(reversal[1] < reversal[0] - 3);
  assert.ok(Math.abs(reversal[1] - reversal[2]) < 1);
  assert.equal(reversal[3], reversal[0]);
  assert.equal(await editor.inputValue(), '草稿');
});

test('composer previews move by file and stay reachable on narrow screens', async (t) => {
  const page = await visit(t, { reducedMotion: 'no-preference' });
  await open(page, 'agent-input?component=chat-composer&preset=attachments');
  const form = stage(page).locator('[data-composer]');
  const picker = form.locator('input[type=file]');
  const strip = form.getByRole('list', { name: '已添加的附件' });
  const draft = form.getByRole('textbox');
  // Wait for the gallery's entrance before measuring the live editor.
  await stage(page)
    .locator('[data-variant]')
    .evaluate(async (el) => {
      await Promise.all(el.getAnimations().map((a) => a.finished));
    });
  await draft.fill('保留草稿');
  const editor = await draft.elementHandle();
  const start = await draft.boundingBox();
  const file = (name) => ({ name, mimeType: 'text/plain', buffer: Buffer.from('example') });
  await picker.setInputFiles([file('a.md'), file('b.md')]);
  const added = strip.locator('[data-file="a.md"]');
  await added.waitFor();
  await strip.evaluate(async (el) =>
    Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))
  );
  assert.deepEqual(await draft.boundingBox(), start);
  const motion = await strip.evaluate(async (list) => {
    const [, removed, next] = list.children;
    const x = () => next.getBoundingClientRect().left;
    const start = x();
    removed.querySelector('button[aria-label^="移除附件"]').click();
    const frames = [];
    do {
      await new Promise(requestAnimationFrame);
      frames.push({ x: x(), leaving: removed.isConnected && removed.inert });
    } while (
      (list.getAnimations({ subtree: true }).length || removed.isConnected) &&
      frames.length < 60
    );
    return { start, frames, end: x(), same: list.children[1] === next };
  });
  assert.ok(motion.same && motion.end < motion.start);
  assert.ok(motion.frames.some((f) => f.leaving));
  assert.ok(motion.frames.some((f) => f.x > motion.end && f.x < motion.start));
  assert.ok(await editor.evaluate((el) => el === document.activeElement));
  assert.deepEqual(await draft.boundingBox(), start);
  await button(page, '暂停动效').click();
  await page.setViewportSize({ width: 360, height: 720 });
  const longName = '访谈大纲和下一轮产品设计评审记录'.repeat(4) + '.md';
  await picker.setInputFiles([file('a.md'), file(longName)]);
  const last = strip.locator('li').last();
  await button(form, '向前浏览附件').waitFor();
  assert.ok(
    await last.evaluate((el) => {
      const box = el.firstElementChild.getBoundingClientRect();
      const remove = el.querySelector('button[aria-label^="移除附件"]').getBoundingClientRect();
      const view = el.parentElement.parentElement.getBoundingClientRect();
      return (
        box.left >= view.left &&
        remove.right <= view.right + 1 &&
        Math.abs(remove.right - box.right) < 12
      );
    })
  );
  assert.ok(
    await form.evaluate(
      (el) => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth
    )
  );
  await last.getByRole('button', { name: /^移除附件/ }).click();
  assert.equal(await strip.evaluate((el) => el.getAnimations({ subtree: true }).length), 0);
  await button(form, '向前浏览附件').click();
  await button(form, '向后浏览附件').click();
  await button(form, '移除附件 4 a.md').click();
  assert.equal(await draft.inputValue(), '保留草稿');
  await draft.press('Enter');
  const status = stage(page).getByRole('status');
  await status.waitFor();
  assert.equal(await status.locator('p').innerText(), '项目计划.md\na.md\nb.md\n保留草稿');
  await page.goto('/docs/chat-composer');
  await page.getByRole('table', { name: '组件属性' }).getByText('files', { exact: true }).waitFor();
  assert.match(await page.locator('#usage pre code').innerText(), /bind:files/);
});

test('composer swaps voice and send and supports keyboard effort selection', async (t) => {
  const page = await visit(t, { viewport: { width: 320, height: 680 }, reducedMotion: 'reduce' });
  await page.goto('/chat');
  await button(page, '播放动效').waitFor();
  const input = page.getByLabel('消息', { exact: true });
  const mic = button(page, '听写');
  const voice = button(page, '语音对话');
  const send = button(page, '发送消息');
  const level = page.locator('[data-thinking]');
  const controls = async (spoken) => {
    const current = spoken ? voice : send;
    assert.equal(await (spoken ? send : voice).count(), 0);
    await current.waitFor();
    for (const control of [current, mic]) {
      assert.equal(await control.innerText(), '');
      assert.equal(await control.locator('svg').count(), 1);
    }
    return current.boundingBox();
  };
  const initial = await controls(true);
  // Native toggle is queued. Check the synchronous first layout, then the final
  // visible popover, so a one-frame jump to the viewport origin is observable.
  for (const trigger of [button(page, '更多提问'), level]) {
    const positioned = await trigger.evaluate((el) => {
      const popup = el.popoverTargetElement;
      el.click();
      const rect = popup.getBoundingClientRect();
      return (
        popup.matches(':popover-open') &&
        (getComputedStyle(popup).visibility === 'hidden' || (rect.left >= 7 && rect.top >= 7))
      );
    });
    assert.ok(positioned);
    const visible = page.locator('[popover]:popover-open');
    await visible.waitFor();
    assert.ok(
      await visible.evaluate((menu) => {
        const box = menu.getBoundingClientRect();
        return (
          box.left >= 7 && box.top >= 7 && box.right <= innerWidth - 7 && box.bottom <= innerHeight - 7
        );
      })
    );
    await page.keyboard.press('Escape');
    await visible.waitFor({ state: 'hidden' });
  }
  await level.focus();
  await page.keyboard.press('ArrowDown');
  await page.getByRole('menuitemradio', { name: '标准', checked: true }).waitFor();
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-checked') === 'true');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  assert.equal(await level.getAttribute('data-thinking'), 'quick');
  assert.ok(await level.evaluate((e) => document.activeElement === e));
  await level.click();
  await page.getByRole('menu', { name: '思考程度' }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await level.getAttribute('data-thinking'), 'quick');
  await input.fill('第一句话');
  assert.deepEqual(await controls(false), initial);
  await input.fill('  ');
  await controls(true);
  await page.locator('input[type=file]').setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await controls(false);
  await button(page, '移除附件').click();
  await controls(true);
  await mic.click();
  await button(page, '听写示例').click();
  await button(page, '完成听写').click();
  await button(page, '插入草稿').click();
  await controls(false);
  assert.equal(await page.getByRole('log').count(), 0);
  await input.fill('测试回复');
  await send.click();
  await button(page, '停止回复').waitFor();
  assert.equal(await voice.count(), 0);
  assert.equal(await send.count(), 0);
  await input.fill('下一条');
  await button(page, '停止回复').click();
  await controls(false);
  await input.clear();
  await controls(true);
});

test('library index and examples share one navigable catalog', async (t) => {
  const page = await visit(t, { reducedMotion: 'reduce' });
  const nav = page.getByRole('navigation', { name: '主导航' });
  const cards = page.locator('a[data-component]');
  const index = () =>
    cards.evaluateAll((nodes) => nodes.map((a) => [a.dataset.component, a.getAttribute('href')]));
  const menu = () => nav.locator('a').evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')));
  const ready = () => page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  await page.goto('/');
  await ready();
  const pages = ['/', '/docs', '/guide', '/examples', '/chat'];
  assert.deepEqual(await menu(), pages);
  const { families } = await import(resolve(cwd, 'src/routes/catalog.ts'));
  const { components, relatedComponents } = await import(resolve(cwd, 'src/routes/docs/registry.ts'));
  const gallery = await page
    .locator('a[data-card]')
    .evaluateAll((nodes) => nodes.map((a) => a.dataset.card));
  assert.deepEqual(
    gallery,
    families.map((f) => f.slug)
  );
  assert.equal(new Set(gallery).size, gallery.length);
  assert.equal(await cards.count(), 0);
  const covered = gallery.flatMap((slug) => relatedComponents(slug).map((c) => c.name));
  assert.deepEqual(covered.sort(), components.map((c) => c.name).sort());
  const names = components.map((c) => [c.name, '/docs/' + c.slug]);
  await nav.getByRole('link', { name: '使用文档' }).click();
  await page.waitForURL('**/docs');
  assert.deepEqual(await index(), names);
  assert.equal(new Set(names.map(([, url]) => url)).size, names.length);
  assert.ok(names.some(([name]) => name === 'XingLingAvatar'));
  const groups = page.locator('main section h2 a[href*="group="]');
  const categories = await groups.evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')));
  assert.equal(new Set(categories).size, categories.length);
  assert.deepEqual(categories, [...new Set(components.map((c) => '/docs?group=' + c.group))]);
  await page.locator('section h2 a[href="/docs?group=showcase"]').click();
  await page.getByRole('heading', { level: 1, name: '示例组件' }).waitFor();
  assert.deepEqual(
    await index(),
    names.filter(([name]) => name.endsWith('Demo'))
  );
  await nav.getByRole('link', { name: '交互示例' }).click();
  await page.getByRole('heading', { name: '交互示例', level: 1 }).waitFor();
  assert.deepEqual(await menu(), pages);
  await page.locator('[data-scene=meeting]').waitFor();
  await nav.getByRole('link', { name: '组件库', exact: true }).click();
  await page.getByRole('searchbox').fill('SourceList');
  assert.equal(
    await page.locator('a[data-card]').getAttribute('href'),
    '/agent-messages?component=source-list'
  );
  for (const query of ['XingLingAvatar', '星灵系列']) {
    await page.getByRole('searchbox').fill(query);
    assert.equal(
      await page.locator('a[data-card]').getAttribute('href'),
      '/bot-avatars?series=xingling'
    );
  }
  await page.locator('a[data-card=bot-avatars]').click();
  const related = page.getByRole('navigation', { name: '使用文档' });
  await related.getByRole('link', { name: 'XingLingAvatar', exact: true }).click();
  await page.getByRole('heading', { name: 'XingLingAvatar', level: 1 }).waitFor();
  assert.deepEqual(await menu(), pages);
  const examples = page.getByRole('navigation', { name: '相关示例' });
  await examples.getByRole('link', { name: /星灵系列/ }).click();
  await stage(page).locator('[data-motif]').waitFor();
  await page.setViewportSize({ width: 320, height: 724 });
  await nav.getByRole('link', { name: '使用指南' }).click();
  const pkg = JSON.parse(readFileSync(resolve(cwd, 'package.json'), 'utf8'));
  await page.getByRole('heading', { name: '快速开始', level: 1 }).waitFor();
  assert.deepEqual(await menu(), pages);
  assert.equal(
    await page.locator('pre code').first().innerText(),
    'pnpm add ./' + pkg.name + '-' + pkg.version + '.tgz'
  );
  assert.ok((await page.locator('main').innerText()).includes(pkg.peerDependencies.svelte));
  compile(await page.locator('pre code').nth(2).innerText(), { filename: 'App.svelte' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('agent families configure live components and matching examples', async (t) => {
  const page = await visit(t, {
    viewport: { width: 375, height: 810 },
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write']
  });
  const { agentCatalog } = await import(resolve(cwd, 'src/routes/catalog.ts'));
  const { agentVariants } = await import(resolve(cwd, 'src/routes/docs/registry.ts'));
  const code = page.locator('.code-panel pre code');
  const controls = page.locator('[data-controls]');
  let sharedStream;
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.addInitScript(() => {
    window.requests = 0;
    navigator.mediaDevices.getUserMedia = async () => {
      window.requests++;
      throw new Error('Unexpected device access');
    };
  });
  await page.goto('/');
  await button(page, '播放动效').waitFor();
  await button(page, 'Agent 交互').click();
  for (const family of agentCatalog) {
    await page.locator('a[data-card="' + family.slug + '"]').click();
    const docs = agentVariants(family.slug);
    const choices = controls.locator('[data-key=component] button');
    await choices.first().waitFor();
    await stage(page)
      .locator('[data-variant="' + family.featured + '"]')
      .waitFor();
    assert.deepEqual(
      (await choices.allTextContents()).map((label) => label.trim()),
      docs.map((c) => c.label)
    );
    for (const doc of docs) {
      await button(controls, doc.label).click();
      const live = stage(page).locator('[data-variant="' + doc.name + '"]');
      await live.waitFor();
      const initial = await code.innerText();
      assert.ok(initial.includes(doc.name), doc.name);
      assert.match(initial, /\$props\(\)/);
      assert.match(initial, /initial\s*=\s*'\w+'/);
      compile(initial, { filename: doc.name + '.svelte' });
      const other = controls.locator('[data-key=initial] button[aria-pressed=false]').first();
      const contentBefore = await live.innerHTML();
      await other.click();
      const changed = await code.innerText();
      assert.notEqual(changed, initial, doc.name);
      assert.notEqual(await live.innerHTML(), contentBefore, doc.name);
      compile(changed, { filename: doc.name + '.svelte' });
      assert.ok(await fit(), doc.name);
      assert.equal(await live.evaluate((el) => getComputedStyle(el).animationName), 'none');
      const presets = controls.locator('[data-key=initial] button');
      const seenPresets = new Set([initial, changed]);
      for (const preset of (await presets.all()).slice(2)) {
        await preset.click();
        assert.equal(await preset.getAttribute('aria-pressed'), 'true');
        const configured = await code.innerText();
        compile(configured, { filename: doc.name + '.svelte' });
        seenPresets.add(configured);
        const state = new URL(page.url()).searchParams.get('preset');
        assert.ok(state && configured.includes("initial = '" + state + "'"), doc.name);
        assert.ok(await fit(), doc.name);
      }
      assert.equal(seenPresets.size, await presets.count(), doc.name);
      if (doc.name === 'StreamingMessage') {
        await button(controls, '波浪').click();
        await live.locator('[data-effect=wave]').waitFor();
        const text = live.locator('[aria-live=off]');
        await text.filter({ hasText: '清晨' }).waitFor();
        const seen = await text.innerText();
        await button(controls, '2×').click();
        assert.ok((await text.innerText()).startsWith(seen));
        assert.match(await code.innerText(), /rate\s*=\s*2/);
        const preset = new URL(page.url());
        assert.equal(preset.searchParams.get('speed'), '2');
        assert.equal(preset.searchParams.get('preset'), 'wave');
        const shared = await code.innerText();
        sharedStream = { url: page.url(), code: shared };
        const target = await page.request.get(page.url());
        assert.equal(target.status(), 200);
        assert.match(await target.text(), /data-effect="wave"/);
        assert.equal(await code.innerText(), shared);
      }
      await button(page, '重置参数').click();
      assert.equal(await code.innerText(), initial);
      assert.equal(await controls.locator('a').getAttribute('href'), '/docs/' + doc.slug);
      assert.ok(await fit(), doc.name);
    }
    assert.equal(await page.evaluate(() => window.requests), 0);
    await button(page, '复制代码').click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await code.innerText());
    await controls.locator('a').click();
    await page.getByRole('heading', { name: docs.at(-1).name, exact: true, level: 1 }).waitFor();
    const back = page.getByRole('navigation', { name: '相关示例' }).locator('a').first();
    assert.equal(await back.getAttribute('href'), '/' + family.slug + '?component=' + docs.at(-1).slug);
    await back.click();
    await stage(page)
      .locator('[data-variant="' + docs.at(-1).name + '"]')
      .waitFor();
    await page.getByRole('link', { name: '返回组件库' }).click();
    await page.locator('a[data-card]').first().waitFor();
    assert.equal(await page.locator('a[data-card]').count(), agentCatalog.length);
  }
  // A fresh visit must restore both controls and the exact source, independent of gallery state.
  assert.ok(sharedStream);
  await page.goto(sharedStream.url);
  await button(page, '播放动效').waitFor();
  await stage(page).locator('[data-effect=wave]').waitFor();
  assert.equal(await button(controls, '2×').getAttribute('aria-pressed'), 'true');
  assert.equal(await code.innerText(), sharedStream.code);
  await button(page, '重置参数').click();
  const reset = new URL(page.url());
  assert.equal(reset.searchParams.has('preset'), false);
  assert.equal(reset.searchParams.has('speed'), false);
  assert.equal(await button(controls, '1×').getAttribute('aria-pressed'), 'true');
});

test('combined interactions and chat reuse agent results', async (t) => {
  const page = await visit(t, { viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' });
  await page.goto('/examples?demo=meeting&delivery=delayed');
  const demo = page.locator('[data-scene]');
  await demo.locator('[data-choice-request]').waitFor();
  await demo.getByRole('button', { name: /下周三/ }).click();
  assert.equal(await demo.getByRole('checkbox').count(), 0);
  await button(demo, '确认发送').click();
  const receipt = demo.locator('[data-receipt=unknown]');
  const action = await receipt.getAttribute('data-action-id');
  await button(demo, '核对结果').click();
  assert.equal(await demo.locator('[data-receipt=success]').getAttribute('data-action-id'), action);
  await button(page, '重新开始').click();
  await demo.locator('[data-task]').waitFor();
  assert.equal(await demo.locator('[data-receipt]').count(), 0);
  const switchTo = (name) =>
    page.getByRole('navigation', { name: '选择场景' }).getByRole('link', { name }).click();
  await switchTo('日历授权');
  await button(demo, '拒绝').click();
  await demo.locator('[data-tool=denied]').waitFor();
  await switchTo('检索组件');
  const parts = page.getByRole('navigation', { name: '用到的组件' });
  assert.equal(
    await parts.getByRole('link', { name: '引用来源' }).getAttribute('href'),
    '/agent-messages?component=source-list&preset=compact'
  );
  assert.equal(
    await parts.getByRole('link', { name: '工具调用' }).getAttribute('href'),
    '/agent-progress?component=tool-call&preset=success'
  );
  await demo.locator('[data-sources] a[href="/docs/voice-ring"]').waitFor();
  assert.equal(await demo.locator('[data-tool=success]').evaluate((el) => el.open), false);
  await demo.locator('[data-tool=success] summary').click();
  assert.match(await demo.locator('[data-tool=success]').innerText(), /匹配到 \d+ 个组件/);
  assert.equal(await demo.locator('[data-sources] a[href="/docs/voice-ring"]').innerText(), 'VoiceRing');
  assert.equal(await demo.locator('[data-task]').count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await switchTo('流式写作');
  await demo.locator('[data-stream=streaming]').waitFor();
  await page.getByRole('link', { name: '在 Chat 中体验' }).click();
  await page.getByRole('log').locator('[data-stream=streaming]').waitFor();
  await page.goto('/chat?demo=tools');
  await page.locator('[data-sources] a[href="/docs/voice-beam"]').waitFor();
  assert.equal(await page.locator('[data-tool=success]').evaluate((el) => el.open), false);
  await page.goto('/chat');
  await shortcut(page, '编写代码');
  await button(page, '发送消息').click();
  await page.getByRole('log').locator('[data-code-result] code').waitFor();
  await page.goto(urls.consumer);
  const host = page.getByRole('region', { name: 'Results' });
  assert.equal(await host.getByRole('link').count(), 1);
  await host.getByRole('button', { name: /另外 3 条/ }).press('Enter');
  assert.equal(await host.getByRole('link').count(), 2);
  assert.equal(await host.locator('li').count(), 4);
  assert.equal(
    await host
      .locator('li')
      .last()
      .evaluate((el) => getComputedStyle(el).animationName),
    'none'
  );
  await button(host, '收起来源').click();
  assert.equal(await host.getByRole('link').count(), 1);
  assert.equal(await host.locator('pre').textContent(), '<b>Hello</b>\nSecond line');
  assert.equal(await host.locator('pre b').count(), 0);
  await button(host, '自动换行').press('Enter');
  assert.equal(await host.locator('pre').evaluate((el) => getComputedStyle(el).whiteSpace), 'pre-wrap');
});

test('agent catalog follows conversation roles and composer intent', async (t) => {
  const page = await visit(t, { viewport: { width: 355, height: 768 }, reducedMotion: 'reduce' });
  const { agentCatalog } = await import(resolve(cwd, 'src/routes/catalog.ts'));
  const { components, agentVariants } = await import(resolve(cwd, 'src/routes/docs/registry.ts'));
  assert.deepEqual(
    agentCatalog.map((family) => [family.title, agentVariants(family.slug).map((item) => item.name)]),
    [
      ['对话输入', ['ChatComposer', 'Dictation', 'VoiceMode']],
      ['执行进度', ['AgentActivity', 'TaskPlan', 'ToolCall']],
      ['提问与确认', ['ChoiceRequest', 'PermissionRequest', 'ActionRequest']],
      [
        '回复内容',
        ['InteractiveRenderer', 'InteractiveLoading', 'StreamingMessage', 'SourceList', 'CodeResult']
      ]
    ]
  );
  assert.ok(
    !components.some((c) =>
      ['ToolGroup', 'TaskTimeline', 'ActionReceipt', 'ActionPreview'].includes(c.name)
    )
  );
  const direct = await page.request.get('/?category=agent');
  const markup = await direct.text();
  assert.deepEqual(
    [...markup.matchAll(/data-card="([^"]+)"/g)].map((m) => m[1]),
    agentCatalog.map((c) => c.slug)
  );
  for (const name of ['data-composer', 'data-plan', 'data-permission', 'data-sources'])
    assert.ok(markup.includes(name), name);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/?category=agent');
  await button(page, '播放动效').waitFor();
  assert.equal(await button(page, 'Agent 交互').getAttribute('aria-pressed'), 'true');
  assert.ok(
    await page.locator('[data-family=agent]').evaluateAll(
      (cards) =>
        cards.length === 4 &&
        cards.every((card) => {
          const stage = card.querySelector('.art');
          return (
            card.getBoundingClientRect().bottom <= innerHeight &&
            stage.scrollHeight <= stage.clientHeight
          );
        })
    )
  );
  await page.setViewportSize({ width: 355, height: 768 });
  await button(page, '全部').click();
  assert.equal(await page.locator('a[data-card]').count(), 16);
  assert.equal(new URL(page.url()).searchParams.has('category'), false);
  await button(page, 'Agent 交互').click();
  assert.equal(new URL(page.url()).searchParams.get('category'), 'agent');
  assert.equal(await page.locator('a[data-card]').count(), 4);
  const legacy = [
    ['agent-tools?component=source-list', 'agent-messages?component=source-list', 'SourceList'],
    ['agent-tools?component=tool-call', 'agent-progress?component=tool-call', 'ToolCall'],
    ['agent-tools?component=tool-group', 'agent-progress?component=task-plan&preset=tools', 'TaskPlan'],
    [
      'agent-actions?component=action-receipt',
      'agent-decisions?component=action-request&preset=delayed',
      'ActionRequest'
    ],
    [
      'agent-actions?component=action-preview',
      'agent-decisions?component=action-request&preset=invite',
      'ActionRequest'
    ],
    ['agent-input?component=thinking-level', 'agent-input?component=chat-composer', 'ChatComposer']
  ];
  for (const [from, to, component] of legacy) {
    await open(page, from);
    assert.equal(page.url(), urls.site + '/' + to);
    await stage(page)
      .locator('[data-variant="' + component + '"]')
      .waitFor();
    if (to.includes('tools')) await stage(page).locator('[data-tool=running]').waitFor();
    if (to.includes('delayed')) await button(stage(page), '核对结果').click();
    if (to.includes('invite')) await button(stage(page), '确认发送').waitFor();
  }
  await page.goto('/docs/task-timeline');
  await page.locator('#events').waitFor();
  assert.ok(page.url().endsWith('/docs/lifecycle#events'));
  await page.goto('/docs/action-preview');
  await page.getByRole('heading', { level: 1, name: 'ActionRequest' }).waitFor();
  await open(page, 'agent-decisions?component=choice-request&preset=conflict');
  const options = stage(page).getByRole('button');
  assert.ok(await options.nth(1).isDisabled());
  await options.first().press('ArrowDown');
  assert.ok(await options.nth(2).evaluate((el) => document.activeElement === el));
  await page.keyboard.press('Enter');
  await stage(page)
    .getByText(/已选择周三/)
    .waitFor();
  await button(stage(page), '改选').click();
  await options.first().waitFor();

  await open(page, 'agent-input');
  const preview = stage(page);
  const draft = preview.getByLabel('消息', { exact: true });
  await preview
    .locator('input[type=file]')
    .setInputFiles({ name: 'notes.md', mimeType: 'text/plain', buffer: Buffer.from('Demo') });
  await preview.getByText('notes.md').waitFor();
  assert.equal(await button(preview, '语音对话').count(), 0);
  assert.ok(await button(preview, '发送消息').isEnabled());
  await button(preview, '移除附件').click();
  await button(preview, '语音对话').waitFor();
  await draft.fill('保留草稿 ');
  await button(preview, '听写').click();
  assert.equal(await draft.count(), 0);
  await button(preview, '插入草稿').click();
  assert.match(await draft.inputValue(), /^保留草稿 明天/);
  await preview.locator('[data-thinking]').click();
  await page.getByRole('menuitemradio', { name: '深入' }).click();
  assert.match(await draft.inputValue(), /^保留草稿 明天/);
  await draft.press('Enter');
  await preview.getByText(/深入 · /).waitFor();
  await button(preview, '停止回复').click();
  await button(preview, '语音对话').click();
  assert.equal(await button(preview, '发送消息').count(), 0);
  await button(preview, '结束对话').click();
  assert.equal(await draft.inputValue(), '');

  await page.goto(urls.consumer);
  const composer = page.getByRole('region', { name: 'Composer host' });
  const intent = page.locator('[data-intent]');
  await button(composer, '语音对话').press('Space');
  assert.equal(await intent.textContent(), 'voice');
  await button(composer, '听写').press('Enter');
  assert.equal(await intent.textContent(), 'dictate');
  const message = composer.getByLabel('消息', { exact: true });
  await message.fill('  hello');
  await message.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  assert.equal(await intent.textContent(), 'dictate');
  await composer.locator('[data-thinking]').press('Enter');
  await page.getByRole('menuitemradio', { name: '快速' }).click();
  await message.press('Enter');
  assert.equal(await intent.textContent(), 'quick/  hello');
  assert.equal(await message.inputValue(), '');
  assert.equal(await button(composer, '发送消息').count(), 0);
});

test('meeting host accepts one submission and reconciles the same operation', async (t) => {
  const page = await visit(t);
  await page.goto(urls.consumer);
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 5000));
  // Run the host against the packaged reducer without adding an event log to the user interface.
  await page.evaluate(async () => {
    const { startMeeting } = await import('/src/routes/chat/meeting.ts');
    window.runs = ['ordinary', 'delayed', 'denied'].map((id) => {
      const run = {};
      const host = startMeeting(
        { id, agentId: 'demo', conversationId: 'local' },
        (task) => (run.task = task),
        (text) => (run.summary = text),
        id === 'delayed'
      );
      run.select = (optionId) =>
        host.act(run.task, { type: 'choose', requestId: run.task.choice.id, optionId });
      run.act = (type, expected = run.task) =>
        host.act(expected, { type, actionId: expected.action?.id ?? expected.receipt?.actionId });
      return run;
    });
  });
  await page.clock.runFor(3600);
  const states = await page.evaluate(() =>
    window.runs.map((run, i) => {
      run.select('tue');
      const old = run.task;
      run.act('edit');
      run.select('wed');
      run.act('approve', old);
      const before = run.task;
      run.act(i === 2 ? 'deny' : 'approve', before);
      run.act('approve', before);
      return [before.status, run.task.status, run.task.events.filter((e) => e.type === 'submit').length];
    })
  );
  assert.deepEqual(states, [
    ['waiting_approval', 'submitted', 1],
    ['waiting_approval', 'submitted', 1],
    ['waiting_approval', 'cancelled', 0]
  ]);
  await page.clock.runFor(1250);
  await page.evaluate(() => {
    const run = window.runs[1];
    run.act('check');
    run.act('check');
  });
  await page.clock.runFor(2000);
  const results = await page.evaluate(() => window.runs.map(({ task, summary }) => ({ task, summary })));
  for (const [i, { task, summary }] of results.entries()) {
    const events = (type) => task.events.filter((e) => e.type === type);
    assert.deepEqual(
      events('choose').map((e) => e.optionId),
      ['tue', 'wed']
    );
    assert.equal(events('submit').length, i === 2 ? 0 : 1);
    assert.deepEqual(
      events('receipt').map((e) => e.receipt.status),
      [['success'], ['unknown', 'success'], []][i]
    );
    if (i !== 2) {
      assert.ok(events('receipt').every((e) => e.receipt.actionId === events('submit')[0].actionId));
      assert.match(summary, /下周三/);
    } else assert.equal(summary, undefined);
  }
});

test('file review applies only the approved local change and copies exact code', async (t) => {
  const page = await visit(t, {
    viewport: { width: 320, height: 710 },
    reducedMotion: 'reduce',
    permissions: ['clipboard-read', 'clipboard-write']
  });
  const getCopy = async (scope, name) => {
    await button(scope, name).click();
    await button(scope, '已复制').waitFor();
    return page.evaluate(() => navigator.clipboard.readText());
  };
  await page.goto('/examples?demo=review');
  const demo = page.locator('[data-scene=review]');
  const changes = demo.locator('[data-diff]');
  await changes.waitFor();
  const patch = await changes.locator('code').textContent();
  assert.equal(await getCopy(changes, '复制差异'), patch);
  assert.equal(await changes.locator('[data-change=removed]').count(), 1);
  assert.equal(await changes.locator('[data-change=added]').count(), 1);
  assert.match(patch, /-  <XingLingAvatar \/>\n\+  <XingLingAvatar state=\{busy/);
  assert.ok(
    await changes
      .locator('pre')
      .evaluate(
        (el) => el.clientWidth === el.scrollWidth && el.parentElement.clientWidth === el.clientWidth
      )
  );
  await button(demo, '保留原文件').press('Enter');
  assert.equal(await demo.locator('[data-receipt]').count(), 0);
  await demo.getByText('查看原文件').press('Space');
  const original = await demo.locator('[data-code-result] code').textContent();
  compile(original, { filename: 'Assistant.svelte' });
  assert.ok(original.includes('<XingLingAvatar />'));
  assert.equal(await getCopy(demo, '复制代码片段'), original);
  await button(page, '重新开始').click();
  await changes.waitFor();
  await button(demo, '应用修改').press('Enter');
  await demo.locator('[data-receipt=success]').waitFor();
  assert.equal(await button(demo, '应用修改').count(), 0);
  await demo.getByText('查看修改后的文件').press('Space');
  const updated = await getCopy(demo, '复制代码片段');
  assert.equal(updated, await demo.locator('[data-code-result] code').textContent());
  assert.equal(
    updated,
    original.replace('<XingLingAvatar />', '<XingLingAvatar state={busy ? "working" : "default"} />')
  );
  compile(updated, { filename: 'Assistant.svelte' });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.getByRole('link', { name: '在 Chat 中体验' }).click();
  const log = page.getByRole('log');
  await log.locator('[data-diff]').waitFor();
  const title = await log.locator('.question p').innerText();
  const firstId = await log.locator('[data-action]').getAttribute('data-action');
  await button(page, '新对话').click();
  await page.getByLabel('消息', { exact: true }).fill('审阅改动');
  await button(page, '发送消息').click();
  await button(log, '应用修改').click();
  await log.locator('[data-receipt=success]').waitFor();
  await button(page, '历史对话').click();
  await button(page, title).click();
  assert.equal(await log.locator('[data-action]').getAttribute('data-action'), firstId);
  await button(page, '停止回复').click();
  await log.getByText('查看原文件').click();
  assert.equal(await log.locator('[data-code-result] code').textContent(), original);
  assert.equal(await log.locator('[data-receipt]').count(), 0);
});

test('packaged agent controls remain readable without site styles', async (t) => {
  const page = await visit(t, { viewport: { width: 360, height: 815 }, reducedMotion: 'reduce' });
  const { visitPackage } = await import(resolve(cwd, 'tests/production.mjs'));
  await visitPackage(page);
  await page.getByLabel('消息', { exact: true }).fill('Review');
  await button(page, '发送消息').waitFor();

  function luminance(pixel) {
    const [r, g, b] = pixel.slice(0, 3).map((value) => {
      const c = value / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    const colors = await page.evaluate(() => {
      // Canvas resolves both rgb() and color-mix() and composites a translucent diff line over its panel.
      const ctx = document.createElement('canvas').getContext('2d');
      function paint(...values) {
        ctx.clearRect(0, 0, 1, 1);
        for (const value of values) {
          ctx.fillStyle = value;
          ctx.fillRect(0, 0, 1, 1);
        }
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      }
      function pair(selector, parent) {
        const style = getComputedStyle(document.querySelector(selector));
        const backdrop = parent
          ? [getComputedStyle(document.querySelector(parent)).backgroundColor]
          : [];
        return { ink: paint(style.color), background: paint(...backdrop, style.backgroundColor) };
      }
      return {
        send: pair('[data-composer] button[type=submit]'),
        approve: pair('[data-action] .accept'),
        added: pair('[data-change=added]', '[data-code-result]'),
        removed: pair('[data-change=removed]', '[data-code-result]')
      };
    });
    for (const [key, { ink, background }] of Object.entries(colors)) {
      assert.equal(background[3], 255, key);
      const a = luminance(ink),
        b = luminance(background);
      assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, key + ' in ' + scheme);
    }
    assert.equal(luminance(colors.approve.background) > 0.5, scheme === 'dark');
    assert.notDeepEqual(colors.added.ink, colors.removed.ink);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await button(page, '发送消息').click();
  assert.equal(await page.locator('[data-intent]').textContent(), 'standard/Review');
});
