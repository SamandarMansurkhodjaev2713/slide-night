import { CanvasTexture, LinearMipmapLinearFilter } from 'three';

const W = 384;
const H = 256;

/** Three points and a thickness: enough for a finger, a palm or a forearm. */
type Bone = readonly [number, number, number, number, number, number, number];
/** Forearm, palm, four fingers, thumb, spare ear. Last entry is the eye: x, y, radius. */
interface Pose {
  bones: readonly Bone[];
  eye: readonly [number, number, number];
}

const OPEN: Pose = {
  bones: [
    [0.02, -0.05, 0.05, -0.6, 0.1, -1.6, 0.25],
    [0, 0.0, 0, 0.14, 0, 0.26, 0.3],
    [-0.105, 0.3, -0.135, 0.48, -0.165, 0.64, 0.078],
    [-0.035, 0.32, -0.04, 0.53, -0.045, 0.71, 0.08],
    [0.036, 0.32, 0.055, 0.51, 0.078, 0.66, 0.076],
    [0.105, 0.28, 0.145, 0.42, 0.185, 0.53, 0.063],
    [-0.1, 0.06, -0.2, 0.17, -0.285, 0.31, 0.085],
    [0, 0.1, 0, 0.12, 0, 0.14, 0.08],
  ],
  eye: [0, 0.1, 0],
};
const DOG: Pose = {
  bones: [
    [0.24, 0.26, 0.4, -0.4, 0.52, -1.6, 0.25],
    [0.2, 0.36, 0.08, 0.42, -0.02, 0.42, 0.27],
    [-0.06, 0.45, -0.24, 0.45, -0.4, 0.42, 0.1],
    [-0.06, 0.42, -0.24, 0.42, -0.42, 0.395, 0.1],
    [-0.06, 0.38, -0.22, 0.38, -0.38, 0.37, 0.09],
    [0.0, 0.3, -0.16, 0.255, -0.31, 0.2, 0.066],
    [0.05, 0.5, 0.06, 0.62, 0.02, 0.74, 0.08],
    [0.14, 0.48, 0.18, 0.6, 0.16, 0.69, 0.07],
  ],
  eye: [-0.075, 0.47, 0.017],
};
const RABBIT: Pose = {
  bones: [
    [0.06, 0.02, 0.1, -0.5, 0.16, -1.6, 0.25],
    [0.05, 0.14, 0.0, 0.24, -0.03, 0.3, 0.29],
    [0.0, 0.36, 0.01, 0.58, -0.07, 0.78, 0.082],
    [0.08, 0.34, 0.13, 0.55, 0.19, 0.73, 0.082],
    [-0.08, 0.26, -0.17, 0.24, -0.2, 0.19, 0.1],
    [-0.06, 0.2, -0.13, 0.15, -0.14, 0.1, 0.08],
    [-0.03, 0.32, -0.12, 0.31, -0.19, 0.27, 0.09],
    [0.05, 0.2, 0.05, 0.22, 0.05, 0.24, 0.1],
  ],
  eye: [-0.07, 0.31, 0.016],
};
const POSES = [OPEN, DOG, RABBIT] as const;

