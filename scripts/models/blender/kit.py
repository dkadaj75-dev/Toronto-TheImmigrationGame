"""kit.py - the Blender side of `npm run models`.

A model is built from bevelled parts in metres with the game's axes: x right, y up, +z towards the
player, floor at y = 0. Materials are real-photo textures or procedural finishes with grime and
edge wear; everything is baked into one small texture set, so a whole washer costs one draw call.

`node(name, pivot)` starts a separately movable part (a door, a drawer). The Asset Editor's
"Moving parts" refer to it by name and it turns around `pivot`.
"""
import bpy, bmesh, math, os, random
from mathutils import Vector, Matrix, Euler, noise as mnoise

TEX = os.environ.get('CONDO_TEX', 'tex')
FONTS = os.environ.get('CONDO_FONTS', 'fonts')
OUT = os.environ.get('CONDO_OUT', 'public/models/kit')
TMP = os.environ.get('CONDO_TMP', '/tmp')
RAW = os.environ.get('CONDO_RAW', 'raw')

def V(p): return Vector((p[0], -p[2], p[1]))
def rgb(h):
    if not isinstance(h, str): return tuple(h[:3])
    return tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 if int(h[i:i + 2], 16) > 10 else int(h[i:i + 2], 16) / 255 / 12.92 for i in (1, 3, 5))

S = None
class State:
    def __init__(s, name): s.name, s.mats, s.nodes, s.cur = name, {}, {'body': (0, 0, 0)}, 'body'

def start(name):
    global S
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = State(name); random.seed(name)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('CONDO_THREADS', '2'))
    sc.view_settings.view_transform = 'Standard'
    return S
def node(name, pivot=None):
    if pivot is not None or name not in S.nodes: S.nodes[name] = pivot or (0, 0, 0)
    S.cur = name

