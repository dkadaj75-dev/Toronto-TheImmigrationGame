"""What people cook, clean and play with: set out on the stove or the table, or in the hand."""
from home import *
from food import lump, crumbs

def held(thumb, fingers, grip):
    """Into the axes of the right hand (game/carry.ts): x towards the thumb, y along the fingers, z out of
    the palm. `thumb` and `fingers` are directions of the model as it was drawn; `grip` lies in the palm."""
    x, y = Vector(thumb).normalized(), Vector(fingers).normalized(); z = x.cross(y); g = Vector(grip); palm = Vector((0, .085, .03))
    for o in bpy.context.scene.collection.all_objects:
        if o.type != 'MESH': continue
        o.data.transform(o.matrix_basis); o.matrix_basis.identity()
        rows = [Vector((a.x, -a.z, a.y)) for a in (x, y, z)]; M = Matrix((rows[0], -rows[2], rows[1])).to_4x4(); o.data.transform(Matrix.Translation(V(palm)) @ M @ Matrix.Translation(-V(g)))
def leaning(deg, back=False):
    """thumb, fingers for a stick drawn upright: its lower end points down out of the fist, `deg` towards the fingertips."""
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg)); return ((0, c, -s), (0, -s, -c)) if back else ((0, c, s), (0, -s, c))

def frying_pan():
    """Handle to the cook's left hand. Breakfast: two arepas and an egg."""
    s = mat('pan', '#232427', .42, .2, vary=.06, wear=('#55585c', .22), grime=.4); lathe([(0, 0), (.104, 0), (.114, .003), (.137, .041), (.140, .0445), (.137, .047), (.133, .044), (.112, .0085), (.104, .006), (0, .006)], s, n=48)
    d = (.80, -.60); tube([(d[0] * .128, .036, d[1] * .128), (d[0] * .16, .046, d[1] * .16), (d[0] * .20, .052, d[1] * .20)], .007, steel('strap', '#9da1a5', .4), 10); tube([(d[0] * .185, .050, d[1] * .185), (d[0] * .25, .058, d[1] * .25), (d[0] * .335, .066, d[1] * .335)], .0115, black(.55), 14, taper=[.85, 1, 1.05])
    corn = mat('corn', '#e8bf5e', .8, 0, bump=.8, bscale=70, stain=('#7d3f12', .75, 26), wear=('#a8641c', .5))
    for x, z, t in ((-.045, -.045, 3), (.058, -.030, -2)):
        o = lathe([(0, -.008), (.040, -.008), (.046, -.004), (.047, 0), (.046, .004), (.040, .007), (0, .008)], corn, (x, .0145, z), 40); modify(o, 'DISPLACE', texture=clouds(.03), strength=.004); turn(shade(o, 60), (t, 0, t), (x, .0145, z))
    w = lathe([(0, 0), (.040, 0), (.050, .0012), (.052, .003), (.046, .0055), (.024, .009), (0, .011)], mat('eggwhite', '#fbfaf2', .3, 0, stain=('#c98a3a', .35, 34)), (.002, .006, .058), 44); modify(w, 'DISPLACE', texture=clouds(.035), strength=.016); shade(w, 70); sphere((.006, .0165, .058), .0165, mat('yolk', '#f2a21c', .18, 0), (1, .62, 1), 24, 14); finish(192)

def stew_pot():
    """Sancocho for two people or one sad week."""
    al = steel('pot', '#c3c6c9', .34, .3); lathe([(0, 0), (.118, 0), (.126, .006), (.126, .148), (.131, .152), (.1305, .156), (.121, .1535), (.120, .012), (0, .010)], al, n=52)
    for sx in (-1, 1): tube([(sx * .124, .118, -.032), (sx * .150, .124, -.030), (sx * .158, .125, 0), (sx * .150, .124, .030), (sx * .124, .118, .032)], .0052, black(.5), 10)
    broth = mat('broth', '#b98f33', .16, 0, vary=.15, stain=('#6f7d2a', .4, 24)); o = lathe([(0, .126), (.1195, .126), (.1195, .124), (0, .124)], broth, n=48); q = random.Random(4)
    cob = mat('cob', '#f3c93d', .45, 0, bump=2.2, bscale=190)
    for x, z, a in ((-.052, .030, 20), (.050, -.046, -35)): c = cyl((x, .131, z), .021, .040, cob, 'x', b=.004, n=22); turn(c, (0, a, 6), (x, .131, z)); [turn(cyl((x + sx * .0203, .131, z), .009, .001, mat('cobheart', '#efe2bd', .7, 0), 'x', b=0, n=14), (0, a, 6), (x, .131, z)) for sx in (-1, 1)]
    for i in range(9): a, r = q.uniform(0, 6.283), q.uniform(.02, .095); lump((r * math.cos(a), .125, r * math.sin(a)), q.uniform(.013, .020), mat('yuca%d' % (i % 3), ('#efe3bf', '#d7a94c', '#8b5a34')[i % 3], .5, 0, vary=.12), (1.2, .6, .9), .02, .006, 16, 10, low=.118)
    crumbs(46, .105, .1275, mat('cilantro', '#3f7a2c', .7, 0, vary=.2), 9, .0034); finish(192)

