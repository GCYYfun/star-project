// One row per captured envelope. Replies stay where the Hub observed them, even
// when another request and response took place inside the original exchange.
function drawSequence(chart, groups, select) {
  const columns = viaHub ? ['world', 'hub', 'agent', 'human'] : Object.keys(roles);
  const roleOf = (identity) => (identity === 'router' ? 'hub' : identity);
  const detail = chart === $('packet-chart');
  const head = document.createElement('div');
  head.className = 'seq-head';
  head.innerHTML = '<span>' + icon('braces') + (detail ? '传输顺序' : '点击查看 JSON') + '</span>';
  for (const role of columns) {
    const actor = document.createElement('strong');
    actor.dataset.role = role;
    actor.innerHTML = icon(role);
    actor.append(roles[role][0]);
    head.append(actor);
  }
  chart.replaceChildren(head);
  for (const { step, title, entries } of groups) {
    const group = document.createElement('div');
    group.className = 'seq-step';
    if (!detail) {
      const caption = document.createElement('h3');
      const count = document.createElement('small');
      count.textContent = entries.length + ' 条';
      caption.append(pad(step + 1) + ' · ' + title, count);
      group.append(caption);
    }
    const buttons = entries.map((entry) => {
      const { index, from, to, method, kind, label, direction } = entry;
      const path = viaHub ? entry.path : [from, to];
      const route = viaHub ? entry.route : direction;
      const row = document.createElement('button');
      row.className = 'seq-message';
      row.dataset.role = roleOf(from);
      row.dataset.kind = kind;
      row.setAttribute('aria-label', [pad(index + 1), route, label, method].join(' '));
      row.title = route + ' · ' + method;
      if (!detail) row.setAttribute('aria-haspopup', 'dialog');
      const name = document.createElement('span');
      const no = document.createElement('small');
      no.textContent = pad(index + 1);
      name.append(no, label);
      const track = document.createElement('span');
      track.className = 'seq-track';
      const lane = 100 / columns.length;
      const stops = path.map((id) => columns.indexOf(roleOf(id)));
      for (let n = 1; n < stops.length; n++) {
        const source = stops[n - 1];
        const target = stops[n];
        const leg = document.createElement('i');
        if (kind === 'response' || kind === 'outcome') leg.className = 'reply';
        if (kind === 'event' || kind === 'changed') leg.className = 'event';
        leg.innerHTML = icon(kind === 'event' || kind === 'changed' ? 'open-tip' : 'tip');
        leg.style.left = (Math.min(source, target) + 0.5) * lane + '%';
        leg.style.width = Math.abs(source - target) * lane + '%';
        if (target < source) leg.style.transform = 'scaleX(-1)';
        track.append(leg);
      }
      if (stops.length === 3) {
        track.classList.add('relayed');
        track.style.setProperty('--hub', (stops[1] + 0.5) * lane + '%');
      }
      const text = document.createElement('code');
      text.textContent = method;
      name.append(text);
      row.append(name, track);
      row.onclick = () => select(step, index);
      if (entry.peer) {
        const pair = () =>
          buttons[entry.peer.index].classList.toggle('paired', row.matches(':hover, :focus-visible'));
        row.onmouseenter = row.onmouseleave = row.onfocus = row.onblur = pair;
      }
      return row;
    });
    group.append(...buttons);
    chart.append(group);
  }
}

// Keep each contract tied to its original list or delta. No synthesized JSON.
function discoveryHistory() {
  const history = [];
  const positions = {};
  const agreements = {};
  let movement;
  for (let step = 0; step <= cursor; step++) {
    const packets = viewer.packets(frames[step]);
    for (const p of packets) {
      if (p.path.at(-1) !== p.to) continue;
      const who = p.to;
      if (p.method === 'world.move' && p.body.status === 'completed') {
        const from = positions[who];
        positions[who] = p.peer.body.params.x;
        if (step === cursor) movement = { who, from };
      }
      if (p.method === 'world.negotiate' && p.body.status === 'completed') {
        positions[who] = p.body.data.x;
        agreements[who] = { step, packet: p };
      }
      if (p.method === 'capability.watch' && p.body.output) {
        const view = p.body.output;
        const items = contracts(view).map((item) => ({ item, packet: p, step }));
        history.push({
          who,
          step,
          version: view.version,
          watch: view.watch_id,
          items,
          added: [],
          removed: [],
          packet: p
        });
      }
      if (p.method !== 'capability.changed') continue;
      const data = p.body;
      const last = history.findLast((h) => h.who === who && h.packet.from === p.from);
      if (
        !last ||
        last.watch !== data.watch_id ||
        last.version !== data.base_version ||
        data.version !== last.version + 1
      )
        continue;
      const removed = last.items.filter(({ item }) => {
        const group = item.direction ? 'events' : 'tools';
        return data.removed[group].some(
          (r) => r.name === item.name && r.revision === item.revision && r.direction === item.direction
        );
      });
      const added = contracts(data.added).map((item) => ({ item, packet: p, step }));
      const items = last.items.filter((i) => !removed.includes(i)).concat(added);
      history.push({
        who,
        step,
        version: data.version,
        watch: data.watch_id,
        items,
        added,
        removed,
        packet: p
      });
    }
  }
  return { history, positions, movement, agreements };
}

