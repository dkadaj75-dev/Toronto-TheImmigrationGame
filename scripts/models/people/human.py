"""human.py — one dressed person out of MakeHuman's public-domain (CC0) parts, as plain numpy arrays.

Units: metres, y up, facing +z, the person's left = +x. Nothing here needs Blender.
Parts: `Human(spec).parts` = list of dicts {name, v, n, uv, f, w (bone weights), image, cut}.
"""
import gzip, json, math, os, struct
import numpy as np

DATA = os.environ['CONDO_HUMANS']  # the package's assets/ folder, see prepare in build.sh
TYPES = {'Uint32Array': '<u4', 'Uint16Array': '<u2', 'Uint8Array': 'u1', 'Float32Array': '<f4'}
UNIT = 0.1  # one MakeHuman unit is a decimetre

def pack(path):
    raw = gzip.open(os.path.join(DATA, path), 'rb').read()
    assert raw[:4] == b'MHP1', path
    size = struct.unpack('<I', raw[4:8])[0]; head = json.loads(raw[8:8 + size]); body = raw[8 + size:]
    return head['meta'], {a['name']: np.frombuffer(body, TYPES[a['type']], a['length'], a['offset']) for a in head['arrays']}

class Library:
    def __init__(self):
        self.meta, a = pack('base.pack')
        self.base = a['positions'].reshape(-1, 3).astype(np.float64)
        self.faces = a['faceVerts'].reshape(-1, 4); self.faceUVs = a['faceUVs'].reshape(-1, 4); self.uvs = a['uvs'].reshape(-1, 2)
        self.wOff, self.wBone, self.wVal = a['wOff'], a['wBone'], a['wVal']; self.regions = a['regions']  # 0 head 1 neck 2 torso 3 hips 4 upper arms 5 forearms 6 hands 7 thighs 8 calves 9 feet
        self.bones = [b['name'] for b in self.meta['bones']]
        self.targets_meta, t = pack('targets.pack'); self.targets_meta = self.targets_meta['targets']
        self.idx = t['idx']; join = lambda axis: ((t[axis + 'hi'].astype(np.uint16) << 8) | t[axis + 'lo']).astype(np.int16)
        self.delta = np.stack([join('x'), join('y'), join('z')], 1)
        self.catalog = json.load(open(os.path.join(DATA, 'catalog.json')))
        self._proxies = {}
    def target(self, v, name, amount):
        if abs(amount) < 1e-4: return
        if name not in self.targets_meta: raise KeyError(name)
        start, count, scale = self.targets_meta[name][:3] # stored as differences from one row to the next
        rows = slice(start, start + count)
        v[np.cumsum(self.idx[rows], dtype=np.int64) & 0xffff] += np.cumsum(self.delta[rows], axis=0, dtype=np.int64).astype(np.int16) * (scale * amount)
    def proxy(self, file):
        if file not in self._proxies: self._proxies[file] = pack(file)
        return self._proxies[file]
    def item(self, kind, name):
        return next(x for x in self.catalog[kind] if x['id'] == name)

# ---- body shape ----------------------------------------------------------------------------------
def spread(value, names):
    """0..1 slider → weights of (low, average, high)."""
    high = max(0., value * 2 - 1); low = max(0., 1 - value * 2)
    return [(names[0], low), (names[1], 1 - high - low), (names[2], high)]

def macro(lib, v, sex=.5, age=.5, muscle=.5, weight=.5, height=.5, shape=.5, african=0., asian=0., caucasian=0.):
    """MakeHuman's main sliders. sex 0 female … 1 male; age .5 = 25 years, 1 = 90 years."""
    old = max(0., age * 2 - 1); young = 1 - old if age >= .5 else max(0., (age - .1875) * 3.2); child = max(0., 1 - young - old)
    ages = [(n, w) for n, w in (('child', child), ('young', young), ('old', old)) if w > 0]
    sexes = [(n, w) for n, w in (('male', sex), ('female', 1 - sex)) if w > 0]
    total = (african + asian + caucasian) or 1.; races = [(n, w / total) for n, w in (('african', african), ('asian', asian), ('caucasian', caucasian)) if w > 0]
    muscles = [x for x in spread(muscle, ('minmuscle', 'averagemuscle', 'maxmuscle')) if x[1] > 0]
    weights = [x for x in spread(weight, ('minweight', 'averageweight', 'maxweight')) if x[1] > 0]
    for s, ws in sexes:
        for a, wa in ages:
            for r, wr in races: lib.target(v, f'macrodetails/{r}-{s}-{a}', ws * wa * wr)
            for m, wm in muscles:
                for g, wg in weights:
                    k = ws * wa * wm * wg; lib.target(v, f'macrodetails/universal-{s}-{a}-{m}-{g}', k)
                    for h, wh in spread(height, ('minheight', None, 'maxheight')):
                        if h and wh: lib.target(v, f'macrodetails/height/{s}-{a}-{m}-{g}-{h}', k * wh)
                    for p, wp in spread(shape, ('uncommonproportions', None, 'idealproportions')):
                        if p and wp: lib.target(v, f'macrodetails/proportions/{s}-{a}-{m}-{g}-{p}', k * wp)

def detail(lib, v, name, amount):
    """`nose/nose-width1` +.4 → …-incr at .4, −.4 → …-decr at .4; `eyes/*` acts on both eyes."""
    for ends in (('decr', 'incr'), ('down', 'up'), ('in', 'out'), ('backward', 'forward'), ('concave', 'convex')):
        names = [n for n in ((name.replace('/', '/' + side, 1) if side else name) + '-' + ends[amount > 0] for side in ('', 'l-', 'r-')) if n in lib.targets_meta]
        if names:
            for n in names: lib.target(v, n, abs(amount))
            return
    names = [n for n in (name, name.replace('/', '/l-', 1), name.replace('/', '/r-', 1)) if n in lib.targets_meta]
    if not names: raise KeyError(name)
    for n in names: lib.target(v, n, amount)

# ---- clothes, hair and the rest, wrapped around that body ------------------------------------------
def fit(lib, v, file):
    """Vertices of a MakeHuman proxy on this body, plus the body vertices and weights they hang on."""
    meta, a = lib.proxy(file); refs = a['refs'].reshape(-1, 3); w = a['weights'].reshape(-1, 3).astype(np.float64)
    k = np.array([abs(v[int(s[0]), i] - v[int(s[1]), i]) / s[2] if s else 1. for i, s in enumerate(meta['scale'])])
    return (v[refs] * w[..., None]).sum(1) + a['offsets'].reshape(-1, 3) * k, refs, w, a

def triangles(corners):
    """(n, 4) quads (triangles repeat a corner) → (m, 3)."""
    t = np.concatenate([corners[:, [0, 1, 2]], corners[:, [0, 2, 3]]])
    return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]

def quads(a):
    """The faces of a pack, four corners each (a triangle repeats its last one)."""
    n = a['faceSizes'].astype(int); start = np.cumsum(n) - n; pick = start[:, None] + np.minimum(np.arange(4), n[:, None] - 1); return a['faceVerts'][pick], a['faceUVs'][pick]
