type Band = readonly [tone: number, sharpness: number, level: number, pace: number, depth: number];

interface Outside {
  readonly level: number;
  /** Bands of one noise, each breathing at its own pace. */
  readonly bands: readonly Band[];
  /** What happens there now and then, and the shortest and longest wait for it, seconds. */
  readonly life: readonly (readonly [Sound, number, number])[];
}

export type Sound =
  | 'lift'
  | 'land'
  | 'switch'
  | 'jam'
  | 'wood'
  | 'grass'
  | 'snow'
  | 'fan'
  | 'shut'
  | 'card'
  | 'tick'
  | 'foam'
  | 'stamp'
  | 'lap'
  | 'boat'
  | 'bird'
  | 'gust'
  | 'stove'
  | 'slump';

const OUTSIDE: Readonly<Record<string, Outside>> = {
  lake: {
    level: 0.4,
    bands: [
      [240, 1.1, 0.5, 0.31, 0.7],
      [620, 2.4, 0.2, 0.53, 0.9],
      [1500, 3, 0.06, 0.83, 0.9],
    ],
    life: [
      ['lap', 0.5, 1.7],
      ['boat', 5, 11],
    ],
  },
  washing: {
    level: 0.4,
    bands: [
      [340, 0.7, 0.36, 0.17, 0.6],
      [130, 1.6, 0.55, 0.71, 0.95],
      [2600, 1, 0.05, 0.23, 0.8],
    ],
    life: [
      ['bird', 1.1, 4.2],
      ['gust', 3, 7],
    ],
  },
  snow: {
    level: 0.34,
    bands: [
      [420, 5, 0.34, 0.11, 0.7],
      [660, 7, 0.18, 0.07, 0.9],
      [5200, 0.6, 0.03, 0.19, 0.4],
    ],
    life: [
      ['stove', 0.25, 1.6],
      ['slump', 7, 15],
    ],
  },
};
/** Nothing is ever louder than this: nine decibels under full. */
const CEILING = 0.35;

/** The projector as it sounds from the next chair: fan, cam, cardboard on steel. Nothing plays until asked. */
export class Machine {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private fan: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private far: BiquadFilterNode | null = null;
  private open: { name: string; gain: GainNode; stop: () => void; due: number[] } | null = null;
  on = false;

  /** Says at once what it is going to be. The speaker is woken a frame later: that can hold the page up. */
  toggle(): Promise<void> {
    this.on = !this.on;
    return new Promise((ok) => setTimeout(() => ok(this.power()), 40));
  }

  private async power(): Promise<void> {
    try {
      if (this.on) {
        this.ctx ??= this.build();
        await this.ctx.resume();
        this.fade(1, 0.25);
        this.play('land');
      } else this.fade(0, 0.04);
    } catch {
      this.on = false;
    }
  }

  /** Everything goes through one door, so one hand closes it. */
  private fade(to: number, pace: number): void {
    if (this.ctx) this.out?.gain.setTargetAtTime(to, this.ctx.currentTime, pace);
  }

  hush(hidden: boolean): void {
    const { ctx } = this;
    if (!ctx || !this.on) return;
    if (!hidden) void ctx.resume().then(() => this.fade(1, 0.2));
    else {
      this.fade(0, 0.03);
      setTimeout(() => void (document.hidden && ctx.suspend()), 200);
    }
  }

