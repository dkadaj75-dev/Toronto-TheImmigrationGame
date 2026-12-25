"""Things the immigrant lives with. Sizes follow the asset footprints in data/assets.json."""
from kit import *

def enamel(name='enamel', c='#eceae4', g=.55): return mat(name, c, .28, 0, grime=g, wear=('#8a8f94', .35, .5, .6), vary=.02)
def steel(name='steel', c='#c6c9cc', r=.32, b=.25, grain='x'): return mat(name, c, r, 1, brushed=b, grain=grain, vary=.02)
def chrome(): return mat('chrome', '#dfe3e6', .12, 1, vary=.01)
def plastic(name, c, r=.45, **k): return mat(name, c, r, 0, vary=.02, **k)
def black(r=.5): return mat(f'black{r}', '#1b1c1f', r, 0, vary=.03)
def rubber(): return mat('rubber', '#26272a', .85, 0, vary=.05)

def washer():
    W, H, D = .73, .88, .70; f = D / 2 - .02; e = enamel(); y0 = .43; R = .185
    for x in (-1, 1): box((x * (W / 2 - .012), .47, -.01), (.024, .82, D - .06), e, .01)
    box((0, .47, -D / 2 + .02), (W, .82, .024), e, .006); box((0, .074, 0), (W - .02, .04, D - .05), black(.7))
    prism(rrect(W, .80, .035, (0, .47)), .03, e, at=f - .005, r=.008, seg=3, holes=[circle(R + .012, (0, y0), 48)])
    prism(rrect(W + .01, D - .02, .03), .045, e, 'xz', at=H - .005, r=.012, seg=3)
    box((0, .11, f + .008), (W - .09, .10, .012), enamel('kick', '#dcd9d2', .8), .006)
    cyl((W / 2 - .13, .11, f + .016), .028, .012, plastic('cap', '#c9c6be'), 'z')
    for x in (-1, 1):
        for z in (-1, 1): cyl((x * .29, .026, z * .27), .024, .052, rubber())
    # the control strip: detergent drawer, dial, buttons and a tiny optimistic display
    box((0, .795, f + .012), (W - .03, .125, .014), plastic('panel', '#dfe2e4', .35), .006, 3)
    box((-.235, .795, f + .024), (.19, .088, .018), plastic('drawer', '#f1f0ec', .35), .008, 3); box((-.235, .768, f + .034), (.12, .014, .012), plastic('grip', '#a9adb1'), .005)
    lathe([(.0, .030), (.026, .030), (.031, .024), (.033, .006), (.041, .004), (.041, 0)], steel('dial', '#d5d8da', .25, .1), (.045, .795, f + .018), 40, axis='z'); box((.045, .812, f + .049), (.005, .022, .004), black())
    card((.175, .806, f + .0195), .10, .036, picture('display', paint_display('washer_display', 'E-42', 128, 46), .3, emit=.9))
    for i in range(4): cyl((.135 + i * .027, .766, f + .02), .0085, .01, plastic('btn', '#b9bdc1') if i else plastic('btnr', '#c5342c'), 'z', b=.002, n=20)
    # gasket, door ring, bowl of glass
    lathe([(R + .004, .012), (R + .012, .022), (R + .034, .022), (R + .042, .010), (R + .042, -.01)], steel('ring', '#cfd3d6', .22, .05), (0, y0, f + .008), 64, axis='z')
    lathe([(R + .01, .0), (R - .012, .004), (R - .02, -.02), (R - .008, -.05), (R + .0, -.07)], rubber(), (0, y0, f + .008), 64, axis='z')
    node('drum', (0, y0, 0)); d = steel('drum_in', '#a9adb2', .3, .2)
    lathe([(0, -.24), (.10, -.24), (R + .0, -.225), (R + .012, -.20), (R + .012, .25), (R - .006, .262)], d, (0, y0, 0), 56, axis='z')
    lathe([(0, -.215), (.05, -.215), (.07, -.232)], chrome(), (0, y0, 0), 24, axis='z')
    for i in range(3): a = math.radians(120 * i + 30); b = box((0, y0 + R - .02, .02), (.045, .05, .40), d, .018, 3, taper=(.5, 1)); turn(b, (0, 0, 120 * i + 30), (0, y0, 0))
    for i, c in enumerate(('#c93a3a', '#2f5fa8', '#e8e4da', '#e2b93b')):  # today's load
        s = sphere((.05 * math.cos(i * 1.7) - .01, y0 - .115 + .02 * (i % 2), -.12 + i * .075), .085, mat('sock' + str(i), c, .9, 0, bump=.8, bscale=40), (1.1, .5, .8), 24, 12); modify(s, 'DISPLACE', texture=clouds(.09), strength=.045); shade(s, 80)
    node('washer_door', (-R - .05, y0, f + .03))
    lathe([(R + .008, .0), (R + .022, .012), (R + .020, .030), (R - .004, .040), (R - .028, .034), (R - .034, .010), (R - .030, -.004)], mat('door_ring', '#e9ebec', .2, .0, vary=.01), (0, y0, f + .03), 64, axis='z')
    lathe([(R - .030, .018), (R - .05, -.012), (R - .085, -.045), (.05, -.066), (0, -.070)], glass('bowl', '#1d2a33', .42, .04), (0, y0, f + .03), 48, axis='z')
    box((R + .012, y0, f + .062), (.022, .10, .018), steel('handle', '#c9cdd0', .25, .1), .008, 3); box((-R - .032, y0, f + .034), (.05, .10, .022), steel('hinge', '#b9bdc1', .35, .1), .006)
    # coin box: laundry is a business
    node('body'); r = mat('coin_red', '#b3261e', .38, 0, grime=.5, wear=('#d9d2c4', .8, .5, .3)); box((.20, H + .055, -.20), (.24, .115, .17), r, .012, 3)
    card((.20, H + .058, -.1145), .20, .085, picture('coins', paint_coin(), .5)); box((.20, H + .118, -.20), (.10, .012, .05), chrome(), .004); box((.20, H + .125, -.20), (.034, .003, .004), black())
    finish(512)

def clouds(size, depth=2):
    t = bpy.data.textures.new('cl', 'CLOUDS'); t.noise_scale = size; t.noise_depth = depth; return t

def microwave():
    W, H, D = .50, .285, .38; f = D / 2; b = plastic('shell', '#d9d8d3', .35, grime=.5); dk = black(.3)
    for x in (-1, 1): box((x * (W / 2 - .008), H / 2 + .008, -.01), (.016, H - .02, D - .04), b, .006)
    box((0, H - .004, -.01), (W, .016, D - .035), b, .006, 3); box((0, .020, -.01), (W, .016, D - .035), b, .006); box((0, H / 2, -D / 2 + .01), (W - .01, H - .02, .016), b)
    inn = mat('cavity', '#e7e5df', .4, 0, grime=.9, stain=('#a5712e', .55, 9))
    box((-.062, .040, -.01), (.345, .012, D - .06), inn, .003); box((-.062, H - .03, -.01), (.345, .012, D - .06), inn, .003); box((-.062, H / 2, -D / 2 + .03), (.345, H - .05, .012), inn, .003); box((-.232, H / 2, -.01), (.012, H - .05, D - .06), inn, .003); box((.116, H / 2, -.01), (.020, H - .05, D - .06), inn, .003)
    for x in (-.19, .19):
        for z in (-.13, .13): cyl((x, .007, z), .018, .014, rubber())
    box((.186, H / 2 + .004, f - .024), (.122, H - .014, .034), dk, .008, 3)
    card((.186, H - .046, f - .0055), .092, .034, picture('mw_clock', paint_display('mw', '12:00', 128, 46, '#7df5c8'), .3, emit=.8))
    for i in range(4):
        for j in range(3): box((.156 + j * .030, H - .092 - i * .025, f - .006), (.024, .018, .006), plastic('key', '#4a4d52', .5), .003)
    box((.186, .034, f - .004), (.092, .026, .010), plastic('open', '#c9ccce', .35), .005, 3)
    for i in range(7): box((W / 2 - .003, .10 + i * .018, -.05), (.006, .007, .10), dk, .002)
    node('plate', (-.062, .052, -.01)); lathe([(0, .0), (.10, .0), (.135, .006), (.142, .014), (.139, .015), (.130, .009), (0, .004)], glass('tray', '#cfe6ea', .4), (-.062, .050, -.01), 48)
    lathe([(0, .004), (.05, .004), (.066, .016), (.064, .017), (.048, .007), (0, .007)], plastic('leftover_plate', '#f2efe8', .3), (-.062, .050, -.01), 32); s = sphere((-.062, .066, -.01), .035, mat('mac', '#e0962e', .55, 0, bump=1, bscale=90), (1.1, .45, 1), 24, 12); modify(s, 'DISPLACE', texture=clouds(.02), strength=.012)
    node('microwave_door', (-W / 2 + .004, 0, f - .034)); dw = .372; cx = -W / 2 + dw / 2 + .002
    prism(rrect(dw, H - .014, .012, (cx, H / 2 + .004)), .034, plastic('door', '#dddcd7', .32, grime=.4), at=f - .017, r=.006, seg=3, holes=[rrect(.255, .165, .018, (cx - .012, H / 2 + .008))])
    box((cx - .012, H / 2 + .008, f - .019), (.262, .172, .012), glass('mw_glass', '#0c0f12', .72, .08), .002); box((cx + .158, H / 2 + .004, f + .008), (.014, .17, .012), steel('mw_handle', '#c4c8cb', .25), .005, 3)
    for y in (-.062, .062): box((cx + .158, H / 2 + .004 + y, f + .0), (.010, .014, .014), steel('mw_handle'), .003)
    finish(512)

