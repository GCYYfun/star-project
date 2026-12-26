const $ = (id) => document.getElementById(id);
const { stats, cases, runs, film } = JSON.parse($('runs').textContent);
const families = [...new Set(cases.map((c) => c.kind))];
const family = $('family'),
  scene = $('scene'),
  time = $('time'),
  views = $('views');
const magnet = (c) => c.kind === 'Magnetic UI';
let item,
  frame = 0,
  playback;
const format = (t) => (t / 1000).toFixed(3) + ' s';
const addOption = (select, label, value) => select.add(new Option(label, value));
for (const key of families) addOption(family, key, key);
$('movie').hidden = !film;
if (film) {
  $('timeline').hidden = false;
  const total = (k) => film.reduce((n, c) => n + c[k], 0);
  $('totals').textContent =
    '视频逐帧对照 · ' +
    film.length +
    ' 段 · ' +
    total('states') +
    ' / ' +
    total('frames') +
    ' 帧状态一致';
  for (const clip of film) {
    const row = document.createElement('li'),
      link = document.createElement('a');
    link.href = 'film/AUI.mp4#t=' + clip.start;
    link.textContent = clip.title + ' · ' + clip.caption;
    row.append(link);
    const stats = document.createElement('span');
    stats.textContent =
      '状态相同 ' +
      clip.states +
      ' / ' +
      clip.frames +
      ' · 画面相同 ' +
      clip.exact +
      ' / ' +
      clip.frames +
      ' · 最大色差 ' +
      clip.peak;
    row.append(stats);
    if (clip.sources) {
      const links = document.createElement('span');
      for (const [i, src] of clip.sources.entries()) {
        if (!/^differences\/[a-z0-9-]+\.png$/.test(src)) continue;
        const a = document.createElement('a');
        a.href = 'film/' + src;
        a.textContent = i ? 'Svelte 截图' : '原版截图';
        links.append(a);
      }
      row.append(links);
    }
    $('clips').append(row);
  }
}
const revision = runs[0].revision;
$('source').href = 'https://github.com/Jakubantalik/Libraries.dev/tree/' + revision;
$('source').textContent = 'Libraries.dev  ·  ' + revision.slice(0, 7);
function count(n, label) {
  const row = document.createElement('span'),
    value = document.createElement('b');
  value.textContent = n;
  row.append(value, label);
  $('summary').append(row);
}
count(cases.filter((c) => !magnet(c)).length, '画面对照场景');
count(stats.states + ' / ' + stats.paired, '采样状态一致');
count(stats.exact + ' / ' + stats.paired, '采样画面一致');
if (stats.frames) count((stats.error / stats.frames).toFixed(2) + ' px', '磁吸平均位移差');
const observations = {
  BorderBeam: '边光沿真实控件的圆角移动。观察关闭尚未结束时再次激活的顺序，以及按钮能否继续响应。',
  ThinkingOrb: '时间决定粒子相位，任务阶段决定几何形态。改变文本或指针位置时，动画应继续推进。',
  Liquid: '前景控件与 SVG 轮廓共用位移。观察反向移动时的衔接、点击位置和松手后的形变。',
  LiquidMenu: '按钮分时展开，一起收回。观察选项命中、收回时的下沉，以及提前再次点击时的起点。',
  LiquidSlider: '滑块位置跟随指针，轮廓随速度拉伸。快速换向后检查拖尾，松开后滑块保留当前值。',
  LiquidCard: '拖动速度影响卡片弯曲，松开后逐渐回弹。留意内容和轮廓的相对位置。',
  LiquidImages: '两张图片分别响应拖动。靠近时轮廓和颜色逐渐融合，分开后各自恢复。',
  VoiceBeam: '振幅驱动底部光带，动画时钟独立推进。观察音量变化、暂停以及输入框和控制按钮的响应。',
  VoiceRing: '声环把聆听、处理与说话映射成不同运动。对照方向和振幅更新时形变是否连续。',
  VoiceOrb: '球体形态、音量和指针共同决定下一帧。留意切换轮廓与主题时的几何和颜色。',
  DistortionWave: '波纹衔接前后两面内容。观察触发时机、波纹起点和切换后实际可操作的按钮。',
  BotAvatar: '姿态、材质与视线分别响应状态和指针。对话示例中还可观察等待结束后正文出现的节奏。',
  MetalFx: '局部指针位置驱动金属弯曲和邻近反射。观察离开控件后光泽和形状的恢复。',
  ImageGeneration: '加载、显影和展示分属不同阶段。检查重新选图后，旧图的迟到结果是否会覆盖新图。',
  'Voice position': '方向和距离来自演示脚本。对照位置、标注和暂停恢复后的连续性。',
  'Mood recognition': '脚本输入驱动表情和界面反馈。观察阶段切换时提示内容与控件是否同步。',
  'Magnetic UI':
    '位置、转角与回弹共同表达受力反馈。优先看横向拖动和绕屏拖动，快速换向时两条轨迹仍有差异。'
};
function sceneTitle(c) {
  const run = runs[c.run];
  if (magnet(c))
    return c.name === 'circle'
      ? '绕屏拖动'
      : c.name === 'drag'
        ? '横向拖动'
        : '固定磁极  (' + c.name + ')';
  if (c.width) return c.width + ' px · ' + (c.name === 'mood' ? '结账演示' : '声源移动');
  return c.name.slice(c.kind.length + 1).replaceAll('-', ' ') + ' · ' + run.deviceScaleFactor + '×';
}
function showFamily(i) {
  family.value = cases[i].kind;
  scene.replaceChildren();
  cases.forEach((c, index) => {
    if (c.kind === family.value) addOption(scene, sceneTitle(c), index);
  });
  scene.value = String(i);
  select();
}
function stop() {
  clearInterval(playback);
  playback = undefined;
  $('play').textContent = '播放采样';
}
function select() {
  stop();
  item = cases[Number(scene.value)];
  const kind = item.kind.replace(/(Demo|Label)$/, '').replace(/^Metal(Badge|Text)$/, 'MetalFx');
  $('observation').textContent = observations[kind] ?? '对照相同输入下的状态与事件顺序。';
  const run = runs[item.run];
  const physics = magnet(item);
  if (location.hash !== '#' + scene.value) history.replaceState(null, '', '#' + scene.value);
  time.max = item.frames.length - 1;
  views.classList.toggle('physics', physics);
  const w = physics ? run.screen.right : (item.width ?? item.viewport?.width ?? run.viewport.width);
  const h = physics
    ? run.screen.bottom
    : item.width
      ? Math.round((item.name === 'mood' ? 520 : 760) * Math.min(1, w / 880))
      : (item.viewport?.height ?? run.viewport.height);
  views.style.setProperty('--ratio', w + ' / ' + h);
  views.style.setProperty('--max', 2 * w + 'px');
  views.style.setProperty('--one', w + 'px');
  $('baseline').textContent = physics ? '原版位移' : '原版 · React';
  $('env').textContent =
    (physics
      ? '指针模拟 · 16 ms 步长'
      : 'Chromium ' +
        run.browser +
        (run.webgl ? ' · ' + run.webgl : '') +
        ' · ' +
        w +
        ' × ' +
        h +
        ' CSS px · ' +
        (run.deviceScaleFactor ?? 1) +
        '×') +
    ' · ' +
    item.frames.length +
    ' 个采样点';
  $('raw').href = run.folder + '/results.json';
  $('explain').textContent = physics
    ? '按相同布局绘制的轨迹示意图。两边使用同一组指针输入，AUI 采用独立弹簧模拟。原版和 AUI 的回弹耗时分别为 ' +
      item.original.settleMs +
      ' ms 和 ' +
      item.svelte.settleMs +
      ' ms。该场景所有控件的平均位移差为 ' +
      item.mean.toFixed(2) +
      ' px。' +
      (item.heldMean == null
        ? ''
        : '按住期间的平均位移差为 ' +
          item.heldMean.toFixed(2) +
          ' px，平均角度差为 ' +
          item.heldAngle.toFixed(2) +
          '°。单个控件的最大位移差为 ' +
          item.maxDistance.toFixed(2) +
          ' px。')
    : '每帧为真实浏览器截图。播放时等间隔展示采样点，右侧时间为实际采样时刻。' +
      (item.width
        ? '用预设输入回放公开演示，无设备推断。'
        : '组件使用相同参数、时钟、操作和测试素材。全部对照中含 ' +
          stats.empty +
          ' 对尚未出现内容的入场帧。') +
      ' 可用方向键逐帧切换。';
  const peak = $('peak');
  const delta = (f) => (physics ? f.maxDistance : f.changed || Number(!!f.diff.length));
  const worst = Math.max(...item.frames.map(delta));
  peak.hidden = !worst;
  if (worst) {
    peak.textContent = physics ? '查看位移差最大的一帧' : '查看差异最大的一帧';
    peak.onclick = () => {
      stop();
      draw(item.frames.findIndex((f) => delta(f) === worst));
    };
  }
  const visible = item.frames.findIndex((f) => f.visible);
  draw(physics ? 49 : Math.max(0, visible));
}
function drawMagnet(canvas, bodies, point, run) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, 320, 432);
  const labels = [
    'Libraries',
    '···',
    '☰',
    'N  S',
    'Magnetic UI',
    'Drag to pull · Release to return',
    'Preview       Documentation'
  ];
  bodies.forEach(([dx, dy, angle], i) => {
    const [l, t, w, h] = run.layout[i];
    const x = l + w / 2,
      y = t + h / 2;
    ctx.save();
    ctx.strokeStyle = '#38383b';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.roundRect(l, t, w, h, 10);
    ctx.stroke();
    ctx.setLineDash([]);
    if (Math.abs(dx) + Math.abs(dy) > 1) {
      ctx.strokeStyle = '#66d9bd85';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
    ctx.translate(x + dx, y + dy);
    ctx.rotate(angle);
    ctx.fillStyle = i === 3 ? '#824f47' : '#27272a';
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 10);
    ctx.fill();
    ctx.fillStyle = '#ededed';
    ctx.font = '500 ' + (i === 4 ? 23 : 13) + 'px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[i], 0, 0);
    ctx.restore();
  });
  if (point) {
    ctx.fillStyle = '#f6a288';
    ctx.beginPath();
    ctx.arc(Math.max(6, Math.min(314, point.x)), Math.max(6, Math.min(426, point.y)), 5, 0, Math.PI * 2);
    ctx.fill();
  }
}
function describe(f) {
  if (f.toggle) return f.left.playing === 'true' ? '恢复演示' : '暂停演示';
  if (f.point !== undefined)
    return f.point
      ? '按住 · ' + Math.round(f.point.x) + ', ' + Math.round(f.point.y)
      : f.at < 80
        ? '初始位置'
        : '松开 · 回弹';
  if (!f.visible) return '入场中 · 两边尚未显示内容';
  if (!f.step)
    return (
      f.left.reading ||
      [f.left.source, f.left.clock, ...(f.left.values ?? [])].filter(Boolean).join('  ·  ')
    );
  const s = f.step;
  if (s.props) return '调整 ' + Object.keys(s.props).join('、');
  if (s.input != null) return s.input ? '输入 “' + s.input + '”' : '清空输入';
  if (s.pointer)
    return (s.down ? '按下指针 · ' : s.up ? '松开指针 · ' : '指针移至 ') + s.pointer.join(', ');
  if (s.cta) return '按下操作按钮';
  if (s.click) return '点击' + (s.click === true ? '中心' : ' ' + s.click.join(', '));
  if (s.down) return '按下指针';
  if (s.up) return '松开指针';
  if (s.method) return s.method + '()';
  return '推进 ' + s.ms + ' ms';
}
function draw(next) {
  frame = Math.max(0, Math.min(item.frames.length - 1, next));
  const f = item.frames[frame];
  time.value = String(frame);
  $('at').textContent = frame + 1 + ' / ' + item.frames.length + ' · ' + format(f.at);
  $('prev').disabled = frame === 0;
  $('next').disabled = frame === item.frames.length - 1;
  $('action').textContent = describe(f);
  const badge = $('diff');
  if (magnet(item)) {
    badge.className = 'review';
    badge.textContent =
      '平均位移差 ' +
      f.error.toFixed(2) +
      ' px' +
      (f.maxDistance == null ? '' : ' · 最大 ' + f.maxDistance.toFixed(2) + ' px') +
      (f.rotation == null ? '' : ' · 角度差 ' + f.rotation.toFixed(2) + '°');
    const [a, b] = views.querySelectorAll('canvas');
    drawMagnet(a, f.original, f.point, runs[item.run]);
    drawMagnet(b, f.svelte, f.point, runs[item.run]);
    $('details').textContent = JSON.stringify(f, null, 2);
  } else {
    $('original').src = $('svelte').src = f.file;
    badge.className = f.changed || f.diff.length ? 'review' : '';
    badge.textContent =
      (f.diff.length ? '差异 ' + f.diff.join('、') : '状态一致') + ' · ' + f.changed + ' 个不同像素';
    const info = {
      初始参数: item.props,
      当前操作: f.step,
      原版: f.left,
      Svelte: f.right,
      最大通道差: f.peak,
      平均通道差: f.mean
    };
    $('details').textContent = JSON.stringify(info, null, 2);
  }
}
function step(delta) {
  stop();
  draw(frame + delta);
}
family.onchange = () => showFamily(cases.findIndex((c) => c.kind === family.value));
scene.onchange = select;
time.oninput = () => {
  stop();
  draw(Number(time.value));
};
$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('nextCase').onclick = () => {
  const ordered = families.flatMap((kind) =>
    cases.map((c, i) => (c.kind === kind ? i : null)).filter((i) => i !== null)
  );
  showFamily(ordered[(ordered.indexOf(Number(scene.value)) + 1) % ordered.length]);
};
$('play').onclick = () => {
  if (playback) return stop();
  if (frame === item.frames.length - 1) draw(0);
  $('play').textContent = '暂停';
  playback = setInterval(
    () => {
      draw(frame + 1);
      if (frame === item.frames.length - 1) stop();
    },
    magnet(item) ? 32 : 620
  );
};
function mode() {
  const overlay = $('mode').value === 'overlay';
  $('scrub').hidden = !overlay;
  views.classList.toggle('overlay', overlay);
}
$('mode').onchange = mode;
$('split').oninput = () => views.style.setProperty('--cut', $('split').value + '%');
document.addEventListener('keydown', (e) => {
  if (e.target.matches('select,input') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault();
    step(e.key === 'ArrowLeft' ? -1 : 1);
  }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});
if (innerWidth < 660) $('mode').value = 'overlay';
mode();
const chosen = location.hash
  ? Number(location.hash.slice(1))
  : cases.findIndex((c) => c.name === 'VoiceRing-ring');
showFamily(cases[chosen] ? chosen : 0);
