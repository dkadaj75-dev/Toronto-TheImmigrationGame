"""Gym, government office, college, library: places where people wait."""
from town import *

def scan(name, s=1., at=(0, 0, 0), yaw=0):
    o = raw(name); scale(o, s); turn(o, (0, yaw, 0)); return move(o, at)
def sign(name, w, h, lines, bg, at, face='z', emit=0, res=600, rough=.5, **k):
    """lines: (text, font, size as part of the height, colour, y 0..1)"""
    W = res; H = int(res * h / w); im, d = paint(W, H, bg)
    for s, f, size, c, y in lines: ctext(d, W / 2, H * y, s, fit(d, s, f, int(H * size), W * .92), c)
    return card(at, w, h, picture(name, put(im, name), rough, emit=emit), face, **k)
def screws(pts, m, r=.006, axis='z'): [cyl(p, r, .006, m, axis, n=10, b=.001) for p in pts]

def espresso_machine():
    ch = chrome(); st = steel('body', '#c9cdd1', .28, .15); red = plastic('ered', '#a6192e', .28); bl = black(.4); W, D = .74, .50
    for x in (-.32, .32):
        for z in (-.18, .16): lathe([(0, 0), (.022, 0), (.026, .012), (.016, .045), (0, .045)], ch, (x, 0, z), 20)
    box((0, .085, -.01), (W, .085, D), st, .02, 4); box((0, .132, .10), (.62, .012, .24), ch, .003)
    for i in range(15): box((-.28 + i * .04, .139, .10), (.010, .006, .22), bl, .001, 1)
    box((0, .28, -.13), (W, .32, .25), st, .03, 4); [prism(rrect(.42, .40, .06, (.0, .29)), .018, red, 'zy', at=s * .366, r=.006) for s in (-1, 1)]
    box((0, .455, .0), (W, .11, .45), st, .035, 5); box((0, .455, .216), (.70, .062, .02), red, .01, 3)
    sign('sello', .30, .046, [('TRAUMA 9000', 'oswald-700', .82, '#fbf6ec', .5)], '#a6192e', (0, .455, .2268))
    for i, x in enumerate((-.17, .17)):  # two groups, portafilters, cups
        lathe([(0, .40), (.045, .40), (.05, .385), (.05, .345), (.042, .335), (0, .335)], ch, (x, 0, .12), 28); lathe([(0, .335), (.040, .335), (.040, .305), (.03, .295), (0, .295)], ch, (x, 0, .12), 28)
        tube([(x, .315, .16), (x, .305, .23), (x, .298, .285)], .014, bl, 12); tube([(x - .012, .295, .12), (x - .018, .275, .13)], .005, ch, 8); tube([(x + .012, .295, .12), (x + .018, .275, .13)], .005, ch, 8)
        c = scan('cup_shell', .62, (x, .142, .125), 40 - 80 * i) if i else paper_cup((x, .142, .125), .62)
    for x in (-.315, .315): tube([(x, .42, .20), (x * 1.02, .36, .245), (x * 1.0, .23, .255), (x * .97, .175, .245)], .006, ch, 10); lathe([(0, -.012), (.018, -.012), (.022, 0), (.018, .012), (0, .012)], bl, (x, .455, .238), 20, axis='z')
    lathe([(0, 0), (.032, 0), (.032, .008), (0, .010)], ch, (0, .355, .008), 24, axis='z'); g, d = paint(200, 200, '#f7f1e3'); d.arc((20, 20, 180, 180), 140, 400, fill='#1b1c1f', width=6); d.arc((20, 20, 180, 180), 350, 400, fill='#c8202f', width=14); d.line((100, 100, 158, 118), fill='#c8202f', width=7); ctext(d, 100, 150, 'PANIC', font('oswald-700', 30), '#1b1c1f'); card((0, .355, .0195), .056, .056, picture('gauge', put(g, 'gauge'), .3))
    tube([(-.33, .515, -.18), (-.33, .545, -.18), (-.33, .545, .16), (.33, .545, .16), (.33, .545, -.18), (.33, .515, -.18)], .006, ch, 8, smooth=False)
    for i in range(7): lathe([(0, 0), (.026, 0), (.030, .004), (.040, .055), (.037, .055), (.026, .008), (0, .008)], mat('cupw', '#f4f1ea', .25, 0), (-.27 + i * .09, .512, -.07 + .05 * (i % 2)), 22)
    finish(768)

