"""One summer on slide film. Faces are never shown: backs, silhouettes, things left behind.
blender -b -P slides.py -- <names...> [draft]"""
import bpy, math, os, sys, time, random
import numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
A = sys.argv[sys.argv.index('--') + 1:]; DRAFT = 'draft' in A; NAMES = [a for a in A if a != 'draft']
R = np.random.default_rng(4)
C = lambda h: tuple((lambda x: x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))


def reset(samples=96):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = d.type == 'METAL'
    s.cycles.device = 'GPU'; s.cycles.samples = 24 if DRAFT else samples; s.cycles.use_denoising = True; s.cycles.max_bounces = 8; s.cycles.transparent_max_bounces = 24
    s.render.resolution_x, s.render.resolution_y = (600, 400) if DRAFT else (1536, 1024)
    s.view_settings.view_transform = 'AgX'; s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    return s


def sky(el, rot, strength=.12, dust=2.0, disc=True):
    n = bpy.context.scene.world.node_tree; t = n.nodes.new('ShaderNodeTexSky')
    for k in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING'):
        try: t.sky_type = k; break
        except TypeError: pass
    t.sun_elevation = math.radians(el); t.sun_rotation = math.radians(rot); t.sun_disc = disc
    for a in ('aerosol_density', 'dust_density'):
        if hasattr(t, a): setattr(t, a, dust)
    n.links.new(t.outputs[0], n.nodes['Background'].inputs[0]); n.nodes['Background'].inputs[1].default_value = strength


def flat(col, st):
    b = bpy.context.scene.world.node_tree.nodes['Background']; b.inputs[0].default_value = (*C(col), 1); b.inputs[1].default_value = st


def mat(name, col='#888888', rough=.7, metal=0, trans=0, sss=0, emit=None, es=0, noise=None, bump=0, bs=40, thin=0, attr=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*C(col), 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal; p.inputs['Transmission Weight'].default_value = trans
    if emit: p.inputs['Emission Color'].default_value = (*C(emit), 1); p.inputs['Emission Strength'].default_value = es
    tc = nt.nodes.new('ShaderNodeTexCoord')
    if noise:
        t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = noise[1]; t.inputs['Detail'].default_value = 10; nt.links.new(tc.outputs['Object'], t.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .32; r.color_ramp.elements[1].position = .68; r.color_ramp.elements[0].color = (*C(col), 1); r.color_ramp.elements[1].color = (*C(noise[0]), 1)
        nt.links.new(t.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], p.inputs['Base Color'])
    if bump:
        t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = bs; t.inputs['Detail'].default_value = 8; nt.links.new(tc.outputs['Object'], t.inputs['Vector'])
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .4 / bs; nt.links.new(t.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    if attr:
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = attr; nt.links.new(a.outputs['Color'], p.inputs['Base Color'])
    if thin:  # leaves, sheets, tent canvas: light comes through
        tr = nt.nodes.new('ShaderNodeBsdfTranslucent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = thin; out = nt.nodes['Material Output']
        src = p.inputs['Base Color'].links[0].from_socket if p.inputs['Base Color'].links else None
        if src: nt.links.new(src, tr.inputs[0])
        else: tr.inputs[0].default_value = (*C(col), 1)
        nt.links.new(p.outputs[0], mx.inputs[1]); nt.links.new(tr.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs['Surface'])
    return m


def mesh(name, v, f, m=None, smooth=True, loc=(0, 0, 0), col=None):
    me = bpy.data.meshes.new(name); v = np.asarray(v, 'f'); f = np.asarray(f, 'i'); k = f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, k)); me.update(calc_edges=True); me.validate()
    if col is not None: me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[col, np.ones(len(col))].astype('f').ravel())
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.location = loc
    if m: me.materials.append(m)
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
    return o


def grid(nx, ny, fn):
    u, w = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny)); v = np.stack(fn(u.ravel(), w.ravel()), 1)
    i = np.arange((ny - 1) * nx).reshape(ny - 1, nx)[:, :-1].ravel(); return v, np.stack([i, i + 1, i + nx + 1, i + nx], 1)


def fbm(x, y, s=1., o=5, seed=0):
    r = np.random.default_rng(seed); t = 0 * x; a = 1.
    for k in range(o):
        for _ in range(3):
            th = r.uniform(0, 6.283); t = t + a * np.sin((x * math.cos(th) + y * math.sin(th)) * s * 2 ** k * r.uniform(.7, 1.3) + r.uniform(0, 6.283)) / 3
        a *= .5
    return t


def grass(x0, x1, y0, y1, n, h=.35, zf=lambda x, y: 0 * x, cols=('#5c6b24', '#a89a4a', '#3c5220'), seeds=.08, skip=None):
    x, y = R.uniform(x0, x1, n), y0 + (y1 - y0) * R.uniform(0, 1, n) ** 1.5
    if skip: k = ~skip(x, y); x, y = x[k], y[k]; n = len(x)
    th = R.uniform(0, 6.283, n); hh = h * R.uniform(.45, 1.25, n) * (1 + .3 * fbm(x, y, 1.3)); w = .0035 + .003 * R.random(n); b = R.uniform(.1, .7, n) * hh; bd = R.normal(.6, .9, n)
    z = zf(x, y); d = np.stack([np.cos(th), np.sin(th)], 1); bv = np.stack([np.cos(bd), np.sin(bd)], 1); V = []; 
    for t, ww in ((0, 1), (.4, .85), (.75, .55), (1, .06)):
        cx = x + bv[:, 0] * b * t * t; cy = y + bv[:, 1] * b * t * t; cz = z + hh * t * (1 - .18 * t)
        for s in (-1, 1): V.append(np.stack([cx + s * d[:, 0] * w * ww, cy + s * d[:, 1] * w * ww, cz], 1))
    V = np.stack(V, 1).reshape(-1, 3); q = np.array([[0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6]]); F = (np.arange(n)[:, None, None] * 8 + q[None]).reshape(-1, 4)
    c = np.array([C(k) for k in cols]); pick = c[R.integers(0, len(c), n)] * R.uniform(.7, 1.25, (n, 1)); return mesh('grass', V, F, mat('grass', rough=.55, attr='col', thin=.5), False, col=np.repeat(pick, 8, 0))


