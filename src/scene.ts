import { TextureLoader, SRGBColorSpace } from 'three';
import type { Machine } from './audio/machine';
import type { Quality } from './gl/post';
import type { ShotName } from './gl/shots';
import type { Source } from './gl/slides';
import { type Label, Stage } from './gl/stage';
import { Cycle } from './motion/cycle';
import { DECK, indexOf, type Station } from './state/deck';
import type { Strings } from './ui/dom';

export interface Options {
  canvas: HTMLCanvasElement;
  strings: Strings;
  machine: Machine;
  still: boolean;
  /** The lamp has already warmed up once in this tab. */
  warm: boolean;
  start: number;
  price: string;
  /** Called in the dark, when the slide and the camera change. */
  onSwap: (index: number) => void;
}

const BIG: Quality = { ratio: 1.25, samples: 4, taps: 28, steps: 22, motes: 1100, shells: 24 };
const SMALL: Quality = { ratio: 1.75, samples: 2, taps: 14, steps: 14, motes: 420, shells: 14 };
const YOURS = indexOf('yours');
const PRICE = indexOf('price');
const CAT = indexOf('cat');
const LIGHTS = indexOf('lights');

/** Runs the evening: one loop, one projector, whoever is watching. */
export class Evening {
  private readonly cycle: Cycle;
  private photo: HTMLCanvasElement | null = null;
  private photos = 0;
  private price: string;
  private override: { shot: ShotName; source: Source } | null = null;
  private menu = false;
  private lit: boolean | null = null;
  private last = 0;
  private raf = 0;
  private busyUntil = 0;
  private cost = 0;
  private frames = 0;
  private scale = 1;
  private warmth: number;
  private thumbs = false;
  private walked = false;
  private burning = false;
  private dead = false;

  private constructor(
    private readonly stage: Stage,
    private readonly o: Options,
  ) {
    this.price = o.price;
    this.warmth = o.warm || o.still ? 1 : 0;
    this.cycle = new Cycle(
      (i) => this.swap(i),
      (what) => {
        o.machine.play(what);
        if (what === 'land') stage.flick();
      },
      o.still,
    );
    stage.still = o.still;
  }

  static async open(o: Options): Promise<Evening> {
    const small =
      Math.min(innerWidth, innerHeight) < 700 && matchMedia('(pointer: coarse)').matches;
    const { slots, stamps } = o.strings;
    const labels = DECK.map((d, i): Label => ({
      number: String(i + 1),
      stamp: d.id === 'snow' ? stamps.winter : 'film' in d.slide ? stamps.summer : '',
      note: slots[i]?.[1] ?? '',
    }));
    await Promise.all([
      document.fonts.load('700 30px Overpass', 'aбя'),
      document.fonts.load('80px Chango', 'a'),
    ]).catch(() => undefined);
    const stage = await Stage.create(o.canvas, o.strings.root, small ? SMALL : BIG, small, labels);
    const evening = new Evening(stage, o);
    evening.resize();
    await stage.warm();
    return evening;
  }

  /** What stands in a slot right now. */
  private source(i: number): Source {
    const s: Station = DECK[i] ?? DECK[0];
    if (i === YOURS && this.photo)
      return { key: `photo-${this.photos}`, picture: this.sheet(this.photo) };
    if ('film' in s.slide) {
      const url = `${this.o.strings.root}slides/${s.slide.film}.webp`;
      return { key: s.id, url, focal: s.focal ?? 0.5, aged: s.id === 'washing' };
    }
    const text = {
      title: 'Slide Night',
      yours: this.o.strings.card,
      price: this.price,
      ask: '?',
      white: '',
    };
    const card = s.slide.card;
    return { key: `${card}-${text[card]}`, card, text: text[card] };
  }

  /** A slide taken the other way round stands in the middle of the screen, with dark at its sides. */
  private sheet(photo: HTMLCanvasElement): HTMLCanvasElement {
    const tall = this.stage.slides.upright;
    if (photo.height > photo.width === tall) return photo;
    const c = document.createElement('canvas');
    [c.width, c.height] = tall ? [720, 1080] : [1080, 720];
    const g = c.getContext('2d');
    const k = Math.min(c.width / photo.width, c.height / photo.height);
    if (g) {
      g.fillStyle = '#060404';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(
        photo,
        (c.width - photo.width * k) / 2,
        (c.height - photo.height * k) / 2,
        photo.width * k,
        photo.height * k,
      );
    }
    return c;
  }

  private async swap(i: number): Promise<void> {
    this.o.onSwap(i);
    this.stage.bulb = this.bulb(i);
    await this.load(i);
  }

  private async load(i: number): Promise<void> {
    const source = this.override?.source ?? this.source(i);
    this.stage.cut(this.menu ? 'menu' : (this.override?.shot ?? (DECK[i] ?? DECK[0]).id));
    const slide = await this.stage.slides.get(source);
    if (i !== this.cycle.index) return;
    this.stage.show(slide);
    const near = [i - 1, i + 1].filter((k) => DECK[k]).map((k) => this.source(k));
    this.stage.slides.keep([source, ...near]);
    if (i === CAT && !this.walked) {
      this.walked = true;
      setTimeout(() => {
        if (this.cycle.index === CAT) this.stage.hand.walk();
        this.wake(9000);
      }, 2600);
    }
    // The next one waits its turn in memory, but only once this one is up.
    setTimeout(
      () => near.forEach((s) => void this.stage.slides.get(s).catch(() => undefined)),
      700,
    );
  }

