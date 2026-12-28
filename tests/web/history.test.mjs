import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island, button, profile } from './fixture.mjs';

test(
  'Link retrieves older messages over SWP without duplicating the next live window',
  { timeout: 55000 },
  async (t) => {
    const { visit, errors } = await island(t, process.env.STAR_HISTORY_TEST_PORT ?? '38780');
    const phone = await visit({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    let fetched = 0;
    phone.on('websocket', (socket) =>
      socket.on('framesent', ({ payload }) => {
        const msg = JSON.parse(String(payload)).payload;
        if (msg.type === 'action' && msg.content.name === 'link.history') fetched++;
      })
    );
    await phone.goto('/');
    const log = phone.getByRole('log');
    const mine = log.locator('.line.mine p');
    const reply = log.locator('.line:not(.mine)');
    async function send(index) {
      const text = '记住岛上的第 ' + index + ' 个记号';
      const size = await reply.count();
      await phone.getByRole('textbox', { name: '消息' }).fill(text);
      await button(phone, '发送').tap();
      await log.getByText(text, { exact: true }).waitFor();
      await reply.nth(size).waitFor();
      return text;
    }
    const messages = [];
    for (let i = 1; i <= 7; i++) messages.push(await send(i));
    assert.equal((await profile(phone)).lines.length, 10);
    await phone.reload();
    const earlier = button(phone, '更早的消息');
    await earlier.waitFor();
    assert.deepEqual(await mine.allTextContents(), messages.slice(2));
    await earlier.tap();
    await log.getByText(messages[0], { exact: true }).waitFor();
    await earlier.waitFor({ state: 'hidden' });
    assert.equal(fetched, 1);
    assert.deepEqual(await mine.allTextContents(), messages);
    messages.push(await send(8));
    assert.deepEqual(await mine.allTextContents(), messages);
    assert.deepEqual(errors, []);
  }
);
