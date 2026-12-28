import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island } from './fixture.mjs';

const port = process.env.STAR_GAME_TEST_PORT ?? '38730';

async function capture(page, name, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.locator('canvas:visible').first().waitFor();
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    `Horizontal overflow at ${width}px`
  );
  await page.screenshot({ path: `test-results/game-${name}.png` });
}

test('Star Game → keeper → harbor arrival → Star Link', { timeout: 75000 }, async (t) => {
  const { visit, errors } = await island(t, port, 3);
  const link = await visit();
  const context = link.context();
  await link.goto('/');
  await link.getByRole('switch', { name: '到港提醒' }).click();
  await link.getByRole('switch', { checked: true }).waitFor();

  const enter = link.getByRole('link', { name: '进入星港' });
  assert.equal(await enter.getAttribute('href'), '/game/');
  const game = await context.newPage();
  await game.goto(await enter.getAttribute('href'));
  await game
    .getByText(/东三号码头/)
    .filter({ visible: true })
    .first()
    .waitFor();
  assert.equal(await game.getByRole('link', { name: 'Star Link' }).getAttribute('href'), '/');
  await capture(game, 'desktop', 1280, 800);
  await capture(game, 'mobile', 390, 844);
  await game.getByRole('button', { name: '游客进入' }).click();
  await game.getByRole('meter', { name: '体力' }).waitFor();
  const canvas = game.getByLabel('潮生岛 3D 世界');
  assert.ok(await canvas.evaluate((node) => Boolean(node.getContext('webgl2'))));
  await game.getByRole('button', { name: '全岛视角' }).click();
  await game.getByRole('button', { name: '北湾栈桥', exact: true }).waitFor();
  await game.getByRole('button', { name: '返回跟随视角', exact: true }).click();
  await game.getByRole('button', { name: '与守塔人交谈', exact: true }).click();
  await game.getByRole('log').waitFor({ timeout: 16000 });

  const snapshot = async () => {
    const response = await context.request.get('/api/harbor');
    assert.equal(response.status(), 200);
    return response.json();
  };
  const before = await snapshot();
  assert.equal(before.interval, 3);
  await game.getByRole('button', { name: '委托守塔人', exact: true }).click();
  await game
    .getByText(/我会留意星渡号/)
    .filter({ visible: true })
    .first()
    .waitFor();
  await link
    .locator('.alert')
    .getByText(/星渡号到港了/)
    .waitFor();
  const profile = await (await context.request.get('/api/profile')).json();
  assert.equal(
    profile.lines.filter((line) => line.source === 'system' && line.contact === 'keeper').length,
    1
  );
  assert.ok(profile.contacts.find((c) => c.id === 'keeper').linked);
  const after = await snapshot();
  const latest = before.events.at(-1)?.id ?? -1;
  const arrival = after.events.find((event) => event.kind === 'arrival' && event.id > latest);
  assert.ok(arrival, 'World must record a new arrival during the game interaction');
  assert.ok(
    after.events.some(
      (event) => event.day === arrival.day && event.kind === 'lit' && event.id < arrival.id
    ),
    'Keeper must light the harbor before the ferry arrives'
  );
  await game.getByRole('button', { name: '收起对话' }).click();
  await game.getByRole('button', { name: '港口日志' }).click();
  await game
    .getByRole('dialog')
    .getByText(/星渡号靠岸/)
    .first()
    .waitFor();
  assert.deepEqual(errors, []);
});
