import type { Machine } from '../audio/machine';
import type { Evening } from '../scene';
import { indexOf } from '../state/deck';
import { $, $$, calm, fit, frame, onLanguage, say, strings } from './dom';
import { photos } from './photos';

export interface Path {
  current(): number;
  /** Bring the words of one slide up, or put all of them away: -1. */
  show(index: number): void;
  attach(): void;
  /** The projector has arrived: tell it where the page is. */
  sync(): void;
  to(index: number): void;
  /** What the visitor did with the switch while there were only photographs. */
  readonly switched: boolean | null;
}

/** Whoever pressed "step inside" has got there, or has gone somewhere else. */
const arrived = (): void => {
  for (const b of $$('[data-enter]')) b.setAttribute('aria-busy', 'false');
};

/** Through the wall, or back out of it. */
export function through(inside: boolean): void {
  const slot = $('.slot.on');
  const [here, there] = inside
    ? ['[data-enter]', '[data-leave]']
    : ['[data-leave]', '[data-enter]'];
  const held = !!slot && slot.querySelector(here) === document.activeElement;
  document.documentElement.classList.toggle('in', inside);
  arrived();
  // The button that was pressed is gone, so the keyboard waits on the one that undoes it.
  if (held) slot.querySelector<HTMLElement>(there)?.focus({ preventScroll: true });
}

