// The city: café, bar, park, library, gym, immigration office and a college of questionable standing.
import { C, Model, THREE, label, picture } from './kit.mjs';

const wide = (w, h, bg, draw) => picture(w, h, (c, W, H) => { c.fillStyle = bg; c.fillRect(0, 0, W, H); draw(c, W, H); });
const legs = (m, w, d, h, color, r = 0.025) => m.each([[-1, -1], [1, -1], [-1, 1], [1, 1]], ([sx, sz]) => m.cyl(r, r, h, (sx * w) / 2, 0, (sz * d) / 2, color, { seg: 10 }));

// ------------------------------------------------------------------ café
function cafeCounter() {
  const m = new Model();
  m.box(2, 0.86, 0.66, 0, 0, -0.02, '#7b1e24', { r: 0.03 }).box(2, 0.05, 0.75, 0, 0.86, 0, C.pine, { finish: 'satin' }).box(1.96, 0.08, 0.02, 0, 0.02, 0.32, C.dark, { r: 0 });
  m.sign(1.5, 0.42, 0, 0.45, 0.313, wide(384, 108, '#7b1e24', (c, W, H) => { c.fillStyle = '#f6e7c8'; label(c, 'Jim Nortons', W / 2, 44, 360, 58, 'italic bold'); label(c, 'Always sort of fresh', W / 2, 88, 340, 22); }));
  m.box(0.8, 0.34, 0.5, -0.52, 0.91, 0, '#dff1f4', { finish: 'glass', r: 0.02 }).box(0.76, 0.012, 0.46, -0.52, 1.07, 0, C.white, { r: 0 });
  m.each([0, 1, 2, 3, 4, 5, 6, 7], (i) => m.ring(0.045, 0.024, -0.8 + (i % 4) * 0.185, 0.945 + Math.floor(i / 4) * 0.165, i < 4 ? 0.1 : 0.05, [C.pink, C.arepa, '#5b3420', C.white][i % 4], { rot: [90, 0, 0], seg: 12 }));
  m.box(0.34, 0.1, 0.3, 0.4, 0.91, -0.05, C.dark, { finish: 'satin' }).box(0.3, 0.2, 0.03, 0.4, 1.0, -0.1, C.dark, { rot: [18, 0, 0] }).box(0.25, 0.14, 0.006, 0.4, 1.03, -0.082, '#7fe0ff', { finish: 'glow', rot: [18, 0, 0], r: 0 });
  m.cyl(0.05, 0.045, 0.12, 0.72, 0.91, 0.16, '#cfe8ee', { finish: 'glass' }).cyl(0.045, 0.042, 0.02, 0.72, 0.915, 0.16, C.brass);
  return m.sign(0.17, 0.1, 0.72, 0.97, 0.215, wide(80, 48, '#fffbe8', (c, W) => { c.fillStyle = '#333'; label(c, 'TIPS', W / 2, 16, 70, 18); label(c, '(mandatory)', W / 2, 36, 74, 12); }));
}
function espressoMachine() {
  const m = new Model();
  m.box(0.75, 0.06, 0.48, 0, 0, 0, C.dark).box(0.75, 0.4, 0.2, 0, 0.05, -0.14, C.steel, { finish: 'metal' }).box(0.75, 0.16, 0.44, 0, 0.36, 0, C.red, { finish: 'gloss', r: 0.05, seg: 3 });
  m.each([-0.2, 0.12], (x) => m.cyl(0.045, 0.045, 0.05, x, 0.31, 0.1, C.steel, { finish: 'metal' }).cyl(0.014, 0.014, 0.16, x, 0.23, 0.22, C.black, { rot: [90, 0, 0] }).cyl(0.032, 0.026, 0.06, x, 0.06, 0.1, C.white, { finish: 'gloss' }));
  return m.tube([[0.31, 0.36, 0.12], [0.33, 0.24, 0.17], [0.3, 0.12, 0.17]], 0.009, C.steel, { finish: 'metal' }).cyl(0.04, 0.04, 0.012, 0.28, 0.43, 0.215, C.white, { rot: [90, 0, 0] }).each([0, 1, 2, 3], (i) => m.cyl(0.036, 0.03, 0.06, -0.27 + i * 0.09, 0.52, -0.05, C.white, { finish: 'gloss' }));
}
function cafeTable() {
  return new Model().cyl(0.2, 0.22, 0.03, 0, 0, 0, C.dark).cyl(0.03, 0.03, 0.68, 0, 0.03, 0, C.dark).cyl(0.37, 0.37, 0.03, 0, 0.71, 0, C.pine, { seg: 32, finish: 'satin' }).box(0.09, 0.09, 0.05, 0.12, 0.74, -0.08, C.steel, { finish: 'metal' }).box(0.08, 0.05, 0.035, 0.12, 0.8, -0.08, C.white);
}
function stool() {
  return new Model().cyl(0.17, 0.2, 0.025, 0, 0, 0, C.dark).cyl(0.025, 0.025, 0.48, 0, 0.02, 0, C.steel, { finish: 'metal' }).ring(0.13, 0.012, 0, 0.18, 0, C.steel, { rot: [90, 0, 0], finish: 'metal' }).cyl(0.2, 0.19, 0.08, 0, 0.48, 0, C.red, { finish: 'satin', seg: 24 });
}
const board = (w, h, draw, bg = '#23302b') => () => new Model().box(w, h, 0.05, 0, 0, 0, C.darkwood, { r: 0.012 }).sign(w - 0.08, h - 0.08, 0, h / 2, 0.028, wide(384, Math.round((384 * (h - 0.08)) / (w - 0.08)), bg, draw));
const menuBoard = board(1.5, 0.8, (c, W) => {
  c.fillStyle = '#f7f2df'; label(c, "TODAY'S REGRETS", W / 2, 26, 340, 28); c.textAlign = 'left';
  [['Double-double', '4'], ['Triple-triple (sad)', '5'], ['Donut hole', '3'], ['Bagel, emotional', '6'], ['Water', '7']].forEach(([a, b], i) => { c.font = 'bold 20px sans-serif'; c.textAlign = 'left'; c.fillStyle = i === 4 ? '#ffb3a7' : '#f7f2df'; c.fillText(a, 26, 66 + i * 27); c.textAlign = 'right'; c.fillText(`C$${b}`, W - 26, 66 + i * 27); });
});