def pine(x, y, z, h, m):
    V, F = [], []; n = int(h * 34); k = 0
    for i in range(n):
        t = i / n; L = h * .24 * (1 - t) ** .85 * R.uniform(.6, 1.15) + .05
        for _ in range(7):
            a = R.uniform(0, 6.283); d = np.array([math.cos(a), math.sin(a)]); s = np.array([-d[1], d[0]]) * L * .16; zz = z + h * (.08 + .92 * t); dr = L * R.uniform(.25, .5)
            V += [(x, y, zz), (x + d[0] * L * .55 + s[0], y + d[1] * L * .55 + s[1], zz - dr * .4), (x + d[0] * L, y + d[1] * L, zz - dr), (x + d[0] * L * .55 - s[0], y + d[1] * L * .55 - s[1], zz - dr * .55)]; F.append((k, k + 1, k + 2, k + 3)); k += 4
    mesh('pine', V, F, m, False); tube([(x, y, z), (x, y, z + h)], [h * .018, .01], m)


def tube(P, r, m, seg=12, sub=True):
    P = [Vector(p) for p in P]; V = []; n = len(P)
    for i, p in enumerate(P):
        t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized(); a = t.orthogonal().normalized() if abs(t.z) < .95 else Vector((1, 0, 0)); a = (a - t * a.dot(t)).normalized(); b = t.cross(a); rr = r[i] if isinstance(r, (list, tuple)) else r
        V += [tuple(p + (a * math.cos(q) + b * math.sin(q)) * rr) for q in np.linspace(0, 2 * math.pi, seg, endpoint=False)]
    F = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(n - 1) for j in range(seg)]
    return mesh('tube', V, F, m)


def box(loc, size, m, r=.004, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False); o.data.materials.append(m); b = o.modifiers.new('b', 'BEVEL'); b.width = r; b.segments = 2; return o


def figure(J, bones, m, loc=(0, 0, 0), rot=0):
    """A person as joints with radii, skinned and smoothed: enough for a silhouette."""
    ks = list(J); me = bpy.data.meshes.new('f'); me.from_pydata([J[k][0] for k in ks], [(ks.index(a), ks.index(b)) for a, b in bones], []); o = bpy.data.objects.new('f', me); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    s = o.modifiers.new('s', 'SKIN'); s.branch_smoothing = .6
    for i, k in enumerate(ks): r = J[k][1]; me.skin_vertices[0].data[i].radius = (r if isinstance(r, tuple) else (r, r))
    me.skin_vertices[0].data[0].use_root = True; q = o.modifiers.new('u', 'SUBSURF'); q.levels = q.render_levels = 3; me.materials.append(m); o.location = loc; o.rotation_euler.z = rot
    return o


def ball(loc, r, m, sc=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=48, ring_count=24); o = bpy.context.object; o.scale = sc; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o


def cam(loc, at, lens=50, f=4, focus=None, roll=0):
    d = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', d); bpy.context.collection.objects.link(o); d.lens = lens; o.location = loc; o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); o.rotation_euler.rotate_axis('Z', math.radians(roll)); d.dof.use_dof = True; d.dof.aperture_fstop = f; d.dof.focus_distance = (Vector(focus or at) - Vector(loc)).length; bpy.context.scene.camera = o


def lamp(kind, loc, e, col='#ffffff', size=.1, at=None):
    d = bpy.data.lights.new('l', kind); d.energy = e; d.color = C(col); o = bpy.data.objects.new('l', d); bpy.context.collection.objects.link(o); o.location = loc
    if kind == 'AREA': d.size = size
    elif kind == 'SUN': d.angle = math.radians(size)
    else: d.shadow_soft_size = size
    if at: o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def water(m=None, z=0, scale=(1.6, 6), amp=.06):
    w = bpy.data.materials.new('water'); w.use_nodes = True; nt = w.node_tree; p = nt.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (.006, .018, .020, 1); p.inputs['Roughness'].default_value = .05; p.inputs['IOR'].default_value = 1.33
    tc = nt.nodes.new('ShaderNodeTexCoord'); prev = None
    for sc, st, dist in ((.55, 1., .16), (2.6, .75, .035), (11, .5, .006)):
        mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (sc * .55, sc * 1.5, 1); t = nt.nodes.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 1; t.inputs['Detail'].default_value = 3; b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = st; b.inputs['Distance'].default_value = dist
        nt.links.new(tc.outputs['Object'], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs['Vector']); nt.links.new(t.outputs[0], b.inputs['Height'])
        if prev: nt.links.new(prev.outputs[0], b.inputs['Normal'])
        prev = b
    nt.links.new(prev.outputs[0], p.inputs['Normal']); bpy.ops.mesh.primitive_plane_add(size=900, location=(0, 0, z)); bpy.context.object.data.materials.append(w)


def ridge(y, h, base, col, seed, w=500, s=.02):
    v, f = grid(400, 2, lambda u, t: ((u - .5) * w, 0 * u + y, np.where(t > .5, base + h * (1 + .7 * fbm((u - .5) * w, 0 * u, s, 6, seed)), -2))); m = mat('r%d' % seed, col, 1); mesh('ridge', v, f, m, False)