def punching_bag():
    ir = iron('#22252a'); le = mat('bagle', '#8c1d22', .5, 0, tex='fabric_leather', size=.45, mix=.5, grime=.5, wear=('#c96b57', .4)); ch = chrome(); tape = mat('tape', '#c9ccd0', .5, 0, bump=.6, bscale=120)
    for x in (-.30, .30): box((x, .025, 0), (.05, .05, .74), ir, .008, 2); [box((x, .012, z), (.07, .024, .07), rubber(), .008) for z in (-.34, .34)]
    box((0, .025, -.33), (.64, .05, .05), ir, .008); tube([(0, .04, -.34), (0, 1.80, -.34), (0, 1.94, -.28), (0, 1.96, -.12), (0, 1.96, .02)], .028, ir, 14); [tube([(x, .05, -.33), (0, .55, -.34)], .014, ir, 8, smooth=False) for x in (-.28, .28)]
    node('bag', (0, 1.94, 0)); ring = lathe([(.028, -.004), (.034, 0), (.028, .004), (.022, 0), (.028, -.004)], ch, (0, 1.915, 0), 20, axis='x')
    for a in range(4): t = a * math.pi / 2 + .4; tube([(0, 1.89, 0), (.13 * math.cos(t), 1.70, .13 * math.sin(t))], .005, ch, 6, smooth=False)
    lathe([(0, .70), (.12, .70), (.155, .72), (.165, .78), (.168, 1.00), (.163, 1.18), (.168, 1.36), (.165, 1.62), (.155, 1.69), (.12, 1.705), (0, 1.70)], le, n=40)
    for y in (.93, 1.42): lathe([(.1665, y - .03), (.1705, y - .028), (.1705, y + .028), (.1665, y + .03)], tape, n=40)
    im, d = paint(420, 520, '#f7f1e3'); d.rectangle((14, 14, 406, 420), fill='#a8c4d4'); d.ellipse((110, 70, 310, 320), fill='#e7b58f'); d.pieslice((60, 290, 360, 560), 180, 360, fill='#3b4252'); d.rectangle((14, 420, 406, 520), fill='#f7f1e3'); d.polygon([(195, 330), (225, 330), (240, 420), (180, 420)], fill='#b3261e')
    d.arc((108, 60, 312, 220), 180, 360, fill='#6b6257', width=16); [d.ellipse((x, 165, x + 26, 185), fill='#ffffff') for x in (150, 244)]; [d.ellipse((x + 9, 170, x + 20, 183), fill='#1b1c1f') for x in (150, 244)]; d.line((140, 148, 184, 162), fill='#4a4038', width=9); d.line((280, 148, 236, 162), fill='#4a4038', width=9); d.arc((165, 215, 255, 285), 10, 170, fill='#7d2f24', width=9); d.line((205, 190, 198, 220), fill='#c48f68', width=7); ctext(d, 210, 470, 'THE LANDLORD', font('permanent-marker-400', 48), '#b3261e')
    label(.1690, .1690, 1.12, 1.39, 74, picture('landlord', put(im, 'landlord'), .7), 12); node('body'); finish(768)

def weight_rack():
    ir = iron('#24272c'); W = 1.42
    for x in (-W / 2 + .03, W / 2 - .03): prism([(-.19, 0), (.19, 0), (.19, .045), (.02, .06), (-.10, .84), (-.15, .84), (-.10, .06), (-.19, .045)], .05, ir, 'zy', at=x, r=.005)
    for y, z, t in ((.34, .02, 14), (.70, -.06, 14)):
        for dz in (-.075, .075): b = box((0, y + (-.018 if dz > 0 else .018), z + dz), (W - .06, .045, .022), ir, .004); turn(b, (t, 0, 0), (0, y, z))
    sizes = [(.62, 5), (.72, 5), (.82, 5), (.92, 4), (1.02, 4)]; q = random.Random(2)
    for row, (y, z, ks) in enumerate(((.385, .025, (.98, 1.05, 1.05, 1.12, 1.12)), (.742, -.055, (.62, .62, .72, .72, .84, .84, .92)))):
        n = len(ks); step = (W - .16) / n
        for i, k in enumerate(ks): o = scan('dumbbell', k * .92, (0, 0, 0), 90 + q.uniform(-3, 3)); turn(o, (14, 0, 0)); move(o, (-W / 2 + .08 + step * (i + .5), y, z))
    sign('rackl', .34, .05, [('PUT THEM BACK, KEVIN', 'oswald-700', .8, '#1b1c1f', .5)], '#ffd23f', (0, .605, .058), tilt=0); finish(768)

def dumbbell():
    # The pink ones: neoprene over iron, one kilo each, held by the middle.
    pink = mat('neoprene', '#e85a9b', .62, 0, bump=.35, bscale=220, grime=.12, wear=('#f6a9cb', .35)); grip = mat('grip', '#d6498a', .7, 0, bump=.8, bscale=320); face = plastic('kg', '#fbeef5', .5)
    lathe([(.0125, -.062), (.0135, -.04), (.0148, 0), (.0135, .04), (.0125, .062)], grip, n=24, axis='x')
    hexa = [(.037 * math.cos(math.radians(a)), .037 * math.sin(math.radians(a))) for a in range(30, 390, 60)]
    for s in (-1, 1):
        prism(hexa, .046, pink, 'zy', at=s * .078, r=.008)
        t = text('1', (0, 0, 0), .034, face, .002, 'oswald-700', r=.0003); turn(t, (0, 90 * s, 0)); move(t, (s * .1015, 0, 0))
    finish(256)

def plates(x, y, z, side, sizes):
    p = 0
    for r, t in sizes: lathe([(.028, -t / 2), (r * .55, -t / 2), (r * .62, -t / 2 - .004), (r - .012, -t / 2 - .004), (r, -t / 2 + .004), (r, t / 2 - .004), (r - .012, t / 2 + .004), (r * .62, t / 2 + .004), (r * .55, t / 2), (.028, t / 2)], mat('plate', '#2a2d31', .5, .4, grime=.3, bump=.3, wear=('#6b6f75', .4)), (x + side * (p + t / 2), y, z), 40, axis='x'); p += t + .006
def bench_press():
    ir = iron('#2b2f36'); ch = chrome(); b = raw('bench_flat'); turn(b, (0, 0, 0)); move(b, (0, 0, .12))
    for x in (-.52, .52):
        box((x, .03, -.32), (.07, .06, .62), ir, .008); tube([(x, .05, -.42), (x, 1.10, -.42)], .028, ir, 12, smooth=False); prism([(-.475, 1.02), (-.39, 1.02), (-.34, 1.03), (-.34, 1.10), (-.375, 1.10), (-.385, 1.055), (-.44, 1.055), (-.45, 1.13), (-.475, 1.13)], .045, ir, 'zy', at=x, r=.004)
    box((0, .30, -.43), (1.04, .05, .05), ir, .006); box((0, .03, -.60), (1.10, .06, .06), ir, .008)
    node('barbell', (0, 1.085, -.405)); y, z = 1.085, -.405; tube([(-.74, y, z), (.74, y, z)], .0135, ch, 12, smooth=False)
    for s in (-1, 1): plates(s * .575, y, z, s, ((.20, .045), (.17, .035))); lathe([(0, -.014), (.030, -.014), (.030, .014), (0, .014)], ch, (s * .555, y, z), 20, axis='x'); lathe([(.014, -.012), (.03, -.012), (.03, .012), (.014, .012)], plastic('clip', '#c8202f', .4), (s * .685, y, z), 20, axis='x')
    node('body'); t = cloth_towel((.17, .44, .42)); finish(768)
