import { type PerspectiveCamera, Vector3 } from 'three';
import type { Stand } from './place';
import type { Shot } from './shots';

/** Critically damped: can be turned round halfway without a jolt. */
export class Glide {
  value = 0;
  private speed = 0;

  /** Be there at once. */
  stop(at: number): void {
    this.value = at;
    this.speed = 0;
  }

  step(goal: number, rate: number, dt: number): void {
    const gap = this.value - goal;
    const push = (this.speed + rate * gap) * dt;
    const fade = Math.exp(-rate * dt);
    this.speed = (this.speed - rate * push) * fade;
    this.value = goal + (gap + push) * fade;
    if (Math.abs(this.value - goal) < 0.0004 && Math.abs(this.speed) < 0.004) {
      this.value = goal;
      this.speed = 0;
    }
  }
}

export const smooth = (k: number): number => {
  const x = Math.min(1, Math.max(0, k));
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const UP = new Vector3(0, 1, 0);

/** Where the camera is this very frame: a shot, or somewhere on the way between two. */
export class View {
  readonly eye = new Vector3();
  readonly at = new Vector3();
  private readonly side = new Vector3();
  private readonly other = new Vector3();
  private readonly shift: [number, number] = [0, 0];
  private fov = 40;
  focal = 1;
  aperture = 0;
  exposure = 1;
  air = 1;

  set(shot: Shot, push: number): void {
    this.eye.set(...shot.eye);
    this.eye.x += shot.push[0] * push;
    this.eye.y += shot.push[1] * push;
    this.eye.z += shot.push[2] * push;
    this.at.set(...shot.at);
    this.fov = shot.fov;
    this.shift[0] = shot.shift[0];
    this.shift[1] = shot.shift[1];
    this.focal = shot.focal;
    this.aperture = shot.aperture;
    this.exposure = shot.exposure ?? 1;
    this.air = shot.air ?? 1;
  }

  /** Go k of the way to another shot, rising a little so as not to fly through the sofa. */
  towards(shot: Shot, k: number, rise: number): void {
    const mix = (a: number, b: number): number => a + (b - a) * k;
    this.eye.lerp(this.other.set(...shot.eye), k);
    this.eye.y += Math.sin(k * Math.PI) * rise;
    this.at.lerp(this.other.set(...shot.at), k);
    this.fov = mix(this.fov, shot.fov);
    this.shift[0] = mix(this.shift[0], shot.shift[0]);
    this.shift[1] = mix(this.shift[1], shot.shift[1]);
    this.focal = mix(this.focal, shot.focal);
    this.aperture = mix(this.aperture, shot.aperture);
    this.exposure = mix(this.exposure, shot.exposure ?? 1);
    this.air = mix(this.air, shot.air ?? 1);
  }

  /** The same journey with no table entry at its end: k of the way to a place that is worked out as one goes. */
  step(to: Stand, tan: number, k: number): void {
    this.eye.lerp(to.eye, k);
    this.at.lerp(to.at, k);
    const mix = (a: number, b: number): number => a + (b - a) * k;
    this.fov = mix(this.fov, (Math.atan(tan) * 360) / Math.PI);
    this.shift[0] *= 1 - k;
    this.shift[1] *= 1 - k;
    this.focal = mix(this.focal, to.focal);
    this.aperture = mix(this.aperture, to.aperture);
    this.exposure = mix(this.exposure, 1);
    this.air = mix(this.air, 0.12);
  }

  /** Lean sideways and up without changing what the camera looks at. */
  lean(x: number, y: number): void {
    this.side.subVectors(this.at, this.eye).cross(UP).normalize();
    this.eye.addScaledVector(this.side, x);
    this.eye.y += y;
  }

  /** Turn the head: x radians to the right, y up. */
  turn(x: number, y: number): void {
    const far = this.at.distanceTo(this.eye);
    this.side.subVectors(this.at, this.eye).cross(UP).normalize();
    this.at.addScaledVector(this.side, x * far);
    this.at.y += y * far;
  }

  apply(
    camera: PerspectiveCamera,
    aspect: number,
    reference: number,
    range: readonly [number, number],
    margin = 1,
  ): void {
    const half = Math.tan((this.fov * Math.PI) / 360);
    // A narrower frame keeps the width of the shot, a wider one keeps the height.
    const tan = margin * (aspect < reference ? (half * reference) / aspect : half);
    camera.fov = (Math.atan(tan) * 360) / Math.PI;
    camera.aspect = aspect;
    [camera.near, camera.far] = range;
    camera.position.copy(this.eye);
    camera.up.copy(UP);
    camera.lookAt(this.at);
    camera.updateProjectionMatrix();
    const e = camera.projectionMatrix.elements;
    e[8] = (e[8] ?? 0) - this.shift[0];
    e[9] = (e[9] ?? 0) - this.shift[1];
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }
}
