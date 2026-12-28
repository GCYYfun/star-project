import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, waitForState, button, profile } from './fixture.mjs';

async function navigate(page, site) {
  await button(page, '航海旅记').click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp(site) })
    .click();
}

async function collectWood(page) {
  await navigate(page, '西湾杉');
  const harvest = button(page, '采集木材');
  const nearby = button(page, '去海风松');
  const received = page.getByLabel('木材 2', { exact: true });
  const depleted = page.getByRole('status').filter({ hasText: /还在恢复/ });

  // A resident may arrive just before us. Choose an available source, or wait
  // for replenishment. Never interpret a lost/unknown result as permission to retry.
  await harvest.or(nearby).first().waitFor({ timeout: 30000 });
  if (await nearby.isVisible()) await nearby.click();
  await harvest.click({ timeout: 30000 });
  await received.or(depleted).first().waitFor();
  if (await depleted.isVisible()) await harvest.click({ timeout: 30000 });
  await received.waitFor();
  await waitForState(page, (state) => state.pack.items.wood === 2);
}

test(
  '3D exploration, public building, autonomous work after exit and a private invitation in Link',
  { timeout: 145000 },
  async (t) => {
    const { visit, errors } = await island(t, process.env.STAR_RPG_TEST_PORT ?? '38760');
    const page = await visit({ viewport: { width: 1280, height: 800 } });
    t.after(async () => {
      if (!page.isClosed() && t.signal.aborted)
        await page.screenshot({ path: 'test-results/rpg-timeout.png' });
    });
    const wire = new Set();
    page.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => {
        const msg = JSON.parse(String(payload));
        if (msg.payload?.type === 'action') wire.add(msg.payload.content.name);
      })
    );
    await page.goto('/game/');
    await page
      .getByRole('textbox', { name: '昵称' })
      .fill('远岬')
      .catch(async (error) => {
        await page.screenshot({ path: 'test-results/rpg-entry.png' });
        throw new Error('Entry did not load: ' + errors.join(' '), { cause: error });
      });
    await button(page, '进入星港').click();
    await page.getByRole('meter', { name: '体力' }).waitFor();
    const me = await profile(page);
    const canvas = page.getByLabel('潮生岛 3D 世界');
    assert.ok(await canvas.evaluate((el) => !!el.getContext('webgl2')));
    await page.mouse.move(550, 450);
    await page.mouse.down();
    await page.mouse.move(845, 492, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(
      () => document.querySelector('.bearing .needle')?.style.transform !== 'rotate(0deg)'
    );
    await button(page, '重置视角').click();
    await page.keyboard.press('m');
    await button(page, '北湾栈桥').waitFor();
    await page.screenshot({ path: 'test-results/rpg-map.png' });
    await page.keyboard.press('m');
    await button(page, '与摆渡人交谈').click();
    await button(page, '添加到 Star Link').click();
    await page.getByRole('link', { name: '去 Star Link 继续聊' }).waitFor();
    await button(page, '收起对话').click();
    await collectWood(page);
    assert.equal((await profile(page)).pack.energy, 7);
    await navigate(page, '北湾栈桥');
    await button(page, '发起共建').click();
    await button(page, '投入材料').click();
    await waitForState(page, (state) => state.pack.items.wood === 0);
    await page.getByRole('link', { name: 'Star Link' }).click();
    await page
      .getByRole('navigation', { name: '会话' })
      .getByRole('button', { name: /摆渡人/ })
      .click();
    await button(page, '查看共建').click();
    await button(page, '邀请共建').click();
    await page.getByText('已约好共建', { exact: true }).waitFor();
    await page.screenshot({ path: 'test-results/rpg-invite.png' });
    await page
      .getByRole('log')
      .getByText(/可以过桥去北岸/)
      .waitFor({ timeout: 65000 });
    assert.equal((await profile(page)).id, me.id);
    const publicWorld = await (await page.request.get('/api/harbor')).json();
    assert.equal(publicWorld.players.length, 0);
    await page.getByRole('link', { name: '返回星港' }).click();
    await navigate(page, '潮汐遗迹');
    await button(page, '调查').click();
    await waitForState(page, (state) => state.pack.items.crystal === 1);
    await page.screenshot({ path: 'test-results/rpg-ruin.png' });
    for (const name of ['world.approach', 'world.walk', 'world.use', 'link.overview', 'resident.help'])
      assert.ok(wire.has(name), name);
    assert.equal(wire.has('link.meet'), false, 'arrival no longer depends on a browser timer');
    assert.deepEqual(errors, []);
  }
);
