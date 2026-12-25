import {
  CanvasTexture,
  Color,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Texture,
  type WebGLRenderer,
} from 'three';
import type { Card } from '../state/deck';
import { bring } from './bring';
import { carry } from './carry';
import glow from './glow.json';

/** Everything needed to put one slide in the gate. */
export interface Slide {
  texture: Texture;
  /** Offset and scale into the film, for upright screens. */
  crop: [number, number, number, number];
  zones: Color[];
  faded: Color[] | null;
}

export type Source =
  | { key: string; url: string; focal: number; aged?: boolean; whole?: boolean }
  | { key: string; card: Card; text: string }
  | { key: string; picture: HTMLCanvasElement; dim?: boolean };

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

type Three = readonly number[];
/** What every film throws on the room, worked out beforehand in art/glow.mjs. */
const GLOW: Readonly<Record<string, Readonly<Record<'wide' | 'tall', readonly Three[]>>>> = glow;
/** The room itself, photographed tonight. */
const TONIGHT: readonly Three[] = [
  [0.095, 0.117, 0.159],
  [0.151, 0.144, 0.156],
  [0.119, 0.135, 0.177],
  [0.098, 0.128, 0.199],
  [0.223, 0.19, 0.216],
  [0.124, 0.148, 0.219],
];
const colours = (six: readonly Three[]): Color[] =>
  six.map(([r = 0, g = 0, b = 0]) => new Color(r, g, b));

/** The same light after forty years in a cupboard: blue and green have left first. */
const fade = (zones: readonly Color[]): Color[] =>
  zones.map((z) => {
    const l = z.r * 0.3 + z.g * 0.59 + z.b * 0.11;
    const f = (v: number, k: number, up: number) => (l + (v - l) * 0.45) * k + up;
    return new Color(f(z.r, 1.02, 0.115), f(z.g, 0.52, 0.03), f(z.b, 0.74, 0.062));
  });

/** Average light of the six parts of the picture, top row first. */
function measure(image: CanvasImageSource, size: [number, number], crop: Slide['crop']): Color[] {
  const c = document.createElement('canvas');
  c.width = 30;
  c.height = 20;
  const g = c.getContext('2d', { willReadFrequently: true });
  const zones = Array.from({ length: 6 }, () => new Color(0, 0, 0));
  if (!g) return zones;
  g.drawImage(image, crop[0] * size[0], 0, crop[2] * size[0], size[1], 0, 0, 30, 20);
  const d = g.getImageData(0, 0, 30, 20).data;
  for (let i = 0; i < 600; i++) {
    const zone = zones[Math.floor((i % 30) / 10) + 3 * Math.floor(i / 300)];
    if (!zone) continue;
    zone.r += linear((d[i * 4] ?? 0) / 255) / 100;
    zone.g += linear((d[i * 4 + 1] ?? 0) / 255) / 100;
    zone.b += linear((d[i * 4 + 2] ?? 0) / 255) / 100;
  }
  return zones;
}

/** Sizes a line of type so that it fills the width it is given. */
function fit(g: CanvasRenderingContext2D, text: string, face: string, width: number, max: number) {
  g.font = `100px ${face}`;
  const size = Math.min(max, (100 * width) / g.measureText(text).width);
  g.font = `${size}px ${face}`;
  return size;
}

type Part = [number, number, number, number];
/** All seven films are this size. */
const FILM = [1536, 1024] as const;

const films = new Map<string, Promise<Blob>>();
/** Films stay in memory as files, a hundred and fifty kilobytes each: whoever comes back does not wait again. */
export function film(url: string): Promise<Blob> {
  const known = films.get(url);
  if (known) return known;
  const file = bring(url).then((answer) => answer.blob());
  films.set(url, file);
  file.catch(() => films.delete(url));
  return file;
}

const how = { imageOrientation: 'flipY', premultiplyAlpha: 'none' } as const;
/** Decoded away from the page, so that nothing waits for it. */
async function decode(url: string, part: Part | null): Promise<ImageBitmap | HTMLImageElement> {
  const roll = await film(url);
  try {
    return await (part ? createImageBitmap(roll, ...part, how) : createImageBitmap(roll, how));
  } catch {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  }
}

