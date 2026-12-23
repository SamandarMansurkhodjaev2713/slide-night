import {
  type BufferGeometry,
  Color,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { LIGHT } from './glsl';
import type { Light } from './light';
import type { Atlas } from './surface';

const VERTEX = /* glsl */ `
in vec2 uv1; in float shell;
uniform float uUv, uLong, uTime, uBreath, uTwitch, uCat;
uniform vec3 uEar;
out vec3 vP; out vec3 vN; out vec2 vT; out vec2 vL; out vec3 vO; out float vH;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vO = w.xyz; vec3 p = w.xyz;
  if (uCat > .5) {
    // Ribs, not the whole animal: breath is strongest along the back and gone at the floor.
    p += n * .0042 * uBreath * smoothstep(.05, .16, p.y);
    float e = smoothstep(.034, .0, length(p - uEar)); p += e * uTwitch * vec3(-.010, -.004, .010);
  }
  float curl = shell * shell;
  vec3 comb = uCat > .5 ? normalize(cross(n, vec3(0, 1, 0)) + vec3(0, -.55, 0)) : vec3(sin(p.x * 31. + p.z * 11.), 0, cos(p.z * 27. - p.x * 9.));
  p += n * shell * uLong + comb * curl * uLong * (uCat > .5 ? .75 : .55);
  vP = p; vN = n; vT = uv * uUv; vL = uv1; vH = shell;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

const FRAGMENT = /* glsl */ `
${LIGHT}
uniform sampler2D uA, uB, uC;
uniform vec3 uPeakA, uPeakB, uPeakC, uDark, uFair, uHeart;
uniform float uCat, uDense;
in vec3 vP; in vec3 vN; in vec2 vT; in vec2 vL; in vec3 vO; in float vH;
out vec4 frag;
vec3 light(sampler2D t, vec3 peak) { return pow(texture(t, vL).rgb, vec3(2.4)) * peak; }
void main() {
  vec2 g = vT * uDense, id = floor(g), f = fract(g) - .5;
  float r = hash(id), tall = .45 + .55 * hash(id + 7.3);
  vec2 off = (vec2(hash(id + 2.1), hash(id + 5.7)) - .5) * .5;
  float thick = (uCat > .5 ? .62 : .60) * (1. - vH / tall);
  if (vH > .001 && length(f - off) > thick) discard;
  vec3 col;
  if (uCat > .5) {
    vec3 q = vO - uHeart; float a = atan(q.z, q.x), d = length(q.xz);
    float s = sin(a * 9. + noise(vO.xz * 38.) * 2.6 + d * 14.) * .5 + .5;
    col = mix(uFair, uDark, smoothstep(.45, .75, s) * smoothstep(.02, .09, q.y + .06)); col *= .7 + .6 * r;
  } else {
    float d = length(vO.xz - uHeart.xz) + (noise(vO.xz * 40.) - .5) * .03;
    col = d < .34 ? vec3(.62, .50, .32) : d < .60 ? vec3(.20, .055, .025) : d < .88 ? vec3(.50, .24, .06) : vec3(.27, .075, .03);
    col *= .55 + .8 * r;
  }
  vec3 a = light(uA, uPeakA), b = light(uB, uPeakB), c = light(uC, uPeakC);
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN);
  vec3 S = normalize(vec3(uRect.xy, uWall) - vP);
  vec3 screen = uZone[0] * a.r + uZone[1] * a.g + uZone[2] * a.b + uZone[3] * b.r + uZone[4] * b.g + uZone[5] * b.b;
  vec3 E = screen + uLamp * c.r + uMoon * c.g + uLeak * c.b;
  // Hair lets light through: with the screen behind it the outline burns.
  float back = pow(max(0., dot(-V, S)), 3.) * pow(1. - abs(dot(N, V)), 2.);
  vec3 rim = zones(vP, normalize(N + S * 1.2), .35) * back * (uCat > .5 ? 2.4 : .5) * vH;
  frag = vec4(col * E * mix(.28, 1.25, vH) + (col * .6 + .14) * rim, 1.);
}`;

export class Fur {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  constructor(
    source: BufferGeometry,
    uvScale: number,
    kind: 'cat' | 'rug',
    shells: number,
    light: Light,
    atlas: Atlas,
  ) {
    const geometry = new InstancedBufferGeometry();
    geometry.index = source.index;
    for (const [name, attribute] of Object.entries(source.attributes))
      geometry.setAttribute(name, attribute);
    const layer = Float32Array.from({ length: shells }, (_, i) => i / (shells - 1));
    geometry.setAttribute('shell', new InstancedBufferAttribute(layer, 1));
    geometry.instanceCount = shells;
    const cat = kind === 'cat';
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          ...light.uniforms,
          uA: { value: atlas.a },
          uB: { value: atlas.b },
          uC: { value: atlas.c },
          uPeakA: { value: atlas.peaks[0] },
          uPeakB: { value: atlas.peaks[1] },
          uPeakC: { value: atlas.peaks[2] },
          uCat: { value: cat ? 1 : 0 },
          uUv: { value: uvScale },
          uLong: { value: cat ? 0.0135 : 0.03 },
          uDense: { value: cat ? 620 : 190 },
          uBreath: { value: 0 },
          uTwitch: { value: 0 },
          uEar: { value: new Vector3(0.315, 0.165, -1.29) },
          uHeart: { value: cat ? new Vector3(0.22, 0.1, -1.18) : new Vector3(-0.05, 0, -1.05) },
          uDark: { value: new Color('#1d120c') },
          uFair: { value: new Color('#8a5630') },
        },
      }),
    );
    this.mesh.frustumCulled = false;
  }

  set(name: 'uBreath' | 'uTwitch', value: number): void {
    const slot = this.mesh.material.uniforms[name];
    if (slot) slot.value = value;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
