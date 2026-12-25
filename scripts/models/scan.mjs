// scan.mjs — turns a downloaded scan (GLB, OBJ or a packed Poly Haven module) into a game model:
// metres, origin on the floor in the middle, +Z front, few triangles, small WebP textures.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO, Document, Accessor } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { flatten, join, dedup, prune, weld, simplify, textureCompress, quantize, dequantize, unpartition, clearNodeTransform, transformMesh, metalRough, unweld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** A Wavefront OBJ with one texture (Google Scanned Objects: Z up). */
export async function readObj(dir) {
  const V = [], VT = [], VN = [], map = new Map(), pos = [], uv = [], nor = [], idx = [];
  for (const line of fs.readFileSync(path.join(dir, 'visual_geometry.obj'), 'utf8').split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') V.push([+p[1], +p[3], -p[2]]);
    else if (p[0] === 'vt') VT.push([+p[1], 1 - +p[2]]);
    else if (p[0] === 'vn') VN.push([+p[1], +p[3], -p[2]]);
    else if (p[0] === 'f') {
      const v = p.slice(1).map((key) => {
        if (!map.has(key)) {
          const [a, b, c] = key.split('/').map(Number);
          map.set(key, pos.length / 3);
          pos.push(...V[a - 1]); uv.push(...(VT[b - 1] ?? [0, 0])); if (c) nor.push(...VN[c - 1]);
        }
        return map.get(key);
      });
      for (let i = 2; i < v.length; i++) idx.push(v[0], v[i - 1], v[i]);
    }
  }
  const doc = new Document(); const buf = doc.createBuffer();
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const tex = doc.createTexture('base').setImage(fs.readFileSync(path.join(dir, 'texture.png'))).setMimeType('image/png');
  const mat = doc.createMaterial('scan').setBaseColorTexture(tex).setRoughnessFactor(0.75).setMetallicFactor(0);
  const prim = doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(idx)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)));
  if (nor.length === pos.length) prim.setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)));
  doc.createScene().addChild(doc.createNode('scan').setMesh(doc.createMesh('scan').addPrimitive(prim)));
  return doc;
}
export async function read(src) {
  if (src.endsWith('.js')) { // Poly Haven models packed as ES modules (base64)
    const text = fs.readFileSync(src, 'utf8'); const b64 = text.match(/["'`]([A-Za-z0-9+/=]{200,})["'`]/)[1];
    return io.readBinary(new Uint8Array(Buffer.from(b64, 'base64')));
  }
  if (fs.statSync(src).isDirectory()) return readObj(src);
  return io.read(src);
}

/** Everything in world space, as a list of {prim, mat}; the node graph is thrown away. */
export async function normalise(doc) {
  const root = doc.getRoot();
  root.listAnimations().forEach((a) => a.dispose()); root.listSkins().forEach((s) => s.dispose());
  await doc.transform(unpartition(), dequantize(), flatten());
  const scene = root.listScenes()[0];
  for (const node of scene.listChildren()) {
    if (!node.getMesh()) { node.dispose(); continue; }
    if (node.getMesh().listParents().filter((p) => p.propertyType === 'Node').length > 1) node.setMesh(node.getMesh().clone());
    clearNodeTransform(node);
  }
  return scene;
}
export function bounds(scene) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  scene.traverse((n) => { const m = n.getMesh(); if (!m) return; const t = n.getWorldTranslation();
    for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); const v = [0, 0, 0];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k] + t[k]); hi[k] = Math.max(hi[k], v[k] + t[k]); } } } });
  return { lo, hi, size: hi.map((h, k) => h - lo[k]) };
}
/** mat4, column major */
export const mat = {
  scale: (x, y = x, z = x) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  move: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  yaw: (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  pitch: (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  roll: (deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
};
export function apply(scene, m) { const seen = new Set(); scene.traverse((n) => { const me = n.getMesh(); if (me && !seen.has(me)) { seen.add(me); transformMesh(me, m); } }); }

/** Pull triangles out into separately movable nodes.
 *  parts: [{ node, pivot:[x,y,z], box:[[lo],[hi]], by:'piece'|'triangle' }] — 'piece' moves whole
 *  connected pieces whose bounds fit the box (scans keep doors and drawer fronts as own pieces). */
export function split(doc, scene, parts) {
  const buf = doc.getRoot().listBuffers()[0] ?? doc.createBuffer();
  const made = new Map(parts.map((p) => [p.node, { ...p, mesh: doc.createMesh(p.node), count: 0 }]));
  const inside = (box, lo, hi) => [0, 1, 2].every((k) => lo[k] >= box[0][k] - 1e-4 && hi[k] <= box[1][k] + 1e-4);
  for (const node of scene.listChildren()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'), index = prim.getIndices(); const n = pos.getCount();
      const ix = index ? index.getArray() : Uint32Array.from({ length: n }, (_, i) => i);
      const P = pos.getArray();
      // union-find over welded positions
      const key = new Map(), rep = new Int32Array(n), up = new Int32Array(n);
      for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 5e3)},${Math.round(P[i * 3 + 1] * 5e3)},${Math.round(P[i * 3 + 2] * 5e3)}`; if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); up[i] = i; }
      const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
      for (let t = 0; t < ix.length; t += 3) { const a = find(rep[ix[t]]), b = find(rep[ix[t + 1]]), c = find(rep[ix[t + 2]]); up[b] = a; up[find(c)] = find(a); }
      const box = new Map();
      for (let i = 0; i < n; i++) { const r = find(rep[i]); let b = box.get(r); if (!b) box.set(r, b = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }); for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], P[i * 3 + k]); b.hi[k] = Math.max(b.hi[k], P[i * 3 + k]); } }
      const keep = [], out = new Map();
      for (let t = 0; t < ix.length; t += 3) {
        const tri = [ix[t], ix[t + 1], ix[t + 2]]; let dest = null;
        const b = box.get(find(rep[tri[0]]));
        for (const p of parts) {
          if (p.not && inside(p.not, b.lo, b.hi)) continue;
          if (p.by === 'triangle') { const lo = [0, 1, 2].map((k) => Math.min(...tri.map((i) => P[i * 3 + k]))), hi = [0, 1, 2].map((k) => Math.max(...tri.map((i) => P[i * 3 + k]))); if (inside(p.box, lo, hi)) { dest = p; break; } }
          else if (inside(p.box, b.lo, b.hi)) { dest = p; break; }
        }
        if (dest) { if (!out.has(dest.node)) out.set(dest.node, []); out.get(dest.node).push(...tri); } else keep.push(...tri);
      }
      for (const [name, tris] of out) {
        const part = made.get(name); const np = doc.createPrimitive().setMaterial(prim.getMaterial());
        const map = new Map(), order = []; const ni = tris.map((i) => { if (!map.has(i)) { map.set(i, order.length); order.push(i); } return map.get(i); });
        for (const sem of prim.listSemantics()) { const a = prim.getAttribute(sem), sz = a.getElementSize(), arr = new Float32Array(order.length * sz), v = [];
          order.forEach((i, j) => { a.getElement(i, v); for (let k = 0; k < sz; k++) arr[j * sz + k] = v[k] - (sem === 'POSITION' ? part.pivot[k] : 0); });
          np.setAttribute(sem, doc.createAccessor().setType(a.getType()).setArray(arr).setBuffer(buf)); }
        np.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(ni)).setBuffer(buf));
        part.mesh.addPrimitive(np); part.count += tris.length / 3;
      }
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)).setBuffer(buf));
    }
  }
  for (const [name, p] of made) { if (!p.count) { console.warn('  ! nothing matched part', name); continue; } scene.addChild(doc.createNode(name).setMesh(p.mesh).setTranslation(p.pivot)); }
  return Object.fromEntries([...made].map(([k, v]) => [k, v.count]));
}
/** List loose pieces with their bounds: how you find the numbers for `split`. */
export function pieces(scene, min = 0.03) {
  const res = [];
  for (const node of scene.listChildren()) for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    const pos = prim.getAttribute('POSITION'), P = pos.getArray(), n = pos.getCount(); const ix = prim.getIndices().getArray();
    const key = new Map(), rep = new Int32Array(n), up = new Int32Array(n);
    for (let i = 0; i < n; i++) { const k = `${Math.round(P[i * 3] * 5e3)},${Math.round(P[i * 3 + 1] * 5e3)},${Math.round(P[i * 3 + 2] * 5e3)}`; if (!key.has(k)) key.set(k, i); rep[i] = key.get(k); up[i] = i; }
    const find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let t = 0; t < ix.length; t += 3) { const a = find(rep[ix[t]]), b = find(rep[ix[t + 1]]); up[b] = a; up[find(rep[ix[t + 2]])] = find(a); }
    const box = new Map();
    for (let i = 0; i < n; i++) { const r = find(rep[i]); let b = box.get(r); if (!b) box.set(r, b = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], m: prim.getMaterial()?.getName() }); for (let k = 0; k < 3; k++) { b.lo[k] = Math.min(b.lo[k], P[i * 3 + k]); b.hi[k] = Math.max(b.hi[k], P[i * 3 + k]); } }
    for (const b of box.values()) if (Math.max(...b.hi.map((h, k) => h - b.lo[k])) >= min) res.push(b);
  }
  return res.sort((a, b) => b.hi.reduce((s, h, k) => s + h - b.lo[k], 0) - a.hi.reduce((s, h, k) => s + h - a.lo[k], 0));
}
/** A plain box (drawer interiors and the like) in an existing or new node. */
export function addBox(doc, scene, nodeName, lo, hi, color, { roughness = 0.8, metallic = 0, open = null } = {}) {
  const buf = doc.getRoot().listBuffers()[0]; let node = scene.listChildren().find((n) => n.getName() === nodeName);
  if (!node) { node = doc.createNode(nodeName).setMesh(doc.createMesh(nodeName)); scene.addChild(node); }
  const t = node.getTranslation(); const L = lo.map((v, k) => v - t[k]), H = hi.map((v, k) => v - t[k]);
  const name = `flat_${color}`; let m = doc.getRoot().listMaterials().find((x) => x.getName() === name);
  if (!m) { const c = [1, 3, 5].map((i) => (parseInt(color.slice(i, i + 2), 16) / 255) ** 2.2); m = doc.createMaterial(name).setBaseColorFactor([...c, 1]).setRoughnessFactor(roughness).setMetallicFactor(metallic).setDoubleSided(!!open); }
  const pos = [], nor = [], idx = [], uv = [];
  const face = (n, a, b, c, d) => { const i = pos.length / 3; pos.push(...a, ...b, ...c, ...d); for (let k = 0; k < 4; k++) nor.push(...n); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  const [x0, y0, z0] = L, [x1, y1, z1] = H;
  if (open !== '+z') face([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
  face([0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
  face([1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  face([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  if (open !== '+y') face([0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  face([0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  node.getMesh().addPrimitive(doc.createPrimitive().setMaterial(m).setIndices(acc('SCALAR', new Uint32Array(idx))).setAttribute('POSITION', acc('VEC3', new Float32Array(pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(nor))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv))));
}
export const triangles = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);

/** Simplify, shrink textures, quantise, write. */
export async function finish(doc, out, { tris = 6000, tex = 512, normalTex = tex, quality = 82, dropNormal = false, error = 0.01 } = {}) {
  const root = doc.getRoot();
  root.listExtensionsUsed().filter((e) => /meshopt|draco/i.test(e.extensionName)).forEach((e) => e.dispose());
  for (const m of root.listMaterials()) {
    m.setOcclusionTexture(null); // the game's light has no use for a second UV fetch
    if (m.getAlphaMode() === 'BLEND' && !/glass/i.test(m.getName())) m.setAlphaMode('OPAQUE').setDoubleSided(true); // some scans call solid wood see-through
    if (dropNormal) m.setNormalTexture(null);
    for (const e of m.listExtensions()) if (!/transmission|emissive|unlit|clearcoat/i.test(e.extensionName)) m.setExtension(e.extensionName, null);
  }
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) for (const s of p.listSemantics()) if (/TANGENT|TEXCOORD_[1-9]|COLOR_[1-9]|JOINTS|WEIGHTS/.test(s)) p.setAttribute(s, null);
  await doc.transform(prune(), dedup(), weld());
  const before = triangles(doc);
  if (before > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / before, error, lockBorder: false }));
  if (triangles(doc) > tris * 1.35) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / triangles(doc), error: error * 4 }));
  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tex, tex], quality, slots: /^(?!normalTexture).*$/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [normalTex, normalTex], quality: 88, slots: /^normalTexture$/ }),
    prune({ keepLeaves: false }), dedup(), join({ keepNamed: true }),
  );
  // Quantising moves a node's origin; a door must keep turning around its hinge, so its mesh gets a carrier.
  for (const n of root.listNodes()) if (n.getMesh() && n.getTranslation().some((v) => v)) { n.addChild(doc.createNode('').setMesh(n.getMesh())); n.setMesh(null); }
  await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
  await io.write(out, doc);
  return { tris: Math.round(triangles(doc)), before: Math.round(before), kb: Math.round(fs.statSync(out).size / 1024) };
}
