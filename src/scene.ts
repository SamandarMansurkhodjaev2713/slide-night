import { CanvasTexture, SRGBColorSpace, type Texture, TextureLoader } from 'three';
import type { Machine } from './audio/machine';
import type { Quality } from './gl/post';
import type { ShotName } from './gl/shots';
import { drawCard, film, letterpress, type Slide, small, type Source } from './gl/slides';
import { Stage } from './gl/stage';
import type { Label } from './gl/tray';
import { Cycle } from './motion/cycle';
import { DECK, indexOf, type Station } from './state/deck';
import { frame, type Strings } from './ui/dom';

export interface Options {
  canvas: HTMLCanvasElement;
  strings: Strings;
  machine: Machine;
  still: boolean;
  price: string;
  /** Whoever has a label with a name on it: the evening is theirs, and the first slide says so. */
  guest: string;
  /** What this machine could afford on the page before, 0.5..1. */
  sharp: number;
  /** The old slide is out and it is dark: its words go with it. */
  onLift: () => void;
  /** The next one is falling into the light. */
  onDrop: (index: number) => void;
  /** The picture has stopped being a picture, or has become one again. */
  onDepth: (inside: boolean) => void;
  /** The walk is all but over, whatever this machine needed for it: the sheet is behind us. */
  onArrive: (there: boolean) => void;
}

const BIG: Quality = { ratio: 1.5, samples: 2, taps: 28, steps: 22, motes: 1100, shells: 24 };
const SMALL: Quality = { ratio: 1.75, samples: 2, taps: 14, steps: 14, motes: 420, shells: 14 };
const FILMS = DECK.flatMap((s) => ('film' in s.slide ? [s.slide.film] : []));
const YOURS = indexOf('yours');
const PRICE = indexOf('price');
const ASK = indexOf('ask');
const CAT = indexOf('cat');
const LIGHTS = indexOf('lights');

/** What is written on the twelve mounts, in the language of the page. */
const captions = ({ slots, stamps }: Strings): Label[] =>
  DECK.map((d, i) => ({
    number: String(i + 1),
    stamp: d.id === 'snow' ? stamps.winter : 'film' in d.slide ? stamps.summer : '',
    note: slots[i]?.[1] ?? '',
  }));

/** Runs the evening: one loop, one projector, whoever is watching. */
export class Evening {
  private readonly cycle: Cycle;
  private photo: HTMLCanvasElement | null = null;
  private photos = 0;
  /** Taken just now, in the dark. */
  private tonight: HTMLCanvasElement | null = null;
  private price: string;
  private override: { shot: ShotName; source: Source } | null = null;
  private lit: boolean | null = null;
  private last = 0;
  private raf = 0;
  private busyUntil = 0;
  private late = 0;
  private behind = 0;
  private checked = 0;
  /** How long this screen shows one picture, milliseconds. */
  private beat = 16.7;
  private quick = 0;
  private frames = 0;
  private begun = 0;
  /** The words are half way over; the slide waits for them. */
  private turning: Promise<void> | null = null;
  /** Which request for a slide is the latest: the ones before it are not put up any more. */
  private asked = 0;
  private walked = false;
  private burning = false;
  /** The last slide is up and nobody has found the switch yet. */
  private dusk = false;
  private finder = 0;
  private words = 0;
  private shown = -1;
  private dead = false;
  private deep = false;
  private there = false;

  private constructor(
    private readonly stage: Stage,
    private readonly o: Options,
  ) {
    this.price = o.price;
    this.cycle = new Cycle(
      (i) => this.swap(i),
      (what) => o.machine.play(what),
      () => this.say(),
      o.still,
    );
    stage.still = o.still;
    stage.sharp = o.sharp;
    stage.footfall = (ground) => o.machine.play(ground);
  }

