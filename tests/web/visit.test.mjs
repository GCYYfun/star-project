import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, waitForState, button, profile } from './fixture.mjs';

const port = process.env.STAR_VISIT_TEST_PORT ?? '38740';

async function send(page, text) {
  await page.getByRole('textbox', { name: '消息' }).fill(text);
  await button(page, '发送').click();
  const feed = page.getByRole('log');
  await feed.getByText(text, { exact: true }).first().waitFor();
  // Require an incoming turn after this question. The greeting and stored
  // lantern event both predate it and cannot stand in for a reply.
  const answer = feed.locator('.line.mine:has-text("' + text + '") ~ .line:not(.mine) p').first();
  await answer.waitFor();
  return answer.innerText();
}

async function meet(page, name, question, id) {
  await button(page, '与' + name + '交谈').click();
  try {
    await page.getByRole('log').locator('.line:not(.mine)').first().waitFor();
  } catch (error) {
    if (!page.isClosed()) {
      const state = await profile(page);
      console.error(
        'Meet failed',
        id,
        state.position,
        state.contacts.find((c) => c.id === id)
      );
      await page.screenshot({ path: 'test-results/visit-failed-' + id + '.png', timeout: 5000 });
    }
    throw error;
  }
  assert.ok((await profile(page)).contacts.find((c) => c.id === id).met);
  assert.ok((await send(page, question)).trim());
  await button(page, '添加到 Star Link').click();
  const follow = page.getByRole('link', { name: '去 Star Link 继续聊' });
  assert.equal(await follow.getAttribute('href'), '/?contact=' + id);
  assert.ok((await profile(page)).contacts.find((c) => c.id === id).linked);
  return follow;
}

async function capture(page, name, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.waitForFunction(() => {
    const thread = document.querySelector('[role=log]');
    return thread.scrollHeight - thread.scrollTop - thread.clientHeight < 2;
  });
  for (const target of [page.getByRole('textbox', { name: '消息' }), button(page, '一起放河灯')]) {
    const box = await target.boundingBox();
    assert.ok(
      box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height
    );
  }
  await page.screenshot({ path: 'test-results/visit-' + name + '.png', animations: 'disabled' });
}

test(
  'two players share a harbor, then continue private AC conversations in Star Link',
  { timeout: 165000 },
  async (t) => {
    const { visit: open, errors } = await island(t, port, 5);
    async function visit(options) {
      const page = await open(options);
      await page.goto('/game/');
      return page;
    }
    const page = await visit();
    await page.getByRole('textbox', { name: '昵称' }).fill('星桥');
    await button(page, '进入星港').click();
    await page.getByRole('meter', { name: '体力' }).waitFor();
    const initial = await profile(page);
    await page.keyboard.down('ArrowRight');
    await waitForState(page, (state) => state.position.x > initial.position.x + 0.15);
    await page.keyboard.up('ArrowRight');

    // Keep the second player online in a separate, low-motion mobile viewport.
    const guest = await visit({ viewport: { width: 412, height: 740 }, reducedMotion: 'reduce' });
    await button(guest, '游客进入').click();
    await guest.getByRole('meter', { name: '体力' }).waitFor();
    const first = await profile(page),
      second = await profile(guest);
    assert.notEqual(first.id, second.id);
    const harbor = async () => (await guest.request.get('/api/harbor')).json();
    const before = await harbor();
    assert.deepEqual(before.players.map((p) => p.id).sort(), [first.id, second.id].sort());
    assert.equal(before.lanterns.length, 0);

    await meet(page, '守塔人', '星渡号停在哪个码头？', 'keeper');
    await capture(page, 'desktop', 1280, 800);
    await button(page, '收起对话').click();
    const voyage = '今天海上怎么样？';
    const follow = await meet(page, '摆渡人', voyage, 'ferryman');
    await page.getByRole('checkbox', { name: /河灯漂过浮标/ }).check();
    await button(page, '一起放河灯').click();
    await page.getByRole('log').getByText(/船桨/).waitFor();
    await waitForState(guest, (state) => state.lanterns.length === 1, '/api/harbor');
    await page.getByLabel(/1 盏河灯/).waitFor();
    await capture(page, 'mobile', 390, 844);

    await follow.click();
    await page.getByRole('heading', { name: '摆渡人' }).waitFor();
    await page.getByRole('log').getByText(voyage, { exact: true }).waitFor();
    const recall = '我们一起做过什么？';
    assert.match(await send(page, recall), /星桥.*一起放了河灯/);
    await page.reload();
    await page
      .getByRole('log')
      .getByText(/守塔人刚帮我确认了.*浮标/)
      .waitFor({ timeout: 22000 });
    await page.screenshot({ path: 'test-results/visit-link.png' });
    await page.getByRole('link', { name: '返回星港' }).click();
    await button(page, '与摆渡人交谈').click();
    await page.getByRole('log').getByText(recall, { exact: true }).waitFor();
    assert.equal((await profile(guest)).lines.length, 0);
    assert.ok(!(await profile(guest)).contacts.some((c) => c.id === 'ferryman' && (c.met || c.linked)));
    assert.deepEqual(errors, []);
  }
);