def cloth_towel(c):
    m = mat('towel', '#e8ecef', .95, 0, tex='fabric_boucle', size=.2, mix=.5, bump=1.); x0, y0, z0 = c
    return grid(1, 1, 10, 24, lambda u, v: (x0 + .012 * math.sin(v * 9 + u * 3) + (.05 if v > .5 else -.02) * (1 if v > .5 else 0) + (.045 * math.sin(math.pi * v) if .42 < v < .58 else 0), y0 + .012 - abs(v - .5) * .48, z0 + (u - .5) * .26 + .01 * math.sin(v * 7)), m, .008)

def service_desk():
    W, D, H = 2.0, .72, 1.02; lam = mat('lam', '#cfc8b8', .4, 0, grime=.35, vary=.03); oak = wood('oak', 'y', .8, '#c9a070', .5); al = steel('alu', '#b9bdc1', .35, .15); bl = black(.5)
    box((0, .05, -.03), (W - .06, .10, D - .10), bl, .004); box((0, .54, -.03), (W - .02, .90, D - .10), oak, .006); box((0, .54, D / 2 - .072), (W - .30, .74, .02), lam, .005); box((0, H, 0), (W, .045, D), lam, .010, 3)
    red = plastic('maplered', '#c8102e', .4); sign('ircc', 1.36, .28, [('Immigration, Refugees', 'roboto-condensed-700', .24, '#1b1c1f', .22), ('and Citizenship-ish Canada', 'roboto-condensed-700', .24, '#1b1c1f', .50), ('your wait is important to us', 'roboto-condensed-400', .17, '#8a2a2a', .80)], '#f4f1ea', (.13, .62, D / 2 - .0605)); prism(rrect(.20, .20, .004, (-.70, .62)), .006, red, at=D / 2 - .060, r=.001)
    im = Image.new('RGB', (200, 200), '#c8102e'); d = ImageDraw.Draw(im); d.polygon([(100, 22), (112, 52), (130, 42), (124, 88), (146, 66), (152, 82), (178, 78), (166, 104), (178, 112), (130, 146), (136, 162), (104, 156), (104, 184), (96, 184), (96, 156), (64, 162), (70, 146), (22, 112), (34, 104), (22, 78), (48, 82), (54, 66), (76, 88), (70, 42), (88, 52)], fill='#ffffff'); card((-.70, .62, D / 2 - .056), .19, .19, picture('leaf', put(im, 'leaf'), .4))
    # bullet-proof glass with a hatch exactly too small for the form
    g = glass('shield', '#dcebea', .17, .02); y0, y1 = H + .023, 1.90
    for x, w in ((-.70, .56), (.70, .56)): box((x, (y0 + y1) / 2, .02), (w, y1 - y0, .012), g, .002)
    box((0, 1.60, .02), (.82, .60, .012), g, .002); [box((x, (y0 + y1) / 2, .02), (.024, y1 - y0, .035), al, .004) for x in (-.985, -.415, .415, .985)]; box((0, y1, .02), (W, .05, .05), al, .006); box((0, 1.295, .02), (.82, .022, .035), al, .004)
    cyl((0, 1.52, .027), .055, .012, al, 'z', n=28); [cyl((.026 * math.cos(a), 1.52 + .026 * math.sin(a), .034), .006, .004, bl, 'z', b=0, n=8) for a in [i * math.pi / 3 for i in range(6)]]
    sign('window', .50, .11, [('WINDOW 4 — BACK IN 5 MIN', 'oswald-700', .52, '#c8102e', .36), ('(since 2019)', 'roboto-condensed-400', .30, '#1b1c1f', .78)], '#f7f1e3', (-.70, 1.66, .0275)); sign('noq', .42, .30, [('DO NOT', 'anton-400', .24, '#ffffff', .18), ('ASK ABOUT', 'anton-400', .20, '#ffffff', .42), ('YOUR FILE', 'anton-400', .24, '#ffd23f', .67), ('it is thinking', 'caveat-700', .15, '#ffffff', .88)], '#c8102e', (.70, 1.52, .0275))
    # officer's side: screen, keyboard, stamp, tower of forms, small flag
    box((.52, H + .22, -.14), (.40, .26, .025), bl, .006); box((.52, H + .06, -.15), (.035, .10, .03), bl, .004); box((.52, H + .03, -.15), (.20, .012, .14), bl, .005); sign('solitaire', .37, .23, [('SOLITAIRE', 'vt323-400', .30, '#ffffff', .35), ('84% complete', 'vt323-400', .18, '#d6ffd6', .68)], '#0f6b3a', (.52, H + .22, -.1535), '-z', emit=.8)
    pap = plastic('paper', '#f3f1ea', .85); q = random.Random(5)
    for i in range(34): b = box((-.72, H + .028 + i * .0068, -.10), (.215, .0056, .285), pap if i % 6 else plastic('pfold', '#d9b46a', .8), .001, 1); turn(b, (0, q.uniform(-6, 6), 0), (-.72, 0, -.10)); move(b, (q.uniform(-.006, .006), 0, q.uniform(-.006, .006)))
    sign('form', .20, .27, [('FORM 5257-B', 'roboto-condensed-700', .075, '#1b1c1f', .08), ('proof of proof of address', 'roboto-condensed-400', .045, '#1b1c1f', .16)] + [('_' * 26, 'roboto-condensed-400', .05, '#8d8471', .26 + i * .08) for i in range(8)], '#fbfaf5', (.02, H + .0245, .20), 'y'); box((-.42, H + .05, .22), (.07, .05, .04), plastic('stampb', '#7a2020', .4), .008); lathe([(0, .025), (.010, .025), (.009, .05), (.018, .07), (.016, .085), (0, .09)], wood('walnut', 'y', .2), (-.42, H + .05, .22), 18)
    lathe([(0, 0), (.030, 0), (.030, .008), (.006, .014), (.004, .25), (0, .26)], wood('oak', 'y', .3), (.88, H + .023, .22), 16); sign('miniflag', .13, .07, [('CANADA', 'anton-400', .34, '#ffffff', .5)], '#c8102e', (.95, H + .235, .222)); sign('miniflagb', .13, .07, [('EH', 'anton-400', .5, '#ffffff', .5)], '#c8102e', (.95, H + .235, .2212), '-z')
    tube([(.16, H + .03, .30), (.22, H + .026, .27), (.27, H + .026, .30)], .0012, al, 4); tube([(.27, H + .03, .30), (.35, H + .03, .23)], .0045, bl, 8, smooth=False); finish(1024)

