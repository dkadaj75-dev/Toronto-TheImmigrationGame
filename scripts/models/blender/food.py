"""Things to eat, drink and then not wash up."""
from home import *

def plate(y=0, k=1.): p = raw('plate_scan'); scale(p, k); return move(p, (0, y, 0))
def crumbs(n, r, y, m, seed=1, s=.004):
    q = random.Random(seed)
    for _ in range(n): a, d = q.uniform(0, 6.283), r * math.sqrt(q.random()); sphere((d * math.cos(a), y, d * math.sin(a)), s * q.uniform(.5, 1.2), m, (1, .7, 1), 6, 4)
def lump(c, r, m, s=(1, 1, 1), size=.03, amount=.012, n=32, k=18, angle=60, low=None):
    """A soft heap; `low` = the height of the plate it sits on."""
    o = sphere(c, r, m, s, n, k); modify(o, 'DISPLACE', texture=clouds(size), strength=amount); low = c[1] - r * s[1] * .45 if low is None else low
    for v in o.data.vertices: v.co.z = max(v.co.z, low)
    return shade(o, angle)
def label(r0, r1, y0, y1, span, pic, n=28):
    """A printed sheet wrapped around a cup or bottle, centred on the front."""
    a = math.radians(span); return grid(1, 1, n, 1, lambda u, v: ((r0 + (r1 - r0) * v) * math.sin((u - .5) * a), y0 + (y1 - y0) * v, (r0 + (r1 - r0) * v) * math.cos((u - .5) * a)), pic)

def snack():
    corn = mat('corn', '#e8bf5e', .8, 0, bump=.8, bscale=70, stain=('#7d3f12', .75, 26), wear=('#a8641c', .5)); cheese = mat('cheese', '#fbe9a9', .35, 0, bump=.2)
    plate(k=.72)
    for y, t in ((.026, 0), (.046, 3)):
        o = lathe([(0, -.009), (.048, -.009), (.055, -.005), (.057, 0), (.055, .005), (.048, .009), (0, .010)], corn, (0, y, 0), 44); modify(o, 'DISPLACE', texture=clouds(.03), strength=.004); turn(shade(o, 60), (t, 0, 0), (0, y, 0))
    c = lathe([(0, 0), (.055, 0), (.060, .002), (.058, .005), (0, .005)], cheese, (0, .0335, 0), 44); modify(c, 'DISPLACE', texture=clouds(.022), strength=.010); shade(c, 70)
    q = random.Random(3)
    for a in (20, 75, 130, 200, 290): x, z = .057 * math.sin(math.radians(a)), .057 * math.cos(math.radians(a)); h = q.uniform(.010, .018); lump((x, .034 - h * .4, z), .008, cheese, (.8, h / .008 * .7, .8), .01, .002, 12, 8)
    box((.010, .0585, -.004), (.024, .007, .020), mat('butter', '#fbe27a', .3, 0), .002, 3); crumbs(22, .08, .0135, corn, 4, .0025); finish(256)

