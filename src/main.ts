import { Machine } from './audio/machine';
import type { Evening } from './scene';
import { indexOf } from './state/deck';
import { euros } from './state/price';
import { recall, remember } from './state/store';
import { $, $$, calm, onLanguage, strings } from './ui/dom';
import { language } from './ui/language';
import { magazine } from './ui/magazine';
import { order } from './ui/order';
import { price } from './ui/price';
import { stations } from './ui/stations';
import { yours } from './ui/yours';

const root = document.documentElement;
const machine = new Machine();
const home = strings.page === 'home';
let evening: Evening | null = null;
const scene = (): Evening | null => evening;

const amount = price(strings, (text) => evening?.setPrice(text));
const path = home ? stations(scene, machine) : null;
if (home) yours(scene, strings);
if (strings.page === 'order') order(scene, amount);
magazine(scene, path);
language(scene);

const sound = (): void => {
  for (const x of $$('[data-sound]')) {
    x.textContent = strings.sound[machine.on ? 1 : 0];
    x.setAttribute('aria-pressed', String(machine.on));
  }
};
for (const b of $$('[data-sound]'))
  b.addEventListener('click', () => void machine.toggle().then(sound));
onLanguage(sound);

document.addEventListener('visibilitychange', () => {
  machine.hush(document.hidden);
  evening?.hide(document.hidden);
});

/** The picture on the page works without the projector; this only decides whether to bring it in. */
async function projector(): Promise<void> {
  const canvas = $<HTMLCanvasElement>('canvas.stage');
  if (!canvas) return;
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) throw new Error('no webgl2');
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  const { Evening } = await import('./scene');
  const start = home ? (path?.current() ?? 0) : indexOf('title');
  evening = await Evening.open({
    canvas,
    strings,
    machine,
    still: calm.matches,
    long: home && start === 0 && recall('seen') !== '1',
    start,
    price: euros(amount.value, strings.lang),
    onSwap: (i) => path?.show(i),
    onDepth: (inside) => {
      const slot = $('.slot.on');
      const [here, there] = inside
        ? ['[data-enter]', '[data-leave]']
        : ['[data-leave]', '[data-enter]'];
      const held = !!slot && slot.querySelector(here) === document.activeElement;
      root.classList.toggle('in', inside);
      // The button that was pressed is gone, so the keyboard waits on the one that undoes it.
      if (held) slot.querySelector<HTMLElement>(there)?.focus({ preventScroll: true });
    },
  });
  if (strings.page === 'order')
    evening.special('order', { key: 'white', card: 'white', text: '' }, true, false);
  if (strings.page === 'lost') {
    evening.special(
      'lost',
      { key: 'lost', url: `${strings.root}slides/picnic.webp`, focal: 0.4 },
      false,
      false,
    );
    evening.burn();
  }
  await evening.begin();
  remember('seen', '1');
  root.classList.add('live');
  // Whoever wants to get on is let through at once.
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchmove'] as const)
    addEventListener(e, () => evening?.hurry(), { once: true, passive: true });
  setTimeout(() => void evening?.thumbs().catch(() => undefined), 2800);
  path?.attach();
  addEventListener('resize', () => evening?.resize());
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    flat();
  });
}

/** No projector: the same evening as a page with photographs of it. */
function flat(): void {
  root.classList.remove('live');
  root.classList.add('flat');
  evening?.close();
  evening = null;
}

const begin = (): void => {
  projector().catch(flat);
};
// Words first. The room weighs three megabytes and can come in after them.
requestAnimationFrame(() => setTimeout(begin, 30));
