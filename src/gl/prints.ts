import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  GLSL3,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
} from 'three';
import { LIGHT } from './glsl';
import type { Light } from './light';
import { SPILL } from './surface';

const VERTEX = /* glsl */ `
out vec2 vT; out vec3 vP; out vec3 vN;
void main() { vT = uv; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;

const FRAGMENT = /* glsl */ `
${LIGHT}
${SPILL}
uniform sampler2D uInk; uniform float uGlass;
in vec2 vT; in vec3 vP; in vec3 vN;
out vec4 frag;
void main() {
  vec4 ink = texture(uInk, vT); if (ink.a < .02) discard;
  vec3 N = normalize(vN), V = normalize(cameraPosition - vP);
  vec3 E = zones(vP, N, .3) + uLamp * (.34 + .3 * max(0., N.y)) + uMoon * .03 + spill(vP, N) * 1.4;
  float f = .04 + .96 * pow(1. - clamp(dot(N, V), 0., 1.), 5.);
  frag = vec4(ink.rgb / max(ink.a, .01) * E + uGlass * f * (mirror(vP, reflect(-V, N), .06) + E * .5), ink.a);
}`;

const sheet = (
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
): CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

/** Everything that was printed, engraved, stuck on or framed. The room is modelled, its writing is not. */
export class Prints {
  readonly group = new Group();
  private readonly dial: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly made: Mesh<BufferGeometry, ShaderMaterial>[] = [];

  constructor(
    private readonly light: Light,
    photos: readonly Texture[],
  ) {
    this.dial = this.add(ring(0.12, 0.1262, 160), this.numbers(), 0);
    this.dial.position.set(0.32, 0.9766, 1.2);
    this.plate();
    this.badge();
    this.tape();
    this.gummed('JUL 76', 0.5751, 0.762, 1.3879, 0.3);
    this.gummed('1971 ?', 0.5691, 0.8072, 1.3892, 0.12);
    const spots = [
      [1.62, -1.42, 0.36, 0.49],
      [1.72, -1.92, 0.26, 0.26],
      [1.36, -2.0, 0.18, 0.24],
    ] as const;
    photos.forEach((photo, i) => {
      const spot = spots[i];
      if (!spot) return;
      const [y, z, w, h] = spot;
      const m = this.add(new PlaneGeometry(w, h), framed(photo, w / h, i), 1);
      m.position.set(2.3712, y, z);
      m.rotation.y = -Math.PI / 2;
    });
  }

  /** The numbers go round with the slides. */
  set turn(angle: number) {
    this.dial.rotation.y = angle;
  }

  private add(
    g: BufferGeometry,
    ink: Texture,
    glass: number,
  ): Mesh<BufferGeometry, ShaderMaterial> {
    const m = new Mesh(
      g,
      new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        uniforms: { ...this.light.uniforms, uInk: { value: ink }, uGlass: { value: glass } },
      }),
    );
    this.group.add(m);
    this.made.push(m);
    return m;
  }

  /** One to eighty, moulded into the rim and filled with white paint that has begun to wear off. */
  private numbers(): CanvasTexture {
    return sheet(2048, 64, (g) => {
      g.fillStyle = 'rgba(226,220,204,.92)';
      g.font = '700 25px Overpass, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (let i = 0; i < 80; i++)
        g.fillText(String(i + 1), ((i % 40) + 0.5) * 51.2, i < 40 ? 17 : 49);
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(0,0,0,${Math.random() * 0.5})`;
        g.fillRect(Math.random() * 2048, Math.random() * 64, 2 + Math.random() * 12, 1.4);
      }
    });
  }

  /** Silk-screened on the back, where the switches are. */
  private plate(): void {
    const ink = sheet(624, 400, (g) => {
      g.fillStyle = 'rgba(18,16,14,.9)';
      g.textAlign = 'center';
      g.font = '700 25px Overpass, sans-serif';
      g.fillText('LAMP', 168, 92);
      g.fillText('FOCUS', 426, 92);
      g.font = '600 19px Overpass, sans-serif';
      g.fillText('off', 108, 222);
      g.fillText('on', 228, 222);
      g.fillText('near', 360, 222);
      g.fillText('far', 490, 222);
      g.textAlign = 'left';
      g.fillText('220 V~  50 Hz  250 W', 40, 340);
      g.fillText('No. 0744 18', 40, 366);
      g.textAlign = 'right';
      g.font = '500 16px Overpass, sans-serif';
      g.fillText('Let the fan run', 588, 340);
      g.fillText('before you unplug', 588, 362);
      g.fillRect(330, 70, 60, 2);
      g.fillRect(462, 70, 60, 2);
    });
    this.add(new PlaneGeometry(0.078, 0.05), ink, 0).position.set(0.41, 0.882, 1.34475);
  }

  private badge(): void {
    const ink = sheet(512, 96, (g) => {
      g.fillStyle = 'rgba(16,15,14,.94)';
      g.beginPath();
      g.roundRect(4, 4, 504, 88, 14);
      g.fill();
      g.strokeStyle = 'rgba(210,205,192,.8)';
      g.lineWidth = 3;
      g.stroke();
      g.fillStyle = 'rgba(222,216,202,.95)';
      g.textBaseline = 'middle';
      g.font = '400 44px Chango, sans-serif';
      g.fillText('Slide Night', 28, 50);
      g.textAlign = 'right';
      g.font = '700 44px Overpass, sans-serif';
      g.fillText('80', 484, 52);
    });
    const m = this.add(new PlaneGeometry(0.064, 0.012), ink, 0.6);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0.232, 0.92835, 1.3385);
  }

  /** Whoever owned it last ran out of patience with loose slides. */
  private tape(): void {
    const ink = sheet(384, 112, (g) => {
      g.fillStyle = 'rgba(201,178,128,.95)';
      g.beginPath();
      g.moveTo(6, 6);
      for (let i = 0; i <= 12; i++) g.lineTo(376 + (i % 2) * 6, 6 + (i * 100) / 12);
      for (let i = 12; i >= 0; i--) g.lineTo(6 + (i % 2) * 6, 6 + (i * 100) / 12);
      g.fill();
      for (let i = 0; i < 90; i++) {
        g.fillStyle = `rgba(${i % 2 ? '120,92,48' : '236,220,180'},.16)`;
        g.fillRect(Math.random() * 384, 6, 1 + Math.random() * 3, 100);
      }
      g.fillStyle = 'rgba(30,38,84,.9)';
      g.font = '600 44px Overpass, sans-serif';
      g.translate(34, 72);
      g.rotate(-0.03);
      g.fillText('JUL 76   1-80', 0, 0);
    });
    const m = this.add(new PlaneGeometry(0.058, 0.0165), ink, 0);
    m.rotation.set(-Math.PI / 2, 0, 0.07);
    m.position.set(0.405, 0.92835, 1.336);
  }

  /** On the ends of the slide boxes. The upper one explains where the eleventh slide came from. */
  private gummed(text: string, x: number, y: number, z: number, turn: number): void {
    const ink = sheet(256, 60, (g) => {
      g.fillStyle = 'rgba(34,40,82,.88)';
      g.font = '600 40px Overpass, sans-serif';
      g.textAlign = 'center';
      g.translate(128, 44);
      g.rotate(-0.02);
      g.fillText(text, 0, 0);
    });
    const m = this.add(new PlaneGeometry(0.048, 0.0112), ink, 0);
    m.position.set(x, y, z);
    m.rotation.y = turn;
  }

  dispose(): void {
    for (const m of this.made) {
      m.geometry.dispose();
      (m.material.uniforms['uInk']?.value as Texture).dispose();
      m.material.dispose();
    }
  }
}

