/** The projector as it sounds from the next chair: fan, cam, cardboard on steel. Nothing plays until asked. */
export class Machine {
  private ctx: AudioContext | null = null;
  private fan: GainNode | null = null;
  private noise: AudioBuffer | null = null;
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
    fan.connect(ctx.destination);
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

  play(what: 'lift' | 'land' | 'switch'): void {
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
    if (what === 'lift') {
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