def meal():
    P = plate(k=1.); y = .017; rice = mat('rice', '#f5f1e6', .6, 0); beans = mat('beans', '#5a1f18', .25, 0, vary=.25); beef = mat('beef', '#5b331d', .7, 0, bump=2.5, bscale=60, stain=('#8a532c', .6, 40))
    o = lump((-.042, y - .004, -.034), .040, rice, (1.05, .62, .95), .016, .008); q = random.Random(2)
    for i in range(90):  # grains, not a blob
        a, e = q.uniform(0, 6.283), q.uniform(.25, 1.5); r = .041; g = sphere((0, 0, 0), .0045, rice, (.42, .42, 1), 6, 4); turn(g, (q.uniform(0, 180), q.uniform(0, 180), 0)); move(g, (-.042 + r * math.cos(a) * math.cos(e) * 1.05, y - .004 + r * math.sin(e) * .63, -.034 + r * math.sin(a) * math.cos(e) * .95))
    lathe([(0, 0), (.040, 0), (.044, .004), (.040, .007), (0, .008)], mat('sauce', '#6e2a1b', .12, 0), (.040, y - .002, -.036), 32)
    for i in range(34): a, d = q.uniform(0, 6.283), .036 * math.sqrt(q.random()); b = sphere((0, 0, 0), .0068, beans, (1, .68, .68), 10, 6); turn(b, (0, q.uniform(0, 180), q.uniform(-20, 20))); move(b, (.040 + d * math.cos(a), y + .007 + .006 * (1 - d / .036), -.036 + d * math.sin(a)))
    lump((-.058, y + .002, .026), .026, beef, (1.1, .5, 1.), .008, .010)
    # egg on top of the rice, as the constitution demands
    w = lathe([(0, .003), (.018, .003), (.030, .0015), (.033, 0), (.030, -.001), (0, -.001)], mat('white', '#fbf8ee', .25, 0, wear=('#c98a3c', .6)), (-.042, y + .024, -.034), 40); modify(w, 'DISPLACE', texture=clouds(.03), strength=.006); shade(w, 80); sphere((-.040, y + .026, -.033), .0115, mat('yolk', '#f3a51c', .15, 0), (1, .62, 1), 24, 12)
    for i in range(3):  # sweet plantain
        s = tube([(-.012 + i * .013, y + .006, .040), (.004 + i * .013, y + .012 + .003 * i, .060), (.028 + i * .013, y + .006, .070)], .0085, mat('plantain', '#c97a1f', .25, 0, stain=('#5a2608', .7, 30), wear=('#7d3d0d', .5)), 10, taper=[.7, 1, .6])
    for i in range(5):  # chicharrón
        lump((.066 + .008 * math.sin(i), y + .010 + .004 * (i % 2), .004 + i * .013), .0095, mat('chich', '#9a4b1c', .35, 0, bump=1.5, bscale=90, stain=('#e8c79a', .6, 50)), (1.5, .75, .7), .012, .006, 14, 8)
    ch = tube([(-.026, y + .010, .012), (-.004, y + .014, .018), (.022, y + .012, .010)], .0115, mat('chorizo', '#8e2f17', .28, 0, stain=('#4a120a', .6, 45)), 14, taper=[.85, 1, .85]); [box((-.012 + i * .014, y + .0245, .0155), (.0025, .003, .014), black(.8), .001) for i in range(3)]
    for i in range(3): o = prism([(-.022, 0), (-.016, .010), (0, .014), (.016, .010), (.022, 0), (.014, .004), (0, .0065), (-.014, .004)], .007, mat('avo', '#b8c95a', .35, 0, wear=('#3e5a20', .8)), 'xz', at=.004, r=.0012); turn(o, (0, 14 * i - 60, 8)); move(o, (.082, y + .006 + .003 * i, -.010 + .010 * i - .03))
    c = lathe([(0, 0), (.021, 0), (.024, .004), (.021, .008), (0, .009)], mat('corn', '#e8bf5e', .8, 0, bump=.8, bscale=70, stain=('#7d3f12', .75, 26)), (0, y + .004, -.076), 28); finish(384)

def rotten_food():
    plate(k=.95); q = random.Random(6); goo = mat('goo', '#5f6b2c', .35, 0, bump=1.5, bscale=35, stain=('#2f2a16', .8, 18)); mould = mat('mould', '#c9d6c4', .98, 0, bump=2.5, bscale=120, stain=('#7fa08a', .8, 60))
    lump((0, .014, 0), .062, goo, (1.05, .42, .9), .03, .022); [lump((x, y, z), r, mould, (1, .55, 1), .008, .005, 20, 12) for x, y, z, r in ((-.024, .034, .012, .017), (.022, .036, -.014, .020), (.004, .034, .030, .011), (.038, .024, .018, .010))]
    bone = mat('bone', '#e6dcc3', .55, 0, grime=.8); tube([(-.075, .042, -.01), (-.02, .052, .0), (.045, .046, .012)], .0028, bone, 8)
    for i in range(7):
        x = -.052 + i * .013; h = .018 - abs(i - 2) * .0022
        for s in (-1, 1): tube([(x, .0475, .001 + x * .1), (x - .006, .050, s * h * .6), (x - .013, .046, s * h)], .0014, bone, 6)
    lump((.060, .047, .015), .016, bone, (1.25, .75, .8), .012, .004, 20, 12); sphere((.064, .054, .024), .004, black(.2), n=12, k=8); prism([(-.075, 0), (-.100, .017), (-.094, 0), (-.100, -.017)], .003, bone, 'xz', at=.042, r=.001)
    fly, wing = black(.25), glass('wing', '#dfe8ea', .4)
    for x, y, z in ((-.03, .058, .02), (.03, .064, -.02), (.05, .075, .035), (-.05, .080, -.03)): sphere((x, y, z), .0036, fly, (1, .8, 1.5), 10, 6); [sphere((x + s * .004, y + .002, z - .002), .004, wing, (.7, .1, 1.2), 8, 4) for s in (-1, 1)]
    finish(256)

