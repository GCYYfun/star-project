import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, button, profile } from './fixture.mjs';

test(
  'resident proposes, visitor accepts on mobile and rejoins the same project',
  { timeout: 120000 },
  async (t) => {
    const { visit, errors } = await island(t, process.env.STAR_REVIEW_TEST_PORT ?? '38790');
    const page = await visit({ viewport: { width: 1080, height: 720 }, reducedMotion: 'reduce' });
    await page.goto('/game/');
    await button(page, '游客进入').click();
    await button(page, '与摆渡人交谈').click();
    await button(page, '添加到 Star Link').click();
    const preference = page.getByRole('checkbox', { name: '接收共建邀请' });
    await preference.waitFor();
    assert.equal(await preference.isChecked(), false);
    await preference.click();
    const offer = page.getByRole('region', { name: '共建提议' });
    await offer.waitFor();
    assert.ok(await preference.isChecked());
    assert.ok((await offer.innerText()).includes('海岸小屋'));
    const initial = await profile(page);
    assert.deepEqual(initial.commitments, []);
    await page.screenshot({ path: 'test-results/initiative-game.png' });
    await page.getByRole('link', { name: '去 Star Link 继续聊' }).click();
    await page.getByRole('heading', { name: /摆渡人/ }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await offer.waitFor();
    await page.screenshot({ path: 'test-results/initiative-link.png' });
    const accept = button(page, '同意共建');
    await accept.click();
    await button(page, '撤回同意').waitFor();
    await page
      .getByRole('log')
      .getByText(/我已经到海岸小屋的工地了/)
      .waitFor({ timeout: 28000 });
    await offer.waitFor({ state: 'hidden' });
    const later = await profile(page);
    assert.equal(later.id, initial.id);
    assert.deepEqual(later.pack, initial.pack);
    assert.ok(later.commitments.some((c) => c.site === 'shelter' && c.contact === 'ferryman'));
    await page.getByRole('link', { name: '返回星港' }).click();
    await button(page, '航海旅记').click();
    await button(page, '共建').click();
    const row = page.getByRole('article').filter({ hasText: '海岸小屋' });
    await row.getByText(/施工中|已完工/).waitFor();
    await page.screenshot({ path: 'test-results/initiative-return.png' });
    assert.deepEqual(errors, []);
  }
);
