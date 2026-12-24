import {
  DepthTexture,
  LinearFilter,
  type PerspectiveCamera,
  type Texture,
  UnsignedIntType,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
  RGBFormat,
  UnsignedInt101111Type,
} from 'three';
import { Pass } from './quad';

/** One point with a number that is not a number would spread through every blur and leave a black square. */
const SANE = /* glsl */ `
vec3 sane(vec3 c) { return any(equal(floatBitsToUint(c) & 0x7f800000u, uvec3(0x7f800000u))) ? vec3(0) : c; }
`;

const DOWN = /* glsl */ `
${SANE}
uniform sampler2D uFrom; uniform vec2 uStep; uniform float uFirst, uPart;
vec3 tap(vec2 o) { vec3 c = texture(uFrom, min(vT * uPart + o * uStep, vec2(uPart) - uStep * .5)).rgb; return uFirst > .5 ? min(sane(c), vec3(14.)) : c; }
void main() {
  vec3 c = tap(vec2(0)) * 4. + tap(vec2(-1)) + tap(vec2(1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)); c /= 8.;
  if (uFirst > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.25, 1.4, l); }
  frag = vec4(c, 1.);
}`;
const UP = /* glsl */ `
uniform sampler2D uFrom, uOver; uniform vec2 uStep; uniform float uSpread;
void main() {
  vec3 c = vec3(0);
  for (int i = 0; i < 8; i++) { float a = float(i) * .7854; c += texture(uFrom, vT + vec2(cos(a), sin(a)) * uStep * (i % 2 == 0 ? 1.6 : 1.1)).rgb; }
  frag = vec4(texture(uOver, vT).rgb + c / 8. * uSpread, 1.);
}`;

const FINAL = /* glsl */ `
${SANE}
uniform sampler2D uScene, uDepth, uAir, uGlow;
uniform vec2 uSize, uNearFar;
uniform float uFocal, uAperture, uMax, uTime, uExposure, uFade, uGrain, uPixel, uPart;
// The scene fills only a part of its buffer when the machine is slow; the buffer and the page never change size.
vec2 part(vec2 uv) { return clamp(uv, vec2(0), 1. - 1. / (uSize * uPart)) * uPart; }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float clump(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float metres(vec2 uv) { float z = texture(uDepth, part(uv)).r; return uNearFar.x * uNearFar.y / (uNearFar.y - z * (uNearFar.y - uNearFar.x)); }
float circle(float d) { return min(uAperture * abs(d - uFocal) / d * uPixel, uMax); }
void main() {
  float d0 = metres(vT), c0 = circle(d0);
  vec3 col = sane(texture(uScene, part(vT)).rgb);
#if TAPS > 0
  // Golden-angle bokeh: a far sample may not bleed over something sharp in front of it.
  float n = 1., a = hash(gl_FragCoord.xy) * .6;
  for (int i = 1; i <= TAPS; i++) {
    float r = sqrt(float(i) / float(TAPS)) * uMax; a += 2.399963;
    vec2 uv = vT + vec2(cos(a), sin(a)) * r / uSize; float d = metres(uv), c = circle(d);
    if (d > d0) c = min(c, c0 * 2.);
    float m = smoothstep(r - 1., r + 1., c); col += mix(col / n, sane(texture(uScene, part(uv)).rgb), m); n += 1.;
  }
  col /= n;
#endif
  vec3 glow = texture(uGlow, vT).rgb;
  // Halation: light scatters back through the film base, and red travels furthest.
  // The air is marched at half size with a scattered start; four taps hide the scatter.
  vec2 px = 1.6 / uSize;
  vec3 air = (texture(uAir, part(vT + px * vec2(1, .4))).rgb + texture(uAir, part(vT + px * vec2(-.4, 1))).rgb + texture(uAir, part(vT - px * vec2(1, .4))).rgb + texture(uAir, part(vT - px * vec2(-.4, 1))).rgb) * .25;
  col += air + glow * vec3(.115, .074, .052);
  col *= uExposure;
  vec2 v = (vT - .5) * vec2(uSize.x / uSize.y, 1.); col *= 1. - .34 * smoothstep(.35, 1.15, length(v));
  // Straight through the middle, a soft shoulder near white, a hair of lift in the blacks.
  // Bright things keep their colour on the way up: mostly the brightest channel is held back and the others follow.
  float top = max(max(col.r, col.g), col.b), held = top > .62 ? .62 + .34 * tanh((top - .62) / .62) : top;
  col = mix(col * held / max(top, 1e-4), min(col, .62 + .34 * tanh(max(col - .62, 0.) / .62)), .35);
  col = pow(max(col, 0.), vec3(1. / 2.2));
  float l = dot(col, vec3(.3, .59, .11)), t = floor(uTime * 24.);
  // Grain is clumps of dye, not pixels: two layers, turned so that neither lines up with the screen.
  vec2 q = mat2(.83, .56, -.56, .83) * gl_FragCoord.xy; float g = (clump(q * .71 + mod(t, 97.) * 7.3) + clump(q.yx * .43 + mod(t, 89.) * 13.1) * .7 - .85) * 1.5;
  col += g * uGrain * (.013 + .043 * sqrt(max(l, 0.)) * (1. - l));
  frag = vec4(col * uFade + vec3(.012, .010, .013) * (.6 + .4 * g * uGrain), 1.);
}`;

