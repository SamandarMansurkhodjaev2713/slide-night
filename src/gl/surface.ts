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
  sofa: { tint: '#9a4f24', rough: 0.95, relief: 'cloth', scale: 9, depth: 0.0008 },
  chair: { tint: '#43604f', rough: 0.95, relief: 'cloth', scale: 9, depth: 0.0008 },
  throw: {
    tint: '#d8c59c',
    other: '#d8c59c',
    rough: 1,
    relief: 'cloth',
    scale: 6.5,
    depth: 0.0016,
  },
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
  shell: { tint: '#2a2a29', rough: 0.42, spec: 0.045, relief: 'crinkle', depth: 0.00011 },
  alloy: { tint: '#b9b6ae', rough: 0.3, metal: 1, relief: 'brushed', depth: 0.000008 },
  tray: { tint: '#191817', rough: 0.36, spec: 0.05 },
  mug: { tint: '#b4522a', rough: 0.16, spec: 0.05 },
  card: { tint: '#c7a878', other: '#bfa06f', rough: 0.86, relief: 'grain', depth: 0.0002 },
  case: { tint: '#3f5358', rough: 0.46, spec: 0.045, relief: 'grain', depth: 0.00008 },
  felt: { tint: '#6b3b34', other: '#3c4d5c', rough: 1, relief: 'cloth', scale: 12, depth: 0.0008 },
  corn: { tint: '#efe0b4', rough: 0.8 },
  glass: { tint: '#0c0f16', rough: 0.05, spec: 0.09 },
  cable: { tint: '#1a1918', rough: 0.5 },
  dark: { tint: '#040403', rough: 0.8 },
  steel: { tint: '#a9a79f', rough: 0.24, metal: 1 },
  rubber: { tint: '#151413', rough: 0.72, spec: 0.035 },
  red: { tint: '#a32414', rough: 0.3, spec: 0.045 },
  mount: { tint: '#d8ccb0', rough: 0.34, spec: 0.045 },
  nest: { tint: '#35555a', rough: 1, relief: 'cloth', scale: 9, depth: 0.001 },
  wool: { tint: '#b8361f', rough: 1, relief: 'cloth', scale: 60, depth: 0.0004 },
  frame: { tint: '#4b331f', rough: 0.35, spec: 0.045 },
  print: { tint: '#6f6654', rough: 0.12, spec: 0.05 },
};

/** Things true of one material only. */
const EXTRA: Record<string, string[]> = {
  sofa: ['NAP'],
  chair: ['NAP'],
  throw: ['BANDS'],
  dark: ['VENT'],
  shell: ['PITS', 'USED'],
  alloy: ['USED'],
  tray: ['USED'],
  paper: ['SEAMS'],
  glass: ['COAT'],
};

/** Light that gets out round the raised mounts and rakes over the drum. Needs LIGHT. */
export const SPILL = /* glsl */ `
vec3 spill(vec3 P, vec3 N) {
  vec3 L = vec3(.2275, .925, 1.2) - P; float d = dot(L, L);
  return uLeak * .0035 / (d + .0012) * max(dot(N, L) / sqrt(d + 1e-6) * .8 + .2, 0.) * smoothstep(.16, .0, d);
}`;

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
${SPILL}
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
  vec2 at = vT;
#ifdef SEAMS
  // Hung in strips of 53 cm by somebody careful, but not that careful.
  float strip = floor(vT.x / .53), join = (fract(vT.x / .53) - .5) * .53; join = .265 - abs(join);
  at.y += (hash(vec2(strip, 3.)) - .5) * .009;
#endif
  vec3 m = texture(uMap, at * uScale).rgb; albedo = uTint * m; rough += (.5 - dot(m, vec3(.33))) * .22;
#ifdef SEAMS
  albedo *= (.97 + .06 * hash(vec2(strip, 8.))) * (1. - .55 * smoothstep(.0011, .0002, join)) * (1. + .10 * smoothstep(.0045, .0015, join));
  // Hands along the edge of the door, sun opposite the window: paper remembers.
  albedo *= .93 + .12 * noise(vT * 1.3) + .03 * noise(vT * 9.);
#endif
#endif
#ifdef CLOTH
  vec3 w = texture(uCloth, vT * uScale).rgb; h = w.r * uDepth; albedo *= (.45 + .75 * w.r) * (.75 + .5 * w.g);
#endif
#ifdef NAP
  // Ribbed velvet, brushed one way by everybody who ever got up from it.
  float brushed = noise(vO.xz * 5. + vO.y * 4.) * .6 + noise(vO.zy * 13. + vO.x * 9.) * .4;
  // A rib narrower than three pixels would draw rings that are not there.
  float turn = vT.x * 1500., rib = sin(turn), fine = smoothstep(2.6, .7, length(cameraPosition - vP)) * smoothstep(2.1, 1., fwidth(turn));
  albedo *= .70 + .62 * brushed; h += rib * .00045 * fine; albedo *= 1. + .16 * rib * fine;
#endif
#ifdef BANDS
  // Woven in at both ends: three stripes of brown wool.
  float e0 = min(vT.y, 1.3 - vT.y), thread = (w.b - .5) * .006; e0 += thread;
  float band = smoothstep(.090, .092, e0) * smoothstep(.112, .110, e0) + smoothstep(.126, .128, e0) * smoothstep(.186, .184, e0) + smoothstep(.200, .202, e0) * smoothstep(.222, .220, e0);
  albedo = mix(albedo, albedo * vec3(.42, .20, .12), band); albedo *= .86 + .28 * noise(vT * vec2(9., 60.));
