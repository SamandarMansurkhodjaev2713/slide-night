import {
  BoxGeometry,
  type BufferGeometry,
  CircleGeometry,
  GLSL3,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
} from 'three';
import { BEAM, LIGHT } from './glsl';
import type { Light } from './light';
import { MOUNT, mountGeometry, mountPrint } from './mount';

const VERTEX = /* glsl */ `
out vec3 vP; out vec3 vN; out vec3 vQ;
void main() { vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vQ = position; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Kinds: 0 painted metal, 1 cardboard, 2 film, 3 the condenser behind it. */
const FRAGMENT = /* glsl */ `
${LIGHT}
${BEAM}
uniform sampler2D uPrint; uniform vec3 uTint; uniform float uKind, uRough, uFlip;
in vec3 vP; in vec3 vN; in vec3 vQ;
out vec4 frag;
vec3 slide(float lod) { return textureLod(uSlide, film(vec2(.5)), lod).rgb; }
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP), lamp = vec3(1., .80, .55), col;
  if (uKind > 2.5) {
    // Ribbed heat glass in front of a coiled filament, thrown far out of focus.
    float r = length(vQ.xy) / .0235; vec2 k = vQ.xy / vec2(.0055, .0085); k *= k; float coil = exp(-k.x - k.y * k.y) * (.75 + .25 * sin(vQ.y * 5200.));
    col = lamp * (1.3 * smoothstep(1., .72, r) * (1. - .45 * r * r) + 2.6 * coil) * uShutter + lamp * .006;
  } else if (uKind > 1.5) {
    vec2 uv = vQ.xy / vec2(${MOUNT.w.toFixed(4)}, ${MOUNT.h.toFixed(4)}) + .5; uv.y = 1. - uv.y; // as seen from the lens: on its head
    float r = length(vQ.xy) / .024, speck = smoothstep(.93, .97, noise(uv * vec2(90., 60.)) * noise(uv * 27.) * 1.25);
    vec3 c = textureLod(uSlide, uv, 1.).rgb; vec3 G = reflect(-V, N);
    col = c * mix(lamp, vec3(1), .4) * 5.2 * (1. - .4 * r * r) * uShutter * (1. - .8 * speck) + vec3(.8, .9, 1.) * .012 * pow(max(0., G.y), 3.);
  } else {
    vec3 a = uTint; if (uKind > .5) a *= texture(uPrint, vQ.xy / ${MOUNT.side.toFixed(4)} + .5).rgb;
    // The light that matters comes through the window; what little reaches the front has bounced off the lens.
    vec3 through = mix(slide(9.), vec3(.30, .23, .17), .55) * uShutter; vec3 L = vec3(.012, .012, .034) - vP; float l = dot(L, L);
    vec3 E = through * .0062 / l * (max(0., dot(N, normalize(L))) + .12);
    vec3 B = vec3(clamp(vP.x, -.017, .017), clamp(vP.y, -.011, .011), -.004) - vP; float b = dot(B, B);
    E += lamp * uShutter * .00028 / (b + .00001) * max(0., dot(N, normalize(B)));
    E += lamp * uShutter * .30 * pow(max(0., 1. - abs(dot(N, V))), 3.) + vec3(.10, .14, .22) * .12 * (.5 + .5 * N.y);
    vec3 H = reflect(-V, N); float s = pow(max(0., dot(H, normalize(vec3(-.4, .75, .5)))), mix(60., 6., uRough));
    col = a * E + (through * .9 + vec3(.10, .13, .2) * .3) * s * mix(.35, .03, uRough);
  }
  frag = vec4(col, 1.);
}`;

const TRAVEL = 0.068;

/** Inside the projector, between the condenser and the lens. Life size, so the depth of field is honest. */
export class Gate {
  readonly scene = new Scene();
  private readonly slide: Mesh<BufferGeometry, ShaderMaterial>[] = [];
  private readonly made: Mesh<BufferGeometry, ShaderMaterial>[] = [];

  constructor(light: Light, label: { number: string; stamp: string; note: string }) {
    const material = (kind: number, tint: [number, number, number], rough = 0.5) =>
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        uniforms: {
          ...light.uniforms,
          uKind: { value: kind },
          uTint: { value: tint },
          uRough: { value: rough },
          uPrint: { value: null },
        },
      });
    const add = (g: BufferGeometry, m: ShaderMaterial, x = 0, y = 0, z = 0) => {
      const mesh = new Mesh(g, m);
      mesh.position.set(x, y, z);
      this.scene.add(mesh);
      this.made.push(mesh);
      return mesh;
    };
    const black = material(0, [0.035, 0.034, 0.033], 0.5);
    const steel = material(0, [0.42, 0.41, 0.39], 0.22);
    add(new CircleGeometry(0.0235, 48), material(3, [1, 1, 1]), 0, 0, -0.03);
    // Back plate with its aperture, the two rails, the spring that holds the slide flat.
    const plate = 0.004;
    add(new BoxGeometry(0.05, 0.12, plate), black, -0.0445, 0, -0.006);
    add(new BoxGeometry(0.05, 0.12, plate), black, 0.0445, 0, -0.006);
    add(new BoxGeometry(0.04, 0.05, plate), black, 0, 0.0385, -0.006);
    add(new BoxGeometry(0.04, 0.05, plate), black, 0, -0.0385, -0.006);
    for (const s of [-1, 1]) {
      add(new BoxGeometry(0.0032, 0.12, 0.006), steel, s * 0.0272, 0, 0);
      add(new BoxGeometry(0.0062, 0.12, 0.0012), steel, s * 0.0262, 0, 0.0034);
      add(new BoxGeometry(0.0022, 0.034, 0.0007), steel, s * 0.0218, 0.002, 0.0024).rotation.x =
        0.05;
      for (const y of [-0.031, 0.031]) {
        const screw = add(new CircleGeometry(0.0013, 20), steel, s * 0.034, y, -0.0037);
        screw.rotation.z = y * 40 + s;
      }
    }
    add(new BoxGeometry(0.052, 0.0025, 0.006), steel, 0, -0.0264, 0);
    const card = material(1, [0.8, 0.8, 0.8], 0.95);
    const print = card.uniforms['uPrint'];
    if (print) print.value = mountPrint(label.number, label.stamp, label.note);
    const mount = add(mountGeometry(), card);
    mount.rotation.z = Math.PI;
    this.slide = [mount, add(new PlaneGeometry(MOUNT.w, MOUNT.h), material(2, [1, 1, 1]))];
  }

  relabel(label: { number: string; stamp: string; note: string }): void {
    const print = this.slide[0]?.material.uniforms['uPrint'];
    if (!print) return;
    (print.value as { dispose(): void } | null)?.dispose();
    print.value = mountPrint(label.number, label.stamp, label.note);
  }

  /** 1: the slide stands in the light. 0: it is up in the tray. `over`: quarters of a turn, while it is out. */
  set(drop: number, settle: number, over: number): void {
    for (const part of this.slide) {
      part.position.y = (1 - drop) * TRAVEL * (1 - 0.45 * Math.abs(over)) + settle * 0.0006;
      part.rotation.x = (1 - drop) * 0.03 + settle * 0.012;
      part.rotation.y = over * Math.PI * 0.5;
    }
  }

  dispose(): void {
    for (const m of this.made) {
      m.geometry.dispose();
      (m.material.uniforms['uPrint']?.value as { dispose(): void } | null)?.dispose();
      m.material.dispose();
    }
  }
}
