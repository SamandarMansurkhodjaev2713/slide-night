import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  GLSL3,
  LinearMipmapLinearFilter,
  Mesh,
  type PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { picture } from './bitmap';
import { BEAM, LIGHT } from './glsl';
import type { Light } from './light';
import { type PlaceName, PLACES, type Place as Plan } from './places';
import { bring } from './bring';

/** What art/layers.py writes next to the pictures: how each layer lies in the frame and how far away it is. */
interface Manifest {
  /** Half the height of the frame at one metre, and the camera's own axes for "up". */
  readonly tan: number;
  readonly up: readonly [number, number, number];
  readonly layers: readonly {
    readonly name: string;
    /** In film coordinates; the layers reach past the frame, so this may leave 0..1. */
    readonly box: readonly [number, number, number, number];
    readonly grid: readonly [number, number];
    readonly offset: number;
    readonly range: readonly [number, number];
  }[];
}

const VERTEX = /* glsl */ `
uniform vec3 uSeat; uniform vec2 uTan; uniform float uNear, uDeep, uTime, uSway, uInside; uniform vec4 uBox; uniform vec4 uGrid;
in float inverse;
out vec2 vF, vT; out vec3 vQ, vP; out float vFold;
void main() {
  int across = int(uGrid.x); vec2 cell = vec2(gl_VertexID % across, gl_VertexID / across) / (uGrid.xy - 1.);
  float near = mix(uGrid.z, uGrid.w, inverse); vT = cell; vF = uBox.xy + cell * uBox.zw;
  vec3 ray = vec3((vF * 2. - 1.) * uTan, -1.);
  // Every point slides along its own ray, from the cloth of the screen to where it really stood.
  // Seen from the photographer's place nothing moves; one step aside and the slide has a depth.
  vQ = ray / max(mix(uNear, near, uDeep), 1e-4); vFold = 0.;
#ifdef CLOTH
  float hang = smoothstep(1., .1, cell.y), x = vQ.x;
  float w = sin(x * 2.3 - uTime * 1.55) + .5 * sin(x * 4.9 - uTime * 2.7 + cell.y * 2.) + .32 * sin(x * 1.1 + uTime * .7);
  float s = 2.3 * cos(x * 2.3 - uTime * 1.55) + 2.45 * cos(x * 4.9 - uTime * 2.7 + cell.y * 2.);
  float a = uSway * hang * uDeep * (.75 + .25 * sin(uTime * .43));
  vQ.z += w * a; vQ.x += .25 * w * a; vFold = s * a;
#endif
  vP = uSeat + vQ; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
#ifdef GLOW
  // Light lies on things. It must never slip behind them.
  gl_Position.z -= .012 * gl_Position.w;
#endif
#ifdef NEAR
  // The same wall, photographed from closer: it covers its coarser self.
  gl_Position.z -= .004 * gl_Position.w;
#endif
  // The room ends at its walls, the sky does not: seen from the room it must not be cut off with them.
  if (uInside < .5) gl_Position.z = clamp(gl_Position.z, -.999 * gl_Position.w, .999 * gl_Position.w);
}`;

