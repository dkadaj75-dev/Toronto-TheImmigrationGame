"""person.py — a spec from people.json → parts, one picture for all of them, bones."""
import math, os, zlib
import numpy as np
from PIL import Image
import human as H
import wear
from face import Face

TEX = os.path.join(H.DATA, 'textures')
FEATURES = ['nose/nose-width1', 'nose/nose-width3', 'nose/nose-scale-vert', 'nose/nose-hump', 'nose/nose-point-width', 'mouth/mouth-scale-horiz', 'mouth/mouth-upperlip-height', 'chin/chin-width', 'chin/chin-height', 'cheek/cheek-bones', 'cheek/cheek-volume', 'head/head-scale-horiz', 'head/head-scale-vert', 'eyes/eye-scale', 'eyes/eye-height1', 'forehead/forehead-scale-vert']
def rgb(h): h = h.lstrip('#'); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], float)
_images = {}
def picture(name):
    if name not in _images: _images[name] = Image.open(os.path.join(TEX, name)).convert('RGBA')
    return _images[name]

def tinted(image, color, gain=1.):
    """A grey "dye" picture in a colour; light stays a little lighter than the cloth, folds darker."""
    a = np.asarray(image, float); grey = a[..., :3].mean(-1, keepdims=True) / 255 * gain; c = rgb(color)
    out = np.where(grey < 1, c * grey, c + (255 - c) * np.minimum(1, grey - 1) * .6); return Image.fromarray(np.concatenate([np.clip(out, 0, 255), a[..., 3:]], -1).astype('u1'), 'RGBA')
def strands(image, color):
    """Hair: mostly its own colour, with a soft shine instead of white streaks."""
    a = np.asarray(image, float); grey = a[..., :3].mean(-1, keepdims=True) / 255; c = rgb(color)
    out = c * (.42 + .75 * grey) + 26 * np.clip(grey - .72, 0, 1); return Image.fromarray(np.concatenate([np.clip(out, 0, 255), a[..., 3:]], -1).astype('u1'), 'RGBA')

