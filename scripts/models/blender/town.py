"""The city: a café, a bar, a park and a street corner."""
from food import *

def wood(kind='walnut', grain='x', size=.8, c='#ffffff', r=.5, **k):
    tex = {'walnut': 'wall_walnut', 'oak': 'floor_oak', 'grey': 'timber_grey-oak'}[kind]; return mat(f'{kind}{grain}{c}', c, r, 0, tex=tex, size=size, grain=grain, bump=.25, **k)
def iron(c='#1f2124'): return mat('iron' + c, c, .55, .35, bump=.25, bscale=90, grime=.4)
def stone(name, c, tex='floor_terrazzo', size=.6, r=.35): return mat(name, c, r, 0, tex=tex, size=size)
def screen(name, im, emit=1.1): return picture(name, put(im, name), .3, emit=emit)
def paint(w, h, bg): im = Image.new('RGB', (w, h), bg); return im, ImageDraw.Draw(im)
def fit(d, s, f, size, width):
    while d.textlength(s, font=font(f, size)) > width: size = int(size * .94)
    return font(f, size)

def mini_donut(c, col, k=1., tilt=0, sprinkle=None):
    t = lambda a0, a1, r, y, m: lathe([(.024 * k + r * k * math.cos(math.radians(a)), y + r * k * .8 * math.sin(math.radians(a))) for a in [a0 + (a1 - a0) * i / 7 for i in range(8)]], m, n=14, smooth=80)
    parts = [t(0, 360, .015, .012 * k, mat('dough', '#d99a4e', .75, 0, bump=.5)), t(20, 160, .0158, .0125 * k, mat('gl' + col, col, .15, 0))]
    for p in parts: turn(p, (tilt, 0, 0)); move(p, c)