const FRAGMENT = /* glsl */ `
${LIGHT}
${BEAM}
uniform highp mat4 projectionMatrix;
uniform sampler2D uMap; uniform float uInside, uDeep, uStep, uSway, uGlow, uGuest; uniform vec4 uWindow; uniform vec3 uWarm;
in vec2 vF, vT; in vec3 vQ, vP; in float vFold;
out vec4 frag;
#ifdef SHADE
uniform sampler2D uShade; uniform vec4 uShadeBox; uniform vec2 uPose;
float pose(vec2 q, float i) { i = mod(i, 8.); return texture(uShade, (vec2(mod(i, 4.), 1. - floor(i / 4.)) + clamp(q, .004, .996)) / vec2(4., 2.)).r; }
#endif
void main() {
  vec2 t = vT; vec4 wall = vec4(0);
  if (uInside < .5) {
    // Still in the room: the place is only what can be seen of it through the picture on the cloth.
    vec3 d = vP - cameraPosition; vec3 q = cameraPosition + d * ((uWall - cameraPosition.z) / d.z);
    wall.xy = (q.xy - uRect.xy) / uRect.zw * .5 + .5; vec2 e = abs(wall.xy - .5); if (max(e.x, e.y) > .5) discard;
    vec4 c = projectionMatrix * viewMatrix * vec4(q, 1.); gl_FragDepth = c.z / c.w * .5 + .5 - uStep;
  } else gl_FragDepth = gl_FragCoord.z;
#ifdef WATER
  // Rendered water, set moving: the reflections are pushed about by waves that lie on the lake, not on the picture.
  float far = -vQ.z; vec2 g = vec2(vQ.x, vQ.z); float k = 1. / (1. + far * .10);
  vec2 n = vec2(noise(g * vec2(.9, 2.6) + vec2(uTime * .16, uTime * .52)) - .5, noise(g * vec2(1.3, 3.4) + vec2(-uTime * .21, uTime * .63) + 9.) - .5)
         + .5 * vec2(noise(g * vec2(2.9, 7.) + vec2(uTime * .4, uTime * .9)) - .5, noise(g * vec2(3.1, 8.3) - vec2(uTime * .33, -uTime) + 4.) - .5);
  t += n * vec2(.010, .020) * uDeep * k * (.35 + smoothstep(0., .22, 1. - vT.y));
#endif
#ifdef BRANCH
  t.x += uSway * uDeep * sin(uTime * .9 + vF.x * 9.) * vT.y * vT.y;
#endif
#ifdef GRASS
  t.x += uSway * uDeep * (sin(uTime * 1.7 + vF.x * 26.) + .6 * sin(uTime * 2.9 + vF.x * 61.)) * vT.y * vT.y;
#endif
  vec4 s = texture(uMap, t); vec3 c = s.rgb; float a = s.a;
  if (a < .004) discard;
#ifdef WATER
  float lit = smoothstep(.35, 1., dot(c, vec3(.3, .59, .11)));
  float spark = pow(noise(g * vec2(7., 19.) + vec2(uTime * .7, uTime * 2.1)) * noise(g * vec2(11., 23.) - vec2(uTime * .9, -uTime * 1.6) + 5.), 3.);
  c *= 1. + uDeep * lit * (spark * 26. - .25);
#endif
#ifdef CLOTH
  // A fold turned to the sun lets more of it through.
  c *= 1. + vFold * .55;
#endif
#ifdef SHADE
  vec2 q = (vF - uShadeBox.xy) / uShadeBox.zw; q.x += vFold * .012;
  if (all(greaterThan(q, vec2(0))) && all(lessThan(q, vec2(1)))) {
    float m = mix(pose(q, uPose.x), pose(q, uPose.x + 1.), uPose.y);
    c *= mix(vec3(1), vec3(.36, .37, .43), smoothstep(.42, .58, m) * a);
  }
#endif
#ifdef GLOW
  c *= uGlow;
#endif
#ifdef NEAR
  // The same stove, already in the picture: only what it lights may flicker.
  float lit = smoothstep(.08, .5, c.r - c.b); c *= mix(1., uGlow, lit);
  // Somebody goes past between the lamp and the curtain.
  vec2 g = (vF - uWindow.xy) / uWindow.zw;
  if (uGuest > -1. && all(greaterThan(g, vec2(-.02))) && all(lessThan(g, vec2(1.02)))) {
    vec2 b = vec2((g.x - uGuest) * uWindow.z / uWindow.w * 1.5, g.y);
    float head = length((b - vec2(.015, .67)) * vec2(1.2, 1.)) - .15, neck = max(abs(b.x) - .06, abs(b.y - .48) - .1);
    float body = length(vec2(b.x, max(b.y - .235, 0.)) * vec2(1., 1.1)) - .27;
    float there = smoothstep(.045, -.035, min(min(head, neck), body)) * max(lit, smoothstep(.5, .8, c.r));
    c *= mix(vec3(1), vec3(.30, .24, .22), there);
  }
#endif
  if (uInside < .5) {
    vec2 m = wall.xy - .5; float weave = .955 + .06 * noise(vP.xy * 0. + wall.xy * uRect.zw * 1400.) + .02;
    c *= (1.08 - .62 * dot(m, m)) * weave * hand(wall.xy, 1.2);
  }
  if (a < .004) discard;
  frag = vec4(c * uWarm * uShutter * uGain, a);
}`;

