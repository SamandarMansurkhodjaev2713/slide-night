import { $, $$, onLanguage } from './dom';

/**
 * Where the washing hangs in its photograph, hundredths of the picture: the left and the right edge of the
 * screen, each with its top and its bottom. The first is for wide windows, the second for upright ones.
 */
const SCREEN = {
  w: { left: [45.7, 25.7, 70], right: [89.3, 22.4, 71.8] },
  t: { left: [23.5, 11, 72], right: [76.5, 11, 72] },
} as const;

/** Every photograph has a twin with the lamp the other way: on for eleven slides, off for the last one. */
const twin = (address: string): string => address.replace('/stills/', '/stills/other/');

export interface Photos {
  /** Put up the photograph of this slide. It is on the wall at once, and comes into focus when all of it is here. */
  hang(i: number): Promise<void>;
  /** The switch; null when nobody has touched it on this slide. */
  switched: boolean | null;
  readonly lit: boolean;
  press(on: boolean): void;
  /** The line between then and now, 0..1. */
  wipe(share: number): void;
}

/** The evening before the projector is ready: the same moments, the same switch, the same way in. */
export function photos(slots: readonly HTMLElement[]): Photos {
  const root = document.documentElement;
  const last = slots.length - 1;
  let hung = 0;
  let fetching = false;

  /** The nearest photographs are fetched one after another, for as long as they are needed. */
  const gather = async (): Promise<void> => {
    if (fetching) return;
    fetching = true;
    const all = [
      { image: $<HTMLImageElement>('.magazine .still img'), at: -1 },
      ...slots.flatMap((s, at) =>
        $$<HTMLImageElement>('.still img', s).map((image) => ({ image, at })),
      ),
    ];
    const far = (at: number): number => (at < 0 ? 1.2 : at < hung ? (hung - at) * 2.5 : at - hung);
    while (root.classList.contains('waiting')) {
      const next = all
        .filter(({ image, at }) => image?.loading === 'lazy' && far(at) < 2.6)
        .sort((a, b) => far(a.at) - far(b.at))[0]?.image;
      if (!next) break;
      next.loading = 'eager';
      await new Promise((ok) => {
        next.onload = next.onerror = ok;
        setTimeout(ok, 4000);
      });
    }
    fetching = false;
  };

  const twins = async (slot: HTMLElement): Promise<void> => {
    if ($('.other', slot)) return;
    const made = $$('.still:not(.within)', slot).map((still) => {
      const copy = still.cloneNode(true) as HTMLElement;
      copy.classList.add('other');
      for (const x of $$('source', copy))
        x.setAttribute('srcset', twin(x.getAttribute('srcset') ?? ''));
      const image = $<HTMLImageElement>('img', copy);
      if (image) {
        image.loading = 'eager';
        image.src = twin(image.src);
      }
      return { copy, image };
    });
    // A photograph the visitor has put in has no twin: it only gets a little more light.
    if (made.some(({ image }) => image?.src.startsWith('data:'))) return;
    slot.append(...made.map(({ copy }) => copy));
    await Promise.all(made.map(({ image }) => image?.decode()));
    for (const { copy } of made) copy.classList.add('here');
  };

  const show = (): void => {
    slots.forEach((s, i) => s.classList.toggle('switched', i === hung && all.lit !== (i === last)));
    const slot = slots[hung];
    if (slot?.matches('.switched')) void twins(slot).catch(() => undefined);
  };

  const all: Photos = {
    switched: null,
    get lit() {
      return all.switched ?? hung === last;
    },
    async hang(i) {
      if (i !== hung) all.switched = null;
      hung = i;
      show();
      slots.forEach((s, k) => s.classList.toggle('hung', k === i));
      const images = $$<HTMLImageElement>('.still:not(.within) img', slots[i]);
      for (const image of images) {
        image.fetchPriority = 'high';
        image.loading = 'eager';
      }
      await Promise.all(images.map((image) => image.decode())).catch(() => undefined);
      if (hung !== i) return;
      root.classList.add('lit');
      void gather();
    },
    press(on) {
      all.switched = on;
      show();
    },
    wipe(share) {
      // The screen is seen a little from the side, so the middle of the picture is not half way across it.
      for (const [name, { left, right }] of Object.entries(SCREEN)) {
        const [a, b] = [(1 - share) / (left[2] - left[1]), share / (right[2] - right[1])];
        const k = b / (a + b);
        const x = left[0] + (right[0] - left[0]) * k;
        root.style.setProperty(`--cut-${name}`, `${x.toFixed(2)}%`);
      }
    },
  };
  // Reached for: the other light is fetched before the press.
  for (const b of $$('[data-lights]'))
    for (const event of ['pointerenter', 'touchstart'] as const)
      b.addEventListener(
        event,
        () => {
          const slot = slots[hung];
          if (slot && root.classList.contains('waiting')) void twins(slot).catch(() => undefined);
        },
        { passive: true },
      );
  // Three of the photographs have words in them.
  onLanguage(() => {
    for (const x of $$('.other')) x.remove();
    show();
  });
  return all;
}
