import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, waitForState, button, profile } from './fixture.mjs';

test(
  'touch walk, turn and pinch out to reachable landmarks in both orientations',
  { timeout: 90000 },
  async (t) => {
    const { visit, errors } = await island(t, process.env.STAR_TOUCH_TEST_PORT ?? '38770');
    const page = await visit({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce'
    });
    const touch = await page.context().newCDPSession(page);
    const send = (type, ...points) =>
      touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id }))
      });
    await page.goto('/game/');
    await button(page, '游客进入').tap();
    await page.getByRole('meter').waitFor();
    const pad = await button(page, '移动摇杆').boundingBox();
    const before = (await profile(page)).position;
    const cx = pad.x + pad.width / 2,
      cy = pad.y + pad.height / 2;
    await send('touchStart', [cx, cy]);
    await send('touchMove', [cx + 40, cy]);
    await waitForState(page, (state) => state.position.x > before.x + 0.08);
    await send('touchEnd');
    await send('touchStart', [98, 530]);
    await send('touchMove', [200, 538]);
    await send('touchEnd');
    await page.waitForFunction(
      () => document.querySelector('.needle').style.transform !== 'rotate(0deg)'
    );
    await send('touchStart', [35, 565], [355, 565]);
    for (const dx of [118, 81, 48, 27, 13, 6]) await send('touchMove', [195 - dx, 565], [195 + dx, 565]);
    await send('touchEnd');
    await button(page, '返回跟随视角').waitFor();
    await page.getByRole('img', { name: '我的位置' }).waitFor();
    for (const [width, height] of [
      [390, 844],
      [844, 390]
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => document.querySelectorAll('.tag:not(.person)').length === 14);
      await page.waitForFunction(() =>
        Array.from(document.querySelectorAll('.tag:not(.person)')).every((el) => {
          const box = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        })
      );
      await page.screenshot({ path: 'test-results/touch-' + width + '.png' });
    }
    await button(page, '西湾杉').tap();
    await button(page, '采集木材').waitFor();
    await button(page, '采集木材').tap();
    await waitForState(page, (state) => state.pack.items.wood === 2);
    assert.deepEqual(errors, []);
  }
);