# ---- the summer --------------------------------------------------------------
def lake():
    """Evening at the jetty: a boat, two people with their backs to us."""
    sky(5, 4, .16, 3.); water(); ridge(260, 14, 2, '#1d2a2a', 1); ridge(420, 34, 6, '#3a4a52', 2, 900, .012)
    pm = mat('pn', '#101a10', .9)
    for i in range(26): pine(R.uniform(-70, -14), R.uniform(70, 95), -.3, R.uniform(7, 14), pm)
    wd = mat('wood', '#6b5a48', .8, noise=('#3a2e24', 3), bump=.6, bs=60)
    for i in range(34): box((R.normal(0, .01), -1 + i * .165, .42 + R.normal(0, .004)), (1.5, .145, .035), wd, .006, (0, 0, R.normal(0, .006)))
    for y in (-.6, 1.5, 3.3, 4.5):
        for x in (-.68, .68): tube([(x, y, -1.2), (x + .02, y, .62)], .06, wd)
    le = mat('leather', '#5a3018', .5, bump=.2, bs=120); cn = mat('canvas', '#c8c0a8', .9, bump=.3, bs=200); inn = mat('in', '#120c08', .9)
    def shoe(x, y, r, sc, m):
        def fn(u, t): q = u * 2 * math.pi; w = .042 * (1 + .18 * np.cos(q)) ; up = np.where(np.cos(q) > .1, .045, .085); k = np.sin(t * math.pi / 2) ** .6; return (w * np.sin(q) * (1 - .45 * t ** 2) * sc, .135 * np.cos(q) * (1 - .50 * t ** 2) * sc - .03 * t * sc, up * k * sc)
        v, f = grid(40, 14, fn); o = mesh('shoe', v, f, m, loc=(x, y, .44)); o.rotation_euler.z = r; q = ball((x + .045 * math.sin(r) * sc, y - .045 * math.cos(r) * sc, .44 + .078 * sc), .03 * sc, inn, (1, 1.5, .25)); q.rotation_euler.z = r
    shoe(-.42, 3.62, .15, 1.05, le); shoe(-.29, 3.66, -.10, 1.05, le); shoe(-.05, 3.85, .5, .72, cn); shoe(.09, 3.74, -.9, .72, cn)
    v, f = grid(90, 60, lambda u, t: ((u - .5) * .62, (t - .5) * .95, .455 + .018 * np.abs(fbm(u * 5, t * 5, 1.6, 4, 2)) + .05 * np.exp(-((t - .5) / .09) ** 2) * (u > .3))); tw = np.where((np.mod(v[:, 1] / .12, 1) < .5)[:, None], np.array(C('#c23a28')), np.array(C('#e8e0d0'))); mesh('towel', v, f, mat('towel', rough=1, attr='col', bump=.6, bs=300), col=tw, loc=(.40, 3.3, 0)).rotation_euler.z = -.3
    tube([(.58, 3.95, .44), (.95, 5.6, 1.75), (1.12, 6.5, 2.30)], [.010, .006, .002], wd)
    sk = mat('wet', '#2a1c14', .35)
    for x, y, r in ((.85, 15.5, .115), (1.75, 17.2, .095)): ball((x, y, .10), r, sk, (1, 1.1, 1.25)); tube([(x - .24, y, -.06), (x - .12, y, .015), (x, y, .03), (x + .12, y, .015), (x + .24, y, -.06)], [.03, .055, .06, .055, .03], sk)
    # rowing boat, moored
    L, W = 3.4, .62
    def hull(u, t, k=1.): e = (1 - np.abs(2 * u - 1) ** 2.6); a = (t - .5) * math.pi; return ((np.sin(a)) * W * k * e ** .6, (u - .5) * L, .34 - .44 * np.cos(a) * e ** .5 * k + .20 * (2 * u - 1) ** 2)
    v, f = grid(60, 24, hull); b = mesh('boat', v, f, mat('boat', '#d8d4c4', .45, noise=('#a8a08c', 5)), loc=(-2.35, 3.9, .02)); so = b.modifiers.new('s', 'SOLIDIFY'); so.thickness = .03; b.rotation_euler.z = .22
    for y in (-.7, .2, .95): box((-2.35 - .22 * y, 3.9 + y, .22), (1.05 - .2 * abs(y), .22, .03), wd, .005, (0, 0, .22))
    tube([(-1.95, 5.4, .42), (-1.3, 5.0, .12), (-.70, 4.6, .56)], .012, wd)
    cam((.25, -.6, 1.62), (-.25, 6, .52), 34, 5.6, (0, 3.9, .5), -1); return dict(exp=.6)


