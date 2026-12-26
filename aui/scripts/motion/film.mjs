// Playback proof is optional. FFmpeg and React are used by this script only.
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reel, inputAt } from './reel.mjs';
import { fontCSS, loadInter } from '../browser.mjs';

const fps = 30;
const frameTime = (n) => Math.round((n * 1000) / fps);
const number = (n) => String(n).padStart(2, '0');

// Receives two unmodified screenshots. The two cards share a scale. The
// pointer marker is composited only after measurement, never inside a demo.
async function paint({
  images,
  title,
  caption,
  zoom = 1,
  position,
  progress,
  pointer,
  pressed,
  time,
  ratio
}) {
  const photos = await Promise.all(
    images.map(async (bytes) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + bytes;
      await img.decode();
      return img;
    })
  );
  const [left, right] = photos;
  const { width: w, height: h } = left;
  if (w !== right.width || h !== right.height) throw Error('尺寸不一致');
  const raw = document.createElement('canvas');
  raw.width = w;
  raw.height = h;
  const a = raw.getContext('2d', { willReadFrequently: true });
  const pixels = photos.map((img) => {
    a.drawImage(img, 0, 0);
    return a.getImageData(0, 0, w, h).data;
  });
  let changed = 0,
    max = 0;
  const [a1, a2] = pixels;
  for (let i = 0; i < a1.length; i += 4) {
    if (a1[i] === a2[i] && a1[i + 1] === a2[i + 1] && a1[i + 2] === a2[i + 2]) continue;
    changed++;
    max = Math.max(
      max,
      Math.abs(a1[i] - a2[i]),
      Math.abs(a1[i + 1] - a2[i + 1]),
      Math.abs(a1[i + 2] - a2[i + 2])
    );
  }
  const c = document.querySelector('canvas'),
    g = c.getContext('2d');
  const ink = '#fafafa',
    muted = '#a5a5a8',
    accent = '#99e3c3';
  function word(value, x, y, size, weight = 500, color = ink, align = 'left') {
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.font = weight + ' ' + size + 'px Inter, "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText(value, x, y);
  }
  const box = (x, y, width, height, r, fill, edge) => {
    g.beginPath();
    g.roundRect(x, y, width, height, r);
    g.fillStyle = fill;
    g.fill();
    if (edge) {
      g.strokeStyle = edge;
      g.lineWidth = 2;
      g.stroke();
    }
  };
  g.fillStyle = '#0b0b0c';
  g.fillRect(0, 0, c.width, c.height);
  word(position, 64, 80, 26, 500, muted);
  word(title, 205, 80, 50, 600);
  g.save();
  g.translate(1706, 55);
  g.scale(1.84, 1.84);
  g.fillStyle = ink;
  g.fill(new Path2D('M0 24 12 0h6L6 24zm10 0 9-18 11 18h-7l-4-7-3 7z'));
  g.restore();
  word('AUI', 1774, 80, 43, 600);
  for (const [i, img] of photos.entries()) {
    const x = 60 + i * 912;
    box(x, 146, 888, 774, 38, '#111', '#303032');
    g.save();
    g.clip();
    const k = zoom * Math.min(868 / w, 670 / h);
    const dx = x + 444 - (k * w) / 2,
      dy = 568 - (k * h) / 2;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, dx, dy, w * k, h * k);
    if (pointer) {
      const [mx, my] = pointer.map((z, j) => z * ratio * k + (j ? dy : dx));
      g.beginPath();
      g.arc(mx, my, pressed ? 12 : 10, 0, Math.PI * 2);
      g.fillStyle = pressed ? 'rgba(153,227,195,.94)' : 'rgba(255,255,255,.4)';
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,.94)';
      g.lineWidth = 2.5;
      g.stroke();
      if (pressed) {
        g.beginPath();
        g.arc(mx, my, 21, 0, Math.PI * 2);
        g.lineWidth = 2;
        g.strokeStyle = 'rgba(153,227,195,.63)';
        g.stroke();
      }
    }
    g.restore();
    word(i ? 'AUI' : 'Libraries.dev', x + 40, 201, 32, 600);
    word(i ? 'Svelte 5' : 'React 18', x + 848, 201, 26, 500, muted, 'right');
  }
  word(caption, 64, 984, 32, 500, '#e6e6e9');
  word(time, 1856, 984, 28, 500, muted, 'right');
  box(64, 1030, 1792, 5, 3, '#313133');
  box(64, 1030, Math.max(5, 1792 * progress), 5, 3, accent);
  return { png: c.toDataURL('image/png').split(',')[1], changed, max };
}

