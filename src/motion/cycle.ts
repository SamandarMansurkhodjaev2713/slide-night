/** Seconds. Measured against the thing itself: see docs/MOTION.md. */
export const TIME = {
  up: 0.1,
  turn: 0.12,
  far: 0.36,
  each: 0.02,
  over: 0.26,
  fall: 0.1,
  fade: 0.2,
  jam: 0.52,
} as const;

type Phase = 'rest' | 'up' | 'dark' | 'down' | 'jam';

/**
 * One press of the remote. A cam lifts the slide, the drum turns a tooth, gravity drops the next one,
 * then the lens goes looking for it. The shutter hides everything but the last part.
 */
export class Cycle {
  /** 1: a slide stands in the light. */
  drop = 0;
  /** 1: light reaches the screen. */
  shutter = 0;
  /** Drum position in teeth. */
  turn = 0;
  /** Lens error; 0 is sharp, sign tells which side. */
  focus = 1.2;
  /** What the lens settles for: more than 0 while only the small copy of the slide is here. */
  soft = 0;
  /** Tremble of the mount after it lands. */
  settle = 0;
  index = 0;
  /** Quarters of a turn made by a slide that is being put in the other way round, -1..1. */
  over = 0;
  private phase: Phase = 'rest';
  private t = 0;
  private goal = 0;
  private from = 0;
  private speed = 0;
  private sharp = 0;
  private popped = true;
  private ready = true;
  private flip = false;
  private again = false;

  constructor(
    /** Called in the dark. Resolves once the slide can be shown. */
    private readonly swap: (index: number) => Promise<void>,
    private readonly sound: (what: 'lift' | 'land' | 'jam' | 'tick') => void,
    /** The slide is let go and falls into the light. */
    private readonly drops: () => void,
    private readonly still: boolean,
  ) {}

  /** The slide the visitor will end up on. */
  get target(): number {
    return this.goal;
  }

  get resting(): boolean {
    return (
      this.phase === 'rest' &&
      Math.abs(this.focus - this.soft) < 0.004 &&
      Math.abs(this.speed) < 0.02 &&
      this.popped
    );
  }

  /** Nothing mechanical is happening, whatever the lens is doing. */
  get steady(): boolean {
    return this.phase === 'rest';
  }

  /** Between two slides: the shutter is closed and the drum is on its way. */
  get dark(): boolean {
    return this.phase === 'dark';
  }

  get rising(): boolean {
    return this.phase === 'up';
  }

  /** Too many teeth for one push: the drum is wound on by hand, and that is worth looking at. */
  get far(): boolean {
    return this.dark && Math.abs(this.index - this.from) > 2;
  }

  /** The cam has hold of the slide and cannot move it. */
  get jammed(): boolean {
    return this.phase === 'jam';
  }

  /** It tries to go on, twice, and the slide stays where it is. */
  jam(): void {
    if (this.phase !== 'rest' || this.still) return;
    this.phase = 'jam';
    this.t = 0;
    this.sound('jam');
  }

  request(index: number): void {
    if (index === this.goal) return;
    this.goal = index;
    if (this.phase === 'rest' || this.phase === 'jam') this.lift();
  }

  /** Put the first slide in without the mechanism. */
  start(index: number): void {
    this.index = this.goal = index;
    this.turn = index;
    this.drop = 1;
    this.shutter = 1;
    if (this.still) this.focus = 0;
    this.popped = this.still;
  }

  /** Same slot, new slide: the visitor has just put something else into it. */
  reload(): void {
    if (this.phase === 'rest' || this.phase === 'jam') this.lift();
    else this.again = true;
  }

  /** The same slide, taken out and put back the other way round. */
  turnOver(): void {
    this.flip = true;
    this.reload();
  }

  /** Somebody else's hand is on the lens. */
  hold(focus: number): void {
    this.focus = focus;
    this.speed = 0;
    this.t = 0;
  }

  private lift(): void {
    this.again = false;
    this.phase = 'up';
    this.t = 0;
    this.sound('lift');
  }