  private build(): AudioContext {
    const ctx = new AudioContext();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    // A ceiling with rounded corners: loud things lean on it, nothing goes through.
    const roof = ctx.createWaveShaper();
    roof.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = (i / 512 - 1) / CEILING;
      return CEILING * Math.tanh(x);
    });
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(roof).connect(ctx.destination);
    this.out = out;
    const fan = ctx.createGain();
    fan.gain.value = 0.05;
    // From inside a slide the projector is still running, a long way behind.
    const far = ctx.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = 9000;
    fan.connect(far).connect(out);
    this.far = far;
    const air = ctx.createBufferSource();
    air.buffer = buffer;
    air.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 420;
    air.connect(low).connect(fan);
    air.start();
    // Shaded-pole motor on 50 Hz mains, two poles, a little slip.
    for (const [f, v] of [
      [49, 0.16],
      [98, 0.1],
      [294, 0.02],
    ] as const) {
      const hum = ctx.createOscillator();
      const level = ctx.createGain();
      hum.frequency.value = f;
      level.gain.value = v;
      hum.connect(level).connect(fan);
      hum.start();
    }
    this.fan = fan;
    return ctx;
  }

  /** What can be heard where the slide was taken. `near` is how far in we have got. */
  place(name: string, near: number): void {
    const { ctx } = this;
    if (!ctx || !this.on) return;
    const now = ctx.currentTime;
    const air = OUTSIDE[name];
    if (this.open && this.open.name !== name) {
      const old = this.open;
      this.open = null;
      old.gain.gain.setTargetAtTime(0, now, 0.03);
      setTimeout(old.stop, 260);
      this.far?.frequency.setTargetAtTime(9000, now, 0.03);
      this.fan?.gain.setTargetAtTime(0.05, now, 0.05);
    }
    if (!air || near < 0.02) return;
    this.open ??= {
      name,
      ...this.outside(air),
      due: air.life.map(([, least]) => now + least * (1 + Math.random())),
    };
    this.open.gain.gain.setTargetAtTime(near * near * air.level, now, 0.12);
    this.far?.frequency.setTargetAtTime(9000 * (1 - near) ** 2 + 180, now, 0.12);
    this.fan?.gain.setTargetAtTime(0.05 - 0.035 * near, now, 0.12);
    const { due } = this.open;
    air.life.forEach(([what, least, most], i) => {
      if (now < (due[i] ?? 0)) return;
      due[i] = now + least + Math.random() * (most - least);
      if (near > 0.45) this.play(what, near);
    });
  }

  /** Bands of the same noise, each breathing at its own pace: water under planks, wind in cloth, snow. */
  private outside(air: Outside): { gain: GainNode; stop: () => void } {
    const ctx = this.ctx as AudioContext;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    if (this.out) gain.connect(this.out);
    const running: AudioScheduledSourceNode[] = [];
    for (const [tone, q, level, pace, depth] of air.bands) {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      s.playbackRate.value = 0.8 + Math.random() * 0.3;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = tone;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = level;
      const swell = ctx.createOscillator();
      const much = ctx.createGain();
      swell.frequency.value = pace;
      much.gain.value = level * depth;
      swell.connect(much).connect(g.gain);
      s.connect(f).connect(g).connect(gain);
      s.start(0, Math.random());
      swell.start();
      running.push(s, swell);
    }
    return {
      gain,
      stop: () => {
        running.forEach((r) => r.stop());
        gain.disconnect();
      },
    };
  }

  play(what: Sound, loud = 1): void {
    const { ctx, noise, out } = this;
    if (!this.on || !ctx || !noise || !out) return;
    const any = (from: number, to: number): number => from + Math.random() * (to - from);
    // Two knocks are never the same knock.
    const mood = any(0.95, 1.06);
    const side = ctx.createStereoPanner();
    side.connect(out);
    const shape = (at: number, level: number, rise: number, length: number): GainNode => {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(level * loud * any(0.88, 1.12), at + rise);
      g.gain.exponentialRampToValueAtTime(0.0004, at + length);
      g.gain.linearRampToValueAtTime(0, at + length + 0.01);
      g.connect(side);
      return g;
    };
    /** A knock or a rustle: noise through a narrow window. */
    const hit = (
      delay: number,
      tone: number,
      q: number,
      level: number,
      length: number,
      rise = 0.0012,
    ): void => {
      const t = ctx.currentTime + delay;
      const s = ctx.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = tone * mood * any(0.97, 1.03);
      f.Q.value = q;
      s.connect(f).connect(shape(t, level, rise, length));
      s.start(t, Math.random());
      s.stop(t + length + 0.02);
    };
    /** Something round: a bubble, a throat. */
    const note = (delay: number, from: number, to: number, level: number, length: number): void => {
      const t = ctx.currentTime + delay;
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(from, t);
      o.frequency.exponentialRampToValueAtTime(to, t + length);
      o.connect(shape(t, level, Math.min(0.012, length / 4), length));
      o.start(t);
      o.stop(t + length + 0.02);
    };
    switch (what) {
      case 'jam':
        for (const [at, k] of [
          [0, 1],
          [0.3, 1.25],
        ] as const) {
          hit(at, 700 * k, 3, 0.4, 0.06);
          hit(at + 0.09, 1700 * k, 9, 0.2, 0.09);
          hit(at + 0.22, 300, 1.6, 0.6, 0.09);
        }
        break;
      case 'snow':
        // Dry snow packs in a dozen small breaks, not in one.
        side.pan.value = any(-0.3, 0.3);
        for (let i = 0; i < 9; i++)
          hit(i * 0.019 + Math.random() * 0.012, 900 + 260 * i, 2.4, 0.13 - i * 0.009, 0.05);
        hit(0, 170, 1.2, 0.3, 0.12);
        break;
      case 'wood':
        hit(0, 190, 5, 0.6, 0.16);
        hit(0.01, 620, 4, 0.14, 0.05);
        break;
      case 'grass':
        hit(0, 3200, 0.8, 0.07, 0.2, 0.03);
        hit(0.06, 1900, 1, 0.06, 0.16, 0.03);
        break;
      case 'lift':
        hit(0, 760, 3, 0.5, 0.05);
        hit(0.13, 1900, 5, 0.22, 0.03);
        hit(0.22, 420, 2, 0.35, 0.06);
        break;
      case 'land':
        hit(0, 1250, 2.2, 0.6, 0.045);
        hit(0.004, 260, 1.4, 0.55, 0.08);
        hit(0.05, 1500, 3, 0.14, 0.03);
        break;
      case 'fan':
        // Twelve mounts out of the drum, in the rhythm in which their names come down.
        hit(0, 520, 2, 0.4, 0.07);
        for (let i = 0; i < 12; i++) hit(0.05 + i * 0.016, 1150 + i * 65, 3, 0.2 - i * 0.006, 0.03);
        break;
      case 'shut':
        for (let i = 0; i < 6; i++) hit(i * 0.018, 1800 - i * 130, 3, 0.13, 0.025);
        hit(0.12, 300, 1.6, 0.5, 0.08);
        break;
      case 'card':
        hit(0, 880, 1.8, 0.34, 0.04);
        hit(0.006, 230, 1.5, 0.36, 0.07);
        break;
      case 'tick':
        hit(0, 2900, 9, 0.16, 0.018);
        break;
      case 'foam':
        hit(0, 4300, 1.4, 0.035, 0.09, 0.03);
        break;
      case 'stamp':
        hit(0, 150, 1.4, 0.9, 0.13);
        hit(0.003, 900, 1.6, 0.3, 0.05);
        hit(0.27, 2300, 1.2, 0.07, 0.16, 0.05);
        break;
      case 'lap':
        side.pan.value = any(-0.7, 0.7);
        hit(0, any(380, 620), 1.3, 0.12, 0.24, 0.05);
        for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++) {
          const f = any(260, 560);
          note(any(0.02, 0.2), f, f * any(1.4, 1.9), 0.045, any(0.05, 0.1));
        }
        break;
      case 'boat':
        side.pan.value = 0.45;
        hit(0, 150, 7, 0.45, 0.2);
        hit(0.02, 430, 6, 0.09, 0.09);
        break;
      case 'bird': {
        side.pan.value = any(-0.85, 0.85);
        const f = any(3100, 4600);
        const up = Math.random() > 0.4;
        for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++)
          note(i * any(0.1, 0.13), up ? f : f * 1.28, up ? f * 1.24 : f, 0.028, any(0.05, 0.085));
        break;
      }
      case 'gust':
        // The sheet fills, and lets go.
        hit(0, 210, 1.1, 0.4, 0.9, 0.35);
        hit(0.42, 760, 0.9, 0.12, 0.3, 0.02);
        break;
      case 'stove':
        side.pan.value = 0.2;
        for (let i = 0, n = 1 + Math.floor(Math.random() * 3); i < n; i++)
          hit(any(0, 0.16), any(1500, 3400), 6, 0.045, 0.014);
        break;
      case 'slump':
        side.pan.value = any(-0.8, -0.3);
        hit(0, 1900, 0.7, 0.06, 0.8, 0.2);
        hit(0.5, 130, 1, 0.34, 0.35, 0.02);
        break;
      default:
        hit(0, 2400, 4, 0.4, 0.02);
        hit(0.018, 900, 2, 0.35, 0.04);
    }
    setTimeout(() => side.disconnect(), 2600);
  }
}
