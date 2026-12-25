import {
  Color,
  LinearMipmapLinearFilter,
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
import { picture } from './bitmap';
import { carry } from './carry';
import { Fur } from './fur';
import { Gate } from './gate';
import { Hand } from './hand';
import { Light } from './light';
import { type Part, type Peaks, unpack } from './pack';
import { Place } from './place';
import { isPlace } from './places';
import { Post, type Quality } from './post';
import { Screen } from './screen';
import { Prints } from './prints';
import { type Shot, type ShotName, TALL, WIDE } from './shots';
import { type Slide, SlideBox } from './slides';
import { type Atlas, type Maps, surface } from './surface';
import { mountGeometry, mountPrint } from './mount';
import { type Label, Tray } from './tray';
import { Glide, smooth, View } from './view';

const RECT = { wide: [0, 1.42, 1.05, 0.7], tall: [0, 1.4, 0.55, 0.825] } as const;
/** Light per unit of picture: the bake used 10 W lamps, 6.5 W/sr/m2 each; the rest is the eye getting used to the dark. */
const ADAPTED = 6.6 / 6.5;

/** Near and far, metres: inside the projector, in the room, out in the open. */
const RANGE = { gate: [0.004, 2], room: [0.03, 14], place: [0.1, 900] } as const;

const ramp = (x: number, a: number, b: number): number => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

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
  private readonly rug: Fur;
  private readonly prints: Prints;
  private readonly look = { x: 0, y: 0 };
  private readonly pointer = { x: 0, y: 0 };
  private readonly aim = new Raycaster();
  private readonly wall = new Plane(new Vector3(0, 0, 1), 2.55);
  private readonly view = new View();
  private readonly menu = new Glide();
  /** How near the drum we are standing: for the fan, and whenever it is wound on by hand. */
  private readonly near = new Glide();
  private readonly burnt = new Color(1.35, 1.18, 0.92);
  private readonly warmth: [number, number, number] = [1, 1, 1];
  private readonly hit = new Vector3();
  private readonly tip = new Vector2();
  /** How much more than the shot is seen, in both directions. */
  margin = 1;
  /** The drum has been asked to show what is in it. */
  open = false;
  /** A foot comes down on something. */
  footfall: ((ground: 'wood' | 'grass' | 'snow') => void) | null = null;
  private steps = 0;
  /** Where the page wants us: 0 in the room, 1 all the way inside the slide. */
  wish = 0;
  private readonly depth = new Glide();
  private place: Place | null = null;
  private readonly places = new Map<string, Promise<Place | null>>();
  private indoors = false;
  private readonly lens = { pixel: 1, focal: 1, aperture: 0 };
  private shot: Shot = WIDE.title;
  private name: ShotName = 'title';
  private slide: Slide | null = null;
  private upright = false;
  private time = 0;
  private part = 1;
  /** Sharpness the machine can afford, 0.6..1; the picture drifts towards it, never jumps. */
  sharp = 1;
  private size: [number, number] = [2, 2];
  /** How far through its section the page is, 0..1. */
  progress = 0;

  private constructor(
    private readonly renderer: WebGLRenderer,
    private readonly root: string,
    private readonly quality: Quality,
    parts: Part[],
    peaks: Peaks,
    maps: Maps,
    lights: Record<string, Texture>,
    labels: readonly Label[],
    tray: ConstructorParameters<typeof Tray>[1],
    prints: ConstructorParameters<typeof Tray>[2],
    photos: readonly Texture[],
  ) {
    this.slides = new SlideBox(renderer);
    const atlas = (name: 'room' | 'near'): Atlas => {
      const get = (k: string): Texture => lights[`${name}-${k}`] ?? new Texture();
      const peak = (k: string): Vector3 => new Vector3(...(peaks[`${name}-${k}`] ?? [1, 1, 1]));
      return { a: get('a'), b: get('b'), c: get('c'), peaks: [peak('a'), peak('b'), peak('c')] };
    };
    const atlases = { room: atlas('room'), near: atlas('near') };
    let rug: Fur | null = null;
    for (const part of parts) {
      const own = atlases[part.atlas];
      let mesh: Mesh;
      if (part.material === 'rug') {
        rug = new Fur(part.geometry, part.uv, Math.round(quality.shells * 0.6), this.light, own);
        mesh = rug.mesh;
      } else {
        mesh = new Mesh(part.geometry, surface(part.material, part.uv, this.light, own, maps));
      }
      mesh.scale.setScalar(part.size);
      mesh.position.set(...part.lo);
      this.room.add(mesh);
    }
    if (!rug) throw new Error('room.bin is missing the rug');
    this.rug = rug;
    const hand = this.light.uniforms['uHand'];
    if (hand) hand.value = this.hand.texture;
    this.screen = new Screen(this.light);
    this.beam = new Beam(this.light, quality.steps, quality.motes);
    this.tray = new Tray(this.light, tray, prints);
    this.gate = new Gate(this.light, labels[4] ?? { number: '5', stamp: '', note: '' });
    this.prints = new Prints(this.light, photos);
    this.room.add(
      this.prints.group,
      this.screen.group,
      this.beam.dust,
      this.beam.lens,
      this.tray.group,
    );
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
    // Asking the driver what it thinks of a shader stops everything until it has finished thinking.
    renderer.debug.checkShaderErrors = import.meta.env.DEV;
    renderer.setPixelRatio(1);
    renderer.setClearColor(new Color(0.0015, 0.0016, 0.0022));
    const loader = new TextureLoader();
    // A phone gets the same light at half the size: it is smooth, nobody will miss it.
    const paint = `${root}room/${small ? 'small/' : ''}`;
    const tile = async (name: string, colour: boolean): Promise<Texture> => {
      const t = await picture(`${paint}tex-${name}.webp`);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.minFilter = LinearMipmapLinearFilter;
      t.anisotropy = small ? 4 : 8;
      if (colour) t.colorSpace = SRGBColorSpace;
      return carry(renderer, t, 4);
    };
    const lightmap = async (name: string): Promise<Texture> => {
      // glTF counts V from the top, so nothing is turned over.
      const t = await picture(`${paint}lm-${name}.webp`, false);
      t.generateMipmaps = false;
      t.minFilter = t.magFilter;
      return carry(renderer, t, 4);
    };
    const names = ['room-a', 'room-b', 'room-c', 'near-a', 'near-b', 'near-c'];
    // What hangs on the wall was taken by the same person, a second late.
    const photos = Promise.all(
      ['snow', 'dive', 'cat'].map((n) => loader.loadAsync(`${root}slides/small/${n}.webp`)),
    );
    const [prints, pack, parquet, paper, wood, cloth, ...lights] = await Promise.all([
      photos,
      unpack(`${root}room/room.bin`),
      tile('parquet', true),
      tile('paper', true),
      tile('wood', true),
      tile('cloth', false),
      ...names.map(lightmap),
    ]);
    // One big heap of small things is a stumble; the same things one after another are nothing.
    const pause = (): Promise<void> => new Promise((ok) => setTimeout(ok, 8));
    await pause();
    const mount = mountGeometry();
    const written: ReturnType<typeof mountPrint>[] = [];
    for (const label of labels) {
      await pause();
      const print = mountPrint(label.number, label.stamp, label.note, 256);
      renderer.initTexture(print);
      written.push(print);
    }
    await pause();
    return new Stage(
      renderer,
      root,
      quality,
      pack.parts,
      pack.light,
      { parquet, paper, wood, cloth },
      Object.fromEntries(names.map((n, i) => [n, lights[i] ?? new Texture()])),
      labels,
      mount,
      written,
      prints,
    );
  }

  /**
   * Everything slow happens here, in the dark, while the page is still showing words: shaders are built,
   * then the furniture is carried into the graphics card a few pieces a frame.
   */
  async warm(cycle: Cycle): Promise<void> {
    const { renderer, room, gate, camera, post } = this;
    const frame = () => new Promise((ok) => setTimeout(ok, 12));
    // Programs are kept per output format, so they are built for the target they will be drawn into.
    renderer.setRenderTarget(null);
    const last = post.last.compile(renderer);
    renderer.setRenderTarget(post.scene);
    await Promise.all([
      last,
      renderer.compileAsync(room, camera, room),
      renderer.compileAsync(gate.scene, camera, gate.scene),
      ...post.passes.concat(this.beam.air).map((p) => p.compile(renderer)),
    ]);
    const heavy = room.children
      .filter((o) => o instanceof Mesh)
      .map((mesh) => ({ mesh, culled: mesh.frustumCulled }));
    for (const { mesh } of heavy) {
      mesh.visible = mesh.frustumCulled = false;
      mesh.updateMatrixWorld();
    }
    for (let i = 0; i < heavy.length; i += 3) {
      const few = heavy.slice(i, i + 3);
      for (const { mesh } of few) mesh.visible = true;
      renderer.setRenderTarget(post.scene);
      renderer.render(room, camera);
      for (const { mesh } of few) mesh.visible = false;
      await frame();
    }
    for (const { mesh, culled } of heavy) {
      mesh.visible = true;
      mesh.frustumCulled = culled;
      // The furniture never moves again.
      if (mesh !== this.beam.lens) mesh.matrixAutoUpdate = false;
    }
    const name = this.name;
    for (const n of ['tent', name] as const) {
      this.cut(n);
      this.frame(0, cycle);
      await frame();
    }
  }

  /** Small pictures for the fan go to the card now, not when the fan opens. */
  thumb(i: number, texture: Texture): void {
    this.renderer.initTexture(texture);
    this.tray.thumb(i, texture);
  }

  /** New captions after a change of language. One mount a frame, except the one everybody is looking at. */
  relabel(labels: readonly Label[]): void {
    const inside = labels[4];
    if (inside) this.gate.relabel(inside);
    this.captions = [...labels.entries()];
  }
  private captions: [number, Label][] = [];

  get width(): number {
    return this.size[0];
  }

  get height(): number {
    return this.size[1];
  }

  resize(w: number, h: number): boolean {
    const upright = w / h < 0.85;
    const turned = upright !== this.upright;
    this.upright = this.slides.upright = upright;
    this.size = [w, h];
    this.light.rect().fromArray(upright ? RECT.tall : RECT.wide);
    if (turned) this.forget([]);
    if (turned) this.screen.resize();
    this.tray.face((upright ? TALL : WIDE).menu);
    this.applySize();
    this.cut(this.name);
    return turned;
  }

  private applySize(): void {
    const [w, h] = this.size;
    const ratio = Math.min(devicePixelRatio, this.quality.ratio);
    const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
    this.renderer.setSize(pw, ph, false);
    this.post.resize(pw, ph, this.quality.samples);
    this.post.part = this.part;
  }

  /** Move the camera. Only ever done in the dark. */
  cut(name: ShotName): void {
    this.name = name;
    this.shot = (this.upright ? TALL : WIDE)[name];
  }

  /** The next slide has dropped: whatever we were standing in is gone with the light. */
  enter(name: string, focal: number): void {
    if (this.place) this.room.remove(this.place.scene);
    this.place = null;
    this.indoors = false;
    this.depth.stop(0);
    if (!isPlace(name)) return;
    void this.fetch(name)?.then((place) => {
      if (!place || this.name !== name) return;
      const wide = this.upright ? 4 / 9 : 1;
      place.settle([Math.min(1 - wide, Math.max(0, focal - wide / 2)), wide]);
      this.place = place;
      this.room.add(place.scene);
      // Coming back from the slide after it, one is still where one was: inside.
      if (this.wish > 0.9 && !this.still) this.depth.stop(1);
    });
  }

  /** Carried in while the visitor looks at something else, a picture at a time. */
  fetch(name: string): Promise<Place | null> | null {
    if (!isPlace(name) || this.still) return null;
    const known = this.places.get(name);
    if (known) return known;
    const { renderer, room, camera, post, light } = this;
    const small = this.quality.ratio > 1.6;
    const coming = Place.open(name, this.root, light, this.upright, small, renderer)
      .then(async (place) => {
        renderer.setRenderTarget(post.scene);
        await renderer.compileAsync(place.scene, camera, room);
        await place.rehearse(renderer, camera);
        return place;
      })
      .catch((e: unknown) => {
        // The slide stays a picture on the wall; everything else goes on.
        console.warn(`No way into ${name}:`, e);
        return null;
      });
    this.places.set(name, coming);
    return coming;
  }

  /** Only the places next to this slide stay in the card's memory. */
  forget(near: readonly string[]): void {
    for (const [name, place] of this.places) {
      if (near.includes(name)) continue;
      this.places.delete(name);
      void place.then((p) => {
        if (p === this.place) {
          if (p) this.room.remove(p.scene);
          this.place = null;
          this.depth.stop(0);
        }
        p?.dispose();
      });
    }
  }

  /** How far into the slide we are, 0..1. */
  get inside(): number {
    return this.depth.value;
  }

  /** The gate is a place of its own; the moment the magazine opens we are out of it. */
  private get gated(): boolean {
    return (this.shot.gate ?? false) && this.near.value === 0;
  }

  get moving(): boolean {
    return (
      this.menu.value !== (this.open ? 1 : 0) ||
      this.near.value !== (this.open ? 1 : 0) ||
      this.captions.length > 0 ||
      this.depth.value > 0 ||
      (this.wish > 0 && !!this.place)
    );
  }

  /** Which slide of the fan is under the pointer, -1 for none. */
  under(x: number, y: number): number {
    if (this.menu.value < 0.6) return -1;
    this.aim.setFromCamera(this.tip.set(x, y), this.camera);
    return this.tray.hit(this.aim);
  }

  show(slide: Slide): void {
    this.slide = slide;
    const slot = this.light.uniforms['uSlide'];
    if (slot) slot.value = slide.texture;
    this.light.crop().fromArray(slide.crop);
    this.screen.set('uAged', slide.faded ? 1 : 0);
  }

  /** True over the picture, once the place behind it has been fetched. */
  door(x: number, y: number): boolean {
    if (!this.place || this.still || this.wish > 0 || this.open) return false;
    this.aim.setFromCamera(this.tip.set(x, y), this.camera);
    const hit = this.aim.ray.intersectPlane(this.wall, this.hit);
    const r = this.light.rect();
    return !!hit && Math.abs(hit.x - r.x) < r.z && Math.abs(hit.y - r.y) < r.w;
  }

  /** Taking over from a photograph: the lamp and the magazine are the way they are in it. */
  arrive(bulb: number, open: boolean): void {
    this.bulb = this.glow = bulb;
    this.open = open;
    this.near.stop(open ? 1 : 0);
    this.menu.stop(open ? 1 : 0);
  }

  /** Pointer in -1..1. The hand follows it down the beam. */
  point(x: number, y: number, hand: boolean): void {
    this.pointer.x = x;
    this.pointer.y = y;
    this.hand.visible = hand;
    if (!hand) return;
    this.aim.setFromCamera(this.tip.set(x, y), this.camera);
    const hit = this.aim.ray.intersectPlane(this.wall, this.hit);
    const r = this.light.rect();
    if (hit) this.hand.move((hit.x - r.x) / r.z / 2 + 0.5, (hit.y - r.y) / r.w / 2 + 0.5);
    else this.hand.move(0.5 - x * 0.5, y * 0.5 + 0.5);
  }

  /**
   * The last slide of the evening: this room, tonight, from the hall, with the slide before it still on the wall.
   * Taken in the dark between two slides, and painted over before the browser shows a frame.
   */
  photograph(cycle: Cycle): HTMLCanvasElement | null {
    // Somebody has opened the page on its last slide: there has been no evening yet.
    if (!this.slide) return null;
    const { shot, place, glow, progress } = this;
    const [near, fan] = [this.near.value, this.menu.value];
    this.near.stop(0);
    this.menu.stop(0);
    if (place) place.scene.visible = false;
    this.place = null;
    this.indoors = false;
    this.glow = 0;
    this.progress = 0.8;
    this.shot = (this.upright ? TALL : WIDE).cat;
    const posed = Object.assign(Object.create(cycle) as Cycle, {
      shutter: 1,
      drop: 1,
      focus: 0,
      settle: 0,
      over: 0,
    });
    this.frame(0, posed);
    const from = this.renderer.domElement;
    const to = document.createElement('canvas');
    [to.width, to.height] = this.upright ? [720, 1080] : [1080, 720];
    const k = Math.max(to.width / from.width, to.height / from.height) * 1.12;
    const [w, h] = [from.width * k, from.height * k];
    to.getContext('2d')?.drawImage(from, (to.width - w) / 2, (to.height - h) / 2, w, h);
    Object.assign(this, { shot, place, glow, progress });
    this.near.stop(near);
    this.menu.stop(fan);
    return to;
  }

  frame(dt: number, cycle: Cycle): void {
    this.time += dt;
    const { light, screen, post, camera, view } = this;
    if (dt > 0) this.approach(cycle, dt);
    // The magazine opens from the room, so whoever is inside a slide is brought back out of it first.
    const wish = this.place && !this.open && !cycle.jammed ? this.place.rest(this.wish) : 0;
    if (this.depth.value < wish || cycle.steady)
      this.depth.step(wish, wish ? 1.4 * (this.place?.pace ?? 1) : 2.6, dt);
    const lamp = this.lamp;
    this.glow = this.still ? this.bulb : ease(this.glow, this.bulb, this.bulb ? 13 : 8, dt);
    // Filament colour follows its heat.
    const warm = this.warmth;
    warm[1] = 0.66 + 0.29 * lamp;
    warm[2] = 0.3 + 0.56 * lamp;
    light.set('uTime', this.time);
    light.set('uShutter', cycle.shutter * lamp ** 1.6);
    light.set('uDrop', (1 - cycle.drop) * 0.9);
    light.set('uTeeth', cycle.turn);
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
      if (this.burn) zone.lerp(this.burnt, Math.min(1, this.burn * this.burn));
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
      // With the shutter closed all of the light goes round inside the housing and out of its slots.
      .multiplyScalar(lamp * (3.4 + 8 * (1 - cycle.shutter)));
    light.color('uMoon').setRGB(0.1, 0.17, 0.34).multiplyScalar(0.42);

    this.look.x = ease(this.look.x, this.still ? 0 : this.pointer.x, 2.2, dt);
    this.look.y = ease(this.look.y, this.still ? 0 : this.pointer.y, 2.2, dt);
    this.stand();

    this.hand.update(dt, light.rect().z / light.rect().w);
    light.set('uHandOn', 1);
    this.tray.turn = cycle.turn;
    this.tray.drop = cycle.drop;
    this.tray.loaded = cycle.index;
    this.tray.over = cycle.over;
    this.prints.turn = -cycle.turn * (Math.PI / 40);
    this.tray.fan = this.menu.value;
    const caption = this.captions.shift();
    if (caption) this.tray.relabel(...caption);
    this.tray.update(dt);

    if (this.part !== this.sharp) {
      this.part =
        Math.abs(this.part - this.sharp) < 0.003
          ? this.sharp
          : ease(this.part, this.sharp, 2.5, dt);
      post.part = this.part;
      this.beam.air.set('uPart', this.part);
    }
    const pixel = this.renderer.domElement.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const inside = this.gated;
    this.beam.tune('uPixel', pixel * this.part);
    this.beam.tune('uFocal', view.focal);
    this.beam.tune('uAperture', view.aperture);
    this.beam.tune('uCalm', this.still ? 0 : 1);
    if (inside) this.gate.set(cycle.drop, cycle.settle * Math.sin(this.time * 90), cycle.over);
    this.beam.lens.visible = camera.position.z < 0.9;
    const { place } = this;
    const deep = this.depth.value;
    if (place) {
      place.scene.visible = deep > 0.002;
      // From the photographer's place the picture fills the view; past it there is no wall to be seen.
      const was = this.indoors;
      this.indoors = deep > 0.42 || (deep > 0.3 && place.covers(camera));
      // The room ends five metres away and the sky does not: the camera has to know which one it is in, now.
      if (was !== this.indoors) this.stand();
      this.lens.pixel = pixel * this.part;
      this.lens.focal = view.focal;
      this.lens.aperture = view.aperture;
      place.update(dt, ramp(deep, 0.03, 0.4), this.indoors, warm, this.lens);
    }
    const indoors = this.indoors && !!place;
    this.renderer.setRenderTarget(post.scene);
    this.renderer.render(
      inside ? this.gate.scene : indoors && place ? place.scene : this.room,
      camera,
    );
    if (inside || indoors) {
      this.renderer.setRenderTarget(post.air);
      this.renderer.clear();
    } else {
      this.beam.air.set('uSeed', this.still ? 0 : (this.time * 7.31) % 1);
      this.beam.air.set('uAir', (0.03 - 0.018 * this.glow) * view.air);
      this.beam.render(this.renderer, camera, post.scene.depthTexture, post.air);
    }
    post.set('uFocal', view.focal);
    post.set('uAperture', view.aperture);
    post.set('uPixel', pixel);
    post.set('uTime', this.still ? 0 : this.time);
    post.set('uExposure', view.exposure);
    post.set('uFade', this.fade);
    post.render(this.renderer, camera);
  }

  /**
   * The menu is the drum seen from close by. A slide picked there, or one that is many teeth away, is wound to
   * while we look at the drum; then the light comes back and we are in front of the picture. A cut, not a flight.
   */
  private approach(cycle: Cycle, dt: number): void {
    const { menu, near, open, still } = this;
    const goal = open ? 1 : 0;
    const rate = still ? 1000 : open ? 10 : 14;
    menu.step(goal, rate, dt);
    if (!still && cycle.dark && (cycle.far || near.value > 0.5)) {
      near.stop(1);
      this.wound = true;
    } else if (this.wound && !cycle.dark) {
      this.wound = false;
      if (!open) near.stop(0);
    } else if (still || open || !cycle.rising || near.value < 0.5) near.step(goal, rate, dt);
  }
  private wound = false;

  private stand(): void {
    const { shot, view, light } = this;
    const table = this.upright ? TALL : WIDE;
    const inside = this.gated;
    const m = this.near.value;
    view.set(shot.gate && !inside ? table.exit : shot, this.still ? 0 : this.progress);
    if (m > 0) view.towards(table.menu, smooth(m), 0.16);
    const [w, h] = this.size;
    const aspect = w / h;
    let reference = this.upright ? 0.462 : 1.6;
    let reach = inside ? 0.004 : 0.05 - 0.035 * m;
    const { place } = this;
    const deep = this.depth.value;
    if (place && deep > 0) {
      const k = smooth(deep / 0.42);
      const on = Math.max(0, (deep - 0.36) / 0.64);
      const to = place.walk(on);
      if (place.steps !== this.steps && this.depth.value < 1) this.footfall?.(place.ground);
      this.steps = place.steps;
      const r = light.rect();
      // In front of the wall the eye rests on the cloth; behind it, on whatever stands there.
      if (!this.indoors) to.focal = Math.abs(to.eye.z + 2.55);
      to.aperture *= ramp(deep, 0.44, 0.6);
      const tan = place.tan * Math.min(1, r.z / r.w / aspect) * 0.965;
      view.step(to, tan, k);
      reference += (aspect - reference) * k;
      const there = ramp(deep, 0.4, 0.8);
      reach += (0.3 - reach) * there;
      // Out there one looks round, and does not only shift from foot to foot.
      view.turn(this.look.x * 0.08 * there, this.look.y * 0.05 * there);
    }
    const sway = this.still ? 0 : Math.sin(this.time * 0.37) * (inside ? 0.0002 : 0.004);
    // Close to the drum the same nod of the head must not become a lurch.
    view.lean(this.look.x * reach + sway, this.look.y * reach * 0.6 + sway * 0.7);
    view.apply(
      this.camera,
      aspect,
      reference,
      inside ? RANGE.gate : this.indoors ? RANGE.place : RANGE.room,
      this.margin,
    );
  }

  /** Milliseconds one picture takes, with nobody watching. Reading a point back makes the card finish it. */
  cost(cycle: Cycle): number {
    const from = performance.now();
    this.frame(0, cycle);
    const gl = this.renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return performance.now() - from;
  }

  get memory(): { targets: number; textures: number; geometries: number } {
    return { targets: this.post.bytes, ...this.renderer.info.memory };
  }

  dispose(): void {
    this.forget([]);
    this.slides.dispose();
    this.hand.dispose();
    this.tray.dispose();
    this.gate.dispose();
    this.screen.dispose();
    this.beam.dispose();
    this.post.dispose();
    this.rug.dispose();
    this.prints.dispose();
    this.room.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const mesh = o as Mesh;
      mesh.geometry.dispose();
      for (const m of [mesh.material].flat()) m.dispose();
    });
    this.renderer.dispose();
  }
}
