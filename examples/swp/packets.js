// The terminal text only selects an envelope. Never infer packet contents from it.
function packetViewer({ $, frames, pause, icon, pad }) {
  const dialog = $('inspector');
  const party = { agent: 'Agent', human: 'Human', world: 'World', router: 'Hub' };
  const verb = {
    request: '请求',
    response: '应答',
    action: '动作',
    outcome: '结果',
    event: '事件',
    changed: '目录增量'
  };
  const cache = new WeakMap();
  let step, selected, entries, copyTimer;

  function related(request, reply) {
    if (request.from !== reply.to || request.to !== reply.from || request.raw.type !== reply.raw.type)
      return false;
    if (request.kind === 'request' && reply.kind === 'response') {
      return request.body.request_id === reply.body.request_id;
    }
    return (
      request.kind === 'action' &&
      reply.kind === 'outcome' &&
      request.body.action_id === reply.body.refs[0]
    );
  }

  function describe(entry) {
    const { method, kind, from, to, body } = entry;
    const reply = kind === 'response' || kind === 'outcome';
    const catalog = body.output;
    if (method === 'capability.get') {
      const name = (reply ? entry.peer.body : body).input.name;
      if (!reply) return ['查询单项契约', '按名称和版本查询 ' + name + ' 的定义。'];
      if (body.error?.code === 'capability_not_found')
        return ['未找到契约', 'World 未向 ' + party[to] + ' 公开 ' + name + '。本次没有发送工具调用。'];
      if (!body.error) return ['返回单项契约', name];
    }
    if (body.error) return ['请求失败', body.error.message];
    if (kind === 'outcome' && body.status !== 'completed') return ['动作被拒绝', body.data.text];
    if (method === 'system.connect')
      return reply
        ? ['确认协议版本', 'Hub 确认使用 SWP ' + catalog.version + '。']
        : ['连接 Hub', '声明客户端类型和支持的协议版本。接入凭据已移除。'];
    if (method === 'system.join')
      return reply
        ? ['返回世界介绍', catalog.introduction + ' 能力目录在后续查询中返回。']
        : ['申请加入世界', '以 ' + body.input.client.type + ' 身份加入，只提交客户端信息。'];
    if (method === 'capability.watch') {
      if (!reply)
        return from === 'world'
          ? ['观察 ' + party[to] + ' 能力', 'World 持续观察对方的工具和事件，反向观察拥有独立编号。']
          : ['观察世界能力', '原子取得 World 的目录基线并持续接收差异。发现工具不授予使用权。'];
      return [party[from] + ' 能力目录', catalog];
    }
    if (method === 'world.negotiate') {
      const names = (items) => items.map((item) => item.name + ' v' + item.revision).join('、');
      if (reply) {
        const { x, events } = body.data;
        return [
          '确认关注与位置',
          '当前位置 x=' +
            x +
            '。' +
            (events.length ? '生效事件为 ' + names(events) + '。' : '暂无生效的业务事件。')
        ];
      }
      return [
        '申请事件订阅',
        '持续关注 ' + names(body.params.follow) + '。World 在可见范围内投递，离开范围立即停止。'
      ];
    }
    if (method === 'capability.changed') {
      const { base_version, version, added, removed } = body;
      const summary = (group) => [...group.tools, ...group.events].map((item) => item.name).join('、');
      const plus = summary(added);
      const minus = summary(removed);
      const changes = [plus && '新增 ' + plus, minus && '收回 ' + minus].filter(Boolean);
      return [
        (minus && !plus ? '收回 ' : '新增 ') + (plus || minus),
        party[to] +
          ' 收到 ' +
          party[from] +
          ' 的目录 v' +
          base_version +
          ' → v' +
          version +
          '。' +
          changes.join('，') +
          '。'
      ];
    }
    if (kind === 'event')
      return [
        '信标变化',
        'World 向 ' + party[to] + ' 发送亮度 ' + body.data.level + '，版本 ' + body.data.revision + '。'
      ];
    const labels = {
      'world.inspect': ['观察世界', '返回视野'],
      'world.move': ['移动位置', '更新视野'],
      'beacon.locate': ['定位灯塔', '返回方位'],
      'world.say': ['发起交谈', '转交答复'],
      'guide.reply': ['转交请求', '向导答复'],
      'beacon.light': ['调整亮度', '确认亮度']
    };
    const label = labels[method]?.[reply ? 1 : 0] || method;
    return [label, body.data?.text || body.intent || label];
  }

  function packets(frame) {
    if (!frame?.packets?.length) return [];
    if (cache.has(frame)) return cache.get(frame);
    const result = frame.packets.map((raw, index) => ({
      index,
      raw,
      path: frame.paths[index],
      from: raw.sender,
      to: raw.recipient,
      kind: raw.payload.type,
      body: raw.payload.content
    }));
    for (const entry of result) {
      const reply = entry.kind === 'response' || entry.kind === 'outcome';
      entry.peer = result.find((p) => (reply ? related(p, entry) : related(entry, p)));
      const request = reply ? entry.peer : entry;
      entry.method =
        request?.body.name ||
        (request?.body.method
          ? entry.raw.type + '.' + request.body.method
          : entry.raw.type + '.' + entry.kind);
      [entry.label, entry.explanation] = describe(entry);
      entry.direction = party[entry.from] + ' → ' + party[entry.to];
      entry.route = entry.path.map((id) => party[id]).join(' → ');
    }
    cache.set(frame, result);
    return result;
  }

  function match(frame, role, text, command) {
    const rows = packets(frame);
    if (!rows.length) return;
    const find = (method, kind, from, to) =>
      rows.find(
        (p) =>
          p.method === method && p.kind === kind && (!from || p.from === from) && (!to || p.to === to)
      );
    if (command)
      return text.startsWith('python ')
        ? null
        : rows.find(
            (p) => p.from === role && ['action', 'event', 'request', 'changed'].includes(p.kind)
          );
    if (text.startsWith('[路由]')) {
      const [, from, , to, method] = text.split(/\s+/);
      return rows.find((p) => p.from === from && p.to === to && p.method === method);
    }
    if (text.includes('已连接') || text.startsWith('[接入]')) return find('system.connect', 'request');
    if (text.startsWith('[入场]')) return find('system.join', 'response');
    if (text.includes('system.join')) return find('system.join', 'request');
    if (text.includes('capability.watch')) return find('capability.watch', 'response', null, role);
    if (text.startsWith('[查询失败]')) return find('capability.get', 'response');
    if (text.includes('双向协商完成')) return find('world.negotiate', 'outcome');
    if (text.startsWith('[向导]')) return find('capability.changed', 'changed', 'agent', 'world');
    if (text.startsWith('[增量]')) return find('capability.changed', 'changed', null, role);
    if (text.startsWith('[目录]'))
      return find('capability.changed', 'changed', 'world', text.split(/\s+/)[3]);
    if (text.startsWith('[事件]')) return find('beacon.changed', 'event', 'world', role);
    if (text.startsWith('[World] beacon.changed')) return find('beacon.changed', 'event');
    if (text.startsWith('[Agent]') || text.includes('允许交谈')) return find('guide.reply', 'action');
    if (text.includes('移动到 x=')) return find('world.move', 'action');
    if (text.startsWith('[World] x='))
      return find('world.move', 'outcome') || find('world.inspect', 'outcome');
    if (text.startsWith('[World] 灯塔')) return find('beacon.locate', 'outcome');
    if (text.startsWith('[rejected]'))
      return rows.find((p) => p.kind === 'outcome' && p.body.status === 'rejected');
    if (text.startsWith('[Agent 经 World]') || text.includes('拒绝转交'))
      return find('world.say', 'outcome');
  }

  function node(tag, text, cls) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }

  // Each fold retains the original JSON value. Copy always uses the full envelope.
  function tree(value, focus) {
    const fragment = document.createDocumentFragment();
    function line(parent, key, val, depth, comma) {
      const row = node('div');
      row.style.paddingLeft = depth * 1.35 + 'em';
      const keyName = key === null ? '' : JSON.stringify(key);
      if (keyName) row.append(node('span', keyName, 'json-key'), ': ');
      const suffix = comma ? ',' : '';
      parent.append(row);
      if (val === null || typeof val !== 'object') {
        row.append(node('span', JSON.stringify(val), 'json-' + typeof val), suffix);
        return;
      }
      const list = Array.isArray(val);
      const parts = Object.entries(val);
      const [open, close] = list ? ['[', ']'] : ['{', '}'];
      if (!parts.length) {
        row.append(open + close + suffix);
        return;
      }
      const body = node('div');
      if (val === focus) body.className = 'focused-contract';
      const end = node('div', close + suffix);
      end.style.paddingLeft = row.style.paddingLeft;
      parent.append(body, end);
      if (key?.endsWith('schema') || (list && parts.length > 1 && key === 'tools')) {
        const toggle = node('button', undefined, 'fold');
        const set = (openAll) => {
          body.hidden = end.hidden = !openAll;
          toggle.textContent = openAll
            ? open
            : open + ' … ' + close + suffix + '  ' + (list ? parts.length + ' 项' : 'Schema');
          toggle.setAttribute('aria-expanded', String(openAll));
          toggle.title = openAll ? '折叠' : '展开';
        };
        toggle.onclick = () => {
          set(body.hidden);
          updateFoldButton();
        };
        set(!!focus && ((list && val.includes(focus)) || Object.values(focus).includes(val)));
        row.append(toggle);
      } else row.append(open);
      parts.forEach(([k, v], i) => line(body, list ? null : k, v, depth + 1, i < parts.length - 1));
    }
    line(fragment, null, value, 0, false);
    return fragment;
  }

  function updateFoldButton() {
    const folds = Array.from($('json').querySelectorAll('.fold'));
    const expand = folds.some((f) => f.getAttribute('aria-expanded') === 'false');
    $('expand-json').hidden = !folds.length;
    $('expand-json').textContent = expand ? '展开全部' : '折叠契约';
    $('expand-json').onclick = () => {
      for (const f of folds) if (f.getAttribute('aria-expanded') !== String(expand)) f.click();
    };
  }

  function show(index, focus) {
    const entry = entries[index];
    selected = entry;
    $('pick-packet').value = String(index);
    const buttons = Array.from($('packet-list').children);
    buttons.forEach((button, n) => button.setAttribute('aria-pressed', String(index === n)));
    buttons[index].scrollIntoView({ block: 'nearest' });
    const arrows = $('packet-chart').querySelectorAll('button');
    arrows.forEach((arrow, n) => {
      arrow.setAttribute('aria-pressed', String(index === n));
      arrow.classList.toggle('related', n === entry.peer?.index);
    });
    arrows[index]?.scrollIntoView({ block: 'nearest' });
    const route = dialog.classList.contains('with-sequence') && viaHub;
    const path = route ? entry.path : [entry.from, entry.to];
    $('direction').replaceChildren();
    for (const id of path) {
      const actor = node('span', party[id]);
      actor.dataset.role = id === 'router' ? 'hub' : id;
      if ($('direction').childElementCount) $('direction').append(' → ');
      $('direction').append(actor);
    }
    $('verb').textContent = verb[entry.kind] + (entry.body.status ? ' · ' + entry.body.status : '');
    $('method').textContent = entry.method;
    const summary = $('interpretation');
    if (typeof entry.explanation === 'string') summary.textContent = entry.explanation;
    else {
      const { tools, events } = entry.explanation;
      const toolNames = tools.map((t) => t.name + ' v' + t.revision);
      summary.replaceChildren(node('span', '提供工具'), node('code', toolNames.join('、') || '无'));
      if (!events.length) summary.append(node('span', '事件'), node('code', '无'));
      for (const event of events) {
        summary.append(
          node('span', event.direction === 'emits' ? '发布事件' : '接收事件'),
          node('code', event.name + ' v' + event.revision)
        );
      }
    }
    $('pair').hidden = !entry.peer;
    if (entry.kind === 'changed') {
      const next = entries.find(
        (p) => p.kind === 'changed' && (p.from === entry.to || p.to === entry.from)
      );
      if (next) {
        $('pair').hidden = false;
        $('pair').textContent = '查看 ' + next.direction + ' 的增量';
        $('pair').onclick = () => show(next.index);
      }
    }
    if (entry.kind === 'event') {
      const other = entries.find(
        (p) => p.kind === 'event' && p.method === entry.method && p.to !== entry.to
      );
      if (other) {
        $('pair').hidden = false;
        $('pair').textContent = '查看发给 ' + party[other.to] + ' 的事件';
        $('pair').onclick = () => show(other.index);
      }
    }
    if (entry.peer) {
      $('pair').textContent = '查看' + verb[entry.peer.kind] + ' #' + pad(entry.peer.index + 1);
      $('pair').onclick = () => show(entry.peer.index);
    }
    $('wire-kind').textContent =
      entry.method === 'system.connect'
        ? 'CONTROL'
        : entry.raw.type === 'message' || entry.kind === 'changed'
          ? 'DELIVERY'
          : 'EXCHANGE';
    $('json').replaceChildren(tree(entry.raw, focus));
    $('json').scrollTop = 0;
    $('json').querySelector('.focused-contract')?.scrollIntoView({ block: 'start' });
    updateFoldButton();
    clearTimeout(copyTimer);
    $('copy-json').innerHTML = icon('copy') + '复制';
  }

  function choose(index, packetIndex, focus) {
    step = index;
    entries = packets(frames[index]);
    $('packet-step').value = String(index);
    $('packet-list').replaceChildren();
    $('pick-packet').replaceChildren();
    $('packet-count').textContent = entries.length + ' 条';
    if (dialog.classList.contains('with-sequence')) {
      drawSequence($('packet-chart'), [{ step, entries }], (_, n) => show(n));
    }
    for (const entry of entries) {
      const no = pad(entry.index + 1);
      const button = node('button');
      button.append(
        node('span', no, 'ordinal'),
        node('span', entry.label),
        node('small', entry.direction)
      );
      button.onclick = () => show(entry.index);
      $('packet-list').append(button);
      $('pick-packet').add(new Option(no + ' · ' + entry.label + ' · ' + entry.direction, entry.index));
    }
    for (const name of ['agent', 'human']) {
      const shortcut = $('from-' + name);
      const target = frames.findIndex(
        (f) => f.role === name && packets(f).some((p) => p.method === 'system.join')
      );
      shortcut.disabled = target === -1;
      shortcut.setAttribute('aria-pressed', String(target === step));
      shortcut.onclick = () => {
        const counterpart = packets(frames[target]).find(
          (p) =>
            p.method === selected.method &&
            p.kind === selected.kind &&
            (p.from === 'world') === (selected.from === 'world')
        );
        choose(target, counterpart?.index);
      };
    }
    const reverse = entries.find(
      (p) => p.method === 'capability.watch' && p.kind === 'response' && p.to === 'world'
    );
    show(packetIndex ?? reverse?.index ?? 0, focus);
  }

  function open(index, packetIndex, sequence = false, focus) {
    pause();
    const available = frames.map((f, i) => (packets(f).length ? i : null)).filter((i) => i !== null);
    if (!available.length) return;
    $('packet-step').replaceChildren(
      ...available.map((i) => new Option(pad(i + 1) + ' · ' + frames[i].title, i))
    );
    dialog.classList.toggle('with-sequence', sequence);
    $('packet-chart').replaceChildren();
    dialog.showModal();
    choose(available.includes(index) ? index : available.at(-1), packetIndex, focus);
    $('json').focus({ preventScroll: true });
  }

  $('packet-step').onchange = (event) => choose(Number(event.target.value));
  $('pick-packet').onchange = (event) => show(Number(event.target.value));
  $('copy-json').onclick = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(selected.raw, null, 2));
      $('copy-json').innerHTML = icon('check') + '已复制';
      copyTimer = setTimeout(() => ($('copy-json').innerHTML = icon('copy') + '复制'), 1300);
    } catch {
      if ($('json').querySelector('.fold[aria-expanded="false"]')) $('expand-json').click();
      window.getSelection().selectAllChildren($('json'));
    }
  };
  $('dismiss').onclick = () => dialog.close();
  dialog.onclick = (e) => {
    if (e.target === dialog) dialog.close();
  };
  dialog.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = selected.index + (e.key === 'ArrowLeft' ? -1 : 1);
      if (entries[next]) show(next);
    }
  });
  return { open, match, packets };
}