  private bulb(i: number): number {
    return (this.lit ?? i === LIGHTS) ? 1 : 0;
  }

  /** Put the first slide in and switch the lamp on. */
  async begin(): Promise<void> {
    this.cycle.start(this.o.start);
    await this.swap(this.o.start);
    this.o.machine.play('switch');
    this.wake(4000);
  }

  go(i: number): void {
    this.cycle.request(i);
    this.wake(3500);
  }

  get index(): number {
    return this.cycle.target;
  }

  set progress(p: number) {
    this.stage.progress = p;
    this.wake(400);
  }

  lights(on: boolean | null): void {
    this.lit = on;
    this.o.machine.play('switch');
    this.stage.bulb = this.bulb(this.cycle.index);
    this.wake(800);
  }

  get lightsOn(): boolean {
    return this.bulb(this.cycle.target) === 1;
  }

  wipe(share: number): void {
    this.stage.wipe = share;
    this.wake(400);
  }

  setPrice(text: string): void {
    this.price = text;
    if (this.cycle.index === PRICE && !this.override) void this.load(PRICE);
    this.wake(400);
  }

  setPhoto(photo: HTMLCanvasElement | null): void {
    this.photo = photo;
    this.photos++;
    if (this.cycle.index === YOURS) this.cycle.reload();
    this.wake(3500);
  }

  /** Something the order of the evening does not contain: a name on the screen, a burnt slide. */
  special(shot: ShotName, source: Source, lit: boolean, reload = true): void {
    this.override = { shot, source };
    this.lit = lit;
    if (reload) this.cycle.reload();
    this.wake(3500);
  }

  burn(): void {
    this.burning = true;
    if (this.o.still) this.stage.burn = 0.62;
    this.wake(12000);
  }

  openMenu(open: boolean): void {
    this.menu = open;
    this.stage.cut(open ? 'menu' : (this.override?.shot ?? (DECK[this.cycle.index] ?? DECK[0]).id));
    this.stage.tray.pick(-1);
    if (open && !this.thumbs) {
      this.thumbs = true;
      const loader = new TextureLoader();
      DECK.forEach((s, i) => {
        if (!('film' in s.slide)) return;
        loader.load(`${this.o.strings.root}slides/small/${s.slide.film}.webp`, (t) => {
          t.colorSpace = SRGBColorSpace;
          this.stage.tray.thumb(i, t);
          this.wake(300);
        });
      });
    }
    this.wake(1500);
  }

  pick(i: number): void {
    this.stage.tray.pick(i);
    this.wake(900);
  }

  point(x: number, y: number, hand: boolean): void {
    this.stage.point(x, y, hand);
    this.wake(700);
  }

  fold(): void {
    this.stage.hand.fold();
    this.wake(900);
  }

  resize(): void {
    const turned = this.stage.resize(innerWidth, innerHeight);
    if (turned && this.last) void this.load(this.cycle.index);
    this.wake(500);
  }

  hide(hidden: boolean): void {
    if (hidden) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else this.wake(500);
  }

  /** Full speed for a while; afterwards the room idles at film speed, and without movement it stops. */
  private wake(ms: number): void {
    this.busyUntil = Math.max(this.busyUntil, performance.now() + ms);
    if (!this.raf && !this.dead && !document.hidden) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (now: number): void => {
    this.raf = 0;
    const busy = now < this.busyUntil || !this.cycle.resting || this.warmth < 1;
    if (this.o.still && !busy) return;
    this.raf = requestAnimationFrame(this.tick);
    // At rest only dust moves: twenty-four pictures a second are enough for dust.
    if (!busy && now - this.last < 1000 / 24 - 3) return;
    const gap = now - this.last;
    const dt = Math.min(0.05, Math.max(0, gap) / 1000);
    this.last = now;
    if (busy) this.measure(gap);
    if (this.warmth < 1) this.warmth = Math.min(1, this.warmth + dt / 1.1);
    const w = this.warmth;
    // A cold filament: a dull red start, one flicker while the current settles, then full light.
    this.stage.lamp = w >= 1 ? 1 : w ** 2.2 * (w > 0.42 && w < 0.5 ? 0.55 : 1);
    if (this.burning && !this.o.still)
      this.stage.burn = Math.min(0.72, this.stage.burn + dt * (0.035 + this.stage.burn * 0.12));
    this.cycle.update(dt);
    this.stage.frame(dt, this.cycle);
  };

  /** Every forty working frames: if they were expensive, soften the picture a little. */
  private measure(gap: number): void {
    if (gap > 200) return;
    this.cost += gap;
    if (++this.frames < 40) return;
    const mean = this.cost / this.frames;
    this.cost = this.frames = 0;
    if (mean > 21 && this.scale > 0.5) {
      this.scale *= 0.82;
      this.stage.ease(this.scale);
    }
  }

  get memory() {
    return this.stage.memory;
  }

  close(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.stage.dispose();
  }
}
