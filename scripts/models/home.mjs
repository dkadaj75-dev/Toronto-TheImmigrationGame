// Furniture for homes.
import { C, Model, label, picture } from './kit.mjs';

/** Hollow cabinet: five panels, so an open door shows an inside. */
function cabinet(m, w, h, d, y, color, inside, t = 0.045) {
  const z = -0.03;
  return m
    .box(t, h, d, -w / 2 + t / 2, y, z, color).box(t, h, d, w / 2 - t / 2, y, z, color)
    .box(w, t, d, 0, y + h - t, z, color).box(w, t, d, 0, y, z, color)
    .box(w, h, t, 0, y, z - d / 2 + t / 2, color)
    .box(w - 2 * t, h - 2 * t, 0.01, 0, y + t, z - d / 2 + t + 0.006, inside, { r: 0 });
}
const feet = (m, w, d, h, color, r = 0.025) =>
  m.each([[-1, -1], [1, -1], [-1, 1], [1, 1]], ([sx, sz]) => m.cyl(r, r * 0.8, h, (sx * w) / 2, 0, (sz * d) / 2, color, { seg: 10 }));

function fridge({ body, door, inside, handle, stinky }) {
  const m = new Model();
  const w = 0.96, h = 1.78, front = 0.41;
  cabinet(m, w, h, 0.86, 0.05, body, inside);
  m.box(w - 0.1, 0.05, 0.8, 0, 0, -0.03, C.black);
  m.box(w - 0.08, 0.05, 0.8, 0, 1.22, -0.03, body); // freezer divider
  m.each([0.42, 0.72, 0.98], (y) => m.box(w - 0.12, 0.018, 0.7, 0, y, -0.06, '#dfe8ea', { finish: 'satin', r: 0 }));
  // the contents of an honest immigrant's fridge
  m.cyl(0.05, 0.05, 0.2, -0.3, 0.44, 0.1, stinky ? '#7e8b3c' : C.white).cyl(0.045, 0.045, 0.16, -0.17, 0.44, 0.05, C.red)
    .cyl(0.035, 0.035, 0.2, 0.32, 0.44, 0.12, '#3f7a3a', { finish: 'gloss' }).cyl(0.035, 0.035, 0.2, 0.23, 0.44, 0.02, '#3f7a3a', { finish: 'gloss' })
    .box(0.24, 0.1, 0.2, 0.05, 0.74, 0.05, C.arepa).ball(0.07, 0.07, 0.07, -0.25, 0.81, 0.08, stinky ? '#5b6b2e' : C.orange)
    .ball(0.06, 0.06, 0.06, -0.12, 0.8, 0.12, stinky ? '#75682f' : C.red).box(0.2, 0.09, 0.16, 0.25, 1.0, 0.05, C.yellow)
    .box(0.7, 0.18, 0.5, 0, 0.12, 0, '#cfdfe2', { finish: 'glass' }).blob(0.09, -0.12, 0.2, 0.08, C.leaf).blob(0.08, 0.12, 0.2, 0.05, stinky ? C.rust : C.orange)
    .box(0.34, 0.12, 0.28, -0.15, 1.29, 0, C.blue).box(0.26, 0.2, 0.22, 0.2, 1.29, 0, C.white);
  m.box(0.3, 0.015, 0.05, 0, 1.17, 0.05, '#fff4cf', { finish: 'glow', r: 0 });

  const panel = (name, y, ph) => {
    m.node(name, [-w / 2, 0, front]);
    m.box(w, ph, 0.08, 0, y, front + 0.045, door, { r: 0.035, seg: 3, finish: 'satin' }).box(w - 0.12, ph - 0.12, 0.03, 0, y + 0.06, front, inside);
    m.box(0.035, Math.min(0.42, ph * 0.6), 0.035, w / 2 - 0.09, y + (name === 'fridge_door' ? ph * 0.45 : ph * 0.2), front + 0.115, handle, { finish: 'metal', r: 0.015 });
  };
  panel('fridge_door', 0.07, 1.14);
  m.each([0.3, 0.62], (y) => m.box(w - 0.2, 0.09, 0.09, 0, y, front - 0.05, '#d7e2e4', { finish: 'satin' }));
  m.cyl(0.04, 0.04, 0.24, -0.2, 0.34, front - 0.05, C.cream).cyl(0.035, 0.035, 0.18, 0, 0.34, front - 0.05, C.red).cyl(0.035, 0.035, 0.2, 0.18, 0.34, front - 0.05, C.yellow);
  if (stinky) {
    const f = front + 0.088;
    m.each([[-0.3, 0.2, 0.1], [0.1, 0.12, 0.07], [0.28, 0.42, 0.05], [-0.1, 0.9, 0.04]], ([x, y, r]) => m.cyl(r, r, 0.004, x, y, f, C.rust, { rot: [90, 0, 0], seg: 9 }));
    m.sign(0.2, 0.26, -0.12, 0.72, f + 0.004, picture(128, 166, (c, W, H) => {
      c.fillStyle = '#fffbe6'; c.fillRect(0, 0, W, H); c.fillStyle = '#b3202c';
      label(c, 'RENT', W / 2, 34, 110, 34); label(c, 'IS DUE', W / 2, 70, 110, 28); c.fillStyle = '#333'; label(c, '(again)', W / 2, 104, 100, 20); label(c, '- Gary', W / 2, 140, 100, 18, 'italic');
    }));
    m.box(0.05, 0.025, 0.012, -0.12, 0.84, f, C.red).tube([[0.02, 0.07, f], [0.03, 0.03, f + 0.01], [0.02, 0.012, f + 0.02]], 0.018, '#93a13c', { finish: 'gloss' });
  } else {
    m.box(0.16, 0.05, 0.006, -0.28, 1.08, front + 0.088, C.dark, { finish: 'gloss' });
  }
  panel('freezer_door', 1.24, 0.58);
  const f = front + 0.09;
  m.box(0.09, 0.03, 0.008, -0.27, 1.62, f, C.yellow, { r: 0 }).box(0.09, 0.015, 0.008, -0.27, 1.605, f, C.blue, { r: 0 }).box(0.09, 0.015, 0.008, -0.27, 1.59, f, C.red, { r: 0 });
  if (stinky) m.cyl(0.07, 0.07, 0.004, 0.05, 1.34, f - 0.002, C.rust, { rot: [90, 0, 0], seg: 8 }).cyl(0.03, 0.03, 0.02, -0.05, 1.68, f, C.green, { rot: [90, 0, 0] });
  return m;
}