/** What stands between the lens and the screen: the visitor's hand, and once, a tail. */
export class Hand {
  readonly texture: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D | null;
  private pose = 0;
  private from: Pose = OPEN;
  private blend = 1;
  private dirty = true;
  private at: [number, number] = [0.5, 0.5];
  /** Progress of the cat across the bottom of the picture, 0..1, or -1 when it is elsewhere. */
  private cat = -1;
  private time = 0;
  visible = false;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    this.ctx = canvas.getContext('2d');
    this.texture = new CanvasTexture(canvas);
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.draw(1.5);
  }

  move(u: number, v: number): void {
    this.at = [u, v];
    this.dirty = true;
  }

  fold(): void {
    this.from = this.current();
    this.pose = (this.pose + 1) % POSES.length;
    this.blend = 0;
  }

  walk(): void {
    if (this.cat < 0) this.cat = 0;
  }

  /** The slide has changed, and nobody saw where it went. */
  leave(): void {
    if (this.cat < 0) return;
    this.cat = -1;
    this.dirty = true;
  }

  /** True while there is something to redraw. */
  update(dt: number, aspect: number): boolean {
    this.time += dt;
    const chatter = this.pose === 1 && this.visible;
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / 0.32);
    else if (!this.dirty && this.cat < 0 && !chatter) return false;
    if (this.cat >= 0) {
      this.cat += dt / 7.5;
      if (this.cat > 1) this.cat = -1;
    }
    this.dirty = false;
    this.draw(aspect);
    return true;
  }

  get busy(): boolean {
    return this.blend < 1 || this.cat >= 0;
  }

  private target(): Pose {
    const pose = POSES[this.pose] ?? OPEN;
    if (this.pose !== 1) return pose;
    // The jaw: two barks, then a rest.
    const beat = this.time % 3.2;
    const open = beat < 1 ? Math.max(0, Math.sin(beat * Math.PI * 4)) : 0;
    const bones = pose.bones.map((b, i): Bone =>
      i === 5
        ? [b[0], b[1], b[2], b[3] - open * 0.03, b[4] + open * 0.02, b[5] - open * 0.07, b[6]]
        : b,
    );
    return { ...pose, bones };
  }

  private current(): Pose {
    const to = this.target();
    if (this.blend >= 1) return to;
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    const mix = <T extends readonly number[]>(a: T, b: T): T =>
      a.map((x, i) => x + ((b[i] ?? x) - x) * k) as unknown as T;
    return {
      bones: to.bones.map((b, i) => mix(this.from.bones[i] ?? b, b)),
      eye: mix(this.from.eye, to.eye),
    };
  }

  private draw(aspect: number): void {
    const c = this.ctx;
    if (!c) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#fff';
    c.fillRect(0, 0, W, H);
    // Units of one picture height, y up.
    const unit = H;
    const squeeze = W / (H * aspect);
    c.lineCap = c.lineJoin = 'round';
    c.strokeStyle = c.fillStyle = '#000';
    if (this.cat >= 0) this.drawCat(c, unit, squeeze, aspect);
    if (this.visible) {
      const size = 0.62;
      const pose = this.current();
      const reach = 0.52;
      c.setTransform(
        unit * squeeze * size,
        0,
        0,
        -unit * size,
        this.at[0] * W,
        (1 - this.at[1]) * H + reach * unit * size,
      );
      for (const [x0, y0, x1, y1, x2, y2, w] of pose.bones) {
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(x0, y0);
        c.quadraticCurveTo(x1 * 2 - (x0 + x2) / 2, y1 * 2 - (y0 + y2) / 2, x2, y2);
        c.stroke();
      }
      if (pose.eye[2] > 0.002) {
        c.fillStyle = '#fff';
        c.beginPath();
        c.arc(pose.eye[0], pose.eye[1], pose.eye[2], 0, 7);
        c.fill();
      }
    }
    this.texture.needsUpdate = true;
  }

  /** It is on its way somewhere. Only the back, the ears and the tail reach into the light. */
  private drawCat(
    c: CanvasRenderingContext2D,
    unit: number,
    squeeze: number,
    aspect: number,
  ): void {
    const x = -0.6 + this.cat * (aspect + 1.2);
    const step = Math.sin(this.time * 7) * 0.006;
    c.setTransform(unit * squeeze, 0, 0, -unit, x * unit * squeeze, H);
    c.beginPath();
    c.moveTo(-0.34, -0.1);
    c.bezierCurveTo(-0.34, 0.12 + step, -0.2, 0.13 + step, -0.05, 0.105);
    c.bezierCurveTo(0.06, 0.09, 0.12, 0.13 - step, 0.17, 0.17);
    c.lineTo(0.19, 0.235);
    c.lineTo(0.225, 0.19);
    c.quadraticCurveTo(0.245, 0.197, 0.265, 0.19);
    c.lineTo(0.3, 0.235);
    c.lineTo(0.315, 0.165);
    c.quadraticCurveTo(0.345, 0.08, 0.28, 0.05);
    c.lineTo(0.2, -0.1);
    c.closePath();
    c.fill();
    const sway = Math.sin(this.time * 2.1) * 0.035;
    c.lineWidth = 0.042;
    c.beginPath();
    c.moveTo(-0.31, 0.04);
    c.bezierCurveTo(-0.42, 0.2, -0.36 + sway, 0.34, -0.4 + sway * 1.6, 0.46);
    c.quadraticCurveTo(-0.42 + sway * 2, 0.53, -0.47 + sway * 2.4, 0.52);
    c.stroke();
  }

  dispose(): void {
    this.texture.dispose();
  }
}
