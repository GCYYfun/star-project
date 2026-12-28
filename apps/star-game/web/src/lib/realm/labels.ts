/** Projected points stay anchored to the moving 3D world. Only their text may shift. */
export type Marker = {
  id: string;
  name: string;
  x: number;
  y: number;
  depth: number;
  person: boolean;
};

export type Label = Marker & { anchorX: number; anchorY: number };

type Box = { x: number; y: number; width: number; height: number };

function overlaps(a: Box, b: Box) {
  return (
    2 * Math.abs(a.x - b.x) < a.width + b.width + 5 && 2 * Math.abs(a.y - b.y) < a.height + b.height + 4
  );
}

const offsets = [
  [0, -18],
  [0, 19],
  [-43, 0],
  [43, 0]
];
for (const radius of [35, 55, 77, 100, 125, 153]) {
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    offsets.push([radius * Math.sin(angle), -radius * Math.cos(angle)]);
  }
}

/** Keep landmarks still as characters walk by. Only placed labels occupy space. */
export function layout(
  markers: Marker[],
  width: number,
  height: number,
  overview: boolean,
  selected: string,
  player?: { x: number; y: number }
) {
  const small = width <= 790;
  const labelHeight = small ? 27 : 30;
  const placed: Label[] = [];
  const occupied: Box[] = [];
  if (overview) {
    if (player) occupied.push({ ...player, width: 19, height: 19 });
    const compact = height <= 550;
    const edges = small ? 108 : 129;
    const backButton = compact ? 36 : width <= 730 ? 158 : Math.max(68, height * 0.09) + 22;
    occupied.push(
      { x: 0, y: 0, width: small ? 320 : 482, height: 2 * edges },
      { x: width, y: 0, width: small ? 354 : 515, height: 2 * edges },
      { x: width, y: height, width: 350, height: 225 },
      { x: width * 0.5, y: height - backButton, width: 177, height: 54 },
      { x: small ? width * 0.5 : 40, y: height - 39, width: 57, height: 43 }
    );
    if (!small && !compact) occupied.push({ x: width * 0.5, y: 23, width: 238, height: 68 });
  }
  const order = overview
    ? // Keep site positions independent of the player's distance and the other visitors.
      (a: Marker, b: Marker) => Number(a.person) - Number(b.person)
    : (a: Marker, b: Marker) =>
        Number(b.id === selected) - Number(a.id === selected) ||
        Number(b.person) - Number(a.person) ||
        a.depth - b.depth;
  for (const marker of markers.sort(order)) {
    const length = Math.min(12, Array.from(marker.name).length);
    const labelWidth = length * (small ? 13 : 15) + (marker.person ? 34 : 21);
    const choices = overview ? offsets : [[0, -labelHeight * 0.5]];
    for (const [dx, dy] of choices) {
      const x = marker.x + dx,
        y = marker.y + dy;
      if (x < labelWidth * 0.5 + 5 || x > width - labelWidth * 0.5 - 5 || y < 21 || y > height - 20)
        continue;
      const box = { x, y, width: labelWidth, height: labelHeight };
      if (occupied.some((other) => overlaps(box, other))) continue;
      occupied.push(box);
      placed.push({ ...marker, anchorX: marker.x, anchorY: marker.y, x, y });
      break;
    }
  }
  return placed;
}
