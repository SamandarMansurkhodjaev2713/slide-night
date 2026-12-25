// node art/glow.mjs: what light each film throws on the room, six numbers across and down for each way of holding the screen.
// Worked out here once: asking a browser for it means waiting for the graphics card in the middle of a movement.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const deck = readFileSync('src/state/deck.ts', 'utf8');
const films = [...deck.matchAll(/film: '(\w+)' \}, focal: ([\d.]+)/g)].map((m) => [m[1], +m[2]]);
const browser = await chromium.launch();
const page = await browser.newPage();
const glow = {};
for (const [name, focal] of films) {
  glow[name] = await page.evaluate(
    async ([data, centre]) => {
      const image = new Image();
      image.src = `data:image/webp;base64,${data}`;
      await image.decode();
      const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const read = (x, w) => {
        const c = Object.assign(document.createElement('canvas'), { width: 30, height: 20 });
        const g = c.getContext('2d');
        g.drawImage(image, x * image.width, 0, w * image.width, image.height, 0, 0, 30, 20);
        const d = g.getImageData(0, 0, 30, 20).data;
        const six = Array.from({ length: 6 }, () => [0, 0, 0]);
        for (let i = 0; i < 600; i++) {
          const zone = six[Math.floor((i % 30) / 10) + 3 * Math.floor(i / 300)];
          for (const k of [0, 1, 2]) zone[k] += linear(d[i * 4 + k] / 255) / 100;
        }
        return six.map((z) => z.map((v) => +v.toFixed(4)));
      };
      const w = 4 / 9;
      return { wide: read(0, 1), tall: read(Math.min(1 - w, Math.max(0, centre - w / 2)), w) };
    },
    [readFileSync(`public/slides/small/${name}.webp`, 'base64'), focal],
  );
}
await browser.close();
writeFileSync('src/gl/glow.json', JSON.stringify(glow));
console.log(Object.keys(glow).join(' '));
