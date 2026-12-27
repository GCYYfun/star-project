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

export function simulatedUploader(): AttachmentUploader {
  let sequence = 0;
  return (file, { signal, report, attempt }) =>
    new Promise((resolve, reject) => {
      const sample = samples.get(file);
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
