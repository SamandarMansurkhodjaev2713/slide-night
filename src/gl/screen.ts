import {
  BoxGeometry,
  CylinderGeometry,
  GLSL3,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { BEAM, LIGHT } from './glsl';
import type { Light } from './light';

const VERTEX = /* glsl */ `
out vec2 vT; out vec3 vP; out vec3 vN;
void main() { vT = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;

/** The picture: a slide, seen through a lens that may not have found it yet. */
const PICTURE = /* glsl */ `
${LIGHT}
${BEAM}
uniform float uFocus, uWipe, uAged, uBurn, uTilt;
uniform vec3 uWarm;
in vec2 vT; in vec3 vP; in vec3 vN;
out vec4 frag;

/** Fifty years in a loft: cyan dye goes first, blacks lift, dust settles, somebody drags it over a table. */
vec3 aged(vec3 c, vec2 uv) {
  float l = dot(c, vec3(.3, .59, .11));
  c = mix(vec3(l), c, .45) * vec3(1.02, .52, .74) + vec3(.115, .030, .062);
  float hair = 0.;
  for (int i = 0; i < 5; i++) {
    float k = float(i); vec2 p = uv - vec2(hash(vec2(k, 1.)), hash(vec2(k, 2.)));
    float a = hash(vec2(k, 3.)) * 6.28; p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
    p.y += sin(p.x * 38. + k) * .006; hair += smoothstep(.0014, .0005, abs(p.y)) * step(abs(p.x), .05 + .05 * hash(vec2(k, 4.)));
  }
  float speck = smoothstep(.985, .999, noise(uv * vec2(330., 220.))) + smoothstep(.93, .97, noise(uv * vec2(70., 48.)) * noise(uv * 23.) * 1.25);
  float scratch = smoothstep(.0009, .0002, abs(uv.x - .31 - .002 * sin(uv.y * 9.))) * step(.35, uv.y) * .6 + smoothstep(.0008, .0002, abs(uv.x - .83)) * .45;
  float stain = smoothstep(.5, .8, noise(uv * 3.2 + 4.)) * .22;
  c *= 1. - min(1., speck * .85 + hair * .8); c = mix(c, vec3(.9, .72, .78), scratch * .55); return c * (1. - stain * vec3(.1, .5, .35));
}
vec3 at(vec2 uv, float lod) {
  vec3 c = textureLod(uSlide, film(uv), lod).rgb;
  if (uAged > .5) c = mix(c, aged(c, uv), smoothstep(uWipe - .0015, uWipe + .0015, uv.x));
  if (uBurn > 0.) {
    vec2 q = (uv - vec2(.54, .46)) * vec2(1.5, 1.);
    float d = length(q) + (noise(uv * 9.) - .5) * .16 + (noise(uv * 31.) - .5) * .05, r = uBurn * .62;
    float bubble = smoothstep(.55, .9, noise(uv * 26. + uBurn * 3.)) * smoothstep(r + .26, r + .02, d);
    c = mix(c, c * vec3(1.5, .72, .28) + vec3(.10, .03, 0.), smoothstep(r + .30, r + .05, d));
    c = mix(c, vec3(1.15, .62, .2), bubble * .55);
    c = mix(c, vec3(.045, .012, .004), smoothstep(r + .075, r + .012, d));
    c = mix(c, vec3(1.5, .55, .10), smoothstep(r + .016, r + .004, d) * .8);
    c = mix(c, vec3(1.35, 1.18, .92), smoothstep(r + .002, r - .008, d));
  }
  return c;
}
/** The gate: a rounded window in cardboard, soft when the lens is lost. */
float gate(vec2 uv, float soft) {
  vec2 h = uRect.zw, p = abs(uv - .5) * 2. * h - h + .022; float d = length(max(p, 0.)) + min(max(p.x, p.y), 0.) - .022;
  return smoothstep(.004 + soft, -.004 - soft, d);
}
void main() {
  // The lens turns the slide over, so a mount going up sends its picture down.
  vec2 uv = vT; uv = mat2(cos(uTilt), -sin(uTilt), sin(uTilt), cos(uTilt)) * (uv - .5) + .5; uv.y += uDrop;
  float blur = abs(uFocus) * .05;
  vec3 c = vec3(0); float g = gate(uv, blur * 1.4), n = 0.;
  if (blur < .0006) c = at(uv, 0.);
  else {
    float a = hash(gl_FragCoord.xy) * 6.28;
    for (int i = 0; i < 28; i++) {
      float r = sqrt((float(i) + .5) / 28.); a += 2.399963;
      vec2 o = vec2(cos(a), sin(a) * uRect.z / uRect.w) * r * blur; float w = .75 + .5 * r;
      c += at(uv + o, clamp(log2(blur * 1536. * .22), 0., 7.)) * w; n += w;
    }
    c /= n;
  }
  float soft = 1.2 + 26. * blur;
  vec2 m = vT - .5; float hot = 1.08 - .62 * dot(m, m);
  // Glass-beaded cloth that lives rolled up: a fine tooth, faint waves across, a curl along both edges.
  vec2 s0 = vP.xy - uRect.xy; float side = abs(s0.x) / uRect.z;
  float weave = .955 + .06 * noise(vP.xy * 700.) + .035 * noise(vP.xy * vec2(260., 40.));
  weave *= 1. + .022 * sin(s0.y * 17. + 1.6 * noise(vP.xy * 2.1)) * (.4 + .6 * side) - .05 * smoothstep(.86, 1., side) + .02 * noise(vP.xy * vec2(3., 9.));
  c *= g * hot * weave * uWarm * hand(vT, soft) * uShutter * uGain;
  // Stray light: matte white cloth is never quite black, even between slides.
  vec3 stray = uLamp * .2 + uMoon * .012 + (uZone[1] + uZone[4]) * .012;
  stray += uLeak * (1. - uShutter) * .0024 * teeth(vP);
  frag = vec4(c + stray * weave * .8, 1.);
}`;

/** Black masking, roller tube, tripod: things that only have to be there. */
const PLAIN = /* glsl */ `
${LIGHT}
uniform vec3 uTint; uniform float uRough, uSpec;
in vec2 vT; in vec3 vP; in vec3 vN;
out vec4 frag;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP); float f = pow(1. - clamp(dot(N, V), 0., 1.), 5.);
  vec3 E = zones(vP, N, 0.) + uLamp * (.16 + .16 * N.y + .1 * N.z) + uMoon * .02 * (1. + N.z);
  frag = vec4(uTint * E + (uSpec + (1. - uSpec) * f * (1. - uRough)) * (E * .8 + mirror(vP, reflect(-V, N), uRough)), 1.);
}`;

export function plain(light: Light, tint: [number, number, number], rough = 0.5, spec = 0.045) {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERTEX,
    fragmentShader: PLAIN,
    uniforms: {
      ...light.uniforms,
      uTint: { value: tint },
      uRough: { value: rough },
      uSpec: { value: spec },
    },
  });
}

export class Screen {
  readonly group = new Group();
  readonly picture: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly frame = new Group();
  private readonly black: ShaderMaterial;
  private readonly steel: ShaderMaterial;

  constructor(private readonly light: Light) {
    this.picture = new Mesh(
      new PlaneGeometry(1, 1),
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: PICTURE,
        uniforms: {
          ...light.uniforms,
          uFocus: { value: 1 },
          uWipe: { value: 0.5 },
          uAged: { value: 0 },
          uBurn: { value: 0 },
          uTilt: { value: 0.0035 },
          uWarm: { value: [1, 0.94, 0.84] },
        },
      }),
    );
    this.black = plain(light, [0.006, 0.006, 0.006], 0.7);
    this.steel = plain(light, [0.32, 0.31, 0.29], 0.3, 0.2);
    this.group.add(this.picture, this.frame);
    this.resize();
  }

  set(name: 'uFocus' | 'uWipe' | 'uAged' | 'uBurn' | 'uTilt', value: number): void {
    const slot = this.picture.material.uniforms[name];
    if (slot) slot.value = value;
  }

  /** Rebuilt when the picture turns from landscape to portrait. */
  resize(): void {
    const r = this.light.rect();
    const z = this.light.uniforms['uWall']?.value as number;
    this.picture.position.set(r.x, r.y, z);
    this.picture.scale.set(r.z * 2, r.w * 2, 1);
    this.clear();
    const [w, h] = [r.z * 2, r.w * 2];
    const put = (
      g: BoxGeometry | CylinderGeometry,
      x: number,
      y: number,
      dz: number,
      m = this.black,
    ) => {
      const mesh = new Mesh(g, m);
      mesh.position.set(r.x + x, r.y + y, z + dz);
      this.frame.add(mesh);
      return mesh;
    };
    const b = 0.045;
    put(new BoxGeometry(b, h + b * 2, 0.006), -w / 2 - b / 2, 0, 0);
    put(new BoxGeometry(b, h + b * 2, 0.006), w / 2 + b / 2, 0, 0);
    put(new BoxGeometry(w, b, 0.006), 0, h / 2 + b / 2, 0);
    put(new BoxGeometry(w, b, 0.006), 0, -h / 2 - b / 2, 0);
    const across = (radius: number, y: number, length: number, m = this.steel) => {
      put(new CylinderGeometry(radius, radius, length, 20), 0, y, -0.005, m).rotation.z =
        Math.PI / 2;
    };
    across(0.011, h / 2 + b + 0.008, w + 0.12);
    across(0.03, -h / 2 - b - 0.03, w + 0.16);
    const foot = r.y - h / 2 - b - 0.03;
    put(
      new CylinderGeometry(0.012, 0.012, h + foot, 16),
      0,
      (h / 2 + b) / 2 - (h / 2 + foot) / 2 + 0.02,
      -0.05,
      this.steel,
    );
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094 + 0.52;
      const leg = put(
        new CylinderGeometry(0.008, 0.008, foot * 1.02, 12),
        Math.cos(a) * foot * 0.36,
        -r.y + foot * 0.42,
        -0.05 + Math.sin(a) * foot * 0.36,
        this.steel,
      );
      leg.rotation.set(-Math.sin(a) * 0.68, 0, Math.cos(a) * 0.68);
    }
  }

  private clear(): void {
    for (const child of [...this.frame.children]) {
      if (child instanceof Mesh) (child.geometry as BoxGeometry).dispose();
      this.frame.remove(child);
    }
  }

  dispose(): void {
    this.clear();
    this.picture.geometry.dispose();
    this.picture.material.dispose();
    this.black.dispose();
    this.steel.dispose();
  }
}