# ---------------------------------------------------------------- materials
def mat(name, color='#ffffff', rough=.5, metal=0., tex=None, size=1., grain=None, mix=1., vary=.05, vscale=3.,
        bump=0., grime=0., wear=None, brushed=0., speck=0., stain=None, kind='bake', emit=0., alpha=1., image=None, bscale=60.):
    """tex: a finish in CONDO_TEX, `size` metres per repeat, `grain` 'x'|'y'|'z' = direction of the wood.
    grime 0..1 darkens corners, wear=(color, amount[, rough, metal]) rubs the edges bare."""
    if name in S.mats: return S.mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N, L = nt.nodes, nt.links; N.clear()
    m['kind'] = kind; S.mats[name] = m
    def n(t, **k):
        x = N.new(t)
        for a, b in k.items(): setattr(x, a, b)
        return x
    out = n('ShaderNodeOutputMaterial'); bsdf = n('ShaderNodeBsdfPrincipled'); L.new(bsdf.outputs[0], out.inputs[0])
    if kind != 'bake':
        bsdf.inputs['Base Color'].default_value = (*rgb(color), 1); bsdf.inputs['Roughness'].default_value = rough; bsdf.inputs['Metallic'].default_value = metal
        if image:
            t = n('ShaderNodeTexImage', image=image if not isinstance(image, str) else bpy.data.images.load(image)); L.new(t.outputs[0], bsdf.inputs['Base Color'])
            if kind == 'cut': L.new(t.outputs[1], bsdf.inputs['Alpha'])
            if emit: L.new(t.outputs[0], bsdf.inputs['Emission Color'])
        elif emit: bsdf.inputs['Emission Color'].default_value = (*rgb(color), 1)
        bsdf.inputs['Emission Strength'].default_value = emit
        if alpha < 1: bsdf.inputs['Alpha'].default_value = alpha; m.surface_render_method = 'BLENDED'
        return m
    geo = n('ShaderNodeNewGeometry')
    def math_(op, a, b=None, clamp=False):
        x = n('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            else: L.new(v, x.inputs[i])
        return x.outputs[0]
    def mix_(f, a, b, blend='MIX'):
        x = n('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, (int, float)): x.inputs[i].default_value = v
            elif isinstance(v, tuple): x.inputs[i].default_value = (*v[:3], 1)
            else: L.new(v, x.inputs[i])
        return x.outputs[2]
    def noise(scale, detail=4., stretch=None, rough_=.55):
        x = n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value = scale; x.inputs['Detail'].default_value = detail; x.inputs['Roughness'].default_value = rough_
        src = geo.outputs['Position']
        if stretch: mp = n('ShaderNodeMapping'); mp.inputs['Scale'].default_value = stretch; L.new(src, mp.inputs[0]); src = mp.outputs[0]
        L.new(src, x.inputs['Vector']); return x.outputs[0]
    col, r, nrm = rgb(color), rough, None
    if tex:
        base = os.path.join(TEX, tex + '_base.png'); mp = n('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size,) * 3
        mp.inputs['Location'].default_value = (random.random(), random.random(), random.random())
        # Box mapping reads the picture's x along world x (or y on side faces): turn it so the grain follows.
        if grain == 'x': mp.inputs['Rotation'].default_value = (0, 0, 0)
        elif grain == 'y': mp.inputs['Rotation'].default_value = (0, math.pi / 2, 0)   # game y = Blender z
        elif grain == 'z': mp.inputs['Rotation'].default_value = (0, 0, math.pi / 2)
        L.new(geo.outputs['Position'], mp.inputs[0])
        def img(suffix, cs):
            p = os.path.join(TEX, f'{tex}_{suffix}.png')
            i = bpy.data.images.load(p, check_existing=True); i.colorspace_settings.name = cs
            t = n('ShaderNodeTexImage', image=i, projection='BOX', projection_blend=.15); L.new(mp.outputs[0], t.inputs[0]); return t.outputs[0]
        c = img('base', 'sRGB'); col = mix_(mix, rgb(color), mix_(1., c, rgb(color), 'MULTIPLY')) if mix < 1 else mix_(1., c, rgb(color), 'MULTIPLY')
        sep = n('ShaderNodeSeparateColor'); L.new(img('orm', 'Non-Color'), sep.inputs[0]); r = math_('MULTIPLY', sep.outputs[1], rough * 2, True)
        if bump: bw = n('ShaderNodeRGBToBW'); L.new(c, bw.inputs[0]); nrm = bw.outputs[0]
    if vary:
        f = math_('ADD', math_('MULTIPLY', math_('SUBTRACT', noise(vscale), .5), vary * 4), 1.)
        cmb = n('ShaderNodeCombineColor'); [L.new(f, cmb.inputs[i]) for i in range(3)]
        col = mix_(1., col, cmb.outputs[0], 'MULTIPLY'); r = math_('ADD', r, math_('MULTIPLY', math_('SUBTRACT', noise(vscale * 4), .5), vary * 2), True)
    if brushed:
        st = noise(240, 2., {'x': (.02, 1, 1), 'y': (1, 1, .02), 'z': (1, .02, 1)}[grain or 'x'])
        f = math_('ADD', math_('MULTIPLY', math_('SUBTRACT', st, .5), brushed), 1.); cmb = n('ShaderNodeCombineColor'); [L.new(f, cmb.inputs[i]) for i in range(3)]
        col = mix_(1., col, cmb.outputs[0], 'MULTIPLY'); r = math_('ADD', r, math_('MULTIPLY', math_('SUBTRACT', st, .5), brushed), True)
    if speck:
        ramp = n('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = .60; ramp.color_ramp.elements[1].position = .66
        L.new(noise(170, 1.), ramp.inputs[0]); col = mix_(math_('MULTIPLY', ramp.outputs[0], speck), col, tuple(v * .25 for v in rgb(color)))
    if stain: # (color, amount, scale)
        ramp = n('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].position = .5; ramp.color_ramp.elements[1].position = .68
        L.new(noise(stain[2] if len(stain) > 2 else 5, 8., None, .7), ramp.inputs[0]); col = mix_(math_('MULTIPLY', ramp.outputs[0], stain[1]), col, rgb(stain[0])); r = math_('ADD', r, math_('MULTIPLY', ramp.outputs[0], .2 * stain[1]), True)
    mt = metal
    if grime:
        ao = n('ShaderNodeAmbientOcclusion', samples=6); ao.inputs['Distance'].default_value = .09
        k = math_('MULTIPLY', math_('SUBTRACT', 1., ao.outputs[1]), math_('ADD', noise(14, 6.), .35), True); k = math_('MULTIPLY', k, grime * 1.5, True)
        col = mix_(k, col, (.035, .026, .018)); r = math_('ADD', r, math_('MULTIPLY', k, .35), True)
    if wear:
        bv = n('ShaderNodeBevel', samples=6); bv.inputs[0].default_value = .012
        dot = n('ShaderNodeVectorMath', operation='DOT_PRODUCT'); L.new(bv.outputs[0], dot.inputs[0]); L.new(geo.outputs['Normal'], dot.inputs[1])
        e = math_('MULTIPLY', math_('SUBTRACT', 1., dot.outputs[1]), 9.); e = math_('MULTIPLY', e, math_('MULTIPLY', math_('SUBTRACT', noise(26, 6.), .38), 6., True), True); e = math_('MULTIPLY', e, wear[1], True)
        col = mix_(e, col, rgb(wear[0])); r = math_('ADD', math_('MULTIPLY', r, math_('SUBTRACT', 1., e)), math_('MULTIPLY', e, wear[2] if len(wear) > 2 else .6)); mt = math_('ADD', metal, math_('MULTIPLY', e, (wear[3] if len(wear) > 3 else 0) - metal), True)
    for sock, v in (('Base Color', col), ('Roughness', r), ('Metallic', mt)):
        if isinstance(v, (int, float)): bsdf.inputs[sock].default_value = v
        elif isinstance(v, tuple): bsdf.inputs[sock].default_value = (*v[:3], 1)
        else: L.new(v, bsdf.inputs[sock])
    if bump:
        b = n('ShaderNodeBump'); b.inputs['Strength'].default_value = min(1., bump); b.inputs['Distance'].default_value = .004 * bump
        L.new(nrm if nrm else noise(bscale, 6.), b.inputs['Height']); L.new(b.outputs[0], bsdf.inputs['Normal']); m['bump'] = 1
    return m
def glass(name='glass', color='#cfe3ea', alpha=.28, rough=.05): return mat(name, color, rough, 0, kind='glass', alpha=alpha)
def glow(name, color, strength=1.4, base=None):
    """A lit surface. `base`: what it looks like without its own light (default: the same colour)."""
    m = mat(name, color, .5, 0, kind='glow', emit=strength)
    if base:
        for x in m.node_tree.nodes:
            if x.type == 'BSDF_PRINCIPLED': x.inputs['Base Color'].default_value = (*rgb(base), 1)
    return m
def picture(name, path_or_image, rough=.55, emit=0., cut=False): return mat(name, '#ffffff', rough, 0, kind='cut' if cut else 'picture', image=path_or_image, emit=emit)

# ---------------------------------------------------------------- geometry
def _add(me_or_ob, m, name='p'):
    ob = me_or_ob if isinstance(me_or_ob, bpy.types.Object) else bpy.data.objects.new(name, me_or_ob)
    if ob.name not in bpy.context.scene.collection.all_objects: bpy.context.scene.collection.objects.link(ob)
    if m is not None: ob.data.materials.clear(); ob.data.materials.append(m)
    ob['node'] = S.cur; return ob
def _bm(fill, m, bevel=0., seg=2, smooth=40, clamp=True, angle=30):
    bm = bmesh.new(); fill(bm); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel:
        ed = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle)]
        bmesh.ops.bevel(bm, geom=ed, offset=bevel, segments=seg, profile=.5, affect='EDGES', clamp_overlap=clamp)
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free(); ob = _add(me, m)
    return shade(ob, smooth)
def shade(ob, angle=40):
    me = ob.data; me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    bm = bmesh.new(); bm.from_mesh(me)
    for e in bm.edges: e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(angle))
    bm.to_mesh(me); bm.free(); return ob
def turn(ob, deg, about=(0, 0, 0)):
    """Rotate by game-axis degrees (x, y, z) around a game-space point."""
    x, y, z = (math.radians(v) for v in deg); R = Matrix.Rotation(y, 4, 'Z') @ Matrix.Rotation(-z, 4, 'Y') @ Matrix.Rotation(x, 4, 'X')
    p = V(about); M = Matrix.Translation(p) @ R @ Matrix.Translation(-p)
    for o in (ob if isinstance(ob, (list, tuple)) else [ob]): o.data.transform(M @ o.matrix_basis); o.matrix_basis.identity()
    return ob
def move(ob, d):
    for o in (ob if isinstance(ob, (list, tuple)) else [ob]): o.data.transform(Matrix.Translation(V(d)))
    return ob
def scale(ob, s, about=(0, 0, 0)):
    s = (s, s, s) if isinstance(s, (int, float)) else s; p = V(about)
    M = Matrix.Translation(p) @ Matrix.Diagonal((s[0], s[2], s[1], 1)) @ Matrix.Translation(-p)
    for o in (ob if isinstance(ob, (list, tuple)) else [ob]): o.data.transform(M)
    return ob
def copy(ob, d=(0, 0, 0)):
    c = ob.copy(); c.data = ob.data.copy(); bpy.context.scene.collection.objects.link(c); c['node'] = S.cur; return move(c, d)

def box(c, s, m, r=.008, seg=2, taper=None):
    """Bevelled box: centre, size. taper = (x, z) scale of the top face."""
    def f(bm):
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            tx, tz = (taper if taper and v.co.z > 0 else (1, 1)); v.co = Vector((v.co.x * s[0] * tx, v.co.y * s[2] * tz, v.co.z * s[1])) + V(c)
    return _bm(f, m, min(r, min(s) * .48), seg)
def cyl(c, r, h, m, axis='y', r2=None, b=.004, n=40, seg=2, caps=True):
    def f(bm):
        bmesh.ops.create_cone(bm, cap_ends=caps, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h)
        R = {'y': Matrix(), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}[axis]
        bmesh.ops.transform(bm, matrix=Matrix.Translation(V(c)) @ R, verts=bm.verts)
    return _bm(f, m, b, seg, angle=50)
def lathe(profile, m, c=(0, 0, 0), n=48, smooth=40, axis='y', arc=360):
    """Turn (radius, height) points around an axis through c."""
    def f(bm):
        rings = []; k = n if arc == 360 else n + 1
        for r, y in profile:
            rings.append([bm.verts.new((r * math.cos(math.radians(arc) * i / n), r * math.sin(math.radians(arc) * i / n), y)) for i in range(k)] if r > 1e-6 else [bm.verts.new((0, 0, y))])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % k
                if len(a) == 1 and len(b) == 1: continue
                if len(a) == 1: bm.faces.new((a[0], b[i], b[j]))
                elif len(b) == 1: bm.faces.new((a[i], a[j], b[0]))
                else: bm.faces.new((a[i], a[j], b[j], b[i]))
        R = {'y': Matrix(), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'z': Matrix.Rotation(math.pi / 2, 4, 'X')}[axis]
        bmesh.ops.transform(bm, matrix=Matrix.Translation(V(c)) @ R, verts=bm.verts)
    return _bm(f, m, 0, smooth=smooth)
def sphere(c, r, m, s=(1, 1, 1), n=32, k=16):
    def f(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=k, radius=r)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(V(c)) @ Matrix.Diagonal((s[0], s[2], s[1], 1)), verts=bm.verts)
    return _bm(f, m, 0, smooth=80)
def tube(points, r, m, n=10, closed=False, res=6, smooth=True, taper=None):
    cu = bpy.data.curves.new('t', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = max(1, n // 4 - 1) if n > 6 else 0; cu.use_fill_caps = True; cu.resolution_u = res
    if smooth:
        sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(points) - 1)
        for i, (p, b) in enumerate(zip(points, sp.bezier_points)): b.co = V(p); b.handle_left_type = b.handle_right_type = 'AUTO'; b.radius = taper[i] if taper else 1
    else:
        sp = cu.splines.new('POLY'); sp.points.add(len(points) - 1)
        for i, (p, b) in enumerate(zip(points, sp.points)): b.co = (*V(p), 1); b.radius = taper[i] if taper else 1
    sp.use_cyclic_u = closed; ob = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
    return shade(_add(me, m), 50)
def prism(outline, depth, m, plane='xy', at=0., r=.004, seg=2, holes=(), smooth=40):
    """Extrude a 2-D outline. plane 'xy' = seen from the front, 'xz' = seen from above, 'zy' = seen from the side."""
    cu = bpy.data.curves.new('s', 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'; cu.extrude = max(depth / 2 - r, 1e-4); cu.bevel_depth = r; cu.bevel_resolution = seg - 1; cu.offset = -r
    for pts in (outline, *holes):
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = True
        for p, b in zip(pts, sp.points): b.co = (p[0], p[1], 0, 1)
    ob = bpy.data.objects.new('s', cu); bpy.context.scene.collection.objects.link(ob); me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
    # curve plane (u, v) with depth along w → game axes
    M = {'xy': Matrix(((1, 0, 0, 0), (0, 0, -1, -at), (0, 1, 0, 0), (0, 0, 0, 1))),
         'xz': Matrix(((1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 1, at), (0, 0, 0, 1))),
         'zy': Matrix(((0, 0, 1, at), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))}[plane]
    me.transform(M); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return shade(_add(me, m), smooth)
def rrect(w, h, r, c=(0, 0), n=6):
    pts = []
    for sx, sy, a in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1): t = math.radians(a + 90 * i / n); pts.append((c[0] + sx * (w / 2 - r) + r * math.cos(t), c[1] + sy * (h / 2 - r) + r * math.sin(t)))
    return pts
def circle(r, c=(0, 0), n=40): return [(c[0] + r * math.cos(2 * math.pi * i / n), c[1] + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
def text(s, c, size, m, depth=.01, font='roboto-condensed-700', align='CENTER', r=0.001, tilt=0, res=3):
    cu = bpy.data.curves.new('x', 'FONT'); cu.body = s; cu.font = bpy.data.fonts.load(os.path.join(FONTS, font + '.ttf'), check_existing=True); cu.size = size; cu.extrude = depth / 2; cu.bevel_depth = r; cu.bevel_resolution = 1; cu.resolution_u = res
    cu.align_x = align; cu.align_y = 'CENTER'; ob = bpy.data.objects.new('x', cu); bpy.context.scene.collection.objects.link(ob)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
    me.transform(Matrix.Translation(V(c)) @ Matrix.Rotation(math.pi / 2 - math.radians(tilt), 4, 'X')); return shade(_add(me, m), 40)
def card(c, w, h, m, face='z', tilt=0., turn_=0.):
    """A flat picture. face = the game axis it looks along ('z' front, 'y' up, '-z' back, 'x', '-x')."""
    me = bpy.data.meshes.new('card'); me.from_pydata([(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='UVMap')
    for i, t in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))): uv.data[i].uv = t
    R = {'z': Matrix(), '-z': Matrix.Rotation(math.pi, 4, 'Z'), 'x': Matrix.Rotation(math.pi / 2, 4, 'Z'), '-x': Matrix.Rotation(-math.pi / 2, 4, 'Z'), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X')}[face]
    me.transform(Matrix.Translation(V(c)) @ R @ Matrix.Rotation(math.radians(turn_), 4, 'Y') @ Matrix.Rotation(math.radians(-tilt), 4, 'X')); return _add(me, m)
def cut(ob, tool, op='DIFFERENCE', keep=False):
    md = ob.modifiers.new('b', 'BOOLEAN'); md.object = tool; md.operation = op; md.solver = 'EXACT'
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); ob.modifiers.clear(); ob.data = me
    if not keep: bpy.data.objects.remove(tool)
    return shade(ob, 35)
def modify(ob, kind, **k):
    md = ob.modifiers.new('m', kind)
    for a, b in k.items(): setattr(md, a, b)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); ob.modifiers.clear(); ob.data = me; return ob
def grid(w, h, nx, ny, f, m, thickness=0., uv=True):
    """A sheet w × h sampled nx × ny; f(u, v) → game point. For cloth, water, screens."""
    me = bpy.data.meshes.new('g'); vs = [V(f(i / nx, j / ny)) for j in range(ny + 1) for i in range(nx + 1)]
    fs = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    me.from_pydata(vs, [], fs); u = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        for li, vi in zip(p.loop_indices, p.vertices): u.data[li].uv = ((vi % (nx + 1)) / nx, (vi // (nx + 1)) / ny)
    ob = _add(me, m); shade(ob, 80)
    if thickness: modify(ob, 'SOLIDIFY', thickness=thickness, offset=0); shade(ob, 60)
    return ob
def cloth(ob, frames=60, pins=None, wind=None, mass=.3, stiff=8, colliders=(), gravity=1.):
    """Let real cloth physics settle a sheet; `pins(game point)` → 0..1 holds it in place."""
    sc = bpy.context.scene; vg = ob.vertex_groups.new(name='pin')
    for v in ob.data.vertices:
        p = v.co; w = pins((p.x, p.z, -p.y)) if pins else 0
        if w: vg.add([v.index], w, 'REPLACE')
    md = ob.modifiers.new('c', 'CLOTH'); st = md.settings; st.quality = 8; st.mass = mass; st.vertex_group_mass = 'pin'; st.tension_stiffness = st.compression_stiffness = 15; st.bending_stiffness = stiff * .1; st.air_damping = 1.5; st.effector_weights.gravity = gravity
    md.collision_settings.use_self_collision = False; md.collision_settings.distance_min = .006
    for c in colliders: c.modifiers.new('col', 'COLLISION'); c.collision.thickness_outer = .008
    if wind: e = bpy.data.objects.new('w', None); sc.collection.objects.link(e); e.location = V((-1, 0, .4)); e.rotation_euler = Vector(V(wind)).to_track_quat('Z', 'Y').to_euler(); bpy.context.view_layer.objects.active = e; e.select_set(True); bpy.ops.object.forcefield_toggle(); e.field.type = 'WIND'; e.field.strength = 380; e.field.noise = 4
    md.point_cache.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); ob.modifiers.clear(); ob.data = me
    for c in colliders: c.modifiers.clear()
    if wind: bpy.data.objects.remove(e)
    return shade(ob, 80)
def load(path, m=None, name=None):
    """Bring in a finished GLB (a scan) as part of a model. Its own textures stay sharp."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=path); new = [o for o in bpy.data.objects if o not in before]; res = []
    for o in new:
        if o.type != 'MESH': continue
        base = o.data.copy(); base.transform(o.matrix_world)
        for k, mm in enumerate(base.materials):          # one object per material: plain colours get baked, photos stay
            me = base.copy(); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != k], context='FACES')
            for f in bm.faces: f.material_index = 0
            n_ = len(bm.faces); bm.to_mesh(me); bm.free(); me.materials.clear(); me.materials.append(m or mm)
            if not n_: continue
            c = bpy.data.objects.new('scan', me); bpy.context.scene.collection.objects.link(c); c['node'] = S.cur; res.append(c)
            if mm and 'kind' not in mm:
                tex = [x for x in mm.node_tree.nodes if x.type == 'TEX_IMAGE'] if mm.use_nodes else []; mm['kind'] = 'scan' if tex else 'bake'
    for o in new: bpy.data.objects.remove(o)
    return res

def raw(name): return load(os.path.join(RAW, name + '.glb'))
def carve(obs, lo, hi, pieces=False, delete=False):
    """Take the region lo..hi out of a scan and give it to the current node. pieces=True takes only
    whole connected pieces that fit inside, otherwise the mesh is cut clean along the box."""
    INF = 90; made = []; a, b = V(lo), V(hi); lo_, hi_ = Vector(map(min, a, b)), Vector(map(max, a, b))
    for ob in obs:
        bm = bmesh.new(); bm.from_mesh(ob.data)
        if pieces:
            seen, take = set(), set()
            weld = {}
            for v in bm.verts: weld.setdefault(tuple(round(x, 4) for x in v.co), []).append(v)
            for f in bm.faces:
                if f in seen: continue
                stack, comp = [f], []; seen.add(f)
                while stack:
                    g = stack.pop(); comp.append(g)
                    for v in g.verts:
                        for w in weld[tuple(round(x, 4) for x in v.co)]:
                            for h in w.link_faces:
                                if h not in seen: seen.add(h); stack.append(h)
                if all(lo_[k] - 1e-3 <= v.co[k] <= hi_[k] + 1e-3 for g in comp for v in g.verts for k in range(3)): take.update(comp)
            inside = [f in take for f in bm.faces]
        else:
            for k in range(3):
                for val, s_ in ((lo_[k], -1), (hi_[k], 1)):
                    if abs(val) >= INF: continue
                    n = Vector((0, 0, 0)); n[k] = 1; bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * val, plane_no=n, dist=1e-6)
            inside = [all(lo_[k] - 1e-5 <= f.calc_center_median()[k] <= hi_[k] + 1e-5 for k in range(3)) for f in bm.faces]
        if not any(inside): bm.free(); continue
        bm.faces.ensure_lookup_table(); part = bm.copy(); part.faces.ensure_lookup_table()
        bmesh.ops.delete(part, geom=[f for f, i in zip(part.faces, inside) if not i], context='FACES'); bmesh.ops.delete(bm, geom=[f for f, i in zip(bm.faces, inside) if i], context='FACES')
        me = bpy.data.meshes.new('carved'); part.to_mesh(me); part.free(); bm.to_mesh(ob.data); bm.free()
        for m in ob.data.materials: me.materials.append(m)
        c = bpy.data.objects.new('scan', me); bpy.context.scene.collection.objects.link(c); c['node'] = S.cur; made.append(c)
    if delete:
        for c in made: bpy.data.objects.remove(c)
        return
    if not made: print('  ! carve found nothing', lo, hi)
    return made
def rematerial(obs, old, new):
    for o in obs:
        for i, m in enumerate(o.data.materials):
            if m and old in m.name: o.data.materials[i] = new
def liner(lo, hi, m, t=.012, open_='z'):
    """The inside of a cupboard: five thin walls around lo..hi, open to the front."""
    (x0, y0, z0), (x1, y1, z1) = lo, hi; cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
    box((cx, cy, z0 - t / 2), (x1 - x0 + 2 * t, y1 - y0 + 2 * t, t), m, .001, 1)
    for x in (x0 - t / 2, x1 + t / 2): box((x, cy, cz), (t, y1 - y0 + 2 * t, z1 - z0), m, .001, 1)
    for y in (y0 - t / 2, y1 + t / 2): box((cx, y, cz), (x1 - x0, t, z1 - z0), m, .001, 1)

# ---------------------------------------------------------------- baking and export
def _select(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
def finish(size=512, ao=.75, floor=True, out=None, samples=40, normal=None, quality=84, ao_dist=.35, path=None, margin=.004):
    sc = bpy.context.scene; obs = [o for o in sc.collection.all_objects if o.type == 'MESH']; kinds = lambda o: (o.data.materials[0].get('kind', 'bake') if o.data.materials and o.data.materials[0] else 'bake')
    joined = []
    baked = {nd: [o for o in obs if kinds(o) == 'bake' and o['node'] == nd] for nd in S.nodes}; other = [o for o in obs if kinds(o) != 'bake']
    for nd, grp in baked.items():
        if not grp: continue
        for o in grp:
            for u in list(o.data.uv_layers): o.data.uv_layers.remove(u)
        _select(grp)
        if len(grp) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o['node'] = nd; o.name = 'B_' + nd; joined.append(o)
    if joined:
        _select(joined); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=margin, correct_aspect=True, scale_to_bounds=False)
        bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin=margin, margin_method='FRACTION'); bpy.ops.object.mode_set(mode='OBJECT')
        mats = {m for o in joined for m in o.data.materials if m}; need = any(m.get('bump') for m in mats) if normal is None else normal
        imgs = {k: bpy.data.images.new(k, size, size, alpha=False, float_buffer=False, is_data=(k != 'base')) for k in ('base', 'orm', 'ao') + (('nrm',) if need else ())}
        fl = None
        if floor:
            me = bpy.data.meshes.new('fl'); me.from_pydata([(-9, -9, -.002), (9, -9, -.002), (9, 9, -.002), (-9, 9, -.002)], [], [(0, 1, 2, 3)]); fl = bpy.data.objects.new('fl', me); sc.collection.objects.link(fl)
        for o in other: o.hide_render = kinds(o) in ('glass', 'glow', 'cut')
        w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = ao_dist
        def target(key):
            for m in mats:
                nt = m.node_tree; t = nt.nodes.get('BAKE') or nt.nodes.new('ShaderNodeTexImage'); t.name = 'BAKE'; t.image = imgs[key]; nt.nodes.active = t
        def bake(key, kind, spp, **k): target(key); sc.cycles.samples = spp; _select(joined); bpy.ops.object.bake(type=kind, margin=6, use_clear=True, **k)
        def rewire(which):
            for m in mats:
                nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); out_ = next(x for x in nt.nodes if x.type == 'OUTPUT_MATERIAL'); em = nt.nodes.get('EM') or nt.nodes.new('ShaderNodeEmission'); em.name = 'EM'
                if which == 'base': src = b.inputs['Base Color']
                elif which == 'orm':
                    cc = nt.nodes.get('CC') or nt.nodes.new('ShaderNodeCombineColor'); cc.name = 'CC'; cc.inputs[0].default_value = 1
                    for i, s in ((1, 'Roughness'), (2, 'Metallic')):
                        if b.inputs[s].is_linked: nt.links.new(b.inputs[s].links[0].from_socket, cc.inputs[i])
                        else: cc.inputs[i].default_value = b.inputs[s].default_value
                    nt.links.new(cc.outputs[0], em.inputs[0]); nt.links.new(em.outputs[0], out_.inputs[0]); continue
                else: nt.links.new(b.outputs[0], out_.inputs[0]); continue
                for l in list(em.inputs[0].links): nt.links.remove(l)
                if src.is_linked: nt.links.new(src.links[0].from_socket, em.inputs[0])
                else: em.inputs[0].default_value = src.default_value
                nt.links.new(em.outputs[0], out_.inputs[0])
        rewire('base'); bake('base', 'EMIT', 6); rewire('orm'); bake('orm', 'EMIT', 4); rewire('back'); bake('ao', 'AO', samples)
        if need: bake('nrm', 'NORMAL', 6)
        import numpy as np
        px = {k: np.array(i.pixels[:], dtype=np.float32).reshape(size, size, 4) for k, i in imgs.items()}
        a = px['ao'][..., 0]; a = (a + np.roll(a, 1, 0) + np.roll(a, -1, 0) + np.roll(a, 1, 1) + np.roll(a, -1, 1)) / 5; a = np.clip(a * 1.12, 0, 1) ** 1.1
        # pixels of an sRGB image are display-referred: multiply there for a soft, painterly contact shade
        px['base'][..., :3] *= (1 - ao * .62 * (1 - a))[..., None]; px['orm'][..., 0] = a
        for k in ('base', 'orm'): imgs[k].pixels = px[k].ravel(); imgs[k].update()
        M = bpy.data.materials.new(S.name); M.use_nodes = True; nt = M.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); M['kind'] = 'final'
        def tx(k):
            p = os.path.join(TMP, f'{S.name}_{k}.png'); imgs[k].filepath_raw = p; imgs[k].file_format = 'PNG'; imgs[k].save(); i = bpy.data.images.load(p); i.name = f'{S.name}_{k}'
            i.colorspace_settings.name = 'sRGB' if k == 'base' else 'Non-Color'; t = nt.nodes.new('ShaderNodeTexImage'); t.image = i; return t
        nt.links.new(tx('base').outputs[0], b.inputs['Base Color']); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tx('orm').outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
        if need: nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tx('nrm').outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs['Normal'])
        for o in joined: o.data.materials.clear(); o.data.materials.append(M); [setattr(p, 'material_index', 0) for p in o.data.polygons]
        if fl: bpy.data.objects.remove(fl)
    final = []; loose = {nd: [o for o in joined + other if o['node'] == nd] for nd in S.nodes}
    for nd, pivot in S.nodes.items():
        grp = loose[nd]
        if not grp: continue
        for o in grp:
            if o.data.uv_layers: o.data.uv_layers[0].name = 'UVMap'
        _select(grp)
        if len(grp) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o.data.transform(Matrix.Translation(-V(pivot))); o.location = V(pivot); o.name = nd; o.data.name = nd; o.hide_render = False
        for k in list(o.keys()): del o[k]
        final.append(o)
    # moving parts ride with the body so one node carries the whole model
    for o in final:
        for m in o.data.materials:
            if m:
                for k in list(m.keys()): del m[k]
    _select(final); p = path or os.path.join(OUT, S.name + '.glb')
    bpy.ops.export_scene.gltf(filepath=p, use_selection=True, export_format='GLB', export_image_format='WEBP', export_image_quality=quality, export_yup=True, export_apply=True, export_animations=False, export_skins=False, export_morph=False, export_tangents=False, export_extras=False)
    tris = sum(len(t.vertices) - 2 for o in final for t in o.data.polygons); lo = [1e9] * 3; hi = [-1e9] * 3
    for o in final:
        for v in o.data.vertices:
            q = v.co + o.location; q = (q.x, q.z, -q.y)
            for k in range(3): lo[k] = min(lo[k], q[k]); hi[k] = max(hi[k], q[k])
    print(f"MODEL {S.name}: {'x'.join(f'{h - l:.2f}' for l, h in zip(lo, hi))} m, floor {lo[1]:.3f}, {tris} tris, {os.path.getsize(p) // 1024} KB, nodes {[o.name for o in final]}", flush=True)
    return p