// ------------------------------------------------------------------ La Rumba
function barCounter() {
  const m = new Model();
  m.box(3, 1.0, 0.5, 0, 0, -0.08, C.darkwood, { r: 0.03 }).box(3, 0.06, 0.75, 0, 1.0, 0, '#3a2219', { finish: 'gloss' }).tube([[-1.45, 0.18, 0.28], [0, 0.18, 0.28], [1.45, 0.18, 0.28]], 0.022, C.brass, { finish: 'metal' }).box(2.8, 0.02, 0.01, 0, 0.92, 0.175, '#ff4fa0', { finish: 'glow', r: 0 });
  m.each([-1.1, -0.37, 0.37, 1.1], (x) => m.box(0.6, 0.55, 0.03, x, 0.3, 0.175, C.wood, { r: 0.01 }));
  m.box(0.16, 0.2, 0.16, 0.3, 1.06, -0.12, C.brass, { finish: 'metal' }).each([-0.045, 0.045], (x) => m.cyl(0.012, 0.018, 0.14, 0.3 + x, 1.26, -0.08, x < 0 ? C.red : C.yellow));
  return m.each([-1.0, -0.85, 0.95], (x, i) => m.lathe([[0.03, 0], [0.036, 0.13], [0, 0.13]], x, 1.06, 0.12, '#e6f1f4', { finish: 'glass' }).cyl(0.03, 0.026, 0.08, x, 1.065, 0.12, [C.arepa, '#8cc63f', C.pink][i], { finish: 'gloss' }));
}
function barShelf() {
  const m = new Model();
  m.box(2, 2.0, 0.05, 0, 0, -0.17, C.darkwood).each([0.02, 0.62, 1.05, 1.48], (y) => m.box(2, 0.04, 0.36, 0, y, 0, C.wood)).each([-1, 1], (s) => m.box(0.05, 2, 0.4, s * 0.975, 0, 0, C.darkwood)).box(1.8, 0.015, 0.02, 0, 1.96, -0.13, '#59d9ff', { finish: 'glow', r: 0 });
  const colors = ['#3f7a3a', '#7a4212', C.red, '#d8c26a', C.blue, '#e6f1f4', C.purple, C.orange];
  return m.each(Array.from({ length: 33 }, (_, i) => i), (i) => { const row = i % 3, x = -0.85 + Math.floor(i / 3) * 0.17, h = 0.24 + ((i * 7) % 5) * 0.018; m.lathe([[0, 0], [0.04, 0.002], [0.04, h * 0.6], [0.015, h * 0.78], [0.015, h], [0, h]], x, [0.66, 1.09, 1.52][row], 0.03, colors[(i * 5) % 8], { finish: 'gloss', seg: 12 }); });
}
function danceFloor() {
  const m = new Model().box(3, 0.03, 3, 0, 0, 0, C.dark, { r: 0 });
  const colors = ['#ff4f9a', '#4fc3ff', '#ffe14f', '#7dff8a', '#b77bff'];
  return m.each(Array.from({ length: 36 }, (_, i) => i), (i) => { const x = i % 6, z = Math.floor(i / 6); m.box(0.46, 0.012, 0.46, -1.25 + x * 0.5, 0.03, -1.25 + z * 0.5, colors[(x * 2 + z * 3) % 5], { finish: 'glow', r: 0 }); });
}
function djBooth() {
  const m = new Model();
  m.box(1.5, 0.95, 0.6, 0, 0, -0.05, C.black, { r: 0.03 }).box(1.5, 0.04, 0.75, 0, 0.95, 0, C.dark, { finish: 'satin' });
  m.sign(1.3, 0.55, 0, 0.5, 0.256, wide(260, 110, '#120d1c', (c, W, H) => { c.fillStyle = '#ff4fa0'; label(c, 'DJ PAPELES', W / 2, 42, 240, 40); c.fillStyle = '#7de0ff'; label(c, '(still waiting for his)', W / 2, 84, 230, 18); }), { glow: 1 });
  m.each([-0.4, 0.4], (x) => { m.node(x < 0 ? 'deck_left' : 'deck_right', [x, 1.0, 0]).cyl(0.17, 0.17, 0.015, x, 1.0, 0, C.black, { finish: 'gloss', seg: 28 }).cyl(0.05, 0.05, 0.017, x, 1.0, 0, x < 0 ? C.yellow : C.red).box(0.03, 0.018, 0.06, x + 0.1, 1.0, 0, C.white, { r: 0 }); });
  m.node('body').box(0.26, 0.05, 0.36, 0, 0.99, 0, C.steel, { finish: 'metal' }).each([-0.07, 0, 0.07], (x, i) => m.box(0.02, 0.02, 0.05, x, 1.04, -0.05 + i * 0.05, C.red));
  return m.each([-1, 1], (s) => m.box(0.3, 0.6, 0.3, s * 0.6, 0.99, -0.22, C.black).cyl(0.11, 0.11, 0.01, s * 0.6, 1.14, -0.065, C.grey, { rot: [90, 0, 0] }).cyl(0.06, 0.06, 0.01, s * 0.6, 1.4, -0.065, C.grey, { rot: [90, 0, 0] }));
}
function neon() {
  const m = new Model().box(1.6, 0.7, 0.04, 0, 0, -0.03, '#1b1420', { r: 0.02 });
  return m.sign(1.5, 0.6, 0, 0.35, 0.0, wide(384, 154, '#1b1420', (c, W) => { c.shadowColor = '#ff4fa0'; c.shadowBlur = 16; c.fillStyle = '#ff7dbb'; label(c, 'La Rumba', W / 2, 62, 340, 78, 'italic bold'); c.shadowColor = '#4fe0ff'; c.fillStyle = '#9df0ff'; label(c, 'no cover before your shift', W / 2, 126, 330, 24); }), { glow: 1.3 });
}