/** Snow, midges, seeds: whatever hangs in that particular air. */
const AIR_VERTEX = /* glsl */ `
in vec4 seed;
uniform vec3 uSeat, uLow, uSize, uDrift; uniform float uTime, uPixel, uFocal, uAperture, uDeep, uBig, uCurl;
out float vA, vSoft;
void main() {
  vec3 q = fract(seed.xyz + uDrift * uTime * (.7 + .6 * seed.w) / uSize);
  vec3 P = uLow + q * uSize;
  P.x += uCurl * sin(uTime * (.6 + seed.w) + seed.y * 40.); P.z += uCurl * cos(uTime * (.5 + seed.w * .8) + seed.x * 50.);
  vec4 e = viewMatrix * vec4(uSeat + P, 1.); float z = -e.z; gl_Position = projectionMatrix * e;
  float size = uBig * (.45 + 1.1 * seed.w * seed.w) * uPixel / max(z, .05), coc = uAperture * abs(z - uFocal) / max(z, .05) * uPixel, px = max(size, 1.3) + min(coc, 30.);
  vec3 k = smoothstep(vec3(0), vec3(.12), q) * smoothstep(vec3(1), vec3(.88), q);
  vA = uDeep * k.x * k.y * k.z * (size * size) / (px * px) * smoothstep(.12, .5, z); vSoft = clamp(coc / px, 0., 1.);
  gl_PointSize = z > .06 ? px : 0.;
}`;
const AIR_FRAGMENT = /* glsl */ `
uniform vec3 uTint; uniform float uShutter; in float vA, vSoft; out vec4 frag;
void main() { float r = length(gl_PointCoord - .5) * 2.; frag = vec4(uTint * uShutter * min(vA, 1.) * mix(exp(-r * r * 2.6), smoothstep(1., .8, r) * (.8 + .4 * r), vSoft), 1.); }`;

const breathe = (): Promise<void> => new Promise((ok) => setTimeout(ok, 24));

const lattices = new Map<string, BufferAttribute>();

/** How the points of a grid are joined; the same for every layer of that size, so it is worked out once. */
function lattice(w: number, h: number): BufferAttribute {
  const name = `${w} ${h}`;
  const known = lattices.get(name);
  if (known) return known;
  const index = new Uint16Array((w - 1) * (h - 1) * 6);
  for (let y = 0, n = 0; y < h - 1; y++)
    for (let k = y * w; k < y * w + w - 1; k++) {
      index[n++] = k;
      index[n++] = k + 1;
      index[n++] = k + w;
      index[n++] = k + 1;
      index[n++] = k + w + 1;
      index[n++] = k + w;
    }
  const made = new BufferAttribute(index, 1);
  lattices.set(name, made);
  return made;
}

/** One slide that can be walked into. */
export class Place {
  readonly scene = new Scene();
  private readonly shared: Record<string, { value: unknown }>;
  private readonly made: { dispose(): void }[] = [];
  readonly tan: number;
  /** How many steps have been taken from the photographer's place. */
  steps = 0;
  private readonly air: Points<BufferGeometry, ShaderMaterial> | null;
  private readonly seat = new Vector3();
  private readonly corner = new Vector3();
  /** The photographer held the camera at a slant; the way in is measured level with the ground. */
  private readonly level: readonly [Vector3, Vector3, Vector3];
  private readonly from = new Vector3();
  private readonly goal = new Vector3();
  private time = 0;
  private stood = 0;