  static async open(o: Options): Promise<Evening> {
    const phone =
      Math.min(innerWidth, innerHeight) < 700 && matchMedia('(pointer: coarse)').matches;
    await Promise.all([
      document.fonts.load('700 30px Overpass', 'aбя'),
      document.fonts.load('80px Chango', 'a'),
    ]).catch(() => undefined);
    // Asked for together with the room, not after it: every slide has at least its small copy from the start.
    const copies = Promise.all(FILMS.map((f) => film(small(`${o.strings.root}slides/${f}.webp`))));
    copies.catch(() => undefined);
    const stage = await Stage.create(
      o.canvas,
      o.strings.root,
      phone ? SMALL : BIG,
      phone,
      captions(o.strings),
    );
    const evening = new Evening(stage, o);
    evening.resize();
    await copies;
    if (!phone) {
      await letterpress();
      for (const i of [0, YOURS, PRICE, ASK]) await stage.slides.paint(evening.source(i));
    }
    await stage.warm(evening.cycle);
    // Not every browser admits that it has no graphics card. Three frames tell.
    let cost = stage.cost(evening.cycle);
    for (let i = 0; i < 2 && cost > 400; i++) cost = Math.min(cost, stage.cost(evening.cycle));
    if (cost > 400) {
      stage.dispose();
      throw new Error(`a frame takes ${Math.round(cost)} ms`);
    }
    return evening;
  }