def wooden_spoon():
    w = mat('spoon', '#c08a50', .6, 0, tex='floor_oak', size=.25, grain='y', mix=.6, vary=.06, stain=('#5e3513', .35, 18)); tube([(0, .058, 0), (0, .16, .004), (0, .300, 0)], .0062, w, 12, taper=[1.05, .9, 1.15])
    b = sphere((0, .036, 0), .029, w, (.92, 1.28, .32), 28, 18); cut(b, sphere((0, .034, .0125), .026, w, (.86, 1.22, .42), 24, 16)); held(*leaning(20, True), (0, .175, 0)); finish(64)

def kitchen_knife():
    """Blade forward, edge down."""
    st = steel('blade', '#d3d7da', .22, .2, 'x'); prism([(.0, .021), (.120, .021), (.165, .013), (.192, -.008), (.180, -.016), (.13, -.0205), (.0, -.0215)], .0022, st, 'zy', r=.0006)
    h = black(.45); prism([(.004, .020), (-.02, .016), (-.075, .016), (-.112, .013), (-.116, .004), (-.112, -.010), (-.085, -.011), (-.055, -.007), (-.02, -.011), (.004, -.014)], .018, h, 'zy', r=.004, seg=3); [cyl((0, .004, z), .0032, .0186, steel('rivet', '#c9ccd0', .3), 'x', b=0, n=12) for z in (-.022, -.055, -.090)]; held((0, 1, 0), (-.57, 0, .82), (0, .004, -.058)); finish(64)

def onion(c, k=1.): return lathe([(0, -.030 * k), (.006 * k, -.030 * k), (.024 * k, -.022 * k), (.0345 * k, 0), (.030 * k, .018 * k), (.014 * k, .031 * k), (.006 * k, .040 * k), (.004 * k, .052 * k), (0, .053 * k)], mat('onionskin', '#8f3560', .28, 0, vary=.12, stain=('#c98aa0', .4, 30)), c, 32)
def chopping_board():
    """Two onions down, one to go."""
    w = mat('board', '#c79a63', .6, 0, tex='floor_oak', size=.35, grain='x', mix=.75, vary=.05, stain=('#7a4d28', .25, 12)); prism(rrect(.36, .23, .018), .018, w, 'xz', at=.009, r=.003, seg=3, holes=[rrect(.018, .075, .0088, (.158, 0))]); y = .018
    fl = mat('onionflesh', '#f3e9ee', .3, 0, vary=.05); ring = mat('onionring', '#b45c86', .35, 0)
    x, z = -.012, .040; h = onion((x, y, z), .98); turn(h, (0, 0, 90), (x, y, z)); turn(h, (0, 8, 0), (x, y, z))  # the half being cut, flat side down
    for v in h.data.vertices: v.co.z = max(v.co.z, y + .0005)
    q = random.Random(6)
    for i in range(9):  # slices that fell over
        x, z, r = .035 + i * .0085, .034 + q.uniform(-.010, .010), .030 - abs(i - 3) * .0014; o = [lathe([(rr, 0), (rr + .0030, 0), (rr + .0030, .0030), (rr, .0030)], ring if j == 0 else fl, (x, y + .003 + i * .0009, z), 26) for j, rr in enumerate((r - .003, r - .0085, r - .0145, r - .0205)) if rr > .003]; turn(o, (0, 0, 24 + q.uniform(-6, 6)), (x, y + .002, z))
    for i in range(70): a, r = q.uniform(0, 6.283), .036 * math.sqrt(q.random()); b = box((-.095 + r * math.cos(a) * 1.15, y + .003 + max(0, .012 - r * .3) * q.random(), .012 + r * math.sin(a)), (.0065, .0045, .0055), fl if i % 4 else ring, .001, 1); turn(b, (q.uniform(-40, 40), q.uniform(0, 90), q.uniform(-40, 40)), (-.095 + r * math.cos(a) * 1.15, y + .004, .012 + r * math.sin(a)))
    onion((.105, y + .029, -.066), .95); o = onion((.045, y + .028, -.078), .92); turn(o, (62, 30, 0), (.045, y + .028, -.078)); turn([o for o in bpy.context.scene.collection.all_objects if o.type == 'MESH'], (0, 180, 0)); finish(192)

