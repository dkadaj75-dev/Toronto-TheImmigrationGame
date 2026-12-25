"""face.py — what is painted on a face (brows, beard, make-up) and worn on a head (hats, scarves, glasses)."""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import human as H
import wear

def rgb(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)
def ease(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def noise(shape, cell, seed):
    r = np.random.default_rng(seed).random((max(2, shape[0] // cell + 2), max(2, shape[1] // cell + 2))) * 255
    return np.asarray(Image.fromarray(r.astype('u1')).resize((shape[1], shape[0]), Image.Resampling.BICUBIC), float) / 255

class Face:
    def __init__(self, person, v=None):
        self.p, self.lib, self.v = person, person.lib, person.v if v is None else v; J, B = self.lib.meta['joints'], {b['name']: b for b in self.lib.meta['bones']}
        at = lambda n, end='head': self.v[J[B[n][end]]].mean(0)
        self.eye = (at('eye.L'), at('eye.R')); self.mouth = at('oris05'); self.lower = at('oris01', 'tail'); self.chin = at('special04'); self.top = at('head', 'tail')
        self.head = np.isin(self.lib.regions, (0, 1)); hv = self.v[self.lib.regions == 0]; self.width = np.abs(hv[:, 0]).max(); self.crown = hv[:, 1].max(); self.back = hv[:, 2].min()
        ears = hv[np.abs(hv[:, 0]) > self.width * .93]; self.ear = ears.mean(0); self.ear[0] = self.width
        nose = hv[np.argmax(hv[:, 2] - 3 * np.abs(hv[:, 0]) - 2 * np.abs(hv[:, 1] - (self.eye[0][1] + self.mouth[1]) / 2))]; self.nose = nose
        used = self.lib.regions[self.lib.faces].max(1) <= 1; self.faces, self.fuv = self.lib.faces[used], self.lib.faceUVs[used]
        self.uvOf = np.zeros((len(self.v), 2)); self.uvOf[self.faces.reshape(-1)] = self.lib.uvs[self.fuv.reshape(-1)]; self.uvOf[:, 1] = 1 - self.uvOf[:, 1]
        self.n = np.zeros_like(self.v); t = H.triangles(self.lib.faces); c = np.cross(self.v[t[:, 1]] - self.v[t[:, 0]], self.v[t[:, 2]] - self.v[t[:, 0]])
        for i in range(3): np.add.at(self.n, t[:, i], c)
        self.n /= np.maximum(np.linalg.norm(self.n, axis=1, keepdims=True), 1e-9)

    # ---- paint ---------------------------------------------------------------------------------
    def mask(self, values, shape, blur):
        """One value per body vertex → a soft picture in the layout of the skin."""
        im = Image.new('F', (shape[1], shape[0]), 0); d = ImageDraw.Draw(im); uv = self.lib.uvs * [1, -1] + [0, 1]; f = values[self.faces].mean(1)
        for k in np.nonzero(f > .004)[0]: d.polygon([tuple(q) for q in uv[self.fuv[k]] * [shape[1], shape[0]]], fill=float(f[k]))
        return np.asarray(Image.fromarray(np.clip(np.asarray(im) * 255, 0, 255).astype('u1')).filter(ImageFilter.GaussianBlur(blur)), float) / 255
    def blend(self, im, mask, color): im[..., :3] = im[..., :3] * (1 - mask[..., None]) + rgb(color) * mask[..., None]

    def paint(self, im):
        """Beard, lips, eye rims and brows. Call it on a Face of the plain body: smiles and big noses would move the target."""
        s = self.p.spec; shape = im.shape[:2]; hair = (s.get('hair') or [None, '#2a1d16'])[1]; x, y, z = self.v.T; m = self.mouth
        if s.get('beard'):
            b = s['beard']; t = np.abs(x) / self.width; e = self.ear
            up = np.interp(t, [0, .28, .42, .62, .84, 1], [self.nose[1] - .13, self.nose[1] - .16, m[1] + .06, m[1] + .02, e[1] - .15, e[1] + .15]); low = self.chin[1] - .30
            k = ease(up - y, -.03, .08) * ease(y, low, low + .16) * ease(z, e[2] - .15, e[2] + .05) * self.head
            k *= 1 - np.exp(-((x / .24) ** 2 + ((y - (m[1] + self.lower[1]) / 2) / .115) ** 2) ** 2)  # not on the lips
            if b.get('style') == 'moustache': k *= (y > m[1] - .01) & (np.abs(x) < .33)
            if b.get('style') == 'goatee': k *= ease(-np.abs(x), -.36, -.24)
            grain = .62 + .75 * noise(shape, 3, 7) * noise(shape, 2, 8); self.blend(im, np.clip(self.mask(k, shape, 5) * grain * b.get('strength', .8), 0, .96), b.get('color', hair)); self.beard = k
        if s.get('scalp'):  # hair cut to a few millimetres
            line = self.hairline(); k = ease(y - line(self.v), -.02, .10) * (self.lib.regions == 0); self.blend(im, np.clip(self.mask(k, shape, 6) * (.70 + .5 * noise(shape, 2, 3)) * s['scalp'], 0, .97), hair)
        if s.get('lips'): self.blend(im, self.mask(np.exp(-((x / .24) ** 2 + ((y - (m[1] + self.lower[1]) / 2 - .025) / .068) ** 2) ** 3) * self.head * (z > m[2] - .25), shape, 3) * s['lips'][1], s['lips'][0])
        rim = np.zeros(len(self.v))
        for c in self.eye: r = np.linalg.norm(self.v - c, axis=1); rim = np.maximum(rim, (1 - ease(np.abs(r - .155), .012, .045)) * (z > c[2] + .05))
        self.blend(im, self.mask(rim * self.head, shape, 2.5) * (.62 if s['body']['sex'] < .5 else .34), '#1a1110')
        brow = self.lib.item('eyebrows', s.get('brows', 'eyebrow001')); self.decal(im, brow['file'], picture_of(brow['material']['diffuse']), s.get('browColor', hair), .92)

    def decal(self, im, file, image, color, strength):
        """Draws a strip that floats over the face (eyebrows) straight onto the skin."""
        _, _, w, a = H.fit(self.lib, self.v, file); refs = a['refs'].reshape(-1, 3); size = np.array([im.shape[1], im.shape[0]]); at = (self.uvOf[refs] * w[..., None]).sum(1) * size
        uv = a['uvs'].reshape(-1, 2) * [1, -1] + [0, 1]; f, fu = H.triangles(a['faceVerts'].reshape(-1, 4)), None; q = a['faceUVs'].reshape(-1, 4); fv = a['faceVerts'].reshape(-1, 4)
        corners = np.concatenate([np.stack([fv, q], -1)[:, [0, 1, 2]], np.stack([fv, q], -1)[:, [0, 2, 3]]]); alpha = np.asarray(image.resize((160, 160), Image.Resampling.LANCZOS), float)[..., 3] / 255; c = rgb(color); done = np.zeros(im.shape[:2])
        for tri in corners:
            p, t = at[tri[:, 0]], uv[tri[:, 1]] * 159; lo = np.floor(p.min(0)).astype(int) - 1; hi = np.ceil(p.max(0)).astype(int) + 2
            if (hi - lo).max() > 200: continue
            xs, ys = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); d = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
            if abs(d) < 1e-6: continue
            l0 = ((p[1, 1] - p[2, 1]) * (xs + .5 - p[2, 0]) + (p[2, 0] - p[1, 0]) * (ys + .5 - p[2, 1])) / d; l1 = ((p[2, 1] - p[0, 1]) * (xs + .5 - p[2, 0]) + (p[0, 0] - p[2, 0]) * (ys + .5 - p[2, 1])) / d; l2 = 1 - l0 - l1; ok = (l0 > -.02) & (l1 > -.02) & (l2 > -.02)
            u = np.clip((l0 * t[0, 0] + l1 * t[1, 0] + l2 * t[2, 0]).astype(int), 0, 159); vv = np.clip((l0 * t[0, 1] + l1 * t[1, 1] + l2 * t[2, 1]).astype(int), 0, 159); done[ys[ok], xs[ok]] = np.maximum(done[ys[ok], xs[ok]], alpha[vv[ok], u[ok]])
        k = np.asarray(Image.fromarray((done * 255).astype('u1')).filter(ImageFilter.GaussianBlur(1.6)), float)[..., None] / 255 * strength; im[..., :3] = im[..., :3] * (1 - k) + c * k

    # ---- on the head ---------------------------------------------------------------------------
    def hairline(self, drop=0.):
        """Height of the hairline all around: forehead, above the ears, nape."""
        brow = self.eye[0][1] + (self.crown - self.eye[0][1]) * .42 - drop; ear = self.ear[1] + .12 - drop; nape = self.ear[1] - .45 - drop; e = self.ear[2]
        return lambda p: np.where(p[..., 2] > e, ear + (brow - ear) * ease(p[..., 2], e + .1, self.eye[0][2] - .1), nape + (ear - nape) * ease(p[..., 2], self.back + .25, e))

    def shell(self, name, inside, offset, image, scale=.3, smooth=10, relief=None, tuck=.3, snap=None, free=None):
        """A layer over the body: the faces inside, moved out by `offset` (decimetres), smoothed like cloth, with a turned-in edge."""
        lib, v = self.lib, self.v; keep = inside[lib.faces].all(1); faces = lib.faces[keep]; ids = np.unique(faces); index = -np.ones(len(v), int); index[ids] = np.arange(len(ids)); f = index[faces]
        base, n = v[ids], self.n[ids]; off = offset[ids] if isinstance(offset, np.ndarray) else np.full(len(ids), offset); e = np.concatenate([f[:, [i, (i + 1) % 4]] for i in range(4)]); both = np.concatenate([e, e[:, ::-1]]); count = np.maximum(np.bincount(both[:, 0], minlength=len(ids)), 1)[:, None]
        for _ in range(6): n = n + np.stack([np.bincount(both[:, 0], n[both[:, 1], k], len(ids)) for k in range(3)], 1) / count; n /= np.linalg.norm(n, axis=1, keepdims=True)
        p = base + n * off[:, None]; hold = np.ones(len(ids)) if free is None else 1. - free[ids]  # `free` parts (ears) are pressed flat instead of pushing the cloth out
        for _ in range(smooth):
            p = p * .4 + np.stack([np.bincount(both[:, 0], p[both[:, 1], k], len(ids)) for k in range(3)], 1) / count * .6; short = off * .85 - ((p - base) * n).sum(1); p += n * (np.maximum(0, short) * hold)[:, None]
        if relief is not None: p = p + n * relief(p)[:, None]
        # the edge turns back towards the skin
        und = np.sort(e, 1); _, first, times = np.unique(und, axis=0, return_index=True, return_counts=True); edge = e[first[times == 1]]; ring = np.unique(edge); p[ring] = snap(p[ring]) if snap else p[ring]; inner = -np.ones(len(ids), int); inner[ring] = len(ids) + np.arange(len(ring))
        p = np.concatenate([p, base[ring] + (p[ring] - base[ring]) * tuck]); w = self.p.weights[ids]; w = np.concatenate([w, w[ring]]); f = np.concatenate([f, np.stack([edge[:, 1], edge[:, 0], inner[edge[:, 0]], inner[edge[:, 1]]], 1)])
        axis = np.array([0, (self.back + self.nose[2]) / 2 - .1]); u = np.arctan2(p[:, 0] - axis[0], p[:, 2] - axis[1]) / (2 * math.pi) + .5; y0, y1 = p[:, 1].min(), p[:, 1].max(); t = (p[:, 1] - y0) / (y1 - y0)
        cu = u[f]; cu = np.where((cu.max(1, keepdims=True) - cu > .5), cu + 1, cu); uv = np.stack([cu.reshape(-1) / 1.25, np.repeat(t[f][..., None], 1, -1).reshape(-1)], 1); wide = Image.new('RGBA', (int(image.width * 1.25), image.height)); wide.paste(image, (0, 0)); wide.paste(image.crop((0, 0, wide.width - image.width, image.height)), (image.width, 0))
        self.p.mesh(name, p, f, np.arange(len(uv)).reshape(-1, 4), uv, w, wide, scale, whole=True); return p

    def cloth(self, color, size=(256, 128), stripes=0, folds=0., grain=.10, seed=1):
        c = rgb(color); g = 1 + (noise(size[::-1], 3, seed) - .5) * grain + (noise(size[::-1], 24, seed + 1) - .5) * .14; x, y = np.meshgrid(np.linspace(0, 1, size[0]), np.linspace(0, 1, size[1]))
        if stripes: g = g * (1 - .20 * (.5 + .5 * np.cos(x * stripes * 2 * math.pi)) ** 2)
        if folds: g = g * (1 - .32 * (.5 + .5 * np.sin((y * folds + np.sin(x * 2 * math.pi) * .8 + noise(size[::-1], 40, seed + 5) * .5) * 2 * math.pi)) ** 5)
        return Image.fromarray(np.concatenate([np.clip(c * g[..., None], 0, 255), np.full((*size[::-1], 1), 255.)], -1).astype('u1'), 'RGBA')

    def dome(self, name, line, lift, image, rows=9, cols=32, scale=.3, relief=None, thick=.10):
        """A clean shape over the skull, from `line` (height of its edge, all around) up to the crown. `lift(t, a)`: distance
        from the head in decimetres, t = 0 at the edge … 1 at the top, a = angle from the front. Returns the points of the edge."""
        y = self.v[:, 1]; skull = self.v[(self.lib.regions == 0) & ~self.ears() & (y > self.eye[0][1] + .1)]; cy = self.eye[0][1] + .05; cz = (skull[:, 2].min() + skull[:, 2].max()) / 2
        c = np.array([0, cy, cz]); axes = np.array([np.abs(skull[:, 0]).max(), self.crown - cy, (skull[:, 2].max() - skull[:, 2].min()) / 2]); k = (skull - c) / axes; q = np.linalg.norm(k, axis=1); k /= q[:, None]
        angle = np.arange(cols) / cols * 2 * math.pi; at = lambda a, p: np.stack([np.cos(p) * np.sin(a), np.sin(p), np.cos(p) * np.cos(a)], -1)
        def radius(d): near = d @ k.T > .965; return np.where(near.any(-1), np.where(near, q, 0).max(-1), 1.)
        low = np.zeros(cols)
        for _ in range(8): p = c + at(angle, low) * axes * radius(at(angle, low))[:, None]; low = np.arcsin(np.clip((line(p) - cy) / axes[1] / radius(at(angle, low)), -.9, .95))
        t = np.linspace(0, 1, rows + 1)[:, None]; phi = low * (1 - t) + math.pi / 2 * t; d = at(np.broadcast_to(angle, phi.shape), phi); r = radius(d)
        for _ in range(3): r = (r + np.roll(r, 1, 1) + np.roll(r, -1, 1) + np.concatenate([r[:1], r[:-1]]) + np.concatenate([r[1:], r[-1:]])) / 5
        r[-1] = r[-1].mean(); out = d / np.linalg.norm(d, axis=-1, keepdims=True); L = np.broadcast_to(np.asarray(lift(t, angle[None])), phi.shape).copy(); L[-1] = L[-1].mean(); p = c + d * axes * r[..., None]
        if relief is not None: extra = relief(p); extra[-1] = extra[-1].mean(); L = L + extra
        p = p + out * L[..., None]; rim = p[0].copy(); inner = p[0] - out[0] * thick; p = np.concatenate([inner[None], p]); n = rows + 2; i, j = np.meshgrid(np.arange(n - 1), np.arange(cols), indexing='ij'); i, j = i.ravel(), j.ravel()
        f = np.stack([i * cols + j, i * cols + (j + 1) % cols, (i + 1) * cols + (j + 1) % cols, (i + 1) * cols + j], 1); u = np.stack([j, j + 1, j + 1, j], 1) / cols; w = np.stack([np.maximum(0, i - 1), np.maximum(0, i - 1), i, i], 1) / rows
        uv = np.stack([u.ravel(), w.ravel()], 1); one = np.zeros((n * cols, len(self.p.skeleton.names))); one[:, self.p.skeleton.names.index('Head')] = 1; self.p.mesh(name, p.reshape(-1, 3), f, np.arange(len(uv)).reshape(-1, 4), uv, one, image, scale, whole=True); return rim

    def afro(self, color, size):
        line = self.hairline(); r = np.random.default_rng(4); dirs = r.normal(size=(50, 3)); ph = r.random(50) * 6; big = size * 10
        im = np.asarray(self.cloth(color, (320, 192), grain=1.4, seed=9), float); im[..., :3] = np.clip(im[..., :3] * (.70 + .6 * noise((192, 320), 4, 12))[..., None], 0, 255)
        self.dome('hair', lambda p: line(p) + .04 - .30 * np.exp(-((p[..., 2] - self.ear[2]) / .45) ** 2), lambda t, a: .05 + big * ease(t, -.02, .30) * (.82 + .18 * ease(t, .4, 1)), Image.fromarray(im.astype('u1'), 'RGBA'), 13, 40, .3, relief=lambda p: np.sin((p @ dirs.T) * 7 + ph).mean(-1) * .28 * big, thick=.06)

    def ears(self):
        d = (self.v - self.ear) * [1, 1, 1]; return (np.abs(np.abs(self.v[:, 0]) - self.width) < .16) & (np.abs(d[:, 1]) < .40) & (np.abs(d[:, 2]) < .30)

    def hat(self):
        """Returns the line above which no hair shows."""
        o = self.p.spec['hat']; kind, c = o['kind'], o.get('color', '#333333'); y = self.v[:, 1]; brow = self.eye[0][1]; ear = self.ear[1]
        level = lambda front, back: (lambda p: back + (front - back) * ease(p[..., 2], self.back + .2, self.eye[0][2] - .1))
        if kind == 'toque':
            line = level(brow + .32, ear - .02); im = self.cloth(c, (384, 128), stripes=44, grain=.25)
            if o.get('band'): im.paste(self.cloth(o['band'], (384, 128), stripes=44, grain=.25).crop((0, 88, 384, 128)), (0, 88))
            tall = o.get('tall', .30); self.dome('hat', line, lambda t, a: .12 + .07 * (1 - ease(t, .28, .33)) + tall * ease(t, .55, 1) * (1 + .3 * np.cos(a + math.pi)), im, 12, 36, thick=.16)
            if o.get('pompom'): self.ball((0, self.crown + .30 + tall, (self.back + self.nose[2]) / 2 - .22), .27, self.cloth(o['pompom'], (64, 64), grain=1.2))
        elif kind in ('cap', 'hard'):
            hard = kind == 'hard'; line = level(brow + (.45 if hard else .36), ear + (.20 if hard else .10)); im = self.cloth(c, (512, 128), stripes=0 if hard else 6, grain=.02 if hard else .1)
            if o.get('text'): self.badge(im, o)
            rim = self.dome('hat', line, lambda t, a: (.26 if hard else .12) + (.10 if hard else .06) * ease(t, .3, 1) + (.05 * np.cos(a) ** 8 * (1 - t) if not hard else .04 * (np.abs(np.sin(a)) < .18)), im, 9, 36, .5 if o.get('text') else .3, thick=.12); self.brim(rim, o.get('brim', c), hard)
        elif kind == 'turban':
            line = lambda p: level(brow + .30, ear + .06)(p) + .34 * np.exp(-(p[..., 0] / .24) ** 2) * (p[..., 2] > self.ear[2])
            self.dome('hat', line, lambda t, a: .10 + .52 * np.sin(np.clip(t * 1.25 + .06, 0, 1) * math.pi * .74) ** .8, self.cloth(c, (320, 160), grain=.10), 16, 44, .35, relief=lambda p: .045 * np.sin((p[..., 1] + np.abs(p[..., 0]) * .62 * np.sign(p[..., 2] - self.ear[2])) * 15), thick=.2)
        elif kind == 'fedora':
            item = self.lib.item('hats', o.get('id', 'fedora01')); self.p.add('hat', item['file'], self.p.colored(item['material'], c), .25); line = level(brow + .36, ear + .10)
        elif kind == 'hijab':
            top, wide, tall = brow - .30, self.width * .80, .84; ring = lambda p: np.hypot(p[..., 0] / wide, (p[..., 1] - top) / tall)
            inside = np.isin(self.lib.regions, (0, 1)) & (y > self.chin[1] - .62) & ~((ring(self.v) < 1) & (self.v[:, 2] > self.ear[2] + .12))
            def snap(p): front = (p[:, 2] > self.ear[2]) & (p[:, 1] > self.chin[1] - .30); k = ring(p); f = np.maximum(k, .3); p[front, 0] /= f[front]; p[front, 1] = top + (p[front, 1] - top) / f[front]; return p
            im = self.cloth(c, (320, 256), folds=4, grain=.08); self.shell('hat', inside, .10 + .12 * ease(self.chin[1] - y, 0, .5), im, .34, 40, snap=snap, free=self.ears()); self.scarf({'color': c, 'reach': [1.95, 1.35, 1.15], 'top': -.10, 'fold': .035}); line = lambda p: np.full(p.shape[:-1], -9.)
        return line

    def scarf(self, o):
        """Around the neck, over whatever is worn: a winter scarf, or the lower half of a hijab."""
        front, side, back = o.get('reach', [1.10, 1.18, 1.05]); neck = np.array([0, self.chin[1] - .95, self.ear[2] - .08]); im = self.cloth(o['color'], (320, 128), folds=3, grain=.2)
        if o.get('stripe'): im.paste(self.cloth(o['stripe'], (320, 128), folds=3, grain=.2).crop((0, 88, 320, 106)), (0, 88))
        wear.drape(self.p, 'scarf', im, neck, lambda a: side + (front - side) * max(0, math.cos(a)) ** 2 + (back - side) * max(0, -math.cos(a)) ** 2, self.chin[1] + o.get('top', -.20), closed=self.width * o.get('closed', .84), fold=o.get('fold', .02))

    def badge(self, im, o):
        import os
        from PIL import ImageFont
        d = ImageDraw.Draw(im); f = ImageFont.truetype(os.path.join(os.environ['CONDO_FONTS'], 'anton-400.ttf'), o.get('size', 52)); w = d.textlength(o['text'], font=f)
        for x in (0, im.width): d.text((x - w / 2, im.height * .50), o['text'], font=f, fill=(*[int(k) for k in rgb(o.get('ink', '#ffffff'))], 255), anchor='lm')

    def brim(self, rim, color, hard):
        """A stiff half-moon in front of a cap, all around a hard hat, from the points of its edge."""
        n = len(rim); pts, faces = [], []; c = rim.mean(0); order = range(n) if hard else [i % n for i in range(-(n // 4) + 1, n // 4)]
        for i in order:
            a = i / n * 2 * math.pi; out = rim[i] - c; out[1] = 0; out /= np.linalg.norm(out); front = max(0, math.cos(a)); reach = .12 + .26 * front ** 2 if hard else .70 * front ** .55; drop = .06 if hard else .05 + .13 * (1 - front) + .10 * front
            inner = rim[i] - out * .05 + [0, .03, 0]; outer = rim[i] + (out if hard else out * .35 + np.array([0, 0, .65])) * reach - [0, drop, 0]
            for q, dy in ((inner, 0), (outer, 0), (outer, -.035), (inner, -.05)): pts.append(q + [0, dy, 0])
        m = len(order)
        for i in range(m if hard else m - 1):
            for k in range(4): a, b, j = i * 4 + k, i * 4 + (k + 1) % 4, (i + 1) % m * 4; faces.append((a, b, j + (k + 1) % 4, j + k))
        self.solid('hat_brim', pts, faces, color)
    def ball(self, c, r, image):
        n, k = 12, 8; pts = [np.array(c) + r * np.array([math.sin(math.pi * j / k) * math.cos(2 * math.pi * i / n), math.cos(math.pi * j / k), math.sin(math.pi * j / k) * math.sin(2 * math.pi * i / n)]) for j in range(k + 1) for i in range(n)]
        self.solid('hat_ball', pts, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(k) for i in range(n)], None, image)
    def solid(self, name, pts, faces, color, image=None, bone='Head'):
        pts = np.array(pts, float); faces = np.array(faces); w = np.zeros((len(pts), len(self.p.skeleton.names))); w[:, self.p.skeleton.names.index(bone)] = 1
        self.p.mesh(name, pts, faces, np.tile([[0, 1, 2, 3]], (len(faces), 1)), np.array([[.2, .2], [.8, .2], [.8, .8], [.2, .8]]), w, image or Image.new('RGBA', (8, 8), (*[int(c) for c in rgb(color)], 255)), 1. if image is None else .3, whole=True)
    def tube(self, path, r, closed=False, sides=5):
        path = np.array(path, float); n = len(path); pts, faces = [], []
        for i in range(n):
            d = path[(i + 1) % n if closed else min(n - 1, i + 1)] - path[(i - 1) % n if closed else max(0, i - 1)]; d /= np.linalg.norm(d); a = np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [0, 1, 0]); a /= np.linalg.norm(a); b = np.cross(d, a)
            pts += [path[i] + r * (math.cos(t) * a + math.sin(t) * b) for t in np.arange(sides) * 2 * math.pi / sides]
        for i in range(n if closed else n - 1):
            for k in range(sides): j = (i + 1) % n; faces.append((i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides, j * sides + k))
        return pts, faces
    def glasses(self, color='#1c1c1e', shape='round', dark=False, r=.017):
        pts, faces = [], []; add = lambda pf: (faces.extend([tuple(i + len(pts) for i in q) for q in pf[1]]), pts.extend(pf[0])); L = self.eye[0]; z = self.eye[0][2] + .34; w, h = (.235, .20) if shape == 'round' else (.265, .175); k = 2. if shape == 'round' else 3.4; lens = []
        for s in (1, -1):
            c = np.array([s * (L[0] + .015), L[1] - .02, z]); ring = [c + np.array([np.sign(math.cos(t)) * abs(math.cos(t)) ** (2 / k) * w, np.sign(math.sin(t)) * abs(math.sin(t)) ** (2 / k) * h, -.10 * (abs(math.cos(t)) if math.cos(t) * s > 0 else 0)]) for t in np.arange(20) * 2 * math.pi / 20]; add(self.tube(ring, r, True)); lens.append(ring)
            hinge = c + [s * w, .05, -.10]; add(self.tube([hinge, hinge + [s * .05, .0, -.12], [s * (self.width * .985), self.ear[1] + .20, self.ear[2] + .12], [s * self.width * .97, self.ear[1] + .02, self.ear[2] - .22]], r * .85))
        add(self.tube([[L[0] + .015 - w, L[1] + .02, z], [0, L[1] + .06, z + .06], [-(L[0] + .015 - w), L[1] + .02, z]], r)); self.solid('glasses', pts, faces, color)
        if dark:
            for ring in lens: c = np.mean(ring, 0); self.solid('lens', [*ring, c + [0, 0, .04]], [(i, (i + 1) % 20, 20, 20) for i in range(20)], '#15171b')

def picture_of(name):
    from person import picture
    return picture(name)