function stove({ body, door, grimy }) {
  const m = new Model();
  const w = 0.75, front = 0.3;
  cabinet(m, w, 0.86, 0.68, 0.03, body, '#3a3330', 0.05);
  m.box(w, 0.035, 0.7, 0, 0.87, -0.025, grimy ? '#8f8a7c' : C.dark, { finish: 'satin' });
  m.box(w, 0.17, 0.06, 0, 0.89, -0.345, body).sign(0.22, 0.08, 0, 0.98, -0.312, picture(96, 36, (c, W, H) => { c.fillStyle = '#101514'; c.fillRect(0, 0, W, H); c.fillStyle = grimy ? '#ff5b3d' : '#5dffa0'; label(c, grimy ? '88:88' : '12:00', W / 2, H / 2 + 1, 90, 28); }), { glow: 0.9 });
  m.each([[-0.18, -0.17, 0.1], [0.18, -0.17, 0.08], [-0.18, 0.14, 0.08], [0.18, 0.14, 0.1]], ([x, z, r]) => m.each([r, r * 0.68, r * 0.36], (q) => m.ring(q, 0.009, x, 0.912, z, grimy ? '#4a2f26' : '#1b1b1f', { rot: [90, 0, 0], seg: 18 })));
  m.each([-0.27, -0.14, 0.14, 0.27], (x) => m.cyl(0.028, 0.03, 0.03, x, 0.79, front + 0.035, grimy ? '#c7b98d' : C.steel, { rot: [90, 0, 0], seg: 12 }));
  m.box(w - 0.14, 0.015, 0.5, 0, 0.42, -0.03, C.grey, { finish: 'metal', r: 0 });
  if (grimy) m.blob(0.06, 0.2, 0.91, 0, '#5a3a22', { squash: 0.15 }).blob(0.04, -0.05, 0.91, 0.2, '#6d4a1f', { squash: 0.15 });
  m.box(w - 0.06, 0.16, 0.04, 0, 0.05, front + 0.03, body, { finish: 'satin' }).box(0.3, 0.02, 0.03, 0, 0.15, front + 0.06, C.steel, { finish: 'metal' });
  m.node('oven_door', [0, 0.23, front + 0.015]);
  m.box(w - 0.04, 0.53, 0.05, 0, 0.23, front + 0.035, door, { finish: 'satin', r: 0.02 }).box(0.46, 0.27, 0.012, 0, 0.32, front + 0.06, '#26201e', { finish: 'gloss', r: 0.01 })
    .box(0.54, 0.03, 0.03, 0, 0.68, front + 0.085, C.steel, { finish: 'metal' });
  if (grimy) m.cyl(0.05, 0.06, 0.004, 0.27, 0.28, front + 0.062, C.rust, { rot: [90, 0, 0], seg: 8 }).cyl(0.03, 0.03, 0.004, -0.29, 0.6, front + 0.062, C.rust, { rot: [90, 0, 0], seg: 8 });
  return m;
}

function toilet() {
  const m = new Model();
  m.lathe([[0.17, 0], [0.18, 0.03], [0.13, 0.12], [0.14, 0.22], [0.23, 0.36], [0.24, 0.4], [0.2, 0.41], [0.16, 0.34], [0.05, 0.24], [0, 0.23]], 0, 0, 0.18, C.white, { finish: 'gloss' });
  m.box(0.2, 0.36, 0.42, 0, 0, -0.1, C.white, { finish: 'gloss', r: 0.06, seg: 3 });
  m.box(0.52, 0.42, 0.24, 0, 0.38, -0.36, C.white, { finish: 'gloss', r: 0.05, seg: 3 }).box(0.56, 0.05, 0.28, 0, 0.8, -0.36, C.white, { finish: 'gloss' }).box(0.09, 0.025, 0.02, -0.17, 0.7, -0.23, C.steel, { finish: 'metal' });
  m.ring(0.2, 0.03, 0, 0.42, 0.18, '#e9e4d8', { rot: [90, 0, 0], finish: 'satin' }).cyl(0.13, 0.13, 0.01, 0, 0.27, 0.18, '#a9d3e6', { finish: 'gloss' });
  m.cyl(0.055, 0.055, 0.1, 0.4, 0.55, -0.34, C.white, { rot: [0, 0, 90] }).box(0.03, 0.03, 0.12, 0.34, 0.585, -0.42, C.steel, { finish: 'metal' });
  m.node('lid', [0, 0.45, -0.04]);
  m.cyl(0.225, 0.225, 0.028, 0, 0.445, 0.18, C.white, { finish: 'gloss', seg: 28 }).box(0.32, 0.028, 0.12, 0, 0.445, 0.0, C.white, { finish: 'gloss' });
  return m;
}