export interface Quality {
  readonly ratio: number;
  readonly samples: number;
  readonly taps: number;
  readonly steps: number;
  readonly motes: number;
  readonly shells: number;
}

/** Four bytes of light a pixel instead of eight. The grain on top hides what the shorter numbers lose. */
const LIGHT_FORMAT = { type: UnsignedInt101111Type, format: RGBFormat } as const;

const target = (w: number, h: number): WebGLRenderTarget =>
  new WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {
    ...LIGHT_FORMAT,
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
  });

/** Camera work after the fact: depth of field, glow, halation, grain. */
export class Post {
  readonly scene: WebGLRenderTarget;
  readonly air: WebGLRenderTarget;
  private readonly small: WebGLRenderTarget[];
  private readonly big: WebGLRenderTarget[];
  private readonly down = new Pass(DOWN, {
    uFrom: { value: null },
    uStep: { value: new Vector2() },
    uFirst: { value: 0 },
    uPart: { value: 1 },
  });
  private readonly up = new Pass(UP, {
    uFrom: { value: null },
    uOver: { value: null },
    uStep: { value: new Vector2() },
    uSpread: { value: 0.9 },
  });
  private readonly final: Pass;
  bytes = 0;
  private share = 1;
  private readonly from = new Vector2();

  /** Drawn into textures. */
  get passes(): Pass[] {
    return [this.down, this.up];
  }

  /** Drawn on the page itself, and that is another output format. */
  get last(): Pass {
    return this.final;
  }

  constructor(quality: Quality) {
    this.scene = new WebGLRenderTarget(4, 4, {
      ...LIGHT_FORMAT,
      samples: quality.samples,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      depthTexture: new DepthTexture(4, 4, UnsignedIntType),
    });
    this.air = target(2, 2);
    this.small = Array.from({ length: 5 }, () => target(2, 2));
    this.big = Array.from({ length: 4 }, () => target(2, 2));
    this.final = new Pass(
      FINAL,
      {
        uScene: { value: this.scene.texture },
        uDepth: { value: this.scene.depthTexture },
        uAir: { value: this.air.texture },
        uGlow: { value: null },
        uSize: { value: new Vector2() },
        uNearFar: { value: new Vector2() },
        uFocal: { value: 4 },
        uAperture: { value: 0 },
        uMax: { value: 16 },
        uPixel: { value: 1000 },
        uPart: { value: 1 },
        uTime: { value: 0 },
        uExposure: { value: 1 },
        uFade: { value: 1 },
        uGrain: { value: 1 },
      },
      { TAPS: quality.taps },
    );
  }

  resize(w: number, h: number, samples: number): void {
    this.scene.setSize(w, h);
    this.air.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
    this.small.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    this.big.forEach((t, i) => t.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))));
    (this.final.uniforms['uSize']?.value as Vector2).set(w, h);
    this.final.set('uMax', Math.max(6, h / 62));
    this.bytes = w * h * (4 + 4 + samples * 8 + 1 + 4 * 0.67);
  }

  /** Share of the buffers, along each side, that is drawn into. Costs nothing to change. */
  set part(k: number) {
    this.share = k;
    for (const t of [this.scene, this.air]) {
      const [w, h] = [Math.round(t.width * k), Math.round(t.height * k)];
      t.viewport.set(0, 0, w, h);
      t.scissor.set(0, 0, w, h);
    }
    this.final.set('uPart', k);
  }

  set(
    name: 'uFocal' | 'uAperture' | 'uPixel' | 'uTime' | 'uExposure' | 'uFade' | 'uGrain',
    v: number,
  ) {
    this.final.set(name, v);
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    let from: Texture = this.scene.texture;
    const size = this.from.set(this.scene.width, this.scene.height);
    this.small.forEach((t, i) => {
      this.down.set('uFrom', from);
      this.down.set('uFirst', i ? 0 : 1);
      this.down.set('uPart', i ? 1 : this.share);
      (this.down.uniforms['uStep']?.value as Vector2).set(1 / size.x, 1 / size.y);
      this.down.render(renderer, t);
      from = t.texture;
      size.set(t.width, t.height);
    });
    for (let i = this.big.length - 1; i >= 0; i--) {
      const over = this.small[i];
      const into = this.big[i];
      if (!over || !into) continue;
      this.up.set('uFrom', from);
      this.up.set('uOver', over.texture);
      (this.up.uniforms['uStep']?.value as Vector2).set(1 / size.x, 1 / size.y);
      this.up.render(renderer, into);
      from = into.texture;
      size.set(into.width, into.height);
    }
    this.final.set('uGlow', from);
    (this.final.uniforms['uNearFar']?.value as Vector2).set(camera.near, camera.far);
    this.final.render(renderer, null);
  }

  dispose(): void {
    this.scene.depthTexture?.dispose();
    for (const t of [this.scene, this.air, ...this.small, ...this.big]) t.dispose();
    for (const p of [this.down, this.up, this.final]) p.dispose();
  }
}
