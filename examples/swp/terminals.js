'use strict';
const $ = (id) => document.getElementById(id);
const sourceHTML = '<!doctype html>\n' + document.documentElement.outerHTML;
const initial = $('data').textContent;
const { steps, record, sequence } = JSON.parse(initial);
const offline = record !== null;
const roles = {
  hub: ['Hub', '认证与路由'],
  world: ['World', '状态与裁决', ['light 3', 'light 5', 'light 7', 'light 10']],
  agent: [
    'Agent',
    '灯塔向导',
    [
      'reply off',
      'reply on',
      'beacon off',
      'beacon on',
      'world move 0',
      'world move 2',
      'world move 4',
      'world move 6'
    ]
  ],
  human: [
    'Human',
    '访客',
    [
      'world inspect',
      'world move 4',
      'world locate',
      'world move 2',
      'world move 3',
      'agent 你好',
      'agent 请帮我点亮信标',
      'agent light 5',
      'world move 6'
    ]
  ]
};
const labels = [
  '启动 Hub',
  '接入世界',
  '向导入场',
  '访客入场',
  '远处交谈',
  '远处调光',
  '发现定位',
  '开放交谈',
  '近处交谈',
  '委托点灯',
  '读回状态',
  '收回交谈',
  '再次交谈',
  '事件范围',
  '无变化',
  '向导走近',
  '原地问好',
  '暂停回复',
  '交谈被拒',
  '恢复回复',
  '再次问好',
  '向导走远'
];
const icon = (name) => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const pad = (n) => String(n).padStart(2, '0');
const panes = {};
let ws,
  timer,
  catalogRecipient,
  cursor = -1,
  goal = -1,
  singleStep = false,
  viaHub = true,
  playing = true,
  busy = false,
  error = '';
const frames = record ?? [];
const viewer = packetViewer({ $, frames, pause, icon, pad });
const total = () => (offline || frames.at(-1)?.manual ? frames.length : steps.length);
const latest = () => cursor === frames.length - 1;
const complete = () => cursor === total() - 1 && !busy;
const speed = () => 2850 / Number($('speed').value);

function zoom(role) {
  const selected = panes[role].section;
  const big = selected.classList.toggle('big');
  $('grid').classList.toggle('expanded', big);
  const button = selected.querySelector('.zoom');
  button.innerHTML = icon(big ? 'shrink' : 'expand');
  button.title = big ? '恢复四个终端' : '放大终端';
  button.setAttribute('aria-label', button.title + ' ' + roles[role][0]);
}

function closeMenus() {
  for (const menu of document.querySelectorAll('.menu')) menu.hidden = true;
}
function build(role, [name, description, presets]) {
  const section = document.createElement('section');
  section.dataset.role = role;
  section.setAttribute('aria-label', name + ' 终端');
  section.innerHTML = `<div class="bar">${icon(role)}<h3>${name}</h3><small>${description}</small>
    <div class="window-actions"><span class="state"></span>
    <button class="copy" title="复制当前输出" aria-label="复制 ${name} 输出">${icon('copy')}</button>
    <button class="zoom" title="放大终端" aria-label="放大终端 ${name}">${icon('expand')}</button></div></div>
    <div class="log" tabindex="0" aria-label="${name} 输出"></div>`;
  $('grid').append(section);
  const log = section.querySelector('.log');
  const state = section.querySelector('.state');
  panes[role] = { section, log, state };
  new ResizeObserver(() => {
    log.scrollTop = log.scrollHeight;
  }).observe(log);
  section.querySelector('.zoom').onclick = () => zoom(role);
  section.querySelector('.copy').onclick = async (e) => {
    const button = e.currentTarget;
    const text = [...log.querySelectorAll('code')].map((item) => item.textContent).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      button.innerHTML = icon('check');
      setTimeout(() => (button.innerHTML = icon('copy')), 1000);
    } catch {
      window.getSelection().selectAllChildren(log);
    }
  };
  if (offline || !presets) return;
  const form = document.createElement('form');
  form.innerHTML = `${icon('prompt')}<input autocomplete="off" spellcheck="false" maxlength="80" aria-label="${name} 命令" />
    <button type="button" title="常用命令" aria-label="${name} 常用命令">${icon('chevron')}</button>
    <button type="submit" title="发送" aria-label="发送 ${name} 命令">${icon('send')}</button>
    <div class="menu" hidden></div>`;
  const input = form.querySelector('input');
  const menu = form.querySelector('.menu');
  for (const text of presets) {
    const option = document.createElement('button');
    option.type = 'button';
    option.textContent = text;
    option.onclick = () => {
      input.value = text;
      closeMenus();
      input.focus();
    };
    menu.append(option);
  }
  form.querySelector('button').onclick = () => {
    pause();
    const open = menu.hidden;
    closeMenus();
    menu.hidden = !open;
  };
  input.onfocus = () => pause();
  form.onsubmit = (event) => {
    event.preventDefault();
    const command = input.value.trim();
    if (!command || busy || !latest() || error) return;
    pause();
    closeMenus();
    send({ role, command });
    input.value = '';
  };
  section.append(form);
  Object.assign(panes[role], { form, input });
}

