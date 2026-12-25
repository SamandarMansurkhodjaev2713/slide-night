import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/** The page in whatever way this machine can show it: with the projector, or as photographs. */
const open = async (page: Page, path = './'): Promise<boolean> => {
  await page.goto(path);
  await expect(page.locator('html')).toHaveClass(/live|flat/, { timeout: 50_000 });
  return page.evaluate(() => document.documentElement.classList.contains('live'));
};
/** The projector itself. Runs on any computer with a graphics card; GitHub's machines have none. */
const live = async (page: Page, path = './'): Promise<void> => {
  test.skip(!(await open(page, path)), 'no graphics card here');
};
const reach = (page: Page, id: string) =>
  page.evaluate((x) => {
    const e = document.getElementById(x);
    if (e) scrollTo({ top: e.getBoundingClientRect().top + scrollY + 2, behavior: 'instant' });
  }, id);

test('scroll clicks through the slides and the words follow', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await live(page);
  await expect(page.locator('#title')).toHaveClass(/on/);
  for (const id of ['lake', 'dive', 'lights']) {
    await reach(page, id);
    await expect(page.locator(`#${id}`)).toHaveClass(/on/);
    await expect(page.locator('.slot.on')).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test('the magazine opens, closes and leads to a slide', async ({ page }) => {
  await open(page);
  await page.locator('[data-menu]').click();
  await expect(page.locator('.magazine')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.magazine')).toBeHidden();
  await expect(page.locator('[data-menu]')).toBeFocused();
  await page.locator('[data-menu]').click();
  await page.locator('.magazine a[href$="#price"]').click();
  await expect(page.locator('#price h2')).toBeInViewport();
});

test('the last slide was taken tonight: dark first, then the lamp', async ({ page }) => {
  await live(page);
  await reach(page, 'lights');
  await expect(page.locator('#lights')).toHaveClass(/on/);
  const lamp = page.locator('[data-lights]').first();
  await expect(lamp).toHaveAttribute('aria-pressed', 'false');
  await expect(lamp).toHaveAttribute('aria-pressed', 'true', { timeout: 15_000 });
});

test('one can step into a slide and come back', async ({ page }) => {
  await live(page);
  await reach(page, 'snow');
  await expect(page.locator('#snow')).toHaveClass(/on/);
  const enter = page.locator('#snow [data-enter]');
  await expect(enter).toBeVisible();
  // The place is carried in while the slide is being looked at.
  await page.waitForLoadState('networkidle');
  await enter.click();
  await expect(page.locator('html')).toHaveClass(/(^| )in( |$)/, { timeout: 15_000 });
  await expect(page.locator('#snow [data-leave]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).not.toHaveClass(/(^| )in( |$)/, { timeout: 15_000 });
  await expect(enter).toBeVisible();
  // The picture on the wall is the same door.
  const { width, height } = page.viewportSize() ?? { width: 1440, height: 900 };
  await page.waitForTimeout(1500);
  await page.mouse.click(
    width * (width > height ? 0.57 : 0.5),
    height * (width > height ? 0.42 : 0.35),
  );
  await expect(page.locator('html')).toHaveClass(/(^| )in( |$)/, { timeout: 15_000 });
});

test('the sum follows the ruler and is still there on the order page', async ({ page }) => {
  await open(page);
  await reach(page, 'price');
  await expect(page.locator('#price h2')).toBeInViewport();
  const before = await page.locator('#price [data-price]').first().textContent();
  await page.locator('#count').focus();
  await page.keyboard.press('ArrowRight');
  const after = await page.locator('#price [data-price]').first().textContent();
  expect(after).not.toBe(before);
  await page.goto('./order.html');
  await expect(page.locator('[data-price]').first()).toHaveText(after ?? '');
});

test('a visitor puts a photo in the gate and takes it out', async ({ page }) => {
  await open(page);
  await reach(page, 'yours');
  await expect(page.locator('#yours h2')).toBeInViewport();
  await page.locator('#photo').setInputFiles('art/lake.jpg');
  await expect(page.locator('.gate[data-state="full"]')).toBeVisible();
  await page.locator('[data-photo="remove"]').click();
  await expect(page.locator('.gate[data-state="empty"]')).toBeVisible();
  await page
    .locator('#photo')
    .setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no') });
  await expect(page.locator('#photo-error')).not.toBeEmpty();
});

test('the form says what is wrong, then puts the name on the screen', async ({ page }) => {
  await open(page, './order.html');
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('#name')).toBeFocused();
  await expect(page.locator('#name')).toHaveAttribute('aria-invalid', 'true');
  await page.locator('#name').fill('Vera Lind');
  await page.locator('#email').fill('vera@example.com');
  await page.locator('#address').fill('12 Mill Street, Porto');
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('.done')).toBeVisible();
  await expect(page.locator('[data-said]')).toContainText('Vera Lind');
  await page.locator('[data-edit]').click();
  await expect(page.locator('#email')).toHaveValue('vera@example.com');
});

test('the page remembers whose label is written, in both languages', async ({ page }) => {
  await open(page, './order.html');
  await page.locator('#name').fill('Vera Lind');
  await page.locator('#email').fill('vera@example.com');
  await page.locator('#address').fill('12 Mill Street, Porto');
  await page.locator('button[type="submit"]').click();
  await expect(page.locator('.done')).toBeVisible();
  await open(page);
  await expect(page.locator('#title .lead')).toContainText('Vera Lind');
  await expect(page.locator('#title .mount')).toHaveText('See the label');
  await page.locator('[data-lang]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('#title .lead')).toContainText('Vera Lind');
  await expect(page.locator('#title .mount')).toHaveText('Посмотреть ярлык');
  await open(page, './order.html');
  await expect(page.locator('[data-said]')).toContainText('Vera Lind');
});

test('every name in the magazine is whole at every size', async ({ page }) => {
  await open(page, './ru/');
  for (const [width, height] of [
    [320, 640],
    [360, 740],
    [390, 844],
    [768, 1024],
    [844, 390],
    [1008, 553],
    [1440, 780],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.locator('[data-menu]').click();
    const cut = await page.locator('.magazine li a').evaluateAll((all) =>
      all
        .filter((a) => {
          const words = document.createRange();
          words.selectNodeContents(a);
          const { left, right } = words.getBoundingClientRect();
          return left < 0 || right > innerWidth || a.getBoundingClientRect().height < 32;
        })
        .map((a) => a.textContent),
    );
    expect(cut, `${width}×${height}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.locator('.magazine')).toBeHidden();
  }
});

test('nothing scrolls the page but the visitor', async ({ page }) => {
  const lit = await open(page);
  const at = () => page.evaluate(() => scrollY);
  for (const share of [0.13, 0.31, 0.52, 0.77]) {
    const asked = await page.evaluate((k) => {
      const y = Math.round((document.documentElement.scrollHeight - innerHeight) * k);
      scrollTo({ top: y, behavior: 'instant' });
      return y;
    }, share);
    await page.waitForTimeout(700);
    expect(Math.abs((await at()) - asked)).toBeLessThan(2);
    if (lit) await expect(page.locator('.slot.on')).toHaveCount(1);
  }
  const before = await at();
  await page.locator('[data-menu]').click();
  await expect(page.locator('.magazine')).toBeVisible();
  await page.mouse.wheel(0, 400);
  await page.keyboard.press('Escape');
  await expect(page.locator('.magazine')).toBeHidden();
  expect(Math.abs((await at()) - before)).toBeLessThan(2);
});

test('the page listens while the lamp is still warming up', async ({ page }) => {
  await live(page);
  // A phone in the emulator has no wheel; a key does the same.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#lake')).toHaveClass(/on/, { timeout: 8_000 });
});

test('the words change language once, edge on', async ({ page }) => {
  await live(page);
  await reach(page, 'price');
  await expect(page.locator('#price')).toHaveClass(/on/);
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => {
    const words = document.querySelector('#price > .say');
    const title = words?.querySelector('h2');
    if (!words || !title) return;
    new MutationObserver(() => {
      const { width } = words.getBoundingClientRect();
      document.documentElement.dataset['edge'] = String(Math.round(width));
    }).observe(title, { characterData: true, subtree: true, childList: true });
  });
  await page.locator('[data-lang]').click();
  await expect(page.locator('html')).toHaveAttribute('data-edge', /^\d{1,2}$/);
  await expect(page.locator('#price > .say')).not.toHaveClass(/over/);
});

test('sound is off until asked', async ({ page }) => {
  await open(page);
  const button = page.locator('[data-sound]').first();
  if (!(await button.isVisible())) await page.locator('[data-menu]').click();
  const seen = page.locator('[data-sound]:visible').first();
  await expect(seen).not.toHaveAttribute('aria-pressed', 'true');
  await seen.click();
  await expect(seen).toHaveAttribute('aria-pressed', 'true');
});

test('the chosen language is remembered, and a link still wins', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => localStorage.setItem('slide-night-lang', 'ru'));
  await page.goto('./ru/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
});

for (const path of ['./', './ru/', './order.html', './ru/order.html', './404.html'])
  test(`nothing sticks out and axe is quiet on ${path}`, async ({ page }) => {
    await open(page, path);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });

test('a photograph of the room hangs there before the projector is ready', async ({ page }) => {
  // The room never comes. The page has to manage without it.
  await page.route('**/room/**', () => undefined);
  await page.goto('./');
  const html = page.locator('html');
  // Long enough for a machine without a graphics card to say so.
  await page.waitForTimeout(1200);
  test.skip(await html.evaluate((e) => e.classList.contains('flat')), 'no graphics card here');
  const shown = (id: string) =>
    page.locator(`#${id} .still img`).evaluate((e: HTMLImageElement) => {
      const { width, height } = e.getBoundingClientRect();
      return e.naturalWidth > 0 && width >= innerWidth && height >= innerHeight;
    });
  await expect.poll(() => shown('title'), { timeout: 3_000 }).toBe(true);
  for (const id of ['picnic', 'price']) {
    await reach(page, id);
    await expect(page.locator(`#${id}`)).toHaveClass(/on.*hung|hung.*on/);
    // Its small copy is up already; the photograph itself comes into focus when it arrives.
    await expect.poll(() => shown(id), { timeout: 3_000 }).toBe(true);
    await expect(page.locator('.slot.hung')).toHaveCount(1);
  }
  await page.locator('[data-lang]').click();
  await expect(html).toHaveAttribute('lang', 'ru');
  await expect.poll(() => shown('price')).toBe(true);
});

test('the switch, the line, the magazine and the way in work on photographs', async ({ page }) => {
  await page.route('**/room/**', () => undefined);
  await page.goto('./');
  const html = page.locator('html');
  await page.waitForTimeout(1200);
  test.skip(await html.evaluate((e) => e.classList.contains('flat')), 'no graphics card here');
  const drawn = (q: string) =>
    page
      .locator(q)
      .evaluate(
        (e: HTMLImageElement) => e.naturalWidth > 0 && getComputedStyle(e).display !== 'none',
      );

  const lamp = page.locator('[data-lights]:visible').first();
  await lamp.click();
  await expect(lamp).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#title > .other.here')).toBeVisible();
  await lamp.click();
  await expect(page.locator('#title > .other')).toBeHidden();

  await page.locator('[data-menu]').click();
  await expect.poll(() => drawn('.magazine .still img')).toBe(true);
  await page.locator('.magazine a[href$="#washing"]').click();
  await expect(page.locator('#washing')).toHaveClass(/on.*hung|hung.*on/);
  const line = () =>
    page.locator('#washing > .worn img').evaluate((e) => getComputedStyle(e).clipPath);
  const before = await line();
  await page.locator('#wipe').focus();
  await page.keyboard.press('End');
  expect(await line()).not.toBe(before);

  await page.locator('#washing [data-enter]').click();
  await expect(html).toHaveClass(/(^| )in( |$)/);
  await expect(page.locator('#washing > .within')).toHaveCSS('opacity', '1');
  const back = page.locator('#washing [data-leave]');
  await expect(back).toBeVisible();
  await back.click();
  await expect(html).not.toHaveClass(/(^| )in( |$)/);
  await expect(page.locator('#washing [data-enter]')).toBeVisible();
  // The picture itself is the same door.
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  await page.mouse.click(width * 0.66, height * 0.3);
  await expect(html).toHaveClass(/(^| )in( |$)/);
});

test('every slide has its own picture within 300 ms, however slow the network is', async ({
  page,
}) => {
  // The worst evening there is: neither the room nor a single photograph after the first one arrives.
  await page.route(/\/(room|small|stills)\/(?!title)/, () => undefined);
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const html = page.locator('html');
  test.skip(await html.evaluate((e) => e.classList.contains('flat')), 'no graphics card here');
  const ids = await page.locator('.slot').evaluateAll((all) => all.map((e) => e.id));
  for (const id of [...ids.slice(1), 'washing', 'title', 'price']) {
    await page.evaluate((x) => {
      const slot = document.getElementById(x);
      if (slot) scrollTo({ top: slot.offsetTop + 40, behavior: 'instant' });
    }, id);
    await page.waitForTimeout(300);
    const wall = await page.evaluate(() => {
      const seen = [...document.querySelectorAll('.slot > .still')].filter(
        (e) => getComputedStyle(e).display !== 'none' && !e.matches('.within'),
      );
      const image = seen[0]?.querySelector('img');
      return {
        slides: [...new Set(seen.map((e) => e.parentElement?.id))],
        light: seen[0] ? getComputedStyle(seen[0]).opacity : '',
        far: image ? getComputedStyle(image).backgroundImage.startsWith('url("data:') : false,
        words: document.querySelector('.slot.on')?.id,
      };
    });
    expect(wall, id).toEqual({ slides: [id], light: '1', far: true, words: id });
  }
});

test('a mistake on the label moves nothing, and each one has its own answer', async ({ page }) => {
  await page.goto('./order.html');
  const boxes = () =>
    page
      .locator('.field input')
      .evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top + scrollY)));
  const before = await boxes();
  await page.locator('#email').fill('nobody');
  await page.locator('button[type=submit]').click();
  const [name, email] = [page.locator('#name-error'), page.locator('#email-error')];
  await expect(name).not.toBeEmpty();
  await expect(email).toContainText('@');
  const wide = (page.viewportSize()?.width ?? 0) >= 640;
  if (wide) expect(await boxes()).toEqual(before);
  await page.locator('#email').fill('');
  await expect(email).not.toContainText('@');
  await expect(email).not.toBeEmpty();
  // An empty square looks empty.
  const box = page.locator('#glass');
  await expect(box).toHaveCSS('background-color', 'rgb(255, 250, 240)');
  await page.locator('.tick').click();
  await expect(box).toBeChecked();
  await expect(box).toHaveCSS('background-color', 'rgb(31, 73, 196)');
});

test('the remote control goes one slide at a time and stops at both ends', async ({ page }) => {
  await live(page);
  const back = page.locator('.remote [data-step="-1"]');
  const next = page.locator('.remote [data-step="1"]');
  await expect(back).toHaveAttribute('aria-disabled', 'true');
  await next.click();
  await expect(page.locator('#lake')).toHaveClass(/on/);
  await expect(back).not.toHaveAttribute('aria-disabled', 'true');
  await back.click();
  await expect(page.locator('#title')).toHaveClass(/on/);
  await reach(page, 'lights');
  await expect(next).toHaveAttribute('aria-disabled', 'true');
});

test('the tab keeps its icon when the address changes with the language', async ({ page }) => {
  await open(page);
  const icon = () => page.locator('link[rel="icon"]').evaluate((e: HTMLLinkElement) => e.href);
  const before = await icon();
  await page.locator('[data-lang]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  expect(await icon()).toBe(before);
});

test('no address leads out of the site while the language changes', async ({ page, baseURL }) => {
  // The site lives in a folder, as it does on GitHub: a wrong step up is then a step outside.
  const [site, folder] = [new URL(baseURL ?? ''), '/somebody/slide-night/'];
  const outside: string[] = [];
  page.on('request', (r) => {
    const { protocol, pathname } = new URL(r.url());
    if (/^http/.test(protocol) && !pathname.startsWith(folder)) outside.push(pathname);
  });
  page.on('response', (r) => void (r.status() >= 400 && outside.push(`${r.status()} ${r.url()}`)));
  await page.route(`**${folder}**`, async (route) => {
    const url = new URL(route.request().url());
    url.pathname = site.pathname + url.pathname.slice(folder.length);
    await route.fulfill({ response: await route.fetch({ url: url.href }) });
  });
  const addresses = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('body [href], body [src], body [srcset]')].map((e) => {
        const to =
          e.getAttribute('srcset') ?? e.getAttribute('src') ?? e.getAttribute('href') ?? '';
        return new URL(to, document.baseURI).pathname;
      }),
    );
  for (const file of ['', 'order.html']) {
    await page.goto(`${site.origin}${folder}${file}?lang=en`);
    const html = page.locator('html');
    await expect(html).toHaveClass(/live|flat|waiting/);
    const english = await addresses();
    // Everything is looked at on every frame, the ones between two languages too.
    await page.evaluate((root) => {
      const strays = new Set<string>();
      Object.assign(window, { strays });
      const look = (): void => {
        for (const a of document.querySelectorAll('a'))
          if (!a.pathname.startsWith(root)) strays.add(a.href);
        requestAnimationFrame(look);
      };
      look();
    }, folder);
    for (const lang of ['ru', 'en', 'ru', 'en']) {
      await page.locator('[data-lang]').dblclick();
      await expect(html).toHaveAttribute('lang', lang);
    }
    expect(new URL(page.url()).pathname).toBe(folder + file);
    expect(await addresses()).toEqual(english);
    expect(
      await page.evaluate(() => [...(window as unknown as { strays: string[] }).strays]),
    ).toEqual([]);
  }
  expect(outside).toEqual([]);
});

test('without a graphics card the evening is a page of photographs', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  expect(await open(page)).toBe(false);
  await expect(page.locator('#title .still img')).toBeInViewport();
  await page.locator('[data-lang]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.locator('[data-menu]').click();
  await page.locator('.magazine a[href$="#snow"]').click();
  await expect(page.locator('#snow h2')).toBeInViewport();
  await expect(page.locator('#snow .still:not(.within) img')).toBeVisible();
  await expect(page.locator('[data-enter]:visible')).toHaveCount(0);
});

test('without scripts the whole story is still a page', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(test.info().project.use.baseURL ?? '');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.slot .say h2').first()).toBeVisible();
  await context.close();
});
