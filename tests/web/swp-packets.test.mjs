import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { button, python } from './fixture.mjs';

const { chromium } = await import('playwright');

async function openDemo(t) {
  const child = spawn(python, ['-u', 'examples/swp/web_demo.py'], {
    stdio: ['ignore', 'pipe', 'inherit']
  });
  const exited = once(child, 'exit');
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      if (child.exitCode === null && child.kill('SIGINT')) await exited;
    }
  });
  const [address] = await Promise.race([
    once(child.stdout, 'data'),
    exited.then(() => {
      throw new Error('Web demo exited before startup');
    })
  ]);
  browser = await chromium.launch({ channel: process.env.STAR_BROWSER || undefined });
  const page = await browser.newPage({ viewport: { width: 1150, height: 770 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  return { page, errors, url: address.toString().trim() };
}

test(
  'SWP terminals inspect both capability directions and keep JSON in an offline replay',
  { timeout: 50000 },
  async (t) => {
    const { page, errors, url } = await openDemo(t);
    await page.goto(url);
    await button(page, '04 · Human 加入世界').click();
    await page.locator('[data-role=world] button.row').filter({ hasText: 'World → human' }).click();
    const summary = () => page.locator('#interpretation').innerText();
    const json = () => page.locator('#json').innerText();
    assert.equal(await page.locator('#direction').innerText(), 'Human → World');
    assert.match(await json(), /"tools": \[\]/);
    await button(page, 'Agent 入场').click();
    assert.match(await summary(), /guide.reply/);
    assert.match(await summary(), /beacon.changed/);
    const requestId = (await json()).match(/"request_id": "([^"]+)"/)[1];
    await button(page, '查看请求 #08').click();
    assert.ok((await json()).includes(requestId));
    assert.equal(await page.locator('#direction').innerText(), 'World → Agent');
    await page.locator('#packet-list button').filter({ hasText: '申请事件订阅' }).click();
    const actionId = (await json()).match(/"action_id": "([^"]+)"/)[1];
    await button(page, '查看结果 #10').click();
    assert.ok((await json()).includes(actionId));
    assert.match(await summary(), /x=0/);
    await button(page, 'Human 入场').click();
    assert.match(await summary(), /x=6/);
    await button(page, '关闭报文').click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(page, '保存回放').click()
    ]);
    await download.saveAs('test-results/swp-replay.html');
    await page.goto(pathToFileURL('test-results/swp-replay.html').href);
    await page.setViewportSize({ width: 390, height: 810 });
    await button(page, '查看报文').click();
    await button(page, 'Agent 入场').click();
    assert.ok((await json()).includes(requestId));
    assert.deepEqual(errors, []);
  }
);

test('one Agent move can push different changes to two recipients', { timeout: 30000 }, async (t) => {
  const { page, errors, url } = await openDemo(t);
  await page.goto(url);
  await button(page, '04 · Human 加入世界').click();
  await page.getByText('已暂停', { exact: true }).waitFor();
  const command = page.getByLabel('Agent 命令', { exact: true });
  await command.fill('world move 4');
  await command.press('Enter');
  await page.getByText('可交互', { exact: true }).waitFor();
  await button(page, '时序图').click();
  await button(page, '仅看本步').click();
  const panel = page.locator('#client-catalog');
  const changes = page.locator('.movement button');
  assert.equal(await changes.count(), 2);
  for (const [role, change, name] of [
    ['Agent', 'withdrawn', 'beacon.changed'],
    ['Human', 'added', 'world.say']
  ]) {
    await page.getByTitle('回看第 05 步 · ' + role + ' 的目录').click();
    assert.equal(await panel.locator('.catalog-title strong').innerText(), role + ' 目录 v1');
    assert.ok((await panel.locator('button.' + change).innerText()).includes(name));
    await panel.locator('.catalog-title').click();
    assert.equal(await page.locator('#direction').innerText(), 'World → Hub → ' + role);
    assert.ok((await page.locator('#interpretation').innerText()).includes(name));
    await button(page, '关闭报文').click();
  }
  assert.deepEqual(errors, []);
});