function addRow(role, index, text, command = false) {
  const log = panes[role].log;
  const link = viewer.match(frames[index], role, text, command);
  const row = document.createElement(link ? 'button' : 'div');
  row.className = 'row' + (command ? ' command' : '') + (index === cursor ? ' active' : '');
  const number = document.createElement('i');
  number.textContent = pad(index + 1);
  const line = document.createElement('code');
  // Subprocess text is data, never markup.
  for (const token of text.split(
    /(\[[^\]]+\]|(?:system|world|guide|capability|catalog|beacon)\.[a-z]+)/g
  )) {
    if (token.startsWith('[') || /^[a-z]+\.[a-z]+$/.test(token)) {
      const span = document.createElement('span');
      span.className = /rejected|failed|未知|未送达|查询失败/.test(token)
        ? 'warn'
        : token[0] === '['
          ? 'tag'
          : 'method';
      span.textContent = token;
      line.append(span);
    } else line.append(token);
  }
  row.append(number, line);
  if (link) {
    row.title = '查看 ' + link.method + ' 报文';
    row.setAttribute('aria-haspopup', 'dialog');
    row.onclick = () => viewer.open(index, link.index);
    row.insertAdjacentHTML('beforeend', icon('braces'));
  }
  log.append(row);
}

function renderLogs() {
  const started = new Set();
  for (const { log } of Object.values(panes)) log.replaceChildren();
  frames.slice(0, cursor + 1).forEach((frame, index) => {
    started.add(frame.role);
    addRow(frame.role, index, frame.input, true);
    for (const [role, line] of frame.lines) addRow(role, index, line);
  });
  for (const [role, { log, section }] of Object.entries(panes)) {
    section.querySelector('.copy').disabled = !started.has(role);
    if (started.has(role)) {
      log.scrollTop = log.scrollHeight;
      continue;
    }
    const waiting = document.createElement('div');
    waiting.className = 'waiting';
    waiting.textContent = '等待启动 ' + roles[role][0] + '…';
    log.append(waiting);
  }
}

function timeline() {
  const nav = $('timeline');
  const count = total();
  const start = Math.max(0, Math.min(cursor - 8, count - steps.length));
  nav.replaceChildren();
  for (let i = start; i < Math.min(count, start + steps.length); i++) {
    const button = document.createElement('button');
    button.title = pad(i + 1) + ' · ' + (frames[i]?.title || steps[i][2]);
    button.setAttribute('aria-label', button.title);
    if (i === cursor) button.setAttribute('aria-current', 'step');
    if (i < cursor) button.classList.add('past');
    const label = document.createElement('span');
    label.textContent = frames[i]?.manual ? '手动 ' + pad(i + 1) : labels[i];
    button.append(label);
    button.onclick = () => seek(i);
    nav.append(button);
  }
}

function controls() {
  const frame = frames[cursor];
  const history = !latest() || offline;
  $('status').textContent = error
    ? '连接中断'
    : offline
      ? '离线回放'
      : history
        ? '历史回看'
        : busy
          ? '执行中'
          : complete()
            ? '可交互'
            : playing
              ? '实时演示'
              : '已暂停';
  $('status').dataset.kind = error ? 'error' : history ? 'history' : 'live';
  $('counter').textContent = pad(cursor + 1) + ' / ' + pad(total());
  $('title').textContent = frame?.title || '正在接入本机';
  $('note').textContent =
    error ||
    (offline && complete()
      ? '本轮回放结束。选择任意步骤回看四个终端的输出。'
      : frame?.note || '准备四个独立进程…');
  $('note').classList.toggle('error', !!error);
  $('back').disabled = cursor < 1;
  $('forward').disabled = complete() || (latest() && !!error);
  $('toggle').innerHTML = playing
    ? icon('pause') + '暂停演示'
    : complete()
      ? icon('restart') + '从头回看'
      : icon('play') + '继续播放';
  $('toggle').disabled = error && frames.length === 0;
  $('save').disabled = !frames.length || busy;
  $('inspect').disabled = !frames.some((f) => f.packets?.length);
  $('reset').hidden = $('save').hidden = offline;
  for (const [index, role] of Object.keys(roles).entries()) {
    const { state, input, form } = panes[role];
    const starting = index === cursor && busy && latest();
    state.classList.toggle('connected', index <= cursor && !starting && !error);
    state.textContent =
      index > cursor
        ? '待启动'
        : error
          ? '已断开'
          : starting
            ? '启动中'
            : role === 'hub'
              ? '监听中'
              : '已连接';
    if (!input) continue;
    const disabled = cursor < 3 || history || !!error;
    input.disabled = disabled;
    form.querySelector('button').disabled = disabled;
    form.querySelector('[type="submit"]').disabled = disabled || busy;
    input.placeholder = history
      ? '回看中'
      : cursor < 3
        ? '等待四端就绪'
        : role === 'world'
          ? 'light 3'
          : role === 'agent'
            ? 'reply off'
            : 'world inspect';
  }
  timeline();
}

