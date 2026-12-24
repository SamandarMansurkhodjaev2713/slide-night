// Photographs of the live page: they hang there until the projector is ready, and for whoever has no graphics card.
// Each shows a little more than any window does, so that the page can put it exactly where the picture will be.
// stills/other has the same moments with the lamp the other way; worn is the washing before it was washed;
// in-* is the place behind a slide; menu is the drum with its fan.
// node art/stills.mjs http://127.0.0.1:5207/ [names…]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [base, ...only] = process.argv.slice(2);
const args = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: 'chromium', args });
const press = await browser.newPage();
for (const folder of ['ru', 'other', 'other/ru']) mkdirSync(`public/stills/${folder}`, { recursive: true });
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
const CLEAN = '.say, .there, .top, .remote, .label, .still, dialog { visibility: hidden !important }';
/** The cat takes its time, and so does whoever looks for the light switch. */
const WAIT = { cat: 6500, lights: 6000, order: 2500, lost: 7000 };
const DEEP = ['lake', 'washing', 'snow'];
const wanted = (id) => !only.length || only.includes(id);

for (const [suffix, width, height, margin] of [
  ['', 1600, 1024, 1.25],
  ['-tall', 848, 1113, 1.05],
]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, locale: 'en-US' });
  await page.addInitScript(() => {
    addEventListener(
      'DOMContentLoaded',
      () => (document.documentElement.dataset.margin = sessionStorage.getItem('margin')),
    );
  });
  const open = async (path, m = margin) => {
    await page.goto(`${base}icon.svg`);
    await page.evaluate((x) => sessionStorage.setItem('margin', x), m);
    await page.goto(base + path);
    await page.waitForSelector('html.live:not(.waiting)', { timeout: 60_000 });
    await page.addStyleTag({ content: CLEAN });
  };
  const shoot = async (name, wait = 1900) => {
    await page.waitForTimeout(wait);
    const png = await page.screenshot({ type: 'png' });
    writeFileSync(`public/stills/${name}${suffix}.webp`, await webp(png, width, height), 'base64');
  };
  /** 0 is the beginning of the slide, 0.76 the middle of the place behind it. */
  const go = (id, share = 0) =>
    page.evaluate(
      ([x, k]) => {
        const e = document.getElementById(x);
        const top = e.getBoundingClientRect().top + scrollY + 2;
        scrollTo({ top: k ? top + e.offsetHeight * k - innerHeight / 2 : top, behavior: 'instant' });
      },
      [id, share],
    );
  const lamp = () => page.evaluate(() => document.querySelector('[data-lights]').click());
  const wipe = (v) =>
    page.evaluate((x) => {
      const rule = document.querySelector('#wipe');
      rule.value = x;
      rule.dispatchEvent(new Event('input', { bubbles: true }));
    }, v);
  const walk = async (ids, folder = '') => {
    for (const id of ids.filter(wanted)) {
      if (id === 'washing') await wipe(100);
      await go(id);
      await shoot(folder + id, WAIT[id]);
      if (id === 'washing') {
        await wipe(0);
        await shoot('worn', 500);
      }
      await lamp();
      await shoot(`other/${folder}${id}`, 1300);
      if (id !== 'washing') continue;
      await wipe(100);
      await shoot('other/washing', 500);
      await wipe(0);
      await shoot('other/worn', 500);
      await wipe(100);
    }
  };
  await open('');
  await walk(await page.$$eval('.slot', (s) => s.map((x) => x.id)));
  if (wanted('menu')) {
    await go('title');
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelector('[data-menu]').click());
    await shoot('menu');
  }
  // Out there an upright lens is wider than in the room, so there is more to be kept round the edges.
  const deep = DEEP.filter((x) => wanted(`in-${x}`));
  if (deep.length) await open('', Math.max(margin, 1.2));
  for (const id of deep) {
    await go(id);
    await page.waitForTimeout(2500);
    await go(id, 0.76);
    await page.waitForSelector('html.in', { timeout: 20_000 });
    await shoot(`in-${id}`, 5500);
  }
  for (const [id, path] of [
    ['order', 'order.html'],
    ['lost', '404.html'],
  ]) {
    if (!wanted(id)) continue;
    await open(path);
    await shoot(id, WAIT[id]);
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