test(
  'each Hub hop and each logical SWP message open the same envelope, including offline',
  { timeout: 100000 },
  async (t) => {
    const { page, errors, url } = await openDemo(t);
    const steps = [];
    const paths = [];
    let sent = 0;
    page.on('websocket', (socket) => {
      socket.on('framesent', () => sent++);
      socket.on('framereceived', ({ payload }) => {
        const frame = JSON.parse(payload);
        if (frame.done) {
          steps.push(frame.packets);
          paths.push(...frame.paths);
        }
      });
    });
    await page.goto(url + '#sequence');
    const rows = page.locator('#seq-chart .seq-message');
    const detail = page.locator('#packet-chart .seq-message');
    const read = async () => {
      const expand = button(page, '展开全部');
      if (await expand.isVisible()) await expand.click();
      return JSON.parse(await page.locator('#json').textContent());
    };
    await button(page, '22 · Agent 走远').click();
    await page.getByText('可交互', { exact: true }).waitFor();
    assert.equal(steps.length, 22);
    assert.equal(steps[0].length, 0);
    const all = steps.flat();
    assert.equal(await rows.count(), all.length);
    const commands = sent;
    const legs = rows.locator('i');
    const endpoints = async (arrows, lanes) =>
      arrows.evaluateAll(
        (items, names) =>
          items.map((arrow) => {
            const left = parseFloat(arrow.style.left) / 25 - 0.5;
            const right = left + parseFloat(arrow.style.width) / 25;
            return (arrow.style.transform ? [right, left] : [left, right]).map((n) => names[n]);
          }),
        lanes
      );
    assert.deepEqual(await page.locator('#seq-chart .seq-head strong').allTextContents(), [
      'World',
      'Hub',
      'Agent',
      'Human'
    ]);
    assert.deepEqual(
      await endpoints(legs, ['world', 'router', 'agent', 'human']),
      paths.flatMap((path) => path.slice(1).map((id, index) => [path[index], id]))
    );
    assert.equal(await legs.count(), 144);
    for (const [index, raw] of all.entries()) {
      const row = rows.nth(index);
      assert.equal(await row.getAttribute('data-kind'), raw.payload.type);
      assert.equal(await row.locator('i').count(), paths[index].length - 1);
      for (let leg = 0; leg < paths[index].length - 1; leg++) {
        // The SVG tip has a hit area even though the line itself is only 1px high.
        await row.locator('i svg').nth(leg).click();
        assert.deepEqual(await read(), raw);
        await button(page, '关闭报文').click();
      }
    }
    await button(page, '信封视角').click();
    assert.deepEqual(await page.locator('#seq-chart .seq-head strong').allTextContents(), [
      'Hub',
      'World',
      'Agent',
      'Human'
    ]);
    assert.deepEqual(
      await endpoints(legs, ['router', 'world', 'agent', 'human']),
      all.map((p) => [p.sender, p.recipient])
    );
    for (const [index, raw] of all.entries()) {
      const row = rows.nth(index);
      assert.equal(await row.getAttribute('data-kind'), raw.payload.type);
      await row.click();
      assert.deepEqual(await read(), raw);
      await button(page, '关闭报文').click();
    }
    await button(page, '转发路径').click();
    await button(page, '03 · Agent 加入世界').click();
    const world = page.locator('#world-catalog');
    const client = page.locator('#client-catalog');
    assert.equal(await client.locator('.catalog-title strong').innerText(), 'Agent 收到');
    assert.equal(await world.locator('.catalog-title strong').innerText(), 'World 收到');
    assert.deepEqual(await world.locator('.contract code').allTextContents(), [
      'guide.reply',
      'beacon.changed'
    ]);
    assert.match(await world.innerText(), /Agent 可接收的事件/);
    assert.match(await client.innerText(), /World 发布的事件/);
    assert.deepEqual(await client.locator('.checked code').allTextContents(), [
      'world.negotiate',
      'world.move',
      'beacon.light',
      'beacon.changed'
    ]);
    assert.equal(await client.locator('.contract').count(), 4);
    for (const [panel, index] of [
      [client, 5],
      [world, 8]
    ]) {
      const response = steps[2][index];
      const { tools, events } = response.payload.content.output;
      for (const item of [...tools, ...events]) {
        await panel.locator('.contract').filter({ hasText: item.name }).click();
        const focus = page.locator('#json .focused-contract');
        assert.ok((await focus.innerText()).includes(item.name));
        assert.equal(await focus.locator('[aria-expanded=false]').count(), 0);
        assert.deepEqual(await read(), response);
        await button(page, '关闭报文').click();
      }
    }
    await button(page, '04 · Human 加入世界').click();
    await button(page, '仅看本步').click();
    assert.equal(await client.locator('.catalog-title strong').innerText(), 'Human 收到');
    assert.match(await world.innerText(), /未提供工具/);
    assert.deepEqual(await client.locator('.checked code').allTextContents(), [
      'world.negotiate',
      'world.inspect',
      'world.move'
    ]);
    assert.equal(await client.locator('.contract').count(), 3);
    assert.match(await client.innerText(), /暂无业务事件/);
    assert.equal(await client.locator('.added').count(), 0);
    assert.deepEqual(await world.locator('.contract code').allTextContents(), ['beacon.changed']);
    await client.locator('.agreement').click();
    assert.deepEqual(await read(), steps[3][9]);
    await button(page, '关闭报文').click();
    assert.equal(await rows.count(), 12);
    await rows.nth(6).click();
    assert.equal(await detail.nth(6).getAttribute('aria-pressed'), 'true');
    await button(page, '查看结果 #10').click();
    assert.deepEqual(await read(), steps[3][9]);
    await detail.nth(7).click();
    assert.equal(await page.locator('#direction').innerText(), 'World → Hub → Human');
    assert.deepEqual(await read(), steps[3][7]);
    await button(page, '查看应答 #09').click();
    assert.deepEqual(await read(), steps[3][8]);
    await button(page, 'Agent 入场').click();
    assert.deepEqual(await read(), steps[2][8]);
    assert.equal(await detail.count(), 10);
    await page.keyboard.press('Escape');
    await button(page, '四终端').click();
    assert.equal(await page.locator('#title').textContent(), 'Human 加入世界');
    await button(page, '时序图').click();
    await button(page, '05 · 远处尝试交谈').click();
    await rows.nth(1).click();
    assert.match(await page.locator('#interpretation').innerText(), /未向 Human 公开 world.say/);
    await button(page, '关闭报文').click();
    await button(page, '07 · 走到 4 格处').click();
    const added = () => client.locator('.added code').allTextContents();
    assert.deepEqual(await added(), ['beacon.locate']);
    await button(page, '08 · 进入 2 格范围').click();
    assert.deepEqual(await added(), ['world.say', 'beacon.changed']);
    assert.match(await client.locator('.agreement').innerText(), /信标事件/);
    assert.match(await page.locator('.movement').innerText(), /x=4 → 2/);
    for (const name of ['world.say', 'beacon.changed']) {
      await client.locator('.added').filter({ hasText: name }).click();
      assert.ok((await page.locator('#json .focused-contract').innerText()).includes(name));
      assert.deepEqual(await read(), steps[7][1]);
      await button(page, '关闭报文').click();
    }
    await button(page, '12 · 离开交谈范围').click();
    assert.deepEqual(await added(), []);
    assert.equal(await client.locator('button.withdrawn').count(), 2);
    assert.match(await client.locator('.agreement').innerText(), /暂无业务事件/);
    await client.locator('button.withdrawn').filter({ hasText: 'world.say' }).click();
    assert.deepEqual(await read(), steps[7][1]);
    await button(page, '关闭报文').click();
    await client.locator('.catalog-title').click();
    assert.deepEqual(await read(), steps[11][1]);
    await button(page, '关闭报文').click();
    const jumps = world.locator('.catalog-history button');
    assert.equal(await jumps.count(), 5);
    await button(page, '15 · 移动但目录不变').click();
    const movement = page.locator('.movement');
    assert.match(await movement.innerText(), /目录未变/);
    assert.equal(await rows.count(), 2);
    assert.deepEqual(await added(), []);
    await button(page, '16 · Agent 走近 Human').click();
    assert.match(await movement.innerText(), /停在 x=4/);
    assert.deepEqual(await added(), ['world.say']);
    assert.equal(await rows.count(), 3);
    assert.match(await client.locator('.agreement').innerText(), /暂无业务事件/);
    await movement.locator('button').click();
    assert.deepEqual(await read(), steps[15][1]);
    assert.match(await page.locator('#interpretation').innerText(), /新增 world.say/);
    await button(page, '关闭报文').click();
    await client.locator('.contract').filter({ hasText: 'beacon.locate' }).click();
    assert.deepEqual(await read(), steps[6][1]);
    await button(page, '关闭报文').click();
    await button(page, '22 · Agent 走远').click();
    assert.match(await movement.innerText(), /停在 x=4/);
    assert.deepEqual(await client.locator('button.withdrawn').allTextContents(), ['− world.say']);
    await client.locator('button.withdrawn').click();
    assert.deepEqual(await read(), steps[19][1]);
    await button(page, '关闭报文').click();
    await jumps.nth(1).click();
    assert.equal(await page.locator('#title').textContent(), 'Human 加入世界');
    assert.equal(await jumps.count(), 2);
    await button(page, '16 · Agent 走近 Human').click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button(page, '保存回放').click()
    ]);
    await download.saveAs('test-results/swp-sequence.html');
    await page.setViewportSize({ width: 390, height: 830 });
    await page.goto(pathToFileURL('test-results/swp-sequence.html').href);
    assert.equal(await rows.count(), 3);
    assert.equal(await legs.count(), 6);
    assert.match(await client.locator('.compact-contracts').innerText(), /新增 world.say/);
    await button(page, '04 · Human 加入世界').click();
    assert.equal(await rows.count(), 12);
    assert.equal(await legs.count(), 22);
    assert.match(await client.locator('.compact-contracts').innerText(), /world.move/);
    await client.locator('.catalog-title').click();
    assert.deepEqual(await read(), steps[3][5]);
    await button(page, '关闭报文').click();
    await rows.nth(8).click();
    assert.deepEqual(await read(), steps[3][8]);
    await button(page, '关闭报文').click();
    await button(page, '12 · 离开交谈范围').click();
    assert.match(
      await client.locator('.compact-contracts').innerText(),
      /收回 world.say、beacon.changed/
    );
    await button(page, '08 · 进入 2 格范围').click();
    assert.match(
      await client.locator('.compact-contracts').innerText(),
      /新增 world.say、beacon.changed/
    );
    await client.locator('.catalog-title').click();
    assert.deepEqual(await read(), steps[7][1]);
    await button(page, '关闭报文').click();
    await button(page, '10 · 委托 Agent 点灯').click();
    for (const [i, raw] of steps[9].entries()) {
      if (raw.payload.type !== 'event') continue;
      await rows.nth(i).click();
      assert.deepEqual(await read(), raw);
      await button(page, '关闭报文').click();
    }
    await button(page, '截至本步').click();
    assert.equal(await rows.count(), steps.slice(0, 10).flat().length);
    assert.equal(sent, commands);
    assert.deepEqual(errors, []);
  }
);

