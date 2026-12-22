// kit.mjs — tiny modelling kit behind `npm run models`.
//
// A model is a list of rounded, coloured primitives in metres: +Z is the front, y=0 the floor.
// Everything of one finish merges into one mesh per node (colours live in the vertices), so a
// whole fridge is a handful of draw calls. `node()` starts a separately movable part whose origin
// is its hinge; the Asset Editor's "Moving parts" refer to it by name.

import { JSDOM } from 'jsdom';
import { createCanvas } from 'canvas';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// GLTFExporter wants a browser; jsdom + node-canvas are enough of one.
const { window } = new JSDOM('');
Object.assign(globalThis, { document: window.document, FileReader: window.FileReader, Blob: window.Blob, HTMLCanvasElement: window.HTMLCanvasElement });

export const C = {
  white: '#f4f1ea', cream: '#eadfc6', grey: '#9aa0a6', steel: '#b8c0c8', dark: '#2b2d33', black: '#17181c',
  wood: '#b07a48', darkwood: '#6e452a', pine: '#d3a86c', red: '#c8202f', yellow: '#f6c72b', blue: '#1f4fa3',
  teal: '#2f8f8b', green: '#4c8c3f', leaf: '#5f9e48', orange: '#e07b2c', pink: '#e56b9f', purple: '#7b4fa8',
  rust: '#8a4b2a', brass: '#c9a24a', skin: '#c98f63', arepa: '#edc065',
};

const FINISHES = {
  matte: { roughness: 0.88 },
  satin: { roughness: 0.45 },
  gloss: { roughness: 0.18 },
  metal: { roughness: 0.36, metalness: 0.25 },
  glass: { roughness: 0.08, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false },
  glow: { roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 1 },
};
const rad = THREE.MathUtils.degToRad;

