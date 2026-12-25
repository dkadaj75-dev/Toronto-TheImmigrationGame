"""The goose, and what people wear on their heads."""
from office import *

def zones(m, layers):
    """Paint ellipsoid zones onto a baked material: (centre, radii, colour, softness), in order."""
    nt = m.node_tree; N, L = nt.nodes, nt.links; b = next(x for x in N if x.type == 'BSDF_PRINCIPLED'); s = b.inputs['Base Color']; geo = N.new('ShaderNodeNewGeometry')
    col = s.links[0].from_socket if s.is_linked else None; base = tuple(s.default_value)
    warp = N.new('ShaderNodeTexNoise'); warp.inputs['Scale'].default_value = 45; L.new(geo.outputs['Position'], warp.inputs['Vector'])
    for c, r, color, soft in layers:
        v = N.new('ShaderNodeVectorMath'); v.operation = 'SUBTRACT'; L.new(geo.outputs['Position'], v.inputs[0]); v.inputs[1].default_value = V(c)
        d = N.new('ShaderNodeVectorMath'); d.operation = 'DIVIDE'; L.new(v.outputs[0], d.inputs[0]); d.inputs[1].default_value = (r[0], r[2], r[1])
        n = N.new('ShaderNodeVectorMath'); n.operation = 'LENGTH'; L.new(d.outputs[0], n.inputs[0])
        a = N.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; L.new(warp.outputs[0], a.inputs[0]); a.inputs[1].default_value = .25; L.new(n.outputs[1], a.inputs[2])
        k = N.new('ShaderNodeMapRange'); L.new(a.outputs[0], k.inputs[0]); k.inputs[1].default_value = 1.125 + soft; k.inputs[2].default_value = 1.125 - soft
        x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(k.outputs[0], x.inputs[0]); x.inputs[7].default_value = (*rgb(color), 1)
        if col: L.new(col, x.inputs[6])
        else: x.inputs[6].default_value = base
        col = x.outputs[2]
    L.new(col, s); return m
def feathers(m, dark, scale=34., amount=.7, tilt=.0):
    """Scalloped feather edges in rows from neck to tail."""
    nt = m.node_tree; N, L = nt.nodes, nt.links; b = next(x for x in N if x.type == 'BSDF_PRINCIPLED'); s = b.inputs['Base Color']; geo = N.new('ShaderNodeNewGeometry')
    mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1., .62, 1.); L.new(geo.outputs['Position'], mp.inputs[0]); vo = N.new('ShaderNodeTexVoronoi'); vo.feature = 'F1'; vo.inputs['Scale'].default_value = scale; vo.inputs['Randomness'].default_value = .45; L.new(mp.outputs[0], vo.inputs['Vector'])
    k = N.new('ShaderNodeMapRange'); L.new(vo.outputs['Distance'], k.inputs[0]); k.inputs[1].default_value = .30; k.inputs[2].default_value = .62; k.inputs[4].default_value = amount
    x = N.new('ShaderNodeMix'); x.data_type = 'RGBA'; L.new(k.outputs[0], x.inputs[0]); x.inputs[7].default_value = (*rgb(dark), 1); L.new(s.links[0].from_socket, x.inputs[6]); L.new(x.outputs[2], s); return m
def meld(obs, size=.012, smooth_=6, m=None):
    """Fuse overlapping lumps into one skin."""
    _ = [o.select_set(False) for o in bpy.context.scene.objects]; [o.select_set(True) for o in obs]; bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); o = obs[0]; modify(o, 'REMESH', mode='VOXEL', voxel_size=size); modify(o, 'SMOOTH', factor=.6, iterations=smooth_)
    if m: o.data.materials.clear(); o.data.materials.append(m)
    return shade(o, 80)

