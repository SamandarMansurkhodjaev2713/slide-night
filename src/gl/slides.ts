import {
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Texture,
  type WebGLRenderer,
} from 'three';
import type { Card } from '../state/deck';

/** Everything needed to put one slide in the gate. */
export interface Slide {
  texture: Texture;
  /** Offset and scale into the film, for upright screens. */
  crop: [number, number, number, number];
  zones: Color[];
  faded: Color[] | null;
}

export type Source =
  | { key: string; url: string; focal: number; aged?: boolean }
  | { key: string; card: Card; text: string }
  | { key: string; picture: HTMLCanvasElement };

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Average light of the six parts of the picture, top row first. */
function measure(
  image: CanvasImageSource,
  size: [number, number],
  crop: Slide['crop'],
  aged: boolean,
): { zones: Color[]; faded: Color[] | null } {
  const c = document.createElement('canvas');
  c.width = 30;
  c.height = 20;
  const g = c.getContext('2d', { willReadFrequently: true });
  const zones = Array.from({ length: 6 }, () => new Color(0, 0, 0));
  if (!g) return { zones, faded: null };
  g.drawImage(image, crop[0] * size[0], 0, crop[2] * size[0], size[1], 0, 0, 30, 20);
  const d = g.getImageData(0, 0, 30, 20).data;
  for (let i = 0; i < 600; i++) {
    const zone = zones[Math.floor((i % 30) / 10) + 3 * Math.floor(i / 300)];
    if (!zone) continue;
    zone.r += linear((d[i * 4] ?? 0) / 255) / 100;
    zone.g += linear((d[i * 4 + 1] ?? 0) / 255) / 100;
    zone.b += linear((d[i * 4 + 2] ?? 0) / 255) / 100;
  }
  const faded = aged
    ? zones.map((z) => {
        const l = z.r * 0.3 + z.g * 0.59 + z.b * 0.11;
        const f = (v: number, k: number, up: number) => (l + (v - l) * 0.45) * k + up;
        return new Color(f(z.r, 1.02, 0.115), f(z.g, 0.52, 0.03), f(z.b, 0.74, 0.062));
      })
    : null;
  return { zones, faded };
}

/** Sizes a line of type so that it fills the width it is given. */
function fit(g: CanvasRenderingContext2D, text: string, face: string, width: number, max: number) {
  g.font = `100px ${face}`;
  const size = Math.min(max, (100 * width) / g.measureText(text).width);
  g.font = `${size}px ${face}`;
  return size;
}

const FACE = 'Chango, "Seymour One", sans-serif';

/** Letters cut out of cream paper and photographed on coloured board, the way titles used to be made. */
function letters(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  tone = '#fff0cf',
) {
  const at = (dx: number, dy: number, blur: number, shade: string) => {
    g.save();
    g.shadowColor = shade;
    g.shadowBlur = blur;
    g.shadowOffsetX = dx;
    g.shadowOffsetY = dy;
    g.fillStyle = tone;
    g.fillText(text, x, y);
    g.restore();
  };
  at(9, 13, 16, 'rgba(10,4,20,.5)');
  at(2, 3, 2, 'rgba(10,4,20,.55)');
}

function paper(g: CanvasRenderingContext2D, w: number, h: number, amount: number): void {
  for (let i = 0; i < 5200; i++) {
    g.fillStyle =
      i % 2
        ? `rgba(255,246,226,${Math.random() * amount})`
        : `rgba(12,4,0,${Math.random() * amount})`;
    g.fillRect(
      Math.random() * w,
      Math.random() * h,
      1 + Math.random() * 2.4,
      1 + Math.random() * 2.4,
    );
  }
}