/** Four hundred and eighty points across. All seven are in memory before the projector is switched on. */
export const small = (url: string): string => url.replace('slides/', 'slides/small/');

/** The letters the cards are set in. */
export const letterpress = (): Promise<unknown> =>
  Promise.all([
    document.fonts.load('80px Chango', 'Slide'),
    document.fonts.load('80px "Seymour One"', 'Ваш'),
  ]).catch(() => undefined);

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

let fibres: HTMLCanvasElement | null = null;
/** Fibres in the board. Scattered once, then laid under every card. */
function paper(g: CanvasRenderingContext2D, w: number, h: number): void {
  if (!fibres) {
    fibres = document.createElement('canvas');
    fibres.width = fibres.height = 512;
    const f = fibres.getContext('2d');
    for (let i = 0; f && i < 1100; i++) {
      f.fillStyle = `rgba(${i % 2 ? '255,246,226' : '12,4,0'},${Math.random() * 0.05})`;
      f.fillRect(
        Math.random() * 512,
        Math.random() * 512,
        1 + Math.random() * 2.4,
        1 + Math.random() * 2.4,
      );
    }
  }
  const tile = g.createPattern(fibres, 'repeat');
  if (!tile) return;
  g.fillStyle = tile;
  g.fillRect(0, 0, w, h);
}

