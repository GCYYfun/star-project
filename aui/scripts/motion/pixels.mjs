// Compares the browser's final composed frames, including CSS and WebGL.
export async function measure(base64) {
  const images = await Promise.all(
    base64.map(async (data) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + data;
      await img.decode();
      return img;
    })
  );
  const c = document.createElement('canvas'),
    { width, height } = images[0];
  c.width = width * 2;
  c.height = height;
  const ctx = c.getContext('2d');
  images.forEach((img, i) => ctx.drawImage(img, i * width, 0));
  const [a, b] = [0, 1].map((i) => ctx.getImageData(i * width, 0, width, height).data);
  // The plain page background only determines whether a frame is empty.
  // The difference count below always covers the entire bitmap.
  const bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g).slice(0, 3).map(Number);
  let visible = 0,
    changed = 0,
    large = 0,
    max = 0,
    total = 0;
  let left = 0,
    right = 0,
    x0 = width,
    y0 = height,
    x1 = -1,
    y1 = -1;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(
      Math.abs(a[i] - b[i]),
      Math.abs(a[i + 1] - b[i + 1]),
      Math.abs(a[i + 2] - b[i + 2])
    );
    const onLeft = a[i] !== bg[0] || a[i + 1] !== bg[1] || a[i + 2] !== bg[2];
    if (onLeft) left++;
    if (b[i] !== bg[0] || b[i + 1] !== bg[1] || b[i + 2] !== bg[2]) right++;
    if (d === 0 && !onLeft) continue;
    visible++;
    if (d) {
      changed++;
      const x = (i / 4) % width,
        y = Math.floor(i / (4 * width));
      x0 = Math.min(x, x0);
      y0 = Math.min(y, y0);
      x1 = Math.max(x, x1);
      y1 = Math.max(y, y1);
    }
    if (d > 8) large++;
    max = Math.max(max, d);
    total += d;
  }
  return {
    screen: c.toDataURL().split(',')[1],
    visible,
    left,
    right,
    changed,
    bounds: changed ? [x0, y0, x1, y1] : null,
    large,
    max,
    mean: +(total / Math.max(1, visible)).toFixed(4)
  };
}
