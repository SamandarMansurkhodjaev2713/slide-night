interface Outside {
  readonly level: number;
  /** Tone, sharpness, loudness, breaths a second, how deep each breath is. */
  readonly bands: readonly (readonly [number, number, number, number, number])[];
}
const OUTSIDE: Readonly<Record<string, Outside>> = {
  lake: {
    level: 0.5,
    bands: [
      [240, 1.1, 0.5, 0.31, 0.7],
      [620, 2.4, 0.22, 0.53, 0.9],
      [1500, 3, 0.07, 0.83, 0.9],
    ],
  },
  washing: {
    level: 0.5,
    bands: [
      [340, 0.7, 0.4, 0.17, 0.6],
      [130, 1.6, 0.6, 0.71, 0.95],
      [2600, 1, 0.05, 0.23, 0.8],
    ],
  },
  snow: {
    level: 0.42,
    bands: [
      [420, 5, 0.34, 0.11, 0.7],
      [660, 7, 0.18, 0.07, 0.9],
      [5200, 0.6, 0.035, 0.19, 0.4],
    ],
  },
};

/** The projector as it sounds from the next chair: fan, cam, cardboard on steel. Nothing plays until asked. */
export class Machine {
  private ctx: AudioContext | null = null;
  private fan: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private far: BiquadFilterNode | null = null;
  private open: { name: string; gain: GainNode; stop: () => void } | null = null;
  on = false;

  async toggle(): Promise<boolean> {
    this.on = !this.on;
    try {
      if (this.on) {
        this.ctx ??= this.build();
        await this.ctx.resume();
        this.fan?.gain.setTargetAtTime(0.05, this.ctx.currentTime, 0.5);
        this.play('land');
      } else if (this.ctx) this.fan?.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
    } catch {
      this.on = false;
    }
    return this.on;
  }

  hush(hidden: boolean): void {
    if (!this.ctx) return;
    void (hidden ? this.ctx.suspend() : this.on ? this.ctx.resume() : undefined);
  }

  private build(): AudioContext {
    const ctx = new AudioContext();
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    const fan = ctx.createGain();
    fan.gain.value = 0;
    // From inside a slide the projector is still running, a long way behind.
    const far = ctx.createBiquadFilter();
    far.type = 'lowpass';
    far.frequency.value = 9000;
    fan.connect(far).connect(ctx.destination);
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
    const air = OUTSIDE[name];
    if (this.open && this.open.name !== name) {
      const old = this.open;
      this.open = null;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      setTimeout(old.stop, 260);
      this.far?.frequency.setTargetAtTime(9000, ctx.currentTime, 0.03);
      this.fan?.gain.setTargetAtTime(0.05, ctx.currentTime, 0.05);
    }
    if (!air || near < 0.02) return;
    this.open ??= { name, ...this.outside(air) };
    this.open.gain.gain.setTargetAtTime(near * near * air.level, ctx.currentTime, 0.12);
    this.far?.frequency.setTargetAtTime(9000 * (1 - near) ** 2 + 180, ctx.currentTime, 0.12);
    this.fan?.gain.setTargetAtTime(0.05 - 0.035 * near, ctx.currentTime, 0.12);
  }

  /** Bands of the same noise, each breathing at its own pace: water under planks, wind in cloth, snow. */
  private outside(air: Outside): { gain: GainNode; stop: () => void } {
    const ctx = this.ctx as AudioContext;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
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

  play(what: 'lift' | 'land' | 'switch' | 'jam' | 'wood' | 'grass' | 'snow'): void {
    const { ctx, noise } = this;
    if (!this.on || !ctx || !noise) return;
    const hit = (delay: number, tone: number, q: number, level: number, length: number): void => {
      const t = ctx.currentTime + delay;
      const s = ctx.createBufferSource();
      s.buffer = noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = tone * (0.96 + Math.random() * 0.08);
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.setValueAtTime(level, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + length);
      s.connect(f).connect(g).connect(ctx.destination);
      s.start(t, Math.random());
      s.stop(t + length + 0.02);
    };
    if (what === 'jam') {
      for (const [at, k] of [
        [0, 1],
        [0.3, 1.25],
      ] as const) {
        hit(at, 700 * k, 3, 0.4, 0.06);
        hit(at + 0.09, 1700 * k, 9, 0.2, 0.09);
        hit(at + 0.22, 300, 1.6, 0.6, 0.09);
      }
    } else if (what === 'snow') {
      // Dry snow packs in a dozen small breaks, not in one.
      for (let i = 0; i < 9; i++)
        hit(i * 0.019 + Math.random() * 0.012, 900 + 260 * i, 2.4, 0.13 - i * 0.009, 0.05);
      hit(0, 170, 1.2, 0.3, 0.12);
    } else if (what === 'wood') {
      hit(0, 190, 5, 0.6, 0.16);
      hit(0.01, 620, 4, 0.14, 0.05);
    } else if (what === 'grass') {
      hit(0, 3200, 0.8, 0.07, 0.2);
      hit(0.06, 1900, 1, 0.06, 0.16);
    } else if (what === 'lift') {
      hit(0, 760, 3, 0.5, 0.05);
      hit(0.13, 1900, 5, 0.22, 0.03);
      hit(0.22, 420, 2, 0.35, 0.06);
    } else if (what === 'land') {
      hit(0, 1250, 2.2, 0.6, 0.045);
      hit(0.004, 260, 1.4, 0.55, 0.08);
      hit(0.05, 1500, 3, 0.14, 0.03);
    } else {
      hit(0, 2400, 4, 0.4, 0.02);
      hit(0.018, 900, 2, 0.35, 0.04);
    }
  }
}