def dominoes():
    """A game against yourself: your tiles stand on the near side, your tiles stand on the far side."""
    iv = mat('ivory', '#f4ecd8', .28, 0, vary=.05, grime=.35); bk = mat('dback', '#2a2622', .4, 0, vary=.04); pip = mat('pip', '#1a1714', .5, 0, vary=0); L, W, H = .062, .031, .0125; spots = {1: [(0, 0)], 2: [(-1, -1), (1, 1)], 3: [(-1, -1), (0, 0), (1, 1)], 4: [(-1, -1), (1, 1), (-1, 1), (1, -1)], 5: [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, 0)], 6: [(-1, -1), (1, 1), (-1, 1), (1, -1), (0, -1), (0, 1)]}
    def tile(a, b, at, yaw=0, stand=False, face=True):
        o = [box((0, H * .75, 0), (L, H * .5, W), iv, .0022, 2), box((0, H * .25, 0), (L, H * .5, W), bk, .0022, 2)]
        if face:
            o.append(box((0, H + .0001, 0), (.0012, .0005, W * .82), pip, 0, 1))
            for n, cx in ((a, -L / 4), (b, L / 4)): o += [cyl((cx + dx * .0082, H + .0002, dz * .0082), .0026, .0006, pip, b=0, n=8) for dz, dx in spots.get(n, [])]
        if stand: turn(o, (stand, 0, 0)); move(o, (0, W / 2, 0))
        turn(o, (0, yaw, 0)); move(o, at); return o
    g = .001; x = -.155
    for a, b in ((6, 3), (3, 3), (3, 5), (5, 1)):  # the snake; doubles lie across
        if a == b: tile(a, b, (x + W / 2, 0, 0), 90); x += W + g
        else: tile(a, b, (x + L / 2, 0, 0)); x += L + g
    tile(1, 1, (x + W / 2, 0, 0), 90); x += W + g; tile(1, 4, (x + W / 2, 0, L / 2 + W / 2 + g), -90); tile(4, 4, (x + W / 2, 0, L * 1.5 + g * 2 + W / 2 - W / 2 + W / 2), 0)
    q = random.Random(3)
    for i, (a, b) in enumerate(((2, 5), (6, 6), (1, 2), (4, 6))): tile(a, b, (-.110 + i * .066, 0, .118 + q.uniform(-.003, .003)), q.uniform(-4, 4), 78)
    for i, (a, b) in enumerate(((3, 4), (5, 5), (2, 2), (1, 6))): tile(a, b, (-.105 + i * .066, 0, -.118 + q.uniform(-.003, .003)), 180 + q.uniform(-4, 4), 78)
    for i in range(6): tile(0, 0, (.205 + (i % 2) * .042 + q.uniform(-.006, .006), 0, -.085 + (i // 2) * .055), 90 + q.uniform(-25, 25), False, False)
    finish(256)

def rag():
    """Was a towel, was a t-shirt before that."""
    q = random.Random(8); pts = [(q.uniform(0, 1), q.uniform(0, 1), q.uniform(.10, .2), q.uniform(.5, 1)) for _ in range(9)]
    def f(u, v):
        h = sum(k * math.exp(-((u - a) ** 2 + (v - b) ** 2) / (2 * r * r)) * math.sin(9 * (u * k - v * a) + b * 6) for a, b, r, k in pts); e = 1 + .10 * math.sin(5 * u + 2) * math.sin(4 * v)
        return ((u - .5) * .25 * e + .012 * math.sin(v * 7), .012 + .016 * h, (v - .5) * .20 * e + .014 * math.sin(u * 6 + 1))
    m = mat('ragcloth', '#8fb3bd', .95, 0, tex='fabric_linen', size=.12, bump=1.4, vary=.08, stain=('#6b5a40', .35, 9)); g = grid(1, 1, 30, 24, f, m, .005); stripe = mat('ragstripe', '#b3422f', .95, 0, tex='fabric_linen', size=.12, bump=1.4)
    for v0 in (.07, .13): s = grid(1, 1, 30, 1, lambda u, v: tuple(a + b for a, b in zip(f(u, v0 + v * .03), (0, .0031, 0))), stripe)
    held((1, 0, 0), (0, 0, 1), (0, .034, -.03)); finish(96)

def tongs():
    """Closed far end down, for turning a chorizo."""
    st = steel('tong', '#c9ccd0', .3, .3, 'y')
    for sx in (-1, 1):
        prism([(sx * .004, .30), (sx * .010, .30), (sx * .026, .16), (sx * .017, .03), (sx * .012, .03), (sx * .019, .16)][::sx], .015, st, 'xy', r=.0012); lump((sx * .012, .016, 0), .017, st, (.42, 1, .8), .02, .002, 18, 12, low=-1)
        box((sx * .0215, .215, 0), (.007, .10, .0175), plastic('grip', '#23262b', .7), .003)
    cyl((0, .300, 0), .0085, .015, st, 'z', n=18); held(*leaning(48, True), (0, .222, 0)); finish(64)

def extinguisher():
    """Held by the top handle; the horn points forward. Last inspected by a previous government."""
    red = mat('exred', '#c4161c', .25, 0, vary=.04, wear=('#7a0d10', .2)); lathe([(0, 0), (.050, 0), (.056, .006), (.058, .016), (.058, .235), (.052, .262), (.032, .282), (.018, .288), (0, .288)], red, n=36); lathe([(.0585, .012), (.0595, .014), (.0595, .030), (.0585, .032)], black(.6), n=36)
    lathe([(0, .286), (.015, .286), (.015, .312), (.020, .316), (.020, .330), (0, .331)], steel('valve', '#b8bcc0', .35), n=22); blk = black(.45)
    prism([(-.018, .332), (.020, .336), (.110, .350), (.112, .358), (.020, .349), (-.018, .346)], .020, blk, 'zy', r=.003); prism([(-.014, .354), (.030, .366), (.104, .388), (.102, .396), (.026, .378), (-.014, .366)], .018, blk, 'zy', r=.003)
    cyl((-.024, .318, 0), .014, .008, mat('gauge', '#f2f0e8', .3, 0), 'x', n=22); tube([(.012, .322, .014), (.045, .330, .045), (.074, .27, .060), (.070, .20, .074), (.062, .185, .110)], .0085, rubber(), 12); tube([(.062, .186, .100), (.060, .182, .125), (.052, .170, .205)], .012, blk, 20, taper=[.9, 1.1, 2.1])
    card((0, .150, .0592), .070, .085, picture('exlabel', ex_label(), .5))
    held((0, 1, 0), (0, 0, 1), (0, .352, .05)); finish(192)
def ex_label():
    im = Image.new('RGB', (280, 340), '#f4f1e8'); d = ImageDraw.Draw(im); f = lambda k, n='roboto-condensed-700': font(n, k)
    d.rectangle((0, 0, 280, 74), fill='#c4161c'); d.text((140, 37), 'FIRE / FEU', font=f(48), fill='#fff', anchor='mm')
    for i, s in enumerate(('1. PULL PIN', '2. PANIC', '3. SQUEEZE', '4. CALL MOM')): d.text((22, 104 + i * 40), s, font=f(32), fill='#22201c', anchor='lm')
    d.line((16, 268, 264, 268), fill='#22201c', width=3); d.text((140, 302), 'INSPECTED: 1997', font=f(26), fill='#8a1414', anchor='mm'); return put(im, 'exlabel')

def pen():
    b = plastic('bic', '#1f4fa3', .3); tube([(0, .012, 0), (0, .135, 0)], .0042, plastic('barrel', '#e9eef2', .2), 10, smooth=False); lathe([(0, 0), (.0008, .0005), (.0036, .013), (0, .014)], steel('tip', '#b9924a', .3), n=12); tube([(0, .128, 0), (0, .150, 0)], .0047, b, 10, smooth=False); box((0, .128, .0062), (.0028, .040, .0018), b, .0006); held((0, .45, .893), (-.995, .09, -.045), (0, .040, 0)); finish(64)

def hand_brush():
    """For ashes, crumbs and the remains of a couch."""
    w = mat('brushwood', '#b5793f', .5, 0, tex='floor_oak', size=.3, grain='z', mix=.6, vary=.05); prism([(-.024, -.13), (.024, -.13), (.028, -.02), (.034, .02), (.034, .15), (.030, .16), (-.030, .16), (-.034, .15), (-.034, .02), (-.028, -.02)], .020, w, 'xz', at=.062, r=.007, seg=3)
    h = mat('bristle', '#2b2320', .95, 0, vary=.15, bump=2, bscale=240); q = random.Random(2)
    for i in range(5):
        for j in range(13): x, z = -.025 + i * .0125, .012 + j * .0115; turn(box((x, .028, z), (.0105, .056, .0100), h, .002, 1), (q.uniform(-7, 7), q.uniform(0, 40), q.uniform(-7, 7) - x * 260), (x, .056, z))
    held((1, 0, 0), (0, 0, 1), (0, .066, -.03)); finish(96)

MODELS = [frying_pan, stew_pot, wooden_spoon, kitchen_knife, chopping_board, dominoes, rag, tongs, extinguisher, pen, hand_brush]