def printed(im, o):
    """A word on a flat piece of cloth: {text, ink, font, at, width}."""
    if not o.get('text'): return im
    mask = wear.lettering(o['text'], o.get('font', 'anton-400'), 160); w = int(im.width * o.get('width', .55)); mask = mask.resize((w, max(1, int(mask.height * w / mask.width))), Image.Resampling.LANCZOS); im = im.copy(); im.paste(Image.new('RGBA', mask.size, (*[int(c) for c in rgb(o.get('ink', '#ffffff'))], 255)), ((im.width - w) // 2, int(im.height * o.get('at', .22) - mask.height / 2)), mask); return im
def normals(v, tri):
    n = np.zeros_like(v); a, b, c = v[tri[:, 0]], v[tri[:, 1]], v[tri[:, 2]]; f = np.cross(b - a, c - a)
    for i in range(3): np.add.at(n, tri[:, i], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def islands(corners, count):
    """Label per face: faces that share texture corners belong together."""
    parent = np.arange(count)
    def find(i):
        while parent[i] != i: parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for face in corners:
        r = find(face[0])
        for c in face[1:]: parent[find(c)] = r
    return np.array([find(f[0]) for f in corners])

class Atlas:
    """Collects the used patches of many pictures and lays them out on one sheet."""
    def __init__(self): self.patches = []
    def add(self, image, box, scale, cut=False):
        self.patches.append([image, box, scale, cut]); return len(self.patches) - 1
    def layout(self, width, zoom, gap=3):
        sizes = [(max(4, math.ceil((b[2] - b[0]) * im.width * s * zoom)), max(4, math.ceil((b[3] - b[1]) * im.height * s * zoom))) for im, b, s, _ in self.patches]
        order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1]); sky = [(0, 0, width)]; at = [None] * len(sizes); high = 0  # skyline: (x, y, w)
        for i in order:
            w, h = sizes[i][0] + gap * 2, sizes[i][1] + gap * 2; best = None
            if w > width: return None
            for k, (x, _, _) in enumerate(sky):
                if x + w > width: continue
                y = max(s[1] for s in sky if s[0] < x + w and s[0] + s[2] > x)
                if best is None or (y + h, x) < best[:2]: best = (y + h, x, y)
            if best is None: return None
            top, x, y = best; at[i] = (x + gap, y + gap); high = max(high, top); new = []
            for sx, sy, sw in sky:
                if sx + sw <= x or sx >= x + w: new.append((sx, sy, sw)); continue
                if sx < x: new.append((sx, sy, x - sx))
                if sx + sw > x + w: new.append((x + w, sy, sx + sw - x - w))
            sky = sorted(new + [(x, top, w)])
        return at, sizes, high
    def build(self, width, height):
        lo, hi = .05, 3.; best = None
        for _ in range(14):
            mid = (lo + hi) / 2; r = self.layout(width, mid)
            if r and r[2] <= height: best, lo = r, mid
            else: hi = mid
        at, sizes, _ = best; sheet = Image.new('RGBA', (width, height), (120, 110, 100, 0)); self.zoom = lo; self.place = []
        for (im, box, s, cut), (x, y), (w, h) in zip(self.patches, at, sizes):
            src = (box[0] * im.width, box[1] * im.height, box[2] * im.width, box[3] * im.height); g = 3
            px, py = (src[2] - src[0]) / w * g, (src[3] - src[1]) / h * g
            patch = im.transform((w + 2 * g, h + 2 * g), Image.Transform.EXTENT, (src[0] - px, src[1] - py, src[2] + px, src[3] + py), Image.Resampling.BICUBIC) if w >= (src[2] - src[0]) * .7 else shrink(im, (src[0] - px, src[1] - py, src[2] + px, src[3] + py), (w + 2 * g, h + 2 * g))
            if not cut: patch.putalpha(255)
            sheet.paste(patch, (x - g, y - g)); self.place.append((x / width, y / height, w / width, h / height))
        return sheet
    def map(self, patch, uv):
        """Picture coordinates (v down) → sheet coordinates."""
        b = self.patches[patch][1]; x, y, w, h = self.place[patch]
        return np.stack([x + (uv[:, 0] - b[0]) / (b[2] - b[0]) * w, y + (uv[:, 1] - b[1]) / (b[3] - b[1]) * h], 1)

def shrink(im, box, size):
    x0, y0, x1, y1 = (int(math.floor(box[0])), int(math.floor(box[1])), int(math.ceil(box[2])), int(math.ceil(box[3])))
    a = np.asarray(im); ys = np.clip(np.arange(y0, y1), 0, im.height - 1); xs = np.clip(np.arange(x0, x1), 0, im.width - 1); c = a[ys][:, xs].astype(float)
    alpha = c[..., 3:] / 255; pre = np.concatenate([c[..., :3] * alpha, c[..., 3:]], -1)  # edge pixels keep the colour of the hair, not of the backdrop
    chan = [np.asarray(Image.fromarray(pre[..., k].astype('f4'), 'F').resize(size, Image.Resampling.LANCZOS)) for k in range(4)]; al = np.clip(chan[3], 0, 255); k = np.maximum(al / 255, 1e-3)
    solid = np.asarray(Image.fromarray(c[..., :3].astype('u1')).resize(size, Image.Resampling.LANCZOS)).astype(float)
    out = [np.where(al > 6, np.clip(chan[i] / k, 0, 255), solid[..., i]) for i in range(3)]; return Image.fromarray(np.stack([*out, al], -1).astype('u1'), 'RGBA')

class Person:
    def __init__(self, lib, skeleton, spec):
        self.lib, self.skeleton, self.spec = lib, skeleton, spec; v = lib.base.copy()
        H.macro(lib, v, **spec['body']); ground = np.unique(lib.faces)
        self.plain = v.copy(); self._features(v)  # `plain`: the same body before its own face, where paint is easy to place
        for q in (v, self.plain): q[:, 1] -= q[ground, 1].min()
        size = spec['tall'] / H.UNIT / v[ground, 1].max(); v *= size; self.plain *= size; self.v = v
        self.weights = self._base_weights(); self.parts = []; self.atlas = Atlas(); self.hidden = np.zeros(len(v), bool)
        self._dress(); self._body(); self._hair()

    def _features(self, v):
        """Nobody has the same nose: small random differences from the person's name, then what the spec asks for."""
        lib, spec = self.lib, self.spec; r = np.random.default_rng(zlib.crc32(spec['id'].encode())); some = spec.get('variety', .28)
        for name in FEATURES: H.detail(lib, v, name, float(np.clip(r.normal() * some, -.9, .9)))
        for name, amount in spec.get('face', {}).items(): H.detail(lib, v, name, amount)
        body = spec['body']; origin = max(('african', 'asian', 'caucasian'), key=lambda k: body.get(k, 0))
        for name, amount in spec.get('mood', {}).items():  # 'mouth-corner-puller' = smile; * = both sides
            for side in ('left', 'right') if '*' in name else ('',): lib.target(v, f"expression/units/{origin}/{name.replace('*', side)}", amount)

    # ---- skin weights ----
    def _base_weights(self):
        lib = self.lib; owner = self.skeleton.owners(lib); w = np.zeros((len(lib.base), len(self.skeleton.names)))
        rows = np.repeat(np.arange(len(lib.base)), np.diff(lib.wOff.astype(int))); np.add.at(w, (rows, owner[lib.wBone]), lib.wVal)
        s = w.sum(1, keepdims=True); return w / np.where(s > 0, s, 1)

    # ---- one wrapped item ----
    def add(self, name, file, image, scale, cut=False, keep=None, group=None, whole=False, region=None, height=None):
        """image: a picture, or a function(island's mean height in metres, is_top) → picture."""
        p, refs, rw, a = H.fit(self.lib, self.v, file); self.mesh(name, p, *H.quads(a), a['uvs'].reshape(-1, 2), np.einsum('ij,ijk->ik', rw, self.weights[refs]), image, scale, cut, keep, whole)
    def mesh(self, name, p, faces, fuv, uvs, weights, image, scale, cut=False, keep=None, whole=False):
        uv = np.stack([uvs[:, 0], 1 - uvs[:, 1]], 1)
        if keep is not None: ok = keep(p, faces); faces, fuv = faces[ok], fuv[ok]
        if not len(faces): return
        n = normals(p, H.triangles(faces)); label = np.zeros(len(faces), int) if whole else islands(fuv, len(uv)); patch = np.zeros(len(faces), int); boxes = {}
        for l in np.unique(label):
            sel = label == l; q = uv[fuv[sel].reshape(-1)]; boxes[l] = [*q.min(0), *q.max(0), p[faces[sel].reshape(-1), 1].mean() * H.UNIT]
        for l, b in boxes.items():
            im, s = image(b[4], b[:4]) if callable(image) else (image, scale); patch[label == l] = self.atlas.add(im, tuple(b[:4]), s, cut)
        pairs = np.stack([faces.reshape(-1), fuv.reshape(-1), np.repeat(patch, 4)], 1); u, inverse = np.unique(pairs, axis=0, return_inverse=True)
        self.parts.append({'name': name, 'v': p[u[:, 0]] * H.UNIT, 'n': n[u[:, 0]], 'uv0': uv[u[:, 1]], 'patch': u[:, 2], 'f': H.triangles(inverse.reshape(-1, 4)), 'weights': weights[u[:, 0]], 'cut': cut})

    def _dress(self):
        s, lib = self.spec, self.lib; o = s['outfit']; item = lib.item('outfits', o['id']); m = item['material']; p, refs, w, a = H.fit(lib, self.v, item['file']); faces, fuv = H.quads(a); uvs = a['uvs'].reshape(-1, 2)
        hip = self.v[lib.meta['joints']['upperleg01.L____head']].mean(0)[1] * H.UNIT; made = {k: self._cloth(o, k, m) for k in ('top', 'bottom')}
        for k in made:
            marks = o.get(k + 'Marks')
            if marks: self.cloth = getattr(self, 'cloth', None) or wear.Cloth(self, p, faces, fuv, uvs); made[k] = self.cloth.apply(made[k], marks)
        split = o.get('split', .02); pick = lambda y, box: made['top' if y > hip + split else 'bottom']; self.mesh('outfit', p, faces, fuv, uvs, np.einsum('ij,ijk->ik', w, self.weights[refs]), lambda y, box: (pick(y, box), .36 * 2048 / pick(y, box).width), None, whole=False)
        self.hidden[lib.proxy(item['file'])[1]['deleteVerts']] = True; o = s['shoes']; item = lib.item('shoes', o['id']); plain = picture(item['material']['diffuse'])
        self.add('shoes', item['file'], tinted(plain, o['color'], o.get('gain', 1.7)) if o.get('color') else plain, .16); self.hidden[lib.proxy(item['file'])[1]['deleteVerts']] = True

    def colored(self, material, color):
        return tinted(picture(material.get('solid') or material.get('dye') or material['diffuse']), color, 1.25) if color else picture(material['diffuse'])
    def _cloth(self, o, part, m):
        color = o.get(part)
        if not color: return picture(m['diffuse'])
        return tinted(picture((o.get('plain') and part == 'top' and m.get('solid')) or m.get('dye') or m['diffuse']), color, o.get(part + 'Gain', o.get('gain', 1.25)))

    def _body(self):
        s, lib, v = self.spec, self.lib, self.v; skin = lib.item('skins', s['skin'])['material']; im = np.asarray(picture(skin['bare' if s.get('bare') else 'diffuse']), float).copy()
        im[..., :3] = np.clip(im[..., :3] * rgb(s.get('skinTint', '#fff2e8')) / 255, 0, 255)
        self.face = Face(self); Face(self, self.plain).paint(im); im = Image.fromarray(im.astype('u1'), 'RGBA')
        gone = self.hidden[lib.faces].sum(1) >= 3; region = lib.regions[lib.faces].max(1)
        for name, kinds, scale in (('head', (0, 1), .5), ('hands', (6,), .16), ('skin', (2, 3, 4, 5, 7, 8, 9), .14)):
            ok = ~gone & np.isin(region, kinds); self.mesh(name, v, lib.faces[ok], lib.faceUVs[ok], lib.uvs, self.weights, im, scale, whole=name == 'head')
        self.add('eyes', 'proxies/eyes_low-poly.pack', picture(lib.item('eyes', s.get('eyes', 'brown'))['material']['diffuse']), .09)

    def _hair(self):
        s = self.spec; line = self.face.hat() if s.get('hat') else None; h = s.get('hair')
        if h and h[0] == 'afro': self.face.afro(h[1], h[2] if len(h) > 2 else .05)
        elif h and h[0] != 'none':
            item = self.lib.item('hair', h[0]); keep = (lambda p, f: (p[f, 1] < line(p)[f]).all(1)) if line else None  # nothing sticks out of a hat
            self.add('hair', item['file'], strands(picture(item['material']['dye']), h[1]), .40, cut=True, whole=True, keep=keep)
        if s.get('glasses'): self.face.glasses(**s['glasses'])
        if s.get('apron'): o = s['apron']; im = self.face.cloth(o['color'], (256, 384), grain=.10); wear.apron(self, printed(im, o))
        if s.get('scarf'): self.face.scarf(s['scarf'])

    # ---- result ----
    def finish(self, width, height):
        sheet = self.atlas.build(width, height); names = len(self.skeleton.names); allv = np.concatenate([p['v'] for p in self.parts])
        tuck(self.parts); lit, self.sky = openness(self.parts)
        for p in self.parts:
            uv = np.zeros_like(p['uv0'])
            for k in np.unique(p['patch']): sel = p['patch'] == k; uv[sel] = self.atlas.map(k, p['uv0'][sel])
            w = p['weights']; j = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, j, 1); ww[ww < .02] = 0; ww /= ww.sum(1, keepdims=True); j = np.where(ww > 0, j, 0)
            p.update(uv=uv, j=j, w=ww, color=lit[p['name']], material=1 if p['cut'] else 0)
            # What nobody can see from anywhere (inside of the mouth, skin under a collar) goes.
            if p['name'] in ('head', 'hands', 'skin'): p['f'] = p['f'][(self.sky[p['name']][p['f']] > .015).any(1)]
        self.parts = [p for p in self.parts if len(p['f'])]
        return self.parts, sheet, self.skeleton.place(self.lib, self.v)