function sofa() {
  const m = new Model(), c = C.teal, dark = '#246f6c';
  m.box(1.96, 0.22, 0.9, 0, 0.1, 0, dark, { r: 0.06 });
  m.each([-1, 1], (s) => m.box(0.26, 0.56, 0.92, s * 0.87, 0.08, 0.04, c, { r: 0.11, seg: 4 }));
  m.box(1.9, 0.72, 0.26, 0, 0.12, -0.36, c, { r: 0.11, seg: 4 });
  m.each([-1, 1], (s) => m.box(0.72, 0.2, 0.7, s * 0.37, 0.28, 0.1, c, { r: 0.08, seg: 4 }).box(0.7, 0.4, 0.2, s * 0.37, 0.44, -0.2, c, { r: 0.09, seg: 4, rot: [-10, 0, 0] }));
  m.box(0.36, 0.34, 0.12, -0.56, 0.47, -0.04, C.yellow, { r: 0.055, seg: 3, rot: [-18, 14, 8] }).box(0.34, 0.32, 0.12, 0.6, 0.47, -0.04, C.red, { r: 0.055, seg: 3, rot: [-18, -16, -6] });
  return feet(m, 1.7, 0.7, 0.12, C.darkwood, 0.035);
}
function armchair() {
  const m = new Model(), c = C.orange, dark = '#b85f1d';
  m.box(0.8, 0.2, 0.78, 0, 0.16, 0.04, dark, { r: 0.06 }).box(0.62, 0.18, 0.66, 0, 0.3, 0.1, c, { r: 0.08, seg: 4 });
  m.each([-1, 1], (s) => m.box(0.2, 0.46, 0.84, s * 0.4, 0.16, 0.05, c, { r: 0.09, seg: 4 }));
  m.box(0.9, 0.86, 0.22, 0, 0.18, -0.38, c, { r: 0.1, seg: 4, rot: [-8, 0, 0] });
  m.each([[-0.18, 0.72], [0.18, 0.72], [0, 0.56]], ([x, y]) => m.ball(0.022, 0.022, 0.012, x, y, -0.255, dark));
  return feet(m, 0.66, 0.66, 0.18, C.darkwood, 0.03);
}
function bed() {
  const m = new Model();
  m.box(1.75, 0.2, 2.36, 0, 0.12, 0.02, C.wood, { r: 0.03 }).box(1.75, 1.0, 0.1, 0, 0.05, -1.2, C.wood, { r: 0.05, seg: 3 }).box(1.5, 0.6, 0.03, 0, 0.35, -1.135, C.darkwood, { r: 0.012 });
  m.box(1.62, 0.24, 2.24, 0, 0.3, 0.04, C.white, { r: 0.08, seg: 4 });
  m.box(1.68, 0.16, 1.5, 0, 0.42, 0.44, '#3f6fb5', { r: 0.075, seg: 4 }).box(1.7, 0.17, 0.3, 0, 0.425, -0.28, C.cream, { r: 0.07, seg: 4 });
  m.each([[C.yellow, 0.3], [C.red, 0.52], [C.white, 0.74]], ([c, z]) => m.box(1.69, 0.165, 0.09, 0, 0.42, z, c, { r: 0.07, seg: 4 }));
  m.each([-1, 1], (s) => m.box(0.66, 0.16, 0.44, s * 0.38, 0.5, -0.8, C.white, { r: 0.075, seg: 4, rot: [12, s * 3, 0] }));
  return feet(m, 1.5, 2.1, 0.14, C.darkwood, 0.04);
}
function sink() {
  const m = new Model();
  cabinet(m, 0.73, 0.68, 0.44, 0.04, C.pine, '#7a5a3a', 0.03);
  m.box(0.75, 0.07, 0.5, 0, 0.7, 0, C.white, { finish: 'gloss' }).lathe([[0.1, 0], [0.19, 0.05], [0.215, 0.1], [0.2, 0.105], [0.16, 0.04], [0, 0.025]], 0, 0.765, 0.02, '#e4eeee', { finish: 'gloss' }).cyl(0.02, 0.02, 0.004, 0, 0.79, 0.02, C.steel, { finish: 'metal' });
  m.cyl(0.02, 0.025, 0.26, 0, 0.76, -0.215, C.steel, { finish: 'metal' }).tube([[0, 1.0, -0.215], [0, 1.06, -0.15], [0, 0.98, -0.06]], 0.016, C.steel, { finish: 'metal' }).box(0.03, 0.02, 0.09, 0.07, 0.8, -0.17, C.steel, { finish: 'metal' });
  m.cyl(0.03, 0.03, 0.1, 0.29, 0.77, -0.14, C.pink, { finish: 'satin' }).cyl(0.03, 0.035, 0.09, -0.3, 0.77, -0.15, C.teal, { finish: 'glass' }).box(0.012, 0.15, 0.012, -0.31, 0.79, -0.15, C.red);
  m.each([-1, 1], (s) => { m.node(s < 0 ? 'door_left' : 'door_right', [s * 0.36, 0, 0.21]).box(0.34, 0.6, 0.025, s * 0.18, 0.07, 0.225, C.wood, { r: 0.01 }).box(0.02, 0.14, 0.02, s * 0.05, 0.36, 0.24, C.brass, { finish: 'metal' }); });
  return m;
}
function shower() {
  const m = new Model(), tile = '#a9d5d6';
  m.box(1, 0.1, 1, 0, 0, 0, C.white, { finish: 'gloss' }).box(1, 2.0, 0.04, 0, 0.08, -0.48, tile, { finish: 'satin', r: 0.005 }).box(0.04, 2.0, 0.96, -0.48, 0.08, 0, tile, { finish: 'satin', r: 0.005 });
  m.each([0.45, 0.85, 1.25, 1.65], (y) => m.box(0.96, 0.012, 0.008, 0, y, -0.458, C.white, { r: 0 }).box(0.008, 0.012, 0.94, -0.458, y, 0, C.white, { r: 0 }));
  m.box(0.02, 1.86, 0.92, 0.48, 0.1, 0, '#cfeef2', { finish: 'glass', r: 0 }).box(0.03, 0.03, 0.98, 0.48, 1.96, 0, C.steel, { finish: 'metal' }).box(1, 0.03, 0.03, 0, 1.96, 0.48, C.steel, { finish: 'metal' });
  m.box(0.46, 1.86, 0.015, -0.24, 0.1, 0.475, '#cfeef2', { finish: 'glass', r: 0 });
  m.tube([[0, 1.1, -0.44], [0, 1.85, -0.44], [0, 1.95, -0.32], [0, 1.93, -0.16]], 0.014, C.steel, { finish: 'metal' }).cyl(0.03, 0.11, 0.05, 0, 1.87, -0.14, C.steel, { finish: 'metal' }).cyl(0.045, 0.045, 0.04, 0, 1.05, -0.44, C.steel, { finish: 'metal', rot: [90, 0, 0] });
  m.box(0.26, 0.02, 0.12, -0.28, 1.2, -0.4, C.steel, { finish: 'metal' }).cyl(0.03, 0.03, 0.14, -0.34, 1.22, -0.4, C.purple).cyl(0.03, 0.03, 0.11, -0.25, 1.22, -0.4, C.yellow).cyl(0.05, 0.05, 0.01, 0, 0.1, 0, C.grey, { finish: 'metal' }).ball(0.05, 0.04, 0.04, 0.3, 0.14, -0.3, C.yellow);
  m.node('shower_door', [0.24, 0, 0.45]).box(0.5, 1.84, 0.015, 0.24, 0.1, 0.45, '#cfeef2', { finish: 'glass', r: 0 }).box(0.02, 0.24, 0.03, 0.02, 0.95, 0.465, C.steel, { finish: 'metal' }).box(0.5, 0.02, 0.02, 0.24, 0.1, 0.45, C.steel, { finish: 'metal' });
  return m;
}
function counter() {
  const m = new Model();
  cabinet(m, 0.75, 0.82, 0.68, 0.06, C.cream, C.pine, 0.03);
  m.box(0.67, 0.06, 0.6, 0, 0, -0.02, C.dark).box(0.76, 0.045, 0.74, 0, 0.87, 0, '#5b4a42', { finish: 'satin' });
  m.box(0.6, 0.02, 0.56, 0, 0.36, -0.03, C.pine, { r: 0 }).cyl(0.12, 0.1, 0.12, -0.12, 0.38, 0, C.steel, { finish: 'metal' }).cyl(0.1, 0.1, 0.05, 0.16, 0.38, 0, C.red);
  m.node('drawer', [0, 0.7, 0.31]).box(0.69, 0.17, 0.025, 0, 0.69, 0.33, C.white, { r: 0.012 }).box(0.6, 0.1, 0.4, 0, 0.7, 0.1, C.pine).box(0.18, 0.02, 0.025, 0, 0.77, 0.355, C.brass, { finish: 'metal' });
  m.node('counter_door', [-0.345, 0, 0.32]).box(0.69, 0.58, 0.025, 0, 0.09, 0.33, C.white, { r: 0.012 }).box(0.5, 0.4, 0.012, 0, 0.18, 0.342, C.cream, { r: 0.006 }).box(0.02, 0.14, 0.025, 0.28, 0.44, 0.355, C.brass, { finish: 'metal' });
  return m;
}
function coffeeMachine() {
  const m = new Model();
  m.box(0.24, 0.05, 0.25, 0, 0, 0, C.dark, { finish: 'satin' }).box(0.24, 0.34, 0.1, 0, 0.02, -0.075, C.red, { finish: 'satin', r: 0.03 }).box(0.24, 0.12, 0.23, 0, 0.26, -0.01, C.red, { finish: 'satin', r: 0.035 });
  m.cyl(0.062, 0.075, 0.13, 0, 0.055, 0.04, '#d9e6ea', { finish: 'glass' }).cyl(0.06, 0.071, 0.07, 0, 0.057, 0.04, '#3a1d0e', { finish: 'gloss' }).ring(0.035, 0.009, 0.09, 0.12, 0.04, C.black, { seg: 12 });
  return m.cyl(0.035, 0.03, 0.03, 0, 0.225, 0.04, C.dark).ball(0.012, 0.012, 0.006, 0.07, 0.32, 0.105, '#ff5533', { finish: 'glow' });
}
function garbageCan() {
  const m = new Model();
  m.lathe([[0.15, 0], [0.17, 0.02], [0.2, 0.52], [0.21, 0.54], [0.19, 0.54], [0.16, 0.04], [0, 0.04]], 0, 0, -0.02, C.steel, { finish: 'metal' }).ring(0.205, 0.012, 0, 0.52, -0.02, C.dark, { rot: [90, 0, 0] });
  m.box(0.1, 0.025, 0.08, 0, 0.01, 0.2, C.dark).blob(0.13, 0.02, 0.42, -0.02, '#3b3f3a').box(0.1, 0.09, 0.02, -0.06, 0.46, 0.02, C.cream, { rot: [30, 20, 10] });
  m.node('lid', [0, 0.545, -0.23]).lathe([[0.215, 0], [0.21, 0.025], [0.15, 0.075], [0, 0.095]], 0, 0.545, -0.02, C.steel, { finish: 'metal' }).ball(0.03, 0.025, 0.03, 0, 0.645, -0.02, C.dark).cyl(0.212, 0.212, 0.006, 0, 0.543, -0.02, C.grey, { finish: 'metal' });
  return m;
}
function wallLamp() { // shallow uplight: its footprint is only 16 cm deep
  const m = new Model();
  m.box(0.12, 0.2, 0.02, 0, 0, -0.07, C.brass, { finish: 'metal' }).tube([[0, 0.08, -0.07], [0, 0.08, -0.02], [0, 0.12, 0]], 0.012, C.brass, { finish: 'metal' });
  m.slab([[-0.12, 0], [0.12, 0], [0.225, 0.17], [-0.225, 0.17]], 0.1, 0, 0.1, -0.045, '#f3ddab', { finish: 'satin', bevel: 0.0 });
  return m.box(0.38, 0.012, 0.075, 0, 0.268, 0.005, '#fff0c0', { finish: 'glow', r: 0.004 });
}
function mirror() {
  const m = new Model();
  m.box(0.5, 0.72, 0.05, 0, 0, -0.03, C.brass, { finish: 'satin', r: 0.02 }).box(0.42, 0.64, 0.02, 0, 0.04, 0, '#c3d8e2', { finish: 'gloss', r: 0.01 });
  m.slab([[-0.02, 0], [0.16, 0.3], [0.13, 0.3], [-0.05, 0]], 0.002, -0.05, 0.2, 0.011, '#eef6fa');
  return m.slab([[0, 0], [0.09, 0.05], [0.01, 0.16]], 0.003, 0.1, 0.05, 0.011, '#9fb4bf').box(0.1, 0.1, 0.004, -0.13, 0.55, 0.012, C.yellow, { rot: [0, 0, 6], r: 0 });
}
function phoneTable() {
  const m = new Model();
  feet(m, 0.7, 0.7, 0.6, C.darkwood, 0.03).box(1, 0.05, 1, 0, 0.6, 0, C.wood);
  m.box(0.3, 0.1, 0.24, 0, 0.65, 0, C.red, { finish: 'gloss', r: 0.04 }).cyl(0.07, 0.07, 0.02, 0, 0.75, 0.03, C.white).box(0.36, 0.06, 0.07, 0, 0.78, -0.05, C.red, { finish: 'gloss', r: 0.03 });
  return m;
}
function canvas() {
  return new Model().box(1.2, 0.8, 0.07, 0, 0, -0.01, C.darkwood, { r: 0.015 }).sign(1.08, 0.68, 0, 0.4, 0.028, picture(256, 160, (c, W, H) => {
    const sky = c.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#f7b267'); sky.addColorStop(1, '#f4845f'); c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff2c2'; c.beginPath(); c.arc(190, 45, 20, 0, 7); c.fill();
    c.fillStyle = '#4d6b3c'; c.beginPath(); c.moveTo(0, 110); c.lineTo(60, 40); c.lineTo(110, 95); c.lineTo(160, 55); c.lineTo(256, 120); c.lineTo(256, 160); c.lineTo(0, 160); c.fill();
    c.fillStyle = '#35502d'; c.fillRect(0, 120, W, 40);
    c.fillStyle = '#e8e0cf'; c.fillRect(96, 104, 46, 26); c.fillStyle = '#b5442e'; c.beginPath(); c.moveTo(90, 106); c.lineTo(119, 88); c.lineTo(148, 106); c.fill();
    c.strokeStyle = '#6b4a2a'; c.lineWidth = 3; for (const x of [30, 205, 232]) { c.beginPath(); c.moveTo(x, 135); c.lineTo(x + 3, 88); c.stroke(); c.fillStyle = '#3f7a3a'; for (let a = 0; a < 6; a++) { c.beginPath(); c.ellipse(x + 3 + Math.cos(a) * 9, 88 + Math.sin(a) * 5, 10, 3, a, 0, 7); c.fill(); } }
  }));
}