  update(dt: number): void {
    this.t += dt;
    if (this.still) return this.fade();
    if (this.phase === 'jam') {
      // Up a few millimetres on the cam, stuck, back down with a knock; the second go is shorter and angrier.
      const second = this.t > 0.3;
      const k = second ? (this.t - 0.3) / (TIME.jam - 0.3) : this.t / 0.3;
      const pull =
        k < 0.62
          ? Math.sin((k / 0.62) * (Math.PI / 2)) ** 2
          : Math.max(0, 1 - ((k - 0.62) / 0.3) ** 2);
      this.drop = 1 - (second ? 0.045 : 0.07) * pull;
      if (k > 0.9) this.settle = Math.max(this.settle, second ? 0.7 : 0.5);
      if (this.t >= TIME.jam) {
        this.drop = 1;
        this.phase = 'rest';
        this.t = 3;
        this.popped = true;
      }
    } else if (this.phase === 'up') {
      const k = Math.min(1, this.t / TIME.up);
      this.drop = 1 - Math.sin((k * Math.PI) / 2) ** 2;
      this.shutter = Math.min(1, Math.max(0, (0.075 - this.t) / 0.05));
      if (k === 1) this.change();
    } else if (this.phase === 'dark') {
      const steps = Math.abs(this.index - this.from);
      const span = this.flip
        ? TIME.over
        : this.far
          ? TIME.far + TIME.each * Math.min(6, steps)
          : TIME.turn;
      const k = Math.min(1, this.t / span);
      // Half a turn: edge on in the middle, where the caption changes, then the other face comes round.
      if (this.flip) this.over = k < 0.5 ? k * 2 : k * 2 - 2;
      // A ratchet: quick start, one small bounce against the tooth.
      const e = this.far
        ? 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, k * 1.08))
        : 1 - Math.cos(k * Math.PI * 1.5) * Math.exp(-k * 5) * (1 - k);
      const tooth = Math.round(this.turn);
      this.turn = this.from + (this.index - this.from) * Math.min(1.02, e);
      if (this.far && Math.round(this.turn) !== tooth) this.sound('tick');
      if (k === 1 && this.ready) {
        this.turn = this.index;
        this.over = 0;
        this.flip = false;
        if (this.goal !== this.index) this.change();
        else {
          this.phase = 'down';
          this.t = 0;
          this.drops();
        }
      }
    } else if (this.phase === 'down') {
      const k = Math.min(1, this.t / TIME.fall);
      this.drop = k * k;
      this.shutter = Math.max(0, (k - 0.4) / 0.6);
      if (k === 1) {
        this.phase = 'rest';
        this.t = 0;
        this.focus = 1;
        this.speed = -8;
        this.popped = false;
        this.settle = 1;
        this.sound('land');
        if (this.goal !== this.index || this.again) this.lift();
      }
    }
    this.settle *= Math.exp(-dt * 9);
    this.lens(dt);
  }

  /** Autofocus motor on a stiff spring: it runs past once, comes back, and in a quarter of a second it is there. */
  private lens(dt: number): void {
    if (this.phase !== 'rest' && this.phase !== 'jam') return;
    // Two seconds in the heat and the film bows; the picture swims and the lens goes after it.
    this.sharp =
      !this.popped && this.phase === 'rest' && this.t > 2.3 && this.t < 2.4 ? 0.2 : this.soft;
    if (this.t > 2.6) this.popped = true;
    const n = Math.max(1, Math.ceil(dt / 0.008));
    for (let i = 0; i < n; i++) {
      this.speed += (-820 * (this.focus - this.sharp) - 27 * this.speed) * (dt / n);
      this.focus += this.speed * (dt / n);
    }
    if (this.popped && Math.abs(this.focus) < 0.004 && Math.abs(this.speed) < 0.02) this.focus = 0;
  }

  private change(): void {
    this.phase = 'dark';
    this.t = 0;
    this.shutter = 0;
    this.from = this.index;
    this.index = this.goal;
    this.ready = false;
    this.soft = 0;
    const mine = this.index;
    const done = (): void => {
      if (mine === this.index) this.ready = true;
    };
    void this.swap(mine).then(done, done);
  }

  /** Without movement: the light goes down on one slide and up on the next. */
  private fade(): void {
    this.focus = this.settle = 0;
    this.popped = true;
    this.speed = 0;
    const k = Math.min(1, this.t / TIME.fade);
    if (this.phase === 'up') {
      this.shutter = 1 - k;
      if (k === 1) this.change();
    } else if (this.phase === 'dark') {
      if (!this.ready) return;
      this.turn = this.index;
      if (this.goal !== this.index) return this.change();
      this.phase = 'down';
      this.t = 0;
      this.drops();
    } else if (this.phase === 'down') {
      this.drop = 1;
      this.shutter = k;
      if (k === 1) {
        this.phase = 'rest';
        this.flip = false;
        if (this.goal !== this.index || this.again) this.lift();
      }
    }
  }
}