/** A drawn texture; `paint(ctx, w, h)` uses the ordinary canvas API. */
export function picture(width, height, paint) {
  const canvas = window.document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  paint(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
/** Centred text that shrinks to fit. */
export function label(ctx, text, x, y, maxWidth, size, font = 'bold') {
  do ctx.font = `${font} ${size}px sans-serif`; while (ctx.measureText(text).width > maxWidth && (size -= 1) > 5);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}

export class Model {
  nodes = new Map();
  constructor() { this.node('body'); }

  /** Everything added next belongs to this part and turns around `pivot`. */
  node(name, pivot = [0, 0, 0]) {
    if (!this.nodes.has(name)) this.nodes.set(name, { pivot, groups: new Map(), pictures: [] });
    this.current = this.nodes.get(name);
    return this;
  }

  /** `opts`: finish, rot [deg x,y,z] about its own centre, shade false = no baked darkening. */
  add(geometry, [x, y, z], color, { finish = 'matte', rot, shade = true } = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const key of Object.keys(g.attributes)) if (key !== 'position' && key !== 'normal') g.deleteAttribute(key);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot.map(rad))));
    g.translate(x, y, z);
    g.userData = { color: new THREE.Color(color), shade: shade && finish !== 'glow' };
    const key = finish === 'glow' ? `glow:${color}` : finish;
    if (!this.current.groups.has(key)) this.current.groups.set(key, []);
    this.current.groups.get(key).push(g);
    return this;
  }
  /** Rounded box standing on `y`. */
  box(w, h, d, x, y, z, color, { r = 0.025, seg = 2, ...opts } = {}) {
    const radius = Math.min(r, w / 2.01, h / 2.01, d / 2.01);
    const g = radius > 0.002 ? new RoundedBoxGeometry(w, h, d, seg, radius) : new THREE.BoxGeometry(w, h, d);
    return this.add(g, [x, y + h / 2, z], color, opts);
  }
  cyl(rTop, rBottom, h, x, y, z, color, { seg = 20, ...opts } = {}) {
    return this.add(new THREE.CylinderGeometry(rTop, rBottom, h, seg), [x, y + h / 2, z], color, opts);
  }
  /** Ellipsoid centred on the point. */
  ball(rx, ry, rz, x, y, z, color, { seg = 16, ...opts } = {}) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.65)));
    g.scale(rx, ry, rz); g.computeVertexNormals();
    return this.add(g, [x, y, z], color, opts);
  }
  blob(r, x, y, z, color, { detail = 1, squash = 1, ...opts } = {}) {
    const g = new THREE.IcosahedronGeometry(r, detail); g.scale(1, squash, 1); g.computeVertexNormals();
    return this.add(g, [x, y, z], color, opts);
  }
  /** Turned profile: [[radius, height], …] from the bottom up. */
  lathe(profile, x, y, z, color, { seg = 24, ...opts } = {}) {
    return this.add(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg), [x, y, z], color, opts);
  }
  ring(radius, tube, x, y, z, color, { seg = 24, arc = 360, ...opts } = {}) {
    return this.add(new THREE.TorusGeometry(radius, tube, 8, seg, rad(arc)), [x, y, z], color, opts);
  }
  tube(points, r, color, { seg = 20, closed = false, ...opts } = {}) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed);
    return this.add(new THREE.TubeGeometry(curve, seg, r, 8, closed), [0, 0, 0], color, opts);
  }
  /** Flat outline [[x, y], …] given thickness, standing on z. */
  slab(outline, depth, x, y, z, color, { bevel = 0, ...opts } = {}) {
    const shape = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    return this.add(g, [x, y, z], color, opts);
  }
  /** A picture facing +Z (or turned by `rot`); `glow` makes it self-lit, like a screen. */
  sign(w, h, x, y, z, texture, { glow = 0, rot, finish = {} } = {}) {
    const g = new THREE.PlaneGeometry(w, h);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot.map(rad))));
    g.translate(x, y, z);
    const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7, ...finish });
    if (glow) Object.assign(material, { emissiveMap: texture, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: glow });
    this.current.pictures.push({ g, material });
    return this;
  }
  /** Runs `draw` once per item: legs, buttons, books. */
  each(items, draw) { items.forEach((item, i) => draw(item, i)); return this; }

  build() {
    const root = new THREE.Group();
    const bounds = new THREE.Box3();
    for (const { groups, pictures } of this.nodes.values()) {
      for (const g of [...[...groups.values()].flat(), ...pictures.map((p) => p.g)]) { g.computeBoundingBox(); bounds.union(g.boundingBox); }
    }
    const height = Math.max(0.01, bounds.max.y - bounds.min.y);
    for (const [name, { pivot, groups, pictures }] of this.nodes) {
      const node = new THREE.Group();
      node.name = name;
      node.position.set(...pivot);
      for (const [finish, geometries] of groups) {
        for (const g of geometries) paintVertices(g, bounds.min.y, height);
        const merged = mergeVertices(mergeGeometries(geometries), 1e-4).translate(-pivot[0], -pivot[1], -pivot[2]);
        const [kind, glowColor] = finish.split(':');
        const material = new THREE.MeshStandardMaterial({ vertexColors: kind !== 'glow', ...FINISHES[kind] });
        if (glowColor) { material.color.set(glowColor); material.emissive.set(glowColor); }
        material.name = finish;
        node.add(new THREE.Mesh(merged, material));
      }
      for (const { g, material } of pictures) node.add(new THREE.Mesh(g.translate(-pivot[0], -pivot[1], -pivot[2]), material));
      if (node.children.length) root.add(node);
    }
    root.userData.size = bounds.getSize(new THREE.Vector3());
    return root;
  }
}

/** Soft fake ambient occlusion: a little darker near the floor and on undersides. */
function paintVertices(g, floor, height) {
  const { position, normal } = g.attributes;
  const { color, shade } = g.userData;
  const colors = new Uint8Array(position.count * 4);
  for (let i = 0; i < position.count; i++) {
    const up = (position.getY(i) - floor) / height;
    const light = shade ? (0.76 + 0.24 * Math.min(1, up * 2.2)) * (normal.getY(i) < -0.3 ? 0.72 : 1) : 1;
    colors.set([color.r, color.g, color.b, 1].map((v, k) => Math.round(255 * Math.min(1, k === 3 ? 1 : v * light))), i * 4);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4, true));
}

export async function toGlb(root) {
  const result = await new GLTFExporter().parseAsync(root, { binary: true, includeCustomExtensions: false });
  return Buffer.from(result);
}
export { createCanvas, THREE };