// ------------------------------------------------------------------ park
function tree(leaf, dark) {
  const m = new Model();
  m.cyl(0.1, 0.17, 1.3, 0, 0, 0, '#6d4c33', { seg: 10 }).tube([[0, 1.0, 0], [0.22, 1.4, 0.05], [0.36, 1.7, 0.1]], 0.05, '#6d4c33').tube([[0, 1.1, 0], [-0.2, 1.5, -0.08], [-0.32, 1.75, -0.12]], 0.045, '#6d4c33');
  return m.each([[0, 2.25, 0, 0.62], [0.42, 1.95, 0.12, 0.42], [-0.4, 1.95, -0.1, 0.44], [0.05, 1.85, 0.42, 0.4], [-0.08, 1.9, -0.42, 0.4], [0.18, 2.62, -0.08, 0.38]], ([x, y, z, r], i) => m.blob(r, x, y, z, i % 2 ? dark : leaf, { squash: 0.85, detail: 2 }));
}
function bench() {
  const m = new Model();
  m.each([-0.6, 0.6], (x) => m.box(0.06, 0.42, 0.5, x, 0, 0, C.dark).box(0.06, 0.5, 0.05, x, 0.38, -0.25, C.dark, { rot: [-12, 0, 0] })).each([-0.16, -0.02, 0.12, 0.26], (z) => m.box(1.5, 0.035, 0.11, 0, 0.42, z, C.wood)).each([0.56, 0.72, 0.86], (y, i) => m.box(1.5, 0.11, 0.03, 0, y, -0.27 - i * 0.03, C.wood, { rot: [-12, 0, 0] }));
  return m.sign(0.3, 0.07, 0, 0.78, -0.268, wide(180, 42, '#c9a24a', (c, W) => { c.fillStyle = '#3a2a10'; label(c, 'In memory of Bruce', W / 2, 13, 170, 15); label(c, 'who hated this bench', W / 2, 31, 170, 13); }), { rot: [-12, 0, 0] });
}
function hotdogCart() {
  const m = new Model();
  m.box(1.25, 0.62, 0.62, 0, 0.3, 0, C.steel, { finish: 'metal' }).box(1.3, 0.05, 0.68, 0, 0.92, 0, C.white, { finish: 'satin' }).each([-0.4, 0.4], (x) => m.each([-0.33, 0.33], (z) => m.cyl(0.18, 0.18, 0.05, x, 0.155, z, C.black, { rot: [90, 0, 0] }).cyl(0.07, 0.07, 0.055, x, 0.152, z, C.steel, { rot: [90, 0, 0], finish: 'metal' })));
  m.sign(1.1, 0.4, 0, 0.62, 0.315, wide(300, 110, '#f6c72b', (c, W) => { c.fillStyle = '#b3202c'; label(c, 'STREET MEAT', W / 2, 40, 280, 42); c.fillStyle = '#333'; label(c, "don't ask, don't smell", W / 2, 84, 270, 22); }));
  m.cyl(0.018, 0.018, 1.2, 0, 0.95, -0.1, C.steel, { finish: 'metal' });
  m.each([0, 1, 2, 3, 4, 5, 6, 7], (i) => m.add(wedge(0.78, 0.3, i), [0, 2.0, -0.1], i % 2 ? C.white : C.red));
  m.node('lid', [0.3, 0.98, -0.24]).cyl(0.16, 0.16, 0.44, 0.3, 0.76, -0.02, C.steel, { rot: [0, 0, 90], finish: 'metal' }).box(0.14, 0.02, 0.025, 0.3, 1.12, 0.08, C.black);
  return m.node('body').each([-0.5, -0.4, -0.3], (x, i) => m.cyl(0.028, 0.032, 0.16, x, 0.97, 0.2, [C.red, C.yellow, C.leaf][i]).cyl(0.004, 0.012, 0.04, x, 1.13, 0.2, C.white)).each([0, 1, 2], (i) => m.tube([[-0.48, 0.99, -0.02 - i * 0.06], [-0.38, 1.0, -0.02 - i * 0.06], [-0.26, 0.99, -0.02 - i * 0.06]], 0.02, '#a33b22', { finish: 'gloss' }));
}
function wedge(radius, height, i) { return new THREE.ConeGeometry(radius, height, 3, 1, false, (i * Math.PI) / 4, Math.PI / 4); }
function streetlamp() {
  return new Model().cyl(0.12, 0.16, 0.12, 0, 0, 0, C.dark).cyl(0.04, 0.06, 2.2, 0, 0.1, 0, C.dark).cyl(0.17, 0.1, 0.05, 0, 2.28, 0, C.dark).ball(0.14, 0.18, 0.14, 0, 2.48, 0, '#ffe9b0', { finish: 'glow' }).cyl(0.03, 0.18, 0.1, 0, 2.6, 0, C.dark);
}
function pond() {
  const m = new Model(), rim = Array.from({ length: 22 }, (_, i) => (i / 22) * Math.PI * 2);
  m.add(new THREE.CylinderGeometry(1, 1, 0.03, 36).scale(1.35, 1, 0.88), [0, 0.02, 0], '#4a93b5', { finish: 'gloss' });
  m.each(rim, (t, i) => m.blob(0.13 + (i % 3) * 0.03, Math.cos(t) * 1.36, 0.04, Math.sin(t) * 0.89, i % 2 ? '#8f949a' : '#a8a39a', { squash: 0.7 }));
  return m.each([[-0.5, 0.3], [0.6, -0.25], [0.35, 0.4]], ([x, z], i) => m.cyl(0.13, 0.13, 0.012, x, 0.036, z, C.leaf).ball(0.04, 0.03, 0.04, x, 0.06, z, i % 2 ? C.white : C.pink));
}
function goose() {
  const m = new Model();
  m.ball(0.16, 0.15, 0.26, 0, 0.34, -0.02, '#8a7560').ball(0.13, 0.12, 0.14, 0, 0.33, 0.14, '#d9cdb8').ball(0.08, 0.05, 0.1, 0, 0.36, -0.27, C.white).each([-1, 1], (s) => m.cyl(0.012, 0.012, 0.2, s * 0.06, 0.02, 0.02, C.dark).box(0.07, 0.015, 0.1, s * 0.06, 0, 0.05, C.dark).ball(0.04, 0.11, 0.2, s * 0.15, 0.36, -0.04, '#6b5946'));
  return m.node('head', [0, 0.42, 0.18]).tube([[0, 0.38, 0.18], [0, 0.55, 0.26], [0, 0.72, 0.24]], 0.045, C.black).ball(0.06, 0.058, 0.075, 0, 0.76, 0.26, C.black).ball(0.063, 0.03, 0.04, 0, 0.735, 0.255, C.white).ball(0.022, 0.018, 0.05, 0, 0.75, 0.34, C.dark).each([-1, 1], (s) => m.ball(0.01, 0.012, 0.01, s * 0.052, 0.775, 0.285, '#ff3322', { finish: 'glow', seg: 8 }));
}
function bbq() {
  const m = new Model();
  m.each([0, 120, 240], (a) => { const t = (a * Math.PI) / 180; m.tube([[Math.cos(t) * 0.1, 0.55, Math.sin(t) * 0.1], [Math.cos(t) * 0.26, 0.0, Math.sin(t) * 0.26]], 0.016, C.steel, { finish: 'metal' }); });
  m.lathe([[0, 0], [0.16, 0.04], [0.25, 0.16], [0.26, 0.2], [0.24, 0.2], [0, 0.12]], 0, 0.52, 0, C.red, { finish: 'gloss' }).cyl(0.24, 0.24, 0.01, 0, 0.7, 0, C.dark).each([-0.1, 0, 0.1], (x) => m.tube([[x, 0.725, -0.1], [x, 0.73, 0], [x, 0.725, 0.1]], 0.022, '#8f3b24', { finish: 'gloss' })).box(0.3, 0.015, 0.26, 0.38, 0.68, 0, C.pine);
  return m.node('lid', [0, 0.72, -0.25]).lathe([[0.26, 0], [0.25, 0.08], [0.15, 0.18], [0, 0.21]], 0, 0.73, 0, C.red, { finish: 'gloss' }).cyl(0.255, 0.255, 0.004, 0, 0.728, 0, C.dark).ring(0.04, 0.012, 0, 0.95, 0, C.black, { seg: 12 });
}
function picnicTable() {
  const m = new Model();
  m.each([-0.22, 0, 0.22], (z) => m.box(1.75, 0.045, 0.2, 0, 0.7, z, C.wood)).each([-1, 1], (s) => m.box(1.75, 0.045, 0.28, 0, 0.42, s * 0.61, C.wood).box(0.07, 0.9, 0.07, s * 0.6, -0.04, 0.32, C.darkwood, { rot: [28, 0, 0] }).box(0.07, 0.9, 0.07, s * 0.6, -0.04, -0.32, C.darkwood, { rot: [-28, 0, 0] }).box(0.07, 0.07, 1.4, s * 0.6, 0.36, 0, C.darkwood));
  return m.box(0.5, 0.004, 0.6, 0.2, 0.747, 0, C.red, { r: 0 }).cyl(0.09, 0.07, 0.06, 0.2, 0.75, 0, C.white);
}

