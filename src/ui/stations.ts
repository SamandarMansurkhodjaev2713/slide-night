import type { Machine } from '../audio/machine';
import type { Evening } from '../scene';
import { indexOf } from '../state/deck';
import { $, $$, calm, onLanguage, strings } from './dom';

export interface Path {
  current(): number;
  /** Bring the words of one slide up. Called in the dark. */
  show(index: number): void;
  attach(): void;
  to(index: number, now?: boolean): void;
}

/** The page is a strip of slides. Scrolling passes them; each one that reaches the middle is a click. */
export function stations(scene: () => Evening | null, machine: Machine): Path {
  const slots = $$('.slot');
  const root = document.documentElement;
  // Measured when the layout changes, never while it scrolls.
  let tops: number[] = [];
  let tall = innerHeight;
  const measure = (): void => {
    tall = innerHeight;
    tops = slots.map((s) => s.offsetTop);
    tops.push(document.documentElement.scrollHeight);
  };
  new ResizeObserver(measure).observe(document.body);
  addEventListener('resize', measure);
  measure();
  const current = (): number => {
    const middle = scrollY + tall / 2;
    let best = 0;
    for (let i = 0; i < slots.length; i++) if ((tops[i] ?? 0) <= middle) best = i;
    return best;
  };
  /** The middle of the far half of a slide that can be walked into. */
  const into = (i: number): void => {
    const top = tops[i] ?? 0;
    const end = (tops[i + 1] ?? top) - top;
    // Everything on the screen is pinned, so the page itself may jump: the walk is what is seen.
    scrollTo({ top: top + end * 0.76 - tall / 2, behavior: 'instant' });
  };
  const to = (i: number, now = false): void => {
    if (!slots[i]) return;
    scrollTo({ top: tops[i] ?? 0, behavior: now || calm.matches ? 'instant' : 'smooth' });
  };
  const show = (index: number): void => {
    slots.forEach((s, i) => s.classList.toggle('on', i === index));
    root.dataset['slide'] = slots[index]?.id ?? '';
  };

  const lights = $<HTMLButtonElement>('[data-lights]');
  const label = (): void => {
    const on = scene()?.lightsOn ?? false;
    if (!lights) return;
    lights.textContent = strings.lights[on ? 1 : 0];
    lights.setAttribute('aria-pressed', String(on));
  };

  const attach = (): void => {
    let known = scene()?.index ?? 0;
    // Scroll events come at most once a frame, so there is nothing to throttle.
    const read = (): void => {
      const e = scene();
      if (!e) return;
      const i = current();
      const from = tops[i] ?? 0;
      const share = (scrollY + tall / 2 - from) / Math.max(1, (tops[i + 1] ?? from) - from);
      e.progress = Math.min(1, Math.max(0, share));
      if (i !== known) {
        known = i;
        e.lights(null);
        e.go(i);
        label();
      }
      // The first third of a deep slide is the room, the last third is the place itself.
      const deep = slots[i]?.dataset['deep'] !== undefined;
      e.wish = deep ? Math.min(1, Math.max(0, (share - 0.3) / 0.4)) : 0;
    };
    addEventListener('scroll', read, { passive: true });
    read();
    onLanguage(label);
    addEventListener('lamp', label);

    // Tab walks through every slide, seen or not: bring the slide along.
    for (const [i, s] of slots.entries())
      s.addEventListener('focusin', () => {
        if (i !== current()) to(i, true);
      });
    lights?.addEventListener('click', () => {
      const e = scene();
      e?.lights(!e.lightsOn);
      label();
    });
    for (const b of $$('[data-step]'))
      b.addEventListener('click', () =>
        to(Math.min(slots.length - 1, Math.max(0, current() + Number(b.dataset['step'])))),
      );
    addEventListener('keydown', (k) => {
      if (k.metaKey || k.ctrlKey || k.altKey || $('dialog[open]')) return;
      if ((k.target as Element).closest('input, select, textarea')) return;
      if (k.key === 'Escape' && root.classList.contains('in')) return to(current(), true);
      const step = k.key === 'ArrowRight' ? 1 : k.key === 'ArrowLeft' ? -1 : 0;
      if (!step) return;
      k.preventDefault();
      to(Math.min(slots.length - 1, Math.max(0, current() + step)));
    });
    for (const a of $$<HTMLAnchorElement>('main a[href^="#"], .word[href^="#"]'))
      a.addEventListener('click', (c) => {
        const i = indexOf(a.hash.slice(1));
        if (i < 0) return;
        c.preventDefault();
        to(i, true);
        slots[i]?.querySelector<HTMLElement>('h1, h2')?.focus();
      });

    for (const b of $$('[data-enter]')) b.addEventListener('click', () => into(current()));
    for (const b of $$('[data-leave]')) b.addEventListener('click', () => to(current(), true));

    const wipe = $<HTMLInputElement>('#wipe');
    const clean = (): void => {
      if (!wipe) return;
      scene()?.wipe(Number(wipe.value) / 100);
      wipe.setAttribute('aria-valuetext', `${wipe.value}${strings.cleaned}`);
    };
    wipe?.addEventListener('input', clean);
    onLanguage(clean);
    clean();
    hand(scene, machine, () => into(current()));
  };
  show(current());
  return { current, show, attach, to };
}

/** The pointer is a hand in the beam. A press on empty air folds it into the next animal, a press on the picture goes in. */
function hand(scene: () => Evening | null, machine: Machine, into: () => void): void {
  const root = document.documentElement;
  const at = (e: MouseEvent): [number, number] => [
    (e.clientX / innerWidth) * 2 - 1,
    1 - (e.clientY / innerHeight) * 2,
  ];
  const busy = (e: Event): boolean =>
    root.classList.contains('in') ||
    !!(e.target as Element).closest('a, button, input, label, summary, details, dialog, .say');
  /** The picture on the wall is a door, when there is something behind it. */
  const door = (e: MouseEvent): boolean =>
    !busy(e) && !$('dialog[open]') && !!scene()?.door(...at(e));
  addEventListener(
    'pointermove',
    (e) => {
      scene()?.point(...at(e), !busy(e) && !$('dialog[open]'));
      if (e.pointerType === 'mouse') root.classList.toggle('door', door(e));
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', () => scene()?.point(0, 0, false));
  addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') scene()?.point(0, 0, false);
  });
  addEventListener('pointercancel', () => scene()?.point(0, 0, false));
  addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' && !busy(e)) scene()?.point(...at(e), true);
  });
  addEventListener('click', (e) => {
    if (busy(e) || $('dialog[open]')) return;
    if (door(e)) {
      root.classList.remove('door');
      return into();
    }
    scene()?.fold();
    machine.play('switch');
  });
}