def tuck(parts, depth=.016, cell=.008):
    """Skin right under cloth goes in a little, or a bent arm pokes through its sleeve. Far from any edge it goes altogether."""
    cloth = np.concatenate([sprinkle(p, .00001, 400) for p in parts if p['name'] in ('outfit', 'scarf', 'shoes')])
    low = cloth.min(0) - .06; size = ((cloth.max(0) + .06 - low) / cell).astype(int) + 1; full = np.zeros(size, bool); full[tuple(((cloth - low) / cell).astype(int).T)] = True
    skin = [p for p in parts if p['name'] in ('head', 'hands', 'skin')]; under = []
    for p in skin:
        hit = np.zeros(len(p['v']), bool)
        for t in np.arange(.003, .046, .004):
            q = ((p['v'] + p['n'] * t - low) / cell).astype(int); ok = ((q >= 0) & (q < size)).all(1); hit[ok] |= full[tuple(q[ok].T)]
        under.append(hit)
    open_ = np.concatenate([p['v'][~hit] for p, hit in zip(skin, under)])
    for p, hit in zip(skin, under):
        deep = np.zeros(len(hit), bool); i = np.flatnonzero(hit)
        for k in range(0, len(i), 500): deep[i[k:k + 500]] = ((p['v'][i[k:k + 500], None] - open_[None]) ** 2).sum(-1).min(1) > .035 ** 2
        p['f'] = p['f'][~deep[p['f']].all(1)]; p['v'] = p['v'] - p['n'] * depth * hit[:, None]