const contracts = (group) => [...group.tools, ...group.events];
function add(parent, type, text) {
  const part = document.createElement(type);
  part.textContent = text;
  parent.append(part);
  return part;
}

function renderCatalog(panel, state, current, worldSide) {
  panel.replaceChildren();
  panel.hidden = !current;
  if (!current) return;
  const { who: receiver, version, items, packet } = current;
  const source = roles[packet.from][0];
  const record = current;
  const added = current.step === cursor ? current.added : [];
  const removed = current.step === cursor ? current.removed : [];
  const tools = items.filter((i) => !i.item.direction);
  const events = items.filter((i) => i.item.direction);
  const ref = ({ step, packet }) =>
    (step === cursor ? '' : pad(step + 1) + '步 ') + '#' + pad(packet.index + 1);
  const open = ({ step, packet, item }) => viewer.open(step, packet.index, true, item);
  panel.dataset.role = receiver;
  panel.setAttribute('aria-label', roles[receiver][0] + ' 收到的契约');
  const heading = add(panel, 'button', '');
  heading.className = 'catalog-title';
  heading.innerHTML = icon(receiver);
  add(heading, 'strong', roles[receiver][0] + (!version ? ' 收到' : ' 目录 v' + version));
  add(heading, 'small', ref(record));
  heading.onclick = () => open(record);
  heading.title =
    record.packet.kind === 'changed' ? '查看本次增量报文' : '查看 ' + source + ' 返回的能力目录';
  add(
    heading,
    'span',
    '来自 ' + source + ' · ' + tools.length + ' 工具 · ' + events.length + ' 事件'
  ).className = 'catalog-source';
  const compact = add(heading, 'span', '');
  compact.className = 'compact-contracts';
  add(compact, 'code', tools.map((i) => i.item.name).join(' · ') || '未提供工具');
  add(
    compact,
    'code',
    events.length
      ? (worldSide ? '可接收 ' : '发布 ') + events.map((i) => i.item.name).join(' · ')
      : '无业务事件'
  );
  for (const [change, list] of [
    ['新增', added],
    ['收回', removed]
  ]) {
    if (list.length) add(compact, 'span', change + ' ' + list.map((i) => i.item.name).join('、'));
  }
  function contract(entry) {
    const { item, step } = entry;
    const button = add(panel, 'button', '');
    button.className = 'contract';
    add(button, 'code', item.name);
    const checks = frames[step].checks[receiver] || [];
    if (
      checks.some(
        ([name, revision, direction]) =>
          name === item.name && revision === item.revision && direction === item.direction
      )
    ) {
      button.classList.add('checked');
      button.insertAdjacentHTML('beforeend', icon('check'));
      button.setAttribute(
        'aria-label',
        item.name + ' v' + item.revision + ' 已核对' + (added.includes(entry) ? ' 新增' : '')
      );
    }
    if (added.includes(entry)) {
      button.classList.add('added');
      add(button, 'span', '新增');
    }
    add(button, 'small', 'v' + item.revision);
    button.title = '第 ' + pad(step + 1) + ' 步 · 查看 ' + item.name + ' 的 Schema';
    button.onclick = () => open(entry);
  }
  add(panel, 'h4', source + ' 提供的工具');
  if (!tools.length) add(panel, 'p', '未提供工具');
  tools.forEach(contract);
  add(panel, 'h4', source + (worldSide ? ' 可接收的事件' : ' 发布的事件'));
  if (!events.length) add(panel, 'p', '暂无可见事件');
  events.forEach(contract);
  if (removed.length) {
    add(panel, 'h4', '已收回 · 点击查看原契约').className = 'withdrawn';
    for (const old of removed) {
      const button = add(panel, 'button', '− ' + old.item.name);
      button.className = 'withdrawn';
      button.onclick = () => open(old);
    }
  }
  if (worldSide) {
    const log = add(panel, 'div', '');
    log.className = 'catalog-history';
    const title = add(log, 'h4', '目录接收记录');
    add(title, 'small', '工具 / 事件');
    for (const h of state.history) {
      if (h.who === 'world' && !h.version) continue;
      const count = h.items.filter((i) => !i.item.direction).length;
      const button = add(log, 'button', '');
      button.dataset.role = h.who;
      add(button, 'small', pad(h.step + 1));
      add(button, 'strong', roles[h.who][0]);
      add(button, 'code', 'v' + h.version);
      add(button, 'small', count + ' / ' + (h.items.length - count));
      button.title = '回看第 ' + pad(h.step + 1) + ' 步 · ' + roles[h.who][0] + ' 的目录';
      button.onclick = () => seek(h.step, h.who);
      if (h === state.selected) button.setAttribute('aria-current', 'step');
    }
    log.scrollTop = log.scrollHeight;
    const note = add(panel, 'p', '');
    note.className = 'catalog-note';
    const legend = add(note, 'strong', '');
    legend.innerHTML = icon('check');
    legend.append('接收方已核对契约');
    note.append('每行显示接收方及其获得的工具和事件数量。');
    return;
  }
  const agreement = state.agreements[receiver];
  if (!agreement) return;
  const follow = agreement.packet.peer.body.params.follow;
  const accepted = state.history.findLast((h) => h.who === 'world' && h.packet.from === receiver);
  const active = events.filter(
    ({ item }) =>
      accepted?.items.some(
        (entry) =>
          entry.item.name === item.name &&
          entry.item.revision === item.revision &&
          entry.item.direction === 'accepts'
      ) && follow.some((r) => r.name === item.name && r.revision === item.revision)
  );
  const result = add(panel, 'button', '');
  result.className = 'agreement';
  result.innerHTML = icon('check');
  add(result, 'strong', version ? '当前生效' : '订阅已确认');
  const evidence = version ? record : agreement;
  add(result, 'small', ref(evidence));
  add(
    result,
    'span',
    active.some((i) => i.item.name === 'beacon.changed') ? '信标事件' : '暂无业务事件'
  );
  result.onclick = () => open(evidence);
}

