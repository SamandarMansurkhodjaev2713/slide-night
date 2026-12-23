import {
  Color,
  Mesh,
  PerspectiveCamera,
  Plane,
  Raycaster,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { Cycle } from '../motion/cycle';
import { Beam } from './beam';
import { Fur } from './fur';
import { Gate } from './gate';
import { Hand } from './hand';
import { Light } from './light';
import { type Part, type Peaks, unpack } from './pack';
import { Post, type Quality } from './post';
import { Screen } from './screen';
import { type Shot, type ShotName, TALL, WIDE } from './shots';
import { type Slide, SlideBox } from './slides';
import { type Atlas, type Maps, surface } from './surface';
import { Tray } from './tray';

const RECT = { wide: [0, 1.42, 1.05, 0.7], tall: [0, 1.4, 0.55, 0.825] } as const;
/** Light per unit of picture: the bake used 10 W lamps, 6.5 W/sr/m2 each; the rest is the eye getting used to the dark. */
const ADAPTED = 6.6 / 6.5;

export interface Label {
  number: string;
  stamp: string;
  note: string;
}

const ease = (now: number, goal: number, rate: number, dt: number): number =>
  now + (goal - now) * (1 - Math.exp(-dt * rate));

export class Stage {
  readonly slides: SlideBox;
  readonly hand = new Hand();
  readonly tray: Tray;
  /** Lamp of the projector, 0..1. */
  lamp = 0;
  /** Lamp of the room: where the switch stands, and how hot the filament is by now. */
  bulb = 0;
  private glow = 0;
  wipe = 0.5;
  burn = 0;
  fade = 1;
  still = false;
  private readonly light = new Light();
  private readonly room = new Scene();
  private readonly gate: Gate;
  private readonly screen: Screen;
  private readonly beam: Beam;
  private readonly post: Post;
  private readonly camera = new PerspectiveCamera(35, 1.6, 0.02, 20);
  private readonly furs: { cat: Fur; rug: Fur };
  private readonly look = { x: 0, y: 0 };
  private readonly pointer = { x: 0, y: 0 };
  private readonly aim = new Raycaster();
  private readonly wall = new Plane(new Vector3(0, 0, 1), 2.55);
  private shot: Shot = WIDE.title;
  private name: ShotName = 'title';
  private slide: Slide | null = null;
  private upright = false;
  private time = 0;
  private twitch = 0;
  private scale = 1;
  private size: [number, number] = [2, 2];
  /** How far through its section the page is, 0..1. */
  progress = 0;

  private constructor(
    private readonly renderer: WebGLRenderer,
    private readonly quality: Quality,
    parts: Part[],
    peaks: Peaks,
    maps: Maps,
    lights: Record<string, Texture>,
    labels: readonly Label[],
  ) {
    this.slides = new SlideBox(renderer);
    const atlas = (name: 'room' | 'near'): Atlas => {
      const get = (k: string): Texture => lights[`${name}-${k}`] ?? new Texture();
      const peak = (k: string): Vector3 => new Vector3(...(peaks[`${name}-${k}`] ?? [1, 1, 1]));
      return { a: get('a'), b: get('b'), c: get('c'), peaks: [peak('a'), peak('b'), peak('c')] };
    };
    const atlases = { room: atlas('room'), near: atlas('near') };
    const furs: Partial<{ cat: Fur; rug: Fur }> = {};
    for (const part of parts) {
      const own = atlases[part.atlas];
      let mesh: Mesh;
      if (part.material === 'cat' || part.material === 'rug') {
        const shells = part.material === 'cat' ? quality.shells : Math.round(quality.shells * 0.6);
        const fur = new Fur(part.geometry, part.uv, part.material, shells, this.light, own);
        furs[part.material] = fur;
        mesh = fur.mesh;
      } else {
        mesh = new Mesh(part.geometry, surface(part.material, part.uv, this.light, own, maps));
      }
      mesh.scale.setScalar(part.size);
      mesh.position.set(...part.lo);
      this.room.add(mesh);
    }
    if (!furs.cat || !furs.rug) throw new Error('room.bin is missing the cat or the rug');
    this.furs = { cat: furs.cat, rug: furs.rug };
    const hand = this.light.uniforms['uHand'];
    if (hand) hand.value = this.hand.texture;
    this.screen = new Screen(this.light);
    this.beam = new Beam(this.light, quality.steps, quality.motes);
    this.tray = new Tray(this.light, labels);
    this.gate = new Gate(this.light, labels[4] ?? { number: '5', stamp: '', note: '' });
    this.room.add(this.screen.group, this.beam.dust, this.beam.lens, this.tray.group);
    this.post = new Post(quality);
  }

  static async create(
    canvas: HTMLCanvasElement,
    root: string,
    quality: Quality,
    small: boolean,
    labels: readonly Label[],
  ): Promise<Stage> {
    const renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.autoClear = true;
    renderer.setPixelRatio(1);
    renderer.setClearColor(new Color(0.0015, 0.0016, 0.0022));
    const loader = new TextureLoader();
    const tile = async (name: string, colour: boolean): Promise<Texture> => {
      const t = await loader.loadAsync(`${root}room/tex-${name}.webp`);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = small ? 4 : 8;
      if (colour) t.colorSpace = SRGBColorSpace;
      return t;
    };
    const lightmap = async (name: string): Promise<Texture> => {
      const image = new Image();
      image.src = `${root}room/lm-${name}.webp`;
      await image.decode();
      // A phone gets the same light at half the size: it is smooth, nobody will miss it.
      const c = document.createElement('canvas');
      const side = small ? image.width / 2 : image.width;
      c.width = c.height = side;
      c.getContext('2d')?.drawImage(image, 0, 0, side, side);
      const t = new Texture(c);
      // glTF counts V from the top.
      t.flipY = false;
      t.generateMipmaps = false;
      t.minFilter = t.magFilter;
      t.needsUpdate = true;
      renderer.initTexture(t);
      c.width = c.height = 0;
      return t;
    };
    const names = ['room-a', 'room-b', 'room-c', 'near-a', 'near-b', 'near-c'];
    const [pack, parquet, paper, wood, cloth, ...lights] = await Promise.all([
      unpack(`${root}room/room.bin`),
      tile('parquet', true),
      tile('paper', true),
      tile('wood', true),
      tile('cloth', false),
      ...names.map(lightmap),
    ]);
    return new Stage(
      renderer,
      quality,
      pack.parts,
      pack.light,
      { parquet, paper, wood, cloth },
      Object.fromEntries(names.map((n, i) => [n, lights[i] ?? new Texture()])),
      labels,
    );
  }

  /** Compiles everything while the page is still showing words. */
  async warm(): Promise<void> {
    await this.renderer.compileAsync(this.room, this.camera, this.room);
    await this.renderer.compileAsync(this.gate.scene, this.camera, this.gate.scene);
  }

  resize(w: number, h: number): boolean {
    const upright = w / h < 0.85;
    const turned = upright !== this.upright;
    this.upright = this.slides.upright = upright;
    this.size = [w, h];
    this.light.rect().fromArray(upright ? RECT.tall : RECT.wide);
    if (turned) this.screen.resize();
    this.applySize();
    this.cut(this.name);
    return turned;
  }

  private applySize(): void {
    const [w, h] = this.size;
    const ratio = Math.min(devicePixelRatio, this.quality.ratio) * this.scale;
    const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
    this.renderer.setSize(pw, ph, false);
    this.post.resize(pw, ph, this.quality.samples);
  }

  /** Drop the resolution when the frame costs too much, never the scene. */
  ease(scale: number): void {
    this.scale = scale;
    this.applySize();
  }

  /** Move the camera. Only ever done in the dark. */
  cut(name: ShotName): void {
    this.name = name;
    this.shot = (this.upright ? TALL : WIDE)[name];
  }

  get inside(): boolean {
    return this.shot.gate ?? false;
  }

  show(slide: Slide): void {
    this.slide = slide;
    const slot = this.light.uniforms['uSlide'];
    if (slot) slot.value = slide.texture;
    this.light.crop().fromArray(slide.crop);
    this.screen.set('uAged', slide.faded ? 1 : 0);
  }

  /** Pointer in -1..1. The hand follows it down the beam. */
  point(x: number, y: number, hand: boolean): void {
    this.pointer.x = x;
    this.pointer.y = y;
    this.hand.visible = hand;
    if (!hand) return;
    this.aim.setFromCamera(new Vector2(x, y), this.camera);
    const hit = this.aim.ray.intersectPlane(this.wall, new Vector3());
    const r = this.light.rect();
    if (hit) this.hand.move((hit.x - r.x) / r.z / 2 + 0.5, (hit.y - r.y) / r.w / 2 + 0.5);
    else this.hand.move(0.5 - x * 0.5, y * 0.5 + 0.5);
  }

  flick(): void {
    this.twitch = 1;
  }

  frame(dt: number, cycle: Cycle): void {
    this.time += dt;
    const { light, screen, post, camera, shot } = this;
    const lamp = this.lamp;
    this.glow = this.still ? this.bulb : ease(this.glow, this.bulb, this.bulb ? 13 : 8, dt);
    // Filament colour follows its heat.
    const warm = [1, 0.66 + 0.29 * lamp, 0.3 + 0.56 * lamp] as const;
    light.set('uTime', this.time);
    light.set('uShutter', cycle.shutter * lamp ** 1.6);
    light.set('uDrop', (1 - cycle.drop) * 0.9);
    const picture = screen.picture.material.uniforms['uWarm'];
    if (picture) picture.value = warm;
    screen.set('uFocus', cycle.focus);
    screen.set('uWipe', this.wipe);
    screen.set('uBurn', this.burn);
    const gain = (light.uniforms['uGain']?.value as number) * ADAPTED * cycle.shutter * lamp ** 1.6;
    light.zone.forEach((zone, i) => {
      const own = this.slide?.zones[i];
      if (!own) return;
      zone.copy(own);
      const old = this.slide?.faded?.[i];
      if (old) zone.lerp(old, 1 - Math.min(1, Math.max(0, this.wipe * 3 - (i % 3))));
      if (this.burn) zone.lerp(new Color(1.35, 1.18, 0.92), Math.min(1, this.burn * this.burn));
      zone.r *= gain * warm[0];
      zone.g *= gain * warm[1];
      zone.b *= gain * warm[2];
    });
    light
      .color('uLamp')
      .setRGB(1, 0.7, 0.4)
      .multiplyScalar(this.glow * 3.1);
    light
      .color('uLeak')
      .setRGB(1, 0.62, 0.28)
      .multiplyScalar(lamp * 3.4);
    light.color('uMoon').setRGB(0.1, 0.17, 0.34).multiplyScalar(0.42);

    this.look.x = ease(this.look.x, this.still ? 0 : this.pointer.x, 2.2, dt);
    this.look.y = ease(this.look.y, this.still ? 0 : this.pointer.y, 2.2, dt);
    this.place();

    this.hand.update(dt, light.rect().z / light.rect().w);
    light.set('uHandOn', 1);
    this.furs.cat.set(
      'uBreath',
      this.still ? 0 : Math.sin(this.time * 1.5) * 0.5 + 0.5 * Math.sin(this.time * 1.5) ** 3,
    );
    this.twitch *= Math.exp(-dt * 5);
    this.furs.cat.set('uTwitch', this.twitch * Math.sin(this.twitch * 26));
    this.tray.turn = cycle.turn;
    this.tray.drop = cycle.drop;
    this.tray.load(cycle.index);
    this.tray.update(dt);

    const pixel = this.renderer.domElement.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const inside = shot.gate ?? false;
    this.beam.tune('uPixel', pixel);
    this.beam.tune('uFocal', shot.focal);
    this.beam.tune('uAperture', shot.aperture);
    this.beam.tune('uCalm', this.still ? 0 : 1);
    if (inside) this.gate.set(cycle.drop, cycle.settle * Math.sin(this.time * 90));
    this.beam.lens.visible = camera.position.z < 0.9;
    this.renderer.setRenderTarget(post.scene);
    this.renderer.render(inside ? this.gate.scene : this.room, camera);
    if (inside) {
      this.renderer.setRenderTarget(post.air);
      this.renderer.clear();
    } else {
      this.beam.air.set('uSeed', this.still ? 0 : (this.time * 7.31) % 1);
      this.beam.air.set('uAir', 0.03 - 0.018 * this.glow);
      this.beam.render(this.renderer, camera, post.scene.depthTexture, post.air);
    }
    post.set('uFocal', shot.focal);
    post.set('uAperture', shot.aperture);
    post.set('uPixel', pixel);
    post.set('uTime', this.still ? 0 : this.time);
    post.set('uExposure', shot.exposure ?? 1);
    post.set('uFade', this.fade);
    post.render(this.renderer, camera);
  }

  private place(): void {
    const { camera, shot } = this;
    const [w, h] = this.size;
    const aspect = w / h;
    const reference = this.upright ? 0.462 : 1.6;
    const half = Math.tan((shot.fov * Math.PI) / 360);
    // A narrower frame keeps the width of the shot, a wider one keeps the height.
    const tan = aspect < reference ? (half * reference) / aspect : half;
    camera.fov = (Math.atan(tan) * 360) / Math.PI;
    camera.aspect = aspect;
    const p = this.still ? 0 : this.progress;
    const sway = this.still ? 0 : Math.sin(this.time * 0.37) * 0.004;
    const reach = shot.gate ? 0.004 : 0.05;
    const eye = new Vector3(...shot.eye).addScaledVector(new Vector3(...shot.push), p);
    const at = new Vector3(...shot.at);
    const side = new Vector3()
      .subVectors(at, eye)
      .cross(new Vector3(0, 1, 0))
      .normalize();
    const drift = shot.gate ? sway * 0.05 : sway;
    eye.addScaledVector(side, this.look.x * reach + drift);
    eye.y += this.look.y * reach * 0.6 + drift * 0.7;
    camera.near = shot.gate ? 0.004 : 0.03;
    camera.far = shot.gate ? 2 : 14;
    camera.position.copy(eye);
    camera.up.set(0, 1, 0);
    camera.lookAt(at);
    camera.updateProjectionMatrix();
    const e = camera.projectionMatrix.elements;
    e[8] = (e[8] ?? 0) - shot.shift[0];
    e[9] = (e[9] ?? 0) - shot.shift[1];
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  /** Corners of the picture in CSS pixels, for words that belong on the screen. */
  corner(u: number, v: number): [number, number] {
    const r = this.light.rect();
    const p = new Vector3(r.x + (u * 2 - 1) * r.z, r.y + (v * 2 - 1) * r.w, -2.55).project(
      this.camera,
    );
    return [((p.x + 1) / 2) * this.size[0], ((1 - p.y) / 2) * this.size[1]];
  }

  get memory(): { targets: number; textures: number; geometries: number } {
    return { targets: this.post.bytes, ...this.renderer.info.memory };
  }

  dispose(): void {
    this.slides.dispose();
    this.hand.dispose();
    this.tray.dispose();
    this.gate.dispose();
    this.screen.dispose();
    this.beam.dispose();
    this.post.dispose();
    this.furs.cat.dispose();
    this.furs.rug.dispose();
    this.room.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mesh = o as Mesh;
      mesh.geometry.dispose();
      for (const m of [mesh.material].flat()) m.dispose();
    });
    this.renderer.dispose();
  }
}
