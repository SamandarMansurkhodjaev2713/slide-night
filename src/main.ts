import { Machine } from './audio/machine';
import { able } from './gl/able';
import type { Evening } from './scene';
import { euros } from './state/price';
import { recall, remember } from './state/store';
import { $, $$, calm, fit, onLanguage, say, strings } from './ui/dom';
import { label, written } from './ui/label';
import { language } from './ui/language';
import { magazine } from './ui/magazine';
import { named, order } from './ui/order';
import { price } from './ui/price';
import { stations, through } from './ui/stations';
import { yours } from './ui/yours';

const root = document.documentElement;
const machine = new Machine();
const home = strings.page === 'home';
root.dataset['run'] = '';
let evening: Evening | null = null;
const scene = (): Evening | null => evening;

const amount = price(strings, (text) => evening?.setPrice(text));
const path = home ? stations(scene, machine) : null;
path?.attach();
const own = home ? yours(scene, strings) : null;
if (strings.page === 'order') order(scene, amount, machine);
label(amount);
magazine(scene, path, machine);
language(scene);

const sound = (): void => {
  for (const x of $$('[data-sound]')) say(x, strings.sound[machine.on ? 1 : 0], machine.on);
};
const hear = async (): Promise<void> => {
  // The button answers first: a loudspeaker may take half a second to wake up.
  const done = machine.toggle();
  sound();
  await done;
  remember('sound', machine.on ? '1' : null, 'localStorage');
  sound();
};
for (const b of $$('[data-sound]')) b.addEventListener('click', () => void hear());
onLanguage(sound);
// Asked for on an earlier evening: a browser lets it begin only with the first touch.
if (recall('sound', 'localStorage') === '1') {
  const wait = new AbortController();
  for (const e of ['pointerup', 'keydown'] as const)
    addEventListener(
      e,
      (x) => {
        wait.abort();
        if (!machine.on && !(x.target as Element).closest('[data-sound]')) void hear();
      },
      { signal: wait.signal },
    );
}
// Everything made of cardboard or steel says so when it is pressed.
addEventListener('pointerdown', (e) => {
  const what = (e.target as Element).closest('.mount, .key, summary, .remote button');
  if (what) machine.play(what.matches('.key, .remote button') ? 'switch' : 'card');
});
addEventListener('input', ({ target }) => {
  if (target === $('#count')) machine.play('tick');
  if (target === $('#wipe')) machine.play('foam');
});

document.addEventListener('visibilitychange', () => {
  machine.hush(document.hidden);
  evening?.hide(document.hidden);
});

const canvas = $<HTMLCanvasElement>('canvas.stage');

/** The page works without the projector; this only decides whether to bring it in. */
async function projector(): Promise<void> {
  if (!canvas) return;
  const { Evening } = await import('./scene');
  fit();
  const { lang } = strings;
  const ready = await Evening.open({
    canvas,
    strings,
    machine,
    still: calm.matches,
    sharp: Math.min(1, Number(recall('sharp') ?? 1) || 1),
    price: euros(amount.value, strings.lang),
    guest: (written()?.name ?? '').replaceAll('|', ' ').slice(0, 24),
    onLift: () => path?.show(-1),
    onDrop: (i) => path?.show(i),
    onDepth: through,
    onArrive: (there) => root.classList.toggle('beyond', there),
  });
  if (strings.page === 'order') {
    const mine = written();
    if (mine) ready.special('yours', named(mine.name), false, false);
    else ready.special('order', { key: 'white', card: 'white', text: '' }, true, false);
  }
  if (strings.page === 'lost') {
    ready.special(
      'lost',
      { key: 'lost', url: `${strings.root}slides/picnic.webp`, focal: 0.4 },
      false,
      false,
    );
    ready.burn();
  }
  // While it was being carried in somebody may have turned pages, moved the ruler, put a slide in.
  ready.resize();
  ready.setPrice(euros(amount.value, strings.lang));
  const slide = own?.();
  if (slide) ready.setPhoto(slide);
  await ready.thumbs().catch(() => undefined);
  await ready.begin(path?.current() ?? 0, path?.switched ?? null, !!$('.magazine[open]'));
  evening = ready;
  path?.sync();
  // Whoever has stepped inside a photograph stays there until the place itself is behind it.
  const inside = (): boolean => root.classList.contains('in');
  for (let i = 0; i < 60 && inside() && ready.inside < 0.99; i++)
    await new Promise((ok) => setTimeout(ok, 100));
  if (evening !== ready) return;
  if (inside() && !ready.inside) through(false);
  root.classList.add('live');
  setTimeout(() => {
    if (evening) root.classList.remove('waiting');
  }, 400);
  if (strings.lang !== lang) ready.turnOver(() => undefined);
}

/**
 * Until the projector is ready, and whenever it is taken away, a photograph of the same moment hangs in its place
 * and the page is already a page: it scrolls, the words follow, everything that is shown can be pressed.
 */
function photographs(): void {
  evening?.close();
  evening = null;
  root.classList.remove('live', 'in', 'beyond');
  root.classList.add('waiting');
  path?.sync();
}
addEventListener('resize', () => {
  fit();
  evening?.resize();
});
addEventListener('pagehide', () => {
  if (evening) remember('sharp', evening.sharp.toFixed(2));
});
canvas?.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  photographs();
});
let returns = 0;
canvas?.addEventListener('webglcontextrestored', () => {
  if (returns++ < 3) begin();
});

/** No graphics card at all: the same evening as a long page of photographs. */
const flat = (): void => {
  root.classList.remove('waiting');
  root.classList.add('flat');
  path?.sync();
};

const begin = (): void => {
  projector().catch(photographs);
};
// The order page has its photograph ready before anybody asks for it.
if (home)
  setTimeout(() => {
    const tall = innerWidth / innerHeight <= 0.85;
    new Image().src = `${strings.root}stills/order${tall ? '-tall' : ''}.webp`;
  }, 6000);
// Words and the photograph first, all of it. The room weighs three megabytes and comes in after them.
// Whoever does not wait turns to the next slide or opens the magazine: those two go ahead of it as well.
const seen = async (): Promise<void> => {
  const late = new Promise((ok) => setTimeout(ok, 4000));
  const up = async (where: string): Promise<void> => {
    const image = $<HTMLImageElement>(where);
    if (!image) return;
    image.loading = 'eager';
    await image.decode();
  };
  const all = async (): Promise<void> => {
    await Promise.all([
      up('.hung .still img, .post .still img, .gone .still img'),
      document.fonts.ready,
    ]);
    await up(home ? '.hung + .slot .still img' : '.magazine .still img');
  };
  await Promise.race([late, all()]).catch(() => undefined);
};
requestAnimationFrame(() =>
  setTimeout(() => {
    if (able()) void seen().then(begin);
    else flat();
  }, 30),
);