export async function record({ browser, open, action, cases, directory, ratio, revision, differences }) {
  const shots = reel.filter((s) => cases.some((c) => c.name === s.name));
  if (!shots.length) throw Error('没有匹配的视频场景');
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  const desk = await browser.newPage();
  await desk.setContent(
    '<!DOCTYPE html><style>' + fontCSS + '</style><canvas width="1920" height="1080"></canvas>'
  );
  await loadInter(desk);
  const manifest = [],
    measures = [],
    chapters = [';FFMETADATA1', 'title=AUI · 动画与交互对照'];
  let startFrame = 0;
  for (const shot of shots) {
    const scenario = cases.find((s) => s.name === shot.name);
    const idx = reel.indexOf(shot) + 1;
    const id = number(idx);
    const file = 'clip-' + id + '.mp4';
    const stats = {
      file,
      startFrame,
      name: scenario.name,
      title: shot.title,
      caption: shot.caption,
      frames: [],
      peak: 0,
      exact: 0
    };
    const errors = [];
    const pages = await Promise.all([true, false].map((original) => open(scenario, original, errors)));
    const command = spawn(
      'ffmpeg',
      [
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'png',
        '-threads',
        '1',
        '-filter_threads',
        '1',
        '-i',
        'pipe:0',
        '-an',
        '-vf',
        'scale=out_color_matrix=bt709,format=yuv420p',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
        '-preset',
        'veryfast',
        '-crf',
        '15',
        '-threads',
        '2',
        '-g',
        String(fps),
        '-c:v',
        'libx264',
        '-movflags',
        '+faststart',
        join(directory, file)
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] }
    );
    const ending = once(command, 'close');
    command.stdin.on('error', (e) => errors.push(e.message));
    let pressed = false,
      first,
      changedOverTime = [false, false],
      hasWave = false;
    try {
      if (shot.preroll) await Promise.all(pages.map((p) => action(p, { ms: shot.preroll })));
      for (let i = 0; i < shot.duration; i++) {
        const step = { ...inputAt(shot, i), ms: frameTime(i + 1) - frameTime(i) };
        if (step.down) pressed = true;
        if (step.up) pressed = false;
        const pair = await Promise.all(pages.map((p) => action(p, step)));
        if (errors.length) throw Error(JSON.stringify(errors));
        if (!first) first = pair;
        for (const side of [0, 1]) changedOverTime[side] ||= !pair[side].bytes.equals(first[side].bytes);
        hasWave ||= pair.every((f) => f.state.wave?.[1] && f.state.wave?.[3]);
        if (i === shot.duration - 1) {
          stats.original = pair[0].state.events;
          stats.svelte = pair[1].state.events;
        }
        const { png, changed, max } = await desk.evaluate(paint, {
          images: pair.map((f) => f.bytes.toString('base64')),
          title: shot.title,
          caption: shot.caption,
          zoom: shot.zoom,
          position: id + ' / ' + number(reel.length),
          time: ((i + 1) / fps).toFixed(2) + ' s',
          progress: (i + 1) / shot.duration,
          pointer: step.pointer,
          pressed,
          ratio
        });
        const bytes = Buffer.from(png, 'base64');
        if (!command.stdin.write(bytes)) await once(command.stdin, 'drain');
        if (i === Math.floor(shot.duration * 0.52))
          writeFileSync(join(directory, 'preview-' + id + '.png'), bytes);
        const diff = differences(pair[0].state, pair[1].state);
        const frame = { at: frameTime(i + 1), changed, max, diff };
        if (changed || diff.length) {
          mkdirSync(join(directory, 'differences'), { recursive: true });
          frame.sources = pair.map((f, j) => {
            const key = 'differences/' + id + '-' + number(i + 1) + (j ? '-svelte' : '-react');
            writeFileSync(join(directory, key + '.png'), f.bytes);
            if (diff.length) writeFileSync(join(directory, key + '.json'), JSON.stringify(f.state));
            return key + '.png';
          });
        }
        stats.frames.push(frame);
        stats.peak = Math.max(stats.peak, changed);
        if (!changed && !diff.length) stats.exact++;
      }
    } finally {
      command.stdin.end();
      await Promise.all(pages.map((p) => p.close()));
    }
    if ((await ending)[0] !== 0 || errors.length) throw Error('视频编码失败 ' + JSON.stringify(errors));
    if (!changedOverTime.every(Boolean)) throw Error(shot.name + ' 动画未播放');
    if (
      scenario.kind === 'DistortionWaveDemo' &&
      (!hasWave || !stats.original.some((e) => e[2] === 'Confirm'))
    )
      throw Error('没有触发转场');
    if (scenario.kind === 'ImageGeneration' && !stats.original.some((e) => e[1] === 'visible'))
      throw Error('未完成显影');
    if (stats.exact !== shot.duration) process.exitCode = 1;
    measures.push(stats);
    manifest.push("file '" + file + "'");
    chapters.push(
      '[CHAPTER]',
      'TIMEBASE=1/' + fps,
      'START=' + startFrame,
      'END=' + (startFrame + shot.duration),
      'title=' + shot.title + ' · ' + shot.caption
    );
    startFrame += shot.duration;
    writeFileSync(
      join(directory, 'timeline.json'),
      JSON.stringify({
        revision,
        fps,
        ratio,
        browser: browser.version(),
        webgl: process.env.AUI_WEBGL === 'metal' ? 'Metal' : undefined,
        measures
      })
    );
    console.log(id, shot.name, stats.exact + '/' + shot.duration, 'peak', stats.peak);
  }
  await desk.close();
  writeFileSync(join(directory, 'sequence.txt'), manifest.join('\n') + '\n');
  writeFileSync(join(directory, 'chapters.txt'), chapters.join('\n') + '\n');
  execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'concat',
      '-safe',
      '1',
      '-i',
      'sequence.txt',
      '-f',
      'ffmetadata',
      '-i',
      'chapters.txt',
      '-map',
      '0:v:0',
      '-map_metadata',
      '1',
      '-map_chapters',
      '1',
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      'AUI.mp4'
    ],
    { cwd: directory }
  );
}
