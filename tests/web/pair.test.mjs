import assert from 'node:assert/strict';
import { test } from 'node:test';
import { island } from './fixture.mjs';

const port = process.env.STAR_PAIR_TEST_PORT ?? '38750';
const origin = 'http://127.0.0.1:' + port;
const feed = (page) => page.getByRole('log');
const dialog = (page) => page.getByRole('dialog', { name: '连接设备' });
const history = (page) => feed(page).locator('.line p').allTextContents();
const identity = async (page) => (await (await page.request.get(origin + '/api/profile')).json()).id;

async function ready(page) {
  await page.getByText('已连接', { exact: false }).waitFor();
  assert.equal(await page.locator('h1').innerText(), '个人助手');
}

async function send(page, text) {
  const previous = await feed(page).locator('.line:not(.mine)').count();
  await page.getByRole('textbox', { name: '消息' }).fill(text);
  await page.getByRole('button', { name: '发送', exact: true }).click();
  await feed(page).getByText(text, { exact: true }).waitFor();
  await feed(page).locator('.line:not(.mine)').nth(previous).waitFor();
}

async function openDevices(page) {
  await page.getByRole('button', { name: '连接设备' }).click();
  await dialog(page).getByRole('button', { name: '生成配对码' }).waitFor();
}

async function pair(page, code) {
  const input = dialog(page).getByRole('textbox', { name: '配对码' });
  // Keep the temporary code out of screenshots and Playwright's failure reports.
  await input.fill(code).catch(() => {
    throw new Error('无法填写配对码');
  });
  const [response] = await Promise.all([
    page.waitForResponse(origin + '/api/pair'),
    dialog(page).getByRole('button', { name: '连接此身份' }).click()
  ]);
  return response.status();
}

async function screenshot(page, name) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.screenshot({ path: 'test-results/' + name + '.png' });
}

test(
  'separate Star Link identities pair once and share live conversation history',
  { timeout: 45000 },
  async (t) => {
    const { visit } = await island(t, port, 20);
    const desktop = await visit({ viewport: { width: 1280, height: 800 } });
    const mobile = await visit({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true
    });
    let errors = 0;
    for (const page of [desktop, mobile]) {
      page.setDefaultTimeout(6500);
      page.on('pageerror', () => {
        errors++;
      });
      await page.goto(origin);
      await ready(page);
    }

    const owner = await identity(desktop);
    assert.ok(owner && owner !== (await identity(mobile)));
    const first = '帮我记住，我喜欢在灯塔看海。';
    const other = '今天想去东三号码头散步。';
    await send(desktop, first);
    assert.deepEqual(await history(mobile), []);
    await send(mobile, other);
    const original = await history(desktop);
    assert.equal(original.length, 2);
    assert.equal(original[0], first);
    assert.equal(original.includes(other), false);
    assert.equal((await history(mobile)).includes(first), false);

    await openDevices(desktop);
    await openDevices(mobile);
    await screenshot(desktop, 'pair-desktop');
    await screenshot(mobile, 'pair-mobile');
    await dialog(desktop).getByRole('button', { name: '生成配对码' }).click();
    const code = await dialog(desktop).locator('output').innerText();
    assert.ok(/^[0-9]{8}$/.test(code), '未生成八位配对码');
    await dialog(desktop).getByRole('button', { name: '关闭' }).click();
    assert.equal(await pair(mobile, code), 200);
    await dialog(mobile).waitFor({ state: 'hidden' });
    await ready(mobile);
    assert.ok((await identity(mobile)) === owner);
    await feed(mobile).getByText(first, { exact: true }).waitFor();
    assert.deepEqual(await history(mobile), original);

    await openDevices(mobile);
    assert.equal(await pair(mobile, code), 403);
    await dialog(mobile)
      .getByRole('alert')
      .filter({ hasText: /无效|失效/ })
      .waitFor();
    await dialog(mobile).getByRole('button', { name: '关闭' }).click();

    // Messages flow both ways without another reload or account switch.
    await send(mobile, '帮我问问守塔人，星渡号在哪？');
    await feed(desktop).locator('.line:not(.mine)').nth(1).waitFor();
    await screenshot(desktop, 'paired-chat-desktop');
    await screenshot(mobile, 'paired-chat-mobile');
    await send(desktop, '你还记得我喜欢做什么吗？');
    await feed(mobile).locator('.line:not(.mine)').nth(2).waitFor();
    const messages = await history(mobile);
    assert.equal(messages.length, 6);
    assert.deepEqual(messages, await history(desktop));
    assert.equal(messages.includes(other), false);
    assert.match(messages.at(-1), /我喜欢在灯塔看海/);

    // Pre-account transcripts stay in a separate, read-only device archive.
    await mobile.evaluate(() =>
      localStorage.setItem(
        'star-link.demo.v1',
        JSON.stringify([
          { id: 'old', contact: 'assistant', mine: true, time: Date.now(), text: '只在旧设备上保存' }
        ])
      )
    );
    await mobile.reload();
    await ready(mobile);
    assert.deepEqual(await history(mobile), messages);
    await mobile.getByRole('button', { name: '本机旧记录' }).click();
    assert.deepEqual(await history(mobile), ['只在旧设备上保存']);
    assert.equal(await mobile.getByRole('textbox', { name: '消息' }).count(), 0);
    assert.equal(await desktop.getByRole('button', { name: '本机旧记录' }).count(), 0);
    assert.equal(errors, 0);
  }
);
