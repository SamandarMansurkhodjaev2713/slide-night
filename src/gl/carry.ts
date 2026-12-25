import { Box2, Texture, Vector2, type WebGLRenderer } from 'three';

/** About a megabyte and a half: what a graphics card swallows between two pictures without choking. */
const BITE = 400_000;
const nap = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));

let door: Promise<unknown> = Promise.resolve();

/**
 * Takes a picture into the graphics card a strip at a time, one strip between two frames, and only one picture at
 * a time: eleven megabytes in one go are a dropped frame on any machine. Whoever asks first is served first.
 */
export function carry(renderer: WebGLRenderer, texture: Texture, pause = 9): Promise<Texture> {
  const mine = door.then(() => strips(renderer, texture, pause));
  door = mine.catch(() => undefined);
  return mine;
}

async function strips(renderer: WebGLRenderer, t: Texture, pause: number): Promise<Texture> {
  const image = t.image as { width: number; height: number; close?: () => void };
  const { width: w, height: h } = image;
  const rows = Math.max(1, Math.ceil(BITE / w));
  t.needsUpdate = true;
  await nap(pause);
  // Older browsers hand over a canvas, and that one goes in whole.
  if (h <= rows || !image.close) renderer.initTexture(t);
  else {
    const chain = t.generateMipmaps;
    t.source.dataReady = false;
    renderer.initTexture(t);
    t.source.dataReady = true;
    // The same picture, never shown to the card itself: only read from.
    const from = new Texture(image);
    const part = new Box2();
    const at = new Vector2();
    for (let y = 0; y < h; y += rows) {
      const end = Math.min(h, y + rows);
      part.min.set(0, y);
      part.max.set(w, end);
      // The smaller copies are made once, from the whole.
      t.generateMipmaps = chain && end === h;
      renderer.copyTextureToTexture(from, t, part, at.set(0, y));
      if (end < h) await nap(pause);
    }
    t.generateMipmaps = chain;
  }
  image.close?.();
  return t;
}