def ticket_machine():
    red = plastic('tred', '#c8102e', .35); wh = plastic('twh', '#eceae4', .4, grime=.3); bl = black(.4); lathe([(0, 0), (.19, 0), (.19, .012), (.17, .022), (0, .022)], steel('foot', '#8f959b', .35, .1), n=40); box((0, .46, -.02), (.12, .88, .09), wh, .02, 3)
    b = box((0, 1.04, -.01), (.30, .36, .16), red, .035, 5); box((0, 1.10, .072), (.23, .15, .012), bl, .008, 3); sign('tscr', .21, .13, [('YOUR NUMBER', 'vt323-400', .24, '#8affc1', .2), ('C-847', 'vt323-400', .58, '#8affc1', .56), ('serving: A-003', 'vt323-400', .2, '#ffb52e', .88)], '#0b1a14', (0, 1.10, .0790), emit=1.0)
    box((0, .972, .074), (.12, .022, .012), bl, .004); pap = plastic('tpaper', '#fbfaf5', .8); tk, d = paint(200, 340, '#fbfaf5'); ctext(d, 100, 60, 'IRCC-ish', font('roboto-condensed-700', 30), '#1b1c1f'); ctext(d, 100, 160, 'C-847', font('anton-400', 76), '#1b1c1f'); ctext(d, 100, 240, 'est. wait:', font('roboto-condensed-400', 28), '#1b1c1f'); ctext(d, 100, 284, '2 presidents', font('roboto-condensed-700', 30), '#c8102e')
    grid(.06, .10, 1, 8, lambda u, v: ((u - .5) * .062, .966 - (1 - v) * .098, .082 + .030 * math.sin((1 - v) * 1.7)), picture('tick', put(tk, 'tick'), .8), .0008)
    sign('ttop', .28, .10, [('TAKE A NUMBER', 'anton-400', .46, '#ffffff', .36), ('and a deep breath', 'caveat-700', .34, '#ffffff', .76)], '#8f0c20', (0, 1.275, .0085)); box((0, 1.275, -.004), (.30, .115, .022), plastic('tdark', '#8f0c20', .4), .008, 3); lathe([(0, 0), (.022, 0), (.024, .004), (.019, .013), (0, .015)], glow('tbtn', '#ffd23f', 1.), (.10, .972, .070), 24, axis='z'); finish(512)

def waiting_chairs():
    al = steel('beam', '#a9adb2', .35, .15); bl = plastic('shell', '#2c5a86', .42, grime=.35, wear=('#8db1d1', .3)); W = 1.88
    box((0, .33, -.02), (W - .10, .055, .055), al, .008, 3)
    for x in (-.62, .62): tube([(x, .33, -.02), (x, .10, -.02)], .022, al, 12, smooth=False); tube([(x, .018, -.25), (x, .075, -.13), (x, .10, -.02), (x, .075, .10), (x, .018, .22)], .017, al, 10); [lathe([(0, 0), (.02, 0), (.022, .01), (0, .012)], rubber(), (x, 0, z), 14) for z in (-.25, .22)]
    for x in (-.64, 0, .64):
        def f(u, v, x=x):
            # v: 0 front lip → .5 seat back corner → 1 top of the backrest
            s = (u - .5) * 2; w = .285 * (1 - .10 * max(0, v - .5) * 2)
            if v < .52: t = v / .52; y = .428 - .018 * math.sin(math.pi * t) - (.030 * (1 - t) ** 6); z = .245 - t * .40
            else: t = (v - .52) / .48; y = .428 + .46 * t; z = -.155 - .035 * math.sin(math.pi * t * .5) - .055 * t
            cup = .030 * s * s * (1 if v < .5 else .5); return (x + s * w, y + (cup if v < .52 else 0), z + (cup if v >= .52 else 0))
        o = grid(1, 1, 16, 30, f, bl, .012); modify(o, 'BEVEL', width=.003, segments=2, limit_method='ANGLE', angle_limit=1.0); shade(o, 60); box((x, .375, -.02), (.24, .05, .12), al, .006)
    n = mat('news', '#d8d3c4', .9, 0); sign('metro', .20, .27, [('METRO', 'anton-400', .16, '#ffffff', .10), ('RENT UP AGAIN', 'anton-400', .11, '#1b1c1f', .28), ('experts "not surprised"', 'roboto-condensed-400', .06, '#1b1c1f', .38)] + [('~' * 40, 'roboto-condensed-400', .05, '#8d8471', .48 + i * .06) for i in range(8)], '#e4dfd0', (.64, .4315, .03), 'y', turn_=14); finish(768)

