"""The living room, the projector and the light inside it. Metres, Z up; the screen stands at +Y.

blender -b -P room.py -- build            geometry -> .work/room.glb
blender -b -P room.py -- build bake [low] the same, plus the light atlases -> .work/*.png
blender -b -P room.py -- textures         tiling materials -> .work/tex-*.png

Light is baked as a basis, not as a picture. Every surface is grey while it bakes, so the three
colour channels can carry three different lamps at once: a = screen zones 0-2 (top row),
b = zones 3-5 (bottom row), c = floor lamp, window, light leaking out of the projector.
The page multiplies each channel by whatever that part of the slide is showing.
"""
import bpy, math, os, sys, random, json
import numpy as np
from mathutils import Vector, Matrix, noise

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '.work'); os.makedirs(OUT, exist_ok=True)
A = sys.argv[sys.argv.index('--') + 1:]; LOW = 'low' in A
R = random.Random(7)
SCREEN = dict(x=0.0, y=2.55, z=1.42, w=2.1, h=1.4)
PX, PY, PZ = .32, -1.2, .815  # underside of the projector
LX = PX - .0925  # the lens sits under the slot at nine o'clock, where a radial slide stands square to the light
ATLAS = {'room': [], 'near': []}
# grey reflectance while baking; real colours live in the page's material table
GREY = dict(paper=.32, parquet=.2, plaster=.72, trim=.6, rug=.3, sofa=.2, chair=.16, wood=.16, books=.3, brass=.4, shade=.6, curtain=.35, leaf=.1, pot=.5,
            shell=.05, alloy=.5, tray=.04, tabletop=.18, mug=.4, card=.55, case=.14, cat=.08, felt=.2, corn=.7, glass=.3, cable=.05, throw=.45, dark=.02, frame=.12, print=.4, steel=.5, rubber=.03, red=.25, mount=.6, nest=.3, wool=.4)
MATS = {}


def mat(n):
    if n not in MATS:
        m = bpy.data.materials.new(n); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']
        g = GREY[n]; p.inputs['Base Color'].default_value = (g, g, g, 1); p.inputs['Roughness'].default_value = 1; p.inputs['Specular IOR Level'].default_value = 0
        MATS[n] = m
    return MATS[n]


def add(name, vs, fs, m, atlas='room', loc=(0, 0, 0), rot=(0, 0, 0), smooth=None, uv=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in vs], [], fs); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = rot
    me.materials.append(mat(m)); ATLAS[atlas].append(o)
    if smooth is not None: shade(o, smooth)
    if uv:
        l = me.uv_layers.new(name='uv0')
        for p in me.polygons:
            for li, vi in zip(p.loop_indices, p.vertices): l.data[li].uv = uv[vi]
    return o


def shade(o, ang=35):
    for p in o.data.polygons: p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(ang))


def box(c, s, m, atlas='room', r=0., rot=(0, 0, 0), seg=2, name='box'):
    x, y, z = (k / 2 for k in s)
    vs = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    fs = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = add(name, vs, fs, m, atlas, c, rot)
    if r:
        b = o.modifiers.new('b', 'BEVEL'); b.width = r; b.segments = seg; b.limit_method = 'ANGLE'; o['smooth'] = 40
    return o


def lathe(prof, m, loc, atlas='room', v=48, rot=(0, 0, 0), ang=40, name='lathe'):
    n = len(prof); vs = []; fs = []
    for i in range(v):
        a = 2 * math.pi * i / v
        vs += [(r * math.cos(a), r * math.sin(a), z) for r, z in prof]
    for i in range(v):
        j = (i + 1) % v
        fs += [(i * n + k, j * n + k, j * n + k + 1, i * n + k + 1) for k in range(n - 1)]
    o = add(name, vs, fs, m, atlas, loc, rot); bm_clean(o); shade(o, ang); return o


def bm_clean(o):
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); bmesh.ops.dissolve_degenerate(b, dist=1e-6, edges=b.edges); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.to_mesh(o.data); b.free()


def tube(pts, r, m, atlas='room', v=10, name='tube', closed=False, taper=None, res=6):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; s = c.splines.new('NURBS'); s.points.add(len(pts) - 1)
    for i, (p, q) in enumerate(zip(s.points, pts)): p.co = (*q, 1); p.radius = taper(i / (len(pts) - 1)) if taper else 1
    s.use_endpoint_u = not closed; s.use_cyclic_u = closed; s.order_u = 4; c.bevel_depth = r; c.bevel_resolution = max(1, v // 4); c.resolution_u = res; c.use_fill_caps = True
    t = bpy.data.objects.new(name, c); bpy.context.collection.objects.link(t)
    me = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t)
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); me.materials.clear(); me.materials.append(mat(m)); ATLAS[atlas].append(o); shade(o, 60); return o


def cushion(c, s, m, rot=(0, 0, 0), puff=.5, seed=0, atlas='room', piping=True, n=16, wrinkle=.012):
    """A stuffed cushion: a superellipsoid, sagging and creased, with a corded seam."""
    vs = []; fs = []; idx = {}
    def P(u, v, w):
        d = Vector((u, v, w)); e = 5.5; k = (abs(u) ** e + abs(v) ** e + abs(w) ** e) ** (-1 / e); d = d * k
        q = Vector((d.x * s[0] / 2, d.y * s[1] / 2, d.z * s[2] / 2)); ax = min(range(3), key=lambda i: s[i])
        o = [i for i in range(3) if i != ax]; bulge = (1 - abs(d[o[0]]) ** 2.4) * (1 - abs(d[o[1]]) ** 2.4)
        q[ax] *= .72 + puff * bulge
        nn = noise.noise(q * 5 + Vector((seed * 3.1, 0, 0))) * wrinkle + noise.noise(q * 14 + Vector((0, seed * 1.7, 0))) * wrinkle * .45
        return q + d.normalized() * nn
    for ax in range(3):
        for sg in (-1, 1):
            g = []
            for i in range(n + 1):
                row = []
                for j in range(n + 1):
                    a, b = math.tan((i / n * 2 - 1) * .7854), math.tan((j / n * 2 - 1) * .7854); t = [0, 0, 0]; t[ax] = sg; t[(ax + 1) % 3] = a; t[(ax + 2) % 3] = b
                    k = tuple(round(x, 5) for x in t)
                    if k not in idx: idx[k] = len(vs); vs.append(P(*t))
                    row.append(idx[k])
                g.append(row)
            for i in range(n):
                for j in range(n):
                    q = (g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]); fs.append(q if sg > 0 else q[::-1])
    o = add('cushion', vs, fs, m, atlas, c, rot, smooth=180)
    if piping:
        ax = min(range(3), key=lambda i: s[i]); a, b = [i for i in range(3) if i != ax]; M = o.matrix_basis.copy(); pts = []
        for i in range(56):
            t = 2 * math.pi * i / 56; u = [0, 0, 0]; u[a] = math.cos(t); u[b] = math.sin(t); u[ax] = 1e-4; pts.append(M @ (P(*u) * 1.004))
        tube(pts, .0055, m, atlas, 6, closed=True, res=2)
    return o