def dirty_dishes():
    q = random.Random(9); sauce = mat('dsauce', '#a5381c', .25, 0, stain=('#5a1a0c', .6, 40)); y = 0
    for i in range(3):
        p = plate(y, .98 - i * .02); turn(p, (q.uniform(-1, 1), i * 40, q.uniform(-1.5, 1.5)), (0, y, 0)); y += .0125
    lump((.030, y + .006, .040), .030, sauce, (1.2, .16, .7), .02, .008); lump((-.055, y + .007, .035), .016, sauce, (1, .2, 1.4), .02, .006); crumbs(16, .09, y + .006, mat('crumb', '#d9a55a', .8, 0), 5)
    b = raw('bowl_scan'); scale(b, .62); move(b, (-.012, y + .004, -.018)); lump((-.012, y + .024, -.018), .032, mat('soup', '#c77d2c', .15, 0, stain=('#8c4416', .6, 30)), (1, .16, 1), .02, .006)
    st = steel('cutlery', '#cfd3d6', .22, .05)
    def fork(at, deg, tilt):
        a = [prism(rrect(.010, .105, .004), .0022, st, 'xz', at=0, r=.0008)] + [prism(rrect(.0032, .045, .0014, (-.0085 + i * .0057, -.082)), .0018, st, 'xz', at=.001, r=.0006) for i in range(4)] + [prism(rrect(.0235, .022, .008, (0, -.058)), .002, st, 'xz', at=.0005, r=.0008)]
        for o in a: turn(o, (tilt, deg, 0)); move(o, at)
    fork((.050, y + .030, .020), 62, 14); fork((-.075, y + .012, .010), 160, 4); m = raw('mug_scan'); lo = min(v.co.z for o in m for v in o.data.vertices); scale(m, .72); turn(m, (0, 200, 0)); move(m, (.072, y + .004, -.052)); finish(256)

def donut():
    p = prism(rrect(.17, .17, .003), .0012, mat('wax', '#f4efe4', .7, 0, grime=.3), 'xz', at=.001, r=.0004); modify(p, 'SUBSURF', levels=1, render_levels=1)
    def torus(R, r, y, m, squash=.82, lo=0, hi=360, k=40, j=18): return lathe([(R + r * math.cos(math.radians(a)), y + r * squash * math.sin(math.radians(a))) for a in [lo + (hi - lo) * i / j for i in range(j + 1)]], m, n=k, smooth=80)
    dough = mat('dough', '#d99a4e', .75, 0, bump=.7, bscale=60, stain=('#9a5a1e', .5, 20)); torus(.031, .0205, .018, dough); g = torus(.031, .0215, .0185, mat('maple', '#b8692a', .12, 0, vary=.04), .84, 18, 162); modify(g, 'DISPLACE', texture=clouds(.02), strength=.0035); modify(g, 'SOLIDIFY', thickness=.002, offset=1); shade(g, 80)
    q = random.Random(8); C = ['#f7f3e8', '#e23b4e', '#f5c63b', '#3aa0d8', '#57b75a']
    for i in range(46): a, t = q.uniform(0, 6.283), math.radians(q.uniform(40, 140)); R = .031 + .0215 * math.cos(t); s = cyl((0, 0, 0), .0011, .0062, plastic('sp' + C[i % 5], C[i % 5], .4), 'x', b=.0004, n=6, seg=1); turn(s, (0, q.uniform(0, 180), 0)); move(s, (R * math.cos(a), .0195 + .0215 * .84 * math.sin(t) + .001, R * math.sin(a)))
    crumbs(10, .07, .003, dough, 2, .002); finish(256)