def now_serving():
    bl = black(.35); box((0, .30, -.01), (1.40, .60, .045), bl, .014, 3); im, d = paint(1400, 600, '#090a0c'); d.rectangle((22, 22, 1378, 578), outline='#26282d', width=5)
    ctext(d, 340, 90, 'NOW SERVING', font('press-start-2p-400', 44), '#ff5a3c'); ctext(d, 340, 290, 'A-003', font('vt323-400', 270), '#ff5a3c'); ctext(d, 340, 500, 'WINDOW 1 (OF 1)', font('press-start-2p-400', 30), '#ffb52e'); d.line((700, 60, 700, 540), fill='#26282d', width=6)
    ctext(d, 1040, 90, 'YOU ARE', font('press-start-2p-400', 44), '#8affc1'); ctext(d, 1040, 290, 'C-847', font('vt323-400', 270), '#8affc1'); ctext(d, 1040, 480, 'PLEASE REMAIN', font('press-start-2p-400', 28), '#8affc1'); ctext(d, 1040, 530, 'EMOTIONALLY SEATED', font('press-start-2p-400', 28), '#8affc1')
    px = im.resize((700, 300), Image.BILINEAR).resize((1400, 600), Image.NEAREST); d = ImageDraw.Draw(px); [d.line((0, y, 1400, y), fill='#090a0c') for y in range(0, 600, 4)]; card((0, .30, .0130), 1.35, .55, screen('led', px, 1.4)); finish(256)

def water_cooler():
    wh = plastic('cool', '#e9eaec', .38, grime=.35); bl = black(.45); W, D = .32, .32; box((0, .49, 0), (W, .96, D), wh, .025, 4); box((0, .70, D / 2 - .004), (.25, .26, .02), bl, .012, 3); box((0, .565, D / 2 + .012), (.22, .022, .05), bl, .006)
    for x, c in ((-.055, '#2f6fd1'), (.055, '#c8202f')): tube([(x, .775, D / 2), (x, .775, D / 2 + .030), (x, .745, D / 2 + .036)], .010, plastic('tapw', '#d9dbde', .3), 10); box((x, .800, D / 2 + .022), (.028, .016, .038), plastic('tap' + c, c, .35), .005, 3)
    sign('gossip', .20, .055, [('GOSSIP: HOT / COLD', 'oswald-700', .55, '#1b1c1f', .5)], '#e9eaec', (0, .90, D / 2 + .0015)); g = mat('bottle', '#5fb3dc', .08, 0, kind='glass', alpha=.42)
    lathe([(.045, .965), (.05, .99), (.10, 1.02), (.132, 1.06), (.135, 1.12), (.130, 1.135), (.135, 1.15), (.135, 1.22), (.130, 1.235), (.135, 1.25), (.135, 1.31), (.115, 1.345), (0, 1.35)], g, n=40); lathe([(0, .98), (.045, .985), (.095, 1.022), (.127, 1.062), (.130, 1.12), (.125, 1.135), (.130, 1.15), (.130, 1.20), (0, 1.203)], mat('watr', '#8fd0ee', .05, 0, kind='glass', alpha=.5), n=36); lathe([(0, .955), (.07, .955), (.075, .97), (.06, .985), (0, .985)], wh, n=32)
    lathe([(.040, 0), (.044, .02), (.044, .26), (.040, .27), (0, .27)], plastic('cupt', '#dfe3e6', .3), (W / 2 + .03, .55, -.02), 24); [lathe([(.036, -.03 - i * .012), (.027, -.10 - i * .012), (0, -.10 - i * .012)], plastic('cone', '#fbfaf5', .7), (W / 2 + .03, .56, -.02), 18) for i in range(3)]; finish(512)

def filing_cabinet():
    c1 = mat('cab1', '#6f7a72', .45, .15, grime=.45, wear=('#b9bdb5', .4, .4, .5)); c2 = mat('cab2', '#8a8472', .45, .15, grime=.45, wear=('#c9c3b0', .4, .4, .5)); ch = chrome(); q = 0
    names = [['A – DENIED', 'E – K: LOST', 'PENDING (1998)', 'LUNCH'], ['MAYBE', 'MAYBE NOT', 'YOURS (EMPTY)', 'SNACKS']]
    for k, (x, m) in enumerate(((-.25, c1), (.25, c2))):
        shell = box((x, .66, -.015), (.485, 1.32, .44), m, .008, 3); box((x, .02, -.01), (.46, .04, .42), black(.7), .003)
        for i in range(4):
            y = 1.155 - i * .318; mv = k == 1 and i == 2
            if mv: node('drawer', (x, y, .21)); box((x, y - .12, .03), (.42, .006, .36), m, .002); [box((x + s * .208, y - .03, .03), (.006, .19, .36), m, .002) for s in (-1, 1)]; [box((x, y - .015 + .004 * (j % 3), -.10 + j * .036), (.38, .19, .005), plastic('fold%d' % (j % 3), ['#d9b46a', '#e3c98f', '#c99a4a'][j % 3], .8), .001, 1) for j in range(8)]
            box((x, y, .213), (.455, .300, .020), m, .007, 3); box((x, y + .03, .228), (.12, .022, .020), ch, .006, 3); box((x, y + .085, .2245), (.13, .046, .006), ch, .003)
            sign(f'lab{k}{i}', .116, .034, [(names[k][i], 'roboto-condensed-700', .72, '#1b1c1f', .5)], '#fbfaf5', (x, y + .085, .2282))
            if mv: node('body')
    lathe([(0, 0), (.062, 0), (.078, .11), (.082, .115), (.074, .118), (.070, .10), (0, .10)], mat('pot', '#b5613a', .8, 0, grime=.3), (.30, 1.32, .02), 28); o = lump((.30, 1.44, .02), .085, mat('cact', '#5d8a4a', .7, 0, bump=1., bscale=40), (.8, 1.25, .8), .05, .01); [sphere((.30 + .07 * math.cos(a * 1.3) * .9, 1.40 + .035 * a, .02 + .07 * math.sin(a * 1.3) * .9), .005, plastic('spine', '#f1ead2', .6), n=6, k=4) for a in range(5)]
    for i in range(9): b = box((-.25, 1.326 + i * .012, 0), (.23, .010, .30), plastic('fold%d' % (i % 3), ['#d9b46a', '#e3c98f', '#c99a4a'][i % 3], .8), .002, 1); turn(b, (0, random.uniform(-9, 9), 0), (-.25, 0, 0))
    finish(768)