def leaf(L, W, loc, rot):
    vs = []; fs = []; n = 9; uv = []
    for i in range(n + 1):
        t = i / n; w = W * math.sin(math.pi * t ** .8) ** .8 if 0 < i < n else .002; y = L * t; z = -.42 * L * t * t
        vs += [(-w, y, z + .22 * w), (-w * .5, y, z + .05 * w), (0, y, z), (w * .5, y, z + .05 * w), (w, y, z + .22 * w)]; uv += [(k / 4, t) for k in range(5)]
    for i in range(n):
        for k in range(4): a = 5 * i + k; fs.append((a, a + 1, a + 6, a + 5))
    add('leaf', vs, fs, 'leaf', 'room', loc, rot, 180, uv)


def room():
    H = 2.55; X = 2.4; Y0, Y1 = -3.2, 3.0
    add('floor', [(-X, Y0 - 2.6, 0), (X, Y0 - 2.6, 0), (X, Y1, 0), (-X, Y1, 0)], [(0, 1, 2, 3)], 'parquet')
    add('ceiling', [(-X, Y0, H), (X, Y0, H), (X, Y1, H), (-X, Y1, H)], [(3, 2, 1, 0)], 'plaster')
    wall = lambda a, b, z0=0, z1=H, m='paper': add('wall', [(*a, z0), (*b, z0), (*b, z1), (*a, z1)], [(0, 1, 2, 3)], m, uv=[(0, z0), ((Vector(b) - Vector(a)).length, z0), ((Vector(b) - Vector(a)).length, z1), (0, z1)])
    wall((-X, Y1), (X, Y1)); wall((X, Y1), (X, Y0))
    # left wall with a window in it
    wall((-X, Y0), (-X, .35)); wall((-X, 1.65), (-X, Y1)); wall((-X, .35), (-X, 1.65), 0, .85); wall((-X, .35), (-X, 1.65), 2.15, H)
    # back wall with a doorway we sometimes look through
    D0, D1 = -.62, .30
    wall((D0, Y0), (-X, Y0)); wall((X, Y0), (D1, Y0)); wall((D1, Y0), (D0, Y0), 2.05, H)
    for x in (D0, D1): box((x, Y0 - .06, 1.03), (.035, .16, 2.06), 'trim', r=.004)
    box(((D0 + D1) / 2, Y0 - .06, 2.05), (D1 - D0 + .035, .16, .035), 'trim', r=.004)
    for s in (0, -.12):
        for x in (D0 - .05, D1 + .05): box((x, Y0 + s + .005, 1.04), (.09, .022, 2.08), 'trim', r=.006)
        box(((D0 + D1) / 2, Y0 + s + .005, 2.1), (D1 - D0 + .19, .024, .09), 'trim', r=.006)
    # the far side of that wall, and the hall
    wall((-X, Y0 - .12), (D0, Y0 - .12), m='plaster'); wall((D1, Y0 - .12), (X, Y0 - .12), m='plaster')
    for a, b, n in (((-X, Y1), (X, Y1), (0, -1)), ((X, Y1), (X, Y0), (-1, 0)), ((-X, Y0), (-X, Y1), (1, 0))):
        L = (Vector(b) - Vector(a)).length; ang = math.atan2(b[1] - a[1], b[0] - a[0])
        box(((a[0] + b[0]) / 2 + n[0] * .009, (a[1] + b[1]) / 2 + n[1] * .009, .055), (L, .018, .11), 'trim', r=.005, rot=(0, 0, ang))
    # window: frame, night behind it, curtains half drawn
    for y in (.35, 1.0, 1.65): box((-X - .03, y, 1.5), (.07, .05, 1.36), 'trim', r=.006)
    for z in (.85, 1.62, 2.15): box((-X - .03, 1.0, z), (.07, 1.35, .05), 'trim', r=.006)
    box((-X + .05, 1.0, .83), (.2, 1.5, .03), 'trim', r=.006)
    def curtain(y0, y1, seed):
        vs = []; fs = []; n = 70; q = 10; uv = []
        for i in range(n + 1):
            for j in range(q + 1):
                t = i / n; z = .12 + (2.26 - .12) * j / q; fold = math.sin(t * math.pi * 2 * 7 + seed + .5 * math.sin(z * 2 + seed)) * (.028 + .012 * (1 - j / q))
                vs.append((-X + .13 + fold + .012 * noise.noise(Vector((t * 6, z * 2, seed))), y0 + (y1 - y0) * t + .01 * math.sin(z * 3 + t * 9), z)); uv.append((t * abs(y1 - y0) * 1.6, z))
        for i in range(n):
            for j in range(q): a = i * (q + 1) + j; fs.append((a, a + 1, a + q + 2, a + q + 1))
        add('curtain', vs, fs, 'curtain', smooth=180, uv=uv)
    curtain(.02, .66, 0.); curtain(1.42, 2.02, 2.)
    tube([(-X + .13, -.1, 2.29), (-X + .13, .7, 2.29), (-X + .13, 1.4, 2.29), (-X + .13, 2.12, 2.29)], .011, 'brass')
    # rug
    lathe([(0, .012), (1.22, .012), (1.26, .008), (1.27, 0)], 'rug', (-.05, 1.05, 0), v=72, name='rug')


