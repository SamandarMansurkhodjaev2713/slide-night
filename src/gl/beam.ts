import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  GLSL3,
  Matrix4,
  Mesh,
  type PerspectiveCamera,
  Points,
  ShaderMaterial,
  type Texture,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { BEAM, LIGHT } from './glsl';
import type { Light } from './light';
import { Pass } from './quad';

const PHASE = /* glsl */ `
/** Dust throws light mostly forwards: the beam is faint from behind the projector and fierce from the screen. */
float phase(float c) { const float g = .5; return mix(.62, (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5), .42); }
`;

const AIR = /* glsl */ `
${LIGHT}
${BEAM}
${PHASE}
uniform sampler2D uDepth;
uniform mat4 uUnproject, uWorld;
uniform vec3 uEye;
uniform float uAir, uSeed, uPart;
float edge(vec2 uv, float s) { vec2 d = abs(uv - .5) * 2.; float w = .02 + .05 * (1. - s); return smoothstep(1. + w, 1. - w, d.x) * smoothstep(1. + w, 1. - w, d.y); }
void main() {
  vec4 v = uUnproject * vec4(vT * 2. - 1., texture(uDepth, vT * uPart).r * 2. - 1., 1.); v /= v.w;
  float far = length(v.xyz); vec3 d = normalize(mat3(uWorld) * v.xyz), o = uEye - uLens;
  // Clip the ray to the pyramid of light, then walk only the part inside it.
  vec3 c = vec3(uRect.xy, uWall) - uLens; vec2 h = uRect.zw * 1.05; float t0 = .02, t1 = far;
  vec3 n[4]; n[0] = cross(c + vec3(-h.x, h.y, 0), c + vec3(-h.x, -h.y, 0)); n[1] = cross(c + vec3(h.x, -h.y, 0), c + vec3(h.x, h.y, 0));
  n[2] = cross(c + vec3(h.x, h.y, 0), c + vec3(-h.x, h.y, 0)); n[3] = cross(c + vec3(-h.x, -h.y, 0), c + vec3(h.x, -h.y, 0));
  for (int i = 0; i < 4; i++) {
    vec3 m = n[i] * sign(dot(n[i], c)); float a = dot(m, o), b = dot(m, d);
    if (abs(b) < 1e-6) { if (a < 0.) t1 = -1.; } else { float t = -a / b; if (b > 0.) t0 = max(t0, t); else t1 = min(t1, t); }
  }
  float zl = -o.z / d.z, zw = (uWall - uEye.z) / d.z; t0 = max(t0, min(zl, zw)); t1 = min(t1, max(zl, zw));
  if (t1 <= t0) { frag = vec4(0); return; }
  float j = hash(gl_FragCoord.xy + floor(uSeed * 61.) * 17.); vec3 sum = vec3(0); float dt = (t1 - t0) / float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    vec3 P = uEye + d * (t0 + (float(i) + j) * dt), q = along(P); float s = q.z;
    vec3 col = textureLod(uSlide, film(clamp(q.xy + vec2(0, uDrop), .01, .99)), 5.2).rgb * edge(q.xy, s);
    if (s > HAND) col *= hand(q.xy, 2.);
    vec3 f = P * vec3(1.6, 2.4, 1.6) + vec3(uTime * .035, -uTime * .022, uTime * .02);
    float smoke = .35 + 1.1 * noise3(f) * (.55 + .9 * noise3(f * 3.1 + 7.));
    sum += col * smoke * phase(dot(normalize(P - uLens), -d)) / (s * s + .006) * dt;
  }
  frag = vec4(sum * uAir * uShutter * uGain, 1.);
}`;

const DUST_VERTEX = /* glsl */ `
${LIGHT}
${BEAM}
${PHASE}
in vec4 seed;
uniform float uPixel, uFocal, uAperture, uCalm;
out vec3 vC; out float vSoft;
void main() {
  // Even in volume: most of the motes are far down the beam, where it is wide.
  float t = uTime * uCalm; float s = pow(fract(seed.z + t * .004 * (seed.w - .5)), .42) * .97 + .03;
  vec2 uv = fract(seed.xy + vec2(sin(t * .11 + seed.w * 40.) * .02 + t * .006 * (seed.z - .3), cos(t * .09 + seed.w * 70.) * .02 - t * .005 * (seed.w - .2)) / (s + .25));
  vec3 P = mix(uLens, vec3(uRect.xy + (uv * 2. - 1.) * uRect.zw, uWall), s);
  vec4 e = viewMatrix * vec4(P, 1.); gl_Position = projectionMatrix * e;
  float z = -e.z, size = (.0007 + .0019 * pow(seed.w, 5.)) * uPixel / z, coc = uAperture * abs(z - uFocal) / z * uPixel, px = max(size, 1.4) + min(coc, 34.);
  vec3 c = textureLod(uSlide, film(uv), 3.5).rgb; if (s > HAND) c *= hand(uv, 2.);
  vec2 k = abs(uv - .5) * 2.; float edge = smoothstep(1., .9, k.x) * smoothstep(1., .9, k.y);
  float turn = .35 + .65 * pow(abs(sin(t * (.4 + seed.w) + seed.x * 60.)), 3.);
  vC = c * edge * turn * phase(dot(normalize(P - uLens), normalize(cameraPosition - P))) / (s * s + .03) * (size * size) / (px * px) * uShutter * uGain * 2.6;
  vSoft = coc / px; gl_PointSize = z > .05 ? px : 0.;
}`;

