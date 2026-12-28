import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, button } from './fixture.mjs';

test(
  'Mobile Link uses private notes across sessions and removes them without hiding the timeline',
  { timeout: 60000 },
  async (t) => {
    const { visit, errors } = await island(t, process.env.STAR_NOTES_TEST_PORT ?? '38794');
    const page = await visit({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    await page.goto('/');
    const log = page.getByRole('log');
    const text = '请记住我喜欢在晴天读书。';
    await page.getByRole('textbox', { name: '消息' }).fill(text);
    await button(page, '发送').tap();
    await log.getByText(text, { exact: true }).waitFor();
    await log.locator('.line:not(.mine)').filter({ hasText: '记下了' }).last().waitFor();
    await button(page, '长期记忆').tap();
    const notes = page.getByRole('dialog', { name: '长期记忆' });
    await notes.getByText(text, { exact: true }).waitFor();
    await button(notes, '守塔人').tap();
    await notes.getByText('还没有给守塔人留下记忆。').waitFor();
    await button(notes, '补充记忆').tap();
    await notes.getByRole('textbox', { name: '新的记忆' }).fill('我的暗号是落日。');
    await button(notes, '保存').tap();
    await notes.getByText('我的暗号是落日。', { exact: true }).waitFor();
    await button(notes, '个人助手').tap();
    await notes.getByText(text, { exact: true }).waitFor();
    assert.equal(await notes.getByText('我的暗号是落日。', { exact: true }).count(), 0);
    await button(notes, '移除记忆').tap();
    await button(notes, '确认移除').tap();
    await notes.getByText('还没有给个人助手留下记忆。').waitFor();
    await button(notes, '关闭记忆').tap();
    await page.reload();
    await log.getByText(text, { exact: true }).waitFor();
    await button(page, '长期记忆').tap();
    await notes.getByText('还没有给个人助手留下记忆。').waitFor();
    await button(notes, '守塔人').tap();
    await notes.getByText('我的暗号是落日。', { exact: true }).waitFor();
    await page.screenshot({ path: 'test-results/notes.png' });
    assert.deepEqual(errors, []);
  }
);