function drawCard(card: Card, text: string, upright: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = upright ? 1024 : 1536;
  c.height = upright ? 1536 : 1024;
  const [w, h] = [c.width, c.height];
  const g = c.getContext('2d');
  if (!g) return c;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  if (card === 'title') {
    // A lake at sundown, four sheets of board. The same view as the next slide, before anyone arrived.
    g.fillStyle = '#1f49c4';
    g.fillRect(0, 0, w, h);
    const sheet = (tone: string, path: () => void) => {
      g.save();
      g.shadowColor = 'rgba(8,2,20,.45)';
      g.shadowBlur = 14;
      g.shadowOffsetY = 5;
      g.fillStyle = tone;
      g.beginPath();
      path();
      g.fill();
      g.restore();
    };
    const lake = h * (upright ? 0.66 : 0.62);
    sheet('#f5a21c', () =>
      g.arc(w * (upright ? 0.66 : 0.74), lake, h * (upright ? 0.21 : 0.31), 0, 7),
    );
    sheet('#d8321a', () => {
      g.moveTo(-20, h + 20);
      g.lineTo(-20, lake + 12);
      for (let i = 0; i <= 12; i++) g.lineTo((w * i) / 12, lake + Math.sin(i * 1.9) * 7);
      g.lineTo(w + 20, h + 20);
    });
    paper(g, w, h, 0.05);
    const [a = '', b = ''] = text.split(' ');
    const m = w * 0.06;
    if (upright) {
      const s = fit(g, b, FACE, w - m * 2, 400);
      letters(g, a, m, h * 0.4);
      letters(g, b, m, h * 0.4 + s * 0.98);
    } else {
      const s = fit(g, b, FACE, w * 0.76, 400);
      letters(g, a, m, h * 0.46);
      letters(g, b, m, h * 0.46 + s * 0.99);
    }
  } else if (card === 'price') {
    g.fillStyle = '#d23a18';
    g.fillRect(0, 0, w, h);
    paper(g, w, h, 0.05);
    const s = fit(g, text, FACE, w * 0.84, upright ? 420 : 520);
    g.textAlign = 'center';
    letters(g, text, w / 2, h / 2 + s * 0.36, '#ffe9b8');
  } else if (card === 'ask') {
    g.fillStyle = '#f2ab1d';
    g.fillRect(0, 0, w, h);
    paper(g, w, h, 0.05);
    g.font = `${h * 0.8}px ${FACE}`;
    g.textAlign = 'center';
    letters(g, '?', w / 2, h * 0.78, '#5a1d10');
  } else {
    // An empty gate: bare lamp on white cloth, a little cooler in the corners.
    g.fillStyle = '#fff3dd';
    g.fillRect(0, 0, w, h);
    if (text) {
      g.font = `${upright ? 74 : 84}px ${FACE}`;
      g.fillStyle = '#3a1c10';
      g.textAlign = 'center';
      const lines = text.split('|');
      lines.forEach((line, i) =>
        g.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 112 + 30),
      );
    }
  }
  return c;
}

/** Holds the slide in the gate and its two neighbours; everything else is let go. */
export class SlideBox {
  private readonly held = new Map<string, Promise<Slide>>();
  upright = false;

  constructor(private readonly renderer: WebGLRenderer) {}

  get(source: Source): Promise<Slide> {
    const key = `${source.key}/${this.upright ? 'u' : 'l'}`;
    const known = this.held.get(key);
    if (known) return known;
    const made = this.make(source);
    this.held.set(key, made);
    made.catch(() => this.held.delete(key));
    return made;
  }

  keep(sources: readonly Source[]): void {
    const wanted = new Set(sources.map((s) => `${s.key}/${this.upright ? 'u' : 'l'}`));
    for (const [key, slide] of this.held) {
      if (wanted.has(key)) continue;
      this.held.delete(key);
      void slide.then((s) => s.texture.dispose()).catch(() => undefined);
    }
  }

  private async make(source: Source): Promise<Slide> {
    let image: HTMLImageElement | HTMLCanvasElement;
    let focal = 0.5;
    if ('url' in source) {
      image = new Image();
      image.src = source.url;
      await image.decode();
      focal = source.focal;
    } else if ('card' in source) {
      await Promise.all([
        document.fonts.load('80px Chango', 'Slide'),
        document.fonts.load('80px "Seymour One"', 'Ваш'),
      ]).catch(() => undefined);
      image = drawCard(source.card, source.text, this.upright);
    } else image = source.picture;
    const size: [number, number] = [image.width, image.height];
    const ratio = (this.upright ? 2 / 3 : 1.5) / (size[0] / size[1]);
    const wide = Math.min(1, ratio);
    const crop: Slide['crop'] = [Math.min(1 - wide, Math.max(0, focal - wide / 2)), 0, wide, 1];
    if (ratio > 1.001) {
      crop[3] = 1 / ratio;
      crop[1] = (1 - crop[3]) / 2;
    }
    const texture =
      image instanceof HTMLCanvasElement ? new CanvasTexture(image) : new Texture(image);
    texture.colorSpace = SRGBColorSpace;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = 4;
    texture.needsUpdate = true;
    this.renderer.initTexture(texture);
    return { texture, crop, ...measure(image, size, crop, 'aged' in source && !!source.aged) };
  }

  dispose(): void {
    this.keep([]);
  }
}
