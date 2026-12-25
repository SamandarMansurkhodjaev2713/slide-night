import {
  BoxGeometry,
  DataTexture,
  type BufferGeometry,
  type CanvasTexture,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  type Raycaster,
  type ShaderMaterial,
  type Texture,
  Vector3,
} from 'three';
import type { Light } from './light';
import { MOUNT, mountMaterial, mountPrint } from './mount';
import type { Shot } from './shots';
import { smooth } from './view';

const SLOTS = 80;
const STEP = (Math.PI * 2) / SLOTS;
const RADIUS = 0.0925;
const CENTRE = new Vector3(0.32, 0.9605, 1.2);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
/** How far a mount falls to stand in the light. */
export const FALL = 0.062;

export interface Label {
  number: string;
  stamp: string;
  note: string;
}

interface Ours {
  group: Group;
  mount: Mesh<BufferGeometry, ShaderMaterial>;
  film: Mesh<PlaneGeometry, MeshBasicMaterial>;
  lift: number;
}

/** Eighty slots. The first few are ours, the rest belong to somebody's summer. */
export class Tray {
  readonly group = new Group();
  private readonly drum = new Group();
  private readonly rest: InstancedMesh<BoxGeometry, ShaderMaterial>;
  private readonly ours: Ours[];
  private readonly blank: DataTexture;
  private readonly fanOrigin = new Vector3();
  private readonly fanX = new Vector3();
  private readonly fanY = new Vector3();
  private readonly fanZ = new Vector3();
  private readonly fanTurn = new Quaternion();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  private readonly q = new Quaternion();
  private readonly p = new Quaternion();
  /** Which slot stands over the gate; fractional while the drum turns. */
  turn = 0;
  /** 0 the slide sits in the tray, 1 it stands in the light. */
  drop = 0;
  /** 0 all of them in the drum, 1 all of them held up like a hand of cards. */
  fan = 0;
  /** Half a turn about its own axis while a slide is out of the gate, -1..1 quarters. */
  over = 0;
  loaded = 0;
  picked = -1;

