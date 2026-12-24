import {
  type BufferGeometry,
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
uniform float uUv, uLong;
out vec3 vP; out vec3 vN; out vec2 vT; out vec2 vL; out vec3 vO; out float vH;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vO = w.xyz; vec3 p = w.xyz;
  float curl = shell * shell;
  vec3 comb = vec3(sin(p.x * 31. + p.z * 11.), 0, cos(p.z * 27. - p.x * 9.));
  p += n * shell * uLong + comb * curl * uLong * .55;
  vP = p; vN = n; vT = uv * uUv; vL = uv1; vH = shell;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

const FRAGMENT = /* glsl */ `
${LIGHT}
uniform sampler2D uA, uB, uC;
uniform vec3 uPeakA, uPeakB, uPeakC, uHeart;
uniform float uDense;
in vec3 vP; in vec3 vN; in vec2 vT; in vec2 vL; in vec3 vO; in float vH;
out vec4 frag;
vec3 light(sampler2D t, vec3 peak) { return pow(texture(t, vL).rgb, vec3(2.4)) * peak; }
void main() {
  vec2 g = vT * uDense, id = floor(g), f = fract(g) - .5;
  float r = hash(id), tall = .45 + .55 * hash(id + 7.3);
  vec2 off = (vec2(hash(id + 2.1), hash(id + 5.7)) - .5) * .5;
  float thick = .60 * (1. - vH / tall);
  if (vH > .001 && length(f - off) > thick) discard;
  vec3 col;
  float d = length(vO.xz - uHeart.xz) + (noise(vO.xz * 40.) - .5) * .03;
  col = d < .34 ? vec3(.62, .50, .32) : d < .60 ? vec3(.20, .055, .025) : d < .88 ? vec3(.50, .24, .06) : vec3(.27, .075, .03);
  col *= .55 + .8 * r;
  vec3 a = light(uA, uPeakA), b = light(uB, uPeakB), c = light(uC, uPeakC);
  vec3 V = normalize(cameraPosition - vP), N = normalize(vN);
  vec3 S = normalize(vec3(uRect.xy, uWall) - vP);
  vec3 screen = uZone[0] * a.r + uZone[1] * a.g + uZone[2] * a.b + uZone[3] * b.r + uZone[4] * b.g + uZone[5] * b.b;
  vec3 E = screen + uLamp * c.r + uMoon * c.g + uLeak * c.b;
  // Hair lets light through: with the screen behind it the outline burns.
  float back = pow(max(0., dot(-V, S)), 3.) * pow(max(0., 1. - abs(dot(N, V))), 2.);
  vec3 rim = zones(vP, normalize(N + S * 1.2), .35) * back * .5 * vH;
  frag = vec4(col * E * mix(.28, 1.25, vH) + (col * .6 + .14) * rim, 1.);
}`;

export class Fur {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  constructor(source: BufferGeometry, uvScale: number, shells: number, light: Light, atlas: Atlas) {
    const geometry = new InstancedBufferGeometry();
    geometry.index = source.index;
    for (const [name, attribute] of Object.entries(source.attributes))
      geometry.setAttribute(name, attribute);
    const layer = Float32Array.from({ length: shells }, (_, i) => i / (shells - 1));
    geometry.setAttribute('shell', new InstancedBufferAttribute(layer, 1));
    geometry.instanceCount = shells;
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
          uUv: { value: uvScale },
          uLong: { value: 0.03 },
          uDense: { value: 190 },
          uHeart: { value: new Vector3(-0.05, 0, -1.05) },
        },
      }),
    );
    this.mesh.frustumCulled = false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