def furniture():
    # sofa, seen mostly from behind: frame, three back cushions, two seats, arms
    sx, sy = -1.0, .5
    box((sx, sy, .23), (1.86, .80, .20), 'sofa', r=.03, seg=3)
    box((sx, sy - .36, .46), (1.80, .11, .52), 'sofa', r=.045, seg=4)
    for k in range(3): cushion((sx - .56 + k * .56, sy - .20 + .01 * k, .66), (.57, .21, .44), 'sofa', (-.16, .015 * (k - 1), 0), .42, k)
    for k in range(2): cushion((sx - .42 + k * .84, sy + .09, .40), (.83, .66, .19), 'sofa', (0, 0, 0), .42, 5 + k)
    for s in (-1, 1): cushion((sx + s * .94, sy - .02, .42), (.20, .84, .42), 'sofa', (0, 0, 0), .4, 9 + s)
    for a in (-.8, .8):
        for b in (-.32, .32): lathe([(0, 0), (.014, 0), (.022, .13), (0, .13)], 'wood', (sx + a, sy + b, 0), v=14)
    # a throw somebody has just got out from under: dropped over the back of the sofa and left to fall by itself
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); under = [o for o in bpy.context.scene.objects if o.type == 'MESH' and abs(o.matrix_world.translation.x) < 9 and any(m_ and m_.name.startswith('sofa') for m_ in o.data.materials)]
    cv, cf = [], []
    for o in under:
        e = o.evaluated_get(dg).to_mesh(); k = len(cv); cv += [tuple(o.matrix_world @ v.co) for v in e.vertices]; cf += [tuple(k + i for i in f.vertices) for f in e.polygons]
    me = bpy.data.meshes.new('under'); me.from_pydata(cv, [], cf); block = bpy.data.objects.new('under', me); bpy.context.collection.objects.link(block); c_ = block.modifiers.new('c', 'COLLISION'); block.collision.thickness_outer = .010; block.collision.cloth_friction = 60; block.collision.damping = .6
    n, q = 44, 104; TW, TL = .56, 1.30; uv = [(TW * i / n, TL * j / q) for i in range(n + 1) for j in range(q + 1)]
    # gathered a little across, and a touch askew: nobody hangs a throw with a ruler
    vs = [(sx + .30 + (u_ - TW / 2) * .93 * math.cos(.09) - (v_ - .60) * math.sin(.09) + .27, sy - .30 + (v_ - .60) * math.cos(.09) + (u_ - TW / 2) * .09, 1.02 + .022 * math.sin(u_ * 34 + 1.3 * math.sin(v_ * 6)) + .008 * math.sin(u_ * 71)) for u_, v_ in uv]
    fs = [(i * (q + 1) + j, (i + 1) * (q + 1) + j, (i + 1) * (q + 1) + j + 1, i * (q + 1) + j + 1) for i in range(n) for j in range(q)]
    me = bpy.data.meshes.new('drop'); me.from_pydata(vs, [], fs); drop = bpy.data.objects.new('drop', me); bpy.context.collection.objects.link(drop); cl = drop.modifiers.new('cloth', 'CLOTH'); st = cl.settings
    st.quality = 9; st.mass = .55; st.tension_stiffness = st.compression_stiffness = 22; st.shear_stiffness = 6; st.bending_stiffness = 1.3; st.air_damping = 2.2; st.tension_damping = st.compression_damping = 12; cl.collision_settings.distance_min = .006; cl.collision_settings.use_self_collision = True; cl.collision_settings.self_distance_min = .006; cl.collision_settings.friction = 40; cl.collision_settings.collision_quality = 4
    sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, 130; cl.point_cache.frame_start, cl.point_cache.frame_end = 1, 130
    kept = os.path.join(OUT, 'throw.npy')
    if not os.path.exists(kept):  # eight minutes; delete the file to let it fall again
        for fr in range(1, 131): sc.frame_set(fr)
        np.save(kept, np.array([tuple(v.co) for v in drop.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh().vertices]))
    vs = [tuple(float(k) for k in v) for v in np.load(kept)]; e = drop.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); print('THROW y %.2f..%.2f z %.2f..%.2f' % (min(v[1] for v in vs), max(v[1] for v in vs), min(v[2] for v in vs), max(v[2] for v in vs)), flush=True)
    for o in (drop, block): bpy.data.objects.remove(o)
    sc.frame_set(1)
    for j, out in ((0, -1), (q, 1)):  # knotted fringe, falling the way the last row of the weave falls
        for i in range(0, n + 1):
            p_ = Vector(vs[i * (q + 1) + j]); d_ = (p_ - Vector(vs[i * (q + 1) + (j - out if j else 2)])).normalized(); d = R.uniform(-.006, .006); g = Vector((0, 0, -1)); w_ = d_ if d_.z < -.5 else (d_ * .8 + g * .35).normalized()
            tube([tuple(p_ - d_ * .006), tuple(p_ + d_ * .008), tuple(p_ + d_ * .012 + w_ * .018 + Vector((d * .5, 0, 0))), tuple(p_ + d_ * .012 + w_ * .044 + Vector((d, 0, 0)))], .0030, 'throw', v=5, taper=lambda t: 1.15 if t < .3 else .8 + .5 * t)
    o = add('throw', vs, fs, 'throw', smooth=180, uv=uv); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = .006; o['smooth'] = 60
    # armchair on the right, turned to the screen
    ax, ay, az = 1.42, .55, .22; M = Matrix.Translation((ax, ay, 0)) @ Matrix.Rotation(az, 4, 'Z')
    at = lambda x, y, z: tuple(M @ Vector((x, y, z)))
    box(at(0, 0, .24), (.74, .72, .18), 'chair', r=.03, rot=(0, 0, az), seg=3)
    cushion(at(0, .04, .41), (.58, .62, .18), 'chair', (0, 0, az), .4, 21); cushion(at(0, -.27, .70), (.66, .20, .66), 'chair', (-.2, 0, az), .4, 22)
    for s in (-1, 1): cushion(at(s * .37, .0, .46), (.15, .74, .36), 'chair', (0, 0, az), .36, 25 + s)
    for a in (-.3, .3):
        for b in (-.3, .3): lathe([(0, 0), (.012, 0), (.02, .16), (0, .16)], 'wood', at(a, b, 0), v=14)
    # sideboard, radio, books, vase on the right wall
    wx = 2.4
    box((wx - .22, 1.75, .42), (.40, 1.50, .46), 'wood', r=.006); box((wx - .22, 1.75, .66), (.43, 1.54, .022), 'wood', r=.005)
    for k in range(3):
        box((wx - .425, 1.27 + k * .48, .43), (.014, .455, .38), 'wood', r=.004); lathe([(0, 0), (.011, 0), (.013, .012), (.009, .02), (0, .02)], 'brass', (wx - .432, 1.27 + k * .48 + .17, .45), v=16, rot=(0, -math.pi / 2, 0))
    for a in (1.08, 2.42):
        for b in (-.08, -.36): lathe([(0, 0), (.011, 0), (.017, .19), (0, .19)], 'wood', (wx + b, a, 0), v=12)
    box((wx - .2, 1.35, .79), (.17, .40, .235), 'wood', r=.02, seg=4); box((wx - .288, 1.42, .79), (.008, .22, .18), 'curtain', r=.003); box((wx - .288, 1.215, .80), (.008, .12, .15), 'plaster', r=.003)
    for z in (.755, .835): lathe([(0, 0), (.022, 0), (.02, .018), (0, .018)], 'brass', (wx - .292, 1.215, z), v=24, rot=(0, -math.pi / 2, 0))
    y = 1.78
    while y < 2.22:
        w = R.uniform(.018, .044); h = R.uniform(.17, .25); box((wx - .17, y + w / 2, .672 + h / 2), (R.uniform(.13, .17), w, h), 'books', r=.002, rot=(R.uniform(-.015, .015), 0, 0)); y += w + .002
    lathe([(0, 0), (.04, 0), (.07, .06), (.075, .11), (.04, .19), (.026, .22), (.034, .24), (.028, .24), (.02, .22)], 'pot', (wx - .2, 2.36, .672))
    # pictures above it, frames only: what they hold is too dark to make out
    for y, z, w, h in ((1.42, 1.62, .42, .55), (1.92, 1.72, .32, .32), (2.0, 1.36, .24, .30)):
        box((wx - .013, y, z), (.024, w, h), 'frame', r=.004); box((wx - .027, y, z), (.003, w - .06, h - .06), 'print')
    # rubber plant between the window and the screen
    px, py = -1.86, 2.34
    lathe([(0, 0), (.13, 0), (.165, .27), (.18, .28), (.18, .31), (.16, .31), (.155, .27), (0, .27)], 'pot', (px, py, 0)); RR = random.Random(5)
    for k in range(3):
        a = k * 2.1; tip = (px + math.cos(a) * .16, py + math.sin(a) * .12, 1.25 + k * .2)
        tube([(px + math.cos(a) * .03, py + math.sin(a) * .03, .25), (px + math.cos(a) * .06, py + math.sin(a) * .05, .7), tip], .009, 'wood', v=8)
        for i in range(9):
            t = .25 + .75 * i / 9; b = i * 2.4 + k; p = Vector((px + math.cos(a) * .03, py + math.sin(a) * .03, .25)).lerp(Vector(tip), t)
            leaf(RR.uniform(.17, .27), RR.uniform(.045, .065), p, (RR.uniform(.15, .8), 0, b))
    # floor lamp behind the sofa, off until the end
    lx, ly = -2.02, -.55
    lathe([(0, 0), (.14, 0), (.145, .012), (.05, .026), (.012, .04), (.0105, 1.42), (0, 1.42)], 'brass', (lx, ly, 0), v=40); lathe([(.23, 1.27), (.13, 1.60), (.127, 1.60), (.227, 1.27)], 'shade', (lx, ly, 0), v=56, ang=70)
    # what they left on the rug: two pairs of slippers
    for x, y, a, sc in ((-.62, 1.16, .25, 1.), (-.50, 1.13, -.12, 1.), (-1.16, 1.20, .7, .78), (-1.06, 1.27, .35, .78)):
        vs = []; fs = []; n, q = 20, 9
        for i in range(n):
            t = 2 * math.pi * i / n; L = .128 * sc; w = (.047 if math.sin(t) > 0 else .036) * sc
            for j in range(q):
                f = j / (q - 1); z = .012 + .062 * sc * math.sin(f * math.pi / 2) * (1 if True else 0); k = math.cos(f * math.pi / 2) ** .55
                yy = math.sin(t) * L * k; yy = max(yy, -.01 + f * .05) if f > .25 and yy < 0 else yy; vs.append((math.cos(t) * w * k, yy, z))
        for i in range(n):
            for j in range(q - 1): a0 = i * q + j; b0 = (i + 1) % n * q + j; fs.append((a0, b0, b0 + 1, a0 + 1))
        o = add('slipper', vs, fs, 'felt', 'near', (x, y, .012), (0, 0, a), 180); bm_clean(o); shade(o, 70)
        sole = [(math.cos(2 * math.pi * i / 28) * (.050 if math.sin(2 * math.pi * i / 28) > 0 else .040) * sc, math.sin(2 * math.pi * i / 28) * .134 * sc) for i in range(28)]
        add('sole', [(*p, 0) for p in sole] + [(*p, .013) for p in sole], [tuple(range(28))[::-1], tuple(range(28, 56))] + [(i, (i + 1) % 28, (i + 1) % 28 + 28, i + 28) for i in range(28)], 'felt', 'near', (x, y, .01), (0, 0, a), 40)