def washing():
    """Sheets on the line against the sun, somebody behind one of them."""
    sky(11, 8, .15, 2.5); zf = lambda x, y: .10 * fbm(x, y, .5, 3, 5); v, f = grid(120, 120, lambda u, t: ((u - .5) * 60, -6 + t * 60, zf((u - .5) * 60, -6 + t * 60))); mesh('ground', v, f, mat('soil', '#4a4a26', 1, noise=('#6b6a35', 1.5)))
    grass(-9, 9, -4.2, 16, 130000 if not DRAFT else 60000, .26, zf); wd = mat('pole', '#5a4a3a', .9, bump=.6, bs=50)
    for x in (-3.4, 3.3): tube([(x, 2, -.1), (x + .04, 2.0, 2.25)], .045, wd)
    sag = lambda x: 2.16 - .22 * (1 - ((x + .05) / 3.35) ** 2); tube([(x, 2, sag(x)) for x in np.linspace(-3.38, 3.32, 40)], .004, wd)
    def cloth(x0, w, h, col, sd, warm=0):
        def fn(u, t): x = x0 + u * w; d = (1 - t); k = .05 + .20 * d; wv = np.sin(u * 17 + sd) * .5 + np.sin(u * 7.3 + sd * 2) * .9 + np.sin(u * 41 + 6 * d + sd) * .22 * (1 - .5 * d); return (x + .015 * np.sin(u * 23), 2 + wv * k * .95 + d ** 2 * .42 * (.6 + .4 * np.sin(u * 3 + sd)), sag(x) - d * h + .02 * np.sin(u * 5) * d)
        v, f = grid(160, 90, fn); o = mesh('sheet', v, f, mat('cl%d' % sd, col, .9, bump=.15, bs=300, thin=.62))
        for u in (.02, .5, .98): box((x0 + u * w, 2, sag(x0 + u * w) + .015), (.014, .03, .075), wd, .003)
    cloth(-3.0, 1.75, 1.55, '#f2efe6', 1); cloth(-1.1, 1.9, 1.6, '#ece8dc', 4); cloth(1.0, .55, .8, '#b8452c', 7); cloth(1.7, .50, .62, '#d8b04a', 9); cloth(2.35, .6, .75, '#3f6a8a', 12)
    m = mat('dress', '#20242c', .9); J = dict(hip=((0, 0, .92), (.17, .13)), sp=((0, 0, 1.12), (.12, .10)), ch=((0, 0, 1.32), (.15, .10)), nk=((0, 0, 1.46), (.05, .05)), hd=((.02, 0, 1.60), (.09, .11)), ls=((-.18, 0, 1.40), (.045, .045)), le=((-.30, 0, 1.62), (.036, .036)), lh=((-.22, 0, 1.88), (.028, .028)), rs=((.18, 0, 1.40), (.045, .045)), re=((.33, 0, 1.58), (.036, .036)), rh=((.30, 0, 1.86), (.028, .028)), sk=((0, 0, .55), (.26, .20)), lf=((-.09, 0, .05), (.05, .05)), rf=((.10, 0, .05), (.05, .05)))
    figure(J, [('hip', 'sp'), ('sp', 'ch'), ('ch', 'nk'), ('nk', 'hd'), ('ch', 'ls'), ('ls', 'le'), ('le', 'lh'), ('ch', 'rs'), ('rs', 're'), ('re', 'rh'), ('hip', 'sk'), ('sk', 'lf'), ('sk', 'rf')], m, (-.12, 2.75, 0))
    pm = mat('tr', '#2c3a1c', .9, thin=.3)
    for i in range(16): pine(R.uniform(-34, 34), R.uniform(34, 44), 0, R.uniform(6, 11), pm)
    cam((.6, -4.4, 1.02), (-.15, 2, 1.28), 42, 2.8, (-.2, 2.1, 1.3), 1.2); return dict(exp=-.45)


def tent():
    """Night, one torch inside the tent, someone reading."""
    flat('#16264e', 1.0); zf = lambda x, y: .08 * fbm(x, y, .6, 3, 8); v, f = grid(120, 120, lambda u, t: ((u - .5) * 50, -6 + t * 50, zf((u - .5) * 50, -6 + t * 50))); mesh('ground', v, f, mat('soil', '#20281a', 1))
    grass(-7, 7, -3.5, 9, 90000 if not DRAFT else 40000, .16, zf, ('#3c4a20', '#5a5a2c', '#2a3a18'), skip=lambda x, y: (abs(x) < 1.12) & (y > .9) & (y < 3.5))
    cv = mat('canvas', '#c98a3a', .85, bump=.3, bs=220, thin=.72); H, W, D = 1.25, 1.05, 2.4
    for s in (-1, 1):
        v, f = grid(50, 40, lambda u, t: (s * (W * (1 - t) + .02) - s * .10 * np.sin(math.pi * t) * (.6 + .4 * np.sin(u * math.pi)), 1.0 + u * D, H * t - .05 * np.sin(math.pi * u) * t + .01 * np.sin(u * 40) * t * (1 - t))); mesh('side', v, f, cv)
    v, f = grid(30, 30, lambda u, t: ((u * 2 - 1) * W * (1 - t), 0 * u + 1.0 + D, H * t)); mesh('back', v, f, cv)
    for s in (-1, 1): v, f = grid(20, 30, lambda u, t: (s * (W * (1 - t)) * (1 - .55 * u * (1 - t * .6)), 1.0 - .02 - .10 * np.sin(u * 6) * (1 - t), H * t)); mesh('flap', v, f, cv)
    wd = mat('pole', '#6a5a44', .8); tube([(0, .99, -.1), (0, .99, H + .10)], .016, wd)
    for s in (-1, 1): tube([(0, .99, H + .05), (s * .9, -.75, .02)], .004, wd)
    lamp('POINT', (.34, 2.0, .42), 26, '#ffc27a', .03); sil = mat('sil', '#1a1410', .9)
    J = dict(hip=((0, 0, .12), (.14, .12)), sp=((.06, 0, .32), (.11, .09)), ch=((.12, 0, .50), (.14, .09)), nk=((.17, 0, .61), (.045, .045)), hd=((.22, 0, .72), (.08, .095)), rs=((.12, -.12, .52), (.045, .045)), re=((.28, -.12, .36), (.035, .035)), rh=((.40, -.06, .44), (.026, .026)), kn=((.40, 0, .32), (.065, .065)), ft=((.44, 0, .05), (.045, .045)))
    figure(J, [('hip', 'sp'), ('sp', 'ch'), ('ch', 'nk'), ('nk', 'hd'), ('ch', 'rs'), ('rs', 're'), ('re', 'rh'), ('hip', 'kn'), ('kn', 'ft')], sil, (-.42, 1.9, .02)); box((.02, 1.85, .52), (.16, .02, .12), sil, .002, (0, .4, 0))
    pm = mat('tr', '#060a08', 1)
    for i in range(20): x = R.uniform(-16, 16); pine(x, R.uniform(10, 18), -.1, R.uniform(3.5, 6) + abs(x) * .28, pm)
    st = mat('star', '#ffffff', emit='#dfe8ff', es=30); n = 260; P = np.stack([R.uniform(-70, 70, n), 0 * R.random(n) + 90, R.uniform(14, 75, n)], 1); q = R.uniform(.03, .11, n)[:, None]; V = np.stack([P + q * np.array([-1, 0, 0]), P + q * np.array([0, 0, -1]), P + q * np.array([1, 0, 0]), P + q * np.array([0, 0, 1])], 1).reshape(-1, 3); mesh('stars', V, np.arange(n * 4).reshape(-1, 4), st, False)
    cam((-1.5, -3.6, .95), (.1, 2, 1.12), 36, 2.4, (0, 1.2, .6), 1); return dict(exp=1.0)