def blackboard():
    w = wood('oak', 'x', .8, '#c9a070'); wy = wood('oak', 'y', .8, '#c9a070'); box((0, .55, -.012), (1.94, 1.04, .02), mat('bdback', '#1d3b2f', .9, 0), .003); [box((0, y, 0), (2.0, .055, .045), w, .008, 3) for y in (.0275, 1.0725)]; [box((x, .55, 0), (.055, 1.10, .045), wy, .008, 3) for x in (-.9725, .9725)]
    im = Image.new('RGB', (1880, 980), '#21463a'); q = random.Random(3); sm = Image.new('L', (1880, 980), 0); ds = ImageDraw.Draw(sm); [ds.ellipse((x, y, x + q.randint(200, 620), y + q.randint(60, 200)), fill=q.randint(12, 38)) for x, y in ((q.randint(-100, 1700), q.randint(-50, 900)) for _ in range(26))]
    from PIL import ImageFilter; sm = sm.filter(ImageFilter.GaussianBlur(46)); im = Image.composite(Image.new('RGB', im.size, '#8fa89c'), im, sm); d = ImageDraw.Draw(im); C = '#eef3ea'; Y = '#ffe08a'; K = '#ffb3b3'
    d.text((70, 50), 'IMMIGRATION 101', font=font('permanent-marker-400', 92), fill=C); d.line((70, 165, 950, 158), fill=C, width=7); d.text((80, 200), 'rent = salary × 1.3', font=font('caveat-700', 104), fill=Y); d.text((80, 330), 'so: food = salary − rent < 0', font=font('caveat-700', 92), fill=C); d.text((80, 460), '"How are you?"  ≠  a question', font=font('caveat-700', 92), fill=C); d.text((80, 590), '"Sorry" = hello, thanks, move', font=font('caveat-700', 92), fill=C); d.text((80, 745), 'Homework: find a doctor (due 2031)', font=font('caveat-700', 92), fill=K)
    d.line((1190, 700, 1190, 180), fill=C, width=8); d.line((1190, 700, 1800, 700), fill=C, width=8); d.line([(1200, 660), (1330, 600), (1450, 560), (1560, 430), (1650, 330), (1780, 190)], fill=K, width=12); d.line([(1200, 640), (1400, 650), (1600, 640), (1790, 646)], fill=Y, width=12); d.text((1500, 210), 'rent', font=font('caveat-700', 80), fill=K); d.text((1560, 555), 'hope', font=font('caveat-700', 80), fill=Y); d.text((1370, 715), 'time (yours)', font=font('caveat-700', 64), fill=C)
    card((0, .55, .0002), 1.89, .99, picture('chalk', put(im, 'chalk'), .95)); box((0, .062, .032), (1.80, .014, .06), w, .004); [cyl((x, .078, .035), .006, .07, plastic('ch' + c, c, .95), 'x', n=10, b=.001) for x, c in ((-.5, '#fbfaf5'), (-.38, '#ffe08a'), (.2, '#ffb3b3'))]; box((.55, .086, .035), (.13, .035, .05), wood('walnut', 'x', .2), .006, 3); box((.55, .072, .035), (.13, .014, .05), mat('felt', '#3a3f45', .95, 0), .003); finish(1024)

def chair_at(z, color=None):
    c = raw('school_chair'); turn(c, (0, 180, 0)); move(c, (0, 0, z)); return c
def desk():
    """The home office: laptop, cold coffee, a letter that is not an approval."""
    z0 = -.265; tk = mat('drawer_wood', '#d2a06a', .5, 0, tex='floor_oak', size=.7, grain='x', vary=.02); dk = black(.5); P = lambda x, y, z: (x, y, z + z0); move(raw('desk'), (0, 0, z0))
    lp = raw('laptop_scan'); move(lp, P(-.02, .752, .04)); node('laptop_lid', P(-.02, .764, -.012)); turn(carve(lp, P(-9, .762, -9), P(9, 9, -.0085)), (75, 0, 0), P(0, .764, -.012)); node('body')
    node('drawer', P(.33, .655, .28)); box(P(.33, .655, .285), (.40, .13, .018), tk, .003); box(P(.33, .655, .30), (.10, .012, .014), dk, .004); liner(P(.145, .60, -.15), P(.515, .70, .27), tk, .008); node('body')
    for x in (.125, .535): box(P(x, .655, .05), (.012, .15, .46), dk, .002)
    box(P(.33, .727, .05), (.42, .008, .46), dk, .002); m = raw('mug_scan'); move(m, P(.42, .752, -.12)); lathe([(0, .07), (.040, .07)], mat('cof', '#2a1409', .2), P(.40, .752, -.12), 20)
    for i, (x, z, a) in enumerate(((-.40, .06, 12), (-.41, .05, -7), (-.38, .07, 3))): turn(box(P(x, .754 + i * .0022, z), (.21, .002, .28), plastic('paper', '#f3f1ea', .8), .0004, 1), (0, a, 0), P(x, 0, z))
    from home import paint_letter; turn(card(P(-.38, .7605, .07), .20, .27, picture('letter', paint_letter(), .8), 'y'), (0, 3, 0), P(-.38, 0, .07)); tube([P(-.30, .762, .0), P(-.29, .762, .12)], .004, plastic('pen', '#1f4fa3', .4), 8); chair_at(.235); finish(640)