/** The page is a strip of slides. Scrolling passes them; each one that reaches the middle is a click. */
export function stations(scene: () => Evening | null, machine: Machine): Path {
  const slots = $$('.slot');
  const root = document.documentElement;
  // Measured when the layout changes, never while it scrolls.
  let tops: number[] = [];
  let tall = frame.h;
  /** Which slide, and how far down it: survives a turned phone and a pulled window. */
  let place: [number, number] | null = null;
  const measure = (): void => {
    const was = tops;
    fit();
    tall = frame.h;
    tops = slots.map((s) => s.offsetTop);
    tops.push(document.documentElement.scrollHeight);
    if (!place || Math.abs((was.at(-1) ?? 0) - (tops.at(-1) ?? 0)) < 2) return;
    const [i, share] = place;
    const from = tops[i] ?? 0;
    const top = from + ((tops[i + 1] ?? from) - from) * share - tall / 2;
    scrollTo({ top, behavior: 'instant' });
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
    scrollTo({ top: top + end * 0.76 - tall / 2, behavior: 'instant' });
  };
  /**
   * Everything on the screen is pinned, so the page itself may jump: what is seen is one slide going up and
   * another coming down, however far apart they are. Nobody is flown through the whole evening.
   */
  const to = (i: number): void => {
    if (slots[i]) scrollTo({ top: tops[i] ?? 0, behavior: 'instant' });
  };
  const pictures = photos(slots);
  const show = (index: number): void => {
    if (index >= 0 && root.classList.contains('waiting')) void pictures.hang(index);
    slots.forEach((s, i) => s.classList.toggle('on', i === index));
    arrived();
    // The first words were there before the lamp: they do not have to arrive.
    if (index < 0) root.classList.add('moved');
    if (slots[index]) root.dataset['slide'] = slots[index].id;
  };

  const lights = $$('[data-lights]');
  const label = (): void => {
    const on = scene()?.lightsOn ?? pictures.lit;
    for (const b of lights) say(b, strings.lights[on ? 1 : 0], on);
  };

  const steps = $$('[data-step]');
  /** There is nothing before the first slide and nothing after the last, and the remote control says so. */
  const ends = (i: number): void => {
    for (const b of steps) {
      const over = i === (Number(b.dataset['step']) > 0 ? slots.length - 1 : 0);
      if (over) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    }
  };
  let sync = (): void => undefined;
  const attach = (): void => {
    let known = current();
    let within = false;
    // Scroll events come at most once a frame, so there is nothing to throttle.
    const read = (): void => {
      const e = scene();
      const i = current();
      const from = tops[i] ?? 0;
      const share = (scrollY + tall / 2 - from) / Math.max(1, (tops[i + 1] ?? from) - from);
      place = [i, share];
      if (i !== known) ends(i);
      // The first part of a deep slide is the room, the rest is the place. Half way through a wall is nowhere
      // to stop, so that step is taken whole, and taken back a little later than it was made.
      within =
        slots[i]?.dataset['deep'] !== undefined && !calm.matches && share > (within ? 0.34 : 0.42);
      if (!e) {
        // The projector is still being carried in: the words and the photographs do without it.
        if (i !== known) {
          root.classList.add('moved');
          show(i);
          known = i;
          label();
        }
        if (within !== root.classList.contains('in')) through(within);
        return;
      }
      e.progress = Math.min(1, Math.max(0, share));
      if (i !== known) {
        known = i;
        e.lights(null);
        e.go(i);
        label();
      }
      // Inside a photograph, and out again before the place itself has come.
      if (!within && !e.inside && root.classList.contains('in')) through(false);
      e.wish = within ? Math.min(1, 0.6 + Math.max(0, share - 0.34)) : 0;
    };
    addEventListener('scroll', read, { passive: true });
    ends(known);
    read();
    sync = () => {
      measure();
      known = scene()?.index ?? current();
      if (!scene()) show(known);
      read();
      label();
      scene()?.wipe(Number($<HTMLInputElement>('#wipe')?.value ?? 50) / 100);
    };
    onLanguage(label);
    addEventListener('lamp', label);

    // Tab walks through every slide, seen or not: bring the slide along.
    for (const [i, s] of slots.entries())
      s.addEventListener('focusin', () => {
        if (i !== current()) to(i);
      });
    for (const b of lights)
      b.addEventListener('click', () => {
        const e = scene();
        if (e) e.lights(!e.lightsOn);
        else {
          machine.play('switch');
          pictures.press(!pictures.lit);
        }
        label();
      });
    for (const b of $$('[data-step]'))
      b.addEventListener('click', () =>
        to(Math.min(slots.length - 1, Math.max(0, current() + Number(b.dataset['step'])))),
      );
    addEventListener('keydown', (k) => {
      if (k.metaKey || k.ctrlKey || k.altKey || $('dialog[open]')) return;
      if ((k.target as Element).closest('input, select, textarea')) return;
      if (k.key === 'Escape' && root.classList.contains('in')) return to(current());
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
        // Asked for the slide that is already up: it is taken out and put back.
        if (i === current() && !root.classList.contains('in')) {
          const e = scene();
          if (e) e.again();
          else $('.hung > .still')?.animate({ opacity: [0.2, 0.75, 0.6, 1] }, 420);
        }
        to(i);
        slots[i]?.querySelector<HTMLElement>('h1, h2')?.focus();
      });

    for (const b of $$('[data-enter]'))
      b.addEventListener('click', () => {
        // It stays down until we are on the other side.
        b.setAttribute('aria-busy', 'true');
        into(current());
      });
    for (const b of $$('[data-leave]')) b.addEventListener('click', () => to(current()));

    const wipe = $<HTMLInputElement>('#wipe');
    const clean = (): void => {
      if (!wipe) return;
      scene()?.wipe(Number(wipe.value) / 100);
      pictures.wipe(Number(wipe.value) / 100);
      wipe.setAttribute('aria-valuetext', `${wipe.value}${strings.cleaned}`);
    };
    wipe?.addEventListener('input', clean);
    onLanguage(clean);
    clean();
    const deep = (): boolean =>
      root.classList.contains('waiting') &&
      slots[current()]?.dataset['deep'] !== undefined &&
      !calm.matches;
    hand(scene, machine, deep, () => into(current()));
  };
  show(current());
  return {
    current,
    show,
    attach,
    sync: () => sync(),
    to,
    get switched() {
      return pictures.switched;
    },
  };
}

/** The pointer is a hand in the beam. A press on empty air folds it into the next animal, a press on the picture goes in. */
function hand(
  scene: () => Evening | null,
  machine: Machine,
  deep: () => boolean,
  into: () => void,
): void {
  const root = document.documentElement;
  const at = (e: MouseEvent): [number, number] => [
    (e.clientX / frame.w) * 2 - 1,
    1 - (e.clientY / frame.h) * 2,
  ];
  const busy = (e: Event): boolean =>
    root.classList.contains('in') ||
    !!(e.target as Element).closest('a, button, input, label, summary, details, dialog, .say');
  /** The picture on the wall is a door, when there is something behind it. A photograph is a door all over. */
  const door = (e: MouseEvent): boolean =>
    !busy(e) && !$('dialog[open]') && (scene()?.door(...at(e)) ?? deep());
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
