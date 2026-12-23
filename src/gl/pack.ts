import {
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  BufferAttribute,
  Uint8BufferAttribute,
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
  const parts = head.parts.map((entry): Part => {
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
    const geometry = new BufferGeometry();
    const at = (T: Uint16ArrayConstructor | Int16ArrayConstructor, offset: number, size: number) =>
      new InterleavedBufferAttribute(
        new InterleavedBuffer(new T(stream.buffer), 20 / T.BYTES_PER_ELEMENT),
        size,
        offset / T.BYTES_PER_ELEMENT,
        true,
      );
    geometry.setAttribute('position', at(Uint16Array, 0, 3));
    geometry.setAttribute('uv', at(Int16Array, 12, 2));
    geometry.setAttribute('uv1', at(Uint16Array, 16, 2));
    const normal = new Int8Array(entry.count * 3);
    const vary = new Uint8Array(entry.count * 2);
    const signed = new Int8Array(stream.buffer);
    for (let i = 0; i < entry.count; i++) {
      for (let k = 0; k < 3; k++) normal[i * 3 + k] = signed[i * 20 + 8 + k] ?? 0;
      vary[i * 2] = stream[i * 20 + 6] ?? 0;
      vary[i * 2 + 1] = stream[i * 20 + 7] ?? 0;
    }
    geometry.setAttribute('normal', new BufferAttribute(normal, 3, true));
    geometry.setAttribute('vary', new Uint8BufferAttribute(vary, 2, true));
    geometry.setIndex(new BufferAttribute(new Uint32Array(index.buffer), 1));
    return { ...entry, geometry };
  });
  return { parts, light: head.light };
}