def projector():
    N = 'near'
    # tea table and the books that aim the picture
    box((PX, PY, .715), (.64, .50, .022), 'tabletop', N, r=.007, seg=3)
    box((PX, PY, .675), (.56, .42, .05), 'wood', N, r=.004)
    for a in (-1, 1):
        for b in (-1, 1): lathe([(0, 0), (.010, 0), (.019, .68), (0, .68)], 'wood', (PX + a * .265, PY + b * .195, 0), N, 18)
    z = .727
    for k, (w, d, h, r) in enumerate(((.25, .19, .031, .06), (.23, .175, .024, -.05), (.20, .16, .020, .11))):
        box((PX + .01 * k, PY + .02, z + h / 2), (w, d, h), 'books', N, r=.002, rot=(0, 0, r)); box((PX + .01 * k + .003, PY + .017, z + h / 2), (w - .004, d + .0015, h - .007), 'card', N, rot=(0, 0, r)); z += h + .0008
    q = PZ
    screw = lambda x, y, z, rot=(0, 0, 0), r=.0036: (lathe([(0, .0016), (r * .8, .0013), (r, .0004), (r, -.002)], 'steel', (x, y, z), N, 16, rot, name='screw'), box((x, y, z), (r * 1.7, .0008, .0034), 'dark', N, rot=(rot[0], rot[1], rot[2] + R.uniform(0, 3.1)) if not rot[0] and not rot[1] else rot, name='slot'))
    # body: a die-cast pan, a pressed housing on it with a shadow gap between, an alloy deck on top
    box((PX, PY, q + .019), (.288, .288, .022), 'shell', N, r=.006, seg=4)
    box((PX, PY, q + .0315), (.276, .276, .004), 'dark', N)
    tub = box((PX, PY, q + .066), (.285, .285, .066), 'shell', N, r=.011, seg=5)
    cut = []
    for s_ in (-1, 1):
        for k in range(11): cut.append(((PX + s_ * .1425, PY - .085 + k * .0125, q + .067), (.024, .0058, .040)))
    for k in range(13): cut.append(((PX - .098 + k * .0095, PY - .1425, q + .067), (.0050, .024, .036)))
    cs = [box(c, d, 'dark', N, r=.0024, seg=3, name='cut') for c, d in cut]
    for c in cs: ATLAS[N].remove(c)
    bake_mods(cs); join(cs, 'cut'); knife = bpy.context.object
    m = tub.modifiers.new('cut', 'BOOLEAN'); m.object = knife; m.solver = 'EXACT'; bake_mods([tub]); bpy.data.objects.remove(knife); shade(tub, 32)
    # what is behind the slots: the page draws the lamp there, seen through them at the right angle
    for s_ in (-1, 1): box((PX + s_ * .1318, PY - .0225, q + .067), (.0006, .140, .044), 'dark', N, name='vent')
    box((PX - .041, PY - .1318, q + .067), (.128, .0006, .040), 'dark', N, name='vent')
    box((PX, PY, q + .1025), (.281, .281, .004), 'dark', N)
    deck = box((PX, PY, q + .1085), (.300, .300, .009), 'alloy', N, r=.0042, seg=5)
    for x in (-.139, .139):
        for y in (-.139, .139): screw(PX + x, PY + y, q + .113)
    # feet, the front one is a levelling screw
    for x in (-.105, .105):
        for y in (-.105, .105): lathe([(0, -.006), (.010, -.006), (.012, -.004), (.013, .010), (0, .010)], 'rubber', (PX + x, PY + y, q), N, 24)
    # rear panel, let into the housing: rocker, two keys, socket with its earth pins
    box((PX + .090, PY - .1432, q + .067), (.078, .003, .050), 'alloy', N, r=.0012, seg=2)
    for x in (.055, .125):
        for z_ in (.0465, .0875): screw(PX + x, PY - .1449, q + z_, (math.pi / 2, 0, 0), .0024)
    box((PX + .072, PY - .1455, q + .073), (.023, .004, .015), 'tray', N, r=.0016, seg=3); box((PX + .072, PY - .1480, q + .0735), (.018, .006, .0105), 'red', N, r=.0014, seg=3, rot=(.24, 0, 0))
    for x in (.096, .112): lathe([(0, .0085), (.0040, .0085), (.0052, .0075), (.0054, 0), (.0070, 0), (.0070, -.002)], 'tray', (PX + x, PY - .1448, q + .074), N, 28, (math.pi / 2, 0, 0))
    lathe([(0, .0005), (.0085, .0005), (.0085, .004), (.0115, .004), (.0125, .003), (.0125, -.002)], 'tray', (PX + .082, PY - .1448, q + .053), N, 32, (math.pi / 2, 0, 0))
    lathe([(0, .030), (.0040, .030), (.0044, .010), (.0074, .009), (.0080, .001)] , 'rubber', (PX + .082, PY - .1452, q + .053), N, 20, (math.pi / 2, 0, 0))
    # carrying handle, folded down against the right side
    hx = PX + .1455
    tube([(hx - .004, PY + .062, q + .088), (hx + .009, PY + .062, q + .088), (hx + .011, PY + .060, q + .080), (hx + .011, PY + .058, q + .050), (hx + .011, PY + .050, q + .042), (hx + .011, PY - .050 + .16, q + .042)][:5] + [(hx + .011, PY + .100, q + .042), (hx + .011, PY + .112, q + .050), (hx + .011, PY + .114, q + .080), (hx + .009, PY + .114, q + .088), (hx - .004, PY + .114, q + .088)], .0028, 'steel', N, 12, 'handle')
    # select bar in front of the drum, worn by one thumb
    box((PX + .086, PY + .137, q + .1150), (.030, .011, .005), 'tray', N, r=.0016, seg=4)
    # lens: tube, focusing ring with cut knurls, a lip that keeps stray light off the glass
    fr = (-math.pi / 2, 0, 0); lz = q + .055; ly = PY + .1425
    lathe([(.0425, .0), (.0425, .006), (.0415, .0075), (.0365, .0082), (.0345, .010), (.0345, .024), (.0350, .0245)], 'alloy', (LX, ly, lz), N, 64, fr, 30, 'collar')
    vs = []; fs = []; kn = 168; prof = [(.0350, .0245), (.0376, .0258), (.0382, .0275), (.0382, .0525), (.0376, .0542), (.0350, .0555)]
    for i in range(kn):
        a = 2 * math.pi * i / kn; d = .0010 if i % 4 < 2 else 0
        vs += [((r - (d if 1 <= k <= 4 else 0)) * math.cos(a), (r - (d if 1 <= k <= 4 else 0)) * math.sin(a), z) for k, (r, z) in enumerate(prof)]
    for i in range(kn):
        j = (i + 1) % kn; fs += [(i * 6 + k, j * 6 + k, j * 6 + k + 1, i * 6 + k + 1) for k in range(5)]
    add('knurl', vs, fs, 'rubber', N, (LX, ly, lz), fr, 28)
    lathe([(.0345, .0555), (.0345, .088), (.0342, .0895), (.0336, .0902), (.0322, .0902), (.0316, .0895), (.0312, .084), (.0296, .0835), (.0290, .0725), (.0276, .072), (.0276, .066)], 'tray', (LX, ly, lz), N, 72, fr, 28, 'barrel')
    lathe([(.0276, .0665), (.022, .0698), (.0155, .0722), (.008, .0736), (0, .0740)], 'glass', (LX, ly, lz), N, 56, fr, 80, 'lens')
    # focus knob on the lens side, milled edge
    vs = []; fs = []; kn = 72; prof = [(0, .012), (.0085, .012), (.0100, .0112), (.0104, .010), (.0104, .002), (.0095, .001), (.004, .0), (.004, -.006)]
    for i in range(kn):
        a = 2 * math.pi * i / kn; d = .00055 if i % 2 else 0
        vs += [((r - (d if 2 <= k <= 5 else 0)) * math.cos(a), (r - (d if 2 <= k <= 5 else 0)) * math.sin(a), z) for k, (r, z) in enumerate(prof)]
    for i in range(kn):
        j = (i + 1) % kn; fs += [(i * 8 + k, j * 8 + k, j * 8 + k + 1, i * 8 + k + 1) for k in range(7)]
    o = add('knob', vs, fs, 'alloy', N, (PX - .1425, PY + .098, q + .067), (0, -math.pi / 2, 0), 30); bm_clean(o); shade(o, 30)
    # tray: drum, 80 ribs, hub and locking ring. The mounts and the numbers are placed by the page, they have to move.
    tz = q + .114
    lathe([(.062, .0), (.1215, .0), (.1235, .001), (.1240, .003), (.1240, .039), (.1262, .0405), (.1266, .0415), (.1266, .0465), (.1260, .0474), (.1196, .0474), (.1190, .0468), (.1190, .006), (.064, .006), (.064, .050), (.0632, .0520), (.0610, .0532), (.0520, .0540), (.0512, .0556), (.0400, .0556), (.0392, .0580), (.0380, .0590), (.0240, .0590), (.0232, .0575), (.0110, .0575), (.0100, .0590), (0, .0590)], 'tray', (PX, PY, tz), N, 120, ang=30, name='drum')
    for k in range(3):  # finger lugs of the locking ring
        a = k * 2.094 + .4; box((PX + .0300 * math.cos(a), PY + .0300 * math.sin(a), tz + .0605), (.013, .0045, .0045), 'tray', N, r=.0014, seg=3, rot=(0, 0, a))
    n = 80; vs = []; fs = []
    for k in range(n):
        a = 2 * math.pi * (k + .5) / n; c, s = math.cos(a), math.sin(a)
        for r0, r1, z0, z1, w in ((.0640, .1195, .006, .0445, .0006), (.1230, .1254, .005, .038, .0010)):
            b = len(vs)
            for r_, zz, t in ((r0, z0, -w), (r1, z0, -w), (r1, z1, -w), (r0, z1, -w), (r0, z0, w), (r1, z0, w), (r1, z1, w), (r0, z1, w)): vs.append((r_ * c - t * s, r_ * s + t * c, zz))
            fs += [(b, b + 1, b + 2, b + 3), (b + 7, b + 6, b + 5, b + 4), (b + 3, b + 2, b + 6, b + 7), (b + 1, b + 5, b + 6, b + 2), (b, b + 3, b + 7, b + 4)]
    add('ribs', vs, fs, 'tray', N, (PX, PY, tz), smooth=20)
    # mains cable off the back of the table
    tube([(PX + .082, PY - .172, q + .053), (PX + .083, PY - .196, q + .050), (PX + .090, PY - .235, q + .010), (PX + .105, PY - .262, q - .06), (PX + .115, PY - .27, .45), (PX + .12, PY - .28, .12), (PX + .2, PY - .33, .012), (PX + .55, PY - .3, .006), (PX + 1.0, PY - .55, .006), (PX + 1.5, PY - .5, .006), (2.38, PY - .4, .02)], .0034, 'cable', N, 12)
    # the remote, put down a moment ago, its lead going under the projector
    rx, ry, ra = PX + .222, PY + .055, .32; T = Matrix.Translation((rx, ry, .727)) @ Matrix.Rotation(ra, 4, 'Z'); rp = lambda x, y, z: tuple(T @ Vector((x, y, z)))
    box(rp(0, 0, .010), (.044, .104, .019), 'tray', N, r=.005, seg=5, rot=(0, 0, ra)); box(rp(0, 0, .0205), (.036, .094, .0016), 'alloy', N, r=.0007, seg=2, rot=(0, 0, ra))
    for y, m_ in ((.022, 'red'), (-.006, 'mount')): box(rp(0, y, .0226), (.022, .019, .0044), m_, N, r=.0018, seg=4, rot=(0, 0, ra))
    lead = [(0, .052, .010), (0, .068, .010), (.004, .090, .004), (.03, .118, .0034), (.02, .150, .0034), (-.05, .148, .0034), (-.11, .10, .0034), (-.18, .07, .0034)]
    tube([rp(*p) for p in lead], .0024, 'cable', N, 10)
    # mug, saucer of nothing, slide boxes, reading glasses
    lathe([(0, .004), (.030, .004), (.037, .0), (.0395, .010), (.0395, .0870), (.0390, .0890), (.0376, .0900), (.0362, .0890), (.0355, .0870), (.0355, .012), (0, .010)], 'mug', (PX - .245, PY - .17, .727), N, 40)
    tube([(PX - .282, PY - .182, .745), (PX - .302, PY - .188, .750), (PX - .312, PY - .191, .770), (PX - .302, PY - .188, .795), (PX - .282, PY - .182, .800)], .0045, 'mug', N, 8)
    lathe([(0, 0), (.0352, 0)], 'dark', (PX - .245, PY - .17, .727 + .066), N, 32)
    for z, r, m_ in ((0, .3, 'case'), (.0452, .12, 'case')):  # slide boxes: a tray, a lid that comes a third of the way down, a gummed label on the end
        c = Matrix.Translation((PX + .245, PY - .155, .727 + z)) @ Matrix.Rotation(r, 4, 'Z'); cp = lambda x, y, h: tuple(c @ Vector((x, y, h)))
        box(cp(0, 0, .016), (.1128, .0640, .032), m_, N, r=.0016, seg=3, rot=(0, 0, r)); box(cp(0, 0, .0352), (.1160, .0672, .0184), m_, N, r=.0022, seg=4, rot=(0, 0, r))
        box(cp(0, -.0337, .0350), (.050, .0008, .0120), 'mount', N, r=.0003, seg=1, rot=(0, 0, r)); box(cp(0, 0, .0447), (.082, .046, .0008), m_, N, r=.0004, seg=1, rot=(0, 0, r))
    # popcorn, unfinished
    bx, by, bz = -1.36, .60, .475
    lathe([(0, 0), (.05, 0), (.10, .035), (.125, .085), (.121, .086), (.096, .038), (.04, .008), (0, .006)], 'pot', (bx, by, bz), N, 44)
    RR = random.Random(2)
    for k in range(74):
        a = RR.random() * 6.28; r = .098 * math.sqrt(RR.random()); bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=RR.uniform(.009, .014), location=(bx + math.cos(a) * r, by + math.sin(a) * r, bz + .062 + (.1 - r) * .28 + RR.random() * .012))
        o = bpy.context.object
        for v in o.data.vertices: v.co *= 1 + .55 * noise.noise(v.co * 130 + Vector((k * 9, 0, 0)))
        o.data.materials.append(mat('corn')); ATLAS[N].append(o); shade(o, 180)
    # stool and the postal carton the slides will leave in
    cx, cy = -.46, -1.28
    cushion((cx, cy, .40), (.46, .46, .13), 'chair', (0, 0, .2), .3, 31, piping=True)
    for a in range(4): lathe([(0, 0), (.012, 0), (.019, .34), (0, .34)], 'wood', (cx + .15 * math.cos(a * 1.571 + .98), cy + .15 * math.sin(a * 1.571 + .98), 0), 'room', 14)
    W, D, Hh, t = .34, .26, .125, .004; M = Matrix.Translation((cx, cy, .489)) @ Matrix.Rotation(.14, 4, 'Z'); q3 = lambda x, y, z: tuple(M @ Vector((x, y, z)))
    box(q3(0, 0, t / 2), (W, D, t), 'card', N, rot=(0, 0, .14))
    for s in (-1, 1): box(q3(s * W / 2, 0, Hh / 2), (t, D, Hh), 'card', N, r=.0012, rot=(0, 0, .14), seg=1); box(q3(0, s * D / 2, Hh / 2), (W, t, Hh), 'card', N, r=.0012, rot=(0, 0, .14), seg=1)
    fl = .125
    for s, tilt in ((-1, .5), (1, .32)):
        e = Matrix.Rotation(s * tilt, 4, 'X').to_euler(); rot = (M.to_3x3() @ Matrix.Rotation(s * -tilt, 3, 'X')).to_euler(); box(q3(0, s * (D / 2 + math.cos(tilt) * fl / 2), Hh - math.sin(tilt) * fl / 2), (W - .006, fl, t), 'card', N, r=.001, rot=rot, seg=1)
    for s, tilt in ((-1, .2), (1, .62)):
        rot = (M.to_3x3() @ Matrix.Rotation(s * tilt, 3, 'Y')).to_euler(); box(q3(s * (W / 2 + math.cos(tilt) * fl / 2), 0, Hh - math.sin(tilt) * fl / 2), (fl, D - .006, t), 'card', N, r=.001, rot=rot, seg=1)