// ------------------------------------------------------------------ new furniture
function washer() {
  const m = new Model();
  m.box(0.74, 0.86, 0.66, 0, 0.02, -0.03, C.white, { finish: 'satin', r: 0.03 }).box(0.7, 0.13, 0.02, 0, 0.73, 0.305, '#dfe3e6', { finish: 'satin', r: 0.01 }).cyl(0.035, 0.035, 0.03, 0.24, 0.76, 0.32, C.steel, { rot: [90, 0, 0], finish: 'metal' })
    .box(0.18, 0.05, 0.01, 0, 0.77, 0.316, C.black, { finish: 'gloss' }).box(0.2, 0.08, 0.01, -0.22, 0.755, 0.316, C.cream).cyl(0.23, 0.23, 0.02, 0, 0.39, 0.3, '#3b4046', { rot: [90, 0, 0], seg: 28 });
  m.node('drum', [0, 0.4, 0.3]);
  m.each([0, 72, 144, 216, 288], (a, i) => { const t = (a * Math.PI) / 180; m.blob(0.065, Math.cos(t) * 0.1, 0.4 + Math.sin(t) * 0.1, 0.31, [C.red, C.yellow, C.blue, C.white, C.pink][i], { squash: 0.8 }); });
  m.node('washer_door', [-0.24, 0.4, 0.33]).ring(0.215, 0.03, 0, 0.4, 0.335, C.steel, { finish: 'metal', seg: 32 }).cyl(0.2, 0.2, 0.02, 0, 0.39, 0.35, '#bfe3ee', { rot: [90, 0, 0], finish: 'glass', seg: 28 }).box(0.03, 0.09, 0.03, 0.225, 0.355, 0.365, C.dark);
  return m;
}
function microwave() {
  const m = new Model();
  cabinet(m, 0.5, 0.28, 0.34, 0.01, C.dark, '#d8d5c8', 0.02);
  m.box(0.12, 0.27, 0.03, 0.19, 0.015, 0.16, C.dark, { finish: 'gloss', r: 0.01 }).box(0.08, 0.035, 0.005, 0.19, 0.21, 0.177, '#54ff9a', { finish: 'glow', r: 0 });
  m.each([0, 1, 2, 3, 4, 5], (i) => m.box(0.022, 0.018, 0.006, 0.165 + (i % 2) * 0.045, 0.06 + Math.floor(i / 2) * 0.04, 0.178, C.grey, { r: 0 }));
  m.node('plate', [-0.06, 0.04, -0.03]).cyl(0.12, 0.12, 0.012, -0.06, 0.04, -0.03, '#cfe8ee', { finish: 'gloss' }).box(0.14, 0.03, 0.1, -0.06, 0.052, -0.03, C.orange).box(0.05, 0.02, 0.06, -0.09, 0.078, -0.03, C.leaf);
  m.node('microwave_door', [-0.245, 0, 0.145]).box(0.37, 0.27, 0.025, -0.06, 0.015, 0.16, C.dark, { finish: 'satin', r: 0.01 }).box(0.26, 0.17, 0.005, -0.07, 0.065, 0.174, '#4a4f55', { finish: 'gloss', r: 0 }).box(0.015, 0.2, 0.02, 0.105, 0.05, 0.18, C.steel, { finish: 'metal' });
  return m;
}
const laptop = (m, x, y, z, screen, name = 'laptop_lid') => {
  m.box(0.36, 0.02, 0.25, x, y, z, C.steel, { finish: 'metal', r: 0.008 }).box(0.3, 0.004, 0.11, x, y + 0.019, z - 0.03, C.dark, { r: 0 });
  m.node(name, [x, y + 0.02, z - 0.12]).box(0.36, 0.24, 0.014, x, y + 0.02, z - 0.12, C.steel, { finish: 'metal', r: 0.007, rot: [0, 0, 0] }).sign(0.33, 0.205, x, y + 0.14, z - 0.112, screen, { glow: 0.8 });
  return m.node('body');
};
function desk() {
  const m = new Model();
  m.box(1.25, 0.045, 0.7, 0, 0.7, -0.02, C.pine).box(0.05, 0.7, 0.62, -0.58, 0, -0.03, C.white).box(0.36, 0.68, 0.6, 0.41, 0.01, -0.03, C.white);
  m.each([0.05, 0.27, 0.49], (y, i) => { m.node(i === 2 ? 'drawer' : 'body', [0.41, y, 0.28]).box(0.33, 0.2, 0.025, 0.41, y, 0.28, C.cream, { r: 0.008 }).box(0.1, 0.018, 0.02, 0.41, y + 0.1, 0.3, C.brass, { finish: 'metal' }); if (i === 2) m.box(0.29, 0.12, 0.4, 0.41, y + 0.02, 0.08, C.pine); });
  m.node('body').box(0.3, 0.05, 0.22, 0.4, 0.745, -0.2, C.white, { rot: [0, 8, 0], r: 0.004 }).box(0.28, 0.04, 0.2, 0.4, 0.795, -0.2, '#f2e3b3', { rot: [0, -6, 0], r: 0.004 }).cyl(0.04, 0.035, 0.09, -0.42, 0.745, 0.05, C.red).tube([[-0.5, 0.745, -0.25], [-0.5, 1.05, -0.25], [-0.36, 1.1, -0.2]], 0.012, C.dark).lathe([[0.075, 0], [0.03, 0.07]], -0.34, 1.02, -0.19, C.yellow, { finish: 'satin' });
  return laptop(m, -0.05, 0.745, 0.05, picture(200, 124, (c, W, H) => {
    c.fillStyle = '#f7f9fc'; c.fillRect(0, 0, W, H); c.fillStyle = '#26374a'; c.fillRect(0, 0, W, 22); c.fillStyle = '#fff'; label(c, 'IRCC - Error 403', W / 2, 11, 180, 13);
    c.fillStyle = '#c8202f'; label(c, 'Your session', W / 2, 52, 180, 20); label(c, 'has expired', W / 2, 76, 180, 20); c.fillStyle = '#777'; label(c, '(unlike your visa. just kidding)', W / 2, 104, 190, 11);
  }));
}
function hammock() {
  const m = new Model();
  m.each([-1, 1], (s) => m.box(0.08, 1.15, 0.08, s * 0.95, 0, 0, C.darkwood, { rot: [0, 0, -s * 8] }).box(0.09, 0.06, 0.96, s * 0.86, 0, 0, C.darkwood)).box(1.75, 0.06, 0.09, 0, 0.02, 0, C.darkwood);
  const colors = [C.yellow, C.blue, C.red, C.white, C.teal, C.orange, C.pink, C.yellow];
  m.each(colors, (c, i) => {
    const z = -0.32 + i * 0.091, edge = Math.abs(i - 3.5) / 3.5;
    const points = Array.from({ length: 9 }, (_, k) => { const t = (k - 4) / 4; return [t * 0.76, 0.42 + t * t * 0.42 + edge * edge * 0.13 * (1 - t * t), z * (1 - 0.65 * t * t)]; });
    m.tube(points, 0.05, c, { seg: 16 });
  });
  return m.each([-1, 1], (s) => m.tube([[s * 0.76, 0.84, 0], [s * 0.84, 0.95, 0], [s * 0.9, 1.05, 0]], 0.014, C.cream));
}
function rug() {
  return new Model().box(2, 0.02, 1.5, 0, 0, 0, '#8c2f39', { r: 0 }).sign(1.94, 1.44, 0, 0.022, 0, picture(256, 192, (c, W, H) => {
    const bands = ['#c8202f', '#f6c72b', '#1f4fa3', '#f1e7d0', '#2b2d33', '#e07b2c'];
    c.fillStyle = '#a3202c'; c.fillRect(0, 0, W, H);
    for (let r = 0; r < 6; r++) { const y = r * 32; c.fillStyle = bands[r]; c.fillRect(0, y, W, 32); c.fillStyle = bands[(r + 3) % 6]; for (let x = -16; x < W; x += 32) { c.beginPath(); c.moveTo(x, y + 16); c.lineTo(x + 16, y + 2); c.lineTo(x + 32, y + 16); c.lineTo(x + 16, y + 30); c.fill(); } c.fillStyle = bands[(r + 1) % 6]; for (let x = 0; x < W; x += 32) c.fillRect(x - 5, y + 11, 10, 10); }
  }), { rot: [-90, 0, 0], finish: { roughness: 1 } });
}
function plant() {
  const m = new Model();
  m.lathe([[0.13, 0], [0.18, 0.3], [0.2, 0.31], [0.2, 0.35], [0.16, 0.35], [0.15, 0.28], [0, 0.28]], 0, 0, 0, '#c9704a');
  m.each([0, 60, 120, 180, 240, 300, 30, 150, 270], (a, i) => {
    const t = (a * Math.PI) / 180, reach = i < 6 ? 0.22 : 0.12, top = i < 6 ? 0.72 : 1.0;
    m.tube([[0, 0.28, 0], [Math.cos(t) * reach * 0.4, top * 0.8, Math.sin(t) * reach * 0.4], [Math.cos(t) * reach, top, Math.sin(t) * reach]], 0.01, '#3e7a35').ball(0.075, 0.018, 0.13, Math.cos(t) * reach, top, Math.sin(t) * reach, i % 2 ? C.leaf : '#437f38', { rot: [20, 90 - a, 0], seg: 10 });
  });
  return m;
}
function stereo() {
  const m = new Model();
  m.box(0.98, 0.42, 0.38, 0, 0.02, 0, C.darkwood, { r: 0.02 }).box(0.36, 0.3, 0.01, 0, 0.08, 0.19, C.black, { r: 0.005 });
  m.each([-0.33, 0.33], (x) => { m.node(x < 0 ? 'cone_left' : 'cone_right', [x, 0.24, 0.19]).cyl(0.13, 0.13, 0.02, x, 0.23, 0.19, C.dark, { rot: [90, 0, 0], seg: 24 }).ball(0.05, 0.05, 0.025, x, 0.24, 0.2, C.steel, { finish: 'metal' }); });
  m.node('body').each([-0.12, -0.06, 0, 0.06, 0.12], (x, i) => m.box(0.03, 0.05 + [3, 6, 4, 7, 2][i] * 0.018, 0.006, x, 0.12, 0.197, ['#4cff88', '#4cff88', '#ffe14c', '#ff8b3d', '#4cff88'][i], { finish: 'glow', r: 0 }));
  m.node('vinyl', [0.1, 0.46, 0]).cyl(0.15, 0.15, 0.012, 0.1, 0.455, 0, C.black, { finish: 'gloss', seg: 32 }).cyl(0.05, 0.05, 0.014, 0.1, 0.456, 0, C.yellow).box(0.03, 0.016, 0.05, 0.13, 0.457, 0, C.red, { r: 0 });
  return m.node('body').box(0.42, 0.02, 0.36, 0.1, 0.44, 0, C.steel, { finish: 'metal' }).tube([[0.32, 0.48, -0.14], [0.3, 0.5, 0], [0.18, 0.475, 0.06]], 0.008, C.steel, { finish: 'metal' }).box(0.2, 0.2, 0.012, -0.3, 0.44, -0.05, C.pink, { rot: [-14, 12, 0], r: 0 });
}
function treadmill() {
  const m = new Model();
  m.box(0.72, 0.14, 1.46, 0, 0.02, 0, C.dark, { finish: 'satin', r: 0.05 }).box(0.5, 0.02, 1.3, 0, 0.15, 0.04, '#3a3d44', { r: 0 });
  m.each([-1, 1], (s) => m.box(0.05, 1.05, 0.06, s * 0.32, 0.12, -0.62, C.steel, { finish: 'metal', rot: [8, 0, 0] }).tube([[s * 0.32, 1.06, -0.52], [s * 0.32, 1.0, -0.3], [s * 0.32, 0.92, -0.1]], 0.024, C.dark));
  m.box(0.7, 0.24, 0.07, 0, 1.03, -0.56, C.dark, { finish: 'satin', rot: [-20, 0, 0] }).sign(0.44, 0.15, 0, 1.16, -0.517, picture(160, 56, (c, W, H) => { c.fillStyle = '#0c1210'; c.fillRect(0, 0, W, H); c.fillStyle = '#ff6a3d'; label(c, '0.3 km', W / 2, 20, 150, 26); c.fillStyle = '#8fb'; label(c, 'to Bogota: 4,347', W / 2, 44, 150, 14); }), { glow: 0.9, rot: [-20, 0, 0] });
  m.node('belt', [0, 0.171, 0.04]);
  return m.each([-0.5, -0.25, 0, 0.25, 0.5], (z) => m.box(0.48, 0.004, 0.03, 0, 0.17, 0.04 + z, '#8b9099', { r: 0 })).node('body');
}
function shrine() {
  const m = new Model();
  m.box(0.5, 0.62, 0.36, 0, 0, 0, C.wood, { r: 0.02 }).box(0.5, 0.012, 0.4, 0, 0.62, 0, C.white, { r: 0 }).box(0.26, 0.012, 0.42, 0, 0.625, 0, C.pink, { r: 0 });
  m.slab([[-0.14, 0], [-0.14, 0.3], [0, 0.42], [0.14, 0.3], [0.14, 0]], 0.02, 0, 0.63, -0.16, C.blue).lathe([[0.075, 0], [0.06, 0.04], [0.035, 0.18], [0.02, 0.2]], 0, 0.64, -0.06, C.pink, { finish: 'satin' }).ball(0.035, 0.04, 0.035, 0, 0.87, -0.06, C.skin).each([-1, 1], (s) => m.tube([[s * 0.03, 0.8, -0.06], [s * 0.07, 0.84, -0.04], [s * 0.09, 0.91, -0.04]], 0.012, C.pink));
  m.ring(0.06, 0.006, 0, 0.9, -0.085, C.yellow, { finish: 'glow' });
  m.each([[-0.17, C.yellow, 0.13], [-0.1, C.blue, 0.09], [0.12, C.red, 0.11], [0.19, C.white, 0.15]], ([x, c, h]) => m.cyl(0.024, 0.024, h, x, 0.63, 0.1, c, { seg: 10 }).ball(0.009, 0.02, 0.009, x, 0.65 + h, 0.1, '#ffb52e', { finish: 'glow', seg: 8 }));
  return m;
}
const flagStripes = (m, w, h, x, y, z, stripes) => { let top = y + h; for (const [c, share] of stripes) { top -= h * share; m.box(w, h * share, 0.012, x, top, z, c, { r: 0, finish: 'satin' }); } return m; };
function flagColombia() {
  const m = new Model();
  flagStripes(m, 0.96, 0.64, 0.01, 0, 0, [[C.yellow, 0.5], [C.blue, 0.25], [C.red, 0.25]]);
  return m.cyl(0.016, 0.016, 1, 0, 0.13, 0, C.darkwood, { rot: [0, 0, 90] }).each([-0.42, 0.42], (x) => m.ball(0.014, 0.014, 0.02, x, 0.6, 0.01, C.brass, { finish: 'metal' }));
}
function poster(paint) { return () => new Model().box(0.6, 0.85, 0.02, 0, 0, 0, C.dark, { r: 0.006 }).sign(0.56, 0.81, 0, 0.425, 0.012, picture(192, 278, paint)); }
const posterCanada = poster((c, W, H) => {
  const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#77b7e6'); g.addColorStop(1, '#eef7ff'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, 190); c.lineTo(60, 90); c.lineTo(100, 150); c.lineTo(140, 80); c.lineTo(192, 180); c.lineTo(192, 278); c.lineTo(0, 278); c.fill(); c.fillStyle = '#c8202f'; c.fillRect(0, 205, W, 73); c.fillStyle = '#fff'; label(c, 'CANADA', W / 2, 228, 180, 34); label(c, "It's not that cold*", W / 2, 252, 180, 15); label(c, '*it is', W / 2, 268, 180, 9); c.fillStyle = '#234'; label(c, 'COME FOR THE POUTINE', W / 2, 24, 180, 15); label(c, 'STAY FOR THE PAPERWORK', W / 2, 44, 180, 14);
});
const posterHang = poster((c, W, H) => {
  c.fillStyle = '#ffd36b'; c.fillRect(0, 0, W, H); c.strokeStyle = '#7a4a22'; c.lineWidth = 8; c.beginPath(); c.moveTo(0, 60); c.lineTo(W, 74); c.stroke();
  c.fillStyle = '#6d6f73'; c.beginPath(); c.ellipse(96, 140, 34, 48, 0, 0, 7); c.fill(); c.beginPath(); c.arc(96, 92, 27, 0, 7); c.fill(); c.fillRect(76, 58, 9, 40); c.fillRect(107, 60, 9, 40);
  c.fillStyle = '#222'; c.fillRect(74, 84, 44, 14); c.fillStyle = '#fff'; for (const x of [85, 107]) { c.beginPath(); c.arc(x, 91, 4, 0, 7); c.fill(); }
  c.fillStyle = '#333'; label(c, 'HANG IN THERE', W / 2, 220, 180, 22); label(c, '(processing time: 14-68 months)', W / 2, 248, 184, 11);
});
function heater() {
  const m = new Model();
  m.box(0.5, 0.4, 0.2, 0, 0.05, 0, C.cream, { finish: 'satin', r: 0.04 }).box(0.4, 0.28, 0.01, 0, 0.11, 0.1, C.black, { r: 0 });
  m.each([0.16, 0.24, 0.32], (y) => m.cyl(0.011, 0.011, 0.36, 0, y - 0.18, 0.11, '#ff6a2b', { rot: [0, 0, 90], finish: 'glow', seg: 8 }));
  return m.each([-1, 1], (s) => m.box(0.06, 0.05, 0.28, s * 0.18, 0, 0, C.dark));
}
function dresser() {
  const m = new Model();
  cabinet(m, 1, 0.82, 0.42, 0.06, C.wood, C.darkwood, 0.03);
  m.box(1, 0.03, 0.5, 0, 0.88, 0, C.darkwood);
  m.each([0.08, 0.34, 0.6], (y, i) => { m.node(`drawer_${i + 1}`, [0, y, 0.2]).box(0.94, 0.24, 0.025, 0, y, 0.215, C.pine, { r: 0.01 }).box(0.86, 0.14, 0.32, 0, y + 0.02, 0.04, C.wood).box(0.6, 0.06, 0.22, 0, y + 0.13, 0.05, [C.red, C.blue, C.yellow][i], { r: 0.03 }).each([-0.25, 0.25], (x) => m.ball(0.02, 0.02, 0.02, x, y + 0.12, 0.235, C.brass, { finish: 'metal', seg: 10 })); });
  return m.node('body').box(0.2, 0.26, 0.02, 0.28, 0.91, -0.1, C.brass, { rot: [-12, -10, 0] }).box(0.15, 0.2, 0.005, 0.28, 0.94, -0.09, '#9ccbe0', { rot: [-12, -10, 0], r: 0 }).lathe([[0.04, 0], [0.06, 0.08], [0.03, 0.14], [0.04, 0.17]], -0.3, 0.91, 0, C.teal, { finish: 'gloss' });
}
function nightstand() {
  const m = new Model();
  feet(m, 0.36, 0.36, 0.14, C.darkwood).box(0.48, 0.38, 0.46, 0, 0.14, -0.01, C.wood).box(0.5, 0.03, 0.5, 0, 0.52, 0, C.darkwood);
  m.node('drawer', [0, 0.3, 0.22]).box(0.42, 0.15, 0.025, 0, 0.33, 0.225, C.pine).ball(0.018, 0.018, 0.018, 0, 0.405, 0.245, C.brass, { finish: 'metal' });
  return m.node('body').box(0.18, 0.1, 0.08, -0.08, 0.55, 0.05, C.red, { finish: 'satin' }).sign(0.13, 0.055, -0.08, 0.6, 0.0915, picture(80, 34, (c, W, H) => { c.fillStyle = '#111'; c.fillRect(0, 0, W, H); c.fillStyle = '#ff4a3a'; label(c, '4:59', W / 2, H / 2 + 1, 70, 28); }), { glow: 1 }).cyl(0.03, 0.026, 0.09, 0.13, 0.55, 0.08, '#bfe3ee', { finish: 'glass' });
}
function boxes() {
  const m = new Model(), k = '#b98a55', tape = '#dcc08a';
  m.box(0.6, 0.42, 0.55, -0.2, 0, -0.08, k, { r: 0.006 }).box(0.602, 0.424, 0.07, -0.2, 0, -0.08, tape, { r: 0 }).box(0.4, 0.32, 0.38, 0.3, 0, 0.14, '#a97b49', { r: 0.006, rot: [0, 14, 0] }).box(0.44, 0.3, 0.38, -0.22, 0.42, -0.1, '#c4965f', { r: 0.006, rot: [0, -9, 0] });
  const mark = (t, s) => picture(160, 90, (c, W, H) => { c.fillStyle = '#b98a55'; c.fillRect(0, 0, W, H); c.fillStyle = '#2a1c10'; label(c, t, W / 2, 34, 150, 30); label(c, s, W / 2, 66, 150, 18); });
  return m.sign(0.4, 0.22, -0.2, 0.2, 0.2, mark('MY LIFE', '23 kg max')).sign(0.3, 0.17, 0.35, 0.16, 0.33, mark('AREPA FLOUR', '(declared)'), { rot: [0, 14, 0] });
}
export function raccoon(m = new Model()) {
  const f = '#74777c', d = '#26272b';
  m.ball(0.17, 0.17, 0.22, 0, 0.2, -0.04, f).ball(0.12, 0.12, 0.1, 0, 0.18, 0.12, '#b5b4ae');
  m.each([-1, 1], (s) => m.ball(0.05, 0.07, 0.06, s * 0.1, 0.06, 0.12, d).ball(0.05, 0.06, 0.07, s * 0.12, 0.05, -0.14, d));
  m.each([0, 1, 2, 3, 4], (i) => m.ball(0.065 - i * 0.004, 0.065 - i * 0.004, 0.055, 0.03 * i, 0.16 + i * 0.045, -0.26 - i * 0.055 + (i > 2 ? 0.03 * (i - 2) : 0), i % 2 ? d : f));
  m.node('head', [0, 0.36, 0.1]).ball(0.14, 0.12, 0.12, 0, 0.42, 0.14, f).ball(0.115, 0.04, 0.05, 0, 0.43, 0.22, d).ball(0.055, 0.045, 0.07, 0, 0.385, 0.26, '#dcdad2').ball(0.02, 0.016, 0.016, 0, 0.4, 0.325, C.black);
  return m.each([-1, 1], (s) => m.ball(0.02, 0.022, 0.012, s * 0.05, 0.435, 0.262, C.white, { finish: 'gloss' }).ball(0.011, 0.012, 0.008, s * 0.05, 0.435, 0.273, C.black, { finish: 'gloss' }).ball(0.035, 0.045, 0.02, s * 0.1, 0.53, 0.12, f).ball(0.02, 0.028, 0.02, s * 0.1, 0.53, 0.132, C.cream));
}
function partyLights() {
  const m = new Model(), colors = ['#ff5a5a', '#ffd84a', '#59d98c', '#5ab4ff', '#ff7ad1'];
  const at = (t) => 0.3 - Math.sin(((t * 3) % 1) * Math.PI) * 0.18;
  m.tube(Array.from({ length: 25 }, (_, i) => [-0.74 + (i / 24) * 1.48, at(i / 24), -0.02]), 0.007, C.dark, { seg: 48 });
  return m.each(Array.from({ length: 13 }, (_, i) => i), (i) => m.ball(0.026, 0.036, 0.026, -0.7 + (i / 12) * 1.4, at((i + 0.3) / 12.6) - 0.035, 0, colors[i % 5], { finish: 'glow', seg: 8 }));
}
function greca() { // the moka pot every Colombian suitcase contains
  const m = new Model();
  m.cyl(0.05, 0.065, 0.09, 0, 0, 0, C.steel, { finish: 'metal', seg: 8 }).cyl(0.07, 0.048, 0.1, 0, 0.095, 0, C.steel, { finish: 'metal', seg: 8 });
  m.node('lid', [-0.06, 0.196, 0]).cyl(0.03, 0.07, 0.03, 0, 0.196, 0, C.steel, { finish: 'metal', seg: 8 }).ball(0.013, 0.013, 0.013, 0, 0.235, 0, C.black);
  return m.node('body').tube([[-0.065, 0.18, 0], [-0.125, 0.17, 0], [-0.12, 0.09, 0]], 0.012, C.black).box(0.24, 0.018, 0.24, 0, -0.018, 0, C.darkwood, { r: 0.008 });
}

export const models = {
  fridge: () => fridge({ body: '#c9d0d6', door: '#d9dfe4', inside: '#f2f6f7', handle: C.steel }),
  stinky_fridge: () => fridge({ body: '#a9a77f', door: '#c2bf93', inside: '#d9d6b4', handle: '#8f8b78', stinky: true }),
  stove: () => stove({ body: C.steel, door: '#3a3d43' }),
  oldstove: () => stove({ body: '#cbbf9d', door: '#d8cdab', grimy: true }),
  toilet, sofa, armchair, bed, sink, shower, counter, coffee_machine: coffeeMachine, garbage_can: garbageCan, wall_lamp: wallLamp, mirror, phone: phoneTable, canvas,
  washer, microwave, desk, hammock, rug, plant, stereo, treadmill, shrine, flag_colombia: flagColombia, poster_canada: posterCanada, poster_raccoon: posterHang,
  heater, dresser, nightstand, boxes, raccoon: () => raccoon(), party_lights: partyLights, greca,
};