def greca():
    al = mat('alu', '#c9ccd0', .24, 1, brushed=.12, grain='x', grime=.8, vary=.03, stain=('#5b4a3a', .35, 14)); k = plastic('bakelite', '#1a1614', .3)
    lathe([(0, 0), (.060, 0), (.064, .004), (.066, .012), (.054, .082), (.054, .088)], al, n=8, smooth=20)
    lathe([(.054, .088), (.060, .090), (.060, .100), (.052, .104), (.048, .108)], al, n=40); cyl((.052, .045, .0), .006, .014, steel('valve', '#b08d3c', .3), 'x')
    lathe([(.046, .106), (.050, .112), (.063, .196), (.0625, .200), (.059, .200), (.047, .116), (0, .114)], al, n=8, smooth=20)
    p = prism([(-.030, .2), (.030, .2), (.006, .165), (-.006, .165)], .020, al, 'xy', at=.058, r=.002); turn(p, (-24, 0, 0), (0, .18, .058))  # spout
    lathe([(0, .114), (.012, .114), (.008, .165), (0, .168)], al, n=20)
    tube([(.056, .192, 0), (.092, .198, 0), (.110, .184, 0), (.108, .150, 0), (.098, .118, 0)], .0095, k, 12, taper=[.8, 1.1, 1.2, 1.1, .75]); turn(bpy.context.scene.collection.objects[-1], (0, 0, 0))
    lathe([(0, .119), (.045, .119)], mat('tinto', '#2a1409', .15, 0), n=24)
    node('lid', (.060, .202, 0)); lathe([(.064, .199), (.065, .203), (.040, .216), (.012, .222), (0, .223)], al, n=8, smooth=20); lathe([(0, .252), (.009, .250), (.012, .240), (.008, .228), (.010, .222)], k, n=24); box((.062, .204, 0), (.014, .010, .026), al, .003)
    finish(512)

# ---------------------------------------------------------------- little painted pictures (labels, screens)
from PIL import Image, ImageDraw, ImageFont, ImageFilter
def font(n, s): return ImageFont.truetype(os.path.join(FONTS, n + '.ttf'), s)
def canvas(name, w, h, bg='#ffffff'):
    im = Image.new('RGB', (w, h), bg); return im, ImageDraw.Draw(im)
def put(im, name): p = os.path.join(TMP, name + '.png'); im.save(p); return p
def ctext(d, x, y, s, f, fill, **k): d.text((x, y), s, font=f, fill=fill, anchor='mm', **k)
def paint_display(name, s, w, h, c='#ff8a3c'):
    im, d = canvas(name, w * 2, h * 2, '#0a0c0e'); ctext(d, w, h, s, font('vt323-400', int(h * 1.9)), c); return put(im, name)
def paint_coin():
    im, d = canvas('coin', 256, 108, '#f0e4c6'); d.rectangle((4, 4, 251, 103), outline='#b3261e', width=5); ctext(d, 128, 34, '8 × 25¢ PER WASH', font('oswald-700', 26), '#b3261e'); ctext(d, 128, 74, 'no change · no refunds · no hope', font('roboto-condensed-700', 17), '#2a2320'); return put(im, 'coin')

MODELS = [washer, microwave, greca]

# ---------------------------------------------------------------- the designer's own appliances, with working doors
def food_shelf(x0, x1, y, z, seed=0, h=.2):
    """A few groceries: enough to look lived in, never enough to look employed."""
    r = random.Random(seed); x = x0 + .03; cols = ['#e8e2d2', '#c8402f', '#e0a32e', '#5d8f45', '#f2f0ea', '#3e6fa8', '#d77a35']
    while x < x1 - .05:
        k = r.choice('jcbbmp'); c = r.choice(cols); w = r.uniform(.045, .075); hh = r.uniform(.09, min(h, .2))
        if k == 'j': lathe([(0, 0), (w * .45, 0), (w * .5, .006), (w * .5, hh * .6), (w * .4, hh * .68), (w * .4, hh * .7), (w * .43, hh * .7), (w * .43, hh * .82), (0, hh * .82)], plastic('jar' + c, c, .3), (x + w / 2, y, z + r.uniform(-.05, .06)), 20)
        elif k == 'c': cyl((x + w / 2, y + .055, z + r.uniform(-.03, .06)), w * .44, .11, plastic('tin' + c, c, .35), b=.004, n=20)
        elif k == 'm': box((x + w / 2, y + hh / 2, z), (w, hh, w), plastic('carton' + c, c, .6), .004)
        else: box((x + w / 2, y + .035, z + r.uniform(-.02, .04)), (w * 1.3, .07, .12), plastic('tub' + c, c, .5), .008); x += w * .3
        x += w + r.uniform(.012, .03)

def fridge():
    b = raw('fridge_shell'); carve(b, (-9, .02, .28), (9, 1.81, .311), True, True); inn = mat('liner', '#f3f4f3', .4, 0, grime=.35); shelf = glass('shelf', '#d5e6ea', .4)
    node('fridge_door', (-.345, 1.2, .307)); carve(b, (-9, .729, .3005), (9, 1.8035, 9)); carve(b, (-9, .729, .27), (9, 1.8, 9), True)
    prism(rrect(.62, 1.0, .02, (.0, 1.265)), .03, inn, at=.292, r=.006); [box((0, y, .262), (.54, .07, .05), glass('bin', '#e3eef0', .5), .008) for y in (.86, 1.16, 1.46)]
    for i, (x, c, h) in enumerate(((-.19, '#f4f2ec', .2), (-.09, '#c8402f', .16), (.02, '#d9a22b', .17), (.13, '#4c7a3a', .15))): lathe([(0, 0), (.03, 0), (.032, .01), (.032, h * .6), (.012, h * .8), (.012, h), (0, h)], plastic('btl' + c, c, .25), (x, .85, .262), 18)
    node('freezer_door', (-.345, .38, .307)); carve(b, (-9, .0275, .2905), (9, .7295, 9)); prism(rrect(.62, .64, .02, (0, .38)), .03, inn, at=.286, r=.006)
    node('body'); liner((-.292, .775, -.285), (.292, 1.775, .285), inn); liner((-.292, .06, -.285), (.292, .69, .265), inn); box((0, .735, .02), (.64, .075, .54), inn, .004)
    for y in (1.02, 1.27, 1.52): box((0, y, -.02), (.57, .008, .5), shelf, .002, 1)
    for x in (-.143, .143): box((x, .855, .02), (.27, .14, .46), glass('drawerglass', '#dfeef2', .45), .012)
    food_shelf(-.27, .27, 1.024, .02, 3); food_shelf(-.27, .27, 1.274, -.02, 8); food_shelf(-.2, .2, 1.524, .0, 5)
    for i in range(3): sphere((-.2 + i * .075, .82, .12), .036, plastic('lime' + str(i), ['#6f9a37', '#d8b22a', '#b5352b'][i], .5), n=16, k=10)
    for x, y, c in ((-.14, .12, '#5b7fa8'), (.12, .12, '#c8402f'), (-.1, .30, '#e8e2d2'), (.13, .29, '#6e9a4c')): box((x, y, .0), (.22, .11, .3), plastic('frozen' + c, c, .6), .01)
    box((0, 1.768, .1), (.2, .012, .1), glow('bulb', '#fff6e0', 1.6), .004); finish(512)

def stinky_fridge():
    b = raw('stinky_shell'); inn = mat('liner_old', '#d9d3bf', .5, 0, grime=1., stain=('#6b5a2b', .7, 7)); z = .165
    node('freezer_door', (.47, 1.7, z)); carve(b, (-9, 1.385, z), (9, 9, 9)); prism(rrect(.84, .5, .06, (0, 1.69)), .05, inn, at=z + .03, r=.01)
    node('fridge_door', (.47, .8, z)); carve(b, (-9, .235, z), (9, 1.385, 9)); prism(rrect(.84, 1.02, .05, (0, .82)), .05, inn, at=z + .03, r=.01)
    for y in (.55, .95): box((0, y, z - .01), (.66, .06, .07), inn, .01)
    node('body'); g = mat('gasket', '#3a342b', .8, 0, grime=.6); prism(rrect(.97, 1.13, .05, (0, .81)), .02, g, at=z - .012, r=.003, holes=[rrect(.80, .98, .04, (0, .81))]); prism(rrect(.97, .60, .09, (0, 1.68)), .02, g, at=z - .012, r=.003, holes=[rrect(.80, .44, .05, (0, 1.67))])
    liner((-.40, .32, -.36), (.40, 1.30, z - .02), inn); liner((-.40, 1.45, -.36), (.40, 1.89, z - .02), mat('frost', '#e6eef0', .6, 0, bump=1, grime=.5, bscale=30))
    wire = steel('wire', '#8f8b80', .5, .1)
    for y in (.62, .96): [box((0, y, -.34 + i * .06), (.79, .008, .008), wire, .002, 1) for i in range(9)]; [box((x, y - .008, -.1), (.008, .008, .5), wire, .002, 1) for x in (-.38, 0, .38)]
    food_shelf(-.36, .0, .626, -.1, 21); s = sphere((.18, .66, -.05), .075, mat('mystery', '#5b7040', .95, 0, bump=2, stain=('#c9d0a0', .8, 20)), (1.4, .6, 1.1), 24, 14); modify(s, 'DISPLACE', texture=clouds(.03), strength=.03); lathe([(0, .0), (.10, 0), (.125, .018), (.12, .02), (0, .008)], plastic('mplate', '#e8e4da'), (.18, .627, -.05), 28)
    box((-.2, 1.0, -.08), (.2, .07, .26), plastic('pizza', '#c9b08a', .8), .004); lathe([(0, 0), (.05, 0), (.05, .16), (.02, .2), (.02, .24), (0, .24)], plastic('milk', '#efe9d6', .4, stain=('#7a8a3a', .5, 12)), (.14, .965, -.1), 20); box((0, .38, -.1), (.6, .1, .4), inn, .012); lathe([(0, 0), (.09, 0), (.11, .13), (.105, .13), (.085, .01), (0, .01)], steel('pot', '#8d8f92', .35), (.1, 1.46, -.12), 28)
    finish(512)