  /** The cardboard and what is written on it are cut beforehand, a piece at a time. */
  constructor(
    light: Light,
    private readonly shape: BufferGeometry,
    prints: readonly CanvasTexture[],
  ) {
    const slot: [number, number, number] = [CENTRE.x - RADIUS, CENTRE.y - 0.045, CENTRE.z];
    const count = SLOTS - prints.length;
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
      const k = prints.length + i;
      // A few slots are empty, as they always are.
      const gone = k % 13 === 5 || k % 29 === 11 ? -0.2 : 0;
      const wobble = ((k * 37) % 11) / 11 - 0.5;
      const angle = Math.PI + k * STEP;
      m.compose(
        this.a.set(Math.cos(angle) * RADIUS, gone + wobble * 0.0016, -Math.sin(angle) * RADIUS),
        this.q.setFromEuler(new Euler(0, angle + wobble * 0.012, wobble * 0.02)),
        this.b.set(gone ? 0 : 1, 1, 1),
      );
      this.rest.setMatrixAt(i, m);
      tints.set(paints[(k * 7 + Math.floor(k / 5)) % paints.length] ?? [0.7, 0.7, 0.6], i * 3);
    }
    this.rest.geometry.setAttribute('tint', new InstancedBufferAttribute(tints, 3));
    this.rest.frustumCulled = false;
    this.drum.position.copy(CENTRE);
    this.drum.add(this.rest);
    this.group.add(this.drum);
    const blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    blank.needsUpdate = true;
    this.blank = blank;
    this.ours = prints.map((print) => {
      const group = new Group();
      const mount = new Mesh(this.shape, mountMaterial(light, print, slot));
      const film = new Mesh(
        new PlaneGeometry(MOUNT.w, MOUNT.h),
        // Never without a picture: getting its first one would mean a new shader in the middle of a movement.
        new MeshBasicMaterial({ color: '#0a0908', map: blank }),
      );
      film.material.side = 2;
      group.add(mount, film);
      this.group.add(group);
      return { group, mount, film, lift: 0 };
    });
  }

  /** The fan stands square to whoever is choosing. */
  face(shot: Shot): void {
    const eye = this.a.set(...shot.eye);
    this.fanZ.subVectors(eye, this.b.set(...shot.at)).normalize();
    this.fanX.crossVectors(Y, this.fanZ).normalize();
    this.fanY.crossVectors(this.fanZ, this.fanX);
    this.fanTurn.setFromRotationMatrix(new Matrix4().makeBasis(this.fanX, this.fanY, this.fanZ));
    this.fanOrigin.copy(CENTRE).addScaledVector(this.fanY, 0.012).addScaledVector(this.fanZ, 0.07);
  }

  thumb(i: number, texture: Texture): void {
    const film = this.ours[i]?.film;
    if (!film) return;
    if (film.material.map !== this.blank) film.material.map?.dispose();
    film.material.map = texture;
  }

  /** The same mount with the caption written again, in the other language. */
  relabel(i: number, label: Label): void {
    const slot = this.ours[i]?.mount.material.uniforms['uPrint'];
    if (!slot) return;
    (slot.value as Texture | null)?.dispose();
    slot.value = mountPrint(label.number, label.stamp, label.note, 256);
  }

  /** Which of the fanned slides is under the pointer. */
  hit(ray: Raycaster): number {
    let best = -1;
    let near = Infinity;
    this.ours.forEach((o, i) => {
      for (const h of ray.intersectObject(o.group, true))
        if (h.distance < near) [near, best] = [h.distance, i];
    });
    return best;
  }

  update(dt: number): void {
    this.drum.rotation.y = -this.turn * STEP;
    const n = this.ours.length;
    this.ours.forEach((o, i) => {
      const want = i === this.picked ? 1 : 0;
      o.lift += (want - o.lift) * (1 - Math.exp(-dt * 16));
      // The first slides leave the drum first; the hand of cards opens from the left.
      const out = Math.min(1, Math.max(0, this.fan * 1.5 - (i / n) * 0.5));
      const k = smooth(out);
      const angle = Math.PI + (i - this.turn) * STEP;
      const here = i === this.loaded;
      const down = here ? this.drop * FALL : 0;
      const flipped = here ? Math.abs(this.over) : 0;
      this.a
        .set(Math.cos(angle) * RADIUS, 0, -Math.sin(angle) * RADIUS)
        .add(CENTRE)
        .addScaledVector(Y, flipped * 0.05 - down * (1 - k) + Math.sin(k * Math.PI) * 0.05);
      this.q.setFromAxisAngle(Y, angle + (here ? this.over * Math.PI * 0.5 : 0));
      if (k > 0) {
        const lean = (i / (n - 1) - 0.5) * 1.94;
        const reach = 0.149 + o.lift * 0.02;
        this.b
          .copy(this.fanOrigin)
          .addScaledVector(this.fanX, Math.sin(lean) * reach)
          .addScaledVector(this.fanY, Math.cos(lean) * reach)
          .addScaledVector(this.fanZ, i * 0.0019 + o.lift * 0.045);
        this.p.setFromAxisAngle(Z, -lean * (1 - o.lift * 0.75)).premultiply(this.fanTurn);
        this.a.lerp(this.b, k);
        this.q.slerp(this.p, k);
      }
      o.group.position.copy(this.a);
      o.group.quaternion.copy(this.q);
      const lit = o.mount.material.uniforms['uPicked'];
      if (lit) lit.value = k * (0.75 + 0.5 * o.lift);
      const g = o.film.material.map !== this.blank ? k * (1.05 + 0.7 * o.lift) : 0;
      o.film.material.color.setRGB(0.004 + g * 1.12, 0.004 + g, 0.003 + g * 0.82);
    });
  }

  dispose(): void {
    this.rest.geometry.dispose();
    this.rest.material.dispose();
    this.rest.dispose();
    this.shape.dispose();
    this.blank.dispose();
    for (const o of this.ours) {
      (o.mount.material.uniforms['uPrint']?.value as Texture | null)?.dispose();
      o.mount.material.dispose();
      o.film.geometry.dispose();
      o.film.material.map?.dispose();
      o.film.material.dispose();
    }
  }
}