def cat():
    """Nobody is on the rug. A round cushion still has the dent in it, and the wool leads out of the picture."""
    cx, cy = .22, 1.18; rows, seg = 26, 72; R0 = .225; H = .052; vs = []; fs = []
    for i in range(rows + 1):
        t = i / rows * math.pi; k = math.sin(t) ** .62; h = math.cos(t)
        for j in range(seg):
            a = 2 * math.pi * j / seg; r = R0 * k * (1 + .010 * math.sin(a * 3 + 1)); x, y = r * math.cos(a), r * math.sin(a); z = H * (abs(h) ** .8) * (1 if h > 0 else -1)
            if h > 0:
                d = math.hypot((x + .012) / .150, (y - .018) / .118); z -= .044 * math.exp(-d ** 2.6)                       # where it slept
                d2 = math.hypot((x - .105) / .045, (y + .082) / .036); z -= .014 * math.exp(-d2 ** 2)                       # where it pushed off
                f = math.atan2(y - .018, x + .012); z += .0045 * math.sin(f * 7 + 2 * math.sin(f * 2)) * math.exp(-((d - 1.15) / .42) ** 2)  # cloth gathered round the dent
                z += noise.noise(Vector((x * 16, y * 16, 2))) * .004
            vs.append((x, y, z))
    for i in range(rows):
        for j in range(seg): a, b2 = i * seg + j, i * seg + (j + 1) % seg; fs.append((a, a + seg, b2 + seg, b2))
    o = add('nest', vs, fs, 'nest', 'near', (cx, cy, .062), (0, 0, .3), 180); bm_clean(o); shade(o, 180)
    tube([(cx + (R0 + .001) * math.cos(t * .1257) * (1 + .010 * math.sin((t * .1257 - .3) * 3 + 1)), cy + (R0 + .001) * math.sin(t * .1257) * (1 + .010 * math.sin((t * .1257 - .3) * 3 + 1)), .062) for t in range(50)], .0045, 'nest', 'near', 8, closed=True)
    # wool: the ball, wound in five directions, and the end that somebody ran off with
    bx, by, br = cx + .335, cy - .10, .034; pts = []
    for w in range(9):
        ax = Vector((math.sin(w * 2.3), math.cos(w * 1.7), math.sin(w * 1.1 + .6))).normalized(); u = ax.orthogonal().normalized(); v = ax.cross(u)
        for k in range(66):
            t = k / 11 * 2 * math.pi; lat = (k / 66 - .5) * 1.25; p = (u * math.cos(t) + v * math.sin(t)) * math.cos(lat) + ax * math.sin(lat); pts.append(Vector((bx, by, .012 + br)) + p * (br + .0008 * math.sin(k * 1.9 + w)))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=br * .985, location=(bx, by, .012 + br)); core = bpy.context.object; core.data.materials.append(mat('wool')); ATLAS['near'].append(core); shade(core, 180)
    tube(pts, .0017, 'wool', 'near', 4, res=2)
    tube([(bx + .03, by - .012, .016), (bx + .08, by - .05, .031), (bx + .16, by - .03, .032), (bx + .20, by + .06, .032), (bx + .13, by + .10, .032), (bx + .12, by + .02, .034), (bx + .26, by - .06, .032), (bx + .42, by - .12, .031), (bx + .62, by - .05, .030), (bx + .80, by - .16, .012), (bx + 1.05, by - .30, .003), (bx + 1.5, by - .7, .003)], .0017, 'wool', 'near', 6)


