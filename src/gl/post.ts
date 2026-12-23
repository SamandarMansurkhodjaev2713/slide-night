import {
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  type PerspectiveCamera,
  type Texture,
  UnsignedIntType,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { Pass } from './quad';

const DOWN = /* glsl */ `
uniform sampler2D uFrom; uniform vec2 uStep; uniform float uFirst;
vec3 tap(vec2 o) { vec3 c = texture(uFrom, vT + o * uStep).rgb; return uFirst > .5 ? min(c, vec3(14.)) : c; }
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
uniform sampler2D uScene, uDepth, uAir, uGlow;
uniform vec2 uSize, uNearFar;
uniform float uFocal, uAperture, uMax, uTime, uExposure, uFade, uGrain, uPixel;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float metres(vec2 uv) { float z = texture(uDepth, uv).r; return uNearFar.x * uNearFar.y / (uNearFar.y - z * (uNearFar.y - uNearFar.x)); }
float circle(float d) { return min(uAperture * abs(d - uFocal) / d * uPixel, uMax); }
void main() {
  float d0 = metres(vT), c0 = circle(d0);
  vec3 col = texture(uScene, vT).rgb;
#if TAPS > 0
  // Golden-angle bokeh: a far sample may not bleed over something sharp in front of it.
  float n = 1., a = hash(gl_FragCoord.xy) * .6;
  for (int i = 1; i <= TAPS; i++) {
    float r = sqrt(float(i) / float(TAPS)) * uMax; a += 2.399963;
    vec2 uv = vT + vec2(cos(a), sin(a)) * r / uSize; float d = metres(uv), c = circle(d);
    if (d > d0) c = min(c, c0 * 2.);
    float m = smoothstep(r - 1., r + 1., c); col += mix(col / n, texture(uScene, uv).rgb, m); n += 1.;
  }
  col /= n;
#endif
  vec3 glow = texture(uGlow, vT).rgb;
  // Halation: light scatters back through the film base, and red travels furthest.
  // The air is marched at half size with a scattered start; four taps hide the scatter.
  vec2 px = 1.6 / uSize;
  vec3 air = (texture(uAir, vT + px * vec2(1, .4)).rgb + texture(uAir, vT + px * vec2(-.4, 1)).rgb + texture(uAir, vT - px * vec2(1, .4)).rgb + texture(uAir, vT - px * vec2(-.4, 1)).rgb) * .25;
  col += air + glow * vec3(.115, .074, .052);
  col *= uExposure;
  vec2 v = (vT - .5) * vec2(uSize.x / uSize.y, 1.); col *= 1. - .34 * smoothstep(.35, 1.15, length(v));
  // Straight through the middle, a soft shoulder near white, a hair of lift in the blacks.
  col = mix(col, .72 + .28 * tanh((col - .72) / .5), step(.72, col));
  col = pow(max(col, 0.), vec3(1. / 2.2));
  float l = dot(col, vec3(.3, .59, .11)), t = floor(uTime * 24.);
  float g = hash(gl_FragCoord.xy + mod(t, 97.) * 7.) + hash(gl_FragCoord.xy + mod(t, 89.) * 13. + 40.) - 1.;
  col += g * uGrain * (.028 + .075 * sqrt(max(l, 0.)) * (1. - l));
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

const target = (w: number, h: number): WebGLRenderTarget =>
  new WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {
    type: HalfFloatType,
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
  });
  private readonly up = new Pass(UP, {
    uFrom: { value: null },
    uOver: { value: null },
    uStep: { value: new Vector2() },
    uSpread: { value: 0.9 },
  });
  private readonly final: Pass;
  bytes = 0;

  constructor(quality: Quality) {
    this.scene = new WebGLRenderTarget(4, 4, {
      type: HalfFloatType,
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
    this.bytes = w * h * (8 + 4 + samples * 12 + 2 + 8 * 0.67);
  }

  set(
    name: 'uFocal' | 'uAperture' | 'uPixel' | 'uTime' | 'uExposure' | 'uFade' | 'uGrain',
    v: number,
  ) {
    this.final.set(name, v);
  }

  render(renderer: WebGLRenderer, camera: PerspectiveCamera): void {
    let from: Texture = this.scene.texture;
    let size = new Vector2(this.scene.width, this.scene.height);
    this.small.forEach((t, i) => {
      this.down.set('uFrom', from);
      this.down.set('uFirst', i ? 0 : 1);
      (this.down.uniforms['uStep']?.value as Vector2).set(1 / size.x, 1 / size.y);
      this.down.render(renderer, t);
      from = t.texture;
      size = new Vector2(t.width, t.height);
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
      size = new Vector2(into.width, into.height);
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