#endif
#ifdef CRINKLE
  h = (noise3(vO * 1500.) + .6 * noise3(vO * 3300.)) * uDepth; rough += .16 * noise3(vO * 60.) - .06;
#endif
#ifdef GRAIN
  h = (noise(vT * 420.) + .6 * noise(vT * 1100.)) * uDepth;
#endif
#ifdef BRUSHED
  float hair = noise(vec2(vO.x * 26., (vO.z + vO.y) * 4200.)); h = hair * uDepth; albedo *= .90 + .16 * hair; rough += .1 * noise(vT * 60.);
#endif
#ifdef USED
  // Dust settles where nobody touches; round the controls it is wiped off and the skin leaves a duller film.
  float flat_ = smoothstep(.75, .98, G.y), lint = noise(vO.xz * 70.) * .45 + noise(vO.xz * 11. + 3.) * .75;
  float dust = flat_ * smoothstep(.45, 1.05, lint);
  float touch = smoothstep(.52, .74, noise(vO.xz * 24. + vO.y * 31.) * .7 + noise(vO.xz * 7. + 9.) * .5);
  albedo = mix(albedo, vec3(.30, .27, .23), dust * .17 + flat_ * .035); rough = clamp(rough + dust * .34 + touch * .10 - .03, .05, 1.);
#endif
  float far = length(cameraPosition - vP);
  if (h != 0.) N = normalize(mix(relief(G, h), G, smoothstep(1.5, 7., far)));
  vec3 a = light(uA, uPeakA), b = light(uB, uPeakB), c = light(uC, uPeakC);
  // The bake knows how much light arrives, not from where. The screen is the main lamp, so bumps lean towards it.
  vec3 S = normalize(vec3(uRect.xy, uWall) - vP);
  float lean = clamp(1. + (dot(N, S) - dot(G, S)) * 1.6, .2, 2.2);
  vec3 screen = uZone[0] * a.r + uZone[1] * a.g + uZone[2] * a.b + uZone[3] * b.r + uZone[4] * b.g + uZone[5] * b.b;
  vec3 E = screen * lean + uLamp * c.r + uMoon * c.g + uLeak * c.b * mix(teeth(vP), 1., uShutter);
  vec3 F0 = mix(vec3(uSpec), albedo, uMetal);
  float nv = clamp(dot(N, V), 0., 1.);
  vec3 F = F0 + (max(vec3(1. - rough), F0) - F0) * pow(1. - nv, 5.);
  // Where the bake says the screen is hidden, its reflection is hidden too.
  float sum = a.r + a.g + a.b + b.r + b.g + b.b;
  vec3 off = vP - vec3(uRect.xy, uWall);
  float seen = smoothstep(.02, .16, sum * (3. + dot(off, off)));
  vec3 glossy = mirror(vP, reflect(-V, N), rough) * seen;
  // Metal shows the room, not a colour of its own: approximate the room by the light that reached this spot.
#ifdef COAT
  // Magnesium fluoride: straight on it throws back violet, from the side green.
  F *= mix(vec3(.5, 1.5, .8), vec3(1.5, .55, 2.3), nv) * 1.6;
#endif
  vec3 col = albedo * (1. - uMetal) * E + F * glossy + F * E * mix(.35, 1.1, uMetal);
  col += uGlow * uTint * uLamp;
#ifdef CLOTH
  // Loose fibre stands up off the weave and catches the light along every edge.
  col += albedo * E * 1.5 * pow(1. - nv, 3.);
#endif
  // The gate is not light-tight.
  col += (albedo + .04) * spill(vP, N);
#ifdef VENT
  // Behind the slots a set of slats, and behind them the lamp. Both are found by following the look inside.
  vec3 c0 = vec3(.32, .882, 1.2), in0 = abs(vP - c0);
  if (max(in0.x, in0.z) < .134 && in0.y < .024) {
    vec3 D = -V, near = vP + D * dot(c0 - vP, D) - c0; float d = length(near * vec3(1., .5, 1.));
    float deep = .013 / max(in0.x > in0.z ? abs(D.x) : abs(D.z), .22), y = fract((vP.y + D.y * deep) / .0086);
    float gap = smoothstep(.40, .52, y) * smoothstep(.98, .88, y), lip = smoothstep(.36, .42, y) * smoothstep(.50, .42, y);
    vec3 lit = vec3(1., .56, .25) * (.07 + .62 * exp(-d * d / .0040)) + vec3(1., .84, .62) * 3.4 * exp(-d * d / .00026);
    col += uLeak * lit * (.05 + gap + .45 * lip);
  }
#endif
#ifdef PITS
  // The slots are cut through thick metal: of each pair of walls, one is turned to the lamp and the other is not.
  vec2 in1 = abs(vP.xz - vec2(.32, 1.2)); float deep = smoothstep(.1420, .1360, max(in1.x, in1.y)) * step(.856, vP.y) * step(vP.y, .908);
  col += deep * uLeak * vec3(.95, .50, .21) * pow(max(dot(G, normalize(vec3(.32, .882, 1.2) - vP)), 0.), .8) * .9;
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
  const defines: Record<string, string> = Object.fromEntries(
    (EXTRA[name] ?? []).map((k) => [k, '']),
  );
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