function pause() {
  clearTimeout(timer);
  goal = -1;
  playing = false;
  controls();
}
function send(data) {
  if (ws?.readyState !== WebSocket.OPEN || busy) return;
  busy = true;
  ws.send(JSON.stringify(data));
  controls();
}
function display(index, recipient) {
  cursor = index;
  catalogRecipient = recipient;
  closeMenus();
  renderLogs();
  renderSequence();
  controls();
}
function schedule() {
  clearTimeout(timer);
  if (busy) return;
  if (goal > cursor) return advance();
  goal = -1;
  if (complete()) playing = false;
  controls();
  if (playing) timer = setTimeout(advance, speed());
}
function advance() {
  if (busy) return;
  if (!latest()) {
    display(cursor + 1);
    schedule();
  } else if (!complete() && !offline && !error) {
    send({ action: 'next' });
  } else pause();
}
function seek(index, recipient) {
  pause();
  if (index < 0 || index >= total()) return;
  if (index < frames.length) display(index, recipient);
  else if (!error) {
    goal = index;
    display(frames.length - 1);
    advance();
  }
}
function toggle() {
  if (playing) return pause();
  if (complete()) display(0);
  playing = true;
  goal = -1;
  schedule();
}
function connect() {
  clearTimeout(timer);
  ws?.close();
  cursor = goal = -1;
  frames.length = 0;
  for (const { input } of Object.values(panes)) if (input) input.value = '';
  busy = false;
  playing = true;
  error = '';
  display(-1);
  const socket = (ws = new WebSocket('ws://' + location.host + '/session'));
  socket.onopen = () => {
    if (socket !== ws) return;
    const start = Number(location.hash.match(/^#sequence\/(\d+)$/)?.[1]);
    if (start >= 1 && start <= steps.length) {
      setRange(true);
      seek(start - 1);
    } else advance();
  };
  socket.onmessage = (event) => {
    if (socket !== ws) return;
    const message = JSON.parse(event.data);
    if (message.frame) {
      frames.push({ ...message.frame, lines: [] });
      display(frames.length - 1);
    } else if (message.line) {
      frames.at(-1).lines.push(message.line);
      if (latest()) {
        const [role, text] = message.line;
        addRow(role, cursor, text);
        const log = panes[role].log;
        log.scrollTop = log.scrollHeight;
      }
    } else if (message.done) {
      frames.at(-1).packets = message.packets;
      frames.at(-1).paths = message.paths;
      frames.at(-1).checks = message.checks;
      busy = false;
      if (latest()) {
        renderLogs();
        renderSequence();
      }
      schedule();
    } else if (message.invalid) {
      busy = false;
      pause();
      $('note').textContent = message.invalid;
    } else if (message.error) {
      error = message.error;
      socket.close();
    }
  };
  socket.onclose = () => {
    if (socket !== ws) return;
    busy = false;
    error ||= '本机连接已断开。检查演示服务后，点击「重新运行」。';
    pause();
  };
}

for (const [role, info] of Object.entries(roles)) build(role, info);
$('term-view').onclick = () => showSequence(false);
$('seq-view').onclick = () => showSequence(true);
$('seq-only').onclick = () => setRange(true);
$('seq-history').onclick = () => setRange(false);
$('seq-route').onclick = () => setRoute(true);
$('seq-envelope').onclick = () => setRoute(false);
$('inspect').onclick = () => viewer.open(cursor, undefined, !$('sequence').hidden);
$('reset').onclick = connect;
$('back').onclick = () => seek(cursor - 1);
$('forward').onclick = () => seek(cursor + 1);
$('toggle').onclick = toggle;
$('speed').onchange = schedule;
$('save').onclick = () => {
  const snapshot = { steps, record: frames };
  if (!$('sequence').hidden) snapshot.sequence = { cursor, singleStep, viaHub, catalogRecipient };
  const payload = JSON.stringify(snapshot).replaceAll('<', '\\u003c');
  const file = new Blob([sourceHTML.replace(initial, () => payload)], {
    type: 'text/html;charset=utf-8'
  });
  const a = document.createElement('a');
  a.download = 'SWP-四终端回放.html';
  a.href = URL.createObjectURL(file);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
};
document.addEventListener('click', (event) => {
  if (!event.target.closest('form')) closeMenus();
});
document.addEventListener('keydown', (event) => {
  if ($('inspector').open) return;
  if (event.key === 'Escape') {
    closeMenus();
    document.querySelector('.big .zoom')?.click();
    return;
  }
  if (event.target.closest('input,select,button') || event.altKey || event.ctrlKey || event.metaKey)
    return;
  if (event.key === 'ArrowLeft') seek(cursor - 1);
  else if (event.key === 'ArrowRight') seek(cursor + 1);
  else if (event.code === 'Space') toggle();
  else return;
  event.preventDefault();
});
if (sequence) {
  setRange(sequence.singleStep);
  setRoute(sequence.viaHub);
}
showSequence(!!sequence || /^#sequence(?:\/\d+)?$/.test(location.hash));
if (offline) {
  playing = !sequence;
  display(sequence?.cursor ?? 0, sequence?.catalogRecipient);
  schedule();
} else connect();