/** A flat band, two rows of texture end to end. */
function ring(inner: number, outer: number, steps: number): BufferGeometry {
  const at: number[] = [];
  const uv: number[] = [];
  const up: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < steps; i++)
    for (const k of [i, i + 1]) {
      const a = Math.PI + ((k - steps / 160) / steps) * Math.PI * 2;
      const half = i < steps / 2 ? 0 : 1;
      const u = (k / steps) * 2 - half;
      // Row one is the upper half of the sheet. Read from outside, so the outer edge is the foot of the figures.
      for (const [r, v] of [
        [inner, 1 - half * 0.5],
        [outer, 0.5 - half * 0.5],
      ] as const) {
        at.push(Math.cos(a) * r, 0, -Math.sin(a) * r);
        uv.push(u, v);
        up.push(0, 1, 0);
      }
    }
  for (let i = 0; i < steps; i++) {
    const b = i * 4;
    index.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(up), 3));
  g.setIndex(index);
  return g;
}

/** A colour print behind glass, gone a little yellow, in a mount cut by hand. */
function framed(photo: Texture, ratio: number, i: number): CanvasTexture {
  const h = 320;
  const w = Math.round(h * ratio);
  return sheet(w, h, (g) => {
    g.fillStyle = '#cfc09c';
    g.fillRect(0, 0, w, h);
    const image = photo.image as HTMLImageElement;
    const m = [44, 34, 30][i] ?? 36;
    const [pw, ph] = [w - m * 2, h - m * 2 - 10];
    const part = Math.min(image.width, (image.height * pw) / ph);
    const from = (image.width - part) * ([0.5, 0.5, 0.86][i] ?? 0.5);
    g.fillStyle = '#7d6b48';
    g.fillRect(m - 2, m - 2, pw + 4, ph + 4);
    g.filter = 'sepia(.35) saturate(.8) contrast(.86) brightness(1.02)';
    g.drawImage(image, from, 0, part, image.height, m, m, pw, ph);
    g.filter = 'none';
  });
}