def stove():
    b = raw('stove_shell'); node('oven_door', (0, .305, .30)); carve(b, (-9, .298, .278), (9, .8035, 9)); box((0, .55, .292), (.60, .46, .018), mat('ovdoor', '#17181a', .35, 0, grime=.3), .004)
    node('body'); cav = mat('cavity_dark', '#2a2725', .55, .3, grime=1., stain=('#5d3a1a', .8, 8)); liner((-.285, .335, -.26), (.285, .775, .272), cav, .008)
    for y in (.45, .60): [box((-.27 + i * .06, y, 0), (.006, .006, .5), chrome(), .001, 1) for i in range(10)]; [box((0, y, z), (.56, .008, .008), chrome(), .002, 1) for z in (-.24, .24)]
    box((0, .468, 0), (.36, .03, .3), steel('tray', '#6d7074', .4), .01)
    for i in range(6): box((-.12 + (i % 3) * .12, .495, -.07 + (i // 3) * .14), (.08, .035, .055), mat('empanada', '#d8932f', .6, 0, bump=1, bscale=80), .016, 3)
    finish(512)

def oldstove():
    b = raw('oldstove_shell'); z = .47; node('oven_door', (0, .47, z + .02)); carve(b, (-.66, .462, z), (.66, 1.375, 9)); box((0, .92, z + .015), (1.16, .82, .03), mat('odoor', '#cfc6b4', .5, 0, grime=1, stain=('#6b3f1a', .8, 5)), .008)
    node('body'); cav = mat('ocav', '#4a3d33', .7, .2, grime=1., stain=('#1c120b', .9, 4)); liner((-.52, .55, -.45), (.52, 1.30, z - .015), cav, .015); prism(rrect(1.31, .91, .02, (0, .92)), .02, mat('orim', '#b9b0a0', .5, 0, grime=1), at=z - .012, r=.003, holes=[rrect(1.04, .75, .03, (0, .925))])
    for y in (.78, 1.04): [box((-.48 + i * .096, y, 0), (.012, .012, .86), steel('rack', '#7d766a', .5), .003, 1) for i in range(11)]; [box((0, y, zz), (1.02, .014, .014), steel('rack'), .003, 1) for zz in (-.4, .42)]
    lathe([(0, 0), (.26, 0), (.30, .06), (.29, .06), (.25, .012), (0, .012)], steel('pan', '#3a3a3c', .5), (0, .80, 0), 32); s = sphere((0, .85, 0), .17, mat('burnt', '#2a1a10', .95, 0, bump=2), (1.2, .5, 1), 28, 14); modify(s, 'DISPLACE', texture=clouds(.06), strength=.05); finish(512)

def toilet():
    b = raw('toilet_shell'); p = mat('porcelain', '#f6f5f1', .12, 0, vary=.01)
    def oval(w, z0, z1, n=48):
        c, a = (z0 + z1) / 2, (z1 - z0) / 2; return [(w / 2 * math.copysign(abs(math.cos(t)) ** .82, math.cos(t)), c + a * math.copysign(abs(math.sin(t)) ** .9, math.sin(t))) for t in (2 * math.pi * i / n for i in range(n))]
    seat = mat('seat', '#f1efe9', .25, 0, vary=.01, grime=.3); fl = lambda pts: pts
    prism(fl(oval(.405, -.165, .445)), .022, seat, 'xz', at=.423, r=.009, seg=3, holes=[fl(oval(.235, -.06, .355))])
    lathe([(0, .19), (.06, .2), (.11, .26), (.13, .33)], glass('water', '#a9cfd8', .5), (0, 0, .13), 32)
    for x in (-.075, .075): cyl((x, .43, -.17), .014, .05, chrome(), 'x', n=20)
    node('lid', (0, .438, -.168)); prism(fl(oval(.412, -.165, .45)), .020, seat, 'xz', at=.446, r=.009, seg=3); finish(256)

def shower():
    b = raw('shower_shell'); scale(b, .1075); g = glass('sglass', '#cfe8ee', .22); rematerial(b, 'Material.002', g)
    out = enamel('shell_out', '#dfe3e2', .3); box((.496, .87, 0), (.012, 1.68, .96), out, .004); box((0, .87, -.496), (.98, 1.68, .012), out, .004)
    node('shower_door', (0, 0, 0)); k = .1075; lo, hi = (-.2 * k, .3 * k, 3.6 * k), (3.95 * k, 15.45 * k, 3.95 * k); lo2 = (lo[0], lo[1] + 0, lo[2]); carve(b, (-.03, .02, .40), (.44, 1.71, .4425), True)
    node('body'); tr = chrome()
    lathe([(0, 0), (.02, 0), (.02, .004), (.008, .01), (.008, .05)], tr, (.05, 1.0, -.415), 24, axis='z'); box((.05, 1.0, -.36), (.018, .10, .014), tr, .005)
    for i, (x, c, h) in enumerate(((.30, '#3f7f8f', .19), (.23, '#d9a22b', .16))): lathe([(0, 0), (.027, 0), (.03, .01), (.03, h * .7), (.014, h * .85), (.014, h), (0, h)], plastic('sh' + c, c, .3), (x, .035, -.36), 20)
    finish(256)

def garbage_can():
    st = steel('bin', '#b9bdc0', .3, .16, 'y'); dk = black(.45)
    lathe([(0, .02), (.158, .02), (.165, .03), (.165, .56), (.160, .565), (.150, .562), (.150, .06), (0, .06)], st, n=56); lathe([(0, 0), (.170, 0), (.175, .008), (.175, .035), (.166, .045)], dk, n=56); lathe([(.168, .556), (.173, .560), (.173, .572), (.160, .576), (.152, .570)], dk, n=56)
    bag = grid(1, 1, 48, 5, lambda u, v: ((.169 + .004 * math.sin(u * 50) + .006 * v) * math.cos(u * 2 * math.pi), .578 - .085 * v ** 1.2 + .008 * math.sin(u * 37 + 1) * v, (.169 + .004 * math.sin(u * 50) + .006 * v) * math.sin(u * 2 * math.pi)), mat('liner_bag', '#23262b', .35, 0, bump=.6, bscale=20), .002)
    s = sphere((0, .47, 0), .145, mat('rubbish', '#7a6a52', .8, 0, bump=1.5, stain=('#d9d2c0', .9, 16)), (1, .45, 1), 28, 14); modify(s, 'DISPLACE', texture=clouds(.05), strength=.06); shade(s, 50)
    lathe([(0, 0), (.02, 0), (.023, .006), (.014, .05), (.01, .055), (0, .055)], plastic('peel', '#e0b52c', .6), (.04, .515, .05), 12); box((-.05, .53, -.02), (.09, .05, .06), plastic('kd', '#2f62b0', .6), .003); box((0, .022, .185), (.07, .014, .06), dk, .006); box((0, .56, -.178), (.12, .035, .02), dk, .008)
    node('lid', (0, .575, -.175)); lathe([(.172, .578), (.172, .592), (.160, .604), (.10, .616), (0, .620)], st, n=56); lathe([(0, .580), (.170, .580)], dk, n=40); finish(512)

def stereo():
    raw('turntable_stand'); wood = mat('cab', '#ffffff', .45, 0, tex='wall_walnut', size=.6, grain='y', grime=.3); dk = black(.6); y0 = .866
    box((0, y0 + .035, 0), (.44, .05, .35), mat('plinth', '#c08d5a', .4, 0, tex='floor_oak', size=.6, grain='x'), .006); [cyl((x, y0 + .006, z), .018, .014, rubber()) for x in (-.18, .18) for z in (-.13, .13)]
    cyl((.17, y0 + .068, -.11), .028, .016, steel('arm', '#c9ccd0', .25)); tube([(.17, y0 + .085, -.13), (.17, y0 + .086, -.05), (.155, y0 + .084, .04), (.115, y0 + .078, .085)], .0045, steel('arm'), 8); box((.108, y0 + .072, .092), (.018, .012, .03), dk, .003); [cyl((.185, y0 + .064, .08 + i * .035), .011, .008, dk) for i in range(2)]
    node('vinyl', (-.045, y0 + .062, 0)); lathe([(0, .0), (.148, .0), (.150, .003), (.150, .009), (0, .009)], steel('platter', '#a9adb2', .3), (-.045, y0 + .060, 0), 48); rec = mat('rec', '#111214', .22, 0, vary=0); lathe([(0, .009), (.143, .009), (.144, .011), (.143, .0125), (.05, .0125), (.05, .012), (0, .012)], rec, (-.045, y0 + .060, 0), 56); card((-.045, y0 + .0732, 0), .098, .098, picture('label', paint_label(), .5, cut=True), 'y')
    for sx, nd in ((-1, 'cone_left'), (1, 'cone_right')):
        node('body'); x = sx * .385; box((x, .36, .0), (.225, .72, .30), wood, .008, 3); box((x, .36, .150), (.205, .70, .012), dk, .004)
        for y, r in ((.23, .078), (.46, .052), (.60, .026)): lathe([(r + .012, 0), (r + .012, .006), (r + .002, .010), (r - .002, .006)], steel('sring', '#8d9196', .35), (x, y, .154), 40, axis='z')
        lathe([(.052, .008), (.046, .012), (.028, -.012), (.016, -.014), (.012, -.006), (0, -.003)], plastic('cone2', '#26272a', .7), (x, .46, .154), 32, axis='z'); lathe([(.026, .006), (.018, .004), (.013, .010), (0, .012)], steel('tweet', '#c5b27a', .3), (x, .60, .154), 24, axis='z')
        node(nd, (x, .23, .154)); lathe([(.078, .006), (.070, .014), (.060, .010), (.034, -.020), (.024, -.022), (.018, -.010), (0, -.004)], plastic('cone', '#2d2e33', .75), (x, .23, .154), 40, axis='z')
    node('body'); [box((-.21 + i * .012 + .03, .43, .02), (.006, .30, .30), plastic('lp' + str(i % 5), ['#c8402f', '#e0a32e', '#2f5fa8', '#efe9d8', '#3f7a4c'][i % 5], .6), .001, 1) for i in range(8)]; finish(512)

def paint_letter():
    im, d = canvas('letter', 256, 346, '#f7f5ef'); d.rectangle((0, 0, 256, 30), fill='#b3261e'); ctext(d, 128, 15, 'IMMIGRATION', font('roboto-condensed-700', 17), '#fff'); r = random.Random(4)
    for i in range(14): d.rectangle((22, 56 + i * 15, 22 + r.randint(120, 212), 60 + i * 15), fill='#9a9890')
    d.rectangle((60, 280, 200, 318), outline='#c8202f', width=4); ctext(d, 130, 299, 'PENDING', font('anton-400', 24), '#c8202f'); return put(im, 'letter')
def paint_label():
    im = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); d = ImageDraw.Draw(im); d.ellipse((2, 2, 254, 254), fill='#e0a32e'); d.pieslice((2, 2, 254, 254), 180, 360, fill='#c8402f'); ctext(d, 128, 70, 'SALSA', font('anton-400', 50), '#fff4d8'); ctext(d, 128, 180, 'Cali · 1978', font('lobster-400', 36), '#5a1f12'); d.ellipse((120, 120, 136, 136), fill='#222'); return put(im, 'label')

MODELS += [fridge, stinky_fridge, stove, oldstove, toilet, shower, garbage_can, stereo]

# ---------------------------------------------------------------- comfort, hope and other luxuries
def stripes(name, w, h, bands, vertical=True, weave=.10):
    im, d = canvas(name, w, h); t = 0; tot = sum(b[1] for b in bands); L = w if vertical else h
    for c, k in bands:
        a, b = t / tot * L, (t + k) / tot * L; d.rectangle((a, 0, b, h) if vertical else (0, a, w, b), fill=c); t += k
    import numpy as np; a = np.asarray(im, dtype=np.float32); r = np.random.default_rng(3)
    yy, xx = np.mgrid[0:h, 0:w]; f = 1 + weave * (.5 * np.sin(xx * 1.57) * np.sin(yy * 1.57) + .6 * (r.random((h, w)) - .5)); return put(Image.fromarray(np.clip(a * f[..., None], 0, 255).astype('uint8')), name)
def hammock():
    wood = mat('arc', '#d9a566', .45, 0, tex='floor_oak', size=.8, grain='x', grime=.4); L = 1.03
    out = [(x, .10 + .84 * abs(x / L) ** 2.2) for x in [L * (i / 20 - 1) for i in range(41)]]; prism([(x, y) for x, y in out] + [(x * .985, y + .075 - .02 * abs(x)) for x, y in reversed(out)], .085, wood, at=0, r=.008)
    for x in (-.42, .42): box((x, .045, 0), (.09, .07, .94), wood, .014, 3); cyl((x, .125, 0), .012, .12, steel('bolt', '#777b80'))
    for s_ in (-1, 1): lathe([(.018, -.004), (.026, 0), (.018, .004), (.014, 0), (.018, -.004)], steel('ring', '#8f9398', .3), (s_ * .985, .90, 0), 20, axis='z')
    cloth_ = picture('hamaca', stripes('hamaca', 256, 512, [('#c8202f', 5), ('#f6c72b', 3), ('#1f4fa3', 4), ('#f3ead2', 2), ('#2f8f5b', 4), ('#e07b2c', 3), ('#f3ead2', 1), ('#c8202f', 4), ('#7b2f6a', 3), ('#f6c72b', 2), ('#1f4fa3', 5), ('#f3ead2', 2), ('#c8202f', 4), ('#2f8f5b', 3), ('#f6c72b', 3)], True, .16), .95)
    def f(v, u):  # u along the hammock, v across it
        x = (u * 2 - 1) * .80; w = .84 * max(.10, math.sin(math.pi * (u * .92 + .04))) ** .62; t = v * 2 - 1
        return (x, .43 + .30 * (x / .80) ** 2 + .16 * abs(t) ** 2.2 * math.sin(math.pi * u) ** .5 + .010 * math.sin(v * 38) * (1 - math.sin(math.pi * u)) + .006 * math.sin(v * 19 + u * 7), t * w / 2)
    grid(1, 1, 26, 34, f, cloth_, .008); rope = mat('rope', '#efe6cf', .9, 0, bump=.6, bscale=120)
    for s_ in (0, 1):
        for i in range(9): p = f(i / 8, s_); tube([p, ((p[0] + (s_ * 2 - 1) * .10), p[1] + .09, p[2] * .45), ((s_ * 2 - 1) * .968, .895, 0)], .004, rope, 5, res=3)
    fr = Image.new('RGBA', (512, 96), (0, 0, 0, 0)); d = ImageDraw.Draw(fr)
    for i in range(0, 512, 16): d.line((i, 0, i + 8, 34), '#efe6cf', 5); d.line((i + 16, 0, i + 8, 34), '#efe6cf', 5); d.line((i + 8, 34, i + 8, 92), '#e6d9b8', 6); d.ellipse((i + 3, 28, i + 13, 40), '#efe6cf')
    fringe = picture('fringe', put(fr, 'fringe'), .95, cut=True)
    for v in (0, 1): grid(1, 1, 24, 2, lambda u, k: (lambda p: (p[0], p[1] - k * .13, p[2] + (v * 2 - 1) * (.012 + .01 * math.sin(u * 40) * k)))(f(v, .10 + u * .8)), fringe)
    for o in list(bpy.context.scene.collection.objects)[-2:]:
        for l in o.data.uv_layers[0].data: l.uv = (l.uv[0] * 2, 1 - l.uv[1])
    finish(256)

def treadmill():
    dk = black(.45); g = plastic('tgrey', '#565a60', .4); st = steel('tsteel', '#b5b9bd', .3, .1)
    prism([(-.70, .03), (.72, .03), (.72, .09), (.60, .135), (-.55, .135), (-.72, .10)], .66, dk, 'zy', 0, .012)
    belt = mat('belt', '#25262a', .92, 0, bump=.5, bscale=300, vary=.08); box((0, .139, .04), (.46, .012, 1.24), belt, .004)
    for x in (-.29, .29): box((x, .146, .05), (.085, .022, 1.24), g, .008, 3); [box((x, .158, -.4 + i * .1), (.05, .003, .035), rubber(), .001, 1) for i in range(9)]
    prism([(-.74, .06), (-.44, .06), (-.44, .17), (-.55, .235), (-.72, .215)], .64, g, 'zy', 0, .02, 3); card((0, .222, -.585), .30, .05, picture('tm_logo', paint_plate('tm_logo', 'RUN FROM IT 3000', '#2b2d33', '#f6c72b', 300, 50, 'anton-400'), .4), 'y', turn_=0)
    for x in (-.31, .31): tube([(x, .10, -.60), (x, .60, -.60), (x, 1.12, -.52)], .026, st, 14); tube([(x, 1.08, -.53), (x, 1.10, -.36), (x, 1.04, -.16), (x, .98, -.10)], .019, dk, 12)
    tube([(-.31, .92, -.565), (.31, .92, -.565)], .018, st, 12, smooth=False)
    c = box((0, 1.17, -.545), (.64, .24, .07), dk, .02, 4); s = box((0, 1.20, -.508), (.26, .13, .012), black(.2), .006); k = card((0, 1.20, -.5005), .24, .11, picture('tm', paint_tread(), .3, emit=.8)); bt = [cyl((x, 1.105, -.505), .013, .012, plastic('b' + col, col, .4), 'z', n=20) for x, col in ((-.24, '#c8202f'), (-.18, '#e0a32e'), (.18, '#4c8c3f'), (.24, '#9aa0a6'))]
    turn([c, s, k] + bt, (-22, 0, 0), (0, 1.12, -.53)); [lathe([(0, 0), (.036, 0), (.038, .05), (.042, .05), (.042, -.004), (0, -.004)], dk, (x, 1.13, -.50), 20) for x in (-.24, .24)]
    # the coat rack years have begun
    bar = tube([(.31, 1.10, -.36), (.31, 1.04, -.16)], .024, None, 10); sh = grid(1, 1, 26, 34, lambda u, v: (.31 + (v - .5) * .72, 1.16 + .01 * math.sin(u * 9), -.27 + (u - .5) * .30), mat('jacket', '#8c2f39', .9, 0, tex='fabric_linen', size=.25, mix=.0, bump=.8), 0)
    cloth(sh, 46, None, None, .3, 3, [bar]); bpy.data.objects.remove(bar); modify(sh, 'SOLIDIFY', thickness=.008); finish(512)

def paint_plate(name, s, bg, fg, w=256, h=64, f='oswald-700', sub=None):
    im, d = canvas(name, w * 2, h * 2, bg); k = h * (1.5 if not sub else 1.0)
    while d.textlength(s, font=font(f, int(k))) > w * 1.84: k *= .94
    ctext(d, w, h * (1 if not sub else .72), s, font(f, int(k)), fg)
    if sub:
        k2 = h * .5
        while d.textlength(sub, font=font('roboto-condensed-700', int(k2))) > w * 1.84: k2 *= .94
        ctext(d, w, h * 1.5, sub, font('roboto-condensed-700', int(k2)), fg)
    return put(im, name)
def paint_tread():
    im, d = canvas('tm', 512, 236, '#071014'); ctext(d, 256, 84, '00:03:12', font('vt323-400', 120), '#7df5c8'); ctext(d, 256, 180, 'CALORIES 11  ·  REGRET 940', font('vt323-400', 44), '#ff8a3c'); return put(im, 'tm')

def shrine():
    raw('side_table'); y = .757; lace = grid(1, 1, 40, 40, lambda u, v: ((u - .5) * .50, .80, (v - .5) * .50), mat('lace', '#f7f1e4', .95, 0, tex='fabric_linen', size=.18, mix=.35, bump=.6))
    t = cyl((0, y - .012, 0), .19, .024, None); cloth(lace, 40, None, None, .25, 2, [t]); bpy.data.objects.remove(t); modify(lace, 'SOLIDIFY', thickness=.003)
    pink = mat('robe', '#e79ab0', .5, 0, grime=.5); skin = mat('st_skin', '#e2b08a', .45, 0); gold = mat('gold', '#d9a93b', .28, 1, vary=.03); y += .010
    box((0, y + .018, -.04), (.13, .036, .11), mat('pedestal', '#dcd3c2', .5, 0, tex='wall_plaster-white', size=.5, mix=.4), .006); card((0, y + .018, .0155), .10, .022, picture('reinare', paint_plate('reinare', 'YO REINARÉ', '#dcd3c2', '#8a5a1f', 160, 36), .5))
    rb = lathe([(.0, 0), (.040, 0), (.043, .006), (.034, .06), (.026, .10), (.028, .125), (.020, .142), (.010, .148), (0, .148)], pink, (0, y + .036, -.04), 48)
    for v in rb.data.vertices: a = math.atan2(v.co.y - .04, v.co.x); k = 1 + .07 * math.sin(a * 11) * max(0, 1 - (v.co.z - y - .036) / .11); v.co.x *= k; v.co.y = .04 + (v.co.y - .04) * k
    sphere((0, y + .205, -.038), .024, skin, (.92, 1.08, 1), 20, 14); h = sphere((0, y + .212, -.044), .026, mat('st_hair', '#5a3a20', .7, 0, bump=1), (1, 1, 1), 20, 12); cyl((0, y + .182, -.04), .009, .018, skin, n=14)
    for s_ in (-1, 1): tube([(s_ * .022, y + .165, -.04), (s_ * .045, y + .190, -.030), (s_ * .052, y + .232, -.024)], .0085, pink, 8, taper=[1, 1, .8]); sphere((s_ * .053, y + .243, -.023), .0085, skin, (.8, 1.3, .8), 12, 8)
    for i in range(14): a = math.radians(-20 + i * 220 / 13); tube([(.030 * math.cos(a), y + .212 + .030 * math.sin(a), -.056), ((.046 + .012 * (i % 2)) * math.cos(a), y + .212 + (.046 + .012 * (i % 2)) * math.sin(a), -.056)], .0022, gold, 5, smooth=False)
    for x, z, h_, c in ((-.115, .05, .085, '#c8202f'), (.12, .045, .065, '#f3ead2'), (-.13, -.07, .11, '#1f4fa3')):
        lathe([(0, .004), (.022, .004), (.026, 0), (.027, h_ * .8), (.025, h_ * .8), (.022, .008)], glass('votive' + c, c, .62, .1), (x, y, z), 24); cyl((x, y + h_ * .33, z), .021, h_ * .6, mat('wax' + c, c, .5, 0), n=20); lathe([(0, 0), (.004, .004), (.005, .010), (.002, .022), (0, .028)], glow('flame', '#ffb24a', 6), (x, y + h_ * .64, z), 10)
    lathe([(0, 0), (.022, 0), (.028, .02), (.016, .06), (.022, .075), (.020, .075), (.013, .06), (0, .02)], mat('vase', '#2f6f8f', .15, 0), (.125, y, -.075), 24)
    for i, (dx, dz, c) in enumerate(((0, 0, '#d8324a'), (.028, .012, '#f0b8c4'), (-.022, .018, '#f6e7a8'), (.008, -.02, '#d8324a'))):
        c0 = (.125 + dx * 1.3, y + .125 + .01 * (i % 2), -.075 + dz * 1.3); tube([(.125, y + .05, -.075), c0], .0018, mat('stem', '#3f6e35', .7), 5, smooth=False)
        for j in range(5): lathe([(0, -.004), (.006 + j * .0022, 0), (.009 + j * .0026, .012 - j * .0012)], mat('petal' + c, c, .6), c0, 14)
        for a in (0, 2.4): turn(card((c0[0] + .016 * math.cos(a + i), c0[1] - .028, c0[2] + .016 * math.sin(a + i)), .022, .012, mat('leaf', '#4c7a3a', .7)), (35, math.degrees(a + i), 0), (c0[0], c0[1] - .028, c0[2]))
    finish(512)

def flag_art(name, kind, w=768, h=512):
    im, d = canvas(name, w, h)
    if kind == 'co': d.rectangle((0, 0, w, h // 2), fill='#f7c928'); d.rectangle((0, h // 2, w, h * 3 // 4), fill='#123f8c'); d.rectangle((0, h * 3 // 4, w, h), fill='#c4152b')
    else:
        d.rectangle((0, 0, w // 4, h), fill='#d0161f'); d.rectangle((w * 3 // 4, 0, w, h), fill='#d0161f'); d.polygon(leaf_outline(w / 2, h / 2, h * .42), fill='#d0161f')
    import numpy as np; a = np.asarray(im, dtype=np.float32); yy, xx = np.mgrid[0:h, 0:w]; r = np.random.default_rng(1); f = 1 + .06 * np.sin(xx * 1.3) * np.sin(yy * 1.3) + .05 * (r.random((h, w)) - .5); return put(Image.fromarray(np.clip(a * f[..., None], 0, 255).astype('uint8')), name)
def leaf_outline(cx, cy, r):
    half = [(0, -1), (.17, -.68), (.24, -.60), (.36, -.66), (.27, -.18), (.34, -.12), (.56, -.36), (.62, -.24), (.70, -.22), (.93, -.27), (.85, -.02), (.87, .05), (.96, .09), (.55, .43), (.53, .50), (.57, .62), (.12, .55), (.05, .60), (.07, 1.0)]
    return [(cx + x * r, cy + y * r) for x, y in half] + [(cx - x * r, cy + y * r) for x, y in reversed(half)]
def flag_colombia():
    m = picture('tricolor', flag_art('tricolor', 'co'), .9)
    def f(u, v): s = .012 * math.sin(u * math.pi) + .022 * v * math.sin(u * 7.5 + v * 1.4) + .010 * v * math.sin(u * 17 - v * 3); return ((u - .5) * .99 * (1 - .012 * v), .665 * (1 - v) - .030 * math.sin(u * math.pi) * (1 - v) ** 1.5, .022 + s)
    o = grid(1, 1, 44, 26, f, m, .003)
    for l in o.data.uv_layers[0].data: l.uv = (l.uv[0], 1 - l.uv[1])
    [sphere((x, .652, .03), .010, plastic('pin', '#e8e4da', .2), n=16, k=10) for x in (-.482, .482)]; finish(128)
def flag_canada():
    pole = steel('pole', '#c9a24a', .28, .05, 'y'); wd = mat('stand', '#8a5a34', .4, 0, tex='wall_walnut', size=.4, grain='x'); px = -.20
    lathe([(0, 0), (.15, 0), (.155, .012), (.15, .03), (.09, .042), (.05, .05), (.022, .075), (.022, .11), (0, .11)], wd, (px, 0, 0), 48); cyl((px, .95, 0), .013, 1.75, pole, n=20); lathe([(0, 0), (.016, 0), (.022, .012), (.012, .03), (.018, .045), (0, .085)], pole, (px, 1.82, 0), 24)
    m = picture('maple', flag_art('maple', 'ca'), .9); o = grid(1, 1, 40, 26, lambda u, v: (px + .014 + u * .92, 1.78 - v * .60, .05 * math.sin(u * 9)), m)
    c = cyl((px, .95, 0), .012, 1.8, None, n=16); cloth(o, 110, lambda p: 1 if p[0] < px + .03 else 0, None, .4, 6, [c]); bpy.data.objects.remove(c)
    for l in o.data.uv_layers[0].data: l.uv = (l.uv[0], 1 - l.uv[1])
    modify(o, 'SOLIDIFY', thickness=.004); shade(o, 70); finish(256)

def framed(art, name, w, h, raw_name):
    b = raw(raw_name); zs = [v.co.y for o in b for v in o.data.vertices]; move(b, (0, 0, -(-max(zs)) * 0)); card((0, h / 2, -min(zs) * 1.0 - .004), w, h, picture(name, art, .55)); return b
def poster(name, art):
    b = raw('frame_portrait'); hi = max(v.co.z for o in b for v in o.data.vertices); front = max(-v.co.y for o in b for v in o.data.vertices); card((0, hi / 2, front + .0008), .55, .80, picture(name, art, .5)); finish(128)
def poster_canada(): poster('tourism', os.path.join(TMP, 'art_toronto.png'))
def poster_raccoon(): poster('raccoon', os.path.join(TMP, 'art_raccoon.png'))
def canvas_():
    b = raw('frame_landscape'); hi = max(v.co.z for o in b for v in o.data.vertices); front = max(-v.co.y for o in b for v in o.data.vertices); card((0, hi / 2, front - .006), .70, .455, picture('finca', os.path.join(TMP, 'art_finca.png'), .6)); finish(128)
canvas_.__name__ = 'canvas'

def party_lights():
    w = mat('wire', '#1c2a20', .6, 0); pts = []; N = 60; g = lambda x: .13 * (1 - (((x + .75) % .5) / .25 - 1) ** 2)
    tube([(x, .20 - g(x), .02) for x in [-.75 + 1.5 * i / N for i in range(N + 1)]], .0045, w, 6, smooth=False, res=1); [sphere((x, .20, .02), .010, plastic('hook', '#d9d4c8'), n=14, k=8) for x in (-.745, -.25, .25, .745)]
    cols = ['#ffcf6b', '#ff7a5c', '#7fd6ff', '#b6ff9a', '#ffb0d8']
    for i in range(15):
        x = -.70 + i * .10; y = .20 - g(x); cyl((x, y - .016, .02), .009, .026, w, n=12); lathe([(.008, -.028), (.014, -.040), (.019, -.056), (.016, -.074), (.006, -.086), (0, -.088)], glow('bulb' + str(i % 5), cols[i % 5], 2.4), (x, y, .02), 16)
    finish(128)

def boxes():
    card_ = mat('cardboard', '#b98c5a', .85, 0, vary=.07, bump=.25, bscale=140, grime=.5, stain=('#8a6238', .35, 6)); inn = mat('cardin', '#a37a4c', .9, 0, grime=.6); tape = plastic('tape', '#caa468', .25)
    def carton(c, s, yaw, flaps=False, label=None, lab_c='#2b2118'):
        obs = []; x, y, z = c; w, h, d = s
        if flaps:
            t = .006
            for dx in (-1, 1): obs.append(box((x + dx * (w / 2 - t / 2), y, z), (t, h, d), card_, .002, 1)); f_ = box((x + dx * (w / 2 + .055), y + h / 2 + .02, z), (.13, t, d - .01), card_, .002, 1); turn(f_, (0, 0, dx * -34), (x + dx * w / 2, y + h / 2, z)); obs.append(f_)
            for dz in (-1, 1): obs.append(box((x, y, z + dz * (d / 2 - t / 2)), (w - .01, h, t), card_, .002, 1)); f_ = box((x, y + h / 2 + .03, z + dz * (d / 2 + .045)), (w - .02, t, .13), card_, .002, 1); turn(f_, (dz * 42, 0, 0), (x, y + h / 2, z + dz * d / 2)); obs.append(f_)
            obs.append(box((x, y - h / 2 + .005, z), (w - .01, .01, d - .01), inn, .001, 1))
        else:
            obs.append(box(c, s, card_, .006)); obs.append(box((x, y + h / 2 + .0005, z), (.055, .0025, d + .003), tape, .001, 1)); [obs.append(box((x, y + h / 2 - .035, z + dz * (d / 2 + .0005)), (.055, .07, .0025), tape, .001, 1)) for dz in (-1, 1)]; obs.append(box((x + w * .0, y + h / 2 + .0004, z), (.0025, .002, d), inn, .0005, 1))
        if label: obs.append(card((x, y - .01, z + d / 2 + .0035), w * .72, w * .72 * .38, picture('lab_' + label, paint_scrawl(label, lab_c), .85, cut=True)))
        turn(obs, (0, yaw, 0), c); return obs
    carton((-.23, .165, -.06), (.52, .33, .44), 3, False, 'COCINA'); carton((.29, .14, .02), (.42, .28, .38), -11, False, 'papeles ???'); carton((-.20, .455, -.07), (.42, .24, .36), -8, True, 'FRÁGIL (yo)', '#a3171c'); carton((.33, .39, -.02), (.30, .20, .28), 14, False, 'invierno')
    poncho = grid(1, 1, 24, 24, lambda u, v: (-.20 + (u - .5) * .42, .72 + .02 * math.sin(u * 8), -.05 + (v - .5) * .44), mat('ruana', '#8c6a4a', .95, 0, tex='fabric_boucle', size=.35, bump=.8)); base = sphere((-.20, .50, -.07), .15, None, (1, .9, .9)); cloth(poncho, 40, None, None, .3, 3, [base]); bpy.data.objects.remove(base); modify(poncho, 'SOLIDIFY', thickness=.006)
    m = raw('mug_scan'); scale(m, 1); move(m, (.10, .0, .27)); finish(512)
def milk_crates():
    """Two stolen milk crates and a board: the first TV stand of everybody who ever moved to this city."""
    W, H, T = .335, .275, .012
    def crate(x, z, yaw, col, tag):
        p = mat('crate' + tag, col, .5, 0, vary=.05, grime=.55, stain=('#3a3128', .25, 7)); y0 = .004; obs = []
        def holes(cols, rows, w, h, mid):  # the lattice; the hand hole sits in the top middle
            hs = [rrect(w, h, .006, ((i - (cols - 1) / 2) * (w + .011), y0 + .042 + h / 2 + r * (h + .011))) for r in range(rows) for i in range(cols)]
            return hs + [rrect(.10, .030, .012, (0, y0 + H - .045))] if mid else hs
        for k, (dx, dz) in enumerate(((0, 1), (1, 0), (0, -1), (-1, 0))):
            w_ = prism(rrect(W, H - .01, .012, (0, y0 + H / 2)), T, p, r=.002, holes=holes(6, 3, .038, .042, True)); move(w_, (0, 0, W / 2 - T / 2)); turn(w_, (0, 90 * k, 0)); obs.append(w_)
        for y, h in ((y0 + .014, .026), (y0 + H - .012, .022)):
            for k in range(4): r_ = box((0, y, W / 2 - .002), (W + .012, h, .010), p, .003); turn(r_, (0, 90 * k, 0)); obs.append(r_)
        for sx in (-1, 1):
            for sz in (-1, 1): obs.append(cyl((sx * (W / 2 - .004), y0 + H / 2, sz * (W / 2 - .004)), .013, H - .012, p, n=14))
        for i in range(7): obs.append(box((0, y0 + .008, (i - 3) * .044), (W - .02, .008, .012), p, .002, 1)); obs.append(box(((i - 3) * .044, y0 + .008, 0), (.012, .008, W - .02), p, .002, 1))
        turn(obs, (0, yaw, 0)); move(obs, (x, 0, z)); return obs
    crate(-.36, 0, 4, '#b8322a', 'a'); crate(.37, .01, -6, '#2c5d8f', 'b')
    ply = mat('ply', '#cfa873', .7, 0, tex='floor_oak', size=.9, grain='x', mix=.7, vary=.05, grime=.45, stain=('#6b4a2c', .35, 5)); b = box((0, H + .017, 0), (1.36, .022, .37), ply, .003, 2); turn(b, (0, -1.2, 0))
    # what everybody keeps in there: a router that blinks, and somebody else's phone book
    box((-.36, .055, .03), (.19, .032, .13), plastic('router', '#23262b', .4), .006); [cyl((-.36 + dx, .115, -.02), .004, .10, plastic('router', '#23262b', .4), n=8) for dx in (-.07, .07)]; [cyl((-.40 + i * .018, .056, .0955), .003, .002, glow('led', '#58e07a'), 'z', b=0, n=8) for i in range(4)]
    bk = box((.37, .035, .01), (.20, .035, .26), mat('book_y', '#d9b52e', .8, 0, grime=.4), .004); turn(bk, (0, 2, 0), (.37, 0, .01)); finish(512)
def paint_scrawl(s, c):
    im = Image.new('RGBA', (512, 194), (0, 0, 0, 0)); d = ImageDraw.Draw(im); k = 150
    while d.textlength(s, font=font('permanent-marker-400', k)) > 490: k -= 4
    d.text((256, 97), s, font=font('permanent-marker-400', k), fill=c, anchor='mm'); return put(im, 'scrawl_' + ''.join(ch for ch in s if ch.isalnum()))

def raccoon():
    b = raw('raccoon_scan'); scale(b, 2.4); k = 2.4; node('head', (0, .118 * k, .062 * k)); carve(b, (-9, .116 * k, .048 * k), (9, 9, 9)); node('body'); sphere((0, .112 * k, .060 * k), .030 * k, mat('neckfur', '#6f7275', .95, 0, bump=2, bscale=30), (1.05, .8, .9), 24, 14); finish(128)

def wardrobe():
    b = raw('wardrobe'); inn = mat('w_in', '#d9d0bd', .6, 0, grime=.7); k = b
    node('door_left', (-.49, 1.16, .258)); carve(b, (-.5, .515, .2575), (.001, 1.815, .30)); node('door_right', (.49, 1.16, .258)); carve(b, (.001, .515, .2575), (.5, 1.815, .30)); node('body')
    carve(b, (-.465, .56, .20), (.465, 1.77, .2574), False, True); liner((-.465, .56, -.262), (.465, 1.77, .235), inn, .01); tube([(-.465, 1.66, 0), (.465, 1.66, 0)], .012, chrome(), 10, smooth=False)
    oak = mat('w_oak', '#e9e1d3', .55, 0, tex='floor_oak', size=.8, grain='x', mix=.75); bar = steel('w_bar', '#55585c', .4)
    for x in (-.247, .247):
        for y in (.155, .392): box((x, y, .272), (.486, .230, .022), oak, .005); tube([(x - .07, y + .05, .283), (x - .07, y + .05, .305), (x + .07, y + .05, .305), (x + .07, y + .05, .283)], .005, bar, 8, smooth=False)
    r = random.Random(5)
    for i, c in enumerate(('#c8202f', '#f3ead2', '#2b3a55', '#3f6e4a', '#d9a22b', '#7a3b52', '#9aa0a6', '#1b1c1f')):
        x = -.38 + i * .108; h = r.uniform(.55, .85); s = box((x, 1.60 - h / 2, 0), (.055, h, .36), mat('cl' + c, c, .92, 0, tex='fabric_linen', size=.3, mix=.0, bump=1.), .024, 3, taper=(.7, .72)); modify(s, 'SUBSURF', levels=1, render_levels=1); modify(s, 'DISPLACE', texture=clouds(.12), strength=.03); shade(s, 70); tube([(x, 1.60, 0), (x, 1.64, 0), (x, 1.672, .01)], .003, steel('hook', '#aaaaaa'), 5)
    finish(512)

def counter():
    W, D, H = .75, .72, .92; c = mat('shaker', '#eef0ee', .38, 0, vary=.02, grime=.25); blk = black(.45); top = mat('butcher', '#d8b48a', .45, 0, tex='floor_oak', size=.55, grain='x', vary=.04, grime=.2)
    box((0, .05, -.03), (W, .10, D - .10), black(.8), .002); box((0, .485, -.012), (W, .77, D - .05), c, .003); z = D / 2 - .037
    def front(y, h):
        prism(rrect(W - .012, h, .004, (0, y)), .020, c, at=z + .010, r=.0025, holes=[rrect(W - .13, h - .11, .003, (0, y))]); box((0, y, z + .004), (W - .12, h - .10, .008), c, .001, 1)
    front(.405, .60); front(.785, .145)
    for y in (.665, .785): tube([(-.10, y, z + .018), (-.10, y, z + .048), (.10, y, z + .048), (.10, y, z + .018)], .0065, blk, 8, smooth=False)
    box((0, H - .02, .002), (W, .04, D), top, .006, 3); finish(512)

def bar_cart():
    raw('bar_cart'); hero_bottles([(-.24, .0), (-.15, -.06), (-.06, .02), (.04, -.05)], .665, 4); hero_bottles([(-.2, .02), (-.08, -.03), (.16, .02)], .155, 9)
    for x, z in ((.16, .05), (.24, -.02), (.20, .11)): wineglass((x, .665, z), .7)
    finish(512)
def wineglass(c, k=1., liquid=None):
    g = glass('goblet', '#e6f0f2', .32, .03); lathe([(0, 0), (.036 * k, 0), (.036 * k, .002), (.006 * k, .008), (.004 * k, .02), (.004 * k, .09 * k), (.02 * k, .105 * k), (.038 * k, .14 * k), (.038 * k, .17 * k), (.032 * k, .205 * k), (.0308 * k, .205 * k), (.0365 * k, .17 * k), (.0365 * k, .14 * k), (.018 * k, .108 * k), (0, .10 * k)], g, c, 32)
    if liquid: lathe([(0, .103 * k), (.017 * k, .110 * k), (.0355 * k, .14 * k), (.0362 * k, .155 * k), (0, .155 * k)], mat('liq' + liquid, liquid, .08, 0, vary=0), c, 32)
BOTTLES = {'wine': [(0, 0), (.036, 0), (.038, .004), (.038, .19), (.032, .215), (.015, .24), (.0135, .30), (.0155, .30), (.0155, .315), (0, .315)], 'spirit': [(0, 0), (.040, 0), (.043, .005), (.043, .16), (.038, .185), (.016, .20), (.015, .245), (.019, .245), (.019, .275), (0, .275)],
           'square': [(0, 0), (.045, 0), (.047, .006), (.047, .14), (.040, .165), (.018, .18), (.017, .215), (.021, .215), (.021, .25), (0, .25)], 'beer': [(0, 0), (.028, 0), (.030, .004), (.030, .125), (.026, .15), (.0135, .18), (.0125, .222), (.0148, .222), (.0148, .232), (0, .232)]}
def bottle(kind, c, col, label=None, cap='#2a2320', k=1., n=22):
    pr = BOTTLES[kind]; body = [p for p in pr]; top = pr[-3][1] if kind != 'beer' else .222
    lathe([(r * k, y * k) for r, y in body if y <= top] , mat('bt' + col, col, .08, 0, vary=.02), c, n, 30); lathe([(r * k * 1.02, y * k) for r, y in body if y >= top - .001], plastic('cap' + cap, cap, .35), c, n, 30)
    if label:
        r = pr[2][0] * k * 1.012; h = pr[3][1] * k; lathe([(r, h * .28), (r, h * .78)], plastic('lb' + label, label, .7), c, n); lathe([(r * 1.004, h * .42), (r * 1.004, h * .62)], plastic('lb2' + label, '#b3261e' if label != '#b3261e' else '#f3ead2', .6), c, n)
def hero_bottles(spots, y, seed=0):
    r = random.Random(seed); K = [('wine', '#1f3a22', '#efe6cf', '#7a1420'), ('spirit', '#dfe8ea', '#b3261e', '#c9a24a'), ('spirit', '#9a5a1c', '#efe6cf', '#2a2320'), ('square', '#7a3d12', '#1b1c1f', '#c9a24a'), ('wine', '#3a1018', '#d9c08a', '#2a2320'), ('square', '#cfe3d8', '#2f6f4f', '#dfe3e6'), ('spirit', '#2f6fa8', '#f4f1ea', '#dfe3e6'), ('beer', '#4a240d', '#f6c72b', '#c9a24a')]
    for x, z in spots: kd, col, lb, cp = r.choice(K); bottle(kd, (x, y, z), col, lb, cp, r.uniform(.92, 1.08))

def corkboard():
    raw('corkboard'); cork = [('art', 0)]
    items = [(-.33, .42, .13, .17, -4, 'VISA', '#f7f5ef'), (-.13, .44, .15, .11, 3, 'LMIA?', '#f6e58a'), (.10, .43, .13, .17, 5, 'IELTS', '#f7f5ef'), (.33, .42, .14, .11, -6, 'WHO IS LINDA', '#f4b6c2'), (-.30, .17, .15, .11, 5, 'RENT $$$', '#bfe3c0'), (-.05, .18, .12, .16, -3, 'PROOF OF PROOF', '#f7f5ef'), (.20, .17, .13, .13, 8, 'form 5257-B', '#f7f5ef'), (.37, .18, .09, .12, -4, 'mamá', '#cfe0ee')]
    for x, y, w, h, a, s, c in items: turn(card((x, y, .013), w, h, picture('n' + s, paint_note(s, c, w, h), .8)), (0, 0, a), (x, y, 0)); sphere((x, y + h * .40, .017), .007, plastic('pin' + s[0], '#c8202f', .2), n=12, k=8)
    ps = [(i[0], i[1] + i[3] * .40, .020) for i in items]; st = mat('string', '#c8202f', .8)
    for a, b in ((0, 1), (1, 5), (5, 2), (2, 3), (3, 6), (6, 0), (4, 5), (1, 3), (6, 7)): tube([ps[a], ps[b]], .0016, st, 4, smooth=False)
    finish(128)
def paint_note(s, bg, w, h):
    W, H = int(w * 1400), int(h * 1400); im, d = canvas('nt', W, H, bg); k = 60
    while d.textlength(s, font=font('caveat-700', k)) > W * .9: k -= 2
    ctext(d, W / 2, H * .30, s, font('caveat-700', k), '#1d2a55'); r = random.Random(s)
    for i in range(int(H * .5 / 14)): d.line((W * .1, H * .48 + i * 14, W * (.4 + r.random() * .5), H * .48 + i * 14), '#8a8678', 3)
    return put(im, 'note_' + ''.join(ch for ch in s if ch.isalnum()))

def phone():
    raw('side_table'); y = .757; r = mat('phone_red', '#b3261e', .15, 0, grime=.4); dk = black(.35)
    b = prism([(-.085, 0), (.095, 0), (.090, .02), (.035, .085), (-.055, .095), (-.085, .06)], .20, r, 'zy', 0, .014, 3); move(b, (0, y, 0))
    lathe([(0, 0), (.062, 0), (.066, .004), (.066, .010), (0, .012)], plastic('dial', '#f1ede2', .3), (0, 0, 0), 40); d_ = bpy.context.scene.collection.objects[-1]; hs = [d_]
    for i in range(10): a = math.radians(60 + i * 28); hs.append(cyl((.046 * math.cos(a), .0125, .046 * math.sin(a)), .0085, .003, dk, n=14))
    hs.append(cyl((0, .014, 0), .022, .005, chrome(), n=24)); turn(hs, (40, 0, 0)); move(hs, (0, y + .058, .058))
    for x in (-.055, .055): box((x, y + .105, -.025), (.02, .035, .05), r, .006)
    tube([(-.095, y + .125, -.025), (-.05, y + .142, -.025), (.05, y + .142, -.025), (.095, y + .125, -.025)], .0135, r, 12); [lathe([(0, 0), (.026, 0), (.030, .008), (.026, .028), (0, .034)], r, (x, y + .098, -.025), 24) for x in (-.105, .105)]
    tube([(-.10, y + .10, -.02)] + [(-.135 + .006 * math.cos(i * 1.6), y + .10 - i * .0035, -.03 + .006 * math.sin(i * 1.6) + i * .0012) for i in range(28)] + [(-.09, y + .012, .0)], .0028, dk, 5, res=2); finish(512)

def book():
    cov = mat('cover', '#7a1f2b', .55, 0, tex='fabric_leather', size=.3, mix=.5, grime=.3); pg = mat('pages', '#f1e8d2', .85, 0, vary=.02); W, D = .085, .13
    def leafs(s_): return grid(1, 1, 14, 2, lambda u, v: (s_ * u * (W - .004), .006 + .016 * math.sin(math.pi * min(1, u * 1.15 + .02)) ** .7 * (1 - u * .35), (v - .5) * 2 * (D - .005)), None)
    for s_ in (-1, 1):
        box((s_ * W / 2, .002, 0), (W, .004, D * 2), cov, .0015, 1); o = leafs(s_); o.data.materials.clear(); o.data.materials.append(picture('text' + str(s_), paint_page(s_), .85)); 
        for l in o.data.uv_layers[0].data: l.uv = ((l.uv[0] if s_ > 0 else 1 - l.uv[0]), 1 - l.uv[1])
        if s_ < 0:
            bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
        box((s_ * (W - .004) / 2, .0065, 0), (W - .006, .006, D * 2 - .012), pg, .001, 1)
    for o in bpy.context.scene.collection.objects:
        if o.data.materials and o.data.materials[0].name.startswith('text1'): pass
    finish(128)
def paint_page(s_):
    im, d = canvas('pg', 256, 390, '#f4ecd8'); r = random.Random(s_)
    for i in range(20): d.rectangle((28, 44 + i * 16, 28 + (r.randint(150, 200) if i % 6 != 5 else 90), 47 + i * 16), fill='#7d7565')
    ctext(d, 128, 26, 'CAPÍTULO 7' if s_ > 0 else 'winter, again', font('playfair-display-400', 16), '#4a4438'); return put(im, 'page' + str(s_))

def handheld(obs):
    """Stood up facing the camera → turned to the person who holds it, screen up at 45 degrees."""
    turn(obs, (0, 180, 0)); turn(obs, (45, 0, 0))
def smartphone():
    W, H = .074, .152; case = mat('case', '#15171c', .35, 0); a = [prism(rrect(W, H, .011), .008, case, r=.002, seg=2)]
    a.append(card((0, 0, .0043), W - .005, H - .005, picture('chat', paint_chat(), .15, .55))); a.append(prism(rrect(.030, .034, .007, (.018, .052)), .0025, case, at=-.0052, r=.0008))
    for y in (.044, .060): a.append(cyl((.018, y, -.0068), .0055, .0014, black(.1), axis='z', n=16))
    handheld(a); finish(128)
def paint_chat():
    im, d = canvas('chat', 220, 456, '#e9dfd3'); d.rectangle((0, 0, 220, 52), fill='#0b6156'); d.ellipse((12, 12, 40, 40), fill='#d9b28a'); d.text((50, 26), 'Mamá', font=font('roboto-condensed-700', 24), fill='#ffffff', anchor='lm')
    y = 70
    for s_, mine in (('¿Ya comiste?', 0), ('Sí mamá', 1), ('¿QUÉ comiste?', 0), ('comida', 1), ('Abrígate', 0), ('Son 24 grados', 1), ('ABRÍGATE', 0)):
        f = font('roboto-condensed-400', 21); w = d.textlength(s_, font=f) + 22; x = 208 - w if mine else 12; d.rounded_rectangle((x, y, x + w, y + 36), 9, fill='#d6f5c3' if mine else '#ffffff'); d.text((x + 11, y + 18), s_, font=f, fill='#20242a', anchor='lm'); y += 50
    return put(im, 'chat')
def newspaper():
    W, H = .29, .37; pg = mat('newsprint', '#e8e3d6', .9, 0); a = []
    for k, side in ((-1, -1), (1, 1)):
        a.append(modify(prism([(-W / 2, -H / 2), (W / 2, -H / 2), (W / 2, H / 2), (-W / 2, H / 2)], .004, pg, at=k * .003, r=.0006, seg=1), 'TRIANGULATE'))
    a.append(card((0, 0, .0065), W - .004, H - .004, picture('front_page', paint_news(True), .9))); a.append(card((0, 0, -.0065), W - .004, H - .004, picture('back_page', paint_news(False), .9), '-z'))
    handheld(a); finish(128)
def paint_news(front):
    W, H = 440, 560; im, d = canvas('np', W, H, '#efe9da'); r = random.Random(3 + front); ink = '#26241f'
    if front:
        ctext(d, W / 2, 40, 'The Toronto Stair', font('playfair-display-700', 46), ink); d.line((16, 72, W - 16, 72), ink, 3); ctext(d, W / 2, 86, 'going up since 1892  ·  C$4.50 (was C$2)', font('playfair-display-400', 15), ink); d.line((16, 100, W - 16, 100), ink, 1)
        ctext(d, W / 2, 138, 'RENT UP 9%', font('oswald-700', 62), ink); ctext(d, W / 2, 186, 'Experts baffled. Landlords less so.', font('playfair-display-700', 21), ink); d.rectangle((16, 212, 268, 372), fill='#a9a596'); d.polygon([(30, 372), (30, 300), (70, 300), (70, 262), (110, 262), (110, 320), (150, 320), (150, 240), (158, 226), (166, 240), (166, 372)], fill='#4c4a43'); d.ellipse((196, 290, 246, 372), fill='#5d5a51')
        cols = ((282, 212, 6),); y0 = 392
    else:
        ctext(d, W / 2, 34, 'CROSSWORD', font('oswald-700', 34), ink); n = 11; k = 26; ox = (W - n * k) / 2
        for i in range(n):
            for j in range(n): d.rectangle((ox + i * k, 62 + j * k, ox + i * k + k, 62 + j * k + k), fill=ink if r.random() < .22 else '#fbf8ef', outline=ink)
        cols = (); y0 = 372
    def column(x, y, w, n):
        for i in range(n): d.rectangle((x, y + i * 11, x + (w if i % 7 != 6 else w * .5), y + i * 11 + 4), fill='#8b8678')
    if front: column(282, 214, 142, 14)
    for c in range(3): column(16 + c * 140, y0, 126, int((H - y0 - 14) / 11))
    return put(im, 'news' + str(int(front)))

MODELS += [hammock, treadmill, shrine, flag_colombia, flag_canada, poster_canada, poster_raccoon, canvas_, party_lights, milk_crates, boxes, raccoon, wardrobe, counter, bar_cart, corkboard, phone, book, smartphone, newspaper]
