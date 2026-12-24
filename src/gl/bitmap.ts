import { CanvasTexture, Texture } from 'three';

/**
 * A picture that was unpacked off the main thread, so that carrying it into the graphics card costs a
 * moment and not a dropped frame. `flip` is for ordinary pictures, which are stored top row first.
 */
export async function picture(url: string, flip = true): Promise<Texture> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} ${answer.status}`);
  const film = await answer.blob();
  try {
    const map = await createImageBitmap(film, {
      imageOrientation: flip ? 'flipY' : 'from-image',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    const t = new Texture(map);
    t.flipY = false;
    return t;
  } catch {
    const image = new Image();
    image.src = url;
    await image.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [image.width, image.height];
    c.getContext('2d')?.drawImage(image, 0, 0, c.width, c.height);
    const t = new CanvasTexture(c);
    t.flipY = flip;
    return t;
  }
}
