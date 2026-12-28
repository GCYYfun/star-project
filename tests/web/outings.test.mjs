import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, waitForState, button, profile } from './fixture.mjs';

test(
  'guide chooses a landmark, the human investigates, and mobile Link recalls it',
  { timeout: 120000 },
  async (t) => {
    const { visit, errors } = await island(t, process.env.STAR_TOUR_TEST_PORT ?? '38780');
    const page = await visit({ viewport: { width: 1060, height: 720 }, reducedMotion: 'reduce' });
    await page.goto('/game/');
    await button(page, '游客进入').click();
    await button(page, '与守塔人交谈').click();
    await button(page, '添加到 Star Link').click();
    await button(page, '结伴探险').click();
    const target = page.getByRole('button', { name: /^前往(白帆灯塔|旧风车|潮位碑)$/ });
    await target.waitFor();
    const destination = (await target.innerText()).trim().slice(2);
    await page.screenshot({ path: 'test-results/outing-start.png' });
    await target.click();
    await button(page, '调查').click();
    await waitForState(page, (current) => {
      return (
        current.lines.some((m) => m.text.includes('一起找到的线索')) && current.pack.found.length === 1
      );
    });
    await page.screenshot({ path: 'test-results/outing-meet.png' });
    const first = await profile(page);
    await page.getByRole('link', { name: 'Star Link' }).click();
    await page
      .getByRole('navigation', { name: '会话' })
      .getByRole('button', { name: /守塔人/ })
      .click();
    await page.getByRole('heading', { name: /守塔人/ }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    const log = page.getByRole('log');
    const report = log.getByText(/一起找到的线索/);
    await report.waitFor().catch(async (error) => {
      await page.screenshot({ path: 'test-results/outing-missing.png' });
      throw new Error(
        'Missing shared finding in ' +
          (await log.getAttribute('aria-label')) +
          ' ' +
          (await log.innerText()),
        { cause: error }
      );
    });
    assert.ok((await report.innerText()).includes(destination));
    await page.getByRole('textbox', { name: '消息' }).fill('你还记得探险时发现了什么吗？');
    await button(page, '发送').click();
    const reply = log.getByText(/^记得。那次我们在/);
    await reply.waitFor();
    assert.ok((await reply.innerText()).includes(destination));
    assert.equal((await profile(page)).id, first.id);
    await page.screenshot({ path: 'test-results/outing-remember.png' });
    await page.getByTitle('查看联系人资料').click();
    await button(page, '结伴探险').click();
    await log.getByText(/我先去了一趟/).waitFor({ timeout: 27000 });
    assert.deepEqual((await profile(page)).pack, first.pack);
    assert.deepEqual(errors, []);
  }
);
