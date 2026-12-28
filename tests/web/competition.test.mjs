import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { Connection } from '../../packages/star-world-protocol/typescript/dist/index.js';
import { button, island, profile, waitForState } from './fixture.mjs';

test(
  'a second player harvests first, cooldown blocks keys, and the next harvest belongs to me',
  { timeout: 95000 },
  async (t) => {
    const port = process.env.STAR_FOREST_TEST_PORT ?? '38772';
    const { visit, errors } = await island(t, port);
    const page = await visit({ viewport: { width: 1100, height: 760 }, reducedMotion: 'reduce' });
    const actions = [];
    page.on('websocket', (ws) =>
      ws.on('framesent', ({ payload }) => {
        const body = JSON.parse(String(payload)).payload;
        if (body?.type === 'action' && body.content.name === 'world.use')
          actions.push(body.content.params);
      })
    );

    // The other player uses the published SDK, with a separate cookie jar and
    // no access to the browser's admission or the island's underlying storage.
    const ticket = await fetch('http://127.0.0.1:' + port + '/api/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'game' })
    });
    assert.equal(ticket.status, 200);
    const client = await Connection.connect('ws://127.0.0.1:' + port + '/swp', await ticket.json());
    async function act(tool, params) {
      const result = await client.call('world', tool, '1', 'visit', params);
      assert.equal(result.status, 'completed', result.data?.text);
      return result.data;
    }
    try {
      await act('world.join', { name: '山客' });
      const { route } = await act('world.walk', { target: 'pine' });
      await page.goto('/game/');
      await button(page, '游客进入').click();
      await button(page, '航海旅记').click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /海风松/ })
        .click();
      const gather = button(page, '采集木材');
      await gather.waitFor({ timeout: 30000 });
      await delay(Math.max(0, route.end - Date.now() + 50));
      await act('world.use', { site: 'pine', verb: 'gather' });
      const recovery = page.getByRole('button', { name: /^\d+ 秒后恢复$/ });
      await recovery.waitFor();
      assert.ok(await recovery.isDisabled());
      await page.keyboard.press('e');
      await page.keyboard.press('e');
      const rival = await act('world.sense', {});
      assert.equal(rival.pack.items.wood, 2);
      assert.equal((await profile(page)).pack.items.wood, 0);
      await button(page, '航海旅记').click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /海风松.*秒后恢复/ })
        .waitFor();
      assert.deepEqual(actions, []);
      await page.keyboard.press('Escape');
      await gather.click({ timeout: 30000 });
      await waitForState(page, (state) => state.pack.items.wood === 2);
      await page.getByLabel('木材 2', { exact: true }).waitFor();
      assert.deepEqual(actions, [{ site: 'pine', verb: 'gather' }]);
      assert.deepEqual(errors, []);
    } finally {
      client.close();
    }
  }
);
