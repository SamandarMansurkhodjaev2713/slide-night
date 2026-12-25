import type { Evening } from '../scene';
import { $, $$, calm, frame } from './dom';
import type { Path } from './stations';
import type { Machine } from '../audio/machine';

/** The menu: the drum seen from above. The slide you point at comes up to be looked at. */
export function magazine(scene: () => Evening | null, path: Path | null, machine: Machine): void {
  const box = $<HTMLDialogElement>('.magazine');
  const button = $('[data-menu]');
  if (!box || !button) return;
  const root = document.documentElement;
  const links = $$<HTMLAnchorElement>('[data-pick]', box);
  // On an upright screen the names turn under the fan, on a wide one the whole sheet does.
  const sheets = [box, ...$$('ol', box)];

  const mark = (): void => {
    links.forEach((a) => {
      const here = path && Number(a.dataset['pick']) === path.current();
      if (here) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  };
  // Safari hears a wheel before it notices that a dialog has opened, and rolls the page behind it.
  let held = 0;
  let opened = 0;
  addEventListener('scroll', () => {
    if (box.open && performance.now() - opened < 800 && Math.abs(scrollY - held) > 1)
      scrollTo({ top: held, behavior: 'instant' });
  });
  button.addEventListener('click', () => {
    mark();
    button.setAttribute('aria-expanded', 'true');
    held = scrollY;
    opened = performance.now();
    box.showModal();
    root.classList.add('picking');
    more();
    scene()?.openMenu(true);
    machine.play('fan');
    (links.find((a) => a.hasAttribute('aria-current')) ?? links[0])?.focus();
  });
  box.addEventListener('close', () => {
    root.classList.remove('picking');
    button.setAttribute('aria-expanded', 'false');
    scene()?.openMenu(false);
    machine.play('shut');
    // The browser gives focus back while the header is still hidden, so it has to be given again.
    button.focus({ preventScroll: true });
  });
  $('[data-close]', box)?.addEventListener('click', () => box.close());
  // Names below the edge: a key says that there are more of them, until the last one is up.
  const list = $('ol', box);
  const more = (): void => {
    if (list)
      box.classList.toggle('more', list.scrollHeight - list.clientHeight - list.scrollTop > 24);
  };
  list?.addEventListener('scroll', more, { passive: true });
  addEventListener('resize', more);
  $('.turn', box)?.addEventListener('click', () =>
    list?.scrollBy({ top: list.clientHeight * 0.7, behavior: calm.matches ? 'instant' : 'smooth' }),
  );
  // A wheel turns the list and nothing else. Safari would roll the page behind the dialog while it is still opening.
  box.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      for (const x of sheets) x.scrollTop += e.deltaY * (e.deltaMode ? 24 : 1);
    },
    { passive: false },
  );
  // On a phone it is pushed back down with a finger, the way it came up.
  let from = 0;
  const top = (): boolean => sheets.every((x) => x.scrollTop <= 0);
  box.addEventListener(
    'touchstart',
    (e) => {
      from = !top() || e.touches.length > 1 ? 0 : (e.touches[0]?.clientY ?? 0);
    },
    { passive: true },
  );
  box.addEventListener(
    'touchend',
    (e) => {
      if (from && (e.changedTouches[0]?.clientY ?? 0) - from > 90 && top()) box.close();
    },
    { passive: true },
  );
  // The slides themselves can be pointed at, not only their names.
  let near = -1;
  let pressed = -1;
  const words = (e: Event): boolean => !!(e.target as Element).closest('a, button');
  const aim = (e: PointerEvent): number =>
    scene()?.under((e.clientX / frame.w) * 2 - 1, 1 - (e.clientY / frame.h) * 2) ?? -1;
  const point = (i: number): void => {
    if (i === near) return;
    near = i;
    links.forEach((a) => a.classList.toggle('near', i >= 0 && Number(a.dataset['pick']) === i));
    scene()?.pick(i);
  };
  box.addEventListener('pointermove', (e) => {
    if (words(e)) return;
    point(aim(e));
    box.classList.toggle('over', near >= 0);
  });
  box.addEventListener('pointerdown', (e) => {
    pressed = words(e) ? -1 : aim(e);
  });
  box.addEventListener('click', (e) => {
    if (words(e)) return;
    const link = links.find((a) => pressed >= 0 && Number(a.dataset['pick']) === pressed);
    if (link) link.click();
    else box.close();
  });
  for (const a of links) {
    const i = Number(a.dataset['pick']);
    const look = (): void => point(i);
    a.addEventListener('pointerenter', look);
    a.addEventListener('focus', look);
    a.addEventListener('click', (e) => {
      if (!path || i < 0) return;
      e.preventDefault();
      box.close();
      path.to(i);
      history.replaceState(null, '', a.hash);
    });
  }
}