def goose():
    body = mat('gbody', '#8d7a63', .85, 0, vary=.05, bump=.9, bscale=38); feathers(body, '#e6dcc8', 30., .55); zones(body, [((0, .33, .22), (.17, .20, .15), '#d8ccb6', .22), ((0, .27, -.22), (.12, .085, .16), '#f1ece0', .14), ((0, .53, .26), (.10, .12, .12), '#17181b', .06)])
    wing = mat('gwing', '#6b5845', .82, 0, vary=.05, bump=.9, bscale=38); feathers(wing, '#cbbba0', 22., .75); blk = mat('gblack', '#141518', .55, 0, vary=.05, bump=.5, bscale=60)
    T = plastic; E = lambda c, r, m=body: sphere(c, 1, m, r, 36, 20)
    meld([E((0, .36, -.05), (.150, .140, .265)), E((0, .385, .11), (.128, .128, .15)), E((0, .375, -.27), (.075, .055, .13)), tube([(0, .42, .17), (0, .49, .225), (0, .55, .238)], .062, body, 16, taper=[1.35, 1.05, .86])], .012, 5, body)
    for s in (-1, 1):
        w = E((0, 0, 0), (.040, .105, .235), wing); modify(w, 'DISPLACE', texture=clouds(.05), strength=.012); shade(w, 80); turn(w, (7, -4 * s, 11 * s)); move(w, (s * .122, .405, -.085))
        for i, (dy, l, dz) in enumerate(((0, .16, 0), (-.022, .145, .03), (-.044, .13, .055))): p = E((0, 0, 0), (.016, .020, l * .72), mat('prim', '#2a241f', .7, 0, bump=.5, bscale=90)); turn(p, (8, 7 * s, 0)); move(p, (s * (.088 - i * .004), .425 + dy, -.295 + dz))
        leg = tube([(s * .062, .26, -.02), (s * .064, .14, -.035), (s * .066, .03, -.015)], .0125, blk, 10, taper=[1.7, .9, .85])
        for a in (-26, 0, 26): t = math.radians(a); tube([(s * .066, .022, -.015), (s * .066 + .05 * math.sin(t), .012, -.015 + .05 * math.cos(t)), (s * .066 + .098 * math.sin(t), .007, -.015 + .098 * math.cos(t))], .0075, blk, 8, taper=[1.1, .9, .5])
        prism([(s * .066, -.015)] + [(s * .066 + r * math.sin(math.radians(a)), -.015 + r * math.cos(math.radians(a))) for a, r in ((-26, .094), (-13, .076), (0, .094), (13, .076), (26, .094))], .006, blk, 'xz', at=.0065, r=.0015)
    node('head', (0, .50, .225)); hd = mat('ghead', '#141518', .6, 0, vary=.05, bump=.5, bscale=70); zones(hd, [((0, .752, .262), (.075, .048, .036), '#f4f1ea', .07), ((0, .725, .275), (.030, .020, .030), '#f4f1ea', .10)])
    meld([tube([(0, .47, .205), (0, .56, .243), (0, .66, .243), (0, .745, .258)], .046, hd, 16, taper=[1.25, 1.0, .82, .88]), E((0, .775, .285), (.039, .041, .062), hd), E((0, .764, .325), (.027, .026, .038), hd)], .0085, 4, hd)
    beak = mat('gbeak', '#1f2023', .35, 0, vary=.05, bump=.2); b1 = lathe([(0, .0), (.0165, .004), (.0185, .02), (.0155, .042), (.0085, .062), (0, .068)], beak, (0, .766, .345), 20, axis='z', smooth=80); scale(b1, (1, .72, 1), (0, .766, .345)); b2 = lathe([(0, .0), (.0135, .004), (.0145, .02), (.0115, .040), (0, .056)], beak, (0, .748, .343), 18, axis='z', smooth=80); scale(b2, (1, .45, 1), (0, .748, .343)); turn(b2, (7, 0, 0), (0, .75, .34))
    for s in (-1, 1): sphere((s * .0345, .789, .312), .0072, mat('geye', '#0b0b0c', .06, 0, vary=0), n=16, k=10); br = tube([(s * .0305, .8045, .296), (s * .0355, .8035, .312), (s * .0330, .797, .330)], .0042, hd, 6)
    # the knife. it came with the knife.
    st = steel('blade', '#d7dbde', .18, .1); k = prism([(-.015, -.012), (.115, -.012), (.160, .010), (.150, .014), (-.015, .014)], .0022, st, 'xy', at=0, r=.0008); h = box((-.062, .001, 0), (.095, .023, .015), wood('walnut', 'x', .15, '#6b4a38'), .005, 3); rv = [cyl((x, .001, 0), .0028, .0165, st, 'z', n=10, b=0) for x in (-.085, -.062, -.038)]
    move([k, h, *rv], (0, .757, .392)); node('body'); finish(768)