// The overview is for the observer. Only completed moves establish a new position.
function renderMovement(chart, { positions, movement, history }) {
  if (!movement || positions.human == null || positions.agent == null) return;
  const { who, from } = movement;
  const panel = add(chart, 'div', '');
  panel.className = 'movement';
  const line = add(panel, 'div', '');
  const other = who === 'agent' ? 'human' : 'agent';
  add(line, 'strong', roles[who][0] + '  x=' + from + ' → ' + positions[who]).dataset.role = who;
  add(line, 'span', roles[other][0] + '  停在 x=' + positions[other]).dataset.role = other;
  add(line, 'small', '相距 ' + Math.abs(positions.agent - positions.human) + ' 格');
  const track = add(panel, 'div', '');
  track.className = 'distance-track';
  for (let x = 0; x <= 6; x++) {
    const stop = add(track, 'span', String(x));
    if (x === 0) stop.title = '灯塔';
    for (const id of ['agent', 'human']) {
      if (positions[id] === x) add(stop, 'b', roles[id][0]).dataset.role = id;
    }
  }
  const updates = history.filter((h) => h.step === cursor && h.packet.kind === 'changed');
  if (!updates.length) add(panel, 'p', '目录未变 · 没有增量通知');
  for (const h of updates) {
    const changes = [
      ...h.added.map((i) => '+' + i.item.name),
      ...h.removed.map((i) => '−' + i.item.name)
    ];
    const link = add(
      panel,
      'button',
      roles[h.who][0] + '  v' + (h.version - 1) + ' → v' + h.version + '   ' + changes.join('   ')
    );
    link.onclick = () => viewer.open(h.step, h.packet.index, true);
    link.title = '查看 capability.changed 报文';
  }
}