def bake_mods(obs):
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    for o in obs:
        if not o.modifiers: continue
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
        if 'smooth' in o: shade(o, o['smooth'])


def join(obs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1: bpy.ops.object.join()
    o = bpy.context.object; o.name = name; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); return o


def uv0(o):
    """Metre-scale coordinates in the object's own space, so the cloth keeps its weave whichever way it is turned."""
    me = o.data; l = me.uv_layers.get('uv0')
    if l: return
    l = me.uv_layers.new(name='uv0')
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i])); a, b = ((1, 2), (0, 2), (0, 1))[ax]
        for li, vi in zip(p.loop_indices, p.vertices): c = me.vertices[vi].co; l.data[li].uv = (c[a], c[b])


def atlas():
    out = {}
    for name, obs in ATLAS.items():
        bake_mods(obs)
        for k, o in enumerate(obs):
            uv0(o)
            # a stable random per object: books and slippers differ from their neighbours
            at = o.data.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER'); v = R.random(); w = R.random()
            for d in at.data: d.color = (v, w, 0, 1)
            for u in o.data.uv_layers: u.active = u.name == 'uv0'
            o.data.uv_layers.new(name='uv1')
        o = join(obs, name); o.data.uv_layers.active = o.data.uv_layers['uv1']
        for u in o.data.uv_layers: u.active_render = u.name == 'uv1'
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0016 if name == 'room' else .0022, area_weight=.2, correct_aspect=False, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
        out[name] = o; print(name, len(o.data.vertices), 'verts', len(o.data.polygons), 'faces', flush=True)
    return out