def empty_bottle():
    g = glass('bgreen', '#3c5a2a', .62, .06); r = [(0, .004), (.028, 0), (.0305, .004), (.0305, .125), (.026, .15), (.0135, .18), (.0125, .222), (.0148, .222), (.0148, .232), (.0105, .232), (.0095, .18), (.022, .148), (.027, .122), (.027, .008)]; lathe(r, g, n=36)
    im = Image.new('RGB', (256, 160), '#f3ead2'); d = ImageDraw.Draw(im); d.rectangle((0, 18, 256, 142), fill='#b3261e'); ctext(d, 128, 66, 'MOOSE TEARS', font('anton-400', 38), '#f3ead2'); ctext(d, 128, 110, '100% domestic sadness', font('roboto-condensed-400', 19), '#f3ead2')
    label(.0312, .0312, .038, .098, 250, picture('btl_label', put(im, 'btl_label'), .6)); sphere((0, .010, 0), .025, mat('dregs', '#c79b3b', .1, 0), (1, .22, 1), 24, 8); finish(128)

def cupof(k=1.):
    m = raw('mug_scan'); scale(m, k); return m
def coffee():
    m = cupof(1.1); P = [v.co for o in m for v in o.data.vertices]; top = max(p.z for p in P); R = (max(p.y for p in P) - min(p.y for p in P)) / 2
    lo, hi = min(p.x for p in P), max(p.x for p in P); cx = hi - R if any(p.x < lo + .01 and p.z < top * .8 for p in P) and lo < -hi else lo + R; r = R * .97  # the handle sticks out on one side
    lathe([(0, 0), (r * .90, 0), (r * .91, .0015), (0, .0015)], mat('tinto', '#2a140a', .08, 0, vary=.02), (cx, top - .018, 0), 32); lathe([(r * .80, .0017), (r * .90, .0017), (r * .905, .0024), (r * .82, .0022)], mat('crema', '#9a6231', .3, 0, stain=('#c98d4e', .7, 90)), (cx, top - .018, 0), 32); finish(128)

def beer():
    g = glass('pint', '#e9f0f0', .22, .03); lathe([(0, 0), (.026, 0), (.0275, .004), (.0365, .145), (.0350, .145), (.0262, .008), (0, .008)], g, n=40)
    lathe([(0, .0085), (.0258, .0085), (.0330, .118), (0, .118)], mat('lager', '#d9901a', .06, 0, vary=.05), n=36); f = lathe([(0, .117), (.0332, .117), (.0352, .140), (.0350, .149), (.026, .155), (.012, .153), (0, .156)], mat('foam', '#fbf4e2', .85, 0, bump=1.2, bscale=160), n=36); modify(f, 'DISPLACE', texture=clouds(.012), strength=.002); shade(f, 80); finish(128)
def wine(): wineglass((0, 0, 0), 1., '#5a0f1e'); finish(128)