def sprinkle(p, area_each, most):
    """Points all over a part."""
    a, b, c = (p['v'][p['f'][:, i]] for i in range(3)); area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2; idx = np.repeat(np.arange(len(a)), np.clip((area / area_each).astype(int), 1, most))
    r = np.random.default_rng(1).random((len(idx), 2)); r = np.where(r.sum(1, keepdims=True) > 1, 1 - r, r); return a[idx] + (b - a)[idx] * r[:, :1] + (c - a)[idx] * r[:, 1:]

def openness(parts, directions=64, res=150):
    """How much sky each vertex sees (soft shade under chins, collars and arms), from depth pictures taken all around."""
    pts = []
    for p in parts:
        if p['cut'] and p['name'] != 'hair': continue
        pts.append(sprinkle(p, .00004, 60))
    pts = np.concatenate(pts); out = {p['name']: np.zeros(len(p['v'])) for p in parts}; total = {p['name']: np.zeros(len(p['v'])) for p in parts}
    for i in range(directions):
        y = 1 - (i + .5) / directions * 1.75; r = math.sqrt(max(0, 1 - y * y)); t = i * 2.399963; d = np.array([r * math.cos(t), y, r * math.sin(t)])
        u = np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0]); u /= np.linalg.norm(u); w = np.cross(u, d); scale = res / 2.1; cam = lambda q: ((q @ u * scale + res / 2).astype(int).clip(0, res - 1), ((q - [0, .9, 0]) @ w * scale + res / 2).astype(int).clip(0, res - 1))
        depth = np.full((res, res), -9.); x, z = cam(pts); np.maximum.at(depth, (x, z), pts @ d)
        for p in parts:
            cos = p['n'] @ d; k = np.maximum(cos, 0) * (1.2 if y > 0 else .5); x, z = cam(p['v'] + p['n'] * .012); see = p['v'] @ d > depth[x, z] - .035; out[p['name']] += k * see; total[p['name']] += k
    seen = {n: np.clip(out[n] / np.maximum(total[n], 1e-6), 0, 1) for n in out}; return {n: .42 + .58 * seen[n] ** .8 for n in seen}, seen