def dive():
    """The dive. The shutter was a second late, as always."""
    sky(16, -12, .15, 2.2); water(); ridge(300, 10, 1, '#26403a', 3, 700, .02); ridge(500, 40, 5, '#54707a', 6, 1200, .008)
    wd = mat('wood', '#6b5a48', .8, noise=('#3a2e24', 3), bump=.6, bs=60)
    for i in range(18): box((-3.9 + i * .165, 6.2, .55), (.145, 1.3, .04), wd, .006)
    for x in (-3.6, -2.3, -1.15):
        for y in (5.65, 6.75): tube([(x, y, -1), (x, y, .75)], .06, wd)
    ds = mat('drop', '#eef6ff', .03, trans=1); ds.node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value = 1.33; cx, cy = .75, 6.2
    n = 5200 if not DRAFT else 2600; a = R.uniform(0, 6.28, n); e = np.where(R.random(n) < .45, R.uniform(1.15, 1.5, n), R.uniform(.5, 1.25, n)); sp = R.uniform(1.4, 5.0, n) * (.6 + .4 * np.sin(e)) * (1 + .3 * np.sin(a * 5 + 1) * np.sin(a * 3)); tt = R.uniform(.16, .30, n); rr = .12 + sp * np.cos(e) * tt * .8; z = sp * np.sin(e) * tt - 4.9 * tt * tt; k = z > 0; a, rr, z = a[k], rr[k], z[k]; n = len(a); q = np.where(R.random(n) < .07, R.uniform(.012, .030, n), R.uniform(.0025, .010, n))
    phi = (1 + 5 ** .5) / 2; iv = np.array([(-1, phi, 0), (1, phi, 0), (-1, -phi, 0), (1, -phi, 0), (0, -1, phi), (0, 1, phi), (0, -1, -phi), (0, 1, -phi), (phi, 0, -1), (phi, 0, 1), (-phi, 0, -1), (-phi, 0, 1)]) / 1.902; fi = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    P = np.stack([cx + rr * np.cos(a), cy + rr * np.sin(a), z], 1); st = np.stack([1 + 0 * q, 1 + 0 * q, 1 + R.uniform(0, 1.6, n)], 1); V = (P[:, None] + iv[None] * (q[:, None] * st)[:, None]).reshape(-1, 3); mesh('drops', V, (np.arange(n)[:, None, None] * 12 + fi[None]).reshape(-1, 3), ds)
    def crown(u, t): an = u * 6.283; h = (.42 + .20 * np.sin(an * 5 + 1) + .14 * np.sin(an * 9 + 2) + .07 * np.sin(an * 17)) * t; r = .26 + .20 * t ** 1.5 + .03 * np.sin(an * 7) * t; return (cx + r * np.cos(an), cy + r * np.sin(an), h - .02)
    v, f = grid(220, 40, crown); w = mesh('crown', v, f, ds); so = w.modifiers.new('s', 'SOLIDIFY'); so.thickness = .012
    v, f = grid(260, 160, lambda u, t: (cx + (.2 + 2.6 * t) * np.cos(u * 6.283), cy + (.2 + 2.6 * t) * np.sin(u * 6.283), .012 - .05 * t ** 3 + .055 * np.sin(t * 34) * np.exp(-t * 3.2) * (1 - t))); mesh('rings', v, f, bpy.data.materials['water'])
    cam((.1, -1.2, .95), (.0, 6.2, .78), 46, 5.6, (.75, 6.2, .5), -3.2); return dict(exp=.0)


