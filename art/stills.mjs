// Photographs of the live page: they hang there until the projector is ready, and for whoever has no graphics card.
// Each shows a little more than any window does, so that the page can put it exactly where the picture will be.
// node art/stills.mjs http://127.0.0.1:5207/ [ids…]
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [base, ...only] = process.argv.slice(2);
const args = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: 'chromium', args });
const press = await browser.newPage();
/** Taken at twice the size, which takes the grain out, and pressed until it weighs less than 58 KB. */
const webp = (png, width, height) =>
  press.evaluate(
    async ([src, w, h]) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = [w, h];
      const g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(image, 0, 0, w, h);
      let file = '';
      for (let q = 0.8; q > 0.2; q -= 0.04) {
        file = c.toDataURL('image/webp', q).split(',')[1];
        if (file.length * 0.75 < 58_000) break;
      }
      return file;
    },
    [`data:image/png;base64,${png.toString('base64')}`, width, height],
  );
const CLEAN = '.say, .top, .remote, .label, .still, dialog { visibility: hidden !important }';
/** The cat takes its time, and so does whoever looks for the light switch. */
const WAIT = { cat: 6500, lights: 6000, order: 2500, lost: 7000 };
const wanted = (id) => !only.length || only.includes(id);

for (const [suffix, width, height, margin] of [
  ['', 1600, 1024, 1.25],
  ['-tall', 848, 1113, 1.05],
]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'en-US' });
  await page.addInitScript((m) => {
    addEventListener('DOMContentLoaded', () => (document.documentElement.dataset.margin = m));
  }, String(margin));
  const open = async (path) => {
    await page.goto(base + path);
    await page.waitForSelector('html.live:not(.waiting)', { timeout: 60_000 });
    await page.addStyleTag({ content: CLEAN });
  };
  const shoot = async (id, folder = '') => {
    await page.waitForTimeout(WAIT[id] ?? 1900);
    const png = await page.screenshot({ type: 'png' });
    writeFileSync(`public/stills/${folder}${id}${suffix}.webp`, await webp(png, width, height), 'base64');
  };
  const walk = async (ids, folder) => {
    for (const id of ids.filter(wanted)) {
      await page.evaluate((x) => {
        const e = document.getElementById(x);
        scrollTo({ top: e.getBoundingClientRect().top + scrollY + 2, behavior: 'instant' });
      }, id);
      await shoot(id, folder);
    }
  };
  await open('');
  await walk(await page.$$eval('.slot', (s) => s.map((x) => x.id)));
  for (const [id, path] of [
    ['order', 'order.html'],
    ['lost', '404.html'],
  ]) {
    if (!wanted(id)) continue;
    await open(path);
    await shoot(id);
  }
  // Three of them have words in the picture.
  await open('ru/');
  await walk(['tent', 'yours', 'price'], 'ru/');
  await page.close();
}
if (wanted('cover')) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, locale: 'en-US' });
  await page.goto(base);
  await page.waitForSelector('html.live:not(.waiting)', { timeout: 60_000 });
  await page.addStyleTag({ content: CLEAN });
  await page.waitForTimeout(1900);
  await page.screenshot({ path: 'public/cover.jpg', type: 'jpeg', quality: 86 });
}
await browser.close();
