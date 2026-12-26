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
  // A new controlled reveal before the hide completes must win.
  await button(page, 'Toggle target').click();
  await page.locator('[data-phase="hide"]').waitFor({ state: 'attached' });
  await button(page, 'Toggle target').click();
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
  await button(page, '显示图片').click();
  await stage(page).locator('[aria-busy="false"] img').waitFor();
  await button(page, '隐藏图片').click();
  await stage(page).locator('[aria-busy="true"]').waitFor();
  assert.equal(
    await button(page, '重新生成').isDisabled(),
    true,
    'regeneration requires an active image'
  );
  await button(page, '显示图片').click();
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
  const cards = page.locator('a[data-card]');
  assert.equal(await cards.count(), 12);
  await button(page, '播放动效').waitFor();
  await button(page, '模型界面').click();
  assert.equal(await cards.count(), 3);
  await button(page, '动效组件').click();
  assert.equal(await cards.count(), 9);
  await button(page, '全部').click();
  await button(page, '切换到浅色').click();
  await button(page, '切换到深色').waitFor();
  await page.getByRole('searchbox').fill('voice');
  assert.equal(await cards.count(), 3);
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
  assert.ok(await send.isDisabled());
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
  await log.locator('[data-orb="working"]').waitFor();
  assert.equal(await input.inputValue(), '');
  await button(page, '新对话').click();
  assert.equal(await log.count(), 0);
  await page.clock.runFor(1600);
  assert.equal(await log.count(), 0);

  await page.setViewportSize({ width: 320, height: 650 });
  await button(page, '头脑风暴').click();
  await button(page, '选择助手，当前为创意助手').waitFor();
  const prompt = await input.inputValue();
  assert.ok(prompt.includes('播客'));
  await send.click();
  await page.clock.runFor(1600);
  await log.getByText(/星期八电台/).waitFor();
  assert.equal(await log.getByText('你好 AUI').count(), 0);
  await input.fill('保留这一份草稿');
  await button(page, '历史对话').click();
  await button(page, '你好 AUI').click();
  assert.equal(await input.inputValue(), '');
  await log
    .getByText(/BotAvatar/)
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
  await button(page, '编程助手').click();
  await page.getByRole('heading', { name: /代码/ }).waitFor();
  await button(page, '编写代码').click();
  await button(page, '发送消息').click();
  const log = page.getByRole('log');
  const code = log.locator('pre');
  await code.waitFor();
  assert.ok(await code.evaluate((el) => el.scrollWidth <= el.clientWidth));
  const start = await log.getByText('编程助手', { exact: true }).boundingBox();
  assert.ok(start.y >= (await log.boundingBox()).y, 'the answer starts in view');
  await button(page, '复制回复').click();
  await button(page, '已复制').waitFor();
  const snippet = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(snippet, await code.textContent());
  compile(snippet, { filename: 'Example.svelte' });

  await button(page, '新对话').click();
  await button(page, '图片灵感').click();
  await button(page, '发送消息').click();
  await log.locator('[aria-busy="false"] img[alt="夕阳下的沙丘"]').waitFor();
  await button(page, '重新回复').click();
  await log.locator('[aria-busy="false"] img[alt="月光下的雪山"]').waitFor();
  const file = page.locator('input[type=file]');
  await file.setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await page.locator('form img[alt="本地图片"]').waitFor();
  await button(page, '移除附件').click();
  assert.ok(await button(page, '发送消息').isDisabled());
  await file.setInputFiles(resolve(cwd, 'static/images/gen-1.jpg'));
  await button(page, '发送消息').click();
  const picture = log.locator('img[alt="本地图片"]');
  await picture.evaluate((img) => img.decode());
  assert.match(await picture.getAttribute('src'), /^blob:/);
});