def school_desk():
    z0 = -.26; w = mat('stop', '#e3c08a', .4, 0, tex='floor_oak', size=.6, grain='x', vary=.03, grime=.2); ir = iron('#3a3f46'); P = lambda x, y, z: (x, y, z + z0); prism(rrect(.66, .46, .04, (0, -z0 * 0)), .024, w, 'xz', at=.735, r=.006); move(bpy.context.scene.collection.objects[-1], (0, 0, z0)); prism(rrect(.664, .464, .042), .008, black(.5), 'xz', at=.720, r=.002); move(bpy.context.scene.collection.objects[-1], (0, 0, z0))
    box(P(0, .655, -.02), (.52, .11, .36), plastic('tray', '#5a6470', .5, grime=.4), .008); [tube([P(x, .715, -.17), P(x * 1.06, .02, -.20)], .013, ir, 10, smooth=False) for x in (-.27, .27)]; [tube([P(x, .715, .17), P(x * 1.06, .02, .20)], .013, ir, 10, smooth=False) for x in (-.27, .27)]; [lathe([(0, 0), (.017, 0), (.017, .022), (0, .024)], rubber(), P(x, 0, z), 12) for x in (-.286, .286) for z in (-.20, .20)]
    for i, (c, a, x) in enumerate((('#c8202f', 4, -.17), ('#2f6fa8', -8, -.168))): turn(box(P(x, .759 + i * .024, -.04), (.17, .022, .23), plastic('bk' + c, c, .5), .003), (0, a, 0), P(x, 0, -.04))
    sign('notes', .20, .26, [('NOTES', 'permanent-marker-400', .10, '#1f4fa3', .09), ('1. buy winter coat', 'caveat-700', .085, '#1b1c1f', .25), ('2. buy second coat', 'caveat-700', .085, '#1b1c1f', .37), ('3. tuition??', 'caveat-700', .085, '#c8102e', .49), ('4. cry (budget: $0)', 'caveat-700', .085, '#1b1c1f', .61)], '#fbfaf0', P(.09, .7478, .06), 'y', turn_=6); tube([P(.21, .752, .0), P(.23, .752, .13)], .004, plastic('pencil', '#f2bf1b', .5), 6, smooth=False)
    chair_at(.20); finish(640)

def study_desk():
    z0 = -.255; P = lambda x, y, z: (x, y, z + z0); move(scale(raw('study_desk'), (1, .848, 1)), (0, 0, z0)); lathe([(0, 0), (.065, 0), (.068, .008), (.012, .016), (.009, .30), (0, .31)], mat('brassl', '#b9924a', .3, 1), P(-.44, .755, -.14), 28); lathe([(.045, .385), (.060, .38), (.115, .29), (.110, .29), (.055, .372), (.042, .378)], mat('shade', '#1f6b4a', .25, 0), P(-.44, .755, -.14), 32); sphere(P(-.44, 1.07, -.14), .030, glow('bulb', '#ffe7b0', 1.6), n=16, k=10)
    C = ['#7a1f2b', '#2f4f6f', '#c99a3a', '#3f6b4a', '#d9d2c0', '#5a3f6b']; q = random.Random(9)
    for i in range(5): h = q.uniform(.032, .045); turn(box(P(-.20, .775 + i * .040, -.16), (.17, .036, .24), plastic('sb' + C[i], C[i], .55), .003), (0, q.uniform(-14, 14), 0), P(-.20, 0, -.16))
    for i, s in enumerate(('IELTS: PAIN', 'FRENCH?!', 'TAXES', 'LEASES', 'HOPE')): turn(sign('sp%d' % i, .15, .022, [(s, 'oswald-700', .8, '#fbf6ec', .5)], C[i], P(-.20, .775 + i * .040, -.0390)), (0, 0, 0))
    grid(1, 1, 16, 2, lambda u, v: P(.06 + (u - .5) * .40, .757 + .020 * abs(math.sin(math.pi * u * 2)) * (1 if True else 0), .13 - v * .27), plastic('page', '#f7f2e2', .85), .010); sign('pageL', .17, .23, [('Chapter 1:', 'playfair-display-700', .09, '#1b1c1f', .10), ('The Weather', 'playfair-display-700', .09, '#1b1c1f', .21)] + [('~' * 34, 'roboto-condensed-400', .055, '#8d8471', .33 + i * .07) for i in range(8)], '#f7f2e2', P(-.045, .7845, -.005), 'y'); sign('pageR', .17, .23, [('"Cold, eh?"', 'playfair-display-400', .10, '#1b1c1f', .14)] + [('~' * 34, 'roboto-condensed-400', .055, '#8d8471', .28 + i * .07) for i in range(9)], '#f7f2e2', P(.165, .7845, -.005), 'y')
    paper_cup(P(.40, .755, .10), .85); chair_at(.275); finish(768)

