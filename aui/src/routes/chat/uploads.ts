import type { AttachmentUploader } from '#lib';

// Only the built-in sample fails on purpose. A user file with the same name
// must upload normally. Neither path reads or transmits the file contents.
const samples = new WeakMap<File, { duration: number; fail?: boolean }>();
const cover = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="900" viewBox="0 0 240 300">
  <defs><linearGradient id="sky" x2="0" y2="1">
    <stop stop-color="#5253ac"/><stop offset=".6" stop-color="#f69278"/><stop offset="1" stop-color="#ffd98c"/>
  </linearGradient></defs>
  <path fill="url(#sky)" d="M0 0h240v300H0z"/>
  <circle cx="142" cy="128" r="48" fill="#ffe8ad"/>
  <path fill="#914b6c" d="M0 156Q86 110 240 219V300H0Z"/>
  <path fill="#332d62" d="M0 244Q128 163 240 165V300H0Z"/>
</svg>`;

export function uploadExample() {
  const image = new File([cover], '封面.svg', { type: 'image/svg+xml' });
  const brief = new File(['# 夏日特刊\n\n完成封面、排版和校对。'], '项目说明.md', {
    type: 'text/markdown'
  });
  const plan = new File(['事项,日期\n封面,周一\n排版,周三\n校对,周五'], '排期.csv', {
    type: 'text/csv'
  });
  samples.set(image, { duration: 6800 });
  samples.set(brief, { duration: 3100 });
  samples.set(plan, { duration: 4600, fail: true });
  return [image, brief, plan];
}

// The preview link starts with the site's own sample photos already available.
export async function previewExample(signal: AbortSignal) {
  const photos = await Promise.allSettled(
    ['松林', '肖像', '峡谷'].map(async (name, index) => {
      const response = await fetch('/images/gen-' + (index + 1) + '.jpg', { signal });
      if (!response.ok) throw new Error('示例图片不可用');
      return new File([await response.blob()], name + '.jpg', { type: 'image/jpeg' });
    })
  );
  const files = [
    ...photos.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])),
    new File(
      [
        '# 光影之间\n\n本期从三张照片出发，观察光线如何改变画面的空间感。\n\n## 选片笔记\n\n- 松林里的光落在树枝上，保留暗处的绿色层次。\n- 肖像以蓝色侧光勾勒轮廓，裁切时留出视线方向。\n- 峡谷的晨光从岩壁间穿过，适合用作跨页。\n\n## 交付\n\n周五前确认封面，导出印刷稿和屏幕预览。'
      ],
      '选片笔记.md',
      { type: 'text/markdown' }
    ),
    new File(
      [
        '照片,版面,裁切比例,状态\n松林,封面,2∶3,已确认\n肖像,内页 04,2∶3,待校色\n峡谷,跨页 08–09,3∶2,待裁切'
      ],
      '排版.csv',
      { type: 'text/csv' }
    ),
    new File(
      [
        JSON.stringify({
          title: '光影之间',
          cover: '松林.jpg',
          colorSpace: 'sRGB',
          export: { width: 1600, height: 2400, quality: 92 }
        })
      ],
      '导出.json',
      { type: 'application/json' }
    )
  ];
  for (const file of files) samples.set(file, { duration: 0 });
  return files;
}

export function simulatedUploader(): AttachmentUploader {
  let sequence = 0;
  return (file, { signal, report, attempt }) =>
    new Promise((resolve, reject) => {
      const sample = samples.get(file);
      if (sample?.duration === 0) return resolve();
      // Start together, but let items settle at different times even for identical files.
      const duration =
        attempt > 1
          ? 2400
          : (sample?.duration ?? 2700 + (sequence++ % 5) * 530 + Math.min(1600, file.size / 1400));
      const start = performance.now();
      const timer = window.setInterval(() => {
        const elapsed = (performance.now() - start) / duration;
        const fraction = elapsed + 0.035 * Math.sin(elapsed * 4 * Math.PI);
        if (sample?.fail && attempt === 1 && fraction >= 0.56) {
          stop();
          reject(new Error('示例连接中断'));
        } else if (elapsed >= 1) {
          stop();
          resolve();
        } else report(fraction);
      }, 100);
      function stop() {
        clearInterval(timer);
        signal.removeEventListener('abort', abort);
      }
      function abort() {
        stop();
        reject(signal.reason);
      }
      signal.addEventListener('abort', abort, { once: true });
    });
}
