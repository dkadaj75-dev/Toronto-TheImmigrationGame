"""wear.py — prints, patterns and extra pieces of cloth. Everything is placed by where it is on the body, in metres,
so the same line in people.json works on every garment and every size of person."""
import math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import human as H

def rgb(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)
def ease(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def font(name, size): return ImageFont.truetype(os.path.join(os.environ['CONDO_FONTS'], name + '.ttf'), size)

def lettering(text, name='anton-400', height=220, leading=1.0):
    """A soft mask of one or more lines, cropped to the letters."""
    f = font(name, height); lines = text.split('\n'); d = ImageDraw.Draw(Image.new('L', (8, 8))); w = max(d.textlength(t, font=f) for t in lines); im = Image.new('L', (int(w) + 40, int(height * leading * len(lines)) + height // 2), 0); d = ImageDraw.Draw(im)
    for i, t in enumerate(lines): d.text((im.width / 2, height * (.65 + i * leading)), t, font=f, fill=255, anchor='mm')
    return im.crop(im.getbbox())

class Cloth:
    """Where on the body each pixel of a garment's picture ends up."""
    def __init__(self, person, p, faces, fuv, uvs, size=1024):
        self.size = size; J = person.lib.meta['joints']; at = lambda n: person.v[J[n + '____head']].mean(0) * H.UNIT; self.hip = at('upperleg01.L')[1]; self.neck = at('neck01'); self.arm = (at('upperarm01.L'), at('lowerarm01.L'), at('wrist.L'))
        self.pos = np.zeros((size, size, 3)); self.nor = np.zeros((size, size, 3)); self.ok = np.zeros((size, size), bool); tri, tu = H.triangles(faces), None
        corners = np.concatenate([np.stack([faces, fuv], -1)[:, [0, 1, 2]], np.stack([faces, fuv], -1)[:, [0, 2, 3]]]); n = np.zeros_like(p); c = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
        for i in range(3): np.add.at(n, tri[:, i], c)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); uv = np.stack([uvs[:, 0], 1 - uvs[:, 1]], 1) * size; P = p * H.UNIT
        for t in corners:
            q = uv[t[:, 1]]; lo = np.maximum(0, np.floor(q.min(0)).astype(int) - 2); hi = np.minimum(size, np.ceil(q.max(0)).astype(int) + 3); d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
            if abs(d) < 1e-9 or (hi <= lo).any(): continue
            xs, ys = np.meshgrid(np.arange(lo[0], hi[0]) + .5, np.arange(lo[1], hi[1]) + .5); a = ((q[1, 1] - q[2, 1]) * (xs - q[2, 0]) + (q[2, 0] - q[1, 0]) * (ys - q[2, 1])) / d; b = ((q[2, 1] - q[0, 1]) * (xs - q[2, 0]) + (q[0, 0] - q[2, 0]) * (ys - q[2, 1])) / d; e = 1 - a - b
            inside = (a > -.001) & (b > -.001) & (e > -.001); near = (a > -.25) & (b > -.25) & (e > -.25); block = (slice(lo[1], hi[1]), slice(lo[0], hi[0])); use = inside | (near & ~self.ok[block])
            w = np.stack([a, b, e], -1)[use]; self.pos[block][use] = w @ P[t[:, 0]]; self.nor[block][use] = w @ n[t[:, 0]]; self.ok[block] |= inside
        self.h = (self.pos[..., 1] - self.hip) / (self.neck[1] - self.hip)  # 0 at the hips, 1 at the neck
        x = np.abs(self.pos[..., 0]); s, e, w = self.arm; d = e - s; L = np.linalg.norm(d); q = np.stack([x, self.pos[..., 1], self.pos[..., 2]], -1) - s; along = (q @ (d / L)) / L
        self.along = np.where((x > s[0] - .01) & (self.h > -.35), along, -1)  # along the arm: 0 shoulder, 1 elbow, 2 wrist; −1 = not an arm

    def paint(self, im, mask, color, strength=1.):
        """Colour that keeps the folds of the cloth below it."""
        a = np.asarray(im, float).copy(); grey = a[..., :3].mean(-1); soft = np.asarray(Image.fromarray(np.clip(grey, 0, 255).astype('u1')).filter(ImageFilter.GaussianBlur(14)), float); fold = np.clip(grey / np.maximum(soft, 8), .55, 1.3)[..., None]
        k = (np.clip(mask, 0, 1) * strength)[..., None]; c = color if isinstance(color, np.ndarray) else rgb(color); a[..., :3] = a[..., :3] * (1 - k) + np.clip(c * fold, 0, 255) * k; return Image.fromarray(a.astype('u1'), 'RGBA')

    def apply(self, im, marks):
        im = im.resize((self.size, self.size), Image.Resampling.LANCZOS) if im.width != self.size else im
        for m in marks: im = getattr(self, m['kind'])(im, **{k: v for k, v in m.items() if k != 'kind'})
        return im

    # ---- the catalogue -------------------------------------------------------------------------
    def text(self, im, text, color='#ffffff', width=.24, at=.70, font='anton-400', side='front', leading=1., x=0., strength=.94):
        mask = lettering(text, font, 220, leading); k = width / mask.width; height = mask.height * k; y = self.hip + at * (self.neck[1] - self.hip); s = 1 if side == 'front' else -1
        u = (s * (self.pos[..., 0] - x) / width + .5) * mask.width; v = ((y - self.pos[..., 1]) / height + .5) * mask.height; ok = (u >= 0) & (u < mask.width - 1) & (v >= 0) & (v < mask.height - 1) & (s * self.nor[..., 2] > .12) & (self.along < .15)
        soft = np.asarray(mask.filter(ImageFilter.GaussianBlur(max(1, .0012 / k))), float) / 255; m = np.zeros(ok.shape); m[ok] = soft[v[ok].astype(int), u[ok].astype(int)]; return self.paint(im, m, color, strength)
    def stripes(self, im, color, width=.05, share=.5, low=-9., high=9.):
        y = (self.pos[..., 1] % width) / width; a = self.along * .30; y = np.where(self.along > .05, (a % width) / width, y); return self.paint(im, (y < share) & (self.h > low) & (self.h < high), color)
    def plaid(self, im, color, second=None, width=.075):
        n = np.abs(self.nor); q = self.pos; band = lambda t, a, b: ((((t / width) % 1) > a) & (((t / width) % 1) < b)).astype(float); lines = lambda t, a, b: np.stack([band(q[..., i] + .01, a, b) for i in range(3)], -1)
        def cross(a, b): l = lines(None, a, b); side = n.argmax(-1); return np.where(side == 2, l[..., 0] + l[..., 1], np.where(side == 0, l[..., 2] + l[..., 1], l[..., 0] + l[..., 2])) / 2
        im = self.paint(im, cross(.0, .42), color, .85); return self.paint(im, np.minimum(1, cross(.66, .72) * 2), second, .7) if second else im
    def bands(self, im, color, at, width=.05, arms=()):
        """Rings around the body at heights `at` (0 hips … 1 neck) and around the arms (0 shoulder … 2 wrist)."""
        size = self.neck[1] - self.hip; m = np.zeros(self.h.shape)
        for a in at: m = np.maximum(m, (np.abs(self.h - a) * size < width / 2) & (self.along < .15))
        for a in arms: m = np.maximum(m, np.abs(self.along - a) * .28 < width / 2)
        return self.paint(im, m, color)
    def sleeves(self, im, color, start=.22): return self.paint(im, self.along > start, color)
    def lower(self, im, color, below): return self.paint(im, self.h < below, color)
    def sash(self, im, color, width=.05): return self.paint(im, (np.abs(self.pos[..., 0] * .8 + (self.h - .5) * .42) < width) & (self.along < .1), color)
    def hivis(self, im, color='#f26a1b', band='#d9e04a', silver='#d8dadb'):
        x = np.abs(self.pos[..., 0]); vest = (self.along < .12) & (self.h > -.12) & ~((self.nor[..., 2] > 0) & (x < .012)); im = self.paint(im, vest, color)
        for w, c in ((.034, band), (.017, silver)): im = self.paint(im, vest & ((np.abs(x - .098) < w) | (np.abs(self.h - .30) < w / .48) | (np.abs(self.h - .02) < w / .48)), c)
        return im
    def vest(self, im, color): return self.paint(im, (self.along < .10) & ~((self.nor[..., 2] > 0) & (np.abs(self.pos[..., 0]) < .012 + .075 * np.clip((self.h - .62) / .38, 0, 1))), color)
    def badge(self, im, color='#e8e4da', x=-.085, at=.76, w=.058, h=.020, text=''):
        px, py = self.pos[..., 0] - x, self.pos[..., 1] - self.hip - at * (self.neck[1] - self.hip); im = self.paint(im, (np.abs(px) < w / 2) & (np.abs(py) < h / 2) & (self.nor[..., 2] > .1), color); return self.text(im, text, '#222222', w * .8, at, 'roboto-condensed-700', x=x) if text else im

# ---- extra pieces ------------------------------------------------------------------------------
def cloud(person):
    """Everything worn so far, as points with weights: what the next layer has to lie on."""
    parts = [q for q in person.parts if q['name'] in ('outfit', 'skin', 'head')]; return np.concatenate([q['v'] for q in parts]) / H.UNIT, np.concatenate([q['weights'] for q in parts])
def weigh(points, cloud_v, cloud_w, count=5):
    out = np.zeros((len(points), cloud_w.shape[1]))
    for i, p in enumerate(points): d = ((cloud_v - p) ** 2).sum(1); k = np.argpartition(d, count)[:count]; w = 1 / (d[k] + .02); out[i] = (cloud_w[k] * w[:, None]).sum(0) / w.sum()
    return out

def drape(person, name, image, neck, reach, top, closed=.60, fold=.03, rows=11, cols=40, scale=.34):
    """Cloth around the neck that falls over the shoulders. `reach(a)`: how far out it goes (decimetres), a = 0 in front."""
    v, w = cloud(person); a = np.arange(cols) / cols * 2 * math.pi; far = np.array([reach(t) for t in a]); near = np.abs(v[:, 1] - neck[1]) < 2.6; v2, w2 = v[near], w[near]; t = np.linspace(0, 1, rows)
    rings = []; high = None
    for k in t:
        r = closed + (far - closed) * ease(k, .22, 1.); x, z = r * np.sin(a), neck[2] + r * np.cos(a); under = np.full(cols, -99.)
        for i in range(cols): d = np.hypot(v2[:, 0] - x[i], v2[:, 2] - z[i]) < .17; under[i] = v2[d, 1].max() if d.any() and k > .2 else -99.
        fall = top - (top - neck[1] + .1) * ease(k, 0, .45) if high is None else np.minimum(high - .03, top - (top - neck[1] + .1) * ease(k, 0, .45) - np.maximum(0, k - .45) * 2.2)
        y = np.maximum(fall, np.where(under > -90, np.minimum(under + .10, top), -99)); high = y; rings.append(np.stack([x, y, z], 1))
    p = np.array(rings)
    for _ in range(3): p[1:-1] = p[1:-1] * .5 + (p[:-2] + p[2:]) * .25; p = p * .6 + (np.roll(p, 1, 1) + np.roll(p, -1, 1)) * .2
    out = p - [0, 0, neck[2]]; out[..., 1] = .35; out /= np.linalg.norm(out, axis=-1, keepdims=True); T = t[:, None]; p = p + out * (.05 + fold * (np.sin(a * 7 + T * 5) + .6 * np.sin(a * 13 - T * 8)) * ease(T, .15, .5) + .10 * np.exp(-((T - .30) / .12) ** 2) + .05 * np.exp(-((T - .55) / .10) ** 2))[..., None]
    inner = p[-1] - out[-1] * .06 - [0, .05, 0]; p = np.concatenate([p, inner[None]]); n = rows + 1; i, j = (q.ravel() for q in np.meshgrid(np.arange(n - 1), np.arange(cols), indexing='ij')); f = np.stack([i * cols + j, (i + 1) * cols + j, (i + 1) * cols + (j + 1) % cols, i * cols + (j + 1) % cols], 1)
    uv = np.stack([np.stack([j, j, j + 1, j + 1], 1) / cols, 1 - np.minimum(1, np.stack([i, i + 1, i + 1, i], 1) / (rows - 1))], -1).reshape(-1, 2); p = p.reshape(-1, 3); person.mesh(name, p, f, np.arange(len(uv)).reshape(-1, 4), uv, weigh(p, v, w), image, scale, whole=True)

def apron(person, image, low=-.36, high=.66, half=1.55, rows=15, cols=11, scale=.4):
    """A panel in front, from the chest to above the knees, and a band around the waist."""
    v, w = cloud(person); J = person.lib.meta['joints']; at = lambda n: person.v[J[n + '____head']].mean(0); hip, neck = at('upperleg01.L')[1], at('neck01')[1]; front = v[:, 2] > at('spine03')[2]; body = v[front & (np.abs(v[:, 0]) < 2.4)]; g = np.zeros((rows, cols, 3))
    for i in range(rows):
        t = i / (rows - 1); y = hip + (high + (low - high) * t) * (neck - hip); wide = half * (.55 + .45 * ease(t, .12, .34))
        for k in range(cols): x = (k / (cols - 1) * 2 - 1) * wide; d = np.hypot(body[:, 0] - x, body[:, 1] - y) < .42; g[i, k] = [x, y, body[d, 2].max() if d.any() else np.nan]
    for i in range(rows): row = g[i, :, 2]; ok = ~np.isnan(row); row[~ok] = np.interp(np.nonzero(~ok)[0], np.nonzero(ok)[0], row[ok]) if ok.any() else g[i - 1, :, 2][~ok]
    split = g[:, :, 1] < hip - .2; g[..., 2] = np.where(split, np.maximum(g[..., 2], g[..., 2].max(1, keepdims=True) - .25 - .35 * (np.abs(g[..., 0]) / half) ** 2), g[..., 2])  # hangs straight between the legs
    for _ in range(4): z = g[..., 2]; m = (np.pad(z, 1, mode='edge')[:-2, 1:-1] + np.pad(z, 1, mode='edge')[2:, 1:-1] + np.pad(z, 1, mode='edge')[1:-1, :-2] + np.pad(z, 1, mode='edge')[1:-1, 2:]) / 4; g[..., 2] = np.maximum(z, m)
    g[..., 2] += .09; p = g.reshape(-1, 3); i, j = (q.ravel() for q in np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing='ij')); f = np.stack([i * cols + j, (i + 1) * cols + j, (i + 1) * cols + j + 1, i * cols + j + 1], 1); uvp = np.stack([np.tile(np.linspace(0, 1, cols), rows), 1 - np.repeat(np.linspace(0, 1, rows), cols)], 1)
    back = p - [0, 0, .05]; f = np.concatenate([f, f[:, ::-1] + len(p)]); ww = weigh(np.concatenate([p, back]), v, w, 14); names = person.skeleton.names; calm = np.zeros(len(names)); calm[names.index('Hips')] = .5; calm[[names.index('LeftUpLeg'), names.index('RightUpLeg')]] = .25  # below the belt it swings with both legs at once
    k = ease(hip + .25 - np.concatenate([p, back])[:, 1], 0, .5)[:, None]; person.mesh('apron', np.concatenate([p, back]), f, f % len(p), uvp, ww * (1 - k) + calm * k, image, scale, whole=True)