def picnic():
    """Straight down: the blanket, the thermos, what is left of lunch, leaf shade."""
    flat('#9ab8e0', .35); lamp('SUN', (2, -1, 6), 5.2, '#ffe2b4', .53, (0, .3, 0))
    v, f = grid(60, 60, lambda u, t: ((u - .5) * 6, (t - .5) * 5, 0 * u - .02)); mesh('g', v, f, mat('soil', '#38401c', 1)); grass(-2.2, 2.2, -1.7, 1.7, 90000 if not DRAFT else 40000, .10, cols=('#4c6a24', '#7a8a34', '#35521c'), skip=lambda x, y: (np.abs(x * .97 + y * .24) < .88) & (np.abs(y * .97 - x * .24) < .66))
    n = 260; v, f = grid(n, n, lambda u, t: ((u - .5) * 1.8, (t - .5) * 1.36, .025 + .010 * fbm(u * 6, t * 6, 1.4, 4, 3) + .012 * np.abs(np.sin(u * 5 + t * 3)) ** 8)); ux, uy = (v[:, 0] / .13), (v[:, 1] / .13); a = (np.mod(ux, 1) < .5).astype(float); b = (np.mod(uy, 1) < .5).astype(float); w = (a + b)[:, None] / 2; tint = np.array(C('#f0e8d8')) * (1 - w) + np.array(C('#a81f1c')) * w; bl = mesh('blanket', v, f, mat('wool', rough=1, attr='col', bump=.5, bs=260), col=tint); bl.rotation_euler.z = .245
    cr = mat('steel', '#c8c8c8', .25, 1.); gr = mat('thermos', '#2f5a4a', .35, bump=.08, bs=600); tube([(-.42, .30, .085), (-.05, .40, .085)], .047, gr, 48); tube([(-.05, .40, .085), (.02, .418, .085)], [.044, .040], cr, 48)
    def lathe(P, m, loc, seg=72): V = [(r * math.cos(q), r * math.sin(q), z) for r, z in P for q in np.linspace(0, 2 * math.pi, seg, endpoint=False)]; return mesh('l', V, [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(len(P) - 1) for j in range(seg)], m, loc=loc)
    en = mat('enamel', '#e8e6dc', .22, bump=.05, bs=40); bl2 = mat('rim', '#20386a', .25); 
    for (x, y) in ((.38, .02), (-.30, -.26)): lathe([(0, .004), (.085, .004), (.105, .012), (.125, .022), (.128, .024), (.126, .027), (.104, .017), (.084, .009), (0, .009)], en, (x, y, .034)); lathe([(.1262, .0225), (.1295, .0245), (.126, .0278)], bl2, (x, y, .034))
    ap = mat('apple', '#b8342a', .32, noise=('#c8a83c', 9)); 
    for x, y in ((.34, .04), (.62, .34), (.70, .28)): lathe([(0, .012), (.014, .003), (.026, .002), (.038, .016), (.041, .038), (.034, .060), (.018, .068), (.006, .062), (0, .058)], ap, (x, y, .040)); tube([(x, y, .098), (x + .006, y + .004, .118)], .0015, mat('stem', '#3a2a18', .9))
    br = mat('crust', '#a8682c', .75, noise=('#5a2e10', 14), bump=1., bs=36); v, f = grid(60, 40, lambda u, t: (((u - .5) * .30), .055 * np.sin(math.pi * np.clip(u, .001, .999)) ** .35 * np.cos(t * math.pi), .055 * np.sin(math.pi * np.clip(u, .001, .999)) ** .35 * np.sin(t * math.pi))); q = mesh('bread', v, f, br, loc=(-.06, -.02, .036)); q.rotation_euler.z = .6
    wd = mat('board', '#8a6238', .6, noise=('#5a3c20', 5), bump=.2, bs=30); box((-.04, -.02, .032), (.36, .20, .016), wd, .006, (0, 0, .5)); box((-.34, -.26, .056), (.19, .012, .002), cr, .001, (0, 0, .9)); 
    bk = mat('cover', '#c8b48a', .85); box((.52, -.34, .044), (.13, .19, .018), bk, .002, (0, 0, -.35)); box((.52, -.34, .0545), (.128, .188, .003), mat('cv', '#28586a', .7), .001, (0, 0, -.35)); st = mat('straw', '#c8a860', .8, bump=.8, bs=130); lathe([(0, .10), (.05, .102), (.085, .092), (.092, .05), (.095, .012), (.14, .006), (.19, .010), (.192, .013), (.14, .010), (.098, .016)], st, (-.62, .02, .036)); lathe([(.0935, .045), (.0965, .013), (.099, .013), (.096, .046)], mat('band', '#2a2420', .8), (-.62, .02, .036))
    lf = mat('leaf', '#4a6a20', .6, thin=.3); n = 1500; P = np.stack([R.normal(.9, 1.0, n), R.normal(-.1, .9, n), R.uniform(2.2, 3.0, n)], 1); a = R.uniform(0, 6.28, n); s = R.uniform(.04, .09, n)[:, None]; d = np.stack([np.cos(a), np.sin(a), 0 * a], 1); e = np.stack([-np.sin(a), np.cos(a), .4 + 0 * a], 1); V = np.stack([P - d * s, P - e * s * .55, P + d * s, P + e * s * .55], 1).reshape(-1, 3); o = mesh('leaves', V, np.arange(n * 4).reshape(-1, 4), lf, False); o.visible_camera = False
    cam((.02, -.12, 2.05), (.02, .02, 0), 46, 5.6, (0, 0, .05), 7); return dict(exp=-.1)