def lights(which):
    for o in [o for o in bpy.data.objects if o.type == 'LIGHT']: bpy.data.objects.remove(o)
    RGB = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
    def L(kind, loc, power, col, target=None, **k):
        d = bpy.data.lights.new('l', kind); d.energy = power; d.color = col
        for a, b in k.items(): setattr(d, a, b)
        o = bpy.data.objects.new('l', d); bpy.context.collection.objects.link(o); o.location = loc
        if target is not None: o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        return o
    if which in 'ab':
        r = 0 if which == 'a' else 1
        for c in range(3):
            p = (SCREEN['x'] + (c - 1) * SCREEN['w'] / 3, SCREEN['y'] - .004, SCREEN['z'] + (.5 - r) * SCREEN['h'] / 2)
            L('AREA', p, 10, RGB[c], (p[0], -9, p[2]), shape='RECTANGLE', size=SCREEN['w'] / 3, size_y=SCREEN['h'] / 2)
    else:
        L('POINT', (-2.02, -.55, 1.44), 9, RGB[0], shadow_soft_size=.09); L('AREA', (0, .4, 2.5), 7, RGB[0], (0, .4, 0), size=.5)
        L('AREA', (-2.5, 1.0, 1.5), 10, RGB[1], (0, .8, .3), shape='RECTANGLE', size=1.25, size_y=1.25)
        q = PZ + .055
        for s in (-1, 1): L('AREA', (PX + s * .152, PY - .02, q), .5, RGB[2], (PX + s, PY - .06, q - .12), shape='RECTANGLE', size=.12, size_y=.05)
        L('AREA', (PX - .04, PY - .156, q + .004), .5, RGB[2], (PX - .04, PY - 1, q - .1), shape='RECTANGLE', size=.12, size_y=.04)
        L('POINT', (LX, PY + .29, q), .22, RGB[2], shadow_soft_size=.02); L('AREA', (LX, PY, PZ + .172), .05, RGB[2], (LX, PY, 5), size=.03)