def diploma_printer():
    wh = plastic('pbody', '#dcdad2', .42, grime=.3); dk = plastic('pdark', '#3a3f46', .45); bl = black(.4); W, D = .98, .58; box((0, .36, -.02), (W, .68, D), wh, .02, 4); [box((0, y, D / 2 - .018), (W - .08, .19, .02), wh, .008, 3) for y in (.14, .35, .56)]; [box((0, y + .05, D / 2 - .004), (.22, .022, .014), dk, .005) for y in (.14, .35, .56)]; [cyl((x, .022, z), .022, .03, rubber(), 'x', n=16) for x in (-.42, .42) for z in (-.22, .18)]
    box((0, .74, -.02), (W + .01, .09, D + .01), dk, .014, 3); box((-.05, .90, -.05), (W - .14, .24, D - .12), wh, .025, 4); box((-.05, 1.04, -.05), (W - .12, .045, D - .10), dk, .012, 3)
    box((-.05, .86, .195), (.62, .09, .06), bl, .008); tr = box((-.05, .80, .28), (.60, .012, .20), dk, .004); turn(tr, (-10, 0, 0), (0, .80, .2)); p = box((.36, .99, .16), (.20, .15, .025), bl, .008, 3); turn(p, (-32, 0, 0), (.36, .96, .16)); s = sign('dscr', .17, .115, [('MBA', 'vt323-400', .36, '#8affc1', .28), ('ready in 4 min', 'vt323-400', .22, '#ffffff', .62), ('$18,900', 'vt323-400', .24, '#ffb52e', .86)], '#10222b', (.36, .99, .1735), emit=.9); turn(s, (-32, 0, 0), (.36, .96, .16))
    sign('dlogo', .52, .10, [('DIPLOMATIC 3000', 'anton-400', .66, '#fbf6ec', .5)], '#7a1f2b', (-.05, .975, .1765)); node('diploma', (-.05, .81, .20)); im, d = paint(700, 500, '#f8f0da'); d.rectangle((16, 16, 684, 484), outline='#b08a3a', width=10); d.rectangle((32, 32, 668, 468), outline='#b08a3a', width=3); ctext(d, 350, 92, 'Maple Leaf College*', font('great-vibes-400', 74), '#3a2a0c'); ctext(d, 350, 165, 'hereby confirms the payment of', font('playfair-display-400', 27), '#3a2a0c'); ctext(d, 350, 235, 'You, probably', font('great-vibes-400', 86), '#1f3f7a'); ctext(d, 350, 310, 'MASTER OF BEING OVERQUALIFIED', font('playfair-display-700', 31), '#3a2a0c'); ctext(d, 350, 440, '*not a real college, very real invoice', font('playfair-display-400', 20), '#8a7a50'); d.ellipse((560, 350, 640, 430), fill='#b3261e')
    o = card((-.05, .822, .275), .42, .30, picture('dipl', put(im, 'dipl'), .7), 'y'); turn(o, (10, 0, 0), (0, .81, .20)); move(o, (0, .012, 0)); node('body'); finish(768)

def park_gate():
    """The way into High Park: two stone pillars, an iron arch and a gate nobody ever oiled."""
    ir = iron('#20282a'); st = mat('pillar', '#f1ead9', .85, 0, tex='wall_stone', size=1.1, mix=.6, grime=.3); cp = mat('capstone', '#d9d3c4', .8, 0, tex='floor_concrete', size=.9, mix=.35, grime=.2)
    for x in (-.75, .75):
        box((x, .06, 0), (.42, .12, .42), cp, .015, 3); box((x, .80, 0), (.36, 1.40, .36), st, .012, 3); box((x, 1.535, 0), (.45, .07, .45), cp, .016, 3); box((x, 1.59, 0), (.34, .05, .34), cp, .014, 3); sphere((x, 1.73, 0), .125, cp, n=28, k=16)
    arch = lambda r, k: [(-.75 + 1.5 * i / 24, 1.86 + r + k * math.sin(math.pi * i / 24), 0) for i in range(25)]
    for x in (-.75, .75): tube([(x, 1.80, 0), (x, 2.0, 0)], .018, ir, 10)
    tube(arch(.08, .46), .017, ir, 10); tube(arch(0, .30), .013, ir, 10)
    for i in range(1, 12): x = -.75 + 1.5 * i / 12; k = math.sin(math.pi * i / 12); tube([(x, 1.86 + .30 * k, 0), (x, 1.94 + .46 * k, 0)], .008, ir, 6, smooth=False)
    box((0, 2.205, .022), (.86, .20, .022), ir, .006); sign('hp', .82, .165, [('HIGH PARK', 'anton-400', .80, '#f4ecd6', .5)], '#1f4a35', (0, 2.205, .0345))
    sign('geese', .27, .36, [('BY-LAW 608', 'oswald-700', .13, '#1b1c1f', .12), ('NO FEEDING', 'anton-400', .20, '#b3261e', .33), ('THE GEESE', 'anton-400', .20, '#b3261e', .54), ('THEY KNOW WHERE', 'oswald-700', .11, '#1b1c1f', .75), ('YOU LIVE', 'oswald-700', .11, '#1b1c1f', .88)], '#f7f2e4', (.75, 1.12, .1825))
    node('gate')
    for x in (-.545, .545): box((x, .60, 0), (.04, 1.10, .04), ir, .004)
    for y in (.12, .92): box((0, y, 0), (1.06, .025, .034), ir, .004)
    top = lambda x: 1.13 + .13 * math.cos(math.pi * x / 1.09); tube([(-.545 + 1.09 * i / 20, top(-.545 + 1.09 * i / 20), 0) for i in range(21)], .013, ir, 8)
    for i in range(1, 9): x = -.545 + 1.09 * i / 9; tube([(x, .09, 0), (x, top(x) + .03, 0)], .0085, ir, 6, smooth=False); cyl((x, top(x) + .06, 0), .018, .08, ir, r2=.001, b=0, n=8)
    box((-.49, .92, .03), (.09, .10, .03), ir, .006); cyl((-.49, .92, .058), .018, .035, ir, axis='z', b=.003, n=16); finish(1024)

MODELS = [espresso_machine, punching_bag, weight_rack, dumbbell, bench_press, service_desk, ticket_machine, waiting_chairs, now_serving, water_cooler, filing_cabinet, blackboard, desk, school_desk, study_desk, diploma_printer, park_gate]
