import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import { island, python } from './fixture.mjs';

const port = process.env.STAR_TEST_PORT ?? '38710';

test('link → assistant → keeper → world → link', { timeout: 35000 }, async (t) => {
  const { visit, errors } = await island(t, port, 2);
  const page = await visit({ viewport: { width: 1280, height: 800 } });
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.getByText('已连接', { exact: false }).waitFor();
  assert.equal(await page.locator('h1').innerText(), '个人助手');
  await page.screenshot({ path: 'test-results/desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => {
    const box = document.querySelector('form').getBoundingClientRect();
    return (
      box.bottom < innerHeight &&
      document.elementFromPoint(box.left + 30, box.top + 24)?.tagName === 'TEXTAREA'
    );
  });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  );
  await page.screenshot({ path: 'test-results/mobile.png' });

  await page.getByRole('button', { name: '向守塔人打听船讯' }).click();
  const feed = page.getByRole('log');
  await feed.getByText(/守塔人回信了/).waitFor();
  await page.getByRole('button', { name: '问问岛上进展' }).click();
  await feed.getByText(/北湾栈桥还没开工.*海岸小屋.*星光台/).waitFor();
  await page.getByRole('button', { name: '开启并委托到港提醒' }).click();
  await feed.getByText(/我会留意/).waitFor();
  await page
    .locator('.alert')
    .getByText(/到港了/)
    .waitFor();
  await page.screenshot({ path: 'test-results/arrival.png' });
  await page.locator('.alert').click();
  assert.equal(await page.locator('h1').innerText(), '守塔人');
  await page.getByRole('textbox').fill('停在哪个码头？');
  await page.getByRole('textbox').press('Enter');
  await feed
    .getByText(/东三号码头/)
    .nth(1)
    .waitFor();
  await page.screenshot({ path: 'test-results/follow-up.png' });
  await page.getByRole('button', { name: '连接设备' }).click();
  await page.getByRole('button', { name: '生成配对码' }).click();
  const code = await page.locator('output').innerText();
  await page.goto('about:blank');
  const player = spawn(python, ['-m', 'star_launcher', 'play', '--port', port]);
  let stdout = '';
  player.stdout.on('data', (chunk) => (stdout += chunk));
  player.stdin.end(code + '\n');
  assert.equal((await once(player, 'close'))[0], 0);
  assert.match(stdout, /通过 Star Link 联系你/);
  await page.goto(`http://127.0.0.1:${port}/`);
  await page
    .locator('.alert')
    .getByText(/到港了/)
    .waitFor();
  await page.locator('.alert').click();
  assert.equal(await feed.getByText(/到港了/).count(), 2);
  const toggle = page.getByRole('switch');
  await toggle.click();
  await page.getByRole('switch', { checked: false }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(errors, []);
});
