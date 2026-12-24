import {
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  BufferAttribute,
  Sphere,
  Vector3,
} from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

interface Entry {
  atlas: 'room' | 'near';
  material: string;
  count: number;
  indices: number;
  lo: [number, number, number];
  size: number;
  uv: number;
  v: [number, number];
  i: [number, number];
}

export interface Part extends Entry {
  geometry: BufferGeometry;
}

/** Peak light of every baked channel, to undo the 8-bit scaling. */
export type Peaks = Record<string, [number, number, number]>;

type Three = [Uint32Array<ArrayBuffer>, Uint32Array<ArrayBuffer>, Uint32Array<ArrayBuffer>];

/** Twenty bytes a vertex: quantised in art/pack.mjs, unpacked on the GPU by scale and offset. */
export async function unpack(url: string): Promise<{ parts: Part[]; light: Peaks }> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`room ${answer.status}`);
  const [data] = await Promise.all([answer.arrayBuffer(), MeshoptDecoder.ready]);
  const length = new DataView(data).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, length))) as {
    parts: Entry[];
    light: Peaks;
  };
  const start = Math.ceil((4 + length) / 4) * 4;
  const parts: Part[] = [];
  let since = performance.now();
  for (const entry of head.parts) {
    // Forty pieces of furniture are carried in with pauses: somebody is reading the page meanwhile.
    if (performance.now() - since > 6) {
      await new Promise((ok) => setTimeout(ok, 0));
      since = performance.now();
    }
    const stream = new Uint8Array(entry.count * 20);
    MeshoptDecoder.decodeVertexBuffer(
      stream,
      entry.count,
      20,
      new Uint8Array(data, start + entry.v[0], entry.v[1]),
    );
    const index = new Uint8Array(entry.indices * 4);
    MeshoptDecoder.decodeIndexBuffer(
      index,
      entry.indices,
      4,
      new Uint8Array(data, start + entry.i[0], entry.i[1]),
    );
    // Twenty bytes are five words: place and paint, slope, cloth, light. Each goes to the card on its own.
    const words = new Uint32Array(stream.buffer);
    const place = new Uint32Array(entry.count * 2);
    const [slope, cloth, light] = [0, 1, 2].map(() => new Uint32Array(entry.count)) as Three;
    const vary = new Uint8Array(entry.count * 2);
    for (let i = 0, w = 0; i < entry.count; i++, w += 5) {
      place[i * 2] = words[w] ?? 0;
      place[i * 2 + 1] = words[w + 1] ?? 0;
      slope[i] = words[w + 2] ?? 0;
      cloth[i] = words[w + 3] ?? 0;
      light[i] = words[w + 4] ?? 0;
      vary[i * 2] = stream[w * 4 + 6] ?? 0;
      vary[i * 2 + 1] = stream[w * 4 + 7] ?? 0;
    }
    const geometry = new BufferGeometry();
    const spaced = new InterleavedBuffer(new Uint16Array(place.buffer), 4);
    geometry.setAttribute('position', new InterleavedBufferAttribute(spaced, 3, 0, true));
    const tilt = new InterleavedBuffer(new Int8Array(slope.buffer), 4);
    geometry.setAttribute('normal', new InterleavedBufferAttribute(tilt, 3, 0, true));
    geometry.setAttribute('uv', new BufferAttribute(new Int16Array(cloth.buffer), 2, true));
    geometry.setAttribute('uv1', new BufferAttribute(new Uint16Array(light.buffer), 2, true));
    geometry.setAttribute('vary', new BufferAttribute(vary, 2, true));
    // Quantised into a unit box, so nobody has to look for its bounds.
    geometry.boundingSphere = new Sphere(new Vector3(0.5, 0.5, 0.5), 0.87);
    geometry.setIndex(new BufferAttribute(new Uint32Array(index.buffer), 1));
    parts.push({ ...entry, geometry });
  }
  return { parts, light: head.light };
}