function blueBin() {
  const m = new Model().box(0.55, 0.62, 0.42, 0, 0.02, 0, '#2a6db0', { finish: 'satin', r: 0.04 }).box(0.5, 0.02, 0.36, 0, 0.62, 0, C.dark, { r: 0 });
  m.sign(0.36, 0.2, 0, 0.36, 0.213, wide(150, 84, '#2a6db0', (c, W) => { c.fillStyle = '#fff'; label(c, 'EMPTIES', W / 2, 28, 140, 28); label(c, '10 cents of dignity', W / 2, 62, 140, 15); }));
  return m.each([[-0.14, 0.05, C.green], [0.02, -0.08, '#7a4212'], [0.15, 0.06, '#dfe9ee']], ([x, z, c], i) => m.lathe([[0.034, 0], [0.036, 0.13], [0.014, 0.18], [0.013, 0.24], [0, 0.24]], x, 0.58, z, c, { finish: 'gloss', rot: [i * 14 - 12, 0, i * 16 - 14] }));
}

// ------------------------------------------------------------------ library + gym
function studyDesk() {
  const m = new Model();
  m.box(1.25, 0.05, 0.7, 0, 0.7, 0, C.darkwood, { finish: 'satin' }).each([-0.58, 0.58], (x) => m.box(0.05, 0.7, 0.64, x, 0, 0, C.darkwood)).box(1.25, 0.4, 0.03, 0, 0.75, -0.335, C.wood);
  m.cyl(0.07, 0.08, 0.02, -0.42, 0.75, -0.12, C.brass, { finish: 'metal' }).cyl(0.01, 0.01, 0.26, -0.42, 0.76, -0.12, C.brass, { finish: 'metal' }).box(0.26, 0.07, 0.12, -0.42, 1.0, -0.1, '#2f7a4d', { finish: 'gloss', r: 0.03 });
  m.box(0.22, 0.02, 0.28, 0.02, 0.75, 0.06, C.white, { rot: [0, 6, 0], r: 0 }).box(0.22, 0.02, 0.28, 0.25, 0.75, 0.05, C.white, { rot: [0, 6, 0], r: 0 });
  return m.each([[C.red, 0], [C.blue, 0.045], [C.yellow, 0.09], [C.leaf, 0.135]], ([c, y], i) => m.box(0.24, 0.042, 0.17, 0.44, 0.75 + y, -0.17, c, { rot: [0, i * 9 - 12, 0], r: 0.004 }));
}
function benchPress() {
  const m = new Model();
  m.box(0.34, 0.1, 1.2, 0, 0.36, 0.05, C.red, { finish: 'satin', r: 0.04 }).box(0.08, 0.36, 0.08, 0, 0, 0.5, C.dark).box(0.5, 0.05, 0.06, 0, 0, 0.5, C.dark);
  m.each([-1, 1], (s) => m.box(0.07, 0.98, 0.07, s * 0.46, 0, -0.5, C.dark).box(0.06, 0.05, 0.5, s * 0.46, 0, -0.45, C.dark));
  m.node('barbell', [0, 0.98, -0.44]).cyl(0.016, 0.016, 1.5, 0, 0.23, -0.44, C.steel, { rot: [0, 0, 90], finish: 'metal' });
  return m.each([-1, 1], (s) => m.cyl(0.19, 0.19, 0.05, s * 0.62, 0.955, -0.44, C.black, { rot: [0, 0, 90], seg: 24 }).cyl(0.14, 0.14, 0.04, s * 0.67, 0.96, -0.44, C.yellow, { rot: [0, 0, 90], seg: 24 })).node('body');
}
function punchingBag() {
  const m = new Model();
  m.box(0.75, 0.06, 0.75, 0, 0, 0, C.dark).box(0.07, 1.95, 0.07, 0, 0, -0.32, C.dark).box(0.07, 0.07, 0.4, 0, 1.9, -0.15, C.dark);
  m.node('bag', [0, 1.9, 0]).cyl(0.012, 0.012, 0.2, 0, 1.72, 0, C.steel, { finish: 'metal' }).cyl(0.17, 0.18, 0.95, 0, 0.78, 0, C.red, { finish: 'satin' });
  m.sign(0.24, 0.3, 0, 1.3, 0.182, wide(96, 120, '#fffbe8', (c, W) => { c.strokeStyle = '#333'; c.lineWidth = 4; c.beginPath(); c.arc(48, 46, 28, 0, 7); c.stroke(); c.fillStyle = '#333'; c.fillRect(36, 38, 6, 8); c.fillRect(54, 38, 6, 8); c.beginPath(); c.arc(48, 66, 10, Math.PI, 0); c.stroke(); label(c, 'LANDLORD', W / 2, 100, 88, 17); }));
  return m.node('body');
}
function weightRack() {
  const m = new Model();
  m.each([-0.7, 0.7], (x) => m.box(0.05, 0.85, 0.4, x, 0, 0, C.dark)).each([0.25, 0.62], (y) => m.box(1.45, 0.03, 0.3, 0, y, 0, C.steel, { finish: 'metal' }));
  return m.each(Array.from({ length: 10 }, (_, i) => i), (i) => { const x = -0.52 + (i % 5) * 0.26, y = i < 5 ? 0.36 : 0.73, r = 0.05 + (i % 5) * 0.008; m.cyl(0.014, 0.014, 0.22, x, y - 0.11, 0, C.steel, { rot: [90, 0, 0] }).each([-0.09, 0.09], (z) => m.cyl(r, r, 0.06, x, y - 0.03, z, [C.pink, C.teal, C.yellow, C.blue, C.black][i % 5], { rot: [90, 0, 0], seg: 8 })); });
}