def dome(rx, rz, h, m, n=36, k=10, y0=0., power=2.2, wave=None):
    f = lambda a, t: ((1 - t ** power) ** (1 / 2.0)); pts = lambda u, v: None
    def g(u, v): a = 2 * math.pi * u; r = math.sqrt(max(0, 1 - v ** power)); w = wave(a, v) if wave else 1; return (rx * r * w * math.cos(a), y0 + h * v, rz * r * w * math.sin(a))
    return grid(1, 1, n, k, g, m, .003)
def leaf_badge(name, bg, fg='#c8102e'):
    im = Image.new('RGBA', (256, 256), (0, 0, 0, 0)); d = ImageDraw.Draw(im); k = 256 / 200; P = [(100, 22), (112, 52), (130, 42), (124, 88), (146, 66), (152, 82), (178, 78), (166, 104), (178, 112), (130, 146), (136, 162), (104, 156), (104, 184), (96, 184), (96, 156), (64, 162), (70, 146), (22, 112), (34, 104), (22, 78), (48, 82), (54, 66), (76, 88), (70, 42), (88, 52)]
    d.polygon([(x * k, y * k) for x, y in P], fill=fg); return picture(name, put(im, name), .7, cut=True)
def curved_card(r, y0, y1, span, pic, lift=.002, n=10, center=90):
    return grid(1, 1, n, 1, lambda u, v: ((r(v) + lift) * math.cos(math.radians(center + span / 2 - span * u)), y0 + (y1 - y0) * v, (r(v) + lift) * math.sin(math.radians(center + span / 2 - span * u))), pic)
def hat_cap():
    c = mat('cap', '#b3202c', .85, 0, tex='fabric_linen', size=.12, mix=.35, bump=.6, grime=.3); w = mat('capw', '#f1ede4', .85, 0, tex='fabric_linen', size=.12, mix=.35, bump=.6); seam = lambda a, v: 1 - .012 * abs(math.cos(a * 3)) ** 24
    dome(.106, .110, .128, c, 48, 12, .0, 2.4, seam); lathe([(0, .126), (.008, .126), (.008, .131), (0, .133)], w, n=14)
    grid(1, 1, 20, 8, lambda u, v: ((.103 + .004 * v) * math.cos(math.pi * (1 - u)) * (1 - .06 * v), .010 - .018 * v + .016 * v * (1 - (2 * u - 1) ** 2) - .012 * (2 * u - 1) ** 2, (.100 + .090 * v * math.sqrt(max(0, 1 - (2 * u - 1) ** 4))) * math.sin(math.pi * u) ** .85), w, .004)
    curved_card(lambda v: .1085 * math.sqrt(max(0, 1 - (.30 + .42 * v) ** 2.4)), .038, .092, 44, leaf_badge('capleaf', '#f1ede4', '#ffffff'), .0035); finish(256)
def hat_hard():
    y = mat('hard', '#f2b91d', .35, 0, vary=.03, grime=.3, wear=('#fbe6a6', .35)); d = dome(.120, .138, .128, y, 48, 14, .008, 2.3)
    for x in (-.032, 0, .032): tube([(x, .040, .133 - abs(x) * .3), (x * .9, .108, .085), (x * .8, .137, 0), (x * .9, .108, -.085), (x, .040, -.133 + abs(x) * .3)], .0062, y, 8)
    lathe([(.112, .004), (.134, .004), (.139, .008), (.135, .013), (.115, .016)], y, n=48); prism([(.108 * math.cos(math.radians(a)), .072 + .098 * math.sin(math.radians(a))) for a in range(0, 181, 10)], .006, y, 'xz', at=.008, r=.002)
    im, dr = paint(220, 110, '#ffffff'); ctext(dr, 110, 38, 'CONDO #4,812', font('oswald-700', 30), '#1b1c1f'); ctext(dr, 110, 78, 'you cannot afford it', font('caveat-700', 26), '#b3202c'); curved_card(lambda v: .1265, .040, .070, 34, picture('hardl', put(im, 'hardl'), .5), .007); finish(256)
