"""art.py - paints what hangs on the walls: rendered with Cycles, finished with a brush."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from home import font, leaf_outline, black, plastic, clouds

def render(path, w, h, cam, look, lens=40, samples=48, transparent=False, sky=None, sun=(40, 0, 60), power=3.5, col='#fff0d8'):
    sc = bpy.context.scene; c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(c); c.location = V(cam); c.rotation_euler = (V(look) - V(cam)).to_track_quat('-Z', 'Y').to_euler(); c.data.lens = lens; sc.camera = c
    l = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(l); l.rotation_euler = [math.radians(v) for v in sun]; l.data.energy = power; l.data.angle = .08; l.data.color = rgb(col)
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; nt = wd.node_tree; bg = next(x for x in nt.nodes if x.type == 'BACKGROUND')
    if sky:
        tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); rp = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs[2], rp.inputs[0]); nt.links.new(rp.outputs[0], bg.inputs[0]); el = rp.color_ramp.elements
        el[0].position, el[0].color = 0, (*rgb(sky[0]), 1); el[1].position, el[1].color = .5, (*rgb(sky[-1]), 1)
        for i, s in enumerate(sky[1:-1]): e = el.new(.10 + i * .12); e.color = (*rgb(s), 1)
    bg.inputs[1].default_value = 1.0; sc.render.film_transparent = transparent; sc.render.resolution_x, sc.render.resolution_y = w, h; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.render.filepath = path; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Punchy'; bpy.ops.render.render(write_still=True)

def oil(im, r=5, passes=1):
    """Kuwahara filter: flat patches with crisp edges, i.e. brush strokes."""
    a = np.asarray(im.convert('RGB'), dtype=np.float32) / 255
    for _ in range(passes):
        g = a.mean(2); pad = lambda x: np.pad(x, ((r, r), (r, r)) + ((0, 0),) * (x.ndim - 2), mode='edge')
        def boxsum(x): p = pad(x); c = np.cumsum(np.cumsum(np.pad(p, ((1, 0), (1, 0)) + ((0, 0),) * (x.ndim - 2)), 0), 1); k = r + 1; H, W = x.shape[:2]; f = lambda oy, ox: c[oy + k:oy + k + H, ox + k:ox + k + W] - c[oy:oy + H, ox + k:ox + k + W] - c[oy + k:oy + k + H, ox:ox + W] + c[oy:oy + H, ox:ox + W]; return [f(oy, ox) / k ** 2 for oy in (0, r) for ox in (0, r)]
        m = boxsum(a); mg = boxsum(g); m2 = boxsum(g * g); v = np.stack([s - q * q for s, q in zip(m2, mg)]); i = v.argmin(0); a = np.choose(i[..., None], m)
    rr = np.random.default_rng(2); n = np.asarray(Image.fromarray((rr.random(a.shape[:2]) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32) / 255 - .5; a = a * (1 + n[..., None] * .5); return Image.fromarray((np.clip(a, 0, 1) * 255).astype('uint8'))

def finca():
    start('finca'); g = [mat(f'hill{i}', c, .95, 0, vary=.14, vscale=.35 + i * .1) for i, c in enumerate(('#5c8f3a', '#6fa443', '#4d7f49', '#5f8a7a', '#7fa0ae'))]
    def hill(cx, cz, w, d, h, m, s): return grid(1, 1, 70, 40, lambda u, v: (cx + (u - .5) * w, h * math.exp(-((u - .5) * 3.2) ** 2 - ((v - .5) * 2.6) ** 2) + .5 * h * .3 * mnoise.noise(Vector((u * 5 + s, v * 4, s))) - .3, cz + (v - .5) * d), m)
    grid(1, 1, 90, 90, lambda u, v: ((u - .5) * 220, .5 * mnoise.noise(Vector((u * 22, v * 14, 1))) * (v > .3), (v - .9) * 130), g[1]); hill(-14, -30, 40, 22, 9, g[2], 1); hill(16, -34, 46, 22, 12, g[2], 2); hill(0, -60, 90, 30, 20, g[3], 3); hill(-30, -85, 110, 30, 30, g[4], 4); hill(40, -90, 110, 30, 34, g[4], 5)
    wh = mat('lime', '#fbf6ea', .9, 0, vary=.04); red = mat('tile', '#b5512e', .85, 0, vary=.16, vscale=9); gr = mat('green', '#2f7a4f', .6); yl = mat('sill', '#e0a32e', .6); x0 = 2.5
    box((x0, 1.5, -9), (7.2, 2.6, 4), wh, .02); prism([(-3.1, 2.6), (3.6, 2.6), (.2, 4.4)], 8.6, red, 'zy', x0, .05); [o for o in [bpy.context.scene.collection.objects[-1]]][0].data.transform(Matrix.Translation(V((0, 0, -9)))); box((x0, .3, -6.3), (7.6, .25, 1.7), yl, .02)
    for i in range(5): cyl((x0 - 3.4 + i * 1.7, 1.55, -5.6), .09, 2.3, gr)
    for i in (-2.2, 0, 2.2): box((x0 + i, 1.45, -6.98), (.9, 1.3 if i else 2, .08), gr, .01); box((x0 + i, 1.45, -6.96), (1.1, .12, .1), yl, .01)
    box((x0, .75, -5.6), (6.8, .08, .08), gr, .01); leaf = mat('palm', '#3f8a3a', .8, 0, vary=.2)
    def palm(x, z, h, s=1):
        tube([(x, -.5, z), (x + .15 * s, h * .5, z), (x, h, z)], .16 * s, mat('trunk', '#cfc5b0', .8, 0, vary=.1), 10, taper=[1.2, .8, .7])
        for i in range(13):
            a = i * 2 * math.pi / 13 + x; L = 2.4 * s; grid(1, 1, 8, 2, lambda u, v: (x + math.cos(a) * u * L - math.sin(a) * (v - .5) * .7 * s * math.sin(math.pi * (u * .9 + .08)), h + .9 * s * math.sin(u * 2.2) - 1.7 * s * u * u - abs(v - .5) * .3, z + math.sin(a) * u * L + math.cos(a) * (v - .5) * .7 * s * math.sin(math.pi * (u * .9 + .08))), leaf)
    palm(-4.6, -11, 6.6, .95); palm(-8.2, -15, 7.6, 1.05); palm(8.8, -14, 6.8, .95); palm(-13, -22, 8.6, 1.1); palm(14, -22, 9, 1.1)
    bush = mat('coffee', '#2f6b34', .8, 0, vary=.25, vscale=3)
    r = random.Random(3)
    for j in range(5):
        for i in range(22):
            o = sphere((-15 + i * .78 + r.uniform(-.15, .15), .20, -1.2 - j * 1.1), .36, bush, (1, 1.1, 1), 16, 10); modify(o, 'DISPLACE', texture=clouds(.16), strength=.30)
            for k in range(5): a = r.uniform(0, 6.3); sphere((-15 + i * .78 + .3 * math.cos(a), .30 + r.uniform(0, .25), -1.2 - j * 1.1 + .3 * abs(math.sin(a))), .035, mat('cherry', '#c8202f', .4), n=8, k=6)
    box((7.5, .7, -4.2), (1.5, .8, .9), mat('willys', '#b3261e', .4), .1); box((7.3, 1.3, -4.2), (.9, .6, .85), mat('canvas_', '#d9c79a', .8), .08); [cyl((7.5 + dx, .32, -4.2 + dz), .3, .2, black(.8), 'z') for dx in (-.5, .5) for dz in (-.45, .45)]
    p = os.path.join(TMP, 'finca_raw.png'); render(p, 1024, 666, (-1.5, 3.4, 9), (1.2, 3.3, -10), 34, 40, sky=('#ffe2a8', '#ffc27a', '#f0a07a', '#8fb7d8'), sun=(58, 0, 38), power=4.2, col='#ffd9a0')
    im = oil(Image.open(p), 5, 2); d = ImageDraw.Draw(im); d.text((900, 630), 'abuela ’94', font=font('caveat-700', 34), fill='#5a2a1a', anchor='mm'); im.resize((768, 500), Image.LANCZOS).save(os.path.join(TMP, 'art_finca.png'))

def toronto():
    W, H = 1024, 1500; im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im); stops = ['#0f2a4a', '#1f4f72', '#d9704a', '#f2a65a', '#f7d08a']
    c = [tuple(int(s[i:i + 2], 16) for i in (1, 3, 5)) for s in stops]
    for y in range(1010): t = y / 1010 * (len(c) - 1); i = min(int(t), len(c) - 2); f = t - i; d.line((0, y, W, y), tuple(int(c[i][k] * (1 - f) + c[i + 1][k] * f) for k in range(3)))
    d.ellipse((560, 560, 860, 860), fill='#fbe3a4'); r = random.Random(8)
    def tower(x, w, h, col, win): d.rectangle((x, 1010 - h, x + w, 1010), fill=col); [d.rectangle((x + 8 + i * 18, 1010 - h + 14 + j * 24, x + 17 + i * 18, 1010 - h + 26 + j * 24), fill=win if r.random() < .55 else col) for i in range((w - 10) // 18) for j in range((h - 20) // 24)]
    for x, w, h in ((0, 110, 330), (120, 90, 470), (214, 120, 380), (640, 120, 430), (764, 84, 560), (852, 110, 390), (960, 80, 480)): tower(x, w, h, '#17324f', '#f7d08a')
    d.polygon([(452, 1010), (486, 420), (506, 420), (540, 1010)], fill='#eadfc6'); d.polygon([(496, 420), (506, 420), (540, 1010), (510, 1010)], fill='#c9b88f'); d.rounded_rectangle((428, 392, 564, 436), 20, fill='#f4ecd8'); d.rounded_rectangle((444, 432, 548, 456), 10, fill='#b3261e'); d.polygon([(480, 392), (512, 392), (500, 300), (492, 300)], fill='#eadfc6'); d.line((496, 300, 496, 170), fill='#eadfc6', width=7); d.ellipse((476, 330, 516, 356), fill='#f4ecd8')
    d.pieslice((250, 900, 470, 1120), 180, 360, fill='#eef1f0'); [d.arc((250 + i * 22, 900, 470 - i * 22, 1120), 180, 360, fill='#b9c3c8', width=3) for i in range(5)]
    d.rectangle((0, 1008, W, 1200), fill='#1d4a66'); [d.line((x, y, x + r.randint(40, 180), y), fill=r.choice(['#2f6a88', '#f2a65a', '#3a7d99']), width=4) for y in range(1022, 1196, 12) for x in [r.randint(-50, 960) for _ in range(5)]]
    d.polygon([(130, 1120), (330, 1120), (300, 1160), (160, 1160)], fill='#b3261e'); d.polygon([(226, 940), (226, 1108), (330, 1108)], fill='#f4ecd8'); d.polygon([(216, 970), (216, 1108), (140, 1108)], fill='#eadfc6')
    d.rectangle((0, 1196, W, H), fill='#f4ecd8'); d.text((W / 2, 1290), 'TORONTO', font=font('anton-400', 190), fill='#b3261e', anchor='mm'); d.text((W / 2, 1425), 'it’s not that cold', font=font('yellowtail-400', 92), fill='#17324f', anchor='mm')
    a = np.asarray(im.filter(ImageFilter.GaussianBlur(.8)), dtype=np.float32); n = np.random.default_rng(4).normal(0, 9, a.shape[:2]); im = Image.fromarray(np.clip(a * .97 + 6 + n[..., None], 0, 255).astype('uint8')); im.resize((512, 750), Image.LANCZOS).save(os.path.join(TMP, 'art_toronto.png'))

def raccoon_art():
    start('racart'); b = load(os.path.join(RAW, 'raccoon_full.glb')); p = os.path.join(TMP, 'rac_raw.png'); render(p, 900, 1000, (-.10, .17, .75), (-.012, .108, .0), 62, 48, True, sky=('#8a94a0', '#c9d3da', '#eef2f4'), sun=(48, 0, -28), power=4)
    W, H = 1024, 1500; im = Image.new('RGB', (W, H)); d = ImageDraw.Draw(im)
    for y in range(H): t = y / H; d.line((0, y, W, y), (int(28 + 90 * t), int(52 + 70 * t), int(72 + 50 * t)))
    for i in range(24): a = i * 15; d.pieslice((-300, -20, 1324, 1604 - 0), a, a + 7.5, fill='#3f7480')
    rac = Image.open(p); s = 1.12; rac = rac.resize((int(900 * s), int(1000 * s))); im.paste(rac, (W // 2 - rac.width // 2, 120), rac); d = ImageDraw.Draw(im); d.rectangle((0, 1150, W, H), fill='#f4ecd8'); d.text((W / 2, 1245), 'BELIEVE IN YOURSELF', font=font('anton-400', 104), fill='#1f3a4a', anchor='mm'); d.text((W / 2, 1385), 'nobody else has the time', font=font('yellowtail-400', 88), fill='#b3261e', anchor='mm'); im.resize((512, 750), Image.LANCZOS).save(os.path.join(TMP, 'art_raccoon.png'))

if __name__ == '__main__':
    for f in (finca, toronto, raccoon_art):
        if len(sys.argv) < 2 or f.__name__ in sys.argv[1:]: f(); print('ART', f.__name__, flush=True)