// ------------------------------------------------------------------ immigration office + college
function serviceDesk() {
  const m = new Model();
  m.box(2, 1.0, 0.6, 0, 0, -0.05, '#c9ccc4', { r: 0.02 }).box(2, 0.05, 0.75, 0, 1.0, 0, '#7d827a', { finish: 'satin' }).box(2, 0.25, 0.02, 0, 0.65, 0.255, C.red, { r: 0 });
  m.box(1.9, 0.75, 0.02, 0, 1.13, 0, '#dff1f4', { finish: 'glass', r: 0 }).box(2, 0.05, 0.05, 0, 1.88, 0, C.grey).each([-0.98, 0.98], (x) => m.box(0.04, 0.85, 0.05, x, 1.05, 0, C.grey));
  m.sign(0.6, 0.24, -0.55, 1.5, 0.014, wide(200, 80, '#ffffff', (c, W) => { c.fillStyle = '#c8202f'; label(c, 'WINDOW 1', W / 2, 26, 190, 30); c.fillStyle = '#444'; label(c, 'please go to window 2', W / 2, 60, 190, 17); })).sign(0.6, 0.24, 0.55, 1.5, 0.014, wide(200, 80, '#ffffff', (c, W) => { c.fillStyle = '#c8202f'; label(c, 'WINDOW 2', W / 2, 26, 190, 30); c.fillStyle = '#444'; label(c, 'please go to window 1', W / 2, 60, 190, 17); }));
  return m.box(0.3, 0.2, 0.24, 0.62, 1.05, -0.2, C.white, { r: 0.004 }).box(0.3, 0.12, 0.24, -0.1, 1.05, -0.22, '#f2e3b3', { rot: [0, 8, 0], r: 0.004 }).box(0.12, 0.08, 0.08, 0.2, 1.05, 0.2, C.red).cyl(0.012, 0.03, 0.09, 0.2, 1.12, 0.2, C.darkwood);
}
function ticketMachine() {
  return new Model().cyl(0.16, 0.19, 0.03, 0, 0, 0, C.dark).cyl(0.03, 0.03, 0.95, 0, 0.02, 0, C.grey, { finish: 'metal' }).box(0.26, 0.3, 0.2, 0, 0.92, 0, C.red, { finish: 'satin', r: 0.05 })
    .sign(0.2, 0.12, 0, 1.12, 0.102, wide(120, 72, '#fff', (c, W) => { c.fillStyle = '#c8202f'; label(c, 'TAKE A', W / 2, 20, 110, 22); label(c, 'NUMBER', W / 2, 46, 110, 24); c.fillStyle = '#555'; label(c, 'and a seat. and a novel.', W / 2, 65, 114, 9); })).box(0.09, 0.12, 0.004, 0.01, 0.87, 0.108, C.white, { rot: [14, 0, 5], r: 0 });
}
function waitingChairs() {
  const m = new Model();
  m.box(1.9, 0.05, 0.06, 0, 0.3, 0, C.grey, { finish: 'metal' }).each([-0.75, 0.75], (x) => m.box(0.05, 0.3, 0.05, x, 0, 0, C.grey).box(0.05, 0.03, 0.55, x, 0, 0, C.grey));
  return m.each([-0.66, 0, 0.66], (x) => m.box(0.56, 0.05, 0.48, x, 0.4, 0.03, C.blue, { finish: 'satin', r: 0.022 }).box(0.56, 0.44, 0.05, x, 0.46, -0.23, C.blue, { finish: 'satin', r: 0.022, rot: [-10, 0, 0] }));
}
const nowServing = () => new Model().box(1.4, 0.6, 0.06, 0, 0, 0, C.dark, { r: 0.015 }).sign(1.3, 0.5, 0, 0.3, 0.032, wide(338, 130, '#0a0c0b', (c, W) => { c.fillStyle = '#ffffff'; label(c, 'NOW SERVING', W / 2, 26, 320, 26); c.fillStyle = '#ff4532'; label(c, '3', W / 2 - 100, 82, 90, 70); c.fillStyle = '#ffd84a'; label(c, 'your number: 48,212', W / 2 + 46, 84, 200, 22); }), { glow: 1.1 });
function flagCanada() {
  const m = new Model();
  m.cyl(0.12, 0.16, 0.05, 0, 0, 0, C.brass, { finish: 'metal' }).cyl(0.016, 0.016, 2.0, 0, 0.04, 0, C.brass, { finish: 'metal' }).ball(0.03, 0.04, 0.03, 0, 2.06, 0, C.brass, { finish: 'metal' });
  const leaf = [[0, 0.09], [0.018, 0.055], [0.04, 0.065], [0.034, 0.02], [0.055, 0.035], [0.062, 0.02], [0.088, 0.022], [0.078, 0], [0.09, -0.01], [0.045, -0.045], [0.05, -0.06], [0.006, -0.054], [0.006, -0.09]];
  const outline = [...leaf, ...leaf.slice(1).reverse().map(([x, y]) => [-x, y])];
  return m.each([[0.1, C.red], [0.29, C.white], [0.48, C.red]], ([x, c], i) => m.box(i === 1 ? 0.22 : 0.17, 0.46, 0.012, x, 1.52, 0, c, { r: 0 })).slab(outline, 0.018, 0.29, 1.75, -0.009, C.red);
}
function waterCooler() {
  return new Model().box(0.34, 0.95, 0.34, 0, 0, 0, C.white, { finish: 'satin' }).box(0.24, 0.2, 0.02, 0, 0.62, 0.165, C.grey, { r: 0 }).cyl(0.012, 0.012, 0.06, -0.05, 0.74, 0.18, C.blue).cyl(0.012, 0.012, 0.06, 0.05, 0.74, 0.18, C.red).lathe([[0.07, 0], [0.15, 0.08], [0.15, 0.38], [0.12, 0.42], [0, 0.42]], 0, 0.94, 0, '#8fd0ea', { finish: 'glass' }).cyl(0.145, 0.145, 0.22, 0, 1.03, 0, '#a9dcf0', { finish: 'glass' });
}
function filingCabinet() {
  const m = new Model().box(1, 1.3, 0.46, 0, 0, -0.02, '#7f8a80', { r: 0.015 });
  m.each([0, 1, 2, 3], (i) => m.each([-0.25, 0.25], (x) => { m.node(i === 2 && x > 0 ? 'drawer' : 'body', [x, 0.7, 0.2]).box(0.46, 0.28, 0.02, x, 0.04 + i * 0.31, 0.215, '#94a095', { r: 0.008 }).box(0.14, 0.02, 0.02, x, 0.2 + i * 0.31, 0.232, C.steel, { finish: 'metal' }); if (i === 2 && x > 0) m.box(0.42, 0.18, 0.34, x, 0.68, 0.03, '#f2e3b3', { r: 0 }); }));
  return m.node('body').box(0.34, 0.24, 0.26, -0.2, 1.3, 0, C.white, { r: 0.004, rot: [0, 6, 0] }).box(0.32, 0.18, 0.25, -0.2, 1.54, 0, '#f2e3b3', { r: 0.004, rot: [0, -8, 0] }).box(0.3, 0.3, 0.24, 0.22, 1.3, 0, C.cream, { r: 0.004 });
}
const blackboard = board(2, 1.1, (c, W, H) => {
  c.fillStyle = '#eef3ea'; label(c, 'BUSINESS 101', W / 2, 26, 350, 30); label(c, '1. Pay tuition', 110, 76, 200, 20); label(c, '2. ???', 72, 108, 200, 20); label(c, '3. Work permit!', 118, 140, 200, 20);
  c.strokeStyle = '#ffd84a'; c.lineWidth = 4; c.beginPath(); c.moveTo(245, 160); c.lineTo(275, 130); c.lineTo(300, 142); c.lineTo(350, 70); c.stroke(); c.fillStyle = '#ffd84a'; label(c, 'tuition', 300, 178, 100, 17);
}, '#2c4a3a');
function schoolDesk() {
  const m = new Model();
  legs(m, 0.6, 0.45, 0.68, C.dark, 0.018).box(0.7, 0.035, 0.55, 0, 0.68, 0, C.pine, { finish: 'satin' }).box(0.62, 0.1, 0.45, 0, 0.56, 0, C.grey);
  return m.box(0.2, 0.012, 0.28, -0.1, 0.716, 0.02, C.white, { r: 0, rot: [0, 8, 0] }).box(0.012, 0.012, 0.16, 0.12, 0.716, 0.05, C.yellow, { r: 0, rot: [0, 30, 0] }).cyl(0.035, 0.03, 0.1, 0.25, 0.716, -0.15, C.red);
}
function diplomaPrinter() {
  const m = new Model();
  m.box(1, 0.75, 0.6, 0, 0, -0.05, '#d8dad4', { r: 0.03, finish: 'satin' }).box(0.96, 0.18, 0.55, 0, 0.75, -0.05, '#b9bdb5', { r: 0.03, finish: 'satin' }).box(0.7, 0.05, 0.02, -0.05, 0.6, 0.25, C.black, { r: 0 }).box(0.2, 0.09, 0.02, 0.33, 0.8, 0.225, '#54ff9a', { finish: 'glow', r: 0 });
  m.sign(0.62, 0.22, -0.1, 0.3, 0.252, wide(230, 82, '#1f4fa3', (c, W) => { c.fillStyle = '#fff'; label(c, 'DIPLOMATIC 3000', W / 2, 28, 215, 24); c.fillStyle = '#ffd84a'; label(c, '4-year degree in 40 seconds', W / 2, 60, 215, 15); }));
  m.node('diploma', [-0.05, 0.62, 0.2]).box(0.42, 0.008, 0.3, -0.05, 0.62, 0.1, C.cream, { r: 0 }).cyl(0.035, 0.035, 0.012, 0.08, 0.62, 0.2, C.red, { seg: 10 });
  return m.node('body').box(0.44, 0.2, 0.3, -0.05, 0.93, -0.1, C.cream, { r: 0.003 });
}
function pottedPalm() {
  const m = new Model().cyl(0.17, 0.13, 0.32, 0, 0, 0, '#dcd6c8').cyl(0.03, 0.045, 0.7, 0, 0.3, 0, '#8b6a45');
  return m.each(Array.from({ length: 9 }, (_, i) => (i / 9) * Math.PI * 2), (t, i) => { const r = 0.34, up = i % 2 ? 0.14 : 0; m.tube([[0, 1.0, 0], [Math.cos(t) * r * 0.6, 1.28 + up, Math.sin(t) * r * 0.6], [Math.cos(t) * r, 1.08 + up, Math.sin(t) * r]], 0.022, i % 2 ? C.leaf : C.green, { seg: 8 }); });
}

