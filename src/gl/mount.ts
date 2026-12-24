import {
  type BufferGeometry,
  CanvasTexture,
  ExtrudeGeometry,
  GLSL3,
  Path,
  ShaderMaterial,
  Shape,
  SRGBColorSpace,
} from 'three';
import { LIGHT } from './glsl';
import type { Light } from './light';

/** A 2 x 2 inch cardboard mount, in metres. */
export const MOUNT = { side: 0.0498, thick: 0.0016, w: 0.0348, h: 0.0232 } as const;

const rounded = <T extends Path>(s: T, w: number, h: number, r: number): T => {
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w / 2, h / 2 - r);
  s.absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w / 2 + r, h / 2);
  s.absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w / 2, -h / 2 + r);
  s.absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

export function mountGeometry(): BufferGeometry {
  const shape = rounded(new Shape(), MOUNT.side, MOUNT.side, 0.0016);
  shape.holes.push(rounded(new Path(), MOUNT.w, MOUNT.h, 0.0014));
  const g = new ExtrudeGeometry(shape, {
    depth: MOUNT.thick - 0.0004,
    bevelEnabled: true,
    bevelSize: 0.0002,
    bevelThickness: 0.0002,
    bevelSegments: 2,
    curveSegments: 6,
  });
  g.translate(0, 0, -MOUNT.thick / 2 + 0.0002);
  return g;
}

let sheet: HTMLCanvasElement | null = null;
/** Flecks in the cardboard, scattered once. */
function board(): HTMLCanvasElement {
  if (sheet) return sheet;
  sheet = document.createElement('canvas');
  sheet.width = sheet.height = 512;
  const g = sheet.getContext('2d');
  for (let i = 0; g && i < 900; i++) {
    g.fillStyle = `rgba(${i % 2 ? '120,96,60' : '255,250,238'},${Math.random() * 0.09})`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 7, 1);
  }
  return sheet;
}

/** What somebody wrote on it: a number, a stamped date, a caption in pencil. */
export function mountPrint(number: string, stamp: string, note: string, size = 512): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  if (g) {
    g.scale(size / 512, size / 512);
    g.fillStyle = '#e4dcc9';
    g.fillRect(0, 0, 512, 512);
    // Every mount is cut from the same sheet of board, each a little further along.
    const [x, y] = [-Math.random() * 512, -Math.random() * 512];
    for (const [dx, dy] of [
      [0, 0],
      [512, 0],
      [0, 512],
      [512, 512],
    ] as const)
      g.drawImage(board(), x + dx, y + dy);
    g.textBaseline = 'middle';
    g.fillStyle = 'rgba(176,38,28,.82)';
    g.font = '700 34px Overpass, sans-serif';
    g.save();
    g.translate(478, 256);
    g.rotate(-Math.PI / 2 + 0.02);
    g.textAlign = 'center';
    g.fillText(stamp, 0, 0);
    g.restore();
    g.fillStyle = 'rgba(38,42,66,.86)';
    g.font = '600 36px Overpass, sans-serif';
    g.save();
    g.translate(44, 66);
    g.rotate(-0.012);
    g.fillText(note, 0, 0, 400);
    g.restore();
    g.font = '700 46px Overpass, sans-serif';
    g.fillText(number, 44, 452);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const VERTEX = /* glsl */ `
#ifdef USE_INSTANCING
in vec3 tint; out vec3 vTint;
#endif
out vec3 vP; out vec3 vN; out vec3 vQ;
void main() {
  mat4 m = modelMatrix;
#ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix; vTint = tint;
#endif
  vec4 w = m * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(m) * normal); vQ = position;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */ `
${LIGHT}
uniform sampler2D uPrint; uniform vec3 uSlot; uniform float uPicked;
in vec3 vP; in vec3 vN; in vec3 vQ;
#ifdef TINTED
in vec3 vTint;
#endif
out vec4 frag;
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP); if (!gl_FrontFacing) N = -N;
#ifdef TINTED
  vec3 a = vTint;
#else
  vec3 a = texture(uPrint, vQ.xy / ${MOUNT.side.toFixed(4)} + .5).rgb;
#endif
  // Neighbours stand 6 mm apart, so only the top edge sees the room.
  float open = mix(.10, 1., smoothstep(${(MOUNT.side / 2 - 0.013).toFixed(4)}, ${(MOUNT.side / 2).toFixed(4)}, vQ.y)); open = mix(open, 1., uPicked);
  vec3 L = uSlot - vP; float l = length(L);
  vec3 E = zones(vP, N, .25) * open + uLamp * (.18 + .30 * max(0., N.y) + .14 * max(0., -N.x)) * open + uMoon * .012 * open;
  // What comes back off the walls and the ceiling, whichever way the cardboard faces.
  E += (zones(vP, vec3(0., .3, -.954), .4) * .20 + uLamp * .06) * (.35 + .65 * open);
  E += uLeak * .010 / (l * l * 40. + .02) * max(0., dot(N, L / l) + .3);
  // Held up over the open gate: the lamp reaches the cardboard from below and glows through round the window.
  vec2 w = max(abs(vQ.xy) - vec2(.0174, .0116), 0.);
  E += uPicked * uLeak * (.0062 / (l * l + .012) + .16 * exp(-dot(w, w) * 60000.) + .03);
  frag = vec4(a * E + .03 * mirror(vP, reflect(-V, N), .5) * open, 1.);
}`;

export function mountMaterial(
  light: Light,
  print: CanvasTexture | null,
  slot: [number, number, number],
) {
  return new ShaderMaterial({
    glslVersion: GLSL3,
    // Three tells only the vertex half of a shader that it is drawn many times over.
    defines: print ? {} : { TINTED: '' },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      ...light.uniforms,
      uPrint: { value: print },
      uSlot: { value: slot },
      uPicked: { value: 0 },
    },
  });
}