def cafe_counter():
    W, D, H = 2.0, .72, .92; dark = wood('walnut', 'y', .7, '#8a6a55'); trim = plastic('trim', '#26221f', .4); red = mat('timred', '#a6192e', .35, 0, vary=.02); x0 = .22
    box((0, .05, -.02), (W - .06, .10, D - .10), black(.8), .004); box((0, .49, -.03), (W, .78, D - .10), dark, .006)
    for i in range(27): box((-W / 2 + .05 + i * (W - .1) / 26, .30, D / 2 - .072), (.034, .38, .018), dark, .004)
    prism(rrect(W - .02, .30, .012, (0, .68)), .022, red, at=D / 2 - .066, r=.004); im = tims_label(1536, 230); im, d = paint(1536, 230, '#a6192e'); ctext(d, 768, 108, 'Tim Hortons', font('kaushan-script-400', 176), '#fbf6ec')
    card((0, .68, D / 2 - .0540), W - .06, .29, picture('timsign', put(im, 'timsign'), .4))
    top = mat('quartz', '#ece8e0', .2, 0, speck=.35, vary=.02); box((.60, H + .02, 0), (.80, .04, D), top, .008, 3)
    # the glass case: three shelves of coping mechanisms
    cx, cw = -.39, 1.18; g = glass('case', '#dfeef0', .16, .03); ch = plastic('casef', '#cfd2d4', .3)
    box((cx, H + .012, 0), (cw, .024, D - .02), ch, .004); box((cx, 1.262, -.06), (cw, .018, D - .14), ch, .004)
    for x in (cx - cw / 2 + .008, cx + cw / 2 - .008): box((x, 1.10, -.02), (.014, .33, D - .08), glass('caseside', '#dfeef0', .16, .03), .002)
    fr = grid(1, 1, 1, 10, lambda u, v: (cx + (u - .5) * (cw - .02), H + .03 + v * .32, D / 2 - .03 - .15 * v ** 2.2), g); box((cx, 1.10, -D / 2 + .05), (cw - .02, .32, .008), ch, .002)
    glow('caselight', '#fff1d6', 2.); box((cx, 1.248, -.05), (cw - .08, .008, .02), glow('caselight', '#fff1d6', 2.), .002)
    tray = plastic('traym', '#e9e5da', .5); C = ['#5a2d14', '#e8a33a', '#f2a6bd', '#f7f1e3', '#b8692a', '#7b3f1d']; q = random.Random(4)
    box((cx, 1.085, -.06), (cw - .05, .010, .30), glass('shelfg', '#dfeef0', .3), .002)
    for lv, (y, z0, rows) in enumerate(((H + .03, .20, 4), (1.092, .02, 2))):
        for t in range(3):
            tx = cx - .37 + t * .37; box((tx, y + .004, z0 - (rows - 1) * .038), (.33, .008, rows * .078), tray, .003)
            for r in range(rows):
                for i in range(4):
                    if lv == 0 and t == 1: continue
                    if q.random() < .1: continue
                    mini_donut((tx - .115 + i * .076, y + .008, z0 - r * .076), C[(t * 2 + lv + r // 2) % 6], 1., 0)
    for i in range(26): a = i * 2.4; r = .018 * math.sqrt(i % 13); sphere((cx + r * 2 * math.cos(a) * 1.3, H + .052 + .026 * (i // 13), .09 + r * 2 * math.sin(a)), .0165, mat(['timbit', 'timbitc', 'timbits'][i % 3], ['#d99a4e', '#6a3718', '#f1e6d2'][i % 3], .7, 0, bump=.5), n=10, k=6)
    im, d = paint(300, 90, '#fbf6ec'); ctext(d, 150, 30, 'TIMBITS', font('anton-400', 40), '#a6192e'); ctext(d, 150, 70, '(donut holes. they charge for the holes)', font('roboto-condensed-400', 17), '#4a3020'); card((cx, H + .058, .215), .15, .045, picture('timbits', put(im, 'timbits'), .6), tilt=-15)
    # till, card reader, tips, cups
    box((.42, H + .055, .02), (.16, .03, .15), black(.4), .008); box((.42, H + .12, .0), (.03, .12, .03), black(.4), .006); s = box((.42, H + .24, .03), (.31, .21, .022), black(.35), .008, 3); turn(s, (-16, 0, 0), (.42, H + .20, .03))
    im, d = paint(512, 340, '#10222b'); [d.rounded_rectangle((12 + (i % 4) * 124, 14 + (i // 4) * 84, 126 + (i % 4) * 124, 88 + (i // 4) * 84), 10, fill=['#c8402f', '#d9822b', '#3f7f8f', '#5d8f45'][(i * 3 + i // 4) % 4]) for i in range(12)]; d.rounded_rectangle((12, 272, 500, 330), 8, fill='#f4f1ea'); ctext(d, 256, 302, 'TOTAL $4.19 + 13% + guilt', font('roboto-condensed-700', 32), '#1b1c1f')
    turn(card((.42, H + .24, .0415), .285, .185, screen('till', im, .8), '-z'), (0, 0, 0)); b = card((.42, H + .24, .0425), .28, .18, plastic('tillback', '#2a2c30', .4)); turn([b], (-16, 0, 0), (.42, H + .20, .03))
    c = box((.70, H + .075, .20), (.075, .022, .13), black(.35), .006, 3); turn(c, (28, 0, 0), (.70, H + .06, .20)); box((.70, H + .05, .19), (.05, .03, .07), black(.5), .004)
    lathe([(0, 0), (.045, 0), (.05, .005), (.05, .10), (.040, .115), (.040, .125), (.044, .125)], glass('jar', '#dfeef0', .3), (.90, H + .04, .17), 24); lathe([(0, .004), (.044, .004), (.044, .035), (0, .04)], mat('coins', '#c9a24a', .3, .9, bump=2, bscale=120), (.90, H + .04, .17), 20)
    im, d = paint(200, 90, '#f7f1e3'); ctext(d, 100, 28, 'TIPS', font('permanent-marker-400', 34), '#1b1c1f'); ctext(d, 100, 66, '(for the raccoon)', font('permanent-marker-400', 18), '#a6192e'); label(.0508, .0508, .04, .09, 90, picture('tips', put(im, 'tips'), .8), 8); move(bpy.context.scene.collection.objects[-1], (.90, H + .04, .17))
    for i, (x, z, n) in enumerate(((.62, -.22, 5), (.73, -.22, 3), (.84, -.22, 6))):
        for j in range(n): lathe([(.0415, .0), (.030, .085), (.029, .086), (0, .086)], mat('cupred', '#a6192e', .5, 0, vary=.02), (x, H + .04 + j * .014, z), 20)
    finish(1024)

def menu_board():
    fr = plastic('mframe', '#2a2320', .4); box((0, .40, -.008), (1.5, .80, .034), fr, .008, 3); red = '#a6192e'
    P = [('COFFEE', [('Double-Double', '1.89'), ('Triple-Triple', '1.99'), ('Quadruple bypass', '2.09'), ('Black, like winter', '1.79'), ('Tea (why)', '1.89')]), ('FOOD', [('Donut', '1.59'), ('Emotional donut', '3.00'), ('Timbits (10)', '3.49'), ('Bagel, toasted-ish', '2.29'), ('Soup of the day', 'SAD')]), ('COMBOS', [('The Newcomer', '6.99'), ('coffee + donut + form', ''), ('The Permanent Resident', '9.99'), ('same, but relaxed', ''), ('Regret (large)', 'FREE')])]
    for i, (t, rows) in enumerate(P):
        im, d = paint(480, 720, '#f7efe0'); d.rectangle((0, 0, 480, 116), fill=red); ctext(d, 240, 60, t, font('bebas-neue-400', 92), '#fbf6ec')
        for j, (a, p) in enumerate(rows): y = 190 + j * 108; d.text((26, y), a, font=fit(d, a, 'oswald-400', 46, 330), fill='#3a2219', anchor='lm'); d.text((454, y), p, font=font('oswald-700', 46), fill=red, anchor='rm'); d.line((26, y + 50, 454, y + 50), fill='#e0d2b8', width=3)
        card((-.49 + i * .49, .40, .0105), .465, .72, screen('menu%d' % i, im, .22))
    finish(256)

def bar_stuff(x, y, z): pass
def bar_counter():
    W, D, H = 3.0, .70, 1.06; w = wood('walnut', 'y', .8, '#7d5a48'); tw = wood('walnut', 'x', 1., '#9a6a4c', .25); br = mat('brass', '#c9a045', .22, 1, brushed=.1, wear=('#e8cf8a', .3, .2, 1))
    box((0, .06, -.03), (W - .1, .12, D - .16), black(.8), .004); box((0, .56, -.03), (W - .06, .92, D - .16), w, .006)
    for i in range(5):  # panels
        x = -1.16 + i * .58; prism(rrect(.50, .66, .006, (x, .56)), .03, w, at=.255, r=.008, holes=[rrect(.38, .54, .004, (x, .56))]); box((x, .56, .244), (.38, .54, .016), wood('walnut', 'x', .6, '#8d6650'), .004)
    box((0, 1.0, -.01), (W, .05, D - .04), w, .012, 3); o = box((0, H, 0), (W, .055, D), tw, .018, 4); tube([(-1.42, .20, .36), (1.42, .20, .36)], .017, br, 14, smooth=False)
    for x in (-1.3, -.45, .45, 1.3): tube([(x, .20, .36), (x, .20, .26)], .009, br, 8, smooth=False); lathe([(0, 0), (.022, 0), (.022, .006), (0, .006)], br, (x, .20, .25), 16, axis='z')
    y = H + .0275
    # beer tower: three taps, two of them honest
    lathe([(0, 0), (.055, 0), (.058, .006), (.035, .02), (.028, .05), (.028, .25), (0, .26)], chrome(), (-.55, y, -.05), 28); tube([(-.75, y + .27, -.05), (-.35, y + .27, -.05)], .034, chrome(), 18, smooth=False)
    for i, (x, c, s) in enumerate(((-.69, '#1f3f7a', 'MOOSE'), (-.55, '#b3261e', 'LEAF'), (-.41, '#2f6f4f', 'SAD IPA'))):
        tube([(x, y + .27, -.02), (x, y + .265, .035), (x, y + .235, .045)], .010, chrome(), 8); h = box((x, y + .37, -.02), (.034, .13, .022), plastic('tap' + c, c, .3), .009, 3, taper=(1.35, 1.1)); im, d = paint(64, 200, c); t = Image.new('RGBA', (200, 64), (0, 0, 0, 0)); ImageDraw.Draw(t).text((100, 32), s, font=font('anton-400', 38), fill='#fbf6ec', anchor='mm'); t = t.rotate(90, expand=True); im.paste(t, (0, 0), t); card((x, y + .37, -.0065), .028, .10, picture('tapl%d' % i, put(im, 'tapl%d' % i), .4))
    box((-.55, y + .006, .10), (.46, .012, .13), steel('drip', '#a9adb2', .35, .2), .004); box((-.55, y + .0125, .10), (.42, .002, .10), black(.6), .001)
    m = mat('barmat', '#5a1420', .95, 0, bump=.8, bscale=120); box((.55, y + .004, .12), (.62, .008, .20), m, .003)
    for i, (x, z, l) in enumerate(((.36, .10, '#d9901a'), (.47, .14, None), (.60, .09, '#7a1420'), (.74, .13, None))): wineglass((x, y + .008, z), .92, l) if i > 1 else lathe([(0, 0), (.026, 0), (.0275, .004), (.0365, .145), (.0350, .145), (.0262, .008), (0, .008)], glass('pint', '#e9f0f0', .25, .03), (x, y + .008, z), 24)
    lathe([(0, .0085), (.0258, .0085), (.0330, .11), (0, .11)], mat('lager', '#d9901a', .06, 0), (.36, y + .008, .10), 22); lathe([(0, .11), (.0332, .11), (.035, .14), (.02, .147), (0, .148)], mat('foam', '#fbf4e2', .85, 0, bump=1.), (.36, y + .008, .10), 22)
    hero_bottles([(1.05, -.12), (1.15, -.16), (1.24, -.10), (-1.25, -.14), (-1.15, -.10)], y, 5)
    b = raw('bowl_scan'); scale(b, .55); move(b, (.98, y, .14)); q = random.Random(2); [sphere((.98 + q.uniform(-.03, .03), y + .045 + q.uniform(0, .012), .14 + q.uniform(-.03, .03)), .017, mat('limes', '#6fa52e', .35, 0, bump=.4, bscale=120), (1.2, 1, 1), 14, 8) for _ in range(7)]
    im, d = paint(400, 260, '#17181b'); ctext(d, 200, 60, 'GUARO 2×1', font('permanent-marker-400', 58), '#ffd23f'); ctext(d, 200, 130, 'every day is a tusa', font('caveat-700', 44), '#f7f1e3'); ctext(d, 200, 200, 'NO FIADO (no credit, parce)', font('roboto-condensed-700', 29), '#ff7a5c'); p = card((1.18, y + .10, .16), .25, .165, picture('guarosign', put(im, 'guarosign'), .6), tilt=12); s = box((1.18, y + .098, .148), (.265, .18, .012), wood('oak', 'x', .4), .004); turn(s, (-12, 0, 0), (1.18, y + .10, .155)); finish(1024)

def bar_shelf():
    w = wood('walnut', 'y', .8, '#6d4c3d'); wx = wood('walnut', 'x', .8, '#7d5a48')
    box((0, 1.0, -.185), (1.96, 1.96, .02), w, .003); [box((x, 1.0, -.02), (.035, 2.0, .36), w, .005) for x in (-.982, 0, .982)]; box((0, 1.985, -.02), (2.0, .03, .40), wx, .006); box((0, .04, -.02), (2., .08, .38), black(.7), .004)
    m = mat('mirrorg', '#cfd8dc', .06, 1, vary=.01); [box((x, 1.42, -.172), (.90, 1.02, .004), m, .001) for x in (-.49, .49)]
    for x in (-.49, .49): prism(rrect(.90, .70, .006, (x, .46)), .02, w, at=.165, r=.006, holes=[rrect(.74, .54, .004, (x, .46))]); box((x, .46, .160), (.74, .54, .012), wx, .003); sphere((x + (.38 if x < 0 else -.38), .46, .185), .013, mat('brass', '#c9a045', .22, 1), n=14, k=8)
    s = glow('strip', '#ffb066', 2.2); q = 0
    for y in (.86, 1.20, 1.54):
        box((0, y, -.03), (1.93, .024, .32), wx, .004); box((0, y - .014, .115), (1.90, .006, .012), s, .001)
        for x in (-.49, .49): hero_bottles([(x - .38 + i * .107, -.06 + (.05 if i % 2 else -.03)) for i in range(8)], y + .012, q); q += 1
    im, d = paint(900, 150, '#241611'); ctext(d, 450, 74, 'el que toma, no llega', font('pacifico-400', 84), '#ffc46b'); card((0, 1.90, .172), 1.0, .115, picture('motto', put(im, 'motto'), .6, emit=.3)); box((0, 1.90, .16), (1.04, .14, .02), wx, .004); finish(768)

def dance_floor():
    ch = steel('edge', '#8f959b', .3, .2); box((0, .010, 0), (3.0, .020, 3.0), black(.5), .003); q = random.Random(7); C = ['#ff3d81', '#7b4dff', '#25c5ff', '#ffb52e', '#38e08b', '#ff5a3c']
    for i in range(6):
        for j in range(6):
            c = C[(i * 2 + j * 3 + (i * j) % 3) % 6]; x, z = -1.225 + i * .49, -1.225 + j * .49; box((x, .024, z), (.455, .020, .455), glow('tile' + c, c, .42, '#15131c'), .006, 3); box((x, .0345, z), (.34, .001, .34), glow('tileh' + c, c, .80, '#15131c'), .0004, 1)
    for x in (-1.485, 1.485): box((x, .020, 0), (.03, .036, 3.0), ch, .006); box((0, .020, x), (3.0, .036, .03), ch, .006)
    finish(128)

def deck(x, y, z, name):
    box((x, y + .03, z), (.36, .06, .40), black(.35), .008, 3); node(name, (x, y + .062, z + .02)); lathe([(0, .012), (.12, .012), (.128, .008), (.130, 0), (0, 0)], steel('platter', '#3a3d42', .3, .1), (x, y + .062, z + .02), 48); lathe([(0, .0145), (.112, .0145), (.115, .012)], mat('vinyl', '#0e0e10', .25, 0, bump=.4, bscale=20), (x, y + .062, z + .02), 48)
    im, d = paint(128, 128, '#ffb52e'); ctext(d, 64, 40, 'CUMBIA', font('anton-400', 26), '#1b1c1f'); ctext(d, 64, 88, 'VOL. 47', font('anton-400', 20), '#b3261e'); card((x, y + .0772, z + .02), .066, .066, picture('lbl', put(im, 'lbl'), .6), 'y'); node('body')
    tube([(x + .15, y + .08, z - .14), (x + .155, y + .085, z + .02), (x + .09, y + .082, z + .07)], .005, chrome(), 8); cyl((x + .15, y + .072, z - .14), .020, .03, chrome(), n=20); [box((x - .14 + i * .035, y + .064, z + .172), (.026, .008, .018), glow('pad%d' % i, ['#38e08b', '#ffb52e', '#ff3d81'][i], 1.), .002) for i in range(3)]
def dj_booth():
    W, D, H = 1.5, .62, .98; b = black(.45)
    [box((x, H / 2, -.03), (.03, H, D), b, .005) for x in (-W / 2 + .015, W / 2 - .015)]; box((0, H - .015, -.03), (W, .03, D), b, .006); box((0, .05, -.03), (W, .03, D), b, .004)
    im, d = paint(1024, 640, '#0c0d12'); q = random.Random(3)
    for i in range(32): h = int(90 + 420 * abs(math.sin(i * .55)) * q.uniform(.6, 1)); [d.rectangle((i * 32 + 4, 640 - k * 24 - 20, i * 32 + 28, 640 - k * 24 - 4), fill=['#25c5ff', '#7b4dff', '#ff3d81'][min(2, k * 3 // 22)]) for k in range(h // 24)]
    ctext(d, 512, 130, 'DJ RACUNCHO', font('bebas-neue-400', 200), '#fdf7e8'); card((0, H / 2 + .02, .2805), W - .08, .88, screen('ledwall', im, 1.2)); box((0, H / 2 + .02, .265), (W - .05, .92, .028), b, .006)
    y = H; deck(-.50, y, -.03, 'deck_left'); deck(.50, y, -.03, 'deck_right'); box((0, y + .035, -.03), (.32, .07, .40), plastic('mixer', '#2a2c30', .35), .008, 3)
    for i in range(4):
        for j in range(3): cyl((-.105 + i * .07, y + .078, -.16 + j * .055), .011, .018, plastic('knob', '#d9dbde', .3) if j else plastic('knobr', '#ff5a3c', .3), n=14)
        box((-.105 + i * .07, y + .071, .07), (.006, .003, .10), black(.7), .001); box((-.105 + i * .07, y + .079, .05 + .02 * (i % 3)), (.022, .014, .012), plastic('knob', '#d9dbde', .3), .003)
    lp = raw('laptop_scan'); scale(lp, .85); turn(lp, (0, 180, 0)); move(lp, (0, y + .19, -.22)); box((0, y + .18, -.22), (.30, .012, .22), steel('stand', '#8f959b', .35), .004); [tube([(x, y + .18, -.22), (x, y, -.26)], .007, steel('stand', '#8f959b', .35), 8, smooth=False) for x in (-.13, .13)]
    hp = plastic('hp', '#1b1c1f', .4); tube([(.24, y + .10, .12), (.25, y + .20, .11), (.33, y + .20, .11), (.34, y + .10, .12)], .010, hp, 10); [lathe([(0, 0), (.032, 0), (.036, .008), (.034, .022), (0, .024)], hp, (x, y + .085, .115), 20, axis='x') for x in (.225, .335)]
    paper_cup((-.24, y, .14), .9); finish(768)

def neon_rumba():
    back = glass('acryl', '#20141c', .5, .1); prism(rrect(1.6, .70, .05, (0, .35)), .012, mat('nback', '#1d1218', .4, 0), at=-.022, r=.004)
    for x in (-.74, .74):
        for y in (.06, .64): cyl((x, y, -.01), .012, .02, chrome(), 'z', n=16)
    def neon(s, c, size, col, name, f, r=.0062):
        cu = bpy.data.curves.new('x', 'FONT'); cu.body = s; cu.font = bpy.data.fonts.load(os.path.join(FONTS, f + '.ttf'), check_existing=True); cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.fill_mode = 'NONE'; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.resolution_u = 4
        ob = bpy.data.objects.new('x', cu); bpy.context.scene.collection.objects.link(ob); me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob); me.transform(Matrix.Translation(V(c)) @ Matrix.Rotation(math.pi / 2, 4, 'X')); from kit import _add; shade(_add(me, glow(name, col, 3.2)), 80)
    neon('La Rumba', (0.02, .42, .006), .44, '#ff4fa0', 'neonp', 'pacifico-400'); neon('salsa · aguardiente · regret', (0, .125, .004), .085, '#4fe3ff', 'neonb', 'yellowtail-400', .0035)
    tube([(-.70, .20, .004), (-.30, .185, .004), (.30, .185, .004), (.70, .20, .004)], .0055, glow('neony', '#ffd23f', 3.), 8); finish(128)

def park_bench():
    w = wood('oak', 'x', .9, '#c79a6b', .6, grime=.4, wear=('#e2c39a', .35)); ir = iron()
    for x in (-.62, .62):
        prism([(-.30, 0), (-.26, 0), (-.20, .20), (-.12, .38), (.22, .39), (.26, .20), (.30, 0), (.34, 0), (.30, .22), (.27, .425), (-.14, .415), (-.26, .92), (-.30, .915), (-.20, .42), (-.24, .22)], .045, ir, 'zy', at=x, r=.006); tube([(x, .40, .24), (x, .60, .27), (x, .645, .16), (x, .64, -.06), (x, .62, -.17)], .015, ir, 10)
        for z in (-.27, .32): box((x, .008, z), (.07, .016, .10), ir, .004)
    for i in range(5): box((0, .435, -.10 + i * .083), (1.5, .032, .070), w, .008, 3)
    for i in range(4): s = box((0, .55 + i * .098, -.165 - i * .024), (1.5, .080, .030), w, .008, 3); turn(s, (-13, 0, 0), (0, .55 + i * .098, -.165 - i * .024))
    im, d = paint(420, 130, '#b8954f'); d.rectangle((6, 6, 413, 123), outline='#6d5320', width=4); ctext(d, 210, 38, 'IN LOVING MEMORY OF', font('playfair-display-700', 26), '#3a2a0c'); ctext(d, 210, 78, 'AFFORDABLE RENT', font('playfair-display-700', 38), '#3a2a0c'); ctext(d, 210, 110, '1974 – 2015', font('playfair-display-400', 20), '#3a2a0c')
    p = card((0, .746, -.186), .21, .065, picture('plaque', put(im, 'plaque'), .35), tilt=13); finish(512)

def umbrella(c, r, y, h, cols, n=8):
    x0, _, z0 = c
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        grid(1, 1, 6, 6, lambda u, v, a0=a0, a1=a1: (x0 + r * v * math.cos(a0 + (a1 - a0) * u) * (1 - .05 * math.sin(math.pi * u) * v), y + h * (1 - v ** 1.7) - .03 * v * math.sin(math.pi * u), z0 + r * v * math.sin(a0 + (a1 - a0) * u) * (1 - .05 * math.sin(math.pi * u) * v)), mat('umb' + cols[i % len(cols)], cols[i % len(cols)], .8, 0, tex='fabric_linen', size=.3, mix=.25, bump=.4), .004)
        grid(1, 1, 6, 1, lambda u, v, a0=a0, a1=a1: (x0 + r * math.cos(a0 + (a1 - a0) * u) * (1 - .05 * math.sin(math.pi * u)), y - .03 * math.sin(math.pi * u) - v * (.09 + .02 * math.sin(math.pi * u)), z0 + r * math.sin(a0 + (a1 - a0) * u) * (1 - .05 * math.sin(math.pi * u))), mat('umb' + cols[i % len(cols)], cols[i % len(cols)], .8, 0, tex='fabric_linen', size=.3, mix=.25, bump=.4), .004)
        tube([(x0, y + h, z0), (x0 + r * .55 * math.cos(a0), y + h * .62, z0 + r * .55 * math.sin(a0)), (x0 + r * math.cos(a0), y, z0 + r * math.sin(a0))], .004, steel('rib', '#b9bdc1', .4), 6)
def hotdog_cart():
    st = steel('cart', '#c9cdd0', .3, .2); W, D = 1.12, .62; y0, y1 = .34, .90; red = mat('cartred', '#c8202f', .35, 0, grime=.3)
    box((0, (y0 + y1) / 2, 0), (W, y1 - y0, D), st, .012, 3); box((0, y1 + .012, 0), (W + .08, .024, D + .08), st, .008, 3); prism(rrect(W - .06, .38, .02, (0, .62)), .012, red, at=D / 2 + .004, r=.004)
    im, d = paint(1000, 360, '#c8202f'); ctext(d, 500, 130, 'STREET MEAT', font('bebas-neue-400', 220), '#fdf3d8'); ctext(d, 500, 275, 'legally a sausage', font('permanent-marker-400', 74), '#ffd23f'); card((0, .62, D / 2 + .0108), W - .12, .345, picture('cartsign', put(im, 'cartsign'), .4))
    for x in (-.40, .40): lathe([(0, -.02), (.05, -.02), (.05, .02), (0, .02)], chrome(), (x, .20, .20), 20, axis='x'); lathe([(.165, -.022), (.195, -.022), (.20, -.012), (.20, .012), (.195, .022), (.165, .022), (.165, -.022)], rubber(), (x * 1.02, .20, .20), 40, axis='x'); [tube([(x * 1.02, .20 + .17 * math.sin(a), .20 + .17 * math.cos(a)), (x * 1.02, .20 - .17 * math.sin(a), .20 - .17 * math.cos(a))], .006, chrome(), 6, smooth=False) for a in (0, .785, 1.571, 2.356)]
    tube([(-.42, .20, .20), (.42, .20, .20)], .014, st, 10, smooth=False); [tube([(x, .34, -.20), (x, .0, -.24)], .016, st, 10, smooth=False) for x in (-.40, .40)]; [lathe([(0, 0), (.03, 0), (.03, .02), (0, .02)], rubber(), (x, 0, -.24), 16) for x in (-.40, .40)]
    tube([(-.56, .80, -.22), (-.70, .84, -.22), (-.70, .84, .22), (-.56, .80, .22)], .013, st, 10)
    # roller grill with today's suspects
    y = y1 + .024; box((-.22, y + .03, .02), (.56, .06, .42), st, .008); [cyl((-.22, y + .070, -.13 + i * .043), .014, .52, chrome(), 'x', b=.002, n=16) for i in range(8)]
    for i in range(6): tube([(-.36 + (i % 2) * .22, y + .098, -.108 + (i // 2) * .086), (-.28 + (i % 2) * .22, y + .099, -.108 + (i // 2) * .086), (-.20 + (i % 2) * .22, y + .098, -.108 + (i // 2) * .086)], .0135, mat('wiener', '#a8421f', .22, 0, stain=('#5a1a0a', .7, 50)), 10, taper=[.75, 1, .75])
    node('lid', (-.22, y + .06, -.20)); g = grid(1, 1, 1, 12, lambda u, v: (-.22 + (u - .5) * .58, y + .06 + .19 * math.sin(math.pi * v), .02 + .22 * math.cos(math.pi * v)), st, .006)
    for s in (-1, 1): prism([(.22 * math.cos(math.radians(a)) + .02, .19 * math.sin(math.radians(a)) + y + .06) for a in range(0, 181, 15)], .006, st, 'zy', at=-.22 + s * .29, r=.001)
    tube([(-.32, y + .17, .215), (-.32, y + .18, .25), (-.12, y + .18, .25), (-.12, y + .17, .215)], .008, black(.4), 8); node('body')
    for i, (c, x) in enumerate((('#f2bf1b', .16), ('#b0160f', .235), ('#5d8f45', .31), ('#f7f1e3', .385))): lathe([(0, 0), (.028, 0), (.030, .006), (.030, .13), (.022, .15), (.007, .16), (.004, .20), (0, .20)], plastic('sq' + c, c, .35), (x, y, .18), 20)
    b = raw('bowl_scan'); scale(b, .6); move(b, (.20, y, .02)); q = random.Random(1); [sphere((.20 + q.uniform(-.045, .045), y + .055 + q.uniform(0, .01), .02 + q.uniform(-.045, .045)), .008, mat('relish', '#7fae3a', .3, 0), n=8, k=5) for _ in range(26)]
    box((.42, y + .055, -.02), (.16, .11, .20), glass('bunbox', '#dfeef0', .3), .008); [sphere((.42, y + .025 + .034 * (i // 2), -.06 + .08 * (i % 2)), .03, mat('bun', '#d99b4c', .55, 0, bump=.3), (1.9, .7, .9), 16, 8) for i in range(4)]
    tube([(.0, y, -.27), (.0, 2.06, -.27)], .017, st, 12, smooth=False); umbrella((0, 0, -.04), .75, 1.80, .30, ['#c8202f', '#f7efdc']); sphere((0, 2.12, -.04), .018, red, n=14, k=8); tube([(0, 2.0, -.27), (0, 2.08, -.12), (0, 2.10, -.04)], .012, st, 8)
    box((.30, .17, -.02), (.40, .24, .32), plastic('cooler', '#2f6fa8', .5, grime=.4), .02, 3); box((.30, .30, -.02), (.42, .04, .34), plastic('coolid', '#f1f0ec', .5), .012, 3); finish(1024)

def streetlamp():
    ir = iron('#20302a'); lathe([(0, 0), (.17, 0), (.175, .02), (.165, .05), (.12, .08), (.115, .22), (.085, .26), (.075, .36), (.055, .42), (.045, .60), (.040, 1.4), (.034, 2.18), (.045, 2.20), (.045, 2.23), (.030, 2.25), (.036, 2.30), (.070, 2.34), (.075, 2.36), (0, 2.36)], ir, n=32)
    for i in range(8): a = i * math.pi / 4; tube([(.114 * math.cos(a), .08, .114 * math.sin(a)), (.110 * math.cos(a), .22, .110 * math.sin(a))], .010, ir, 6, smooth=False)
    lathe([(.066, 2.36), (.115, 2.43), (.125, 2.50), (.110, 2.60), (.070, 2.68), (.035, 2.70)], mat('globe', '#fff0cf', .35, 0, kind='glow', emit=1.5), n=32); lathe([(.050, 2.68), (.055, 2.70), (.040, 2.73), (.014, 2.76), (.010, 2.80), (0, 2.82)], ir, n=24)
    tube([(-.18, 2.10, 0), (.18, 2.10, 0)], .010, ir, 8, smooth=False); [sphere((x, 2.10, 0), .016, ir, n=12, k=8) for x in (-.18, .18)]
    im, d = paint(260, 340, '#f4ecd6'); ctext(d, 130, 40, 'LOST', font('anton-400', 64), '#b3261e'); ctext(d, 130, 92, 'WORK-LIFE BALANCE', font('anton-400', 28), '#1b1c1f'); d.ellipse((80, 120, 180, 220), outline='#1b1c1f', width=5); d.arc((105, 175, 155, 215), 200, 340, fill='#1b1c1f', width=5); d.ellipse((108, 152, 118, 162), fill='#1b1c1f'); d.ellipse((142, 152, 152, 162), fill='#1b1c1f'); ctext(d, 130, 252, 'last seen: Bogotá', font('caveat-700', 32), '#1b1c1f'); [d.line((26 * i, 285, 26 * i, 340), fill='#8d8471', width=2) for i in range(1, 10)]
    label(.0470, .0445, 1.18, 1.42, 200, picture('lost', put(im, 'lost'), .85), 14); finish(512)

def pond():
    q = random.Random(11); rx, rz = 1.38, .93; edge = lambda a, k=1.: ((rx * k + .10 * math.sin(3 * a + 1) + .05 * math.sin(5 * a)) * math.cos(a), (rz * k + .08 * math.sin(2 * a + 2) + .04 * math.sin(7 * a)) * math.sin(a))
    im = Image.new('RGB', (512, 512)); px = im.load()
    for i in range(512):
        for j in range(512): r = min(1, math.hypot(i - 256, j - 256) / 256); n = .06 * math.sin(i * .09 + 2 * math.sin(j * .05)) + .05 * math.sin(j * .11 + 1.7 * math.sin(i * .06)); t = max(0, min(1, r ** 2.2 + n)); px[i, j] = tuple(int(a + (b - a) * t) for a, b in zip((22, 58, 66), (92, 122, 84)))
    N = 64; me = [edge(2 * math.pi * i / N) for i in range(N)]
    w = grid(1, 1, N, 10, lambda u, v: (edge(2 * math.pi * u)[0] * v, .022 + .003 * math.sin(v * 22 + u * 40), edge(2 * math.pi * u)[1] * v), mat('water', '#ffffff', .05, 0, kind='picture', image=put(im, 'water')))
    uv = w.data.uv_layers.active.data
    for l, u_ in zip(w.data.loops, uv): c = w.data.vertices[l.vertex_index].co; u_.uv = (.5 + c.x / 3.1, .5 - c.y / 2.2)
    S1 = [mat('rock%d' % i, c, .85, 0, tex='wall_stone', size=.5, mix=.6, bump=1.2, bscale=14, stain=('#5d6b44', .35, 9)) for i, c in enumerate(('#9a948a', '#857f77', '#b0a797'))]
    a = 0
    while a < 2 * math.pi - .05: s = q.uniform(.09, .17); x, z = edge(a, 1.02); o = sphere((0, 0, 0), s, S1[q.randrange(3)], (1.15, .62, .85), 14, 9); modify(o, 'DISPLACE', texture=clouds(.12), strength=.05); shade(o, 50); turn(o, (q.uniform(-10, 10), q.uniform(0, 360), 0)); move(o, (x, s * .28, z)); a += s * 1.75 / math.hypot(rx * math.sin(a), rz * math.cos(a))
    reed = mat('reed', '#6f8a3c', .7, 0, vary=.2); head = mat('cattail', '#6a4322', .95, 0, bump=1.)
    for cx, cz in ((-1.12, -.42), (1.05, .45), (.75, -.66)):
        for i in range(11): h = q.uniform(.35, .75); x, z = cx + q.uniform(-.13, .13), cz + q.uniform(-.10, .10); l = q.uniform(-.14, .14); tube([(x, .0, z), (x + l * .3, h * .6, z + .02), (x + l, h, z + l * .3)], .007, reed, 5, taper=[1, .8, .15]); (tube([(x + l * .85, h * .9, z + l * .25), (x + l * 1.03, h * 1.06, z + l * .32)], .014, head, 8) if i % 4 == 0 else None)
    pad = mat('pad', '#4e7d3a', .45, 0, vary=.15, bump=.4, bscale=20)
    for x, z, r, t in ((-.35, .30, .13, 40), (-.12, .42, .09, 190), (-.52, .12, .10, 290), (.42, -.30, .12, 120), (.60, -.18, .08, 10)): p = prism([(0, 0)] + [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in range(12, 349, 16)], .006, pad, 'xz', at=.032, r=.002); turn(p, (0, t, 0)); move(p, (x, 0, z))
    for x, z in ((-.35, .30), (.44, -.30)):
        for k in range(2):
            for i in range(7): o = sphere((0, 0, 0), .030 - .007 * k, mat('lily%d' % k, ['#f4b8cc', '#fbe3ec'][k], .5, 0), (.42, .22, 1), 8, 6); move(o, (0, 0, .024)); turn(o, (-28 - 30 * k, 360 / 7 * i + 25 * k, 0)); move(o, (x, .045, z))
        sphere((x, .058, z), .010, mat('lilyc', '#f5c63b', .6, 0), n=10, k=6)
    # the traditional urban shopping cart, half swallowed
    wire = steel('wire', '#aeb4b8', .4, 0); g = lambda u, v: (.10 + u * .55, .20 + .10 * u - v * .30, 0)
    for z in (-.02, .30):
        [tube([(.10, .27 - i * .055, z), (.62, .36 - i * .055, z + .01)], .0045, wire, 5, smooth=False) for i in range(6)]; [tube([(.10 + i * .065, .28 + i * .011, z), (.10 + i * .065, .0, z)], .0035, wire, 5, smooth=False) for i in range(9)]
    [tube([(.10 + i * .13, .28 + i * .023, -.02), (.10 + i * .13, .28 + i * .023, .30)], .0045, wire, 5, smooth=False) for i in range(5)]; [tube([(.62, .36 - i * .055, -.02), (.62, .36 - i * .055, .30)], .0045, wire, 5, smooth=False) for i in range(6)]; tube([(.70, .43, -.04), (.70, .43, .32)], .013, plastic('hand', '#c8202f', .4), 10, smooth=False); [tube([(.62, .36, z), (.70, .43, z)], .008, wire, 6, smooth=False) for z in (-.02, .30)]
    finish(768)

def bbq():
    e = mat('kettle', '#22252a', .22, 0, vary=.02, wear=('#6b6f75', .25)); ir = iron(); al = steel('ash', '#b9bdc1', .35, .1); cx = 0
    lathe([(0, .50), (.10, .505), (.20, .555), (.255, .63), (.272, .70), (.278, .712), (.270, .716), (.262, .706), (.245, .64), (.19, .575), (0, .53)], e, n=48); c = mat('coals', '#3a3431', .95, 0, bump=3, bscale=40, stain=('#ff5a1c', .55, 22)); o = lathe([(0, .645), (.236, .638)], c, n=36); glow('ember', '#ff6a20', 1.2); q = random.Random(4); [sphere((q.uniform(-.16, .16), .645, q.uniform(-.16, .16)), .024, glow('ember', '#ff6a20', 1.2) if i % 3 == 0 else c, (1, .6, 1), 8, 6) for i in range(26)]
    [tube([(-math.sqrt(max(0, .062 - z * z)), .702, z), (math.sqrt(max(0, .062 - z * z)), .702, z)], .0032, chrome(), 6, smooth=False) for z in [-.23 + i * .023 for i in range(21)]]; tube([(.255 * math.cos(i * .3927), .702, .255 * math.sin(i * .3927)) for i in range(16)], .005, chrome(), 8, closed=True)
    for i, z in enumerate((-.09, -.02, .05)): tube([(-.10, .722, z), (0, .724, z + .008), (.10, .722, z)], .0165, mat('chorizo', '#9c3517', .28, 0, stain=('#3a0f06', .7, 40)), 12, taper=[.8, 1, .8])
    lathe([(0, 0), (.045, 0), (.052, .006), (.045, .016), (0, .017)], mat('corn', '#e8bf5e', .8, 0, bump=.8, stain=('#7d3f12', .8, 30)), (.04, .706, .14), 24)
    node('lid', (0, .715, -.27)); lathe([(.274, .718), (.272, .74), (.245, .83), (.19, .90), (.10, .945), (0, .955)], e, n=48); tube([(-.055, .945, 0), (-.05, .985, 0), (.05, .985, 0), (.055, .945, 0)], .011, wood('oak', 'x', .3), 10); lathe([(0, 0), (.03, 0), (.03, .006), (0, .006)], al, (.12, .925, .06), 20); node('body')
    for a in (30, 150, 270): t = math.radians(a); tube([(.19 * math.cos(t), .57, .19 * math.sin(t)), (.27 * math.cos(t), .02 if a == 270 else .08, .27 * math.sin(t))], .012, al, 10, smooth=False)
    for a in (30, 150): t = math.radians(a); lathe([(0, -.018), (.075, -.018), (.08, -.01), (.08, .01), (.075, .018), (0, .018)], rubber(), (.275 * math.cos(t) + (.02 if a == 30 else -.02), .08, .27 * math.sin(t)), 28, axis='x')
    lathe([(0, .27), (.13, .27), (.15, .29), (.148, .295), (0, .28)], al, n=32); w = wood('oak', 'z', .5, '#c79a6b'); [box((.335 + i * .062, .70, 0), (.055, .018, .40), w, .004) for i in range(4)]; [tube([(.26, .66, z), (.55, .688, z)], .009, al, 8, smooth=False) for z in (-.14, .14)]
    tube([(.40, .712, -.12), (.43, .714, .10)], .006, al, 8); box((.435, .714, .13), (.055, .004, .07), al, .002); lathe([(0, 0), (.022, 0), (.024, .006), (.024, .08), (.012, .10), (.012, .115), (0, .115)], plastic('sauceb', '#7a1f12', .3), (.50, .709, .05), 16); finish(512)

def picnic_table():
    w = wood('grey', 'x', 1.1, '#d8c3a4', .7, grime=.35); wz = wood('grey', 'z', .8, '#c9b18f', .7)
    for i in range(6): box((0, .745, -.32 + i * .128), (1.75, .036, .118), w, .006, 3)
    for s in (-1, 1):
        for j in (0, 1): box((0, .435, s * (.56 + j * .13)), (1.75, .036, .118), w, .006, 3)
    for x in (-.62, .62):
        box((x, .705, 0), (.075, .05, .74), wz, .006); box((x, .395, 0), (.075, .05, 1.46), wz, .006)
        for s in (-1, 1): prism([(s * .24, .73), (s * .34, .73), (s * .66, 0), (s * .55, 0)] if s > 0 else [(s * .34, .73), (s * .24, .73), (s * .55, 0), (s * .66, 0)], .045, wood('grey', 'y', .8, '#c9b18f', .7), 'zy', at=x + .06 * (1 if x < 0 else -1), r=.005)
    [box((x, .770, z), (.012, .003, .012), black(.6), .002) for x in (-.62, .62) for z in (-.32, -.19, -.06, .06, .19, .32)]; im, d = paint(512, 200, '#000000')
    c = mat('carve', '#6b5135', .9, 0); text('JUAN ♥ PR CARD'.replace('♥', '+'), (0, 0, 0), .055, c, .002, 'permanent-marker-400', r=0); o = bpy.context.scene.collection.objects[-1]; turn(o, (-90, 0, 0)); turn(o, (0, 12, 0)); move(o, (.25, .7635, .17))
    p = raw('plate_scan'); scale(p, .7); move(p, (-.42, .763, .10)); tube([(-.46, .782, .09), (-.42, .784, .10), (-.38, .782, .105)], .011, mat('chorizo', '#9c3517', .28, 0), 8, taper=[.8, 1, .8]); finish(768)

def blue_bin():
    b = mat('binblue', '#1f5fae', .5, 0, grime=.55, wear=('#6f9bd1', .35)); W, D = .50, .40
    o = box((0, .42, 0), (W, .72, D), b, .03, 4, taper=(1.08, 1.05)); [box((x, .42, D / 2 + .004), (.05, .56, .02), b, .008) for x in (-.13, .13)]; prism(rrect(W * 1.12, D * 1.12, .04), .035, b, 'xz', at=.785, r=.01)
    lid = box((0, .815, -.015), (W * 1.12, .035, D * 1.02), b, .016, 3); turn(lid, (-9, 0, 0), (0, .80, -.2)); box((0, .835, .19), (.20, .03, .04), plastic('grip', '#9aa0a6', .5), .01)
    im, d = paint(300, 300, '#1f5fae'); [d.polygon([(150 + 95 * math.cos(math.radians(a - 90 + k)), 130 + 95 * math.sin(math.radians(a - 90 + k)) ) for k in (0, 60, 85, 25)], fill='#f4f1ea') for a in (0, 120, 240)]; ctext(d, 150, 262, 'BLUE BIN (WISHFUL)', font('roboto-condensed-700', 27), '#f4f1ea'); card((0, .47, D / 2 + .0165), .20, .20, picture('recy', put(im, 'recy'), .6))
    for x in (-.20, .20): lathe([(0, -.02), (.085, -.02), (.09, -.012), (.09, .012), (.085, .02), (0, .02)], rubber(), (x, .09, -.17), 28, axis='x')
    hero_bottles([(-.12, .10), (.02, .12), (.13, .08)], .70, 13); turn(box((.10, .86, .05), (.17, .12, .10), mat('card', '#b98a56', .8, 0, bump=.3), .004), (12, 25, 14), (.10, .86, .05)); lump((-.10, .84, -.02), .07, plastic('bagw', '#e9ecef', .3), (1.2, .7, 1), .04, .03); finish(512)

MODELS = [cafe_counter, menu_board, bar_counter, bar_shelf, dance_floor, dj_booth, neon_rumba, park_bench, hotdog_cart, streetlamp, pond, bbq, picnic_table, blue_bin]