test('chat preview records voice notes only on request', async (t) => {
  const page = await visit(t);
  await monitorAudio(page);
  await page.goto('/chat');
  await page.locator('header button[aria-label$="动效"]:enabled').waitFor();
  const record = button(page, '录制语音');
  const cancel = button(page, '取消录音');
  const draft = page.locator('form audio[controls]');
  const sent = page.locator('[role=log] audio[controls]');
  const trackStates = () => page.evaluate(() => window.tracks.map((track) => track.readyState));
  assert.equal(await page.evaluate(() => window.requests), 0);

  await record.click();
  await page.getByText(/无法使用麦克风/).waitFor();
  await button(page, '重试录音').click();
  await page.getByText('本地录音中').waitFor();
  assert.deepEqual(await trackStates(), ['live']);
  await cancel.click();
  await record.waitFor();
  assert.deepEqual(await trackStates(), ['ended']);
  assert.equal(await draft.count(), 0);

  // The third request resolves after cancellation and must never start a recording.
  await record.click();
  await page.waitForFunction(() => !!window.grant);
  await cancel.click();
  await page.evaluate(() => window.grant());
  await page.waitForFunction(() => window.tracks[1].readyState === 'ended');
  assert.equal(await draft.count(), 0);

  await record.click();
  await page.getByRole('timer').filter({ hasNotText: '00:00' }).waitFor();
  await button(page, '完成录音').click();
  await draft.waitFor();
  assert.deepEqual(await trackStates(), ['ended', 'ended', 'ended']);
  assert.equal(await sent.count(), 0);
  await button(page, '发送消息').click();
  await sent.waitFor();
  assert.equal(await draft.count(), 0);
  await sent.evaluate(async (audio) => {
    audio.muted = true;
    await audio.play();
  });
  await page.waitForFunction(() => document.querySelector('[role=log] audio').currentTime > 0);

  await record.click();
  await page.getByText('本地录音中').waitFor();
  assert.equal((await trackStates()).at(-1), 'live');
  await button(page, '新对话').click();
  await record.waitFor();
  assert.deepEqual(await trackStates(), ['ended', 'ended', 'ended', 'ended']);
  assert.equal(await draft.count(), 0);
  // Starting afresh must release the microphone even in a still-empty conversation.
  await record.click();
  await page.getByText('本地录音中').waitFor();
  await button(page, '新对话').click();
  await record.waitFor();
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
  await page.getByRole('link', { name: 'AI 交互模式' }).click();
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
  const question = await button(page, '权限确认').getAttribute('title');
  await press('权限确认');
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
  const search = await button(page, '工具调用').getAttribute('title');
  await press('工具调用');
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
  await tool.locator('summary').click();
  await tool.locator('a[href="/docs/voice-beam"]').waitFor();
  assert.match(await text.textContent(), /VoiceBeam/);
  assert.doesNotMatch(await log.innerText(), /日历/);
  await press('新对话');
  await press('流式消息');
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

test('developer docs cover every public component and runnable example', async (t) => {
  const page = await visit(t, {
    reducedMotion: 'reduce',
    permissions: ['clipboard-write', 'clipboard-read']
  });
  await page.goto('/');
  await page.getByRole('link', { name: '开发文档' }).click();
  const cards = page.locator('a[data-component]');
  await cards.first().waitFor();
  const names = await cards.evaluateAll((nodes) => nodes.map((a) => a.dataset.component));
  // Liquid and LiquidItem are imported separately to expose Liquid.Item as an alias.
  const barrel = readFileSync(resolve(cwd, 'src/lib/index.ts'), 'utf8');
  const publicNames = [...barrel.matchAll(/default as (\w+)/g)].map((m) => m[1]);
  publicNames.push('Liquid', 'LiquidItem');
  assert.deepEqual([...names].sort(), publicNames.sort());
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
  await nav.getByRole('link', { name: /AI 交互/ }).click();
  await page.waitForURL('**/docs?group=agent');
  assert.equal(await cards.count(), 5);
  await cards.first().click();

  for (const [index, name] of names.entries()) {
    await page.getByRole('heading', { name, exact: true, level: 1 }).waitFor();
    const preview = page.locator('[data-preview="' + name + '"]');
    await preview.locator('.frame > *').first().waitFor({ state: 'attached' });
    assert.ok((await page.locator('tbody tr').count()) > 0, name);
    const snippet = await page.locator('pre code').innerText();
    const source = readFileSync(resolve(cwd, 'src/routes/docs/examples', name + '.svelte'), 'utf8');
    assert.equal(snippet, source.replace("from '#lib'", "from 'aui'").trim(), name);
    compile(snippet, { filename: name + '.svelte' });
    if (name === 'ToolCall') {
      await button(preview, '模拟失败').click();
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
  await page.getByRole('combobox', { name: '组件分类' }).selectOption('/docs?group=agent');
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
