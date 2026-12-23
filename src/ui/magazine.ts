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
    box.showModal();
    root.classList.add('picking');
    scene()?.openMenu(true);
    (links.find((a) => a.hasAttribute('aria-current')) ?? links[0])?.focus();
  });
  box.addEventListener('close', () => {
    root.classList.remove('picking');
    scene()?.openMenu(false);
  });
  $('[data-close]', box)?.addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => {
    if (e.target === box) box.close();
  });
  for (const a of links) {
    const i = Number(a.dataset['pick']);
    const look = (): void => scene()?.pick(i);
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
