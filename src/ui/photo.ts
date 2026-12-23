/** Finds the lit picture inside its dark mount, squares it up and puts the whites right. All of it here, in the page. */
type P = [number, number];
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

function board(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no canvas');
  return [c, g];
}

/** The four corners of the brightest patch that does not touch the edge of the photo, if there is one. */
function frame(d: Uint8ClampedArray, w: number, h: number): P[] | 'dark' | null {
  const q = 6;
  const W = Math.floor(w / q);
  const H = Math.floor(h / q);
  const luma = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * q * w + x * q) * 4;
      luma[y * W + x] = (d[i] ?? 0) * 0.3 + (d[i + 1] ?? 0) * 0.59 + (d[i + 2] ?? 0) * 0.11;
    }
  const sorted = Float32Array.from(luma).sort();
  const high = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  const low = sorted[Math.floor(sorted.length * 0.05)] ?? 0;
  if (high < 46) return 'dark';
  const level = low + (high - low) * 0.22;
  const seen = new Uint8Array(W * H);
  let best: { size: number; corners: P[] } | null = null;
  for (let start = 0; start < W * H; start++) {
    if (seen[start] || (luma[start] ?? 0) < level) continue;
    const stack = [start];
    seen[start] = 1;
    let size = 0;
    let edge = false;
    const far = [Infinity, -Infinity, -Infinity, Infinity];
    const corners: P[] = [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ];
    for (let j = stack.pop(); j !== undefined; j = stack.pop()) {
      const x = j % W;
      const y = Math.floor(j / W);
      size++;
      if (!x || !y || x === W - 1 || y === H - 1) edge = true;
      const [a, b] = [x + y, x - y];
      if (a < (far[0] ?? 0)) [far[0], corners[0]] = [a, [x, y]];
      if (b > (far[1] ?? 0)) [far[1], corners[1]] = [b, [x, y]];
      if (a > (far[2] ?? 0)) [far[2], corners[2]] = [a, [x, y]];
      if (b < (far[3] ?? 0)) [far[3], corners[3]] = [b, [x, y]];
      for (const k of [x ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, y < H - 1 ? j + W : -1])
        if (k >= 0 && !seen[k] && (luma[k] ?? 0) >= level) {
          seen[k] = 1;
          stack.push(k);
        }
    }
    if (!edge && size > W * H * 0.05 && size > (best?.size ?? 0)) best = { size, corners };
  }
  if (!best) return null;
  const c = best.corners.map(([x, y]): P => [x * q + q / 2, y * q + q / 2]);
  const area =
    Math.abs(
      c.reduce((sum, p, i) => {
        const r = c[(i + 1) % 4] ?? p;
        return sum + p[0] * r[1] - r[0] * p[1];
      }, 0),
    ) / 2;
  const filled = best.size * q * q;
  // Not a slide after all if the patch does not fill its own four corners.
  return area < filled * 0.86 || area > filled * 1.5 ? null : c;
}

export function develop(image: HTMLImageElement): HTMLCanvasElement | 'dark' {
  const k = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
  const [w, h] = [Math.round(image.naturalWidth * k), Math.round(image.naturalHeight * k)];
  const [, g] = board(w, h);
  g.drawImage(image, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const found = frame(d, w, h);
  if (found === 'dark') return 'dark';
  let c = found;
  const side = (a?: P, b?: P): number => (a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0);
  const tall = c ? side(c[0], c[3]) > side(c[0], c[1]) * 1.12 : h > w * 1.05;
  const [ow, oh] = tall ? [720, 1080] : [1080, 720];
  if (!c) {
    const cw = Math.min(w, (h * ow) / oh);
    const ch = (cw * oh) / ow;
    const [x, y] = [(w - cw) / 2, (h - ch) / 2];
    c = [
      [x, y],
      [x + cw, y],
      [x + cw, y + ch],
      [x, y + ch],
    ];
  }
  const [a, b, e, f] = c as [P, P, P, P];
  // Square to quadrilateral, the usual projective map.
  const [dx1, dx2, sx] = [b[0] - e[0], f[0] - e[0], a[0] - b[0] + e[0] - f[0]];
  const [dy1, dy2, sy] = [b[1] - e[1], f[1] - e[1], a[1] - b[1] + e[1] - f[1]];
  const det = dx1 * dy2 - dx2 * dy1;
  const G = (sx * dy2 - dx2 * sy) / det;
  const I = (dx1 * sy - sx * dy1) / det;
  const [out, og] = board(ow, oh);
  const px = og.createImageData(ow, oh);
  const o = px.data;
  const tones = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      const [u, v] = [x / (ow - 1), y / (oh - 1)];
      const z = G * u + I * v + 1;
      const X = clamp(
        Math.round(((b[0] - a[0] + G * b[0]) * u + (f[0] - a[0] + I * f[0]) * v + a[0]) / z),
        0,
        w - 1,
      );
      const Y = clamp(
        Math.round(((b[1] - a[1] + G * b[1]) * u + (f[1] - a[1] + I * f[1]) * v + a[1]) / z),
        0,
        h - 1,
      );
      const [i, j] = [(Y * w + X) * 4, (y * ow + x) * 4];
      tones.forEach((t, n) => {
        const value = d[i + n] ?? 0;
        o[j + n] = value;
        t[value] = (t[value] ?? 0) + 1;
      });
      o[j + 3] = 255;
    }
  const cut = (t: Uint32Array, share: number, from: number, step: number): number => {
    let i = from;
    for (let sum = 0; i > 0 - (step > 0 ? 1 : 0) && i < 256 && sum < ow * oh * share; i += step)
      sum += t[i] ?? 0;
    return clamp(i, 0, 255);
  };
  const lo = tones.map((t) => cut(t, 0.008, 0, 1));
  const hi = tones.map((t, i) => Math.max((lo[i] ?? 0) + 30, cut(t, 0.012, 255, -1)));
  const mean = (l: number[]): number => l.reduce((s, x) => s + x, 0) / l.length;
  const [ml, mh] = [mean(lo), mean(hi)];
  // Two thirds of the way to neutral: a sunset should stay a sunset.
  const curves = lo.map((l, n) => {
    const from = (ml + (l - ml) * 0.62) * 0.8;
    const to = (mh + ((hi[n] ?? 255) - mh) * 0.62) * 0.8 + 51;
    return Uint8ClampedArray.from({ length: 256 }, (_, i) => ((i - from) / (to - from)) * 255);
  });
  for (let j = 0; j < o.length; j++) if (j % 4 < 3) o[j] = curves[j % 4]?.[o[j] ?? 0] ?? 0;
  og.putImageData(px, 0, 0);
  return out;
}

export function quarter(c: HTMLCanvasElement): HTMLCanvasElement {
  const [out, g] = board(c.height, c.width);
  g.translate(out.width / 2, out.height / 2);
  g.rotate(Math.PI / 2);
  g.drawImage(c, -c.width / 2, -c.height / 2);
  return out;
}