const DUST_FRAGMENT = /* glsl */ `
in vec3 vC; in float vSoft; out vec4 frag;
void main() { float r = length(gl_PointCoord - .5) * 2.; frag = vec4(vC * mix(exp(-r * r * 3.), smoothstep(1., .82, r) * (.75 + .5 * r), vSoft), 1.); }`;

const LENS_FRAGMENT = /* glsl */ `
${LIGHT}
uniform float uShutter; in vec3 vP; out vec4 frag;
void main() {
  vec3 V = normalize(cameraPosition - uLens), B = normalize(vec3(uRect.xy, uWall) - uLens);
  vec3 q = uLens + V * ((uWall - uLens.z) / min(V.z, -.01)); vec2 uv = (q.xy - uRect.xy) / uRect.zw * .5 + .5;
  vec2 o = max(abs(uv - .5) - .5, 0.) * step(V.z, 0.) + step(0., V.z) * 9.;
  float on = exp(-dot(o, o) * 60.) * 40. + exp(-length(o) * 6.) * 3.;
  frag = vec4(textureLod(uSlide, film(clamp(uv, .05, .95)), 4.).rgb * on * uShutter * uGain, 1.);
}`;

/** The cone of light, the motes in it, and the glass it comes from. */
export class Beam {
  readonly air: Pass;
  readonly dust: Points<BufferGeometry, ShaderMaterial>;
  readonly lens: Mesh<CircleGeometry, ShaderMaterial>;

  constructor(light: Light, steps: number, motes: number) {
    this.air = new Pass(
      AIR,
      {
        ...light.uniforms,
        uDepth: { value: null },
        uUnproject: { value: new Matrix4() },
        uWorld: { value: new Matrix4() },
        uEye: { value: new Vector3() },
        uAir: { value: 0.05 },
        uSeed: { value: 0 },
        uPart: { value: 1 },
      },
      { STEPS: steps },
    );
    const geometry = new BufferGeometry();
    const seeds = Float32Array.from({ length: motes * 4 }, () => Math.random());
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(motes * 3), 3));
    geometry.setAttribute('seed', new BufferAttribute(seeds, 4));
    this.dust = new Points(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: DUST_VERTEX,
        fragmentShader: DUST_FRAGMENT,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        uniforms: {
          ...light.uniforms,
          uPixel: { value: 1000 },
          uFocal: { value: 4 },
          uAperture: { value: 0 },
          uCalm: { value: 1 },
        },
      }),
    );
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    this.lens = new Mesh(
      new CircleGeometry(0.0262, 32),
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: `out vec3 vP; void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: LENS_FRAGMENT,
        uniforms: { ...light.uniforms },
      }),
    );
    const at = light.uniforms['uLens']?.value as Vector3;
    this.lens.position.copy(at).add(new Vector3(0, 0, 0.012));
    this.lens.rotation.y = Math.PI;
  }

  tune(name: 'uPixel' | 'uFocal' | 'uAperture' | 'uCalm', value: number): void {
    const slot = this.dust.material.uniforms[name];
    if (slot) slot.value = value;
  }

  render(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    depth: Texture | null,
    target: WebGLRenderTarget,
  ): void {
    this.air.set('uDepth', depth);
    (this.air.uniforms['uUnproject']?.value as Matrix4).copy(camera.projectionMatrixInverse);
    (this.air.uniforms['uWorld']?.value as Matrix4).copy(camera.matrixWorld);
    (this.air.uniforms['uEye']?.value as Vector3).copy(camera.position);
    this.air.render(renderer, target);
  }

  dispose(): void {
    this.air.dispose();
    this.dust.geometry.dispose();
    this.dust.material.dispose();
    this.lens.geometry.dispose();
    this.lens.material.dispose();
  }
}