// Hats: brim at y = 0, +Z = face. Worn through data/npcs.json `look.hat`.
const toque = (main, band) => () => new Model().lathe([[0.108, 0], [0.116, 0.015], [0.116, 0.05], [0.108, 0.06]], 0, 0, 0, band).lathe([[0.108, 0.055], [0.104, 0.1], [0.075, 0.145], [0.03, 0.165], [0, 0.17]], 0, 0, 0, main).ball(0.034, 0.034, 0.034, 0, 0.17, 0, band);
const cap = () => new Model().lathe([[0.11, 0], [0.11, 0.05], [0.085, 0.1], [0.04, 0.125], [0, 0.13]], 0, 0, 0, C.red).box(0.17, 0.012, 0.13, 0, 0, 0.14, C.red, { rot: [8, 0, 0] }).ball(0.012, 0.01, 0.012, 0, 0.13, 0, C.white);
const vueltiao = () => new Model().lathe([[0.11, 0.012], [0.21, 0.03], [0.225, 0.04], [0.21, 0.02], [0.11, 0]], 0, 0, 0, C.cream).lathe([[0.158, 0.026], [0.178, 0.031]], 0, 0, 0, C.black).lathe([[0.205, 0.0345], [0.218, 0.039]], 0, 0, 0, C.black).lathe([[0.108, 0], [0.108, 0.035]], 0, 0.005, 0, C.black).lathe([[0.107, 0.035], [0.1, 0.085], [0.085, 0.11], [0.03, 0.105], [0, 0.1]], 0, 0.005, 0, C.cream).lathe([[0.104, 0.062], [0.102, 0.075]], 0, 0.007, 0, C.black);
const hardHat = () => new Model().lathe([[0.135, 0], [0.135, 0.008], [0.115, 0.012], [0.112, 0.06], [0.085, 0.11], [0.04, 0.132], [0, 0.135]], 0, 0, 0, C.yellow).box(0.03, 0.02, 0.2, 0, 0.118, 0, C.yellow);

export const models = {
  hat_toque: toque(C.red, C.white), hat_toque_blue: toque('#2d4f8f', C.white), hat_cap: cap, hat_vueltiao: vueltiao, hat_hard: hardHat,
  cafe_counter: cafeCounter, espresso_machine: espressoMachine, cafe_table: cafeTable, stool, menu_board: menuBoard,
  bar_counter: barCounter, bar_shelf: barShelf, dance_floor: danceFloor, dj_booth: djBooth, neon_rumba: neon,
  maple_tree: () => tree('#d8562f', '#b93a26'), green_tree: () => tree(C.leaf, C.green), park_bench: bench, hotdog_cart: hotdogCart, streetlamp, pond, goose, bbq, picnic_table: picnicTable, blue_bin: blueBin,
  study_desk: studyDesk, bench_press: benchPress, punching_bag: punchingBag, weight_rack: weightRack,
  service_desk: serviceDesk, ticket_machine: ticketMachine, waiting_chairs: waitingChairs, now_serving: nowServing, flag_canada: flagCanada, water_cooler: waterCooler, filing_cabinet: filingCabinet,
  blackboard, school_desk: schoolDesk, diploma_printer: diplomaPrinter, potted_palm: pottedPalm,
};
