// .work/room.glb -> public/room/room.bin: quantised streams, packed by meshopt.
// node art/pack.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder as M } from 'meshoptimizer/encoder';
await M.ready;
const src = readFileSync(new URL('../.work/room.glb', import.meta.url));
const jl = src.readUInt32LE(12);
const g = JSON.parse(src.subarray(20, 20 + jl).toString());
const bin = src.subarray(28 + jl);
const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const read = (i) => {
  const a = g.accessors[i], v = g.bufferViews[a.bufferView], n = a.count * WIDTH[a.type];
  const at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), T = TYPES[a.componentType];
  return new T(bin.buffer.slice(bin.byteOffset + at, bin.byteOffset + at + n * T.BYTES_PER_ELEMENT));
};
const chunks = [], parts = [];
let offset = 0;
const push = (bytes) => { const o = offset; const pad = (4 - (bytes.length % 4)) % 4; chunks.push(bytes, new Uint8Array(pad)); offset += bytes.length + pad; return [o, bytes.length]; };
for (const node of g.nodes) {
  for (const p of g.meshes[node.mesh].primitives) {
    const A = p.attributes, pos = read(A.POSITION), nor = read(A.NORMAL), t0 = read(A.TEXCOORD_0), t1 = read(A.TEXCOORD_1), col = read(A.COLOR_0), n = pos.length / 3;
    const cw = col.length / n, cm = col instanceof Uint8Array ? 1 : col instanceof Uint16Array ? 1 / 257 : 255;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
    const size = Math.max(...hi.map((h, i) => h - lo[i]));
    const uvMax = Math.max(1e-6, ...Array.from(t0, Math.abs));
    const buf = new ArrayBuffer(n * 20), d = new DataView(buf);
    for (let i = 0; i < n; i++) {
      const o = i * 20;
      for (let k = 0; k < 3; k++) { d.setUint16(o + k * 2, Math.round(((pos[i * 3 + k] - lo[k]) / size) * 65535), true); d.setInt8(o + 8 + k, Math.round(nor[i * 3 + k] * 127)); }
      d.setUint8(o + 6, Math.round(col[i * cw] * cm)); d.setUint8(o + 7, Math.round(col[i * cw + 1] * cm));
      for (let k = 0; k < 2; k++) { d.setInt16(o + 12 + k * 2, Math.round((t0[i * 2 + k] / uvMax) * 32767), true); d.setUint16(o + 16 + k * 2, Math.round(t1[i * 2 + k] * 65535), true); }
    }
    const index = new Uint32Array(read(p.indices));
    const [remap, count] = M.reorderMesh(index, true, true);
    const order = new Uint8Array(count * 20), all = new Uint8Array(buf);
    for (let i = 0; i < n; i++) if (remap[i] !== 0xffffffff) order.set(all.subarray(i * 20, i * 20 + 20), remap[i] * 20);
    parts.push({ atlas: node.name, material: g.materials[p.material].name, count, indices: index.length, lo: lo.map((x) => +x.toFixed(5)), size: +size.toFixed(5), uv: +uvMax.toFixed(5), v: push(M.encodeVertexBuffer(order, count, 20)), i: push(M.encodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4)) });
  }
}
const light = JSON.parse(readFileSync(new URL('../.work/light.json', import.meta.url)));
const head = Buffer.from(JSON.stringify({ light, parts }));
const len = Buffer.alloc(4); len.writeUInt32LE(head.length);
const pad = Buffer.alloc((4 - ((4 + head.length) % 4)) % 4);
writeFileSync(new URL('../public/room/room.bin', import.meta.url), Buffer.concat([len, head, pad, ...chunks]));
console.log('room.bin', ((4 + head.length + offset) / 1024).toFixed(0), 'KB', parts.length, 'parts', parts.reduce((a, p) => a + p.indices / 3, 0), 'triangles');
