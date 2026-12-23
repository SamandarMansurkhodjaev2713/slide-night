import {
  BoxGeometry,
  type BufferGeometry,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  type ShaderMaterial,
  type Texture,
  Vector3,
} from 'three';
import type { Light } from './light';
import { MOUNT, mountGeometry, mountMaterial, mountPrint } from './mount';

const SLOTS = 80;
const STEP = (Math.PI * 2) / SLOTS;
const RADIUS = 0.0925;
const CENTRE = new Vector3(0.32, 0.9605, 1.2);
/** How far a mount falls to stand in the light. */
export const FALL = 0.062;

interface Labelled {
  group: Group;
  mount: Mesh<BufferGeometry, ShaderMaterial>;
  film: Mesh<PlaneGeometry, MeshBasicMaterial>;
  lift: number;
  want: number;
}

/** Eighty slots. The first few are ours, the rest belong to somebody's summer. */
export class Tray {
  readonly group = new Group();
  private readonly rest: InstancedMesh<BoxGeometry, ShaderMaterial>;
  private readonly ours: Labelled[];
  private readonly shape = mountGeometry();
  /** Which slot stands over the gate; fractional while the drum turns. */
  turn = 0;
  /** 0 the slide sits in the tray, 1 it stands in the light. */
  drop = 0;
  private loaded = 0;

  constructor(light: Light, labels: readonly { number: string; stamp: string; note: string }[]) {
    this.group.position.copy(CENTRE);
    const slot: [number, number, number] = [CENTRE.x - RADIUS, CENTRE.y - 0.045, CENTRE.z];
    const count = SLOTS - labels.length;
    this.rest = new InstancedMesh(
      new BoxGeometry(MOUNT.side, MOUNT.side, MOUNT.thick),
      mountMaterial(light, null, slot),
      count,
    );
    const tints = new Float32Array(count * 3);
    const paints = [
      [0.72, 0.68, 0.58],
      [0.8, 0.79, 0.76],
      [0.66, 0.6, 0.48],
      [0.42, 0.42, 0.41],
      [0.74, 0.7, 0.62],
      [0.5, 0.13, 0.08],
    ];
    const m = new Matrix4();
    for (let i = 0; i < count; i++) {
      const k = labels.length + i;
      // A few slots are empty, as they always are.
      const gone = k % 13 === 5 || k % 29 === 11 ? -0.2 : 0;
      const wobble = ((k * 37) % 11) / 11 - 0.5;
      m.compose(
        this.place(k, gone + wobble * 0.0016),
        new Quaternion().setFromEuler(new Euler(0, this.angle(k) + wobble * 0.012, wobble * 0.02)),
        new Vector3(gone ? 0 : 1, 1, 1),
      );
      this.rest.setMatrixAt(i, m);
      tints.set(paints[(k * 7 + Math.floor(k / 5)) % paints.length] ?? [0.7, 0.7, 0.6], i * 3);
    }
    this.rest.geometry.setAttribute('tint', new InstancedBufferAttribute(tints, 3));
    this.rest.frustumCulled = false;
    this.group.add(this.rest);
    this.ours = labels.map((label, i) => {
      const group = new Group();
      const mount = new Mesh(
        this.shape,
        mountMaterial(light, mountPrint(label.number, label.stamp, label.note), slot),
      );
      const film = new Mesh(
        new PlaneGeometry(MOUNT.w, MOUNT.h),
        new MeshBasicMaterial({ color: '#0a0908' }),
      );
      film.material.side = 2;
      group.add(mount, film);
      group.rotation.y = this.angle(i);
      this.group.add(group);
      return { group, mount, film, lift: 0, want: 0 };
    });
  }

  /** Drum angle of a slot. The gate is at nine o'clock seen from behind the projector. */
  private angle(k: number): number {
    return Math.PI + k * STEP;
  }

  private place(k: number, y: number): Vector3 {
    const a = this.angle(k);
    return new Vector3(Math.cos(a) * RADIUS, y, -Math.sin(a) * RADIUS);
  }

  thumb(i: number, texture: Texture): void {
    const film = this.ours[i]?.film;
    if (!film) return;
    film.material.map = texture;
    film.material.color.set('#8d8a84');
    film.material.needsUpdate = true;
  }

  /** The slot now in use. */
  load(i: number): void {
    this.loaded = i;
  }

  /** Lift one slide out of the tray to look at it; -1 puts them all back. */
  pick(i: number): void {
    this.ours.forEach((o, k) => (o.want = k === i ? 1 : 0));
  }

  update(dt: number): boolean {
    this.group.rotation.y = -this.turn * STEP;
    let moving = false;
    this.ours.forEach((o, i) => {
      const gap = o.want - o.lift;
      if (Math.abs(gap) > 0.002) moving = true;
      o.lift += gap * (1 - Math.exp(-dt * 14));
      const down = i === this.loaded ? this.drop * FALL : 0;
      o.group.position.copy(this.place(i, o.lift * 0.043 - down));
      const slot = o.mount.material.uniforms['uPicked'];
      if (slot) slot.value = o.lift;
    });
    return moving;
  }

  dispose(): void {
    this.rest.geometry.dispose();
    this.rest.material.dispose();
    this.rest.dispose();
    this.shape.dispose();
    for (const o of this.ours) {
      (o.mount.material.uniforms['uPrint']?.value as Texture | null)?.dispose();
      o.mount.material.dispose();
      o.film.geometry.dispose();
      o.film.material.map?.dispose();
      o.film.material.dispose();
    }
  }
}