// Show each provider's own delta, never infer one from the other.
function renderSwitch(chart, { history, positions }) {
  const changes = history.filter((h) => h.step === cursor && h.packet.kind === 'changed');
  const first = changes.find((h) => h.who === 'world' && h.packet.from === 'agent');
  if (!first) return;
  const second = changes.find((h) => h.who === 'human' && h.packet.from === 'world');
  const panel = add(chart, 'div', '');
  panel.className = 'switch-impact';
  const line = add(panel, 'div', '');
  line.className = 'fixed-positions';
  add(line, 'strong', '位置不变');
  add(line, 'span', 'Agent  x=' + positions.agent).dataset.role = 'agent';
  add(line, 'span', 'Human  x=' + positions.human).dataset.role = 'human';
  add(line, 'small', '相距 ' + Math.abs(positions.human - positions.agent) + ' 格');
  for (const h of [first, second]) {
    if (!h) {
      add(panel, 'p', 'Human 的可见目录未变，没有后续通知。');
      continue;
    }
    const btn = add(panel, 'button', '');
    btn.className = 'delta-link';
    btn.dataset.role = h.who;
    add(btn, 'small', '#' + pad(h.packet.index + 1));
    add(btn, 'strong', roles[h.who][0] + ' 收到');
    add(btn, 'code', 'v' + h.packet.body.base_version + ' → v' + h.version);
    const gained = h.added.length > 0;
    const contract = (gained ? h.added : h.removed)[0].item;
    add(btn, 'code', (gained ? '＋ ' : '− ') + contract.name).className = gained ? 'gain' : 'loss';
    btn.insertAdjacentHTML('beforeend', icon('braces'));
    btn.onclick = () => viewer.open(h.step, h.packet.index, true);
  }
  if (!frames[cursor].manual && second) {
    const actions = add(panel, 'div', '');
    actions.className = 'compare-switch';
    for (const [command, label] of [
      ['reply off', '暂停回复'],
      ['reply on', '恢复回复']
    ]) {
      const step = steps.findIndex((s) => s[1] === command);
      if (step < 0 || step >= total()) continue;
      const jump = add(actions, 'button', pad(step + 1) + '  ' + label);
      jump.setAttribute('aria-pressed', String(step === cursor));
      jump.onclick = () => seek(step);
    }
  }
}

function renderSequence() {
  if ($('sequence').hidden) return;
  const chart = $('seq-chart');
  const groups = [];
  let count = 0;
  let hops = 0;
  for (let step = singleStep ? cursor : 0; step >= 0 && step <= cursor; step++) {
    const frame = frames[step];
    const entries = viewer.packets(frame);
    if (!entries.length) continue;
    groups.push({ step, title: frame.title, entries });
    count += entries.length;
    for (const entry of entries) hops += entry.path.length - 1;
  }
  const state = discoveryHistory();
  const { history } = state;
  // A single move can change both directories. A history row identifies its recipient too.
  const changes = history.filter((h) => h.step === cursor && h.version);
  const direct = history.filter((h) => h.packet.from === 'world');
  const current =
    direct.findLast((h) => h.step === cursor && h.who === catalogRecipient) ||
    direct.findLast((h) => h.step === cursor && h.who === 'human') ||
    direct.at(-1);
  const switched = changes.find((h) => h.who === 'world');
  const reverse =
    switched || history.findLast((h) => h.who === 'world' && h.packet.from === current?.who);
  state.selected = catalogRecipient === 'world' ? reverse : current;
  renderCatalog($('world-catalog'), state, reverse, true);
  renderCatalog($('client-catalog'), state, current, false);
  $('seq-count').textContent = count + ' 条报文' + (viaHub ? ' · ' + hops + ' 跳' : '');
  drawSequence(chart, groups, (step, index) => viewer.open(step, index, true));
  if (!count) {
    const empty = document.createElement('p');
    empty.textContent = cursor <= 0 ? 'Hub 等待 World 接入，首条消息将在连接时出现。' : '等待本步报文…';
    chart.append(empty);
  }
  // Follow the start of the newest step, including on screens too short for all rows.
  const last = chart.lastElementChild;
  renderMovement(chart, state);
  renderSwitch(chart, state);
  chart.scrollTop = last.offsetTop - chart.firstElementChild.offsetHeight;
}

function showSequence(enabled) {
  $('grid').hidden = enabled;
  $('sequence').hidden = !enabled;
  $('term-view').setAttribute('aria-pressed', String(!enabled));
  $('seq-view').setAttribute('aria-pressed', String(enabled));
  renderSequence();
}

function setRange(only) {
  singleStep = only;
  $('seq-history').setAttribute('aria-pressed', String(!only));
  $('seq-only').setAttribute('aria-pressed', String(only));
  renderSequence();
}

function setRoute(enabled) {
  viaHub = enabled;
  $('seq-route').setAttribute('aria-pressed', String(enabled));
  $('seq-envelope').setAttribute('aria-pressed', String(!enabled));
  renderSequence();
}
