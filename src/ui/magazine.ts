import type { Evening } from '../scene';
import { $, $$ } from './dom';
import type { Path } from './stations';

/** The menu: the drum seen from above. The slide you point at comes up to be looked at. */
export function magazine(scene: () => Evening | null, path: Path | null): void {
  const box = $<HTMLDialogElement>('.magazine');
  const button = $('[data-menu]');
  if (!box || !button) return;
  const root = document.documentElement;
  const links = $$<HTMLAnchorElement>('[data-pick]', box);

  const mark = (): void => {
    links.forEach((a) => {
      const here = path && Number(a.dataset['pick']) === path.current();
      if (here) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  };
  button.addEventListener('click', () => {
    mark();
    button.setAttribute('aria-expanded', 'true');
    box.showModal();
    root.classList.add('picking');
    scene()?.openMenu(true);
    (links.find((a) => a.hasAttribute('aria-current')) ?? links[0])?.focus();
  });
  box.addEventListener('close', () => {
    root.classList.remove('picking');
    button.setAttribute('aria-expanded', 'false');
    scene()?.openMenu(false);
    // The browser gives focus back while the header is still hidden, so it has to be given again.
    button.focus({ preventScroll: true });
  });
  $('[data-close]', box)?.addEventListener('click', () => box.close());
  // The slides themselves can be pointed at, not only their names.
  let near = -1;
  let pressed = -1;
  const words = (e: Event): boolean => !!(e.target as Element).closest('a, button');
  const aim = (e: PointerEvent): number =>
    scene()?.under((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2) ?? -1;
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
      path.to(i, true);
      history.replaceState(null, '', a.hash);
    });
  }
}