  private constructor(
    readonly name: PlaceName,
    readonly plan: Plan,
    private readonly light: Light,
    manifest: Manifest,
    grids: ArrayBuffer,
    maps: readonly Texture[],
    shade: Texture | null,
    motes: number,
    private readonly upright: boolean,
  ) {
    const own = light.uniforms;
    this.shared = {
      ...own,
      uSeat: { value: this.seat },
      uTan: { value: [manifest.tan * 1.5, manifest.tan] },
      uNear: { value: 1 },
      uDeep: { value: 0 },
      uInside: { value: 0 },
      uWarm: { value: [1, 0.95, 0.86] },
      uGlow: { value: 1 },
      uGuest: { value: -9 },
      uWindow: { value: plan.window ?? [0, 0, 1, 1] },
      uPose: { value: [0, 0] },
      uShade: { value: shade },
      uShadeBox: { value: plan.shade?.box ?? [0, 0, 1, 1] },
    };
    if (shade) this.made.push(shade);
    this.tan = manifest.tan;
    const up = new Vector3(...manifest.up).normalize();
    const ahead = new Vector3(0, 0, -1).addScaledVector(up, up.z).normalize();
    this.level = [new Vector3().crossVectors(ahead, up), up, ahead];
    manifest.layers.forEach((layer, i) => {
      const map = maps[i];
      const how = plan.layers[layer.name];
      if (!map || !how) return;
      const [w, h] = layer.grid;
      // The distances go to the card as they came; the shader knows which point of the grid it is at.
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        'inverse',
        new BufferAttribute(new Uint16Array(grids, layer.offset, w * h), 1, true),
      );
      geometry.setIndex(lattice(w, h));
      geometry.boundingSphere = new Sphere();
      const defines: Record<string, string> = {};
      if (how.kind) defines[how.kind] = '';
      if (how.shade && shade) defines['SHADE'] = '';
      const material = new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        defines,
        transparent: true,
        depthWrite: how.kind !== 'GLOW',
        ...(how.kind === 'GLOW' ? { blending: AdditiveBlending } : {}),
        uniforms: {
          ...this.shared,
          uMap: { value: map },
          uBox: { value: layer.box },
          uGrid: { value: [w, h, ...layer.range] },
          uSway: { value: how.sway ?? 0 },
          uStep: { value: 2e-5 * (i + 1) },
        },
      });
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = i;
      this.scene.add(mesh);
      this.made.push(geometry, material, map);
    });
    this.air = plan.air ? this.flakes(plan.air, Math.round(plan.air.count * motes)) : null;
  }

  private flakes(air: NonNullable<Plan['air']>, count: number) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute(
      'seed',
      new BufferAttribute(
        Float32Array.from({ length: count * 4 }, () => Math.random()),
        4,
      ),
    );
    const material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: AIR_VERTEX,
      fragmentShader: AIR_FRAGMENT,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
      uniforms: {
        ...this.shared,
        uLow: { value: new Vector3(...air.low) },
        uSize: { value: new Vector3(...air.size) },
        uDrift: { value: new Vector3(...air.drift) },
        uBig: { value: air.big },
        uCurl: { value: air.curl },
        uTint: { value: air.tint },
        uPixel: { value: 1000 },
        uFocal: { value: 4 },
        uAperture: { value: 0 },
      },
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 90;
    points.visible = false;
    this.scene.add(points);
    this.made.push(geometry, material);
    return points;
  }

  static async open(
    name: PlaceName,
    root: string,
    light: Light,
    upright: boolean,
    small: boolean,
    renderer: WebGLRenderer,
  ): Promise<Place> {
    const plan = PLACES[name];
    const at = `${root}places/${name}/${upright ? 'tall' : 'wide'}`;
    const [manifest, grids] = await Promise.all([
      bring(`${at}/place.json`).then((r) => r.json() as Promise<Manifest>),
      bring(`${at}/depth.bin`).then((r) => r.arrayBuffer()),
    ]);
    const finish = async (t: Texture): Promise<Texture> => {
      t.colorSpace = SRGBColorSpace;
      t.minFilter = LinearMipmapLinearFilter;
      t.anisotropy = small ? 2 : 6;
      t.needsUpdate = true;
      // One picture a frame: the slide on the wall must not stumble while the next room is carried in.
      await breathe();
      renderer.initTexture(t);
      const image = t.image as { close?: () => void };
      image.close?.();
      return t;
    };
    const maps: Texture[] = [];
    for (const layer of manifest.layers)
      maps.push(await finish(await picture(`${at}/${layer.name}.webp`)));
    let shade: Texture | null = null;
    if (plan.shade) {
      shade = await picture(`${root}places/${name}/shade.webp`);
      shade.needsUpdate = true;
      renderer.initTexture(shade);
    }
    return new Place(name, plan, light, manifest, grids, maps, shade, small ? 0.5 : 1, upright);
  }

  /**
   * Every layer is drawn once where nobody sees it, one at a time while the page has nothing to do. The first
   * drawing of anything makes the page wait for the graphics card, and nobody should wait on the threshold.
   */
  async rehearse(renderer: WebGLRenderer, camera: PerspectiveCamera): Promise<void> {
    const nook = new WebGLRenderTarget(4, 4);
    const seen = this.scene.children.map((o) => o.visible);
    for (const one of this.scene.children) {
      await breathe();
      for (const o of this.scene.children) o.visible = o === one;
      renderer.setRenderTarget(nook);
      renderer.render(this.scene, camera);
    }
    this.scene.children.forEach((o, i) => (o.visible = seen[i] ?? true));
    renderer.setRenderTarget(null);
    nook.dispose();
  }

  /** Where the photographer stood, if the wall were the picture. `cut` is the part of the film on the screen. */
  settle(cut: readonly [number, number]): Vector3 {
    const r = this.light.rect();
    const wall = this.light.uniforms['uWall']?.value as number;
    const away = r.w / this.tan;
    const slot = this.shared['uNear'];
    if (slot) slot.value = 1 / away;
    return this.seat.set(r.x + (((0.5 - cut[0]) / cut[1]) * 2 - 1) * r.z, r.y, wall + away);
  }

  /** True when nothing of the room can be seen round the edges of the picture any more. */
  covers(camera: PerspectiveCamera): boolean {
    const r = this.light.rect();
    const wall = this.light.uniforms['uWall']?.value as number;
    if (camera.position.z < wall + 0.06) return true;
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const p = this.corner.set(r.x + x * r.z, r.y + y * r.w, wall).project(camera);
        if (p.x * x < 1.004 || p.y * y < 1.004) return false;
      }
    return true;
  }

  /** Where one comes to rest when the page asks for `k`. */
  rest(k: number): number {
    const [from, to] = this.plan.pass ?? [1, 1];
    return k <= from || k >= to ? k : k - from < to - k ? from : to;
  }

  get pace(): number {
    return this.plan.pace ?? 1;
  }

  get ground(): Plan['ground'] {
    return this.plan.ground;
  }

  update(dt: number, deep: number, inside: boolean, warm: readonly number[], lens: Lens): void {
    this.time += dt;
    const { shared, plan } = this;
    const put = (name: string, value: unknown): void => {
      const slot = shared[name];
      if (slot) slot.value = value;
    };
    put('uDeep', deep);
    put('uInside', inside ? 1 : 0);
    // The projector's lamp is behind us now: out here it is as light as it was that evening.
    const day = 1 + ((plan.light ?? 1) - 1) * Math.max(0, (deep - 0.3) / 0.7);
    put(
      'uWarm',
      warm.map((k) => k * day),
    );
    const t = this.time;
    // A stove, not a bulb: slow swell, small quick licks on top of it.
    put(
      'uGlow',
      1 + 0.13 * Math.sin(t * 1.7) + 0.09 * Math.sin(t * 5.3 + 1) + 0.05 * Math.sin(t * 13.1),
    );
    // Once shortly before one gets to the window, and again whenever one has nearly stopped waiting for it.
    this.stood = deep > 0.3 && inside ? this.stood + dt : 0;
    put('uGuest', plan.window ? -0.6 + 0.62 * ((((this.stood - 2.1) % 13) + 13) % 13) : -9);
    if (plan.shade) {
      const beat = plan.shade.pose(t);
      put('uPose', [Math.floor(beat), beat - Math.floor(beat)]);
    }
    if (!this.air) return;
    this.air.visible = inside && deep > 0.5;
    const u = this.air.material.uniforms;
    if (u['uPixel']) u['uPixel'].value = lens.pixel;
    if (u['uFocal']) u['uFocal'].value = lens.focal;
    if (u['uAperture']) u['uAperture'].value = lens.aperture * (plan.air?.soft ?? 1);
  }

  /** Where one has got to, k of the way in, and what one is looking at from there. */
  walk(k: number): Stand {
    const { stride } = this.plan;
    const way = (this.upright && this.plan.tall) || this.plan.way;
    const x = Math.min(1, Math.max(0, k)) * (way.length - 1);
    const i = Math.min(way.length - 2, Math.floor(x));
    const f = x - i;
    const at = (j: number): Plan['way'][number] =>
      way[Math.min(way.length - 1, Math.max(0, j))] ?? way[0];
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    // One curve through all the steps: nobody walks in corners.
    const curve = (p: number, q: number, r: number, s: number): number =>
      q + 0.5 * f * (r - p + f * (2 * p - 5 * q + 4 * r - s + f * (3 * (q - r) + s - p)));
    const lay = (out: Vector3, key: 'at' | 'look', bob: number): Vector3 => {
      out.copy(this.seat);
      this.level.forEach((axis, n) => {
        const [p, q, r, s] = [a[key][n] ?? 0, b[key][n] ?? 0, c[key][n] ?? 0, d[key][n] ?? 0];
        out.addScaledVector(axis, curve(p, q, r, s) + (n === 1 ? bob : 0));
      });
      return out;
    };
    const gone = curve(a.at[2], b.at[2], c.at[2], d.at[2]);
    this.steps = Math.floor(gone / stride + 0.25);
    const bob = 0.016 * Math.sin((gone / stride) * Math.PI * 2) * Math.min(1, gone);
    return {
      eye: lay(this.from, 'at', bob),
      at: lay(this.goal, 'look', bob * 0.6),
      focal: b.focal + (c.focal - b.focal) * f,
      // A phone has fewer samples for the blur, so it asks for less of it.
      aperture: (b.aperture + (c.aperture - b.aperture) * f) * (this.upright ? 0.55 : 1),
    };
  }

  dispose(): void {
    for (const x of this.made) {
      // The lattice is shared with other places, so it is let go of first.
      if (x instanceof BufferGeometry) x.setIndex(null);
      x.dispose();
    }
  }
}

export interface Stand {
  eye: Vector3;
  at: Vector3;
  focal: number;
  aperture: number;
}

export interface Lens {
  pixel: number;
  focal: number;
  aperture: number;
}
