// Photographs of the live page for visitors without WebGL, and the cover.
// node art/stills.mjs http://127.0.0.1:5207/ [ids…]
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [base, ...only] = process.argv.slice(2);
const args = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: 'chromium', args });
const press = await browser.newPage();
const webp = (jpeg, quality) =>
  press.evaluate(
    async ([src, q]) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const c = document.createElement('canvas');
      [c.width, c.height] = [image.width, image.height];
      c.getContext('2d').drawImage(image, 0, 0);
      return c.toDataURL('image/webp', q).split(',')[1];
    },
    [`data:image/png;base64,${jpeg.toString('base64')}`, quality],
  );
const CLEAN = '.say, .top, .remote, .label, dialog { visibility: hidden !important }';

for (const [suffix, width, height] of [
  ['', 1440, 900],
  ['-tall', 780, 1170],
]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, locale: 'en-US' });
  const open = async (path) => {
    await page.goto(base + path);
    await page.waitForSelector('html.live', { timeout: 60_000 });
    await page.addStyleTag({ content: CLEAN });
  };
  const shoot = async (name, wait, folder = '') => {
    if (only.length && !only.includes(name)) return;
    await page.waitForTimeout(wait);
    const png = await page.screenshot({ type: 'png' });
    writeFileSync(`public/stills/${folder}${name}${suffix}.webp`, await webp(png, 0.72), 'base64');
  };
  await open('');
  for (const id of await page.$$eval('.slot', (s) => s.map((x) => x.id))) {
    if (only.length && !only.includes(id)) continue;
    await page.evaluate((x) => {
      const e = document.getElementById(x);
      scrollTo({ top: e.getBoundingClientRect().top + scrollY + 2, behavior: 'instant' });
    }, id);
    await shoot(id, { cat: 6500, lights: 6000 }[id] ?? 3500);
  }
  if (!only.length || only.includes('order')) {
    await open('order.html');
    await shoot('order', 2500);
  }
  if (!only.length || only.includes('lost')) {
    await open('404.html');
    await shoot('lost', 7000);
  }
  // Two of them have words in the picture.
  await open('ru/');
  for (const id of ['tent', 'yours']) {
    if (only.length && !only.includes(id)) continue;
    await page.evaluate((x) => {
      const e = document.getElementById(x);
      scrollTo({ top: e.getBoundingClientRect().top + scrollY + 2, behavior: 'instant' });
    }, id);
    await shoot(id, 3500, 'ru/');
  }
  await page.close();
}
if (!only.length || only.includes('cover')) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, locale: 'en-US' });
  await page.goto(base);
  await page.waitForSelector('html.live', { timeout: 60_000 });
  await page.addStyleTag({ content: CLEAN });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: 'public/cover.jpg', type: 'jpeg', quality: 86 });
}
await browser.close();