  /** What stands in a slot right now. */
  private source(i: number): Source {
    const s: Station = DECK[i] ?? DECK[0];
    if (i === YOURS && this.photo)
      return { key: `photo-${this.photos}`, picture: this.sheet(this.photo) };
    if (i === LIGHTS && this.tonight)
      return { key: `tonight-${this.photos}`, picture: this.tonight, dim: true };
    if ('film' in s.slide) {
      const url = `${this.o.strings.root}slides/${s.slide.film}.webp`;
      return {
        key: s.id,
        url,
        focal: s.focal ?? 0.5,
        aged: s.id === 'washing',
        whole: s.id === 'tent',
      };
    }
    const text = {
      title: this.o.guest ? `Slide Night|${this.o.guest}` : 'Slide Night',
      yours: this.o.strings.card,
      price: this.price,
      ask: '?',
      white: '',
      name: '',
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
    await this.turning;
    this.turning = null;
    if (i !== this.shown) {
      if (this.shown >= 0) this.o.onLift();
      // On a slow line the words do not wait for the picture.
      clearTimeout(this.words);
      this.words = window.setTimeout(() => this.say(), 640);
      this.sit(i);
    }
    this.shown = i;
    this.stage.bulb = this.bulb(i);
    this.stage.hand.leave();
    await this.load(i);
  }

  private say(): void {
    clearTimeout(this.words);
    this.o.onDrop(this.cycle.index);
  }

  /** Tonight's picture is looked at in the dark first. Then somebody gets up and finds the switch. */
  private sit(i: number): void {
    clearTimeout(this.finder);
    this.dusk = i === LIGHTS && !this.o.still && !this.override;
    if (!this.dusk) return;
    this.finder = window.setTimeout(() => {
      this.dusk = false;
      if (this.lit !== null) return;
      this.stage.bulb = this.bulb(LIGHTS);
      this.o.machine.play('switch');
      this.wake(1200);
      dispatchEvent(new Event('lamp'));
    }, 2700);
  }

  private async load(i: number): Promise<void> {
    if (i === LIGHTS && !this.override && !this.tonight) this.tonight = this.snap();
    const source = this.override?.source ?? this.source(i);
    const here: Station = DECK[i] ?? DECK[0];
    this.stage.cut(this.override?.shot ?? (here.id as ShotName));
    this.stage.enter(this.override ? '' : here.id, here.focal ?? 0.5);
    const turn = ++this.asked;
    const whole = this.stage.slides.get(source);
    const near = [i - 1, i + 1].filter((k) => DECK[k]).map((k) => this.source(k));
    const settle = (slide: Slide): void => {
      if (turn !== this.asked) return;
      this.stage.show(slide);
      this.stage.slides.keep([source, ...near]);
    };
    const soon = await Promise.race([whole, new Promise<null>((ok) => setTimeout(ok, 90, null))]);
    const rough = soon ? null : await this.stage.slides.rough(source);
    if (rough) {
      // The film is still in the post. Its small copy goes up at once, and the lens is let go when the film is here.
      if (turn !== this.asked) return;
      this.stage.show(rough);
      this.cycle.soft = 0.42;
      const sharpen = (): void => {
        if (turn === this.asked) this.cycle.soft = 0;
        this.wake(900);
      };
      whole.then(settle).then(sharpen, sharpen);
    } else settle(soon ?? (await whole));
    if (turn !== this.asked) return;
    if (i === CAT && !this.walked) {
      this.walked = true;
      setTimeout(() => {
        if (this.cycle.index !== CAT) return;
        this.stage.hand.walk();
        this.wake(9000);
      }, 2600);
    }
    // The next one waits its turn in memory, but only once this one is up.
    setTimeout(() => {
      near.forEach((s) => void this.stage.slides.get(s).catch(() => undefined));
      if (i !== this.cycle.index || this.override) return;
      const doors = [i, i + 1, i - 1].flatMap((k) => DECK[k]?.id ?? []);
      this.stage.forget(doors);
      void this.stage.fetch(here.id);
      // Half a megabyte for the door after this one, once it is clear that somebody is staying.
      setTimeout(() => {
        if (i === this.cycle.index && !this.dead) for (const id of doors) void this.stage.fetch(id);
      }, 2500);
    }, 450);
  }

  /** Tonight's picture, with the time in its corner. */
  private snap(): HTMLCanvasElement | null {
    const picture = this.stage.photograph(this.cycle);
    const g = picture?.getContext('2d');
    if (picture && g) {
      const now = new Date();
      const two = (n: number): string => String(n).padStart(2, '0');
      g.font = '700 40px Overpass, sans-serif';
      g.textAlign = 'right';
      g.shadowColor = '#ff5a14';
      g.shadowBlur = 14;
      g.fillStyle = '#ffb060';
      g.fillText(
        `${two(now.getHours())}:${two(now.getMinutes())}`,
        picture.width - 46,
        picture.height - 44,
      );
    }
    return picture;
  }

  private bulb(i: number): number {
    return (this.lit ?? (i === LIGHTS && !this.dusk)) ? 1 : 0;
  }

  /** A photograph of this very moment is already on the page. It comes alive, and a hand touches the lens. */
  async begin(start: number, lit: boolean | null, open: boolean): Promise<void> {
    this.stage.lamp = 1;
    this.cycle.start(start);
    await this.swap(start);
    // On the last photograph somebody has found the switch already.
    clearTimeout(this.finder);
    this.dusk = false;
    if (lit !== null) this.lit = lit;
    this.stage.arrive(this.bulb(start), open);
    if (!this.o.still) this.cycle.hold(0.35);
    this.begun = this.checked = performance.now();
    this.wake(4500);
  }

  /**
   * The slide is taken out and put back the other way round. `edge` comes when the words stand edge on and
   * cannot be read: that is the moment they change.
   */
  turnOver(apply: () => void, edge: Promise<unknown> = Promise.resolve()): void {
    let done = false;
    const once = (): void => {
      if (done) return;
      done = true;
      apply();
      this.stage.relabel(captions(this.o.strings));
    };
    // A hidden or struggling page must still change its language.
    const late = new Promise((ok) => setTimeout(ok, 700));
    this.turning = Promise.race([edge, late]).then(once, once);
    this.cycle.turnOver();
    this.wake(3500);
  }

  go(i: number): void {
    if (i !== this.shown) this.dusk = i === LIGHTS && !this.o.still;
    this.cycle.request(i);
    this.wake(3500);
  }

  /** The same slide once more. */
  again(): void {
    this.cycle.reload();
    this.wake(3500);
  }

  get index(): number {
    return this.cycle.target;
  }

  /**
   * How far into the slide the page has been scrolled, 0..1. The first push jams the mechanism; after that
   * the picture is a place.
   */
  set wish(k: number) {
    const was = this.stage.wish;
    if (k === was) return;
    this.stage.wish = k;
    if (k > 0 && was === 0 && this.stage.inside === 0) this.cycle.jam();
    this.wake(600);
  }

  /** 0 in the room, 1 all the way in. */
  get inside(): number {
    return this.stage.inside;
  }

  set progress(p: number) {
    this.stage.progress = p;
    this.wake(400);
  }

  lights(on: boolean | null): void {
    if (on === null && this.lit === null) return;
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
    if (this.cycle.index === PRICE && this.cycle.steady && !this.override) void this.load(PRICE);
    this.wake(400);
  }

  setPhoto(photo: HTMLCanvasElement | null): void {
    this.photo = photo;
    this.photos++;
    this.tonight = null;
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
    this.stage.open = open;
    if (!open) this.stage.tray.picked = -1;
    this.wake(1600);
  }

  /** Small copies of all twelve, so the fan has something to show. */
  async thumbs(): Promise<void> {
    const loader = new TextureLoader();
    for (const [i, s] of DECK.entries()) {
      const source = this.source(i);
      let t: Texture;
      if ('film' in s.slide)
        t = await loader.loadAsync(small(`${this.o.strings.root}slides/${s.slide.film}.webp`));
      else if ('card' in source) {
        t = new CanvasTexture(drawCard(source.card, source.text, false, 1 / 8));
      } else if ('picture' in source) {
        const c = document.createElement('canvas');
        [c.width, c.height] = [192, 128];
        const { width: w, height: h } = source.picture;
        const k = Math.max(192 / w, 128 / h);
        c.getContext('2d')?.drawImage(
          source.picture,
          96 - (w * k) / 2,
          64 - (h * k) / 2,
          w * k,
          h * k,
        );
        t = new CanvasTexture(c);
      } else continue;
      t.colorSpace = SRGBColorSpace;
      this.stage.thumb(i, t);
      await new Promise((ok) => setTimeout(ok, 16));
    }
  }

  pick(i: number): void {
    this.stage.tray.picked = i;
    this.wake(900);
  }

  under(x: number, y: number): number {
    return this.stage.under(x, y);
  }

  point(x: number, y: number, hand: boolean): void {
    this.stage.point(x, y, hand);
    this.wake(700);
  }

  /** Is this a point of a picture that can be walked into? */
  door(x: number, y: number): boolean {
    return this.stage.door(x, y);
  }

  fold(): void {
    this.stage.hand.fold();
    this.wake(900);
  }

  resize(): void {
    const { w, h } = frame;
    // Whoever takes the photographs for the waiting page asks for a little more than the window shows.
    this.stage.margin = Number(document.documentElement.dataset['margin'] ?? 1);
    if (w === this.stage.width && h === this.stage.height) return;
    const turned = this.stage.resize(w, h);
    if (turned) this.tonight = null;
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
    const busy = now < this.busyUntil || !this.cycle.resting || this.stage.moving;
    if (this.o.still && !busy) return;
    this.raf = requestAnimationFrame(this.tick);
    // At rest only dust moves: twenty-four pictures a second are enough for dust.
    if (!busy && now - this.last < 1000 / 24 - 3) return;
    const gap = now - this.last;
    const dt = Math.min(0.05, Math.max(0, gap) / 1000);
    this.last = now;
    if (busy) this.measure(gap, now);
    if (this.burning && !this.o.still)
      this.stage.burn = Math.min(0.72, this.stage.burn + dt * (0.035 + this.stage.burn * 0.12));
    this.cycle.update(dt);
    this.stage.frame(dt, this.cycle);
    const inside = this.stage.inside;
    this.o.machine.place(
      inside > 0 ? (DECK[this.cycle.index]?.id ?? '') : '',
      inside * this.cycle.shutter,
    );
    if (inside > 0.05 !== this.deep) {
      this.deep = !this.deep;
      this.o.onDepth(this.deep);
    }
    if (inside > 0.94 !== this.there) {
      this.there = !this.there;
      this.o.onArrive(this.there);
    }
  };

  /**
   * If the slower frames were too slow, draw a little less sharp from now on. On a machine nobody has met yet
   * the question is asked twice a second at first, and the answer is bolder.
   */
  private measure(gap: number, now: number): void {
    if (gap > 200) return;
    this.frames++;
    if (gap < 12) this.quick++;
    if (gap > 21) this.late++;
    else if (gap > this.beat * 1.45) this.behind++;
    const early = now - this.begun < 4000;
    if (now - this.checked < (early ? 500 : 2000)) return;
    const share = this.late / this.frames;
    const behind = (this.late + this.behind) / this.frames;
    const { stage } = this;
    // More than a hundred pictures a second are worth a little sharpness, never a lot of it.
    if (this.quick > this.frames * 0.5) this.beat = 8.4;
    if (share > 0.12)
      stage.sharp = Math.max(0.5, stage.sharp * (early && share > 0.4 ? 0.74 : 0.88));
    else if (behind > 0.06 && stage.sharp > 0.78) stage.sharp = Math.max(0.78, stage.sharp * 0.92);
    else if (!early && behind < 0.01 && stage.sharp < 1)
      stage.sharp = Math.min(1, stage.sharp * 1.05);
    this.checked = now;
    this.frames = this.late = this.behind = this.quick = 0;
  }

  /** Kept for the next page of the same visit. */
  get sharp(): number {
    return this.stage.sharp;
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