def cat():
    """The cat on the sill, ten in the morning, garden burnt out behind."""
    flat('#dfe8ee', 1.6); wl = mat('wall', '#7a6a58', .95, bump=.15, bs=80); wp = mat('paint', '#e8e2d4', .4, bump=.1, bs=60)
    for x, z, w, h in ((-2.0, 1, 2.6, 4), (2.0, 1, 2.6, 4), (0, -.9, 1.5, 1.8), (0, 2.75, 1.5, 1.5)): box((x, .1, z), (w, .24, h), wl, .002)
    box((0, -.10, -.02), (1.62, .36, .045), wp, .01)
    for x in (-.70, 0, .70): box((x, .06, 1.0), (.06 if x else .05, .06, 2.05), wp, .008)
    for z in (.05, 1.25, 1.97): box((0, .06, z), (1.46, .055, .055), wp, .008)
    lf = mat('leaf', '#7a9a48', .6, thin=.5); n = 9000; P = np.stack([R.normal(0, 3.2, n), R.uniform(3, 8, n), R.normal(.2, 1.5, n)], 1); a = R.uniform(0, 6.28, n); s = R.uniform(.06, .16, n)[:, None]; d = np.stack([np.cos(a), R.normal(0, .5, n), np.sin(a)], 1); e = np.stack([-np.sin(a), R.normal(0, .5, n), np.cos(a)], 1); mesh('garden', np.stack([P - d * s, P - e * s * .6, P + d * s, P + e * s * .6], 1).reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), lf, False)
    fur = mat('fur', '#2c211a', .85, noise=('#5a4030', 30), bump=.8, bs=160)
    T = [(1.02, -.12, .10), (.86, -.12, .07), (.70, -.13, .055), (.55, -.14, .075), (.42, -.14, .14), (.35, -.13, .23), (.345, -.13, .31), (.375, -.13, .36)]; rad = [.034, .030, .026, .024, .023, .022, .019, .004]
    q = np.linspace(0, len(T) - 1, 90); i0 = np.minimum(q.astype(int), len(T) - 2); fr = (q - i0)[:, None]; TT = np.array(T); g = np.gradient(TT, axis=0); h1 = 2 * fr ** 3 - 3 * fr ** 2 + 1; PP = h1 * TT[i0] + (fr ** 3 - 2 * fr ** 2 + fr) * g[i0] + (1 - h1) * TT[i0 + 1] + (fr ** 3 - fr ** 2) * g[i0 + 1]; rr = np.interp(q, range(len(T)), rad); tube([tuple(p) for p in PP], [float(x) * .7 for x in rr], fur, 24)
    n = 60000 if not DRAFT else 24000; k = R.integers(0, 88, n); fr = R.random((n, 1)); ax = PP[k + 1] - PP[k]; ax /= np.linalg.norm(ax, axis=1, keepdims=True); o_ = np.cross(ax, R.normal(0, 1, (n, 3))); o_ /= np.linalg.norm(o_, axis=1, keepdims=True); p = PP[k] * (1 - fr) + PP[k + 1] * fr + o_ * (rr[k] * .7)[:, None]; d = o_ * .55 + ax * .9 + R.normal(0, .12, (n, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); L = R.uniform(.014, .030, (n, 1)); sd = np.cross(d, o_); sd /= np.linalg.norm(sd, axis=1, keepdims=True) + 1e-6
    band = (np.sin(k * .30) > .25)[:, None]; cc = np.where(band, np.array(C('#3a2618')), np.array(C('#a8764a'))) * R.uniform(.7, 1.3, (n, 1)); V = np.stack([p - sd * .0007, p + sd * .0007, p + d * L], 1).reshape(-1, 3); mesh('hair', V, np.arange(n * 3).reshape(-1, 3), mat('hr', rough=.6, attr='col', thin=.4), False, col=np.repeat(cc, 3, 0))
    def cur(x0, x1, sd): v, f = grid(140, 40, lambda u, t: (x0 + (x1 - x0) * u * (1 - .25 * np.sin(math.pi * t) * .4), -.20 + .035 * np.sin(u * 38 + sd) + .012 * np.sin(u * 91), -.45 + 2.7 * t)); mesh('cur', v, f, mat('curtain%d' % sd, '#e8d8b0', .95, bump=.3, bs=400, thin=.65))
    cur(-1.05, -.55, 1); cur(.80, 1.2, 2); tc = mat('pot', '#a8583a', .85, bump=.2, bs=60); tube([(-.36, -.10, .01), (-.36, -.10, .12)], [.05, .068], tc, 40)
    for i in range(26): a = R.uniform(0, 6.28); l = R.uniform(.06, .15); tube([(-.36, -.10, .11), (-.36 + math.cos(a) * l * .5, -.10 + math.sin(a) * l * .4, .11 + l * .9), (-.36 + math.cos(a) * l, -.10 + math.sin(a) * l * .7, .11 + l * 1.1)], [.004, .010, .001], lf, 5)
    lamp('SUN', (3, 6, 5), 5, '#ffe8c0', .53, (0, 0, 0)); cam((-.10, -2.0, .50), (.05, 0, .36), 50, 1.8, (.45, -.13, .15), 1.5); return dict(exp=-.35)


def snow():
    """The last slide is always the wrong one: January, the same house."""
    flat('#3a5078', .55); zf = lambda x, y: .22 * fbm(x, y, .28, 4, 12); 
    v, f = grid(500, 500, lambda u, t: ((u - .5) * 40, -7 + t * 40, zf((u - .5) * 40, -7 + t * 40))); 
    for i in range(17):
        t = i / 16; cx, cy = .5 + (.22 if i % 2 else -.12) - 1.5 * t + .3 * math.sin(t * 4), -4.6 + t * 12.2; d = np.hypot((v[:, 0] - cx) * 1.5, v[:, 1] - cy); v[:, 2] -= .13 * np.exp(-(d / .16) ** 4); v[:, 2] += .03 * np.exp(-((d - .24) / .07) ** 2)
    mesh('snow', v, f, mat('snow', '#e8eef6', .6, bump=.35, bs=26)); wall = mat('wall', '#5a2a20', .85, bump=.25, bs=14); sn = mat('cap', '#e8eef6', .6, bump=.3, bs=20)
    X, Y0 = -1.6, 9.0; box((X, Y0 + 2.5, 1.2), (5.6, 5, 2.7), wall, .01)
    for i in range(22): box((X, Y0 - .012, -.05 + i * .125), (5.6, .02, .112), wall, .004)
    for s in (-1, 1): box((X + s * 1.62, Y0 + 2.4, 3.55), (3.7, 5.9, .10), mat('roof', '#28201c', .9), .01, (0, s * .62, 0)); box((X + s * 1.66, Y0 + 2.4, 3.73), (3.8, 6.0, .24), sn, .10, (0, s * .62, 0))
    v = [(X - 2.8, Y0, 2.5), (X + 2.8, Y0, 2.5), (X, Y0, 4.5)]; mesh('gable', v, [(0, 1, 2)], wall, False); gl = mat('glow', '#ffb45a', emit='#ffb050', es=6.5); wp = mat('frame', '#d8d4c8', .6)
    for x in (X - 1.5, X + .1): 
        box((x, Y0 - .02, 1.25), (.9, .04, 1.05), gl, .001)
        for q in (-.47, 0, .47): box((x + q, Y0 - .06, 1.25), (.05, .05, 1.12), wp, .004)
        for q in (-.55, .05, .55): box((x, Y0 - .06, 1.25 + q), (.98, .05, .05), wp, .004)
        box((x, Y0 - .10, .72), (1.05, .14, .07), sn, .03); lamp('AREA', (x, Y0 - .15, 1.2), 34, '#ffb060', .9, (x, 2, -.4))
    box((X + 1.75, Y0 - .03, 1.0), (.85, .06, 1.95), mat('door', '#2a4a3a', .6), .006); pm = mat('tr', '#0c1614', 1); 
    for i in range(24): pine(R.uniform(-20, 20), R.uniform(16, 26), -.2, R.uniform(7, 13), pm)
    fl = mat('flake', '#ffffff', .8, emit='#b8c8e0', es=.5); n = 1500; P = np.stack([R.uniform(-9, 9, n), R.uniform(-4, 12, n), R.uniform(0, 7, n)], 1); q = R.uniform(.006, .017, (n, 1)); d1 = R.normal(0, 1, (n, 3)); d1 /= np.linalg.norm(d1, axis=1, keepdims=True); d2 = np.cross(d1, R.normal(0, 1, (n, 3))); d2 /= np.linalg.norm(d2, axis=1, keepdims=True); mesh('fl', np.stack([P - d1 * q, P - d2 * q, P + d1 * q, P + d2 * q], 1).reshape(-1, 3), np.arange(n * 4).reshape(-1, 4), fl, False)
    cam((.9, -5.6, 1.55), (-.9, 9, 1.75), 38, 4, (-1, 8, 1), -1); return dict(exp=1.0)


# ---- film --------------------------------------------------------------------
def blur(a, r):
    for ax in (0, 1):
        k = np.exp(-np.linspace(-2.5, 2.5, 2 * r + 1) ** 2 / 2); k /= k.sum(); a = np.apply_along_axis(lambda m: np.convolve(np.pad(m, r, 'edge'), k, 'valid'), ax, a)
    return a


def film(src, dst, seed, leak=0., fade=.5, warm=0.):
    im = bpy.data.images.load(src); w, h = im.size; a = np.empty(w * h * 4, 'f'); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[..., :3].copy(); r = np.random.default_rng(seed); u = w / 1536
    lum = a @ np.array([.3, .6, .1]); hi = np.clip(lum - .78, 0, 1) * 3; sm = hi[::4, ::4]; hal = np.repeat(np.repeat(blur(sm, max(3, int(9 * u))), 4, 0), 4, 1)[:h, :w]; a += hal[..., None] * np.array([.42, .13, .05])  # halation off the film base
    s = a[::2, ::2]; soft = np.repeat(np.repeat(np.stack([blur(s[..., c], 1) for c in range(3)], -1), 2, 0), 2, 1)[:h, :w]; a = a * .62 + soft * .38
    y, x = np.mgrid[0:h, 0:w]; dx, dy = (x / w - .5), (y / h - .5) * h / w; a *= (1 - .85 * (dx * dx + dy * dy))[..., None]
    a = np.clip(a, 0, 1); a = a * (1 - .30) + (a * a * (3 - 2 * a)) * .30
    cy = np.array([.075, .028, .050]) * fade; a = a * (np.array([1.0, .955, .915]) - cy) + cy; a[..., 0] *= 1 + .05 * fade + warm; a[..., 2] *= 1 - .07 * fade - warm  # dyes go: cyan first, so the shadows turn magenta
    if leak: g = np.exp(-((x / w - 1.02) / .16) ** 2) * (.7 + .3 * np.sin(y / h * 5 + seed)); a += (g * leak)[..., None] * np.array([1., .42, .10])
    g = r.normal(0, 1, (h, w, 3)); g = g * .55 + np.stack([blur(g[..., c], 1) for c in range(3)], -1) * 1.5; a += g * (.030 * (1 - .55 * np.clip(lum, 0, 1)))[..., None]
    for _ in range(int(16)): px, py, q = r.integers(0, w), r.integers(0, h), r.uniform(.5, 1.6) * u + .4; d = ((x[max(0, py - 6):py + 7, max(0, px - 6):px + 7] - px) ** 2 + (y[max(0, py - 6):py + 7, max(0, px - 6):px + 7] - py) ** 2); a[max(0, py - 6):py + 7, max(0, px - 6):px + 7] *= (1 - .7 * np.exp(-d / q / q))[..., None]
    out = np.ones((h, w, 4), 'f'); out[..., :3] = np.clip(a, 0, 1); im2 = bpy.data.images.new('o', w, h); im2.pixels.foreach_set(out.ravel()); im2.filepath_raw = dst; im2.file_format = 'JPEG'; im2.save(quality=92) if 'quality' in im2.bl_rna.functions['save'].parameters else im2.save()


LOOK = dict(lake=(.10, .5, .02), washing=(.0, .7, .03), tent=(0, .35, 0), dive=(.16, .6, 0), picnic=(.0, .8, .01), cat=(.0, .55, .02), snow=(0, .4, 0))
for i, n in enumerate(NAMES or list(LOOK)):
    t = time.time(); R = np.random.default_rng(10 + i); s = reset(); o = globals()[n](); s.view_settings.exposure = o['exp']; raw = HERE + '/raw-' + n + '.png'; s.render.image_settings.file_format = 'PNG'; s.render.filepath = raw; bpy.ops.render.render(write_still=True); l = LOOK[n]; film(raw, HERE + '/' + ('draft-' if DRAFT else '') + n + '.jpg', i + 3, *l); os.remove(raw); print('SLIDE', n, round(time.time() - t, 1), flush=True)
