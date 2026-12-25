// node art/far.mjs: every photograph once more, as small as a stamp. They travel inside the page, so whichever slide
// somebody turns to is on the wall at once, out of focus, and comes into focus when its photograph arrives.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const DIR = 'public/stills/';
const SKIP = /^(order|lost)/;
const files = ['', 'ru/'].flatMap((d) =>
  readdirSync(DIR + d)
    .filter((f) => f.endsWith('.webp') && !SKIP.test(f))
    .map((f) => d + f),
);
const browser = await chromium.launch();
const page = await browser.newPage();
const far = {};
for (const f of files) {
  const [w, h] = f.endsWith('-tall.webp') ? [54, 71] : [96, 61];
  far[f.replace('.webp', '')] = await page.evaluate(
    async ([data, width, height]) => {
      const image = new Image();
      image.src = `data:image/webp;base64,${data}`;
      await image.decode();
      const c = Object.assign(document.createElement('canvas'), { width, height });
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(image, 0, 0, width, height);
      return c.toDataURL('image/webp', 0.5).split(',')[1];
    },
    [readFileSync(DIR + f, 'base64'), w, h],
  );
}
await browser.close();
writeFileSync('src/pages/far.json', `${JSON.stringify(far, null, 2)}\n`);
const all = Object.values(far).reduce((n, x) => n + x.length, 0);
console.log(files.length, 'photographs,', Math.round(all / 1024), 'KB together');
