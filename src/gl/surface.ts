import { Color, DoubleSide, FrontSide, GLSL3, ShaderMaterial, type Texture, Vector3 } from 'three';
import { LIGHT } from './glsl';
import type { Light } from './light';

interface Recipe {
  tint: string;
  /** Second tint, reached through the per-object random number. */
  other?: string;
  rough: number;
  metal?: number;
  /** Mirror strength at a head-on look. */
  spec?: number;
  map?: 'parquet' | 'paper' | 'wood';
  /** Texture repeats per metre. */
  scale?: number;
  relief?: 'cloth' | 'crinkle' | 'grain' | 'brushed';
  depth?: number;
}

const RECIPES: Record<string, Recipe> = {
  paper: { tint: '#ffffff', rough: 0.72, map: 'paper', scale: 2, relief: 'grain', depth: 0.0004 },
  parquet: { tint: '#c9a684', rough: 0.27, spec: 0.05, map: 'parquet', scale: 0.84 },
  plaster: { tint: '#d8cfbd', rough: 0.95, relief: 'grain', depth: 0.0012 },
  trim: { tint: '#cfc3a8', rough: 0.34, spec: 0.045 },
  rug: { tint: '#8c4a24', rough: 1 },
  sofa: { tint: '#8f4a22', rough: 0.95, relief: 'cloth', scale: 7, depth: 0.0011 },
  chair: { tint: '#3f5a4c', rough: 0.95, relief: 'cloth', scale: 7, depth: 0.0011 },
  throw: { tint: '#c9b48a', other: '#c9b48a', rough: 1, relief: 'cloth', scale: 3, depth: 0.003 },
  wood: { tint: '#ffffff', rough: 0.33, spec: 0.045, map: 'wood', scale: 1.6 },
  tabletop: { tint: '#d9bfa6', rough: 0.24, spec: 0.05, map: 'wood', scale: 1.8 },
  books: {
    tint: '#7d2f22',
    other: '#27484f',
    rough: 0.62,
    relief: 'cloth',
    scale: 14,
    depth: 0.0003,
  },
  brass: { tint: '#c79a4e', rough: 0.3, metal: 1 },
  shade: { tint: '#e2c493', rough: 0.9, relief: 'cloth', scale: 9, depth: 0.0006 },
  curtain: { tint: '#8a6a3c', rough: 1, relief: 'cloth', scale: 6, depth: 0.0008 },
  leaf: { tint: '#23442a', rough: 0.3, spec: 0.05 },
  pot: { tint: '#b9ad93', rough: 0.35, spec: 0.045 },
  shell: { tint: '#2a2a29', rough: 0.42, spec: 0.045, relief: 'crinkle', depth: 0.0004 },
  alloy: { tint: '#b9b6ae', rough: 0.3, metal: 1, relief: 'brushed', depth: 0.00006 },
  tray: { tint: '#191817', rough: 0.36, spec: 0.05 },
  mug: { tint: '#b4522a', rough: 0.16, spec: 0.05 },
  card: { tint: '#c7a878', other: '#bfa06f', rough: 0.86, relief: 'grain', depth: 0.0002 },
  felt: { tint: '#6b3b34', other: '#3c4d5c', rough: 1, relief: 'cloth', scale: 12, depth: 0.0008 },
  corn: { tint: '#efe0b4', rough: 0.8 },
  glass: { tint: '#0c0f16', rough: 0.05, spec: 0.09 },
  cable: { tint: '#1a1918', rough: 0.5 },
  dark: { tint: '#040403', rough: 0.8 },
  frame: { tint: '#4b331f', rough: 0.35, spec: 0.045 },
  print: { tint: '#6f6654', rough: 0.12, spec: 0.05 },
};

