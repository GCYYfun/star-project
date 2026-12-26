// Build a local-only viewer. Images stay next to the page and only the
// displayed frame is loaded. Raw event logs remain in each results.json.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const base = resolve(process.argv[2] ?? 'test-results/aui');
const template = fileURLToPath(new URL('./report/', import.meta.url));
const asset = (name) => readFileSync(join(template, name), 'utf8');
const runs = [];
const cases = [];
const stats = { paired: 0, exact: 0, empty: 0, states: 0, peak: 0, frames: 0, travel: 0, error: 0 };
for (const folder of ['motion', 'motion-2x', 'showcases', 'showcases-small', 'magnet']) {
  const path = join(base, folder, 'results.json');
  if (!existsSync(path)) continue;
  const { screen, layout, revision, browser, webgl, deviceScaleFactor, viewport, results } = JSON.parse(
    readFileSync(path, 'utf8')
  );
  if (!revision || !results?.length || runs.some((run) => run.revision !== revision))
    throw new Error(path);
  const index =
    runs.push({ folder, screen, layout, revision, browser, webgl, deviceScaleFactor, viewport }) - 1;
  for (const example of results) {
    const { name, width, kind, props, frames } = example;
    if (!frames.length) throw new Error('缺少画面 ' + name);
    if (folder === 'magnet') {
      cases.push({ run: index, kind: 'Magnetic UI', ...example });
      stats.frames += frames.length;
      stats.error += frames.reduce((n, f) => n + f.error, 0);
      stats.travel = Math.max(
        stats.travel,
        Math.abs(example.original.settleMs - example.svelte.settleMs)
      );
      continue;
    }
    const group = kind ?? (name === 'mood' ? 'Mood recognition' : 'Voice position');
    let time = 0;
    const rows = frames.map((f) => {
      if (!/^[a-zA-Z0-9_.-]+\.png$/.test(f.file) || !existsSync(join(base, folder, f.file)))
        throw new Error('缺少画面 ' + f.file);
      const { pixels, diff, original: ref, svelte, step, at } = f;
      stats.paired++;
      if (!pixels.changed) stats.exact++;
      if (!pixels.left && !pixels.right) stats.empty++;
      if (diff.length === 0) stats.states++;
      stats.peak = Math.max(stats.peak, pixels.changed);
      time = step ? time + step.ms : typeof at === 'number' ? at : time;
      const trace = (side) =>
        step
          ? {
              events: side.events,
              level: side.levels?.at(-1)?.[1],
              samples: side.levels?.length,
              hit: side.hit,
              wave: side.wave,
              demo: side.demo,
              active: side.active,
              blobs: side.blobs?.length ? side.blobs : undefined
            }
          : name === 'mood'
            ? {
                playing: side.playing,
                state: side.state,
                agreed: side.agreed,
                paid: side.paid,
                position: side.position,
                reading: side.reading
              }
            : {
                playing: side.playing,
                source: side.source,
                clock: side.clock,
                live: side.live,
                large: side.large,
                values: side.values
              };
      return {
        file: folder + '/' + f.file,
        at: time,
        toggle: at === 'toggle',
        step,
        changed: pixels.changed,
        visible: pixels.left + pixels.right > 0,
        peak: pixels.max,
        mean: pixels.mean,
        diff,
        left: trace(ref),
        right: trace(svelte)
      };
    });
    cases.push({
      run: index,
      name,
      kind: group,
      props,
      width,
      viewport: example.viewport,
      frames: rows
    });
  }
}
if (!cases.length) throw new Error('请先运行原版与 AUI 的对照脚本');
let film;
if (existsSync(join(base, 'film/AUI.mp4')) && existsSync(join(base, 'film/timeline.json'))) {
  const { revision, fps, measures } = JSON.parse(readFileSync(join(base, 'film/timeline.json'), 'utf8'));
  if (revision !== runs[0].revision) throw Error('录像与对照使用了不同版本');
  let offset = 0;
  film = measures.map(({ name, title, caption, frames, exact }) => {
    const start = offset / fps;
    offset += frames.length;
    const worst = frames.reduce((peak, frame) => (frame.max > peak.max ? frame : peak));
    return {
      name,
      title,
      caption,
      start,
      exact,
      frames: frames.length,
      peak: worst.max,
      sources: worst.sources,
      states: frames.filter((f) => f.diff.length === 0).length
    };
  });
}
const payload = JSON.stringify({ stats, cases, runs, film }).replaceAll('<', '\\u003c');
writeFileSync(
  join(base, 'index.html'),
  asset('index.html')
    .replace('/* styles */', () => asset('report.css'))
    .replace('/* data */', () => payload)
    .replace('/* application */', () => asset('report.js'))
);
console.log('对照页', join(base, 'index.html'));
console.log(
  '场景',
  cases.length,
  '成对画面',
  stats.paired,
  '相同',
  stats.exact,
  '两侧空白',
  stats.empty,
  '状态相同',
  stats.states
);
if (stats.frames)
  console.log(
    '磁吸',
    stats.frames,
    '步',
    '平均偏差',
    (stats.error / stats.frames).toFixed(3),
    'px',
    '最大回弹耗时差',
    stats.travel,
    'ms'
  );