def hotdog():
    im = Image.new('RGB', (256, 256), '#f7f1e3'); d = ImageDraw.Draw(im); [d.rectangle((x * 32, y * 32, x * 32 + 31, y * 32 + 31), fill='#c8202f') for x in range(8) for y in range(8) if (x + y) % 2]
    grid(1, 1, 24, 10, lambda u, v: ((u - .5) * .20, .004 + .024 * abs(2 * v - 1) ** 2.2 + .002 * math.sin(u * 23) * abs(2 * v - 1), (v - .5) * .098), picture('check', put(im, 'check'), .6), .0008)
    bun = mat('bun', '#d99b4c', .55, 0, bump=.3, bscale=30, stain=('#a9611e', .5, 14), wear=('#f0cf95', .4))
    for s, y in ((-1, .026), (1, .026)): o = sphere((0, y, s * .0185), .019, bun, (4.6, .95, .95), 36, 18); shade(o, 80)
    o = tube([(-.098, .032, 0), (-.05, .037, .001), (0, .038, 0), (.05, .037, -.001), (.098, .032, 0)], .0125, mat('wiener', '#a8421f', .22, 0, stain=('#5a1a0a', .7, 50)), 16, taper=[.7, 1, 1, 1, .7])
    for i in range(7): b = box((-.066 + i * .022, .0495, 0), (.004, .0022, .017), black(.8), .001); turn(b, (0, 28, 0), (-.066 + i * .022, .05, 0))
    tube([(-.085 + i * .0085, .0515, .0068 * (1 if i % 2 else -1)) for i in range(21)], .0021, mat('mustard', '#f2bf1b', .2, 0), 8); tube([(-.08 + i * .012, .0500, -.0085 + .002 * math.sin(i * 2)) for i in range(14)], .0018, mat('ketchup', '#b0160f', .15, 0), 8)
    q = random.Random(3); [box((q.uniform(-.08, .08), .0505, q.uniform(-.008, .010)), (.004, .003, .004), mat('onion', '#f4efe0', .3, 0), .0008, 1) for _ in range(16)]; finish(256)

def shot():
    g = glass('shotg', '#e6f2f4', .34, .03); lq = glass('guaro', '#eef7f8', .5, .02)
    p = lathe([(0, 0), (.055, 0), (.060, .004), (.0585, .006), (.053, .004), (0, .003)], mat('tray', '#1c1d20', .35, 0, vary=.02), n=40); scale(p, (1.05, 1, .62))
    for x, z, k in ((-.026, .003, 1), (.026, -.004, 1)): lathe([(0, .004), (.0145, .004), (.0155, .006), (.0195, .056), (.0184, .056), (.0148, .016), (0, .015)], g, (x, 0, z), 28); lathe([(0, .0155), (.0146, .0155), (.0178, .047), (0, .047)], lq, (x, 0, z), 28)
    w = prism([(-.013, 0)] + [(-.013 + .013 * (1 - math.cos(math.radians(a))), .013 * math.sin(math.radians(a))) for a in range(15, 180, 15)] + [(.013, 0)], .009, mat('lime', '#cfe07a', .3, 0, wear=('#3f8f2a', 1.)), 'xy', at=.024, r=.002); move(w, (0, .005, 0)); finish(128)

def tims_label(w=768, h=512):
    im = Image.new('RGB', (w, h), '#a6192e'); d = ImageDraw.Draw(im); [d.line((0, y, w, y), fill='#9c1629') for y in range(0, h, 7)]
    ctext(d, w // 2, int(h * .43), 'Tim Hortons', font('kaushan-script-400', 124), '#fbf6ec'); ctext(d, w // 2, int(h * .66), 'ALWAYS FRESH  ·  RARELY HOT', font('roboto-condensed-700', 33), '#f0d9c0'); d.rectangle((0, h - 60, w, h - 44), fill='#f0d9c0'); d.rectangle((0, h - 36, w, h - 30), fill='#f0d9c0'); return im
def paper_cup(c=(0, 0, 0), k=1., pic=None):
    red = mat('cupred', '#a6192e', .5, 0, vary=.02); w = mat('cupwhite', '#f6f1e8', .55, 0); lid = plastic('lid', '#5a3321', .35)
    parts = [lathe([(0, .004), (.028, .004), (.029, 0), (.030, .001), (.0415, .112), (.043, .113), (.043, .116), (.0405, .116)], red, n=40), lathe([(.0438, .111), (.0455, .113), (.0455, .120), (.0425, .123), (.041, .131), (.037, .134), (.036, .1305), (0, .1305)], lid, n=40)]
    parts.append(box((0, .1325, .024), (.012, .003, .006), black(.6), .001)); parts.append(label(.0312, .0410, .012, .105, 190, pic or picture('tims', put(tims_label(), 'tims'), .5)))
    for o in parts: scale(o, k); move(o, c)
    return parts
def double_double(): paper_cup(); finish(128)

MODELS = [snack, meal, rotten_food, dirty_dishes, donut, empty_bottle, coffee, beer, wine, hotdog, shot, double_double]