const VERTEX = /* glsl */ `
in vec2 uv1; in vec2 vary;
uniform float uUv;
out vec3 vP; out vec3 vN; out vec2 vT; out vec2 vL; out vec2 vVary; out vec3 vO;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vT = uv * uUv; vL = uv1; vVary = vary; vO = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */ `
${LIGHT}
uniform sampler2D uA, uB, uC, uMap, uCloth;
uniform vec3 uPeakA, uPeakB, uPeakC, uTint, uOther;
uniform float uRough, uMetal, uSpec, uScale, uDepth, uGlow;
in vec3 vP; in vec3 vN; in vec2 vT; in vec2 vL; in vec2 vVary; in vec3 vO;
out vec4 frag;
vec3 light(sampler2D t, vec3 peak) { return pow(texture(t, vL).rgb, vec3(2.4)) * peak; }
vec3 relief(vec3 N, float h) {
  vec3 dx = dFdx(vP), dy = dFdy(vP);
  vec3 a = cross(dy, N), b = cross(N, dx); float det = dot(dx, a);
  return normalize(abs(det) * N - sign(det) * (dFdx(h) * a + dFdy(h) * b));
}
void main() {
  vec3 G = normalize(vN); if (!gl_FrontFacing) G = -G;
  vec3 N = G, V = normalize(cameraPosition - vP), albedo = mix(uTint, uOther, step(.5, vVary.x) * .9) * (.72 + .56 * vVary.y);
  float rough = uRough, h = 0.;
#ifdef MAP
  vec3 m = texture(uMap, vT * uScale).rgb; albedo = uTint * m; rough += (.5 - dot(m, vec3(.33))) * .22;
#endif
#ifdef CLOTH
  vec3 w = texture(uCloth, vT * uScale).rgb; h = w.r * uDepth; albedo *= (.45 + .75 * w.r) * (.75 + .5 * w.g);
#endif
#ifdef CRINKLE
  h = (noise3(vO * 900.) + .5 * noise3(vO * 2100.)) * uDepth; rough += .16 * noise3(vO * 60.) - .06;
#endif
#ifdef GRAIN
  h = (noise(vT * 420.) + .6 * noise(vT * 1100.)) * uDepth;
#endif
#ifdef BRUSHED
  h = noise(vec2(vT.x * 90., vT.y * 5200.)) * uDepth; rough += .1 * noise(vT * 60.);
#endif
  float far = length(cameraPosition - vP);
  if (h != 0.) N = normalize(mix(relief(G, h), G, smoothstep(1.5, 7., far)));
  vec3 a = light(uA, uPeakA), b = light(uB, uPeakB), c = light(uC, uPeakC);
  // The bake knows how much light arrives, not from where. The screen is the main lamp, so bumps lean towards it.
  vec3 S = normalize(vec3(uRect.xy, uWall) - vP);
  float lean = clamp(1. + (dot(N, S) - dot(G, S)) * 1.6, .2, 2.2);
  vec3 screen = uZone[0] * a.r + uZone[1] * a.g + uZone[2] * a.b + uZone[3] * b.r + uZone[4] * b.g + uZone[5] * b.b;
  vec3 E = screen * lean + uLamp * c.r + uMoon * c.g + uLeak * c.b;
  vec3 F0 = mix(vec3(uSpec), albedo, uMetal);
  float nv = max(dot(N, V), 0.);
  vec3 F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.);
  // Where the bake says the screen is hidden, its reflection is hidden too.
  float sum = a.r + a.g + a.b + b.r + b.g + b.b;
  vec3 off = vP - vec3(uRect.xy, uWall);
  float seen = smoothstep(.02, .16, sum * (3. + dot(off, off)));
  vec3 glossy = mirror(vP, reflect(-V, N), rough) * seen;
  // Metal shows the room, not a colour of its own: approximate the room by the light that reached this spot.
  vec3 col = albedo * (1. - uMetal) * E + F * glossy + F * E * mix(.35, 1.1, uMetal);
  col += uGlow * uTint * uLamp;
  // The gate is not light-tight: a warm rim escapes beside the raised mounts and rakes over the drum.
  vec3 spill = vec3(.2275, .925, 1.2) - vP;
  float d2 = dot(spill, spill);
  col += (albedo + .04) * uLeak * .0035 / (d2 + .0012) * max(dot(N, spill) / sqrt(d2) * .8 + .2, 0.) * smoothstep(.16, .0, d2);
#ifdef VENT
  // Behind the cooling slots stands three hundred watts.
  col += uLeak * step(.83, vP.y) * vec3(1., .62, .34) * (.5 + .5 * abs(dot(G, V)));
#endif
  frag = vec4(col, 1.);
}`;

export interface Atlas {
  a: Texture;
  b: Texture;
  c: Texture;
  peaks: [Vector3, Vector3, Vector3];
}
export type Maps = Record<'parquet' | 'paper' | 'wood' | 'cloth', Texture>;

export function surface(
  name: string,
  uvScale: number,
  light: Light,
  atlas: Atlas,
  maps: Maps,
): ShaderMaterial {
  const r = RECIPES[name] ?? { tint: '#808080', rough: 0.8 };
  const defines: Record<string, string> = name === 'dark' ? { VENT: '' } : {};
  if (r.map) defines['MAP'] = '';
  if (r.relief) defines[r.relief.toUpperCase()] = '';
  return new ShaderMaterial({
    glslVersion: GLSL3,
    name,
    defines,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: name === 'shade' || name === 'leaf' || name === 'curtain' ? DoubleSide : FrontSide,
    uniforms: {
      ...light.uniforms,
      uA: { value: atlas.a },
      uB: { value: atlas.b },
      uC: { value: atlas.c },
      uPeakA: { value: atlas.peaks[0] },
      uPeakB: { value: atlas.peaks[1] },
      uPeakC: { value: atlas.peaks[2] },
      uMap: { value: r.map ? maps[r.map] : null },
      uCloth: { value: maps.cloth },
      uTint: { value: new Color(r.tint) },
      uOther: { value: new Color(r.other ?? r.tint) },
      uRough: { value: r.rough },
      uMetal: { value: r.metal ?? 0 },
      uSpec: { value: r.spec ?? 0.035 },
      uScale: { value: r.scale ?? 1 },
      uDepth: { value: r.depth ?? 0 },
      uGlow: { value: name === 'shade' ? 0.5 : 0 },
      uUv: { value: uvScale },
    },
  });
}