def screen_proxy():
    """Stops the light behind the screen, never exported: the page builds its own screen."""
    s = SCREEN; vs = [(s['x'] + a * (s['w'] / 2 + .05), s['y'] + .01, s['z'] + b * (s['h'] / 2 + .05)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    me = bpy.data.meshes.new('proxy'); me.from_pydata(vs, [], [(0, 1, 2, 3)]); o = bpy.data.objects.new('proxy', me); bpy.context.collection.objects.link(o); me.materials.append(mat('plaster'))


def blur(a, mask, r):
    k = np.exp(-np.arange(-3, 4) ** 2 / (2 * r * r)); acc = a * mask[..., None]; w = mask.astype(np.float32)
    for ax in (0, 1): acc = sum(np.roll(acc, i, ax) * k[i + 3] for i in range(-3, 4)); w = sum(np.roll(w, i, ax) * k[i + 3] for i in range(-3, 4))
    return np.where(w[..., None] > 1e-3, acc / np.maximum(w, 1e-3)[..., None], a)


def bake(obs):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = d.type == 'METAL'
    s.cycles.device = 'GPU'; s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 5; s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True; s.world.node_tree.nodes['Background'].inputs[1].default_value = 0
    s.render.bake.use_pass_direct = s.render.bake.use_pass_indirect = True; s.render.bake.use_pass_color = False; s.render.bake.margin = 6; s.cycles.use_denoising = False
    known = os.path.join(OUT, 'light.json'); only = next((a[5:].split(',') for a in A if a.startswith('maps=')), None); meta = json.load(open(known)) if only and os.path.exists(known) else {}
    for name, o in obs.items():
        if only and not any(k.startswith(name) for k in only): continue
        size = 1536 // (3 if LOW else 1); s.cycles.samples = 48 if LOW else 320
        im = bpy.data.images.new('lm', size, size, float_buffer=True); im.colorspace_settings.name = 'Non-Color'
        for m in MATS.values():
            t = m.node_tree.nodes.get('bk') or m.node_tree.nodes.new('ShaderNodeTexImage'); t.name = 'bk'; t.image = im; m.node_tree.nodes.active = t
        for w in 'abc':
            if only and f'{name}-{w}' not in only: continue
            im.pixels.foreach_set(np.zeros(size * size * 4, np.float32)); lights(w); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type='DIFFUSE', save_mode='INTERNAL'); a = np.zeros(size * size * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(size, size, 4); rgb = np.maximum(a[..., :3], 0)
            rgb = blur(rgb, a[..., 3] > .5, .9); mx = [float(np.percentile(rgb[..., c][a[..., 3] > .5], 99.7)) for c in range(3)]
            enc = np.clip(rgb / np.array(mx), 0, 1) ** (1 / 2.4); meta[f'{name}-{w}'] = [round(x, 4) for x in mx]
            save(enc, f'lm-{name}-{w}'); print('baked', name, w, mx, flush=True)
    json.dump(meta, open(os.path.join(OUT, 'light.json'), 'w'))


def save(rgb, name, q=92):
    h, w = rgb.shape[:2]; im = bpy.data.images.new(name, w, h, alpha=False); im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.concatenate([rgb, np.ones((h, w, 1))], 2).astype(np.float32).ravel()); im.file_format = 'WEBP'; im.filepath_raw = os.path.join(OUT, name + '.webp')
    bpy.context.scene.render.image_settings.quality = q; im.save(quality=q)


def export(obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs.values(): o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'room.glb'), use_selection=True, export_yup=True, export_materials='EXPORT', export_image_format='NONE', export_vertex_color='ACTIVE', export_animations=False)


def fbm(n, f, seed, oct=5, ax=1, ay=1):
    """Tiling noise from random spectra: no seams."""
    g = np.random.default_rng(seed); out = np.zeros((n, n)); fy = np.fft.fftfreq(n)[:, None] * n / ay; fx = np.fft.fftfreq(n)[None] * n / ax; k = np.hypot(fx, fy); s = np.where(k < f, 0, (np.maximum(k, 1) / f) ** -1.6) * (k > 0)
    out = np.fft.ifft2(np.fft.fft2(g.standard_normal((n, n))) * s).real; return out / out.std()


def textures():
    lin = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])
    n = 1024; yy, xx = np.mgrid[0:n, 0:n] / n
    # parquet, 1.2 m square: ten boards, staggered; alpha-free, roughness is derived from tone in the page
    g = np.random.default_rng(3); b = 10; col = np.zeros((n, n, 3)); bi = np.floor(yy * b).astype(int); off = g.random(b)[bi]; u = (xx + off) % 1; seg = np.floor(u * 2).astype(int); tone = g.random((b, 2))[bi, seg]; hue = g.random((b, 2))[bi, seg]
    grain = fbm(n, 6, 4, ax=1, ay=14) * .5 + fbm(n, 30, 5, ax=1, ay=30) * .35; ring = np.sin((yy * b + fbm(n, 2, 6, ax=1, ay=5) * .22) * 26) * .5 + .5
    v = .62 + .30 * tone + .055 * grain - .10 * ring ** 6; col = lin('#8f5a30') * v[..., None] * (1 + (hue[..., None] - .5) * np.array([.10, 0, -.12]))
    e = np.minimum((yy * b) % 1, 1 - (yy * b) % 1); e2 = np.minimum((u * 2) % 1, 1 - (u * 2) % 1) * 5; gap = np.clip(np.minimum(e, e2) / .018, 0, 1); col *= (.18 + .82 * gap)[..., None]; save(np.clip(col, 0, 1), 'tex-parquet', 86)
    # wallpaper, .5 m repeat: nested rounded lozenges, three inks printed slightly out of register
    def loz(x, y, s): x = (x + .5) % 1 - .5; y = (y + .5) % 1 - .5; return (np.abs(x) ** 1.5 + np.abs(y * .92) ** 1.5) ** (1 / 1.5) - s
    paper = lin('#b98a4a'); inks = ((.40, '#a4551f'), (.315, '#d9a653'), (.22, '#7c3315'), (.125, '#d58f36'), (.05, '#7c3315')); col = np.tile(paper, (n, n, 1)); aa = lambda d: np.clip(.5 - d * n / 2.2, 0, 1)[..., None]
    for k, (s, h) in enumerate(inks):
        dx, dy = .0022 * math.sin(k * 2.1), .0022 * math.cos(k * 1.3); m = np.maximum(aa(loz(xx * 2 + dx, yy * 2 + dy, s)), aa(loz(xx * 2 + .5 + dx, yy * 2 + .5 + dy, s))); col = col * (1 - m) + lin(h) * m
    col *= (1 + .035 * fbm(n, 60, 9) + .03 * fbm(n, 3, 10))[..., None]; save(np.clip(col, 0, 1), 'tex-paper', 86)
    # veneer
    grain = fbm(n, 3, 14, ax=1, ay=10); fine = fbm(n, 40, 15, ax=1, ay=40); w = np.sin((yy * 9 + grain * .35) * 6.283) * .5 + .5; v = .78 + .16 * w + .05 * fine; col = lin('#7a4b28') * v[..., None]; save(np.clip(col, 0, 1), 'tex-wood', 84)
    # cloth: height in red, broad wear in green, fleck in blue
    m = 512; yy, xx = np.mgrid[0:m, 0:m] / m; t = 32; a = xx * t; b = yy * t; over = (np.floor(a) + np.floor(b)) % 2; hx = np.sin((a % 1) * np.pi); hy = np.sin((b % 1) * np.pi); h = np.where(over > 0, hx ** .6 * (.6 + .4 * hy), hy ** .6 * (.6 + .4 * hx)); h = h * .8 + .06 * fbm(m, 40, 20)
    save(np.clip(np.stack([h, .5 + .16 * fbm(m, 3, 21), .5 + .2 * fbm(m, 50, 22)], 2), 0, 1), 'tex-cloth', 84)


bpy.ops.wm.read_factory_settings(use_empty=True)
if 'textures' in A: textures()
if 'build' in A:
    room(); furniture(); projector(); cat(); obs = atlas(); screen_proxy(); export(obs)
    if 'bake' in A: bake(obs)
    if 'save' in A: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, 'room.blend'), relative_remap=True, compress=True)
