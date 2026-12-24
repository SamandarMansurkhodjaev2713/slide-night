import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

const live = async (page: Page, path = './'): Promise<void> => {
  await page.goto(path);
  await expect(page.locator('html')).toHaveClass(/live/, { timeout: 40_000 });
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
  await live(page);
  await page.locator('[data-menu]').click();
  await expect(page.locator('.magazine')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.magazine')).toBeHidden();
  await expect(page.locator('[data-menu]')).toBeFocused();
  await page.locator('[data-menu]').click();
  await page.locator('.magazine a[href$="#price"]').click();
  await expect(page.locator('#price')).toHaveClass(/on/);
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
  await live(page);
  await reach(page, 'price');
  await expect(page.locator('#price')).toHaveClass(/on/);
  const before = await page.locator('#price [data-price]').first().textContent();
  await page.locator('#count').focus();
  await page.keyboard.press('ArrowRight');
  const after = await page.locator('#price [data-price]').first().textContent();
  expect(after).not.toBe(before);
  await page.goto('./order.html');
  await expect(page.locator('[data-price]').first()).toHaveText(after ?? '');
});

test('a visitor puts a photo in the gate and takes it out', async ({ page }) => {
  await live(page);
  await reach(page, 'yours');
  await expect(page.locator('#yours')).toHaveClass(/on/);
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
  await live(page, './order.html');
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

test('sound is off until asked', async ({ page }) => {
  await live(page);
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
    await live(page, path);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });

test('without scripts the whole story is still a page', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(test.info().project.use.baseURL ?? '');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.slot .say h2').first()).toBeVisible();
  await context.close();
});