def toque(name, c1, c2):
    a = mat(name + 'a', c1, .95, 0, tex='fabric_boucle', size=.06, mix=.45, bump=1.); b = mat(name + 'b', c2, .95, 0, tex='fabric_boucle', size=.06, mix=.45, bump=1.); rib = lambda t, v: 1 + .018 * math.cos(t * 26) * (1 - v ** 3)
    dome(.110, .118, .165, a, 78, 12, .012, 2.0, rib); grid(1, 1, 78, 5, lambda u, v: ((.114 + .008 * math.sin(math.pi * v)) * (1 + .022 * math.cos(2 * math.pi * u * 26)) * math.cos(2 * math.pi * u), .0 + .052 * v, (.122 + .008 * math.sin(math.pi * v)) * (1 + .022 * math.cos(2 * math.pi * u * 26)) * math.sin(2 * math.pi * u)), b, .006)
    p = sphere((0, .188, 0), .034, b, n=40, k=24); modify(p, 'DISPLACE', texture=clouds(.007), strength=.012); shade(p, 70); finish(256)
def hat_toque(): toque('tq', '#b3202c', '#f1ede4')
def hat_toque_blue(): toque('tb', '#1f4f8f', '#e9ecef')
def hat_vueltiao():
    W, H = 1024, 512; im = Image.new('RGB', (W, H), '#efe3c2'); d = ImageDraw.Draw(im); q = random.Random(21); y = 0; k = 0
    while y < H:
        h = [26, 12, 34, 10, 22][k % 5]; dark = k % 2 == 0; d.rectangle((0, y, W, y + h), fill='#1c1714' if dark else '#efe3c2'); s = [32, 16, 43, 16, 26][k % 5]; n = W // s; fg = '#efe3c2' if dark else '#1c1714'
        for i in range(n):
            x = i * W / n
            if h > 18: d.polygon([(x + s * .5, y + 3), (x + s * .9, y + h / 2), (x + s * .5, y + h - 3), (x + s * .1, y + h / 2)], fill=fg); d.polygon([(x + s * .5, y + h * .32), (x + s * .68, y + h / 2), (x + s * .5, y + h * .68), (x + s * .32, y + h / 2)], fill='#1c1714' if dark else '#efe3c2')
            elif i % 2: d.rectangle((x + 2, y + 2, x + s - 2, y + h - 2), fill=fg)
        y += h; k += 1
    [d.line((0, yy, W, yy), fill='#8a7a58') for yy in range(0, H, 6)]; m = picture('weave', put(im, 'weave'), .8); prof = [(0, .128), (.030, .129), (.062, .124), (.080, .112), (.090, .090), (.096, .055), (.100, .022), (.108, .010), (.135, .008), (.170, .016), (.205, .032), (.222, .046)]
    def f(u, v): t = v * (len(prof) - 1); i = min(len(prof) - 2, int(t)); k_ = t - i; r = prof[i][0] + (prof[i + 1][0] - prof[i][0]) * k_; y_ = prof[i][1] + (prof[i + 1][1] - prof[i][1]) * k_; a = 2 * math.pi * u; return (r * math.cos(a), y_ - (.030 * math.sin(a) ** 2 * max(0, (r - .11) / .11)), r * math.sin(a))
    grid(1, 1, 48, 33, f, m, .003); grid(1, 1, 40, 1, lambda u, v: (.0985 * math.cos(2 * math.pi * u), .016 + .018 * v, .0985 * math.sin(2 * math.pi * u)), mat('hband', '#1c1714', .7, 0), .003); finish(128)

MODELS = [goose, hat_cap, hat_hard, hat_toque, hat_toque_blue, hat_vueltiao]