/** `size` 1 is for the screen. Small ones are for the magazine, and for asking what colour the card is. */
export function drawCard(card: Card, text: string, upright: boolean, size = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const [w, h] = upright ? [1024, 1536] : [1536, 1024];
  c.width = w * size;
  c.height = h * size;
  const g = c.getContext('2d', { willReadFrequently: size < 1 });
  if (!g) return c;
  g.scale(size, size);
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
    paper(g, w, h);
    const [name = '', guest] = text.split('|');
    const [a = '', b = ''] = name.split(' ');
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
    if (guest) {
      fit(g, guest, FACE, w * (upright ? 0.86 : 0.6), upright ? 130 : 110);
      letters(g, guest, m, h * (upright ? 0.86 : 0.93), '#ffdf9e');
    }
  } else if (card === 'price') {
    g.fillStyle = '#d23a18';
    g.fillRect(0, 0, w, h);
    paper(g, w, h);
    const s = fit(g, text, FACE, w * 0.84, upright ? 420 : 520);
    g.textAlign = 'center';
    letters(g, text, w / 2, h / 2 + s * 0.36, '#ffe9b8');
  } else if (card === 'ask') {
    g.fillStyle = '#3a9a9c';
    g.fillRect(0, 0, w, h);
    paper(g, w, h);
    g.font = `${h * 0.8}px ${FACE}`;
    g.textAlign = 'center';
    letters(g, '?', w / 2, h * 0.78, '#ffdf9e');
  } else {
    // An empty gate: bare lamp on cloth, and the lamp never reaches the corners.
    const bare = g.createRadialGradient(
      w / 2,
      h * 0.48,
      h * 0.1,
      w / 2,
      h / 2,
      Math.hypot(w, h) * 0.54,
    );
    bare.addColorStop(0, '#e9dcc0');
    bare.addColorStop(0.55, '#d3c199');
    bare.addColorStop(1, '#97794a');
    g.fillStyle = bare;
    g.fillRect(0, 0, w, h);
    if (!text) {
      // With the room lamp on the cloth has light enough of its own.
      g.fillStyle = 'rgba(52, 34, 14, .38)';
      g.fillRect(0, 0, w, h);
    } else if (card === 'name') {
      // As large as the name allows: the first word, and the rest of it under that.
      const [first = '', ...rest] = text.split(' ');
      const lines = [first, rest.join(' ')].filter(Boolean);
      const s = Math.min(...lines.map((line) => fit(g, line, FACE, w * 0.8, upright ? 250 : 270)));
      g.font = `${s}px ${FACE}`;
      g.textAlign = 'center';
      lines.forEach((line, i) =>
        letters(
          g,
          line,
          w / 2,
          h / 2 + (i - (lines.length - 1) / 2) * s * 1.05 + s * 0.36,
          '#3a1c10',
        ),
      );
    } else {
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
  private readonly painted = new Map<string, { film: Blob; zones: Color[] }>();
  upright = false;

  constructor(private readonly renderer: WebGLRenderer) {}

  get(source: Source): Promise<Slide> {
    const key = this.name(source);
    const known = this.held.get(key);
    if (known) return known;
    const made = this.make(source);
    this.held.set(key, made);
    made.catch(() => this.held.delete(key));
    return made;
  }

  keep(sources: readonly Source[]): void {
    const wanted = new Set(sources.map((s) => this.name(s)));
    for (const [key, slide] of this.held) {
      if (wanted.has(key)) continue;
      this.held.delete(key);
      void slide.then((s) => s.texture.dispose()).catch(() => undefined);
    }
  }

  /** The same slide from its small copy, for as long as the film is still in the post. */
  rough(source: Source): Promise<Slide> | null {
    if (!('url' in source)) return null;
    return this.get({ ...source, key: `${source.key}-rough`, url: small(source.url), whole: true });
  }

  /**
   * Cards are painted before the evening starts and kept as films: painting one while the drum turns is a stumble.
   * Whatever is written on them later, a price or a name, is painted when it is written.
   */
  async paint(source: Source): Promise<void> {
    if (!('card' in source) || !('createImageBitmap' in globalThis)) return;
    const card = drawCard(source.card, source.text, this.upright);
    const film = await new Promise<Blob | null>((ok) => card.toBlob(ok, 'image/webp', 0.95));
    if (film) this.painted.set(this.name(source), { film, zones: this.glow(source) });
  }

  private name(source: Source): string {
    return `${source.key}/${this.upright ? 'u' : 'l'}`;
  }

  /** What a card throws on the room: asked of a copy the size of a thumbnail. */
  private glow(source: { card: Card; text: string }): Color[] {
    const copy = drawCard(source.card, source.text, this.upright, 1 / 16);
    return measure(copy, [copy.width, copy.height], [0, 0, 1, 1]);
  }

  private async make(source: Source): Promise<Slide> {
    let image: ImageBitmap | HTMLImageElement | HTMLCanvasElement;
    let focal = 0.5;
    // Reading a picture back from the graphics card stops the page, so its light on the room is known beforehand.
    let zones: Color[] | null = null;
    if ('url' in source) {
      focal = source.focal;
      // An upright screen shows less than half of the film; only that half is kept.
      const wide = FILM[1] * (2 / 3);
      const x = Math.round(Math.min(FILM[0] - wide, Math.max(0, focal * FILM[0] - wide / 2)));
      const cut = this.upright && !source.whole;
      image = await decode(source.url, cut ? [x, 0, Math.round(wide), FILM[1]] : null);
      if (cut && 'close' in image) focal = 0.5;
      const name = /(\w+)\.webp$/.exec(source.url)?.[1] ?? '';
      zones = colours(GLOW[name]?.[this.upright ? 'tall' : 'wide'] ?? TONIGHT);
    } else if ('card' in source) {
      const ready = this.painted.get(this.name(source));
      const bitmap = ready && (await createImageBitmap(ready.film, how).catch(() => null));
      if (bitmap) [image, zones] = [bitmap, ready.zones];
      else {
        await letterpress();
        image = drawCard(source.card, source.text, this.upright);
        zones = this.glow(source);
      }
    } else {
      image = source.picture;
      if (source.dim) zones = colours(TONIGHT);
    }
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
    // A bitmap cannot be turned over on its way to the card, so it was decoded upside down.
    texture.flipY = !('close' in image);
    zones ??= measure(image, size, crop);
    await carry(this.renderer, texture);
    return { texture, crop, zones, faded: 'aged' in source && source.aged ? fade(zones) : null };
  }

  dispose(): void {
    this.keep([]);
  }
}