test('guide switch updates both live and offline directories', { timeout: 40000 }, async (t) => {
  const { page, errors, url } = await openDemo(t);
  const frames = [];
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(payload);
      if (msg.done) frames.push(msg.packets);
    })
  );
  await page.goto(url + '#sequence/18');
  await page.getByText('已暂停', { exact: true }).waitFor();
  const jumps = page.locator('.compare-switch button');
  const switches = page.locator('.delta-link');
  const title = page.locator('#title');
  const panels = ['#world-catalog', '#client-catalog'];
  const inspect = async (index) => {
    await switches.nth(index).click();
    const expand = button(page, '展开全部');
    if (await expand.isVisible()) await expand.click();
    const raw = JSON.parse(await page.locator('#json').textContent());
    assert.equal(await page.locator('#wire-kind').innerText(), 'DELIVERY');
    await button(page, '关闭报文').click();
    return raw;
  };
  async function verify(position) {
    const on = position === 19;
    assert.equal(await title.innerText(), on ? 'Agent 恢复回复' : 'Agent 暂停回复');
    assert.equal(await page.locator('#seq-chart .seq-message i').count(), 4);
    assert.match(await page.locator('.fixed-positions').innerText(), /位置不变/);
    assert.equal(await switches.count(), 2);
    for (const [i, selector] of panels.entries()) {
      const name = i === 0 ? 'guide.reply' : 'world.say';
      const block = page.locator(selector);
      const delta = frames[position][i];
      assert.equal(delta.type, 'capability');
      assert.equal(delta.payload.type, 'changed');
      assert.equal(delta.payload.content[on ? 'added' : 'removed'].tools[0].name, name);
      assert.deepEqual(await inspect(i), delta);
      const label = block.locator('.catalog-title strong');
      assert.ok((await label.innerText()).includes('v' + delta.payload.content.version));
      if (page.viewportSize().width > 970) {
        const item = block.locator(on ? 'button.added' : 'button.withdrawn');
        assert.ok((await item.innerText()).includes(name));
        await item.click();
        assert.ok((await page.locator('#json .focused-contract').innerText()).includes(name));
        await button(page, '关闭报文').click();
      } else {
        assert.ok(
          (await block.locator('.compact-contracts').innerText()).includes(
            (on ? '新增 ' : '收回 ') + name
          )
        );
      }
    }
  }
  await verify(17);
  await jumps.nth(1).click();
  await page.locator('.delta-link.gain, .delta-link .gain').first().waitFor();
  await verify(19);
  await button(page, '22 · Agent 走远').click();
  await page.getByText('可交互', { exact: true }).waitFor();
  await button(page, '18 · Agent 暂停回复').click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button(page, '保存回放').click()
  ]);
  await download.saveAs('test-results/swp-duplex.html');
  await page.goto(pathToFileURL('test-results/swp-duplex.html').href);
  await verify(17);
  await page.setViewportSize({ width: 390, height: 830 });
  await jumps.nth(1).click();
  await verify(19);
  await jumps.nth(0).click();
  await verify(17);
  assert.deepEqual(errors, []);
});
