import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { island, button, python } from './fixture.mjs';

const port = Number(process.env.STAR_AC_TEST_PORT ?? 38792);
const directory = 'http://127.0.0.1:' + (port + 2) + '/directory/v1';
const random = (n) => randomBytes(n).toString('hex');
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function control(token, method, path, body) {
  const result = await fetch(directory + path, {
    method,
    redirect: 'error',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!result.ok) throw new Error('Directory returned ' + result.status);
  return result.json();
}

async function register(admin, name) {
  const policy = {
    owner_id: 'testing',
    scopes: ['scene', 'walk', 'use'],
    modules: ['scene', 'speech', 'direct']
  };
  const record = await control(admin, 'POST', '/characters', { ...policy, name });
  const grant = await control(admin, 'PUT', '/characters/' + record.subject_id + '/controller', {
    ...policy,
    generation: record.generation
  });
  return grant.controller_token;
}

async function install(t) {
  const folder = await mkdtemp(join(tmpdir(), 'independent-ac-'));
  let child;
  let exit;
  async function stop() {
    if (!child) return;
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGINT');
    const [code] = await exit;
    child = undefined;
    assert.equal(code, 0);
  }
  t.after(async () => {
    try {
      await stop();
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
  const installed = await promisify(execFile)(python, ['-I', 'examples/ac/install.py', folder]);
  const run = async (controller, ...flags) => {
    const admission = await control(controller, 'POST', '/sessions', { binding: 'ws' });
    child = spawn(installed.stdout.trim(), ['-I', 'agent.py', ...flags], {
      cwd: folder,
      env: { HOME: folder, LANG: 'en_US.UTF-8' },
      stdio: ['pipe', 'pipe', 'inherit']
    });
    exit = once(child, 'exit');
    child.stdin.end(JSON.stringify(admission) + '\n');
    const ready = await Promise.race([once(child.stdout, 'data'), exit.then(() => null)]);
    if (!ready || JSON.parse(ready[0]).state !== 'ready')
      throw new Error('Independent AC failed to start');
  };
  return { run, stop };
}

const thread = (page) => page.locator('[data-thread]');
const history = (page) => thread(page).locator('[data-message]');
const identifiers = (page) =>
  history(page).evaluateAll((nodes) => nodes.map((node) => node.dataset.message));
async function send(page, text) {
  await page.getByRole('textbox', { name: '私信内容' }).fill(text);
  await button(page, '发送私信').click();
  await history(page).getByText(text, { exact: true }).waitFor();
}
async function capture(page, name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'test-results/ac-' + name + '.png' });
}

async function pair(desktop, phone) {
  await button(desktop, '连接设备').click();
  await button(desktop, '生成配对码').click();
  const code = await desktop.getByLabel('当前身份的配对码').innerText();
  await button(desktop, '关闭').click();
  await button(phone, '连接设备').click();
  await phone
    .getByRole('textbox', { name: '配对码' })
    .fill(code)
    .catch(() => {
      throw new Error('Pairing input failed');
    });
  const [response] = await Promise.all([
    phone.waitForResponse((r) => r.url().endsWith('/api/pair')),
    button(phone, '连接此身份').click()
  ]);
  assert.ok(response.ok());
}

test(
  'independent AC greets a player and replies on paired Star Link',
  { timeout: 100000 },
  async (t) => {
    const name = '听澜' + random(2);
    const word = '月白贝壳' + random(3);
    const token = random(32);
    const guest = await install(t);
    const { visit, errors } = await island(t, port, 30, {
      args: ['--ac-port', String(port + 2), '--no-residents'],
      env: { STAR_DIRECTORY_ADMIN_TOKEN: token }
    });
    const controller = await register(token, name);
    await guest.run(controller);
    const desktop = await visit({ viewport: { width: 1360, height: 820 } });
    await desktop.goto('/game/');
    await desktop.getByRole('textbox', { name: '昵称' }).fill('初舟');
    await button(desktop, '进入星港').click();
    const world = desktop.getByRole('log', { name: '附近对话' });
    const hello = world.getByRole('button', { name: new RegExp(name + '说，初舟，你好') });
    await hello.waitFor();
    // A screenshot can stall a software WebGL renderer. Exercise the actual
    // short-lived control first, without extending its server deadline.
    await hello.click();
    assert.ok(await desktop.locator('canvas').evaluate((c) => !!c.getContext('webgl2')));
    await capture(desktop, 'island');
    await desktop.getByRole('textbox', { name: '附近发言' }).fill('白帆灯塔在哪里？');
    await button(desktop, '发送到附近').click();
    await world.getByRole('button', { name: /西北/ }).waitFor();
    await capture(desktop, 'nearby');
    await button(desktop, '邀请单独聊').click();
    await thread(desktop).getByText(name, { exact: true }).waitFor();
    await send(desktop, '暗号是' + word);
    await history(desktop).nth(1).getByText(new RegExp(word)).waitFor();
    await send(desktop, '还记得我们的暗号吗？');
    await history(desktop).nth(3).getByText(new RegExp(word)).waitFor();
    await button(desktop, '添加到 Star Link').click();
    await desktop.getByText('已添加到 Star Link', { exact: true }).waitFor();
    const id = await thread(desktop).getAttribute('data-thread');
    const original = await identifiers(desktop);
    assert.equal(new Set(original).size, 4);
    assert.equal(
      await history(desktop)
        .getByText(/白帆灯塔/)
        .count(),
      0
    );
    await capture(desktop, 'private');
    await desktop.getByRole('link', { name: '离岛继续聊' }).click();
    await desktop.getByRole('navigation', { name: '会话' }).getByText(name, { exact: true }).waitFor();
    await history(desktop).nth(3).waitFor();
    assert.equal(await thread(desktop).getAttribute('data-thread'), id);
    assert.deepEqual(await identifiers(desktop), original);
    await capture(desktop, 'link');
    const phone = await visit(mobile);
    await phone.goto('/');
    await phone.getByText(/已有联系人/).waitFor();
    assert.equal(await phone.getByText(name, { exact: true }).count(), 0);
    await pair(desktop, phone);
    await phone.getByRole('navigation', { name: '会话' }).getByText(name, { exact: true }).click();
    await history(phone).nth(3).waitFor();
    assert.equal(await thread(phone).getAttribute('data-thread'), id);
    assert.deepEqual(await identifiers(phone), original);

    await guest.stop();
    await thread(phone)
      .getByText(/对方离线/)
      .waitFor();
    await send(phone, '已经到家啦。岛上的暗号还记得吗？');
    await capture(phone, 'offline');
    assert.equal(await history(phone).count(), 5);
    await guest.run(controller, '--direct-only');
    await history(phone).nth(5).getByText(new RegExp(word)).waitFor();
    await history(desktop).nth(5).waitFor();
    const resumed = await identifiers(phone);
    assert.equal(new Set(resumed).size, 6);
    assert.deepEqual(resumed.slice(0, 4), original);
    assert.deepEqual(await identifiers(desktop), resumed);
    await capture(phone, 'paired');
    await guest.stop();
    assert.deepEqual(errors, []);
  }
);

test(
  'mobile player can decline an AC and withdraw contact alongside residents',
  { timeout: 95000 },
  async (t) => {
    const token = random(32);
    const guest = await install(t);
    const { visit, errors } = await island(t, port, 30, {
      args: ['--ac-port', String(port + 2)],
      env: { STAR_DIRECTORY_ADMIN_TOKEN: token }
    });
    await guest.run(await register(token, '听澜'));
    const page = await visit(mobile);
    const tap = (name) => button(page, name).tap();
    const contacts = page.getByRole('navigation', { name: '会话' });
    const chat = thread(page);
    await page.goto('/game/');
    await page.getByRole('textbox', { name: '昵称' }).fill('云岫');
    await tap('进入星港');
    const greeting = page.getByRole('button', { name: /听澜说，云岫，你好/ });
    await greeting.waitFor();
    await greeting.tap();
    await capture(page, 'touch-welcome');
    await page.getByLabel('附近发言', { exact: true }).fill('我们单独聊一会儿吧');
    await tap('发送到附近');
    await page.getByText('听澜想和你单独聊。', { exact: true }).waitFor();
    await capture(page, 'touch-invite');
    await tap('婉拒');
    await button(page, '婉拒').waitFor({ state: 'detached' });
    assert.equal(await chat.count(), 0);
    await tap('邀请单独聊');
    await send(page, '暗号是风铃');
    await history(page).nth(1).getByText(/风铃/).waitFor();
    await tap('添加到 Star Link');
    const leave = page.getByRole('link', { name: '离岛继续聊' });
    await leave.waitFor();
    const original = await identifiers(page);
    assert.equal(original.length, 2);
    await capture(page, 'touch-chat');
    await leave.tap();
    await history(page).nth(1).waitFor();
    assert.deepEqual(await identifiers(page), original);

    await page.goto('/');
    await page.getByRole('heading', { name: '个人助手' }).waitFor();
    await contacts.getByText('听澜', { exact: true }).tap();
    await history(page).nth(1).waitFor();
    await tap('联系设置');
    const permission = page.getByRole('switch', { name: '允许主动私信' });
    assert.equal(await permission.getAttribute('aria-checked'), 'false');
    for (const checked of [true, false]) {
      await permission.tap();
      await page.getByRole('switch', { name: '允许主动私信', checked }).waitFor();
    }
    await tap('屏蔽');
    await tap('确认屏蔽');
    await chat.getByText(/已屏蔽/).waitFor();
    await capture(page, 'touch-blocked');
    assert.equal(await chat.getByRole('textbox').count(), 0);
    assert.deepEqual(await identifiers(page), original);
    await tap('联系设置');
    await tap('解除屏蔽');
    await chat.getByText(/已移除/).waitFor();
    await chat.getByText(/已停止收发/).waitFor();
    assert.equal(await chat.getByRole('textbox').count(), 0);
    assert.deepEqual(await identifiers(page), original);
    await guest.stop();
    assert.deepEqual(errors, []);
  }
);
