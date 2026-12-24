// Small copies of the seven films: for the fan, the frames on the wall, and the first moment of a slide on a slow line.
// node art/small.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
for (const name of readdirSync('public/slides').filter((f) => f.endsWith('.webp'))) {
  const src = `data:image/webp;base64,${readFileSync(`public/slides/${name}`, 'base64')}`;
  const file = await page.evaluate(async (s) => {
    const image = new Image();
    image.src = s;
    await image.decode();
    const c = document.createElement('canvas');
    [c.width, c.height] = [480, 320];
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(image, 0, 0, 480, 320);
    return c.toDataURL('image/webp', 0.62).split(',')[1];
  }, src);
  writeFileSync(`public/slides/small/${name}`, file, 'base64');
}
await browser.close();
