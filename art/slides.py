"""One summer on slide film, seven frames. Nobody is ever in the picture: only what they left a second ago.
blender -b -P slides.py -- <names...> [draft] [grade] [sheet]
  draft  900x600, few samples      grade  skip Cycles, develop the last raw frame again
  layers snow:back,house           the same set taken apart for the site: wider frame, one EXR (RGBA + Z) per layer
Raw linear frames and cloth caches live in .work/s and can be thrown away."""
import bpy, math, os, sys, time
import numpy as np
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
TMP = os.path.join(HERE, '..', '.work', 's'); os.makedirs(TMP, exist_ok=True)
A = sys.argv[sys.argv.index('--') + 1:]; FLAGS = ('draft', 'grade', 'sheet', 'layers'); DRAFT, GRADE, SHEET, LAYERS = (f in A for f in FLAGS)
NAMES = [a for a in A if a not in FLAGS]
ALL = ('lake', 'dive', 'washing', 'tent', 'picnic', 'cat', 'snow')
LOOK = {}
R = np.random.default_rng(4); PI = math.pi; TAU = 2 * PI
C = lambda h: tuple((lambda x: x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5))
A3 = lambda *p: np.array(p, float)
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


# ---- scene -------------------------------------------------------------------
def reset(samples=80):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = d.type == 'METAL'
    c.device = 'GPU'; c.samples = 28 if DRAFT else samples; c.use_denoising = True; c.max_bounces = 10; c.transparent_max_bounces = 24
    c.sample_clamp_indirect = 12; c.caustics_reflective = c.caustics_refractive = False; c.use_adaptive_sampling = True; c.adaptive_threshold = .02
    c.volume_step_rate = 3; c.volume_max_steps = 48; s.render.resolution_x, s.render.resolution_y = (900, 600) if DRAFT else (1536, 1024)
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    f = s.render.image_settings; f.file_format = 'OPEN_EXR'; f.color_depth = '16'
    return s


def cam(loc, at, lens=50, f=4, focus=None, roll=0):
    d = bpy.data.cameras.new('c'); o = bpy.data.objects.new('c', d); bpy.context.collection.objects.link(o); d.lens = lens; o.location = loc
    o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); o.rotation_euler.rotate_axis('Z', math.radians(roll))
    d.clip_end = 3000; d.dof.use_dof = True; d.dof.aperture_fstop = f; d.dof.focus_distance = (Vector(focus or at) - Vector(loc)).length
    bpy.context.scene.camera = o; return o


def lamp(kind, loc, e, col='#ffffff', size=.1, at=None):
    d = bpy.data.lights.new('l', kind); d.energy = e; d.color = C(col); o = bpy.data.objects.new('l', d); bpy.context.collection.objects.link(o); o.location = loc
    if kind == 'AREA': d.size = size
    elif kind == 'SUN': d.angle = math.radians(size)
    else: d.shadow_soft_size = size
    o.visible_camera = False
    if at: o.rotation_euler = (Vector(at) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o


def tag(name):
    """Everything put on the set since the last call belongs to this layer."""
    for o in bpy.context.scene.collection.all_objects:
        if 'layer' not in o: o['layer'] = name


def split(o, pick, yes, no):
    """One field of copies in two layers, cut by where each copy stands."""
    me = o.data; n = len(me.vertices); P = np.empty(n * 3, 'f'); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); k = pick(P); keep = {}
    for a, t, key, w in (('rot', 'FLOAT_VECTOR', 'vector', 3), ('scl', 'FLOAT_VECTOR', 'vector', 3), ('idx', 'INT', 'value', 1)): v = np.empty(n * w, 'i' if t == 'INT' else 'f'); me.attributes[a].data.foreach_get(key, v); keep[a] = (t, key, v.reshape(n, w))
    for sel, name in ((k, yes), (~k, no)):
        m = bpy.data.meshes.new(name); m.vertices.add(int(sel.sum())); m.vertices.foreach_set('co', P[sel].ravel())
        for a, (t, key, v) in keep.items(): m.attributes.new(a, t, 'POINT').data.foreach_set(key, np.ascontiguousarray(v[sel]).ravel())
        q = bpy.data.objects.new(o.name + '-' + name, m); bpy.context.collection.objects.link(q); q.modifiers.new('g', 'NODES').node_group = o.modifiers['g'].node_group; q['layer'] = name
    bpy.data.objects.remove(o)


# ---- shader shorthand --------------------------------------------------------
def nd(nt, kind, ins=None, **props):
    n = nt.nodes.new('ShaderNode' + kind)
    for k, v in props.items(): setattr(n, k, v)
    for k, v in (ins or {}).items():
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, n.inputs[k])
        else: n.inputs[k].default_value = v
    return n


def mth(nt, op, a, b=0.): return nd(nt, 'Math', {0: a, 1: b}, operation=op).outputs[0]
def mixc(nt, f, a, b, blend='MIX'):
    g = lambda v: (*C(v), 1) if isinstance(v, str) else v
    return nd(nt, 'Mix', {0: f, 6: g(a), 7: g(b)}, data_type='RGBA', blend_type=blend).outputs[2]
def ramp(nt, f, stops):
    r = nd(nt, 'ValToRGB', {0: f}); e = r.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for q, (p, c) in zip(e, stops): q.position = p; q.color = (*C(c), 1) if isinstance(c, str) else (c, c, c, 1)
    return r.outputs[0]
def objco(nt): return nd(nt, 'TexCoord').outputs['Object']
def noise(nt, scale, detail=6, stretch=(1, 1, 1), vec=None, rough=.55, dist=0):
    v = nd(nt, 'Mapping', {0: vec or objco(nt), 3: stretch}).outputs[0]
    return nd(nt, 'TexNoise', {'Vector': v, 'Scale': scale, 'Detail': detail, 'Roughness': rough, 'Distortion': dist}).outputs[0]
def attr(nt, name): return nd(nt, 'Attribute', attribute_name=name).outputs['Color']
def bump(nt, h, st, dist, prev=None): return nd(nt, 'Bump', {'Height': h, 'Strength': st, 'Distance': dist, **({'Normal': prev} if prev else {})}).outputs[0]


def mat(name, col='#888888', rough=.7, metal=0., thin=0., bmp=(), attrib=None, var=None, sheen=0., emit=None, spec=.5, sss=0.):
    """Principled with the usual needs: patchy colour, layered bumps, light through thin things. `col` may be a function of the node tree."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']
    c = attr(nt, attrib) if attrib else col(nt) if callable(col) else (*C(col), 1)
    if var: c = mixc(nt, ramp(nt, noise(nt, var[1]), [(.35, 0.), (.65, 1.)]), c, var[0])
    r = rough(nt) if callable(rough) else rough; prev = None
    for sc, st, d in bmp: prev = bump(nt, noise(nt, sc, 8), st, d, prev)
    for k, v in (('Base Color', c), ('Roughness', r), ('Metallic', metal), ('Normal', prev), ('Sheen Weight', sheen), ('Specular IOR Level', spec), ('Subsurface Weight', sss)):
        if v is None: continue
        if isinstance(v, bpy.types.NodeSocket): nt.links.new(v, p.inputs[k])
        else: p.inputs[k].default_value = v
    if emit: p.inputs['Emission Color'].default_value = (*C(emit[0]), 1); p.inputs['Emission Strength'].default_value = emit[1]
    if thin:
        t = nd(nt, 'BsdfTranslucent', {0: c}); x = nd(nt, 'MixShader', {0: thin, 1: p.outputs[0], 2: t.outputs[0]}); nt.links.new(x.outputs[0], nt.nodes['Material Output'].inputs[0])
    return m


def surface(m): return m.node_tree.nodes['Material Output'].inputs[0].links[0].from_socket
def over(m, fac, shader):
    """Lay another shader over a finished material."""
    nt = m.node_tree; x = nd(nt, 'MixShader', {0: fac, 1: surface(m), 2: shader}); nt.links.new(x.outputs[0], nt.nodes['Material Output'].inputs[0]); return m


def wood(name, light, dark, axis=0, sc=1., rough=.75, grey=None, wet=None, var=.35):
    """Sawn wood: grain runs along one axis, every piece a little different, ends darker where water got in."""
    st = [9., 9., 9.]; st[axis] = .55
    def col(nt):
        rnd = nd(nt, 'ObjectInfo').outputs['Random']; o = nd(nt, 'VectorMath', {0: objco(nt), 1: nd(nt, 'CombineXYZ', {0: mth(nt, 'MULTIPLY', rnd, 37.), 1: mth(nt, 'MULTIPLY', rnd, 91.)}).outputs[0]}, operation='ADD').outputs[0]
        g = noise(nt, 6 * sc, 10, st, o, .65, .6); c = mixc(nt, ramp(nt, g, [(.36, 0.), (.62, 1.)]), dark, light)
        fine = noise(nt, 40 * sc, 4, st, o); c = mixc(nt, mth(nt, 'MULTIPLY', ramp(nt, fine, [(.52, 0.), (.66, 1.)]), .45), c, dark)
        if grey: c = mixc(nt, ramp(nt, noise(nt, 1.7 * sc, 5, vec=o), [(.4, 0.), (.62, .85)]), c, grey)
        v = mth(nt, 'ADD', mth(nt, 'MULTIPLY', rnd, 2 * var), 1 - var); return mixc(nt, 1., c, nd(nt, 'CombineXYZ', {0: v, 1: v, 2: v}).outputs[0], 'MULTIPLY')
    m = mat(name, col, rough); nt = m.node_tree; p = nt.nodes['Principled BSDF']
    b = bump(nt, noise(nt, 40 * sc, 6, st), .55, .003 / sc); b = bump(nt, noise(nt, 6 * sc, 8, st, dist=.6), .5, .008 / sc, b); nt.links.new(b, p.inputs['Normal'])
    if wet:  # soaked wood goes dark and glossy
        w = wet(nt); c = p.inputs['Base Color'].links[0].from_socket; nt.links.new(mixc(nt, mth(nt, 'MULTIPLY', w, .72), c, '#0c0805'), p.inputs['Base Color']); nt.links.new(mth(nt, 'SUBTRACT', rough, mth(nt, 'MULTIPLY', w, rough - .16)), p.inputs['Roughness'])
    return m


def paint(name, col, under, wear=.5, sc=5, rough=.42, dirt=None):
    """Old oil paint: it lifts in flakes and shows what is under it."""
    def at(nt): r = nd(nt, 'ObjectInfo').outputs['Random']; return nd(nt, 'VectorMath', {0: objco(nt), 1: nd(nt, 'CombineXYZ', {0: mth(nt, 'MULTIPLY', r, 31.), 1: mth(nt, 'MULTIPLY', r, 73.), 2: mth(nt, 'MULTIPLY', r, 11.)}).outputs[0]}, operation='ADD').outputs[0]
    def mask(nt): return ramp(nt, noise(nt, sc, 12, vec=at(nt), rough=.68), [(wear - .012, 1.), (wear + .012, 0.)])
    def c(nt):
        a = mixc(nt, ramp(nt, noise(nt, sc * .6, 6), [(.3, 0.), (.75, .35)]), col, dirt or under); return mixc(nt, mask(nt), a, under)
    m = mat(name, c, rough); nt = m.node_tree; k = mask(nt); h = mth(nt, 'SUBTRACT', mth(nt, 'MULTIPLY', noise(nt, 70, 4), .12), k)
    nt.links.new(bump(nt, h, .9, .0012), nt.nodes['Principled BSDF'].inputs['Normal']); nt.links.new(mth(nt, 'ADD', mth(nt, 'MULTIPLY', k, .4), rough), nt.nodes['Principled BSDF'].inputs['Roughness']); return m


# ---- sky and distance --------------------------------------------------------
def skygroup(build):
    """The sky is one function of direction: the world uses it, and so does the haze on far hills, so they always meet."""
    g = bpy.data.node_groups.new('SKY', 'ShaderNodeTree'); g.interface.new_socket('Dir', in_out='INPUT', socket_type='NodeSocketVector'); g.interface.new_socket('Color', in_out='OUTPUT', socket_type='NodeSocketColor')
    i, o = g.nodes.new('NodeGroupInput'), g.nodes.new('NodeGroupOutput'); g.links.new(build(g, i.outputs[0]), o.inputs[0])
    nt = bpy.context.scene.world.node_tree; s = nd(nt, 'Group', {}, node_tree=g); nt.links.new(nd(nt, 'TexCoord').outputs['Generated'], s.inputs[0]); nt.links.new(s.outputs[0], nt.nodes['Background'].inputs[0]); nt.nodes['Background'].inputs[1].default_value = 1


def sundir(el, rot): e, r = math.radians(el), math.radians(rot); return Vector((math.sin(r) * math.cos(e), math.cos(r) * math.cos(e), math.sin(e)))


def sky(el, rot, st=.1, dust=1., sun=3., suncol='#ffe8c8', soft=.55, clouds=None, tint=None):
    def build(g, d):
        t = nd(g, 'TexSky', {}); t.sky_type = 'MULTIPLE_SCATTERING'; t.sun_elevation = math.radians(el); t.sun_rotation = math.radians(rot); t.sun_disc = False; t.aerosol_density = dust; g.links.new(d, t.inputs[0])
        c = mixc(g, 1., t.outputs[0], (st, st, st, 1), 'MULTIPLY')
        if tint: c = mixc(g, 1., c, (*tint, 1), 'MULTIPLY')
        if clouds:  # high thin cloud, flattened towards the horizon
            s = nd(g, 'SeparateXYZ', {0: d}); k = mth(g, 'ADD', mth(g, 'MAXIMUM', s.outputs[2], 0.), .12); v = nd(g, 'CombineXYZ', {0: mth(g, 'DIVIDE', s.outputs[0], k), 1: mth(g, 'DIVIDE', s.outputs[1], k)}).outputs[0]
            n = noise(g, clouds['scale'], 9, clouds.get('stretch', (1, 1, 1)), v, .6, .5); f = mth(g, 'MULTIPLY', ramp(g, n, [(clouds['lo'], 0.), (clouds['hi'], 1.)]), clouds['a'])
            f = mth(g, 'MULTIPLY', f, ramp(g, s.outputs[2], [(.01, 0.), (.12, 1.)])); c = mixc(g, f, c, (*clouds['col'], 1))
        return c
    skygroup(build)
    if sun: d = sundir(el, rot); lamp('SUN', d * 50, sun, suncol, soft, (0, 0, 0))


def dusk(stops, glow, glowdir, power=6):
    """After sunset: colour by height, plus a patch of light where the sun went down."""
    def build(g, d):
        s = nd(g, 'SeparateXYZ', {0: d}); c = nd(g, 'ValToRGB', {0: mth(g, 'POWER', mth(g, 'MAXIMUM', s.outputs[2], 0.), .5)}); e = c.color_ramp.elements
        while len(e) < len(stops): e.new(.5)
        for q, (p, col) in zip(e, stops): q.position = math.sqrt(p); q.color = (*col, 1)
        dt = nd(g, 'VectorMath', {0: d, 1: glowdir}, operation='DOT_PRODUCT').outputs[1]; f = mth(g, 'POWER', mth(g, 'MAXIMUM', dt, 0.), power)
        n = noise(g, 3, 6, (1, 1, 6), d); f = mth(g, 'MULTIPLY', f, mth(g, 'ADD', mth(g, 'MULTIPLY', n, .8), .6)); return mixc(g, f, c.outputs[0], (*glow, 1), 'ADD')
    skygroup(build)


def haze(m, per_m, z=.03, top=.97, tint=(1, 1, 1)):
    """Air between us and it, in the colour of the sky right behind."""
    nt = m.node_tree; g = nd(nt, 'NewGeometry').outputs['Incoming']; s = nd(nt, 'SeparateXYZ', {0: g})
    d = nd(nt, 'CombineXYZ', {0: mth(nt, 'MULTIPLY', s.outputs[0], -1.), 1: mth(nt, 'MULTIPLY', s.outputs[1], -1.), 2: z}).outputs[0]; sk = nd(nt, 'Group', {}, node_tree=bpy.data.node_groups['SKY']); nt.links.new(nd(nt, 'VectorMath', {0: d}, operation='NORMALIZE').outputs[0], sk.inputs[0])
    em = nd(nt, 'Emission', {0: mixc(nt, 1., sk.outputs[0], (*tint, 1), 'MULTIPLY')}); f = mth(nt, 'SUBTRACT', 1., mth(nt, 'EXPONENT', mth(nt, 'MULTIPLY', nd(nt, 'CameraData').outputs['View Distance'], -per_m)))
    return over(m, mth(nt, 'MULTIPLY', f, top), em.outputs[0])


# ---- geometry ----------------------------------------------------------------
def tri(f): f = np.asarray(f, int); return f if f.shape[1] == 3 else np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])


class Geo:
    """Piles up triangles with a colour per vertex and a material per face."""
    def __init__(s): s.V, s.F, s.C, s.M, s.n = [], [], [], [], 0
    def add(s, v, f, col=(1, 1, 1), m=0):
        v = np.asarray(v, float).reshape(-1, 3); f = tri(f); s.V.append(v); s.F.append(f + s.n); s.C.append(np.broadcast_to(np.asarray(col, float), v.shape)); s.M.append(np.full(len(f), m)); s.n += len(v); return s
    def obj(s, name, *mats, smooth=True, loc=(0, 0, 0)):
        o = mesh(name, np.concatenate(s.V), np.concatenate(s.F), None, smooth, loc, np.concatenate(s.C))
        for m in mats: o.data.materials.append(m)
        o.data.polygons.foreach_set('material_index', np.concatenate(s.M).astype('i')); return o


def mesh(name, v, f, m=None, smooth=True, loc=(0, 0, 0), col=None):
    me = bpy.data.meshes.new(name); v = np.asarray(v, 'f'); f = np.asarray(f, 'i'); k = f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, k)); me.update(calc_edges=True)
    if col is not None: me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[col, np.ones(len(v))].astype('f').ravel())
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.location = loc
    if m: me.materials.append(m)
    me.polygons.foreach_set('use_smooth', np.full(len(f), smooth)); return o


def grid(nx, ny, fn, close=False):
    u, w = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny)); v = np.stack(np.broadcast_arrays(*fn(u.ravel(), w.ravel())), 1)
    i = np.arange((ny - 1) * nx).reshape(ny - 1, nx)[:, :-1].ravel(); return v, np.stack([i, i + 1, i + nx + 1, i + nx], 1)


def fbm(x, y, s=1., o=5, seed=0):
    r = np.random.default_rng(abs(seed)); t = 0. * x; a = 1.
    for k in range(o):
        for _ in range(4): th = r.uniform(0, TAU); t = t + a * np.sin((x * math.cos(th) + y * math.sin(th)) * s * 2 ** k * r.uniform(.7, 1.3) + r.uniform(0, TAU)) / 3
        a *= .5
    return t


def value(x, y, seed=0):
    """Plain value noise, for things that must not look like waves."""
    r = np.random.default_rng(seed); G = r.uniform(-1, 1, (256, 256)); i, j = np.floor(x).astype(int), np.floor(y).astype(int); a, b = x - i, y - j; a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b); g = lambda p, q: G[p % 256, q % 256]
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b
def vfbm(x, y, o=5, seed=0): return sum(value(x * 2 ** k, y * 2 ** k, seed + k) * .5 ** k for k in range(o))


def tubes(P, r, seg=4):
    """Many polylines at once: P is n x k x 3, r is n x k."""
    P = np.asarray(P, float); n, k, _ = P.shape; r = np.broadcast_to(np.asarray(r, float), (n, k)); T = unit(np.gradient(P, axis=1)); up = np.where(np.abs(T[..., 2:]) > .9, A3(1, 0, 0), A3(0, 0, 1)); a = unit(np.cross(T, up)); b = np.cross(T, a)
    q = np.arange(seg) * TAU / seg; V = P[:, :, None] + r[..., None, None] * (a[:, :, None] * np.cos(q)[:, None] + b[:, :, None] * np.sin(q)[:, None])
    j, s = np.meshgrid(np.arange(k - 1), np.arange(seg), indexing='ij'); j, s = j.ravel(), s.ravel(); s2 = (s + 1) % seg; f = np.stack([j * seg + s, j * seg + s2, (j + 1) * seg + s2, (j + 1) * seg + s], 1)
    return V.reshape(-1, 3), (f[None] + np.arange(n)[:, None, None] * k * seg).reshape(-1, 4)


def curve(P, n=40):
    """Smooth line through control points."""
    P = np.asarray(P, float); q = np.linspace(0, len(P) - 1, n); i = np.minimum(q.astype(int), len(P) - 2); f = (q - i)[:, None]; g = np.gradient(P, axis=0); h = 2 * f ** 3 - 3 * f ** 2 + 1
    return h * P[i] + (f ** 3 - 2 * f ** 2 + f) * g[i] + (1 - h) * P[i + 1] + (f ** 3 - f ** 2) * g[i + 1]


def tube(P, r, m, seg=12, n=None, loc=(0, 0, 0)):
    P = np.asarray(P, float); r = np.asarray(r, float)
    if n: r = np.interp(np.linspace(0, 1, n), np.linspace(0, 1, r.size), r.ravel()) if r.size > 1 else r; P = curve(P, n)
    v, f = tubes(P[None], np.broadcast_to(r, (1, len(P))), seg); k = len(P); g = Geo().add(v, f)
    for e, idx in ((P[0], range(seg)), (P[-1], range((k - 1) * seg, k * seg))): i = list(idx); g.add([e, *v[i]], [(0, a + 1, (a + 1) % seg + 1) for a in range(seg)])
    return g.obj('tube', m, loc=loc)


def spin(P, m, loc=(0, 0, 0), seg=96, rot=(0, 0, 0), wob=None):
    """Turned on a lathe: P is a list of (radius, height)."""
    P = np.asarray(P, float); q = np.arange(seg) * TAU / seg; r, z = P[:, :1], P[:, 1:]; r = r * (1 + wob(q)[None]) if wob else r; V = np.stack([r * np.cos(q), r * np.sin(q), np.broadcast_to(z, (len(P), seg))], -1).reshape(-1, 3)
    F = [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(len(P) - 1) for j in range(seg)]; o = mesh('spin', V, F, m, loc=loc); o.rotation_euler = rot; return o


def box(loc, size, m, r=.004, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.scale = size; bpy.ops.object.transform_apply(location=False, rotation=False); o.data.materials.append(m)
    if r: b = o.modifiers.new('b', 'BEVEL'); b.width = r; b.segments = 2
    return o


def ball(loc, r, m, sc=(1, 1, 1), rot=(0, 0, 0), seg=32):
    v, f = grid(seg, seg // 2, lambda u, t: (r * np.cos(u * TAU) * np.sin(t * PI) * sc[0], r * np.sin(u * TAU) * np.sin(t * PI) * sc[1], -r * np.cos(t * PI) * sc[2])); o = mesh('ball', v, f, m, loc=loc); o.rotation_euler = rot; return o


def sdfcard(fn, x0, x1, y0, y1, h):
    """Flat piece cut along the zero line of a distance function."""
    nx, ny = int((x1 - x0) / h) + 1, int((y1 - y0) / h) + 1; x, y = np.meshgrid(x0 + np.arange(nx) * h, y0 + np.arange(ny) * h); d = fn(x, y); e = 1e-4; gx, gy = (fn(x + e, y) - d) / e, (fn(x, y + e) - d) / e; g2 = gx * gx + gy * gy + 1e-9
    o = d > 0; near = np.abs(d) < h * 1.5; px, py = np.where(o & near, x - gx * d / g2, x), np.where(o & near, y - gy * d / g2, y); ins = ~o
    k = ins[:-1, :-1] | ins[1:, :-1] | ins[:-1, 1:] | ins[1:, 1:]; j, i = np.nonzero(k); q = j * nx + i; F = np.stack([q, q + 1, q + nx + 1, q + nx], 1); used, inv = np.unique(F, return_inverse=True)
    return np.c_[px.ravel()[used], py.ravel()[used]], inv.reshape(-1, 4)


def slab(fn, box_, h, m, loc, t, rot=(0, 0, 0), bev=.002, top=None):
    v, f = sdfcard(fn, *box_, h); o = mesh('slab', np.c_[v, 0 * v[:, 0] if top is None else top(v[:, 0], v[:, 1])], f, m, loc=loc); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = t; s.offset = 1
    if bev: b = o.modifiers.new('b', 'BEVEL'); b.width = bev; b.segments = 3; b.limit_method = 'ANGLE'
    o.rotation_euler = rot; return o


def source(o, col):
    """Take an object off the set and keep it only as something to copy."""
    for c in list(o.users_collection): c.objects.unlink(o)
    col.objects.link(o); return o


def kit(name, objs):
    c = bpy.data.collections.new(name)
    for i, o in enumerate(objs): o.name = '%s-%02d' % (name, i); source(o, c)
    return c


def scatter(name, P, rot, scl, col, idx=None):
    """Copies without copying: points that carry a turn, a size and which of the kit to use."""
    P = np.asarray(P, float); n = len(P); rot = np.broadcast_to(np.asarray(rot, float), (n, 3)); scl = np.asarray(scl, float); scl = np.broadcast_to(scl[:, None] if scl.ndim == 1 else scl, (n, 3)); idx = R.integers(0, len(col.objects), n) if idx is None else np.broadcast_to(idx, n)
    me = bpy.data.meshes.new(name); me.vertices.add(n); me.vertices.foreach_set('co', P.astype('f').ravel())
    for k, t, v, key in (('rot', 'FLOAT_VECTOR', rot, 'vector'), ('scl', 'FLOAT_VECTOR', scl, 'vector'), ('idx', 'INT', idx, 'value')): me.attributes.new(k, t, 'POINT').data.foreach_set(key, np.ascontiguousarray(v, 'i' if t == 'INT' else 'f').ravel())
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); g = bpy.data.node_groups.new(name, 'GeometryNodeTree'); g.interface.new_socket('G', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('G', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N = g.nodes.new; L = g.links.new; i, q, inst, ci, er = N('NodeGroupInput'), N('NodeGroupOutput'), N('GeometryNodeInstanceOnPoints'), N('GeometryNodeCollectionInfo'), N('FunctionNodeEulerToRotation'); m2p = N('GeometryNodeMeshToPoints')
    ci.inputs[0].default_value = col; ci.inputs['Separate Children'].default_value = True; ci.inputs['Reset Children'].default_value = True; L(i.outputs[0], m2p.inputs[0]); L(m2p.outputs[0], inst.inputs['Points']); L(ci.outputs[0], inst.inputs['Instance']); inst.inputs['Pick Instance'].default_value = True
    def at(k, t): a = N('GeometryNodeInputNamedAttribute'); a.data_type = t; a.inputs[0].default_value = k; return a.outputs[0]
    L(at('rot', 'FLOAT_VECTOR'), er.inputs[0]); L(er.outputs[0], inst.inputs['Rotation']); L(at('scl', 'FLOAT_VECTOR'), inst.inputs['Scale']); L(at('idx', 'INT'), inst.inputs['Instance Index']); L(inst.outputs[0], q.inputs[0])
    o.modifiers.new('g', 'NODES').node_group = g; return o


def aim(D, roll=0.):
    """Euler turn that sends +X along D (roll about it afterwards)."""
    D = unit(np.asarray(D, float)); return np.stack([np.broadcast_to(roll, D.shape[:1]), -np.arcsin(np.clip(D[:, 2], -1, 1)), np.arctan2(D[:, 1], D[:, 0])], 1)


def drape(objs, key, frames=50, wind=None, gust=0, solids=(), stiff=20., bend=1., mass=.25, gravity=1., selfc=False, shrink=0.):
    """Let real cloth settle once and remember where it stopped. objs: [(object, pinned vertex mask or None)]."""
    paths = [os.path.join(TMP, 'cloth-%s-%d-%d.npy' % (key, i, len(o.data.vertices))) for i, (o, _) in enumerate(objs)]
    if not all(os.path.exists(p) for p in paths):
        s = bpy.context.scene; s.gravity = (0, 0, -9.81 * gravity); extra = []
        if wind:
            for kind, st in (('WIND', wind[1]), ('TURBULENCE', gust)):
                bpy.ops.object.effector_add(type=kind); w = bpy.context.object; w.field.strength = st; extra.append(w)
                if kind == 'WIND': w.rotation_euler = Vector(wind[0]).to_track_quat('Z', 'Y').to_euler()
                else: w.field.size = .6
        for o in solids: c = o.modifiers.new('hit', 'COLLISION'); o.collision.thickness_outer = .004; o.collision.cloth_friction = 12
        for o, pin in objs:
            c = o.modifiers.new('cloth', 'CLOTH'); q = c.settings; q.quality = 8; q.mass = mass; q.tension_stiffness = q.compression_stiffness = stiff; q.shear_stiffness = stiff * .5; q.bending_stiffness = bend; q.air_damping = 1.2; q.shrink_min = shrink; c.point_cache.frame_end = frames
            c.collision_settings.use_collision = bool(solids); c.collision_settings.distance_min = .004; c.collision_settings.use_self_collision = selfc; c.collision_settings.self_distance_min = .003
            if pin is not None: g = o.vertex_groups.new(name='pin'); g.add([int(i) for i in np.nonzero(pin)[0]], 1., 'REPLACE'); q.vertex_group_mass = 'pin'
        for f in range(1, frames + 1): s.frame_set(f)
        dg = bpy.context.evaluated_depsgraph_get()
        for (o, _), p in zip(objs, paths): e = o.evaluated_get(dg).data; v = np.empty(len(e.vertices) * 3, 'f'); e.vertices.foreach_get('co', v); np.save(p, v)
        for o, _ in objs: o.modifiers.remove(o.modifiers['cloth'])
        for o in solids: o.modifiers.remove(o.modifiers['hit'])
        for w in extra: bpy.data.objects.remove(w)
        s.frame_set(1)
    for (o, _), p in zip(objs, paths): o.data.vertices.foreach_set('co', np.load(p)); o.data.update()


def relax(o, nx, ny, k=4):
    """Iron out buckles smaller than a real thread would allow."""
    v = np.empty(nx * ny * 3, 'f'); o.data.vertices.foreach_get('co', v); v = v.reshape(ny, nx, 3)
    for _ in range(k): p = np.pad(v, ((1, 1), (1, 1), (0, 0)), 'reflect', reflect_type='odd'); v = v * .4 + (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) * .15
    o.data.vertices.foreach_set('co', v.astype('f').ravel()); o.data.update()


# ---- things that grow --------------------------------------------------------
def leaves(P, D, N, L, W, fold=.25, curl=.25):
    """Leaves as folded blades: a midrib, two halves lifted, the tip bent down."""
    D = unit(D); S = unit(np.cross(D, N)); U = np.cross(S, D); n = len(P); L = np.broadcast_to(L, n)[:, None, None]; W = np.broadcast_to(W, n)[:, None, None]; t = A3(0, .22, .5, .78, 1); w = A3(.06, .8, 1, .66, .02)[None, :, None] * W / 2; s = A3(-1, 0, 1)
    X = P[:, None] + D[:, None] * L * t[None, :, None] - U[:, None] * L * curl * (t ** 2)[None, :, None]; V = X[:, :, None] + S[:, None, None] * (w * s)[..., None] + U[:, None, None] * (w * np.abs(s) * fold * 2)[..., None]
    f = np.array([(i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3) for i in range(4) for j in range(2)]); return V.reshape(-1, 3), (f[None] + np.arange(n)[:, None, None] * 15).reshape(-1, 4)


def bough(L, r, needle=.022, gap=.007, wide=.0040, snow=0.):
    """One spruce bough along +X: it sags, lifts again at the tip, and side shoots hang from it like a comb."""
    g = Geo(); n = 26; t = np.linspace(0, 1, n); sag = r.uniform(.16, .34) + .12 * snow; ax = np.stack([L * t, L * .05 * np.sin(t * r.uniform(2, 5) + r.uniform(0, 6)) * t, L * (-sag * 1.7 * t + sag * 1.25 * t ** 2.4)], 1); bark = np.array(C('#4a3a2c')); g.add(*tubes(ax[None], .004 + .012 * L * (1 - t) ** .8, 5), bark * .6, 1)
    m = int(L * 46) + 9; a = np.sort(r.uniform(.10, 1, m)) ; side = np.where(np.arange(m) % 2, 1., -1.); p = np.stack([np.interp(a, t, ax[:, k]) for k in range(3)], 1); ln = L * .56 * (1 - a) ** .7 * (.35 + .65 * smooth(0, .35, a)) * r.uniform(.45, 1.2, m) + .05; keep = r.random(m) > .12; a, side, p, ln = a[keep], side[keep], p[keep], ln[keep]; m = len(a)
    ang = r.uniform(.75, 1.15, m); d = np.stack([np.cos(ang), np.sin(ang) * side, r.normal(-.12, .12, m)], 1); q = np.linspace(0, 1, 7); hang = r.uniform(.35, 1.0, m) * (1 - a * .7) * (1 + .4 * snow)
    S = p[:, None] + d[:, None] * (ln[:, None] * q)[..., None]; S[..., 2] -= (hang * ln)[:, None] * q ** 1.7; S = np.concatenate([S, np.stack([np.stack([np.interp(q * .22 + .78, t, ax[:, k]) for k in range(3)], 1)])]); g.add(*tubes(S, .0028 * (1 - q * .7), 3), bark, 1); ln = np.append(ln, L * .22)
    # second order: short shoots off the long ones
    big = np.nonzero(ln > .16)[0]; w = np.repeat(big, 5); u = r.uniform(.2, .85, len(w)); i = np.minimum((u * 6).astype(int), 5); f = (u * 6 - i)[:, None]; b = S[w, i] * (1 - f) + S[w, i + 1] * f; dd = unit(S[w, i + 1] - S[w, i]); sd = np.cross(dd, A3(0, 0, 1)) * np.where(r.random(len(w)) < .5, 1, -1)[:, None]; e = unit(dd + sd * .9 + A3(0, 0, -.35)); l2 = ln[w] * .35 * r.uniform(.5, 1.2, len(w)); S2 = b[:, None] + e[:, None] * (l2[:, None] * q)[..., None]; S2[..., 2] -= (l2 * .3)[:, None] * q ** 2; S = np.concatenate([S, S2]); ln = np.concatenate([ln, l2])
    k = np.maximum((ln / gap).astype(int), 3); w = np.repeat(np.arange(len(S)), k * 3); u = r.random(len(w)) ** .9; i = np.minimum((u * 6).astype(int), 5); f = (u * 6 - i)[:, None]; b = S[w, i] * (1 - f) + S[w, i + 1] * f; dd = unit(S[w, i + 1] - S[w, i]); o = r.normal(0, 1, (len(w), 3)); o[:, 2] = np.abs(o[:, 2]) * .8 + .1 * o[:, 2]; o = unit(o - dd * (o * dd).sum(1, keepdims=True)); nd_ = unit(dd * r.uniform(.5, 1.1, (len(w), 1)) + o); s = unit(np.cross(nd_, r.normal(0, 1, (len(w), 3)))) * wide / 2; l = needle * r.uniform(.6, 1.15, (len(w), 1))
    c = np.array(C('#2c4420')) * r.uniform(.6, 1.25, (len(w), 1)) + np.array(C('#5c7030')) * (u[:, None] ** 4) * r.uniform(0, .7, (len(w), 1)); c = np.where(r.random((len(w), 1)) < .03, np.array(C('#6a4c2a')), c); g.add(np.stack([b - s, b + s, b + nd_ * l], 1), np.arange(len(w) * 3).reshape(-1, 3), np.repeat(c, 3, 0))
    if snow:  # pads of snow resting along the bough and its shoots
        for Q, rad in ((ax[None, 3:], .034 + .045 * L), (S[r.random(len(S)) < snow * .8], .020)):
            nq = len(Q); kk = Q.shape[1]; prof = np.maximum(np.sin(np.linspace(0, PI, kk)), .0004) ** .6; rr = rad * prof * r.uniform(.5, 1.25, (nq, kk)); QQ = Q + A3(0, 0, 1) * (rr * .45 + .004)[..., None]; v, f_ = tubes(QQ, rr, 8); g.add(v, f_, (1, 1, 1), 2)
    return g


def spruce(r, H, boughs, sizes, snow=False, name='spruce', wood_=None, bare=.06):
    """Trunk, whorls of boughs with gaps, some dead sticks below. Returns an object made of copies."""
    P, D, S, I, z = [], [], [], [], H * bare; Rm = H * r.uniform(.19, .27); lopsided = r.uniform(0, TAU); ends = []
    while z < H * .985:
        t = z / H; R_ = Rm * ((1 - t) ** r.uniform(.72, .82)) * (1 - .35 * math.exp(-((t - bare) / .06) ** 2)) + .10; k = r.integers(6, 11) if t < .85 else 5; ph = r.uniform(0, TAU)
        for j in range(k):
            if r.random() < .15: continue
            a = ph + j * TAU / k + r.normal(0, .22); ln = R_ * r.uniform(.62, 1.16) * (1 + .14 * math.cos(a - lopsided)); el = math.radians(np.interp(t, [0, .4, .8, 1], [-14, -2, 18, 52]) + r.normal(0, 6) - (9 if snow else 0)); P.append((0, 0, z + r.uniform(-.5, .5) * .035 * H)); D.append((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el), math.sin(el)))
            c = int(np.argmin(np.abs(np.log(np.array(sizes) / ln)))); I.append(c); S.append(ln / sizes[c])
        z += np.interp(t, [0, 1], [.042, .022]) * H * r.uniform(.6, 1.3) * (10 / H) ** .3
    per = len(boughs.objects) // len(sizes); I = np.array(I) * per + r.integers(0, per, len(I)); o = scatter(name, P, aim(np.array(D), r.normal(0, .25, len(D))), np.array(S), boughs, I); q = np.linspace(0, 1, 14); lean = np.stack([.012 * H * np.sin(q * 3), 0 * q, q * H], 1); v, f = tubes(lean[None] * A3(.3, 1, 1), H * .0125 * (1 - q) ** .8 + .006, 9)
    trunk = mesh('trunk', v, f, wood_ or mat('sprucebark', '#4a3c30', .95, bmp=((22, .8, .02),))); g = trunk; src = [trunk]
    d = r.integers(6, 14); a = r.uniform(0, TAU, d); zz = r.uniform(.03, .16, d) * H; ln = r.uniform(.2, .9, d); st = np.stack([np.zeros((d, 5)), np.zeros((d, 5)), np.repeat(zz[:, None], 5, 1)], -1) + np.stack([np.cos(a), np.sin(a), 0 * a - .2], 1)[:, None] * (ln[:, None] * np.linspace(0, 1, 5))[..., None]; v, f = tubes(st, .008 * np.linspace(1, .3, 5), 4); src.append(mesh('sticks', v, f, trunk.data.materials[0]))
    return [o, *src]


def group(name, parts):
    """Several objects as one thing to copy: an empty mesh that carries a collection of them all."""
    c = bpy.data.collections.new(name + '-parts')
    for i, p in enumerate(parts): source(p, c)
    o = bpy.data.objects.new(name, bpy.data.meshes.new(name)); bpy.context.collection.objects.link(o); g = bpy.data.node_groups.new(name, 'GeometryNodeTree'); g.interface.new_socket('G', in_out='OUTPUT', socket_type='NodeSocketGeometry'); ci = g.nodes.new('GeometryNodeCollectionInfo'); ci.inputs[0].default_value = c; q = g.nodes.new('NodeGroupOutput'); g.links.new(ci.outputs[0], q.inputs[0]); o.modifiers.new('g', 'NODES').node_group = g; return o


def needles_mat(name='needle', hz=None):
    m = mat(name, attrib='col', rough=.5, thin=.18, spec=.35); return haze(m, *hz) if hz else m


def forest(n=5, H=(9, 15), snow=0., hz=None, seed=1, fine=1.):
    """A kit of different spruces."""
    r = np.random.default_rng(seed); nm = needles_mat(hz=hz); bk = mat('bark', '#54463a', .95, bmp=((30, .8, .02),)); sn = snowmat('treesnow') if snow else bk
    if hz: haze(bk, *hz)
    sizes = (.45, 1., 1.9, 2.8); B = [bough(L, r, .022 * fine, .0070 * fine * (1 + .3 * L), .0042 * fine, snow) for L in sizes for _ in range(3)]; bc = kit('bough%d' % seed, [b.obj('b', nm, bk, sn, smooth=False) for b in B]); T = []
    for i in range(n): h = np.interp(i, [0, max(n - 1, 1)], H) * r.uniform(.92, 1.08); T.append(group('tree%d-%d' % (seed, i), spruce(r, h, bc, sizes, bool(snow), wood_=bk, bare=r.uniform(.03, .14))))
    return kit('spruces%d' % seed, T)


def fartrees(hz, seed=2, n=6, cols=('#23361c', '#2d4420', '#1d3020')):
    """Trees for the other side of the lake: few triangles, honest outline."""
    r = np.random.default_rng(seed); m = haze(mat('far', attrib='col', rough=.9, thin=.15, spec=.1), *hz); T = []
    for i in range(n):
        g = Geo(); H = r.uniform(.75, 1.15) * 13
        if i < n - 2:
            k = 260; t = np.sort(r.random(k)) ** .85 * .97 + .03; Rm = H * r.uniform(.11, .17); a = r.uniform(0, TAU, k); ln = Rm * (1 - t) ** .8 * r.uniform(.45, 1.25, k) + .26; z = t * H; d = np.stack([np.cos(a), np.sin(a), 0 * a], 1); s = np.stack([-np.sin(a), np.cos(a), 0 * a], 1); dr = np.interp(t, [0, 1], [.45, -.5])[:, None] * ln[:, None] * A3(0, 0, 1); p = np.c_[0 * z, 0 * z, z]
            for q in range(9): u = r.uniform(.15, 1, (k, 1)); b = p + d * ln[:, None] * u - dr * u ** 1.5; w = ln[:, None] * .30 * (1.1 - u); e = r.choice((-1, 1), (k, 1)); g.add(np.stack([b - s * .05, b + d * ln[:, None] * .16, b + s * e * w - A3(0, 0, 1) * w * r.uniform(.3, 1.1, (k, 1))], 1), np.arange(k * 3).reshape(-1, 3), np.array(C(cols[i % 3])) * r.uniform(.7, 1.25))
            g.add(*tubes(np.array([[[0, 0, 0], [0, 0, H * .93]]]), .12 * np.array([1, .1]), 4), C('#3a2e24'))
        else:
            H *= .85; g.add(*tubes(np.array([[[0, 0, 0], [.1, 0, H * .5], [0, 0, H * .8]]]), np.array([.14, .09, .03]), 5), C('#6e685c' if i == n - 1 else '#4a3c30')); k = 2600; b = r.integers(0, 14, k); cz = r.uniform(.35, .92, 14) * H; cr = r.uniform(.10, .17, 14) * H; ca = r.uniform(0, TAU, 14); cd = r.uniform(0, .16, 14) * H * np.sin((cz / H - .3) * PI / .75); o = unit(r.normal(0, 1, (k, 3))) * r.uniform(.5, 1, (k, 1)) ** .5; p = np.c_[np.cos(ca[b]) * cd[b], np.sin(ca[b]) * cd[b], cz[b]] + o * cr[b][:, None] * A3(1, 1, .8); x, y = unit(r.normal(0, 1, (k, 3))), unit(r.normal(0, 1, (k, 3))); w = r.uniform(.16, .34, (k, 1)); g.add(np.stack([p - x * w, p + y * w, p + x * w], 1), np.arange(k * 3).reshape(-1, 3), np.repeat(np.array(C('#4c6428')) * r.uniform(.6, 1.35, (k, 1)), 3, 0))
        T.append(g.obj('f', m, smooth=False))
    return kit('far%d' % seed, T)


def hills(kit_, y0, depth, h, w, seed, n, hz, base=0., sc=.012, col='#2a3a20', prof=None, decid=.18, bald=None, size=1.):
    """A shore that climbs away from the water, every metre of it wooded, so the skyline is made of tree tops."""
    r = np.random.default_rng(seed); prof = prof or (lambda x: 1 + .55 * fbm(x, 0 * x, sc, 4, seed)); zf = lambda x, y: base + h * np.maximum(prof(x), .12) * smooth(0, 1, (y - y0) / depth) + .5 * fbm(x, y, .06, 3, seed + 1)
    v, f = grid(260, 24, lambda u, t: ((u - .5) * w, y0 - 3 + t * depth * 1.15, zf((u - .5) * w, y0 - 3 + t * depth * 1.15) - 1.2 * (t < .03))); mesh('hill', v, f, haze(mat('hill%d' % seed, col, 1, var=('#4a5228', .05), spec=0), *hz)); x = r.uniform(-w / 2, w / 2, n); y = y0 + depth * r.random(n) ** .8
    keep = vfbm(x * .03, y * .03, 3, seed) > -.75 if bald is None else bald(x, y); x, y = x[keep], y[keep]; m = len(x); N = len(kit_.objects); i = np.where(vfbm(x * .02 + 7, y * .02, 3, seed + 5) + r.normal(0, .25, m) > 1 - decid * 4, r.integers(N - 2, N, m), r.integers(0, N - 2, m)); big = size * r.uniform(.55, 1.2, m) * (1 + .25 * vfbm(x * .05, y * .05, 2, seed + 9))
    scatter('wood%d' % seed, np.c_[x, y, zf(x, y) - .3], np.c_[r.normal(0, .035, (m, 2)), r.uniform(0, TAU, m)], np.c_[big * r.uniform(.85, 1.2, m), big * r.uniform(.85, 1.2, m), big], kit_, i); return zf


def broadleaf(r, H, sprigs, spread=1., name='broad', twigs=2, bark=None):
    """Trunk that keeps forking; a sprig of leaves on every tip and along the last forks."""
    seg, tip, dr = [], [], []
    def grow(p, d, L, w, lv):
        n = 5; P = [p]
        for i in range(n - 1): d = unit(d + r.normal(0, .13, 3) + A3(0, 0, .05)); P.append(P[-1] + d * L / (n - 1))
        seg.append((np.array(P), np.linspace(w, w * .68, n)))
        if lv >= 3:
            for q in P[1:]:
                for _ in range(twigs): tip.append(q); dr.append(unit(d * .5 + r.normal(0, .7, 3) + A3(0, 0, .15)))
        if lv < 5:
            for i in range(2 if r.random() < .55 or not lv else 3): ax = unit(r.normal(0, 1, 3) + A3(0, 0, .15)); e = unit(d + (ax - d * (ax @ d)) * spread * r.uniform(.6, 1.15)); grow(P[-1] if i < 2 else P[-2], e, L * r.uniform(.62, .86), w * .64, lv + 1)
    for k in range(3 if H < 6 else 2): grow(A3(0, 0, H * .20), unit(A3(math.cos(k * 2.1 + 1) * .7 * spread, math.sin(k * 2.1 + 1) * .7 * spread, 1)), H * .24, H * .018, 1)
    seg.append((np.array([[0, 0, z] for z in np.linspace(-.2, H * .21, 5)]) + r.normal(0, .015, (5, 3)), np.linspace(H * .032, H * .024, 5))); v, f = tubes(np.stack([s[0] for s in seg]), np.stack([s[1] for s in seg]), 7); w = mesh('limbs', v, f, bark or mat('limb', '#5a4e42', .95, bmp=((30, .8, .01),)))
    P = np.array(tip) + r.normal(0, .05, (len(tip), 3)); return [w, scatter(name, P, aim(np.array(dr), r.uniform(-1, 1, len(P))), r.uniform(.7, 1.3, len(P)), sprigs)]


def sprig(r, n=11, L=.20, leaf=.06, cols=('#4c6a24', '#6c8a34', '#3c5820'), bloom=0, ratio=.55):
    """A leafy twig along +X, with or without apple blossom."""
    g = Geo(); t = np.linspace(0, 1, 6); ax = np.stack([L * t, .02 * np.sin(t * 4), -.03 * t ** 2], 1); g.add(*tubes(ax[None], .0022 * (1 - .6 * t), 4), C('#5a4a34'), 1); u = np.linspace(.15, 1, n); p = np.stack([np.interp(u, t, ax[:, k]) for k in range(3)], 1); a = np.arange(n) * 2.4 + r.normal(0, .3, n); d = np.stack([.65 + 0 * a, np.cos(a), np.sin(a) * .55 + .05], 1); up = A3(0, 0, 1) + r.normal(0, .35, (n, 3)); l = leaf * r.uniform(.65, 1.15, n); v, f = leaves(p, d, up, l, l * ratio, .22, r.uniform(.1, .5)); c = np.array([C(x) for x in cols])[r.integers(0, len(cols), n)] * r.uniform(.8, 1.2, (n, 1)); g.add(v, f, np.repeat(c, 15, 0))
    for _ in range(bloom):
        q = p[r.integers(n // 3, n)] + r.normal(0, .02, 3); N_ = unit(r.normal(0, .5, 3) + A3(.2, 0, .8)); s = unit(np.cross(N_, r.normal(0, 1, 3))); b = np.cross(N_, s); k = np.arange(5) * TAU / 5; dd = s * np.cos(k)[:, None] + b * np.sin(k)[:, None] + N_ * .3; v, f = leaves(np.repeat(q[None], 5, 0), dd, np.repeat(N_[None], 5, 0), .019, .017, -.2, -.1); g.add(v, f, np.array(C('#f6eeee')) * (1, r.uniform(.86, 1), r.uniform(.9, 1)), 2)
    return g


def leafmat(name='leaf', hz=None, thin=.42): m = mat(name, attrib='col', rough=.42, thin=thin, bmp=((180, .2, .001),)); return haze(m, *hz) if hz else m


def tuft(r, n=34, h=.3, rad=.06, cols=('#4e6a22', '#6d8430', '#3c5620'), dry=.18, seeds=0, wide=.0042):
    """A clump of grass: blades that lean out and fold over, straw among them, a few stalks in seed."""
    g = Geo(); a = r.uniform(0, TAU, n); q = rad * np.sqrt(r.random(n)); b = np.stack([q * np.cos(a), q * np.sin(a), 0 * a - .01], 1); hh = h * r.uniform(.4, 1.15, n); az = a + r.normal(0, .9, n); out = np.stack([np.cos(az), np.sin(az), 0 * az], 1); bend = r.uniform(.15, 1.05, n) ** 1.2; t = np.linspace(0, 1, 6); th = bend[:, None] * t ** 1.4 * 1.5; dz, dx = np.cos(th), np.sin(th); X = np.cumsum(np.c_[0 * a, (dx[:, 1:] + dx[:, :-1]) / 2], 1) * hh[:, None] / 5; Z = np.cumsum(np.c_[0 * a, (dz[:, 1:] + dz[:, :-1]) / 2], 1) * hh[:, None] / 5; ctr = b[:, None] + out[:, None] * X[..., None] + A3(0, 0, 1) * Z[..., None]; s = np.stack([-np.sin(az + .5), np.cos(az + .5), 0 * az], 1); w = wide * r.uniform(.6, 1.3, n)[:, None] * A3(.8, 1, .95, .75, .45, .04) / 2
    V = np.stack([ctr - s[:, None] * w[..., None], ctr + s[:, None] * w[..., None]], 2).reshape(-1, 3); f = np.array([(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(5)]); c = np.array([C(x) for x in cols])[r.integers(0, len(cols), n)] * r.uniform(.7, 1.25, (n, 1)); d = r.random(n) < dry; c[d] = np.array(C('#b09a5a')) * r.uniform(.6, 1.1, (d.sum(), 1)); k = (.55 + .6 * t)[None, :, None]; c = c[:, None] * k + np.array(C('#8a8440')) * (t ** 3)[None, :, None] * .35; g.add(V, (f[None] + np.arange(n)[:, None, None] * 12).reshape(-1, 4), np.repeat(c, 2, 1).reshape(-1, 3))
    for _ in range(seeds):
        H = h * r.uniform(1.1, 1.7); az = r.uniform(0, TAU); l = r.uniform(.1, .35) * H; p = np.stack([l * t ** 2 * math.cos(az), l * t ** 2 * math.sin(az), H * t], 1) + A3(*r.normal(0, rad * .5, 2), 0); g.add(*tubes(p[None], .0009, 3), C('#a89a5c')); m = 26; u = r.uniform(.80, 1, m); e = np.stack([np.interp(u, t, p[:, i]) for i in range(3)], 1); dd = unit(r.normal(0, .5, (m, 3)) + A3(0, 0, 1)); ss = unit(np.cross(dd, r.normal(0, 1, (m, 3)))) * .0016; g.add(np.stack([e - ss, e + ss, e + dd * .016], 1), np.arange(m * 3).reshape(-1, 3), np.array(C('#b8a068')) * r.uniform(.6, 1.1))
    return g


def daisy(r, h=.22, petals='#f4f2ea', heart='#d8a820', size=.012):
    g = Geo(); t = np.linspace(0, 1, 5); p = np.stack([.03 * t ** 2, 0 * t, h * t], 1); g.add(*tubes(p[None], .0011, 4), C('#5a7a34')); n = 15; k = np.arange(n) * TAU / n; d = np.stack([np.cos(k), np.sin(k), .12 + 0 * k], 1); q = np.repeat(p[-1:], n, 0); g.add(*leaves(q + d * .003, d, np.repeat(A3(0, 0, 1)[None], n, 0), size, size * .32, .1, .15), C(petals)); g.add(*[x for x in grid(9, 5, lambda u, w: (p[-1][0] + .0042 * np.cos(u * TAU) * np.sin(w * PI), .0042 * np.sin(u * TAU) * np.sin(w * PI), p[-1][2] + .0028 * np.cos(w * PI)))], C(heart)); return g


def meadow(x0, x1, y0, y1, n, zf, h=.28, cols=('#4e6a22', '#6d8430', '#3c5620'), dry=.18, seeds=2, skip=None, flowers=.02, seed=3, power=1.5, thin=.45, hz=None, name='meadow', patch=.55, trod=None):
    r = np.random.default_rng(seed); m = mat(name, attrib='col', rough=.5, thin=thin, spec=.35)
    if hz: haze(m, *hz)
    K = kit(name, [tuft(r, h=h, cols=cols, dry=dry * r.uniform(.3, 2), seeds=seeds if i % 3 == 0 else 0).obj('t', m, smooth=False) for i in range(12)] + [daisy(r, h * r.uniform(.7, 1.1)).obj('d', m) for _ in range(3)]); n = n // 3 if DRAFT and n > 20000 else n
    x, y = r.uniform(x0, x1, n), y0 + (y1 - y0) * r.random(n) ** power
    if skip is not None: k = ~skip(x, y); x, y = x[k], y[k]; n = len(x)
    i = np.where(r.random(n) < flowers * np.clip(1 + 2.5 * vfbm(x * .6, y * .6, 2, seed), 0, 4), r.integers(12, 15, n), r.integers(0, 12, n)); s = r.uniform(.65, 1.25, n) * (1 + patch * vfbm(x * .8, y * .8, 3, seed + 3)); s = s if trod is None else s * trod(x, y); scatter(name + 'S', np.c_[x, y, zf(x, y)], np.c_[r.normal(.10, .12, n), r.normal(0, .12, n), r.uniform(0, TAU, n)], np.clip(s, .22, 2), K, i)


def snowmat(name): return mat(name, '#eaf0f6', .55, bmp=((9, .25, .03), (160, .35, .002)), sss=0., spec=.25)


def water(z=0, rings=(), foam=None, deep=(.004, .016, .018), amp=1., scale=1., size=1600, stretch=(.55, 1.5)):
    """Lake water: three sizes of ripple, circles where something went in, foam where it was a second ago."""
    w = bpy.data.materials.new('water'); w.use_nodes = True; nt = w.node_tree; p = nt.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (*deep, 1); p.inputs['Roughness'].default_value = .035; p.inputs['IOR'].default_value = 1.33; co = objco(nt); prev = None
    calm = ramp(nt, noise(nt, .06, 3, (.4, 1.6, 1), co), [(.38, .35), (.62, 1.)])
    for sc, st, d in ((.5, 1., .15), (2.4, .8, .036), (10, .55, .007)): prev = bump(nt, mth(nt, 'MULTIPLY', noise(nt, 1, 3, (sc * stretch[0] * scale, sc * stretch[1] * scale, 1), co), calm), st, d * amp / scale, prev)
    s = nd(nt, 'SeparateXYZ', {0: co})
    for x, y, r_, a, k in rings:
        dx, dy = mth(nt, 'SUBTRACT', s.outputs[0], x), mth(nt, 'SUBTRACT', s.outputs[1], y); d = mth(nt, 'SQRT', mth(nt, 'ADD', mth(nt, 'MULTIPLY', dx, dx), mth(nt, 'MULTIPLY', dy, dy))); d = mth(nt, 'ADD', d, mth(nt, 'MULTIPLY', noise(nt, 1.3, 4, vec=co), .30)); env = mth(nt, 'EXPONENT', mth(nt, 'MULTIPLY', mth(nt, 'POWER', mth(nt, 'DIVIDE', d, r_), 2.), -1.)); prev = bump(nt, mth(nt, 'MULTIPLY', mth(nt, 'SINE', mth(nt, 'MULTIPLY', d, k)), env), 1., a, prev)
    nt.links.new(prev, p.inputs['Normal'])
    if foam:
        x, y, r_ = foam; dx, dy = mth(nt, 'SUBTRACT', s.outputs[0], x), mth(nt, 'SUBTRACT', s.outputs[1], y); d = mth(nt, 'SQRT', mth(nt, 'ADD', mth(nt, 'MULTIPLY', dx, dx), mth(nt, 'MULTIPLY', dy, dy))); f = ramp(nt, mth(nt, 'ADD', noise(nt, 9, 9, vec=co, rough=.7), mth(nt, 'MULTIPLY', mth(nt, 'SUBTRACT', 1., mth(nt, 'DIVIDE', d, r_)), .34)), [(.60, 0.), (.74, .95)]); over(w, f, nd(nt, 'BsdfDiffuse', {0: (.86, .9, .9, 1)}).outputs[0])
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z)); bpy.context.object.data.materials.append(w); return w


def picture(name, a):
    """A numpy mask as an image texture (rows run upwards)."""
    h, w = a.shape; im = bpy.data.images.new(name, w, h, float_buffer=True, is_data=True); q = np.ones((h, w, 4), 'f'); q[..., :3] = a[..., None]; im.pixels.foreach_set(q.ravel()); return im
def mask(nt, im, x0, x1, y0, y1):
    """Lay that mask on the set in world metres."""
    g = nd(nt, 'SeparateXYZ', {0: nd(nt, 'NewGeometry').outputs['Position']}); v = nd(nt, 'CombineXYZ', {0: mth(nt, 'DIVIDE', mth(nt, 'SUBTRACT', g.outputs[0], x0), x1 - x0), 1: mth(nt, 'DIVIDE', mth(nt, 'SUBTRACT', g.outputs[1], y0), y1 - y0)}).outputs[0]
    return nd(nt, 'TexImage', {0: v}, image=im, extension='CLIP').outputs[0]


# ---- film --------------------------------------------------------------------
def blur(a, s):
    """Gaussian with a mirror border."""
    p = int(3 * s) + 1; b = np.pad(a, ((p, p), (p, p)) + ((0, 0),) * (a.ndim - 2), 'reflect' if p < min(a.shape[:2]) else 'edge'); h, w = b.shape[:2]; g = np.exp(-2 * (PI * s) ** 2 * (np.fft.fftfreq(h)[:, None] ** 2 + np.fft.rfftfreq(w)[None] ** 2)); g = g[..., None] if a.ndim > 2 else g
    return np.fft.irfft2(np.fft.rfft2(b, axes=(0, 1)) * g, (h, w), axes=(0, 1))[p:-p, p:-p]


def dyes(a, warm=0., sat=1.12, con=1.):
    """Exposed linear light to what the slide shows: a little more colour, then one S-curve per dye layer."""
    Y = np.array([.25, .65, .10]); a = (a @ Y)[..., None] * (1 - sat) + a * sat; a = np.clip(a, 1e-5, None) * np.array([1.03 + warm, 1., .97 - warm])
    e = np.log2(a / .18); K = np.array([.83, .81, .775]) * con; c0 = np.array([.24, .28, .30]); return .012 + 1 / (1 + np.exp(-K * (e - c0))) * np.array([.985, .975, .955])


def film(raw, dst, seed, ev=0., warm=0., sat=1.12, con=1.):
    """Reversal film, worked out in linear light: the lens first, then the emulsion, then the dye curve, then grain."""
    im = bpy.data.images.load(raw); w, h = im.size; a = np.empty(w * h * 4, 'f'); im.pixels.foreach_get(a); a = np.nan_to_num(a.reshape(h, w, 4)[..., :3].astype(float), posinf=50); bpy.data.images.remove(im); r = np.random.default_rng(seed); u = w / 1536
    Y = np.array([.25, .65, .10]); y, x = np.mgrid[0:h, 0:w]; dx, dy = x / w - .5, (y / h - .5) * h / w; d2 = dx * dx + dy * dy; lum = a @ Y
    k = .18 / np.exp((np.log(np.clip(lum, 1e-4, None)) * np.exp(-d2 * 3)).mean() / np.exp(-d2 * 3).mean()); print('key %.4f p1 %.3f p50 %.3f p99 %.3f' % (k, *np.percentile(lum * k * 2 ** ev, (1, 50, 99)))); a = a * k * 2 ** ev; open(os.path.join(TMP, 'key-%s.txt' % os.path.basename(dst).replace('draft-', '')[:-4]), 'w').write(repr(float(k * 2 ** ev)))
    a = np.minimum(a, 60); a *= (1 - 1.15 * d2)[..., None] ** 1.5; a = a + blur(a, 90 * u) * .014  # a lens from the seventies: corners fall off, a little veil
    hot = np.clip(a - .9, 0, 60); a += blur(hot, 5 * u) * np.array([.10, .035, .012]) + blur(hot, 26 * u) * np.array([.09, .035, .014]) + blur(hot, 80 * u) * np.array([.06, .036, .020])  # light that went through the film and came back red
    a = a * .50 + blur(a, .95 * u + .1) * .50; a = dyes(a, warm, sat, con)
    g = r.normal(0, 1, (h, w, 3)) * .5 + r.normal(0, 1, (h, w, 1)) * .5; g = blur(g, .62 * max(u, .6)); g /= g.std(); l = a @ Y; a += g * (.0145 * (.35 + 2.2 * np.sqrt(np.clip(l * (1 - l), 0, 1)) * .8))[..., None]
    for _ in range(4):  # dust
        px, py, q = r.integers(20, w - 20), r.integers(20, h - 20), r.uniform(.5, 1.1) * u + .3; s = np.s_[py - 8:py + 9, px - 8:px + 9]; a[s] *= (1 - .55 * np.exp(-((x[s] - px) ** 2 + (y[s] - py) ** 2) / q / q))[..., None]
    out = np.ones((h, w, 4), 'f'); out[..., :3] = np.clip(a, 0, 1); save(out, dst)


def save(out, dst, q=93):
    h, w = out.shape[:2]; im = bpy.data.images.new('o', w, h); im.pixels.foreach_set(out.astype('f').ravel()); im.filepath_raw = dst; im.file_format = 'JPEG'; im.save(quality=q); bpy.data.images.remove(im)


# ---- the summer --------------------------------------------------------------
def shoe(m, dark, sole, L=.27, high=.085, w=.048, laces=None):
    """An empty shoe or boot, toe along +Y, open at the top so you can see nobody is in it."""
    def out(u): return w * (np.sin(np.clip(u, .001, .999) * PI) ** .38) * (.86 + .22 * np.sin(u * PI * 1.1 - .5)), L * (u - .5), 0
    top = lambda u: np.where(u < .5, high - .10 * high * np.sin(u * TAU), high - (high - .045) * smooth(.42, .72, u)) * (1 - .55 * smooth(.86, 1, u))
    def fn(u, t):
        hw, y, _ = out(u); a = (t - .5) * 2; h = top(u); arch = np.clip(1 - np.abs(a) ** 3.2, 0, 1) ** .55; collar = (u < .52) & (np.abs(a) < .62); x = hw * np.sign(a) * np.abs(a) ** .55 * np.where(u < .5, 1 - .10 * arch, 1.); z = h * arch
        z = np.where(collar, h * .32 + .0 * a, z); x = np.where(collar, x * 1.02, x); return x + .004 * fbm(u * 20, t * 9, 1, 3, 4), y + .004 * fbm(u * 9, t * 12, 1, 3, 6), z + .016
    v, f = grid(56, 40, fn); a = v.reshape(40, 56, 3); c = np.ones(len(v))[:, None] * A3(1, 1, 1); up = mesh('shoe', v, f, m)
    v, f = grid(56, 5, lambda u, t: ((t - .5) * 2.16 * out(u)[0], L * 1.03 * (u - .5), 0 * u)); so = mesh('sole', v, f, sole); s = so.modifiers.new('s', 'SOLIDIFY'); s.thickness = .016; s.offset = 1; parts = [up, so]
    v, f = grid(30, 12, lambda u, t: ((t - .5) * 1.5 * out(u * .5 + .04)[0], L * (u * .47 - .44), .019 + high * .34 + 0 * u)); parts.append(mesh('inside', v, f, dark))
    if laces:
        for i in range(5): y, z = L * (.02 + .045 * i), float(top(np.array([.52 + .045 * i]))[0]) + .019; parts.append(tube([(-.020, y, z - .004), (0, y + .006, z + .002), (.020, y + .010 * (-1) ** i, z - .004)], .0021, laces, 6, 8))
        for s_ in (-1, 1): y = L * .02; z = float(top(np.array([.53]))[0]); parts.append(tube([(0, y, z + .018), (s_ * .03, y + .01, z + .012), (s_ * .055, y - .01, z * .5), (s_ * .062, y + .03, .010), (s_ * .05, y + .075, .004)], .0019, laces, 6, 24))
    return parts


def place(parts, loc, turn=0., tilt=(0, 0), s=1.):
    e = bpy.data.objects.new('e', None); bpy.context.collection.objects.link(e); e.location = loc; e.rotation_euler = (*tilt, turn); e.scale = (s, s, s)
    for p in parts: p.parent = e
    return e


def footprints(im_w, im_h, x0, x1, y0, y1, steps, blurpx=1.6, seed=1):
    """Wet bare feet: ball, arch, heel, five toes, and a few drips."""
    x, y = np.meshgrid(np.linspace(x0, x1, im_w), np.linspace(y0, y1, im_h)); a = 0 * x; r = np.random.default_rng(seed)
    for px, py, th, side, k in steps:
        c, s = math.cos(th), math.sin(th); u, v = ((x - px) * c + (y - py) * s) * side, -(x - px) * s + (y - py) * c; d = np.minimum.reduce([np.hypot(u / .040, (v - .052) / .034), np.hypot(u / .028, (v + .078) / .036), np.hypot((u - .016) / .017, (v + .01) / .07)]); f = smooth(1.06, .90, d)
        for i, (tx, ty, tr) in enumerate(((-.025, .101, .0135), (-.004, .108, .0095), (.012, .103, .0085), (.026, .094, .008), (.037, .081, .0075))): f = np.maximum(f, smooth(1.1, .9, np.hypot(u - tx, v - ty) / tr))
        a = np.maximum(a, f * k * np.clip(.86 + .4 * vfbm(x * 40, y * 40, 3, 7), .2, 1))
        for _ in range(9): q = r.normal(0, .12, 2); a = np.maximum(a, k * smooth(1.1, .8, np.hypot(x - px - q[0], y - py - q[1]) / r.uniform(.003, .010)))
    return blur(a, blurpx)


def rowboat(L=3.5, W=.66, out=None, inn=None, rib=None, gun=None):
    """Clinker dinghy: six planks a side lapping over each other, ribs, seats, a gunwale rubbed bare."""
    parts = []; S = 6
    half = lambda u: W * (.66 + .34 * np.sin(np.clip(u * 1.25 + .12, 0, 1.6))) * (1 - np.clip((u - .42) / .58, 0, 1) ** 2.4) ** .72
    sheer = lambda u: .40 + .07 * (2 * u - 1) ** 2 + .15 * u ** 3; keel = lambda u: -.13 + .06 * (1 - u) ** 3 + .42 * np.clip((u - .72) / .28, 0, 1) ** 2.2
    def hull(off, u, t):  # t runs over the edge of one side: 0 keel, 1 gunwale
        b, k, s = half(u), keel(u), sheer(u); a = t * PI / 2; y = b * np.sin(a) ** .74; z = k + (s - k) * (1 - np.cos(a)) ** .86; lap = .016 * (1 - np.mod(t * S, 1)) * (t < .999); n = np.cos(a); return y + (lap + off) * (1 - .4 * n), z - (lap + off) * n
    for sd in (-1, 1):
        for off, m in ((.012, out), (-.006, inn)):
            def fn(u, t): y, z = hull(off, u, t); return sd * y, L * (u - .5) + .16 * np.clip((u - .8) / .2, 0, 1) ** 2 * t, z
            v, f = grid(90, S * 9 + 1, fn); parts.append(mesh('side', v, f, m))
        u = np.linspace(0, 1, 60); y, z = hull(.004, u, 1.); parts.append(tube(np.c_[sd * y, L * (u - .5) + .16 * np.clip((u - .8) / .2, 0, 1) ** 2, z + .006], .022, gun, 8))
        for q in np.linspace(.07, .90, 15): t = np.linspace(.02, 1, 14); y, z = hull(-.020, np.full(14, q), t); parts.append(tube(np.c_[sd * y, 0 * t + L * (q - .5), z], .012, rib, 6))
    t = np.linspace(0, 1, 20); y, z = hull(.004, 0 * t, t); v = np.r_[np.c_[-y, 0 * y - L / 2, z], np.c_[y, 0 * y - L / 2, z]]; tr = mesh('transom', v, [(i, i + 1, i + 21, i + 20) for i in range(19)], inn); s = tr.modifiers.new('s', 'SOLIDIFY'); s.thickness = .028; s.offset = 0; parts.append(tr)
    for q, d in ((.10, .30), (.42, .20), (.72, .20)): y = float(half(np.array([q]))[0]) * .95; parts.append(box((0, L * (q - .5), .235 + .05 * (q > .6)), (2 * y, d, .026), rib, .006))
    for i in range(5): parts.append(box(((i - 2) * .115, -.12, -.055), (.105, 2.0, .016), rib, .004))
    parts.append(tube([(0, L * .5 - .06, .10), (0, L * .5 + .10, .36), (0, L * .5 + .15, .60)], .024, gun, 10, 14)); return parts


def oar(m, blade, L=2.0):
    v, f = grid(24, 9, lambda u, t: ((t - .5) * .13 * np.sin(np.clip(u, .02, .97) * PI) ** .35, L / 2 + u * .55, .006 - .020 * (2 * t - 1) ** 2)); b = mesh('blade', v, f, blade); s = b.modifiers.new('s', 'SOLIDIFY'); s.thickness = .012; return [tube([(0, -L / 2 - .1, 0), (0, -L / 2 + .06, 0), (0, -L / 2 + .07, 0), (0, L / 2 + .3, 0)], [.014, .014, .021, .017], m, 12), b]


def swimmer(x, y, sk, hair, turn=0.):
    """Two heads out there, too far to have faces: wet hair, neck, a line of shoulders under the water."""
    ball((x, y, .115), .098, hair, (.86, 1.0, 1.18), (0, 0, turn)); ball((x, y - .012, .075), .070, sk, (.9, .95, 1.2)); tube([(x, y, -.08), (x, y, .06)], .052, sk, 12)
    for s in (-1, 1): ball((x + s * .078, y, .098), .017, sk, (.5, 1, 1.4))
    tube([(x - .25, y + .02, -.08), (x - .15, y + .01, -.020), (x, y, .012), (x + .15, y + .01, -.022), (x + .25, y + .02, -.08)], [.035, .055, .062, .055, .035], sk, 12, 20)


def lake():
    """Everybody's in. The boards are still wet."""
    sky(8.4, 9.5, .10, 2.0, 4.2, '#ffb676', .6, dict(scale=.9, stretch=(.5, 1.6, 1), lo=.47, hi=.72, a=.75, col=(1.15, .74, .55)), (1.05, .96, 1.02))
    water(rings=((.95, 16.2, .8, .035, 26.), (2.15, 18.4, .7, .03, 28.))); tag('water')
    H1, H2, H3 = (.0007,), (.0010,), (.0012,); hills(fartrees(H1, 2), 210, 90, 22, 560, 11, 3200, H1, prof=lambda x: .55 + .4 * fbm(x, 0 * x, .013, 4, 11) + .35 * smooth(60, 230, x))
    hills(fartrees(H2, 3), 420, 220, 62, 1100, 12, 3600, H2, prof=lambda x: .6 + .5 * fbm(x, 0 * x, .0065, 4, 5) + .3 * smooth(80, -300, x)); hills(fartrees(H3, 4), 900, 300, 120, 2200, 14, 2600, H3, prof=lambda x: .7 + .45 * fbm(x, 0 * x, .003, 4, 8))
    d = sundir(8.4, 9.5); o = ball(d * 2600, 13, mat('sun', '#000000', emit=('#ffcf96', 1500))); o.visible_shadow = o.visible_diffuse = o.visible_glossy = False
    # the near bank on the left, with real trees on real ground
    zb = lambda x, y: -1.4 + 2.3 * smooth(-10, -24, x + .10 * (y - 60) + 3 * fbm(x, y, .11, 3, 3)) * smooth(44, 54, y + 2 * fbm(x, y, .2, 3, 8)) + 1.6 * smooth(-22, -60, x) * smooth(48, 70, y); v, f = grid(200, 90, lambda u, t: (-95 + u * 92, 40 + t * 75, zb(-95 + u * 92, 40 + t * 75))); hz = (.0014,); mesh('bank', v, f, haze(mat('bank', '#2c2c1a', 1, var=('#45452a', .6)), *hz))
    K = forest(5, (8, 14), hz=hz, seed=5); r = np.random.default_rng(8); x, y = -14 - 72 * r.random(120) ** 1.3, r.uniform(53, 100, 120); k = zb(x, y) > .35; x, y = x[k], y[k]; n = len(x); scatter('stand', np.c_[x, y, zb(x, y) - .1], np.c_[r.normal(0, .035, (n, 2)), r.uniform(0, TAU, n)], r.uniform(.6, 1.12, n), K)
    lm = haze(leafmat('bankleaf'), *hz); S = kit('banksprig', [sprig(r, 14, .5, .13).obj('s', lm, lm) for _ in range(4)]); B = kit('birch', [group('b%d' % i, broadleaf(np.random.default_rng(20 + i), 7, S, .8, 'bl%d' % i, bark=haze(mat('birch', '#b8b0a0', .8, var=('#2a2622', 3)), *hz))) for i in range(2)]); scatter('birches', [(-15.5, 55, .3), (-19, 53.5, .5), (-27, 54, .8), (-39, 53, 1)], [(0, .06, 1), (0, 0, 3), (.04, 0, 5), (0, 0, 2)], [1, 1.1, .8, 1.2], B)
    meadow(-60, -11, 50.5, 58, 5000, zb, .55, dry=.4, hz=hz, skip=lambda x, y: zb(x, y) < .05, name='reeds', flowers=0)
    tag('back')
    # the jetty
    steps = [(.10, .9, .10, 1, .75), (-.12, 1.35, .02, -1, .8), (.13, 1.85, -.04, 1, .9), (-.08, 2.32, .06, -1, .95), (.16, 2.85, .0, 1, 1.), (-.02, 3.35, -.1, -1, 1.), (.19, 3.9, .04, 1, 1.), (.02, 4.28, 0, -1, 1.), (.20, 4.33, -.06, 1, 1.)]
    im = picture('wet', np.maximum(footprints(420, 1500, -.8, .8, -1, 4.7, steps), 0)); wet = lambda nt: mask(nt, im, -.8, .8, -1, 4.7)
    wd = wood('deck', '#b0a28c', '#54473a', 0, 1., .78, '#a8a49a', wet); post = wood('post', '#7c6c58', '#34291f', 2, .8, .85, '#78746a'); iron = mat('nail', '#3a2a22', .6, .7, var=('#6a3a20', 60)); r = np.random.default_rng(3); y = -1.1
    while y < 4.62:
        w = r.choice((.12, .135, .15)) + r.normal(0, .004); L = 1.56 + r.normal(0, .025); v, f = grid(40, 13, lambda u, t: ((u - .5) * L, *(np.stack([np.interp(t * 12, range(13), q) for q in ((-.5, -.5, -.5, -.46, -.3, -.1, .1, .3, .46, .5, .5, .5, .5), (-.5, 0, .36, .5, .5, .5, .5, .5, .5, .36, 0, -.5, -.5))]) * np.array([[w], [.032]]))))
        v[:, 2] += .0035 * fbm(v[:, 0], v[:, 1] * 12, 3, 3, int(y * 90)) + .006 * (v[:, 1] / w) ** 2 * r.uniform(-.6, 1); v[:, 1] += .004 * fbm(v[:, 0], 0 * v[:, 0], 5, 3, int(y * 70)); b = mesh('board', v, f, wd, loc=(r.normal(0, .012), y + w / 2, .42 + r.normal(0, .0035))); b.rotation_euler = (r.normal(0, .012), r.normal(0, .003), r.normal(0, .007))
        for sx in (-1, 1): e = np.arange(13) * 40 + (0 if sx < 0 else 39); mesh('end', np.r_[v[e], [v[e].mean(0)]], [(i, i + 1, 13) for i in range(12)], wd, False).matrix_basis = b.matrix_basis
        for sx in (-.60, .60):
            for q in (-.26, .24): ball((sx + r.normal(0, .008), y + w * (.5 + q), .4375), .0048, iron, (1, 1, .35), seg=10)
        y += w + r.uniform(.007, .017)
    for sx in (-.60, .60): box((sx, 1.75, .335), (.075, 5.75, .12), post, .006)
    for y, d in ((-.62, .66), (1.5, .62), (3.35, .70), (4.52, .66)):
        for sx in (-.83, .83): h = d + r.normal(0, .03); o = tube([(sx, y, -1.3), (sx + .01, y, -.2), (sx + .012, y, h - .014), (sx + .012, y, h)], [.074, .070, .066, .054], post, 24)
    rope = wood('rope', '#b8a684', '#6a5a40', 0, 6, .95)
    for i in range(5): q = np.linspace(0, TAU, 28); tube(np.c_[-.83 + .073 * np.cos(q), 3.35 + .073 * np.sin(q), .54 + .021 * i + .006 * np.sin(q + i)], .0095, rope, 8)
    lt = mat('leather', '#5e3a20', .48, bmp=((60, .3, .003), (420, .25, .0006)), var=('#3a2214', 14)); inn = mat('inside', '#1c120c', .95); so = mat('sole', '#2a1c12', .8); cv = mat('canvas', '#d8d0bc', .95, bmp=((500, .5, .0006),), var=('#a89c80', 20)); rb = mat('rubber', '#e4dcc8', .6); lace = mat('lace', '#c8bc9c', .9)
    for p, x, y, t, s, h in ((0, -.47, 3.60, .10, 1.06, 0), (0, -.345, 3.66, -.16, 1.06, 0), (1, -.17, 3.98, .55, .74, 0), (1, -.04, 3.86, -.85, .74, 1)): place(shoe(*((lt, inn, so) if not p else (cv, inn, rb)), laces=lace), (x, y, .438 + .045 * h), t, (0, 1.35 * h), s)
    v, f = grid(110, 72, lambda u, t: ((u - .5) * 1.05 + .03 * np.sin(t * 7), .16 * np.sin(u * 13 + t * 2) * (.4 + .6 * t) + (t - .5) * .42, .47 + .50 * t + .03 * np.sin(u * 9))); st = np.mod(np.repeat(np.linspace(0, 1, 72), 110) * 6 + .2, 1); tc = np.where((st < .42)[:, None], C('#b52f22'), np.where((st > .50)[:, None] & (st < .92)[:, None], C('#ece4d2'), C('#ece4d2'))); bpy.context.view_layer.update()
    deck = box((0, 1.75, .40), (1.6, 6.2, .08), wd, 0); tw = mesh('towel', v, f, mat('terry', attrib='col', rough=1, sheen=.6, bmp=((900, 1., .0016), (160, .5, .002))), loc=(.32, 3.08, 0), col=tc); tw.rotation_euler.z = -.35; bpy.context.view_layer.update(); drape([(tw, None)], 'towel2', 50, solids=[deck], stiff=6, bend=.12, mass=.4, selfc=True); bpy.data.objects.remove(deck); s = tw.modifiers.new('s', 'SOLIDIFY'); s.thickness = .005
    # rod left leaning on the corner post, line still out
    rod = wood('cane', '#b88a4a', '#6a4420', 2, 5, .35); a, b = A3(.60, 3.75, .45), A3(1.35, 6.9, 2.75); t = np.linspace(0, 1, 30)[:, None]; P = a + (b - a) * t - A3(0, 0, .30) * t ** 2.6; tube(P, np.linspace(.0085, .0022, 30), rod, 10); tube(P[1:5] , .013, mat('cork', '#a87848', .9, bmp=((120, .6, .002),)), 12); tube([P[6] + A3(-.03, 0, -.045), P[6] + A3(.03, 0, -.045)], .028, mat('reel', '#8a8a88', .3, 1), 24)
    fl = P[-1] + A3(.55, 4.4, 0); fl[2] = .02; q = np.linspace(0, 1, 40)[:, None]; L = P[-1] * (1 - q) + fl * q - A3(0, 0, .7) * (q * (1 - q)); tube(L, .0011, mat('line', '#e8e0d0', .3), 5); ball(fl, .022, mat('float', '#c8301c', .4), (1, 1, 1.5))
    tag('jetty')
    # the boat
    bo = rowboat(out=paint('hullwhite', '#dcd6c4', '#6a5440', .36, 4, .42, '#8a7e64'), inn=paint('hullgrey', '#8c9a92', '#5a4634', .43, 5, .5, '#5a5a4a'), rib=wood('ribs', '#a08258', '#4a3520', 0, 1.4, .55, '#8a8070'), gun=paint('gunwale', '#2c5a4a', '#8a6c4a', .47, 7, .4)); place(bo, (-2.42, 3.75, .10), .26, (.01, -.03)); od = wood('oar', '#b0905c', '#5a4020', 1, 1.4, .45); ob = paint('oarblade', '#b8b09c', '#7a6040', .44, 9)
    place(oar(od, ob), (-2.62, 3.65, .345), .34, (-.02, .0)); place(oar(od, ob), (-2.34, 3.45, .36), .16, (.015, 0)); bow = A3(-2.42 - .26 * 1.75, 3.75 + 1.72, .62); q = np.linspace(0, 1, 50)[:, None]; e = A3(-.85, 3.36, .56); tube(bow * (1 - q) + e * q - A3(0, 0, 1.5) * (q * (1 - q)) + A3(0, .10, 0) * np.sin(q * PI), .0095, rope, 8)
    tag('boat'); sk, hr = mat('skin', '#7a4a34', .35), mat('wethair', '#1c120c', .22, bmp=((60, .8, .01),)); swimmer(.95, 16.2, sk, hr); swimmer(2.15, 18.4, sk, mat('hair2', '#4a2e18', .25, bmp=((60, .8, .01),)), .4); tag('heads')
    cam((.22, -.75, 1.62), (-.22, 6, .50), 34, 6.3, (0, 3.4, .5), -1)
LOOK['lake'] = dict(ev=.25, warm=.01)


def splash(cx, cy, clear, foam, skin, seed=6):
    """A third of a second after a body goes in: a torn crown, a white middle thrown straight up, fingers of drops that already fall back."""
    r = np.random.default_rng(seed); P, V, S, W = [], [], [], []; T = .33
    def jet(az, el, sp, n, rad, spread, late=.11, size=1.):
        n = int(n * 2.2); s = r.random(n) ** 1.3 * late; t = T - s; v = sp * (1 - .28 * s / late) * r.normal(1, .05, n); d = A3(math.cos(az) * math.cos(el), math.sin(az) * math.cos(el), math.sin(el)); vv = d * v[:, None] + r.normal(0, spread, (n, 3)) * (sp * .5) * (.3 + r.random((n, 1)) ** 2 * 1.5); p = A3(cx + rad * math.cos(az), cy + rad * math.sin(az), 0) + vv * t[:, None] - A3(0, 0, 4.9) * (t * t)[:, None]; k = p[:, 2] > -.01
        P.append(p[k]); V.append((vv - A3(0, 0, 9.8) * t[:, None])[k]); S.append((np.exp(r.normal(-6.25, .52, n)) * size)[k]); W.append(np.clip(1.15 - s / late * .4 - np.linalg.norm(p - A3(cx, cy, .12), axis=1) * 1.5, .02, 1)[k])
    m = .30 if DRAFT else 1.
    for i in range(62): a = r.uniform(0, TAU); jet(a, math.radians(r.uniform(58, 84)), r.uniform(2.3, 4.3) * (1 + .22 * math.cos(a - 2.6)), int(r.integers(500, 1500) * m), r.uniform(.14, .30), .045)
    for i in range(16): jet(r.uniform(0, TAU), math.radians(r.uniform(80, 90)), r.uniform(3.2, 5.1), int(r.integers(900, 1900) * m), r.uniform(.0, .10), .05, .10, 1.1)
    for i in range(34): jet(r.uniform(0, TAU), math.radians(r.uniform(32, 60)), r.uniform(1.8, 3.6), int(r.integers(60, 260) * m), r.uniform(.2, .34), .06, .07, 1.25)
    for i in range(9): jet(r.uniform(0, TAU), math.radians(r.uniform(66, 88)), r.uniform(2.6, 4.6), int(5000 * m), r.uniform(.04, .24), .11, .12, .52)
    P, V, S, W = map(np.concatenate, (P, V, S, W)); sp = np.linalg.norm(V, axis=1); wh = r.random(len(P)) < W * .9 + .42; st = 1 + sp * .0045 / S * r.uniform(.5, 1, len(P)); scl = np.stack([S * np.minimum(st, 7), S, S], 1) * r.uniform(.8, 1.2, (len(P), 3)); print('drops', len(P))
    def drop(m, i): v, f = grid(9, 7, lambda u, t: (-np.cos(t * PI) * (1 + .2 * (i == 1) * np.cos(t * PI)), np.cos(u * TAU) * np.sin(t * PI), np.sin(u * TAU) * np.sin(t * PI))); return mesh('drop', v, f, m)
    scatter('clear', P[~wh], aim(V[~wh]), scl[~wh], kit('dc', [drop(clear, i) for i in range(3)])); scatter('foam', P[wh], aim(V[wh]), scl[wh] * 1.15, kit('df', [drop(foam, i) for i in range(3)]))
    # sheets of water that have not broken up yet: a skin over the densest drops
    k = (W > .42) & (P[:, 2] < .75); Q = P[k][r.permutation(k.sum())[:12000 if DRAFT else 36000]]; me = bpy.data.meshes.new('skin'); me.from_pydata(Q.tolist(), [], []); o = bpy.data.objects.new('skin', me); bpy.context.collection.objects.link(o); g = bpy.data.node_groups.new('skin', 'GeometryNodeTree'); g.interface.new_socket('G', in_out='INPUT', socket_type='NodeSocketGeometry'); g.interface.new_socket('G', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = g.nodes.new, g.links.new; i, m2, pv, vm, ss, sm, q = N('NodeGroupInput'), N('GeometryNodeMeshToPoints'), N('GeometryNodePointsToVolume'), N('GeometryNodeVolumeToMesh'), N('GeometryNodeSetShadeSmooth'), N('GeometryNodeSetMaterial'), N('NodeGroupOutput'); size = .0070 if DRAFT else .0048
    for n in (pv, vm):
        for key in ('Voxel Size', 'Voxel Amount'):
            if key in n.inputs and key == 'Voxel Size': n.inputs[key].default_value = size
        try: n.resolution_mode = 'VOXEL_SIZE'
        except Exception:
            try: n.inputs['Resolution Mode'].default_value = 'Size'
            except Exception: pass
    pv.inputs['Radius'].default_value = .0095; vm.inputs['Threshold'].default_value = .1; sm.inputs['Material'].default_value = skin; L(i.outputs[0], m2.inputs[0]); L(m2.outputs[0], pv.inputs[0]); L(pv.outputs[0], vm.inputs[0]); L(vm.outputs[0], ss.inputs[0]); L(ss.outputs[0], sm.inputs[0]); L(sm.outputs[0], q.inputs[0]); o.modifiers.new('g', 'NODES').node_group = g


def dive():
    """The dive, nearly. The shutter was a second late, as always."""
    sky(38, -100, .10, 1.0, 5.6, '#ffeed2', .6, dict(scale=.7, stretch=(.5, 1.5, 1), lo=.50, hi=.80, a=.6, col=(1.5, 1.5, 1.52)))
    cx, cy = .74, 6.2; water(rings=((cx, cy, 1.35, .036, 13.), (cx + .14, cy - .1, .7, .022, 31.)), foam=(cx, cy, .62), deep=(.006, .026, .024))
    H1, H2, H3 = (.0004,), (.00045,), (.0005,); hills(fartrees(H1, 2), 230, 110, 26, 520, 21, 5200, H1, prof=lambda x: .5 + .35 * fbm(x, 0 * x, .014, 4, 3) + .75 * smooth(-20, 200, x)); hills(fartrees(H2, 3), 470, 260, 88, 1200, 22, 17000, H2, prof=lambda x: .42 + .32 * fbm(x, 0 * x, .006, 4, 6) + .8 * smooth(-60, 330, x)); hills(fartrees(H3, 4), 1000, 300, 120, 2200, 24, 9000, H3, prof=lambda x: .6 + .4 * fbm(x, 0 * x, .003, 4, 9))
    wd = wood('deck', '#a89a84', '#54463a', 1, 1., .8, '#9a968c'); post = wood('post', '#86766a', '#33291f', 2, .8, .8, '#7c786e', lambda nt: ramp(nt, mth(nt, 'ADD', nd(nt, 'SeparateXYZ', {0: nd(nt, 'NewGeometry').outputs['Position']}).outputs[2], mth(nt, 'MULTIPLY', noise(nt, 9, 5), .16)), [(.18, .95), (.34, 0.)])); r = np.random.default_rng(5); x = -5.2
    while x < -1.02: w = r.choice((.13, .145, .16)); b = box((x + w / 2, 6.2 + r.normal(0, .015), .56 + r.normal(0, .004)), (w, 1.36, .036), wd, .006, (r.normal(0, .006), r.normal(0, .012), r.normal(0, .008))); x += w + r.uniform(.008, .018)
    for y in (5.66, 6.72): box((-3.1, y, .485), (4.3, .07, .12), post, .006)
    for x in (-3.62, -2.32, -1.12):
        for y in (5.58, 6.82): h = .78 + r.normal(0, .035); tube([(x, y, -1.3), (x + .01, y, 0), (x + r.normal(0, .02), y, h - .012), (x, y, h)], [.075, .070, .062, .048], post, 24)
    # a towel over the last post, and the board still springs
    v, f = grid(60, 60, lambda u, t: ((u - .5) * .62, (t - .5) * .95, .02 * fbm(u * 5, t * 5, 1.6, 4, 3))); st = np.mod(v[:, 1] / .16, 1); tw = mesh('towel', v, f, mat('terry', attrib='col', rough=1, sheen=.5, thin=.12, bmp=((160, .6, .003),)), loc=(-1.50, 5.66, .60), col=np.where((st < .3)[:, None], C('#1f4f74'), np.where(((st > .4) & (st < .48))[:, None], C('#c8902c'), C('#eee6d4')))); tw.rotation_euler.z = .12; pk = box((-2.4, 6.2, .50), (4.0, 1.40, .16), post, 0); bpy.context.view_layer.update(); drape([(tw, v[:, 1] > .44)], 'edge2', 60, solids=[pk], stiff=6, bend=.10, mass=.35, selfc=True); bpy.data.objects.remove(pk)
    ld = mat('zinc', '#9a9c98', .45, .9, var=('#6a5a48', 9))
    for s in (-.2, .2): tube([(-1.95 + s, 5.44, -.8), (-1.95 + s, 5.44, .72), (-1.95 + s, 5.52, .98), (-1.95 + s, 5.78, 1.0), (-1.95 + s, 5.86, .60)], .017, ld, 12, 40)
    for z in (-.25, .02, .29): tube([(-2.15, 5.44, z), (-1.75, 5.44, z)], .014, ld, 10)
    clear = mat('clear', '#ffffff', .02); q = clear.node_tree.nodes['Principled BSDF']; q.inputs['Transmission Weight'].default_value = 1; q.inputs['IOR'].default_value = 1.33; foam = mat('foam', '#fdfefe', .5, thin=.5, spec=.6, bmp=((90, .4, .004),)); skin = mat('skin', '#f8fbfb', .25, thin=.5, spec=.8, bmp=((160, .6, .003),)); q = skin.node_tree.nodes['Principled BSDF']; q.inputs['Transmission Weight'].default_value = .18; q.inputs['IOR'].default_value = 1.33
    for m, k in ((foam, .92), (clear, .75)):  # a streak is a drop smeared by the shutter: thin at both ends
        nt = m.node_tree; o_ = nt.nodes['Material Output'].inputs[0]; was = o_.links[0].from_socket; x = nd(nt, 'SeparateXYZ', {0: objco(nt)}).outputs[0]; a = mth(nt, 'MULTIPLY', mth(nt, 'SUBTRACT', 1., mth(nt, 'MULTIPLY', x, x)), k); nt.links.new(nd(nt, 'MixShader', {0: a, 1: nd(nt, 'BsdfTransparent').outputs[0], 2: was}).outputs[0], o_)
    s = bpy.context.scene.cycles; s.max_bounces = 14; s.diffuse_bounces = 9; s.transparent_max_bounces = 40; splash(cx, cy, clear, foam, skin)
    cam((.1, -1.2, .98), (.0, 6.2, .84), 46, 5.6, (.75, 6.0, .5), -3.2)
LOOK['dive'] = dict(ev=.65, warm=.035, sat=1.25)


def cap(x, z, a, b, ra, rb):
    """Distance to a limb: a line that is thicker at one end."""
    dx, dz = b[0] - a[0], b[1] - a[1]; t = np.clip(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); return np.hypot(x - a[0] - dx * t, z - a[1] - dz * t) - ra - (rb - ra) * t
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)


def wave(p):
    """Joints of both arms. The slide is p = None; 0..7 is one full wave, over and back."""
    L, Q = ((-.142, 1.405), (-.262, 1.625), (-.205, 1.862), -1), ((.146, 1.412), (.300, 1.592), (.232, 1.818), 1)
    if p is None: return L, Q
    s, c = math.sin(p * TAU / 8), math.sin(p * TAU / 8 - .9); f, g = math.radians(-5 + 27 * c), math.radians(13.5 + 5 * c); ex, ez = .296 + .016 * s, 1.598 - .010 * s; return (L[0], L[1], (L[1][0] + .244 * math.sin(g), L[1][1] + .244 * math.cos(g)), -1), (Q[0], (ex, ez), (ex + .236 * math.sin(f), ez + .236 * math.cos(f)), 1)


def woman(x, z, p=None):
    """Seen against the light: weight on one leg, chin up, both hands at the line."""
    ell = lambda cx, cz, rx, rz: (np.hypot((x - cx) / rx, (z - cz) / rz) - 1) * min(rx, rz)
    b = ell(.0, 1.27, .128, .165); b = smin(b, ell(.004, 1.10, .094, .13), .07); b = smin(b, ell(.010, .94, .158, .13), .06); b = smin(b, cap(x, z, (-.105, 1.395), (.110, 1.405), .052, .052), .05); b = smin(b, cap(x, z, (.004, 1.40), (.016, 1.53), .050, .043), .035)
    b = smin(b, ell(.024, 1.622, .067, .088), .016); b = smin(b, ell(.030, 1.664, .080, .078), .02); b = smin(b, ell(.066, 1.762, .045, .039), .012); b = smin(b, ell(-.052, 1.612, .012, .020), .006)
    for sh, el, wr, h in wave(p):
        b = smin(b, cap(x, z, sh, el, .050, .036), .045); m = (el[0] * .62 + wr[0] * .38 + .004 * h, el[1] * .62 + wr[1] * .38); b = smin(b, cap(x, z, el, m, .036, .038), .02); b = smin(b, cap(x, z, m, wr, .037, .0235), .02); d = unit(A3(wr[0] - el[0], wr[1] - el[1])); n = A3(-d[1], d[0]) * -h; g = lambda a, c: (wr[0] + d[0] * a + n[0] * c, wr[1] + d[1] * a + n[1] * c)
        p = smin(cap(x, z, g(.015, 0), g(.066, .004), .024, .034), cap(x, z, g(.03, -.014), g(.072, -.018), .02, .015), .012); f = 9 * np.ones_like(x)
        for c, L, o in ((-.025, .066, -.012), (-.008, .078, -.004), (.010, .073, .006), (.027, .056, .018)): f = np.minimum(f, np.minimum(cap(x, z, g(.082, c), g(.082 + L * .5, c + o * .6), .0092, .0086), cap(x, z, g(.082 + L * .5, c + o * .6), g(.082 + L * .93, c + o * 1.0 - .010), .0086, .0066)))
        t = np.minimum(cap(x, z, g(.030, -.026), g(.068, -.055), .012, .0100), cap(x, z, g(.068, -.055), g(.100, -.058), .0098, .0072)); b = smin(b, smin(smin(p, f, .008), t, .010), .012)
    for hp, kn, an, ft in (((-.070, .92), (-.055, .50), (-.040, .11), (-.075, .03)), ((.082, .92), (.085, .51), (.135, .12), (.185, .05))): b = smin(b, cap(x, z, hp, kn, .080, .052), .03); b = smin(b, cap(x, z, kn, (kn[0] * .55 + an[0] * .45, kn[1] * .55 + an[1] * .45), .048, .050), .02); b = smin(b, cap(x, z, (kn[0] * .55 + an[0] * .45, kn[1] * .55 + an[1] * .45), an, .050, .030), .02); b = smin(b, cap(x, z, an, ft, .032, .026), .02)
    return b


def skirt(x, z):
    """A summer dress, thin enough that the legs show through it, blown to one side."""
    t = np.clip((1.10 - z) / .68, 0, 1); c = .006 - .075 * t ** 1.8; w = np.interp(t, [0, .08, .25, .6, 1], [.104, .140, .205, .265, .335]) + .012 * np.sin(t * 9 + 1) * t; hem = .42 + .020 * np.sin(x * 26 + 1) + .05 * x; return np.maximum(np.maximum((np.abs(x - c) - w) * .93, hem - z), z - 1.13)


def top(x, z):
    """Bodice and short sleeves."""
    d = np.maximum((np.abs(x - .003) - np.interp(z, [1.07, 1.13, 1.20, 1.31, 1.43], [.108, .106, .118, .140, .146])) * .95, np.maximum(1.07 - z, z - 1.435 + np.maximum(0, .07 - np.abs(x)) * .9))
    for a, b in (((-.135, 1.395), (-.196, 1.500)), ((.140, 1.400), (.214, 1.490))): d = np.minimum(d, np.maximum(cap(x, z, a, b, .058, .078) - .005 * np.sin(x * 70), -((b[0] - x) * (b[0] - a[0]) + (b[1] - z) * (b[1] - a[1]))))
    return d


def tree_belt(rows, S, seed, hz, bark, H=(6, 11), n=4, spread=1.):
    B = kit('belt%d' % seed, [group('belt%d-%d' % (seed, i), broadleaf(np.random.default_rng(seed + i), np.interp(i, [0, n - 1], H), S, spread, 'bt%d%d' % (seed, i), bark=bark)) for i in range(n)]); P = np.array(rows, float); scatter('beltS%d' % seed, P[:, :3], np.c_[0 * P[:, :2], np.arange(len(P)) * 2.1], P[:, 3], B, np.arange(len(P)) % n)


def washing():
    """Sheets on the line against the sun, and on one of them somebody with both arms up."""
    el, rot = 21, 11; sky(el, rot, .10, 2.0, 4.2, '#ffe0b4', 1.5, dict(scale=1.1, stretch=(.6, 1.5, 1), lo=.45, hi=.75, a=.6, col=(1.9, 1.75, 1.5)))
    zf = lambda x, y: .07 * fbm(x, y, .45, 3, 5) + .010 * np.maximum(y - 12, 0); v, f = grid(160, 160, lambda u, t: ((u - .5) * 110, -6 + t * 110, zf((u - .5) * 110, -6 + t * 110))); hz = (.0016,); mesh('ground', v, f, haze(mat('soil', '#4c5424', 1, var=('#6e6e34', .9), spec=.1), *hz))
    tag('ground'); meadow(-6.5, 6.5, -3.9, 14, 34000, zf, .20, dry=.22, seeds=2, flowers=.035, power=1.45, seed=4); meadow(-26, 26, 12, 48, 24000, zf, .34, dry=.35, seeds=3, flowers=.03, power=1.3, seed=5, name='far', hz=hz); [meadow(x0, x1, -1, 13, 7000, zf, .28, dry=.3, seeds=3, flowers=.03, power=1.2, seed=6 + (x0 > 0), name='side%d' % x0) for x0, x1 in ((-13, -6.4), (6.4, 13))]; split(bpy.data.objects['meadowS'], lambda P: P[:, 1] < 1.9, 'grass', 'back'); tag('back')
    wd = wood('pole', '#8a7a66', '#3e3226', 2, .9, .85, '#86827a'); lw = mat('line', '#cfc6b0', .8)
    for x in (-3.55, 3.5): tube([(x, 2, -.3), (x + .02, 2, 1.0), (x + (.05 if x > 0 else -.05), 2, 2.32)], [.052, .047, .040], wd, 16, 14); box((x, 2, 2.22), (.62, .05, .06), wd, .006)
    sag = lambda x: 2.17 - .20 * (1 - (x / 3.5) ** 2); tube(np.c_[np.linspace(-3.5, 3.5, 50), 0 * np.arange(50) + 2, sag(np.linspace(-3.5, 3.5, 50))], .0032, lw, 6)
    stay = wood('prop', '#9a8a70', '#4a3a2a', 2, 1.4, .85); tube([(.93, 2.6, -.1), (.90, 2.02, sag(.9) + .05)], .019, stay, 10)
    tag('line'); linen = lambda n, c, th=.6, a=None: mat(n, c, .85, thin=th, attrib=a, sheen=.15, bmp=((700, .35, .0008), (90, .3, .002), (14, .4, .012)), spec=.2); objs = []; pegs = []
    def sheet(x0, w, h, col, pins, nx, ny, hem=True, th=.6):
        k = max(3, round(w / .21)) * (len(pins) - 1) // max(len(pins) - 1, 1)
        def fn(u, t): x = x0 + u * w; d = 1 - t; slack = .010 * np.sin(u * PI * (len(pins) - 1)) ** 2; amp = .052 * (.45 + .55 * np.abs(np.sin(u * PI * (len(pins) - 1)))) * (1 + .5 * np.sin(u * 9 + x0)); return x + .010 * np.sin(u * 31), 2 + amp * np.sin(u * TAU * k + .5 * np.sin(u * 5)) + .004 * fbm(u * 8, t * 8, 1, 3, 2), sag(x) - .012 - d * h - slack * (1 - d * .6)
        v, f = grid(nx, ny, fn); u, t = [q.ravel() for q in np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny))]; c = np.ones((len(v), 3)) * C(col)
        if hem: e = np.minimum.reduce([(1 - t) * h, t * h, u * w, (1 - u) * w]); c *= np.where(e < .028, .78, 1)[:, None]
        for q, along in ((.25, u), (.5, u), (.5, t), (.75, t)): c *= (1 - .06 * np.exp(-((along - q) / .004) ** 2))[:, None]  # ironed folds
        pin = np.zeros(len(v), bool)
        for p in pins: pin |= (np.abs(u - p) * w < .030) & (t > .995); pegs.append(x0 + p * w)
        o = mesh('sheet', v, f, linen('linen%d' % len(objs), col, th, 'col'), col=c); objs.append((o, pin)); return o
    sheet(-3.25, 1.62, 1.72, '#f3f0e8', (.01, .5, .99), 96, 104); sheet(-1.16, 1.94, 1.66, '#f4f1ea', (.008, .34, .67, .992), 110, 100); sheet(1.06, .60, .82, '#b03a2a', (.02, .98), 40, 54, th=.45)
    sheet(1.78, .46, .66, '#e8dcc0', (.02, .98), 34, 48, th=.5)
    sheet(2.62, .56, .70, '#2f5878', (.02, .98), 38, 48, th=.4); drape(objs, 'line4', 60, wind=((-.5, -1, .05), 9), gust=12, stiff=12, bend=.05, mass=.18, selfc=False); tag('sheets')
    pegm = wood('peg', '#d0b283', '#8a6a40', 2, 6, .7); st = mat('spring', '#888888', .35, 1)
    for p in pegs:
        z = float(sag(p)); a = R.normal(0, .10)
        for s in (-1, 1): box((p, 2 + s * .0075, z + .008), (.011, .0085, .074), pegm, .002, (s * .07, a, 0))
        tube([(p - .007, 1.998, z + .012), (p + .007, 1.998, z + .012)], .005, st, 10)
    # she is only ever a shadow
    tag('line')
    y0 = 2.50; bend = lambda x, z: y0 - .10 * smooth(1.45, 1.9, z) + .12 * smooth(1.2, .5, z); dark = mat('body', '#50382c', .8, thin=.03)
    v, f = sdfcard(woman, -.42, .42, -.02, 2.06, .0045); WM = mesh('woman', np.c_[v[:, 0] - .10, bend(*v.T), v[:, 1]], f, dark); v, f = sdfcard(top, -.4, .4, 1.0, 1.62, .008); mesh('bodice', np.c_[v[:, 0] - .10, bend(*v.T) + .012, v[:, 1]], f, linen('cotton', '#c8a8a0', .35)); v, f = sdfcard(skirt, -.6, .5, .4, 1.16, .009); mesh('skirt', np.c_[v[:, 0] - .10, bend(*v.T) + .02 + .03 * np.sin(v[:, 0] * 30), v[:, 1]], f, linen('cotton2', '#dcb8ae', .34))
    WM.visible_camera = False; tag('her'); r = np.random.default_rng(12); n = 46; k = np.linspace(0, 1, 9); a = r.uniform(-.4, PI + .4, n); b = np.stack([.028 + .076 * np.cos(a), 0 * a, 1.665 + .080 * np.sin(a)], 1); L = r.uniform(.03, .13, n); dr = unit(np.stack([np.cos(a) * .5 - .75, r.normal(0, .3, n), np.sin(a) * .6 + r.normal(0, .3, n)], 1)); S_ = b[:, None] + dr[:, None] * (L[:, None] * k)[..., None]; S_[..., 2] += (L[:, None] * .3) * np.sin(k * 3 + a[:, None]) * k; v, f = tubes(S_ + A3(-.10, y0 - .06, 0), .0011, 4); mesh('strands', v, f, dark); tag('her')
    # what is behind: an old orchard edge, a fence, two spruces that were there first
    lm = haze(leafmat('bl', thin=.5), *hz); bk = haze(mat('bk', '#5a4c3e', .95), *hz); S = kit('sp', [sprig(r, 13, .42, .115, ('#5a7a2a', '#7c9438', '#48662a')).obj('s', lm, bk) for _ in range(5)]); xs = [-27, -22.5, -18.5, -13, -9.5, -4, .8, 4.6, 9, 14, 17.5, 22, 27.5]; tree_belt([(x + r.normal(0, .8), 34 + r.uniform(0, 9), zf(x, 38) - .1, r.uniform(.55, 1.05)) for x in xs], S, 40, hz, bk, (5.5, 9), 4)
    K = forest(3, (9, 13), hz=hz, seed=6); scatter('spr', [(-12, 46, .3), (-7.2, 48, .3), (11.5, 47, .3), (20, 50, .3), (-24, 50, .3)], [(0, .02, 1), (.02, 0, 2), (0, 0, 4), (.01, .03, 5), (0, 0, 0)], [1, .8, .95, 1.1, 1.], K, [0, 1, 2, 0, 1])
    F = fartrees(hz, 7); hills(F, 85, 50, 6, 320, 31, 1500, hz, .9, sc=.03, decid=.3, size=.8); fw = haze(wood('fence', '#948a7a', '#4a4036', 2, .8, .9, '#8a8880'), *hz)
    for i in range(25): x = -28 + i * 2.35; tube([(x, 26 + .03 * x, zf(x, 26) - .1), (x + r.normal(0, .06), 26 + .03 * x, zf(x, 26) + 1.05)], .055, fw, 8); 
    for z in (.45, .88): v, f = tubes(np.array([[(x, 25.93 + .03 * x, float(zf(np.array(x), np.array(26.))) + z + .03 * math.sin(i * 1.7)), (x + 2.35, 25.93 + .03 * x, float(zf(np.array(x + 2.35), np.array(26.))) + z + .03 * math.sin(i * 1.7 + 1.7))] for i, x in enumerate(-28 + 2.35 * np.arange(24))]), .034, 6); mesh('rails', v, f, fw)
    tag('back')
    # the basket is still full
    wk = wood('wicker', '#b08a54', '#5a3e20', 0, 5, .7); bx, by = -.62, 1.25; k = np.linspace(0, TAU, 73); n = 13
    for i in range(n): z = .01 + i * .0165; rr = .20 + .055 * i / n; v = np.c_[bx + (rr + .006 * np.sin(k * 18 + i * PI)) * np.cos(k), by + (rr * .72 + .006 * np.sin(k * 18 + i * PI)) * np.sin(k), z + float(zf(np.array(bx), np.array(by))) + 0 * k]; tube(v, .0082, wk, 6)
    v, f = grid(60, 60, lambda u, t: (bx + (u - .5) * .50 * np.sqrt(np.clip(1 - (2 * t - 1) ** 2 * .6, 0, 1)), by + (t - .5) * .34, .205 + .09 * np.exp(-((u - .45) / .28) ** 2 - ((t - .5) / .3) ** 2) + .035 * fbm(u * 9, t * 7, 1.3, 5, 8))); mesh('heap', v, f, linen('heap', '#efe9dc', .3)); tag('grass')
    cam((.62, -4.4, 1.05), (-.13, 2, 1.27), 42, 3.4, (-.2, 2.0, 1.3), 1.2)
LOOK['washing'] = dict(ev=1.3, warm=.015)


def canvas(name, col, thin, seams=(), hem=None):
    """Cotton tent cloth. Vertex colour carries cloth coordinates in metres; doubled cloth at the seams lets less light through."""
    def c(nt):
        s = nd(nt, 'SeparateXYZ', {0: attr(nt, 'col')}); k = 1.
        for a in seams: k = mth(nt, 'MULTIPLY', k, mth(nt, 'SUBTRACT', 1., mth(nt, 'MULTIPLY', mth(nt, 'LESS_THAN', mth(nt, 'ABSOLUTE', mth(nt, 'SUBTRACT', s.outputs[0], a)), .011), .50)))
        if hem: k = mth(nt, 'MULTIPLY', k, mth(nt, 'SUBTRACT', 1., mth(nt, 'MULTIPLY', mth(nt, 'GREATER_THAN', mth(nt, 'ABSOLUTE', s.outputs[1]), hem), .45)))
        k = mth(nt, 'MULTIPLY', k, mth(nt, 'ADD', .80, mth(nt, 'MULTIPLY', noise(nt, 5, 9, rough=.65), .4))); b = mixc(nt, ramp(nt, noise(nt, 2.4, 6), [(.4, 0.), (.7, .5)]), col, '#6a5c3a'); return mixc(nt, 1., b, nd(nt, 'CombineXYZ', {0: k, 1: k, 2: k}).outputs[0], 'MULTIPLY')
    return mat(name, c, .9, thin=thin, bmp=((600, .5, .0008), (60, .25, .003)), spec=.2)


def lantern(loc, power, s=1.):
    """Paraffin lantern: tank, globe, chimney, wire frame. The flame is the only thing on the slide that is burnt out."""
    tin = paint('tin', '#5c2a20', '#6c6660', .42, 30, .4); st = mat('wire', '#8a8880', .4, .9); gl = mat('globe', '#fff4e0', .06); q = gl.node_tree.nodes['Principled BSDF']; nt = gl.node_tree; q.inputs['Transmission Weight'].default_value = 1; over(gl, .93, nd(nt, 'BsdfTransparent').outputs[0]); L = A3(*loc)
    spin([(0, 0), (.070, .002), (.078, .012), (.078, .040), (.066, .056), (.038, .062), (.034, .085), (.044, .092), (.044, .100), (0, .100)], tin, loc); spin([(.034, .100), (.050, .125), (.056, .150), (.050, .180), (.036, .205), (.034, .212)], gl, loc); spin([(.036, .208), (.044, .214), (.044, .226), (.030, .240), (.034, .252), (.034, .262), (.016, .276), (0, .278)], tin, loc)
    for a in (0, PI): c = A3(math.cos(a), math.sin(a), 0); tube([L + c * .062 + A3(0, 0, .05), L + c * .086 + A3(0, 0, .10), L + c * .084 + A3(0, 0, .20), L + c * .040 + A3(0, 0, .232)], .0055, tin, 8, 24)
    q = np.linspace(0, PI, 24); tube(np.c_[L[0] + .082 * np.cos(q), L[1] - .05 * np.sin(q), L[2] + .19 + .10 * np.sin(q)], .0018, st, 6)
    ball(L + A3(0, 0, .138), .0085, mat('flame', '#ffffff', emit=('#ffc070', 90)), (1, 1, 2.2)); lamp('POINT', L + A3(0, 0, .150), power, '#ffb768', .014)


def tent():
    """Friday. The boots are outside, the light is on, and whoever it was is asleep or gone to look at the lake."""
    k = .55; dusk([(0, (1.05 * k, .74 * k, .47 * k)), (.035, (.86 * k, .68 * k, .52 * k)), (.10, (.50 * k, .50 * k, .53 * k)), (.24, (.22 * k, .285 * k, .39 * k)), (.55, (.085 * k, .135 * k, .24 * k)), (1, (.05 * k, .085 * k, .17 * k))], (.60, .33, .12), Vector((-.36, 1, .02)).normalized(), 14)
    zf = lambda x, y: .06 * fbm(x, y, .7, 3, 8) * smooth(0, 2, np.hypot(x, y - 2.2)) + .02 * np.maximum(y - 6, 0); v, f = grid(200, 200, lambda u, t: ((u - .5) * 70, -6 + t * 80, zf((u - .5) * 70, -6 + t * 80))); hz = (.0035,); hz2 = (.0020, .03, .97, (.50, .56, .68)); mesh('ground', v, f, haze(mat('soil', '#2e3a18', 1, var=('#3e4422', 1.6), spec=.1), *hz2)); W, H, Y0, D = 1.10, 1.36, 1.0, 2.35
    meadow(-6, 6, -3.3, 9, 52000, zf, .15, ('#4a6424', '#66782e', '#3a5220'), .2, 2, lambda x, y: (np.abs(x) < W + .02) & (y > Y0 - .02) & (y < Y0 + D), .018, 6, 1.3, trod=lambda x, y: 1 - .62 * np.exp(-((x + .1) / .75) ** 2 - ((y - .35) / .62) ** 2)); meadow(-24, 24, 7, 30, 12000, zf, .32, ('#4a6424', '#66782e', '#3a5220'), .35, 3, None, 0, 7, 1.2, name='back', hz=hz2)
    # fly: one piece of cloth over a ridge, held at two pole tips and ten pegs, everything between is up to tension
    v, f = grid(84, 150, lambda u, t: ((2 * t - 1) * W, Y0 + u * D, .045 + (H - .045) * (1 - np.abs(2 * t - 1)))); u, t = [q.ravel() for q in np.meshgrid(np.linspace(0, 1, 84), np.linspace(0, 1, 150))]; sl = (2 * t - 1) * math.hypot(W, H); co = np.stack([u * D, sl, 0 * u], 1); pin = np.zeros(len(v), bool)
    for q in (0, .25, .5, .75, 1): pin |= (np.abs(u - q) < .010) & (np.abs(np.abs(2 * t - 1) - 1) < .008)
    pin |= (np.abs(2 * t - 1) < .012) & ((u < .008) | (u > .992)); cv = canvas('fly', '#a08a56', .66, (.78, 1.57, .02, D - .02), math.hypot(W, H) - .03); fly = mesh('fly', v, f, cv, col=co); v[:, 0] *= 1.0
    flaps = []
    for s, tie in ((-1, .30), (1, .10)):
        nu, nt_ = 64, 80; g = lambda u, t: (s * (W * (1 - t)) * (1 - u * (1 - tie) * .62) , Y0 - .012 - .045 * np.sin(u * 26) * (1 - t * .8) * np.clip(u * 4, 0, 1), .05 + (H - .06) * t); v, f = grid(nu, nt_, g); u, t = [q.ravel() for q in np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nt_))]; o = mesh('flap', v, f, canvas('flap%d' % s, '#a08a56', .62, (.02,)), col=np.stack([u * W * (1 - t), 0 * u, 0 * u], 1)); p = (u < .01) | (t > .985)
        if s > 0: p |= (u > .985) & (np.abs(t - .42) < .02); v[(u > .985) & (np.abs(t - .42) < .02)] += A3(.20, -.01, 0); o.data.vertices.foreach_set('co', v.astype('f').ravel())
        flaps.append((o, p))
    v, f = grid(40, 40, lambda u, t: ((2 * u - 1) * W * (1 - t), Y0 + D + .01 - .06 * np.sin(PI * t) * np.sin(PI * u), .03 + (H - .04) * t)); mesh('back', v, f, canvas('backwall', '#a08a56', .6, ()), col=np.stack([v[:, 0], 0 * v[:, 0], 0 * v[:, 0]], 1)); drape([(fly, pin)], 'fly', 40, stiff=60, bend=2.5, mass=.35, shrink=.022, gravity=1.); drape(flaps, 'flaps', 55, stiff=25, bend=.8, mass=.3)
    wd = wood('pole', '#9a7c54', '#54402a', 2, 1.4, .6); rope = mat('guy', '#cfc4a4', .9); pegw = wood('pegw', '#a08660', '#5a462e', 2, 5, .8); brass = mat('eyelet', '#a08850', .35, 1)
    for y in (Y0 - .005, Y0 + D + .005): tube([(0, y, -.05), (0, y, H - .01), (0, y, H + .085)], [.0145, .0145, .009], wd, 14)
    def peg(x, y, dx, dy): z = float(zf(np.array(x), np.array(y))); tube([(x + dx * .05, y + dy * .05, z + .075), (x - dx * .05, y - dy * .05, z - .08)], [.0085, .006], pegw, 8); return A3(x + dx * .03, y + dy * .03, z + .045)
    for (y, x, yy) in ((Y0, .34, -.62), (Y0, -.52, -.55), (Y0 + D, .4, Y0 + D + 1.6), (Y0 + D, -.4, Y0 + D + 1.6)): e = peg(x, yy, x * .3, -.5 if yy < 1 else .5); a = A3(0, y, H + .035); q = np.linspace(0, 1, 16)[:, None]; tube(a * (1 - q) + e * q - A3(0, 0, .035) * np.sin(q * PI), .0026, rope, 6); m = a * .42 + e * .58; tube([m + (e - a) * .015, m - (e - a) * .015], .0065, wd, 8)
    for s in (-1, 1):
        for q in (0, .25, .5, .75, 1): e = peg(s * (W + .10), Y0 + q * D, s * .8, 0); a = A3(s * W, Y0 + q * D, .047); tube([a, (a + e) / 2 - A3(0, 0, .004), e], .0028, rope, 6)
    # inside
    gs = mat('groundsheet', '#4c5a48', .6, bmp=((8, .5, .02), (200, .3, .001))); v, f = grid(60, 80, lambda u, t: ((u - .5) * 2.06, Y0 + .02 + t * (D - .04), .018 + .006 * fbm(u * 9, t * 9, 1.2, 4, 2))); mesh('floor', v, f, gs)
    bag = lambda x0, w, c1, c2, sd: (lambda v, f: mesh('bag', v, f, mat('bag%d' % sd, attrib='col', rough=.75, sheen=.3, bmp=((40, .3, .004),)), col=np.where((np.abs(((v[:, 0] - x0) / w)) < .32)[:, None], C(c1), C(c2))))(*grid(90, 140, lambda u, t: (x0 + (u - .5) * w, Y0 + .30 + t * 1.9, .03 + (.105 + .025 * fbm(u * 3, t * 7, 1.3, 4, sd)) * np.sin(np.clip(u, .01, .99) * PI) ** .45 * (.62 + .38 * np.abs(np.sin(t * 21 + .8 * np.sin(u * 5 + sd)))) * np.sin(np.clip(t * 1.0 + .015, 0, 1) * PI) ** .16)))
    bag(-.46, .66, '#3a5a78', '#2c4660', 3); bag(.40, .62, '#66624a', '#4e4c3a', 5); v, f = grid(40, 30, lambda u, t: (-.46 + (u - .5) * .42, 2.98 + (t - .5) * .30, .13 + .09 * (np.sin(np.clip(u, .01, .99) * PI) * np.sin(np.clip(t, .01, .99) * PI)) ** .4 + .01 * fbm(u * 6, t * 6, 1, 3, 3))); mesh('pillow', v, f, mat('ticking', '#d8ccb0', .9, bmp=((30, .4, .006),)))
    tube([(.045, 1.10, .985), (.045, 1.10, 1.24)], .0022, rope, 6); lantern((.045, 1.10, .695), 26); bk = mat('page', '#e8dcc0', .9); cvb = mat('cloth', '#7a3a2c', .8, bmp=((300, .4, .001),))
    for s in (-1, 1): box((-.40 + s * .052, 1.52, .19), (.108, .165, .004), cvb, .001, (0, s * .42, .3)); box((-.40 + s * .050, 1.52, .184), (.098, .155, .007), bk, .001, (0, s * .42, .3))
    # outside
    lt = mat('boot', '#4a2e1c', .55, bmp=((50, .4, .004), (420, .3, .0006)), var=('#24160e', 12)); inn = mat('inside', '#140d09', .95); so = mat('sole', '#1c1410', .8); lace = mat('lace', '#b8a47c', .9)
    for x, y, t, tilt in ((-.40, .33, .7, (0, .05)), (-.20, .20, .25, (0, 1.42))): place(shoe(lt, inn, so, .30, .15, .053, lace), (x, y, float(zf(np.array(x), np.array(y))) + .025 + .05 * (tilt[1] > 1)), t + PI, tilt)
    en = paint('mug', '#dcd8cc', '#2a2422', .30, 40, .25); x, y = .60, .30; z = float(zf(np.array(x), np.array(y))) + .02; spin([(0, .003), (.036, .003), (.040, .008), (.041, .078), (.043, .081), (.040, .080), (.038, .010), (0, .009)], en, (x, y, z)); q = np.linspace(-1.2, 1.2, 14); tube(np.c_[x + .036 + .030 * np.cos(q), 0 * q + y, z + .042 + .026 * np.sin(q)], .0035, en, 8)
    # the wood behind it, and the far side of the valley
    K = forest(6, (8, 15), hz=hz2, seed=9); r = np.random.default_rng(17); X = np.r_[r.uniform(-24, -6.5, 24), r.uniform(1.2, 26, 40)]; Y = np.where(X > 0, 10.5 + 13 * r.random(64) ** .8 - .12 * X, 12 + 16 * r.random(64)); scatter('wood', np.c_[X, Y, zf(X, Y) - .1], np.c_[r.normal(0, .03, (64, 2)), r.uniform(0, TAU, 64)], r.uniform(.42, .95, 64), K); scatter('small', [(-3.9, 17, .2), (-1.1, 24, .3), (-5.4, 13.5, .1)], [(0, 0, 1), (.03, 0, 2), (0, .04, 3)], [.42, .55, .5], K, [1, 0, 2])
    H1, H2 = (.0022, .03, .97, (.72, .72, .8)), (.0028, .03, .97, (.9, .9, .92)); hills(fartrees(H1, 7), 70, 90, 14, 420, 33, 2600, H1, .4, sc=.02); hills(fartrees(H2, 8), 330, 200, 60, 900, 34, 2600, H2, 0, sc=.008)
    cam((-1.42, -3.35, .92), (.06, 2, 1.10), 37, 2.8, (-.2, .9, .6), 1)
LOOK['tent'] = dict(ev=-.40, warm=-.01, sat=1.14)


def picnic():
    """Straight down at lunch somebody has just walked away from."""
    sky(52, 140, .075, 1., 6.2, '#fff0d8', .53, tint=(1.22, 1.02, .78)); sunv = sundir(52, 140); zg = lambda x, y: .012 * fbm(x, y, 5, 3, 4)
    v, f = grid(90, 80, lambda u, t: ((u - .5) * 4, (t - .5) * 3.4, zg((u - .5) * 4, (t - .5) * 3.4) - .012)); gd = mesh('g', v, f, mat('soil', '#3a3a1c', 1, var=('#5a5230', 9))); th = .22; c, s = math.cos(th), math.sin(th); bw, bh = 1.86, 1.44; bx, by = .15, .20
    inb = lambda x, y, e=0.: (np.abs((x - bx) * c + (y - by) * s) < bw / 2 - e) & (np.abs(-(x - bx) * s + (y - by) * c) < bh / 2 - e)
    meadow(-1.6, 1.6, -1.2, 1.2, 9000, zg, .085, ('#4c7024', '#6d8a34', '#3a5c1c'), .16, 1, lambda x, y: inb(x, y, .012), .03, 8, 1., name='lawn'); r = np.random.default_rng(6)
    # the cloth: folded in eight all winter, so it still remembers the squares
    n, m = 260, 200; v, f = grid(n, m, lambda u, t: ((u - .5) * bw, (t - .5) * bh, 0 * u)); X, Y = v[:, 0].copy(), v[:, 1].copy(); cr = lambda a, w: np.exp(-(a / w) ** 2); z = .030 + .011 * fbm(X, Y, 4.2, 4, 3) + .012 * (cr(X, .012) - cr(X - .465, .012) + cr(X + .465, .012) * .8 + cr(Y, .012) - cr(Y - .36, .012) * .7) + .030 * np.clip(fbm(X + .4 * Y, Y - .3 * X, 6, 2, 9), 0, 2) ** 2 + .05 * np.exp(-((X * .5 + Y * .87 + .47 + .04 * np.sin(X * 6)) / .022) ** 2) + .045 * np.exp(-((X * .94 - Y * .34 - .36) / .02) ** 2) * smooth(.3, -.2, Y)
    v[:, 0] = (X * .972) * c - Y * .98 * s + bx; v[:, 1] = X * .972 * s + Y * .98 * c + by; v[:, 2] = z + .02
    def ging(nt):
        q = nd(nt, 'SeparateXYZ', {0: attr(nt, 'col')}); a, b = q.outputs[0], q.outputs[1]; wob = mth(nt, 'MULTIPLY', noise(nt, 120, 3), .0012); st = lambda k: mth(nt, 'LESS_THAN', mth(nt, 'FRACT', mth(nt, 'DIVIDE', mth(nt, 'ADD', k, wob), .116)), .5); tw = mth(nt, 'LESS_THAN', mth(nt, 'FRACT', mth(nt, 'DIVIDE', mth(nt, 'ADD', a, b), .0034)), .5); fac = mth(nt, 'ADD', mth(nt, 'MULTIPLY', st(a), tw), mth(nt, 'MULTIPLY', st(b), mth(nt, 'SUBTRACT', 1., tw)))
        w1 = nd(nt, 'TexNoise', {'Vector': nd(nt, 'CombineXYZ', {0: mth(nt, 'MULTIPLY', a, 620.), 1: mth(nt, 'MULTIPLY', b, 9.)}).outputs[0], 'Scale': 1., 'Detail': 3.}).outputs[0]; w2 = nd(nt, 'TexNoise', {'Vector': nd(nt, 'CombineXYZ', {0: mth(nt, 'MULTIPLY', a, 9.), 1: mth(nt, 'MULTIPLY', b, 620.)}).outputs[0], 'Scale': 1., 'Detail': 3.}).outputs[0]
        col = mixc(nt, fac, '#ece2cc', mixc(nt, ramp(nt, noise(nt, 3, 5), [(.35, 0.), (.7, 1.)]), '#a3211c', '#b8382c')); k = mth(nt, 'ADD', .42, mth(nt, 'ADD', mth(nt, 'MULTIPLY', w1, .55), mth(nt, 'MULTIPLY', w2, .55))); col = mixc(nt, 1., col, nd(nt, 'CombineXYZ', {0: k, 1: k, 2: k}).outputs[0], 'MULTIPLY'); stain = ramp(nt, noise(nt, 5, 7), [(.62, 0.), (.72, .22)]); return mixc(nt, stain, col, '#7a5a34')
    def creases(m):  # ironed-in squares, and the small wrinkles that knees leave
        nt = m.node_tree; p = nt.nodes['Principled BSDF']; at = attr(nt, 'col'); q = nd(nt, 'SeparateXYZ', {0: at}); h = 0.
        for ax, ks in ((0, ((0, 1.), (.465, -.8), (-.465, .9))), (1, ((0, .9), (.36, -.8), (-.36, .7)))):
            for k, g in ks: d = mth(nt, 'DIVIDE', mth(nt, 'ADD', mth(nt, 'SUBTRACT', q.outputs[ax], k), mth(nt, 'MULTIPLY', noise(nt, 7, 2, vec=at), .006)), .0065); h = mth(nt, 'ADD', h, mth(nt, 'MULTIPLY', mth(nt, 'EXPONENT', mth(nt, 'MULTIPLY', mth(nt, 'MULTIPLY', d, d), -1.)), g))
        for sc, st, g, k in ((2.6, (1, .45, 1), 1.5, 9.), (6., (.5, 1, 1), .7, 6.)): n_ = mth(nt, 'MAXIMUM', mth(nt, 'SUBTRACT', 1., mth(nt, 'MULTIPLY', mth(nt, 'ABSOLUTE', mth(nt, 'SUBTRACT', noise(nt, sc, 3, st, at, .5, .8), .5)), k)), 0.); h = mth(nt, 'ADD', h, mth(nt, 'MULTIPLY', mth(nt, 'MULTIPLY', mth(nt, 'MULTIPLY', n_, n_), g), ramp(nt, noise(nt, 1.9, 2, (1, 1, 1), nd(nt, 'VectorMath', {0: at, 1: (sc, 4, 0)}, operation='ADD').outputs[0]), [(.42, 0.), (.62, 1.)])))
        nt.links.new(bump(nt, h, .85, .0042, p.inputs['Normal'].links[0].from_socket), p.inputs['Normal']); return m
    cl = mesh('cloth', v, f, creases(mat('gingham', ging, .95, thin=.10, sheen=.2, bmp=((900, .5, .0009), (70, .35, .003)), spec=.15)), col=np.stack([X, Y, 0 * X], 1)); bpy.context.view_layer.update(); drape([(cl, None)], 'cloth3', 14, solids=[gd], stiff=9, bend=.35, mass=.3); relax(cl, n, m, 5); s_ = cl.modifiers.new('s', 'SOLIDIFY'); s_.thickness = .0014; V = np.empty(len(v) * 3, 'f'); cl.data.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
    def zc(x, y, rad=.02): d = np.hypot(V[:, 0] - x, V[:, 1] - y); k = d < rad; return float(np.percentile(V[k, 2], 90) if k.any() else V[d.argmin(), 2])
    fr = np.nonzero((np.abs(np.abs(Y) - bh / 2) < 1e-4))[0]; fr = np.repeat(fr, 3); e = V[fr] + r.normal(0, .0015, (len(fr), 3)); out = np.stack([-s * np.sign(Y[fr]), c * np.sign(Y[fr]), 0 * Y[fr]], 1); q = np.linspace(0, 1, 5); L = r.uniform(.016, .030, len(fr)); P = e[:, None] + (out + r.normal(0, .22, (len(fr), 3)) * A3(1, 1, .3))[:, None] * (L[:, None] * q)[..., None]; P[..., 2] = np.maximum(P[..., 2] - .012 * q, -.002); mesh('fringe', *tubes(P, .0008, 3), mat('fringe', '#e4d8c0', .95))
    stalks = r.integers(0, 12, 130); u = r.uniform(-.5, .5, 130); side = r.random(130) < .62; ex, ey = np.where(side, u * bw, -bw / 2 - .004), np.where(side, -bh / 2 - .006, u * bh); P = np.stack([ex * c - ey * s + bx, ex * s + ey * c + by, 0 * ex], 1); lean = np.where(side, th + PI / 2, th) + r.normal(0, .5, 130); scatter('over', P, np.c_[0 * u, 0 * u + r.uniform(.25, .7, 130), lean], r.uniform(.7, 1.25, 130), bpy.data.collections['lawn'], stalks)  # blades that lean in over the hem
    # enamel, chipped where it has been dropped
    def enamel(col, chips):
        def cc(nt):
            p = nd(nt, 'SeparateXYZ', {0: objco(nt)}); rad = mth(nt, 'SQRT', mth(nt, 'ADD', mth(nt, 'POWER', p.outputs[0], 2.), mth(nt, 'POWER', p.outputs[1], 2.))); rim = mth(nt, 'GREATER_THAN', mth(nt, 'ADD', rad, mth(nt, 'MULTIPLY', noise(nt, 30, 4), .0016)), .1262); a = mixc(nt, rim, col, '#1e2f62'); a = mixc(nt, ramp(nt, noise(nt, 130, 4, (1, .02, 1)), [(.74, 0.), (.80, .10)]), a, '#8a8678'); k = 0.
            for x, y, q in chips: d = mth(nt, 'ADD', mth(nt, 'SQRT', mth(nt, 'ADD', mth(nt, 'POWER', mth(nt, 'SUBTRACT', p.outputs[0], x), 2.), mth(nt, 'POWER', mth(nt, 'SUBTRACT', p.outputs[1], y), 2.))), mth(nt, 'MULTIPLY', mth(nt, 'SUBTRACT', noise(nt, 160, 5), .5), .010)); a = mixc(nt, mth(nt, 'LESS_THAN', d, q * 1.45), a, '#7a4424'); a = mixc(nt, mth(nt, 'LESS_THAN', d, q), a, '#17120f')
            return a
        return mat('enamel', cc, .13, bmp=((26, .10, .002),), spec=.6)
    pl = [(0, .0045), (.080, .0045), (.092, .007), (.108, .0165), (.124, .0215), (.1285, .0235), (.1292, .0222), (.124, .0188), (.108, .013), (.092, .002), (.080, 0), (0, 0)]; pr = curve(np.c_[np.array(pl), np.zeros(12)], 60)[:, :2]; pr[0, 0] = pr[-1, 0] = 0
    A_, B_ = (-.235, -.115), (.395, .075); za, zb = zc(*A_, .12) - .002, zc(*B_, .12) - .002
    for (qx, qy), z0 in ((A_, za), (B_, zb)): d = np.hypot(V[:, 0] - qx, V[:, 1] - qy); V[:, 2] = np.where(d < .14, np.minimum(V[:, 2], z0 - .0045 + .020 * smooth(.082, .135, d)), V[:, 2])  # the cloth gives under a plate
    cl.data.vertices.foreach_set('co', V.ravel()); cl.data.update(); spin(pr, enamel('#e9e5d8', ((-.118, .044, .0065), (.020, -.1245, .0042), (.090, .088, .0032))), (*A_, za), 160, (.02, -.012, .4)); spin(pr, enamel('#e9e5d8', ((.10, -.076, .007), (-.06, .02, .0015))), (*B_, zb), 160, (-.015, .01, 2.))
    # half a sandwich
    sl = lambda x, z, q=0.: smin(np.maximum(np.abs(x) - .050, np.abs(z) - .046) + .000, np.hypot(np.abs(x) - .034, z - .034) - .024, .012); rnd = lambda x, z: np.hypot(np.maximum(np.abs(x) - .036, 0), np.maximum(np.abs(z) - .034, 0)) - .014; body = lambda x, z: smin(rnd(x, z), np.hypot(np.abs(x) - .026, z - .038) - .024, .01)
    def bites(o, lst): return lambda x, z: np.maximum.reduce([body(x - o[0], z - o[1]), *[-(np.hypot(x - a, z - b) - q) - .0016 * np.sin(np.arctan2(z - b, x - a) * 17) for a, b, q in lst]])
    B1 = [(.052, .046, .020), (.030, .060, .019), (.060, .022, .017)]
    def bread(nt): return attr(nt, 'col')
    crumb = mat('crumb', attrib='col', rough=.95, bmp=((420, .9, .0022), (120, .8, .004)), sss=.05)
    def slice_(o, bt, loc, t, rot):
        fn = bites(o, bt); v, f = sdfcard(fn, -.075, .075, -.07, .08, .0016); d = body(v[:, 0] - o[0], v[:, 1] - o[1]); k = smooth(-.0045, -.0015, d)[:, None]; cc = np.array(C('#d8bc84')) * (1 - k) + np.array(C('#8a4a1c')) * k; cc = cc * (1 + .16 * vfbm(v[:, 0] * 300, v[:, 1] * 300, 3, 5))[:, None]; h = .0012 * vfbm(v[:, 0] * 260, v[:, 1] * 260, 3, 2) - .0025 * smooth(-.006, 0, d); o_ = mesh('slice', np.c_[v, h], f, crumb, loc=loc, col=cc); m_ = o_.modifiers.new('s', 'SOLIDIFY'); m_.thickness = t; m_.offset = -1; o_.rotation_euler = rot; return o_
    ax, ay = A_[0] + .028, A_[1] + .022; a0 = .55; slice_((0, 0), B1, (ax, ay, za + .0185), .013, (.01, .0, a0)); lt = mat('lettuce', attrib='col', rough=.35, thin=.4, bmp=((60, .5, .003),)); q = lambda u, t: ((.034 + .030 * t + .004 * np.sin(u * 60) * t) * np.cos(u * TAU), (.030 + .030 * t + .004 * np.sin(u * 47 + 1) * t) * np.sin(u * TAU), .0045 * np.sin(u * TAU * 11 + 3 * t) * t); v, f = grid(260, 10, q); ang = np.arctan2(v[:, 1], v[:, 0]); keep = ~((ang > .15) & (ang < 1.5)); f = f[keep[f].all(1)]; o = mesh('lettuce', v, f, lt, loc=(ax, ay, za + .0225), col=np.where((np.hypot(v[:, 0], v[:, 1]) > .05)[:, None], C('#5c8a2c'), C('#b4c878'))); o.rotation_euler.z = a0
    chz = mat('cheese', '#e6b23c', .38, sss=.12, bmp=((60, .15, .001),)); slab(lambda x, z: np.maximum.reduce([np.abs(x) - .047, np.abs(z) - .047, *[-(np.hypot(x - a, z - b) - q) for a, b, q in B1]]), (-.06, .06, -.06, .06), .003, chz, (ax - .004, ay - .006, za + .0215), .0030, (0, .02, a0 + .17), .0006); ham = mat('ham', '#c4685a', .32, sss=.15, var=('#d8948a', 60)); slab(lambda x, z: np.maximum.reduce([np.hypot(x / 1.1, z) - .049 - .002 * np.sin(np.arctan2(z, x) * 7), *[-(np.hypot(x - a, z - b) - q) for a, b, q in B1]]), (-.065, .065, -.06, .06), .003, ham, (ax + .003, ay - .002, za + .0250), .0024, (.01, 0, a0 - .1), .0006); slice_((.002, -.002), [(a + .003, b - .002, q + .001) for a, b, q in B1], (ax + .002, ay + .001, za + .0405), .013, (.03, -.035, a0 + .06))
    # knife across the rim, butter on it
    stl = mat('steel', '#c9c9c6', lambda nt: mth(nt, 'ADD', .10, mth(nt, 'MULTIPLY', noise(nt, 240, 3, (.03, 1, 1)), .22)), 1.); bl = lambda x, z: np.maximum(np.maximum(-x, x - .118), np.maximum(-z - .0095, z - .0095 + np.clip((x - .085) / .034, 0, 1) ** 2 * .017)); hd = lambda x, z: np.maximum(np.abs(x + .052) - .050, np.abs(z) - .0095 - .0016 * np.sin(x * 60)) - .001; kx, ky, ka = A_[0] - .100, A_[1] - .060, -.42; kr = (0, -.05, ka); kz = za + .0268
    slab(bl, (-.004, .124, -.012, .012), .002, stl, (kx, ky, kz), .0014, kr, .0005); hw = wood('handle', '#8a5630', '#3a2012', 0, 9, .42); slab(hd, (-.106, 0, -.013, .013), .002, hw, (kx, ky, kz - .0045), .010, kr, .0030)
    for q in (-.03, -.074): d = A3(math.cos(ka) * q, math.sin(ka) * q, .0062 + .05 * q); ball(A3(kx, ky, kz) + d, .0024, mat('rivet', '#b89a58', .3, 1), (1, 1, .35), seg=14)
    bt = mat('butter', '#f0d880', .35, sss=.2); v, f = grid(40, 14, lambda u, t: ((.066 + u * .040) * 1, (t - .5) * .012 * np.sin(np.clip(u, .02, .98) * PI) ** .4, .0016 + .0022 * np.sin(t * PI) * np.sin(u * PI) * (1 + .4 * fbm(u * 12, t * 3, 1, 3, 4)))); o = mesh('butter', v, f, bt, loc=(kx, ky, kz)); o.rotation_euler = kr
    # flask, its cup beside it still with tea in
    fx, fy, fa = -.29, .275, .27; fz = zc(fx, fy, .1) + .040; ptn = paint('flask', '#2f5646', '#a8a69c', .365, 16, .30, '#1c3a30'); alu = mat('alu', '#b9b8b2', lambda nt: mth(nt, 'ADD', .22, mth(nt, 'MULTIPLY', noise(nt, 60, 6), .25)), 1., bmp=((200, .12, .0006),)); rt = (0, PI / 2, fa)
    o = spin([(0, -.150), (.034, -.150), (.040, -.146), (.0415, -.138), (.0415, -.128)], alu, (fx, fy, fz), 96, rt); dent = lambda q: -.035 * np.exp(-((q - 3.4) / .22) ** 2); spin([(.0412, -.130), (.0420, -.128), (.0420, .0), (.0420, .118), (.0412, .120)], ptn, (fx, fy, fz), 128, rt); spin([(.0414, .118), (.0424, .121), (.0424, .126), (.040, .134), (.033, .148), (.0275, .153), (.0275, .158), (.0262, .159), (.0262, .176), (.0278, .177), (.0278, .180), (.021, .182), (.0205, .180)], alu, (fx, fy, fz), 96, rt); spin([(0, .196), (.014, .197), (.0195, .194), (.0205, .186), (.0200, .176)], mat('cork', '#a87a4a', .9, bmp=((160, .8, .002),), var=('#6a4524', 90)), (fx, fy, fz), 40, rt)
    ux, uy = .030, .285; uz = zc(ux, uy, .04) - .001; spin([(0, .002), (.030, .002), (.034, .005), (.0405, .050), (.0425, .054), (.0415, .0555), (.0390, .052), (.0330, .008), (0, .006)], alu, (ux, uy, uz), 96); tea = mat('tea', '#3a1404', .03, spec=.6); spin([(0, .0300), (.0350, .0300), (.0362, .0308)], tea, (ux, uy, uz), 64); q = np.linspace(-1.25, 1.25, 16); tube(np.c_[ux + .036 * math.cos(.8) + .026 * np.cos(q) * math.cos(.8), uy + .036 * math.sin(.8) + .026 * np.cos(q) * math.sin(.8), uz + .031 + .018 * np.sin(q)], .0032, alu, 8)
    # straw hat: one long plait wound round and round
    hx, hy = -.625, .085; hz_ = zc(hx, hy, .15) + .004; hp = curve(np.array([(.0, .094, 0), (.045, .098, 0), (.075, .092, 0), (.088, .070, 0), (.092, .035, 0), (.098, .010, 0), (.115, .006, 0), (.150, .010, 0), (.185, .008, 0), (.200, .002, 0)]), 260); ln = np.r_[0, np.cumsum(np.hypot(*np.diff(hp[:, :2], axis=0).T))]; sg = 720; a = np.arange(sg) * TAU / sg; lp = ln[:, None] / .0088 + a / TAU; row = np.floor(lp); w = lp - row; fl = .0011 * np.sin(w * PI) ** .5 + .00055 * np.sin(a * 150 + (w - .5) * 5 * np.where(row % 2, 1, -1)) * np.sin(w * PI); ov = 1 + .10 * np.cos(2 * a); R_ = hp[:, :1] * ov * (1 + .012 * np.sin(3 * a + 1) * (hp[:, :1] > .11)); Z_ = hp[:, 1:2] + fl + .010 * np.sin(2 * a + .6) * np.clip((hp[:, :1] - .10) / .1, 0, 1) - .016 * np.exp(-(np.cos(a) * hp[:, :1] / .018) ** 2) * (hp[:, 1:2] > .085)
    vv = np.stack([R_ * np.cos(a), R_ * np.sin(a), Z_], -1).reshape(-1, 3); K_ = len(hp); i, j = np.meshgrid(np.arange(K_ - 1), np.arange(sg), indexing='ij'); i, j = i.ravel(), j.ravel(); ff = np.stack([i * sg + j, i * sg + (j + 1) % sg, (i + 1) * sg + (j + 1) % sg, (i + 1) * sg + j], 1); tone = (.80 + .28 * vfbm(row.ravel() * 3.7 + 9, np.repeat(a[None] * 26, K_, 0).ravel(), 2, 3) + .30 * (w.ravel() * (1 - w.ravel()) * 4) - .22)[:, None]; mesh('hat', vv, ff, mat('straw', attrib='col', rough=.55, thin=.15, spec=.4), loc=(hx, hy, hz_), col=np.array(C('#cba964')) * tone).rotation_euler = (.02, .03, .5); q = np.linspace(0, TAU, 90)
    rb = mat('ribbon', '#1f2a44', .5, sheen=.4, bmp=((300, .4, .0006), (30, .3, .002))); v, f = grid(120, 8, lambda u, t: ((.0965 - .003 * t + .0008 * np.sin(u * 30)) * (1 + .10 * np.cos(2 * u * TAU)) * np.cos(u * TAU), (.0965 - .003 * t) * (1 + .10 * np.cos(2 * u * TAU)) * np.sin(u * TAU), .012 + .024 * t)); mesh('band', v, f, rb, loc=(hx, hy, hz_)).rotation_euler = (.02, .03, .5)
    for k, (dx, dy) in enumerate(((.05, -.045), (.075, -.015))): v, f = grid(30, 6, lambda u, t: (.095 + dx * u * 1.6, -.02 + dy * u * 1.6 + (t - .5) * .020, .014 + .012 * np.sin(u * 5 + k) * (1 - u))); mesh('tail', v, f, rb, loc=(hx, hy, hz_)).rotation_euler.z = .5 - .3
    # peaches
    def peachc(nt):
        p = nd(nt, 'SeparateXYZ', {0: objco(nt)}); k = mth(nt, 'ADD', mth(nt, 'MULTIPLY', p.outputs[0], 13.), mth(nt, 'ADD', mth(nt, 'MULTIPLY', noise(nt, 26, 8), 1.1), mth(nt, 'MULTIPLY', nd(nt, 'ObjectInfo').outputs['Random'], .45))); a = ramp(nt, k, [(.25, '#e0a648'), (.52, '#d47a3a'), (.80, '#a8342a'), (1., '#7a1c22')]); return mixc(nt, ramp(nt, noise(nt, 220, 3), [(.62, 0.), (.7, .35)]), a, '#e8b868')
    pm = mat('peach', peachc, .62, sheen=.9, sss=.12, spec=.25, bmp=((500, .2, .0005),)); stm = wood('stem', '#6a4a2c', '#2c1c10', 2, 9, .9); fz_ = mat('fuzz', '#f4dcc0', .8, thin=.5)
    for x, y, s0, a, tl in ((-.030, .095, 1., 2.6, (.25, -.15)), (B_[0] + .02, B_[1] + .025, 1.04, .6, (-.2, .1)), (.640, .325, .98, 4.2, (.1, .3)), (.715, .265, 1.05, 1.5, (-.1, .2))):
        def pf(u, t): q = u * TAU; ph = t * PI; cl_ = np.exp(-(np.angle(np.exp(1j * q)) / .16) ** 2) * np.sin(ph) ** .5; r0 = .0345 * (1 - .085 * cl_ - .30 * np.exp(-((PI - ph) / .22) ** 2) + .015 * np.sin(q * 2 + 1)); return r0 * np.sin(ph) * np.cos(q), r0 * np.sin(ph) * np.sin(q), -r0 * .95 * np.cos(ph)
        z = (zb + .0045 if abs(x - B_[0]) < .1 else zc(x, y, .02)) + .0325 * s0; v, f = grid(80, 48, pf); o = mesh('peach', v, f, pm, loc=(x, y, z)); o.scale = (s0,) * 3; o.rotation_euler = (*tl, a); k = r.integers(0, len(v), 9000); nn = unit(v[k]); b = v[k]; sdv = unit(np.cross(nn, r.normal(0, 1, (9000, 3)))) * .00006; h_ = mesh('fuzz', np.stack([b - sdv, b + sdv, b + (nn + r.normal(0, .35, (9000, 3))) * .0011], 1).reshape(-1, 3), np.arange(27000).reshape(-1, 3), fz_, False, (x, y, z)); h_.scale = o.scale; h_.rotation_euler = o.rotation_euler
        t_ = tube([(0, 0, .021), (.0006, 0, .026), (.0025, .001, .031)], [.0022, .0017, .0021], stm, 8, 8, (x, y, z)); t_.rotation_euler = o.rotation_euler
    lf = leafmat('peachleaf'); v, f = leaves(A3([-.030, .095, .0], [.64, .325, 0]) + A3(0, 0, .066) + A3([0, 0, zc(-.03, .095)], [0, 0, zc(.64, .325)]) - A3(0, 0, .004), A3([.8, .5, .05], [-.6, .7, .1]), A3([0, 0, 1.], [0, .2, 1.]), A3(.075, .068), A3(.021, .019), .3, .4); mesh('pl', v, f, lf, col=np.tile(C('#5a7c2a'), (len(v), 1)))
    # board with the rest of the loaf
    bxx, byy, ba = .235, -.27, .42; bz = zc(bxx, byy, .13) + .008; wd = wood('board', '#b48a58', '#7a5530', 0, 2.2, .6); box((bxx, byy, bz), (.34, .19, .017), wd, .006, (0, 0, ba)); lo = mat('crust', attrib='col', rough=.68, bmp=((46, .5, .006), (300, .4, .001)))
    def loaf(u, t): e = np.sin(np.clip(u, .004, .85) * PI) ** .42 ; q = t * PI; return (u - .5) * .27, .053 * e * np.cos(q) * (1 + .03 * np.sin(u * 14)), .060 * e * np.sin(q) ** .8 + .003 * fbm(u * 9, t * 6, 1.5, 4, 3)
    v, f = grid(190, 70, loaf); u, t = [q.ravel() for q in np.meshgrid(np.linspace(0, 1, 190), np.linspace(0, 1, 70))]; cut = sum(np.exp(-(((u - q) * 1.0 + (t - .5) * .16) / .016) ** 2) for q in (.18, .36, .54, .72)) * np.sin(t * PI) ** 2; v[:, 2] -= .008 * cut * (1 - .6 * cut); cc = np.array(C('#a8682c')) * (1 - .45 * smooth(.35, 1, fbm(u * 8, t * 6, 1.6, 4, 8) * .5 + .5))[:, None]; cc = cc * (1 - np.clip(cut, 0, 1))[:, None] + np.array(C('#d2a058')) * np.clip(cut, 0, 1)[:, None]; flr = np.clip(vfbm(v[:, 0] * 260, v[:, 1] * 260, 3, 4) - .05, 0, 1)[:, None] * .4; cc = cc * (1 - flr) + np.array(C('#d8b888')) * flr; v[:, 0] = np.minimum(v[:, 0], .094); o = mesh('loaf', v, f, lo, loc=(bxx - .02 * math.cos(ba), byy - .02 * math.sin(ba), bz + .0085), col=cc); o.rotation_euler.z = ba
    v, f = sdfcard(lambda x, z: np.maximum(np.hypot(x / .052, z / .056) - 1, -z / .05) * .05, -.06, .06, -.005, .065, .0018); d = np.hypot(v[:, 0] / .052, v[:, 1] / .056); cc = np.where((d > .93)[:, None], C('#8a4a1c'), np.array(C('#ecd8a8')) * (1 + .15 * vfbm(v[:, 0] * 300, v[:, 1] * 300, 3, 5))[:, None]); w3 = A3(math.cos(ba), math.sin(ba)) * .0755; o = mesh('cutface', np.c_[0 * v[:, 0], v], f, crumb, loc=(bxx + w3[0], byy + w3[1], bz + .009), col=cc); o.rotation_euler.z = ba
    v, f = sdfcard(lambda x, z: np.maximum(np.hypot(x / .052, z / .056) - 1, -z / .05) * .05, -.06, .06, -.005, .065, .0018); w3 = A3(math.cos(ba), math.sin(ba)) * .112; o = mesh('cutslice', np.c_[v[:, 0], v[:, 1] - .02, 0 * v[:, 0]], f, crumb, loc=(bxx + w3[0] + .01, byy + w3[1], bz + .021), col=cc); s_ = o.modifiers.new('s', 'SOLIDIFY'); s_.thickness = .012; o.rotation_euler = (.0, .06, ba + 1.3)
    # crumbs: bread breaks into flakes and dust, never into cubes
    cs = []
    for i in range(6): v, f = grid(9, 7, lambda u, t: (np.cos(u * TAU) * np.sin(t * PI), np.sin(u * TAU) * np.sin(t * PI) * .8, np.cos(t * PI) * .55)); v = v * (1 + .55 * vfbm(v[:, 0] * 2 + i * 7, v[:, 1] * 2 + v[:, 2] * 3, 3, i))[:, None]; cs.append(mesh('c', v, f, mat('crumb%d' % i, ('#d8b070', '#a8682c', '#ead09a')[i % 3], .95), i < 3))
    ck = kit('crumbs', cs); n = 420; w = r.integers(0, 3, n); P = np.where((w == 0)[:, None], np.c_[r.normal(A_[0] + .03, .075, n), r.normal(A_[1], .065, n)], np.where((w == 1)[:, None], np.c_[r.normal(bxx + .06, .10, n), r.normal(byy + .02, .06, n)], np.c_[r.normal(-.02, .13, n), r.normal(-.19, .07, n)])); s0 = np.exp(r.normal(-6.75, .55, n)); onp = np.hypot(P[:, 0] - A_[0], P[:, 1] - A_[1]) < .085; Z = np.array([za + .005 if o else zc(x, y, .006) for (x, y), o in zip(P, onp)]); scatter('crumbS', np.c_[P, Z + s0 * .4], r.uniform(0, 6, (n, 3)), s0, ck)
    # book, face down so as not to lose the page
    kx, ky, ka = .575, -.265, -.42; kz = zc(kx, ky, .1); cb = mat('bookcloth', '#2c4a54', .75, bmp=((420, .5, .0006),), var=('#4a6468', 9)); pg = mat('pages', '#e2d4b2', .9)
    for sd in (-1, 1):
        for w, h, z, t, mm in ((.122, .186, .0135, .0028, cb), (.114, .176, .0075, .011, pg)): v, f = grid(24, 4, lambda u, q: (sd * (u * w), (q - .5) * h, z + .0125 * np.sin(np.clip(u * 1.15, 0, 1) * PI) ** .8 * (1 - .4 * u) + .006 * (1 - u))); o = mesh('cover', v, f, mm, loc=(kx, ky, kz)); o.rotation_euler.z = ka; m_ = o.modifiers.new('s', 'SOLIDIFY'); m_.thickness = t; m_.offset = 0
    gd_ = mat('gilt', '#b8954c', .35, .9)
    for w, h, dx, dy in ((.07, .0016, 0, .052), (.07, .0016, 0, .046), (.05, .006, 0, .028), (.034, .0035, 0, .014), (.018, .0025, 0, -.055)): v, f = grid(20, 2, lambda u, q: (.064 + dx + (u - .5) * w, dy + (q - .5) * h, .0155 + .0125 * np.sin(np.clip((.064 + (u - .5) * w) / .122 * 1.15, 0, 1) * PI) ** .8 * (1 - .4 * (.064 + (u - .5) * w) / .122) + .006 * (1 - (.064 + (u - .5) * w) / .122))); o = mesh('gilt', v, f, gd_, loc=(kx, ky, kz)); o.rotation_euler.z = ka
    # the find: a wasp on the peach, ants already at the crumbs
    blk = mat('chitin', '#120c08', .25); yel = mat('yellow', '#e0a818', .3); wing = mat('wing', '#c8b890', .2); over(wing, .62, nd(wing.node_tree, 'BsdfTransparent').outputs[0])
    def insect(loc, L, turn, tilt=(0, 0), wasp=True):
        ps = [ball((0, 0, .30), .16, blk, (1.25, 1, .9), seg=16), ball((.30, 0, .29), .125, blk, (.8, 1.1, .9), seg=16)]
        for i in range(5): ps.append(ball((-.30 - i * .125, 0, .29 - .018 * i), (.13, .185, .175, .135, .075)[i], yel if wasp and i % 2 else blk, (.62, 1, .9), seg=16))
        for s in (-1, 1):
            for i, a in enumerate((.9, .1, -.75)): d = A3(math.sin(a), s * math.cos(a), 0); ps.append(tube([A3(.06 * (1 - i), s * .1, .26), A3(.06 * (1 - i), s * .1, .40) + d * .28, d * .62 + A3(0, 0, .02)], .020, yel if wasp else blk, 5))
            ps.append(tube([A3(.38, s * .05, .32), A3(.52, s * .14, .42), A3(.66, s * .20, .34)], .013, blk, 5))
            if wasp: v, f = leaves(A3([0, s * .10, .42]), A3([-1, s * .34, .06]), A3([0, 0, 1.]), .85, .24, .02, .05); ps.append(mesh('w', v, f, wing))
        place(ps, loc, turn, tilt, L)
    insect((-.040, .082, zc(-.03, .095) + .0605), .0125, 2.2, (.35, -.2)); [insect((x, y, zc(x, y, .004) + .0003), .0062, a, (0, 0), False) for x, y, a in ((-.045, -.205, .4), (.015, -.245, 2.8), (-.085, -.27, 1.2))]
    # the tree overhead is never in the picture, only its light
    lm = leafmat('canopy', thin=.35); sb = mat('stem', '#5a4a34'); S = kit('canopy', [sprig(r, 13, .32, .082, ratio=.74).obj('s', lm, sb) for _ in range(6)]); n = 4200; h = r.uniform(3.4, 6.6, n); x, y = r.uniform(-1.9, 1.9, n), r.uniform(-1.7, 1.7, n); d = vfbm(x * 1.15 + 3, y * 1.15 + h * .35, 4, 11); k = d > .10 + .20 * smooth(.75, .1, np.hypot(x + .24, y + .03)) - .10 * smooth(.6, 1.2, np.abs(x)); x, y, h = x[k], y[k], h[k]; P = np.stack([x, y, 0 * x], 1) + np.array(sunv)[None] * (h / sunv.z)[:, None]; o = scatter('leavesS', P, np.c_[r.normal(0, .5, (len(x), 2)), r.uniform(0, TAU, len(x))], r.uniform(.7, 1.3, len(x)), S); o.visible_camera = False
    cam((-.02, -.10, 1.98), (-.015, .0, 0), 44, 5.6, (-.1, -.05, .04), 6)
LOOK['picnic'] = dict(ev=.45, warm=.03)


def geranium(r, m, sb, red):
    """Pelargonium: round scalloped leaves with a dark horseshoe, two heads of flowers, one of them going over."""
    g = Geo(); base = A3(0, 0, 0)
    stems = [curve([(0, 0, 0), (.012 * math.cos(a) * 1, .012 * math.sin(a), .06), (.05 * k * math.cos(a), .04 * k * math.sin(a), h)], 14) for a, k, h in ((.3, 1.2, .15), (2.3, 1.3, .13), (4.1, .7, .19), (5.4, 1.5, .10))]
    for s in stems: g.add(*tubes(s[None], np.linspace(.0050, .0032, 14), 7), C('#6a7444'), 1)
    for i in range(34):
        s = stems[i % 4]; b = s[r.integers(5, 14)]; a = r.uniform(0, TAU); l = r.uniform(.035, .085); tipz = b + A3(math.cos(a) * l, math.sin(a) * l * .75, l * r.uniform(.05, .75)); pet = curve([b, (b + tipz) / 2 + A3(0, 0, .012), tipz], 9); g.add(*tubes(pet[None], .0013, 5), C('#7a8a4a'), 1); R0 = r.uniform(.022, .040); n = unit(A3(math.cos(a) * .55, math.sin(a) * .55 - .25, .75) + r.normal(0, .22, 3)); x = unit(np.cross(n, A3(0, 0, 1)) + 1e-3); y = np.cross(n, x); ph = r.uniform(0, TAU)
        v, f = grid(57, 7, lambda u, t: (u * TAU, t, 0 * u)); q, t = v[:, 0], v[:, 1]; rr = R0 * t * (1 + .055 * np.cos(q * 8) * t ** 3 + .018 * np.cos(q * 24) * t ** 6) * (1 - .55 * np.exp(-((np.abs(q - PI)) / .20) ** 2) * t); hgt = R0 * (.16 * t ** 2 * np.cos(q * 8 + 1) * .35 + .22 * t - .20 * t ** 3 + .05 * np.sin(q * 2 + ph) * t); p = tipz + (np.cos(q + ph) * rr)[:, None] * x + (np.sin(q + ph) * rr)[:, None] * y + hgt[:, None] * n; ring = np.exp(-((t - .56) / .13) ** 2); c = np.array(C('#5d8432')) * r.uniform(.8, 1.2) * (1 - .55 * ring)[:, None] + np.array(C('#4a2a1c')) * (.35 * ring)[:, None]; c = c if i % 11 else np.array(C('#a8963c')) * (1 - .3 * ring)[:, None]; g.add(p, f, c)
    for s, h, n in ((stems[2], .115, 24), (stems[0], .085, 15)):
        top_ = s[-1] + A3(.012, -.012, h); st = curve([s[-3], (s[-1] + top_) / 2 + A3(.008, 0, 0), top_], 12); g.add(*tubes(st[None], .0019, 6), C('#7a8448'), 1)
        for _ in range(n):
            d = unit(r.normal(0, 1, 3) + A3(0, -.15, .35)); c = top_ + d * r.uniform(.018, .027); g.add(*tubes(np.stack([top_, c])[None], .0007, 4), C('#8a6a4a'), 1); x = unit(np.cross(d, r.normal(0, 1, 3))); y = np.cross(d, x); k = np.arange(5) * TAU / 5; dd = x * np.cos(k)[:, None] + y * np.sin(k)[:, None] + d * .28; g.add(*leaves(np.repeat(c[None], 5, 0), dd, np.repeat(d[None], 5, 0), .0125 * r.uniform(.8, 1.1), .0095, -.12, .1), np.array(C('#c8281e')) * r.uniform(.75, 1.2), 2)
    return g.obj('geranium', m, sb, red)


def coat(name, base, out, flow, ln, dark, m, r, clump, droop=.16):
    """Fur: ticked grey-brown hairs lying along `flow`, a fifth of them long guard hairs. `dark` says how black the pattern is at a point."""
    n = len(base); S = 7; t = np.linspace(0, 1, S)[None, :, None]; guard = r.random(n) < .2; ln = ln * r.uniform(.65, 1.15, n) * np.where(guard, 1.5, 1.); lift = np.where(guard, .75, .5) + r.normal(0, .12, n)
    d0 = unit(out * lift[:, None] + flow * .8 + clump + r.normal(0, .10, (n, 3))); d1 = unit(d0 * .6 + flow * .7 - A3(0, 0, droop) + clump * .6); P = base[:, None] + (d0[:, None] * t * (1 - .5 * t) + d1[:, None] * t * t * .5) * ln[:, None, None]
    k = (np.clip(dark(P), 0, 1) * r.uniform(.78, 1., (n, 1)))[..., None]; light = np.array(C('#a89c8c')) * (1 - .2 * t) + np.array(C('#e0d6c6')) * np.exp(-((t - .62) / .16) ** 2) * .5; c = (light * .9 + np.array(C('#5c5248')) * (1 - t) ** 2 * .4) * (1 - k) + np.array(C('#191512')) * (1 + .7 * (1 - t)) * k; c = c * r.uniform(.75, 1.25, (n, 1, 1)); c = np.where(guard[:, None, None] & (r.random((n, 1, 1)) < .2), np.array(C('#d2c8b8')) * .9, c)
    h = bpy.data.hair_curves.new(name); h.add_curves([S] * n); h.attributes['position'].data.foreach_set('vector', P.astype('f').ravel()); a = h.attributes['radius'] if 'radius' in h.attributes else h.attributes.new('radius', 'FLOAT', 'POINT'); a.data.foreach_set('value', (np.where(guard, .00008, .00006)[:, None] * np.linspace(1.15, .25, S)[None]).astype('f').ravel()); a = h.attributes.new('tone', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[c.reshape(-1, 3), np.ones(n * S)].astype('f').ravel()); ob = bpy.data.objects.new(name, h); bpy.context.collection.objects.link(ob); h.materials.append(m); return ob


def tail(T, rad, n, m, skin, seed=2):
    """Thirty-odd centimetres, soft uneven rings that join along the top."""
    r = np.random.default_rng(seed); N = 160; PP = curve(T, N); rr = np.interp(np.linspace(0, 1, N), np.linspace(0, 1, len(rad)), rad); tg = unit(np.gradient(PP, axis=0)); up = unit(np.cross(tg, A3(0, 1, 0))); up = np.where(up[:, 2:] < 0, -up, up); sd = np.cross(tg, up)
    k = r.uniform(0, N - 1.01, n); i = k.astype(int); f = (k - i)[:, None]; L_ = lambda q: q[i] * (1 - f) + q[i + 1] * f; ph = r.uniform(0, TAU, n); o = unit(L_(up) * np.cos(ph)[:, None] + L_(sd) * np.sin(ph)[:, None]); ax = unit(L_(tg)); rad_ = L_(rr[:, None])[:, 0]; cl = r.normal(0, 1, (260, 3)); long = np.linalg.norm(np.diff(PP, axis=0), axis=1).sum(); ln = rad_ * .95 + .005
    def dark(P): s = (k / N)[:, None] + np.linspace(0, 1, P.shape[1]) * (ln / long)[:, None] * .8; w = s * 7.6 + .22 * np.sin(s * 23 + 1) + (.14 * vfbm(ph * 1.3, k / N * 9, 3, 4) + .06 * np.cos(ph))[:, None]; return np.maximum(smooth(.52, .74, .5 + .5 * np.sin(w * TAU)), smooth(.6, .95, np.cos(ph))[:, None] * .35) + smooth(.88, .95, s)
    tube(PP, rr * .60, skin, 20); return coat('tail', L_(PP) + o * (rad_ * .52)[:, None], o, ax, ln, dark, m, r, cl[(k / N * 26).astype(int) * 10 + (ph / TAU * 10).astype(int) % 10] * .16)


def rump(parts, n, m, skin, seed=5):
    """The rest of the cat is already leaving the frame: back, haunch and one hind paw."""
    r = np.random.default_rng(seed); B, O = [], []
    for c, q, share in parts:
        c, q = np.array(c), np.array(q); ball(c, 1, skin, q * .985); u = unit(r.normal(0, 1, (int(n * share), 3))); p = c + u * q; keep = (p[:, 0] < .80) & (p[:, 2] > .003)
        for c2, q2, _ in parts: keep &= (((p - np.array(c2)) / np.array(q2)) ** 2).sum(1) > .985
        B.append(p[keep]); O.append(unit(u / q)[keep])
    B, O = np.concatenate(B), np.concatenate(O); f = A3(-1, 0, -.45); f = unit(f - O * (O @ f)[:, None]); g = np.stack([vfbm(B[:, 0] * 60 + 9 * j, B[:, 2] * 60 + B[:, 1] * 40, 2, seed + j) for j in range(3)], 1) * .28
    def dark(P): x, z = P[..., 0], P[..., 2]; w = (x + .30 * z + .010 * np.sin(z * 55 + x * 20)) / .030 + .5 * vfbm(x * 14, z * 14, 2, 8); return np.maximum(smooth(.50, .80, .5 + .5 * np.sin(w * TAU)) * smooth(.02, .06, z) * .9, smooth(.030, .014, np.abs(P[..., 1] + .145)) * smooth(.10, .15, z) * .85)
    return coat('rump', B, O, f, .015 + .008 * r.random(len(B)), dark, m, r, g)


def cat():
    """The cat was here. Ten in the morning, the apple tree in flower and burnt out behind the glass."""
    s = bpy.context.scene; sky(42, 66, .13, 1.2, 8.0, '#fff0d4', .6); wl = mat('wall', '#8a7c68', .95, bmp=((9, .3, .012), (120, .3, .001)), var=('#7a6a56', 2)); wp = paint('oldwhite', '#e4ddcc', '#8a6c4c', .335, 7, .38, '#c4b48e'); wq = paint('sill', '#e6dfce', '#8c7050', .345, 6, .34, '#b8a47c')
    # the room: dim, only the window feeds it
    for x, z, w, h in ((-2.0, 1, 2.52, 4), (2.0, 1, 2.52, 4), (0, -.98, 1.6, 1.9), (0, 2.75, 1.6, 1.5)): box((x, .12, z), (w, .26, h), wl, .004)
    rm = mat('room', '#a8987c', .95)
    for loc, size in (((0, -4.2, 1), (5, .1, 4)), ((-2.6, -2, 1), (.1, 4.6, 4)), ((2.6, -2, 1), (.1, 4.6, 4)), ((0, -2, 2.6), (5, 4.6, .1)), ((0, -2, -1), (5, 4.6, .1))): box(loc, size, rm, 0)
    def sillz(x, y): return .004 * vfbm(x * 3, y * 9, 3, 4) * 0 + .0016 * fbm(x, y, 9, 3, 5)
    v, f = grid(200, 40, lambda u, t: (np.where(True, (u - .5) * 1.66, 0), -.305 + .385 * t, np.where(t < .06, -.050 + .05 * np.sin(np.clip(t / .06, 0, 1) * PI / 2), sillz((u - .5) * 1.66, t)))); mesh('sill', v, f, wq); box((0, -.28, -.030), (1.66, .034, .045), wq, .014)
    fr = lambda loc, size: box(loc, size, wp, .0065)
    for x, w in ((-.765, .075), (.765, .075)): fr((x, .035, 1.0), (w, .10, 2.05))
    fr((-.012, .040, 1.0), (.058, .060, 2.05)); box((0, .075, 1.0), (.115, .03, 2.05), wp, .003); box((0, .080, .03), (1.5, .03, .07), wp, .003); fr((-.012, .000, 1.0), (.026, .030, 2.05))
    for x0, x1 in ((-.728, -.041), (.017, .728)):
        w = x1 - x0; c = (x0 + x1) / 2; fr((c, .045, .047), (w, .055, .076)); fr((c, .018, .097), (w, .018, .020)); fr((c, .045, 1.30), (w, .048, .036))
        for x in (x0 + .024, x1 - .024): fr((x, .0432, 1.0), (.048, .055, 1.98)); fr((x + (.026 if x < c else -.026), .018, 1.0), (.018, .018, 1.98))
    br = mat('latch', '#8a7040', .35, 1, bmp=((60, .3, .002),)); box((.006, -.018, .52), (.020, .010, .075), br, .004); tube([(.006, -.022, .52), (.006, -.040, .525), (.012, -.046, .575), (.010, -.044, .60)], [.006, .006, .0055, .004], br, 12, 20)
    # glass: dust in the corners, wiped in arcs, a rag missed the edges
    gl = bpy.data.materials.new('glass'); gl.use_nodes = True; nt = gl.node_tree; out = nt.nodes['Material Output']; co = objco(nt); q = nd(nt, 'SeparateXYZ', {0: co}); edge = mth(nt, 'EXPONENT', mth(nt, 'MULTIPLY', mth(nt, 'SUBTRACT', q.outputs[2], .10), -7.)); d = mth(nt, 'MULTIPLY', mth(nt, 'ADD', mth(nt, 'MULTIPLY', noise(nt, 5, 9, vec=co, rough=.7), .06), mth(nt, 'MULTIPLY', edge, .16)), mth(nt, 'ADD', .5, noise(nt, 160, 3, vec=co))); sm = ramp(nt, noise(nt, 2.2, 4, (1, 1, .5), co, .5, 2.5), [(.50, 0.), (.60, .035)]); d = mth(nt, 'ADD', d, sm)
    x = nd(nt, 'MixShader', {0: mth(nt, 'MULTIPLY', nd(nt, 'LayerWeight', {0: .12}).outputs[0], .6), 1: nd(nt, 'BsdfTransparent').outputs[0], 2: nd(nt, 'BsdfGlossy', {'Roughness': .02, 'Normal': bump(nt, noise(nt, 3, 2, vec=co), .4, .01)}).outputs[0]}); x = nd(nt, 'MixShader', {0: d, 1: x.outputs[0], 2: nd(nt, 'BsdfTranslucent', {0: (.8, .78, .72, 1)}).outputs[0]}); nt.links.new(x.outputs[0], out.inputs[0]); v, f = grid(2, 2, lambda u, t: ((u - .5) * 1.46, .05 + 0 * u, .05 + t * 1.95)); mesh('pane', v, f, gl)
    # garden, a metre lower than the sill
    zf = lambda x, y: -1.15 + .05 * fbm(x, y, .5, 3, 3) + .012 * y; v, f = grid(80, 80, lambda u, t: ((u - .5) * 60, .4 + t * 60, zf((u - .5) * 60, .4 + t * 60))); mesh('lawn', v, f, mat('soil', '#4a6024', 1, var=('#6e7a34', .8), spec=.1)); meadow(-7, 7, 2.5, 22, 9000, zf, .22, ('#5a7e26', '#7a9838', '#48701e'), .1, 1, None, .10, 4, 1.3, name='grass')
    lm = leafmat('apple', thin=.5); sb = mat('twig', '#5a4a3a'); pt = mat('petal', attrib='col', rough=.6, thin=.72, emit=('#f6e6ea', .26)); r = np.random.default_rng(4); S = kit('appletwig', [sprig(r, 8, .24, .058, ('#6c9434', '#86a844', '#5a8028'), bloom=26, ratio=.6).obj('s', lm, sb, pt) for _ in range(7)]); T = kit('apple', [group('ap%d' % i, broadleaf(np.random.default_rng(60 + i), h, S, 1.15, 'at%d' % i, 8)) for i, h in enumerate((4.0, 3.6, 4.4))]); scatter('orchard', [(-1.75, 6.4, -1.1), (2.6, 8.2, -1.05), (-4.6, 11.5, -1.0), (.6, 14.0, -1.), (6.2, 13, -1.)], [(0, .05, .6), (.03, 0, 2.1), (0, 0, 4), (0, .04, 5.2), (0, 0, 1)], [1, 1, 1.15, 1.05, 1.2], T, [0, 1, 2, 0, 1])
    S2 = kit('hedge', [sprig(r, 13, .42, .12, ('#4c7028', '#6c8c34', '#3a5a20')).obj('s', lm, sb) for _ in range(4)]); tree_belt([(x, 26 + r.uniform(0, 5), -1., r.uniform(.7, 1.1)) for x in np.linspace(-15, 15, 9)], S2, 70, (.006,), sb, (6, 9), 3); fw = mat('picket', '#d8d4c6', .8)
    for x in np.arange(-8, 8, .17): box((x, 17.0, -.72 + .01 * math.sin(x * 9)), (.085, .02, .92), fw, 0)
    for z in (-.95, -.5): box((0, 17.04, z), (16, .04, .07), fw, 0)
    # pot and saucer: lime has come through the clay in rings
    def clay(nt):
        p = nd(nt, 'SeparateXYZ', {0: objco(nt)}); z = mth(nt, 'ADD', p.outputs[2], mth(nt, 'MULTIPLY', noise(nt, 26, 8), .045)); a = mixc(nt, noise(nt, 14, 6), '#a45a3a', '#8a4830'); k = ramp(nt, z, [(.030, .55), (.050, .05), (.078, .0), (.096, .62), (.108, .12), (.140, .30)]); return mixc(nt, mth(nt, 'MULTIPLY', k, ramp(nt, noise(nt, 60, 6), [(.38, .15), (.62, 1.)])), a, '#d8ccba')
    cm = mat('clay', clay, .88, bmp=((60, .3, .002), (300, .3, .0006)), spec=.2); gx, gy = -.375, -.125; spin([(0, .010), (.046, .010), (.047, .012), (.0615, .098), (.0620, .100), (.0690, .101), (.0705, .104), (.0715, .124), (.0700, .1275), (.0655, .1275), (.0635, .122), (.0625, .112), (0, .110)], cm, (gx, gy, .004), 96); spin([(0, .002), (.058, .002), (.062, .004), (.071, .020), (.0725, .0215), (.0705, .0225), (.060, .008), (0, .007)], cm, (gx, gy, .001), 96); v, f = grid(50, 50, lambda u, t: (.063 * np.sqrt(t) * np.cos(u * TAU), .063 * np.sqrt(t) * np.sin(u * TAU), .114 + .004 * vfbm(np.cos(u * TAU) * t * 9 + 20, np.sin(u * TAU) * t * 9 + 20, 4, 2))); mesh('earth', v, f, mat('earth', '#3a2c20', 1, bmp=((200, 1, .003),)), loc=(gx, gy, .004)); red = mat('redpetal', attrib='col', rough=.6, thin=.4)
    g = geranium(np.random.default_rng(9), leafmat('gl', thin=.38), mat('gs', attrib='col', rough=.6), red); g.location = (gx, gy, .116); v, f = leaves(A3([-.20, -.17, .003], [-.27, -.215, .003], [-.235, -.20, .003], [-.50, -.22, .003]), r.normal(0, 1, (4, 3)) * A3(1, 1, .05), A3([0, .2, 1.], [.2, 0, 1], [0, 0, 1], [.1, .1, 1]), .012, .009, -.1, -.2); mesh('fallen', v, f, red, col=np.tile(C('#a82420'), (len(v), 1)))
    # curtain edge on the left, printed cotton gone thin with washing
    cu = mat('curtain', lambda nt: mixc(nt, ramp(nt, nd(nt, 'TexVoronoi', {'Vector': nd(nt, 'Mapping', {0: attr(nt, 'col'), 3: (14, 14, 1)}).outputs[0]}).outputs[0], [(.16, 1.), (.22, 0.)]), '#e6dcc2', '#b87848'), .95, thin=.5, bmp=((700, .4, .0006),)); uu = lambda u: .034 * np.sin(u * 34 + .7) + .016 * np.sin(u * 71) + .012 * np.sin(u * 13)
    for x0, x1, k in ((-1.12, -.655, 0.), (.80, 1.25, 2.)): v, f = grid(220, 60, lambda u, t: (x0 + (x1 - x0) * u + .015 * np.sin(t * 5 + u * 9 + k), -.235 + uu(u + k) * (1 - .25 * t), -.6 + 2.8 * t)); u, t = [q.ravel() for q in np.meshgrid(np.linspace(0, 1, 220), np.linspace(0, 1, 60))]; mesh('curtain', v, f, cu, col=np.stack([u * 1.1, t * 2.8, 0 * u], 1))
    fm = mat('coat', attrib='tone', rough=.42, thin=.25, spec=.35); sk = mat('skin', '#4a4038', .9); q = 26000 if DRAFT else 90000; T_ = [(.600, -.160, .070), (.545, -.170, .046), (.490, -.185, .030), (.435, -.190, .032), (.392, -.185, .064), (.372, -.175, .118), (.374, -.168, .172), (.398, -.165, .215), (.428, -.165, .236)]; ob = tail(T_, [.021, .020, .019, .0185, .018, .0175, .017, .016, .010], q // 2, fm, sk); rump([((.668 + .215 * t, -.150 + .010 * t, .083 + .105 * t), (.084 + .036 * t, .080 + .010 * t, .086 + .030 * t), .17) for t in np.linspace(0, 1, 5) ** 1.1] + [((.690, -.205, .062), (.078, .040, .062), .12), ((.612, -.228, .017), (.044, .019, .017), .06)], q * 2, fm, sk)
    # the tip was moving when the shutter opened
    h = ob.data; m = len(h.position_data); P = np.empty(m * 3, 'f'); h.position_data.foreach_get('vector', P); P = P.reshape(-1, 7, 3); piv = A3(.52, -.17, .04); a = r.uniform(-.020, .020, len(P)) * np.clip((P[:, 0, 2] - .04) / .10, 0, 1); c_, s_ = np.cos(a)[:, None], np.sin(a)[:, None]; Q = P - piv; P = np.stack([Q[..., 0] * c_ + Q[..., 2] * s_, Q[..., 1], Q[..., 2] * c_ - Q[..., 0] * s_], -1) + piv; h.position_data.foreach_set('vector', P.astype('f').ravel())  # every hair caught at its own moment
    n = 60; v, f = tubes(np.stack([np.stack([r.uniform(-.3, .78) + np.linspace(0, r.uniform(.01, .04), 5), np.full(5, r.uniform(-.28, -.05)), .0025 + .004 * np.sin(np.linspace(0, 3, 5)) * r.random()], 1) for _ in range(14)]), .00007, 4); mesh('shed', v, f, mat('hair', '#4a3c30', .5))
    cam((-.10, -2.0, .47), (.045, 0, .345), 50, 2.0, (.45, -.18, .10), 1.4); lamp('AREA', (-.9, -2.6, 1.7), 62, '#fff0dc', 1.6, (.3, 0, .1))
LOOK['cat'] = dict(ev=.50, warm=.0)


def log(a, b, r0, m, rg, seg=30):
    """Hewn log: tapers, bows a little, bark side never quite round."""
    a, b = np.asarray(a, float), np.asarray(b, float); n = max(int(np.linalg.norm(b - a) * 9), 6); t = np.linspace(0, 1, n); P = a + (b - a) * t[:, None]; P[:, 2] += .010 * np.sin(t * PI) * rg.normal(); P[:, 1] += .008 * np.sin(t * PI + rg.random()); rr = r0 * (1 + .05 * rg.normal() * (t - .5) + .025 * np.sin(t * rg.uniform(6, 22) + rg.uniform(0, 6)))
    v, f = tubes(P[None], rr[None], seg); q = np.tile(np.arange(seg), n); c = np.repeat(P, seg, 0); v = c + (v - c) * (1 + .030 * np.sin(q * TAU / seg * 2 + rg.uniform(0, 6)) + .008 * rg.normal(0, 1, len(v)))[:, None]; o = mesh('log', v, f, m)
    for e, idx, d in ((P[0], np.arange(seg), a - b), (P[-1], np.arange(seg) + (n - 1) * seg, b - a)):  # sawn ends: a small chamfer, then rings
        d = d / np.linalg.norm(d); rim = v[idx] - e; k = [1, .955, .8, .6, .4, .2, .02]; q = np.arange(seg) * TAU / seg; V = np.concatenate([e + rim * g + d * (0 if g == 1 else .007 + .0015 * math.sin(g * 9)) for g in k]); Cc = np.concatenate([np.stack([np.full(seg, g), .5 + .5 * g * np.cos(q), .5 + .5 * g * np.sin(q)], 1) for g in k]); mesh('butt', V, [(i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j) for i in range(len(k) - 1) for j in range(seg)], bpy.data.materials['butt'], True, col=Cc)
    return o


def rings(nt):
    """End of a log: summer and winter rings, bark at the rim, cracks that run to the heart, a year or two of grey."""
    p = nd(nt, 'SeparateXYZ', {0: attr(nt, 'col')}); q = nd(nt, 'ObjectInfo').outputs['Random']; y, z = (mth(nt, 'SUBTRACT', p.outputs[i], .5) for i in (1, 2)); at = nd(nt, 'CombineXYZ', {0: y, 1: z, 2: mth(nt, 'MULTIPLY', q, 40.)}).outputs[0]; rr = mth(nt, 'ADD', p.outputs[0], mth(nt, 'MULTIPLY', noise(nt, 4, 4, vec=at), .16))
    c = mixc(nt, ramp(nt, mth(nt, 'SINE', mth(nt, 'MULTIPLY', rr, 105.)), [(.1, 0.), (.9, 1.)]), '#7a5a3c', '#4c3423'); c = mixc(nt, ramp(nt, noise(nt, 5, 6, vec=at), [(.4, 0.), (.65, .7)]), c, '#6e665c'); dirn = nd(nt, 'VectorMath', {0: nd(nt, 'CombineXYZ', {0: y, 1: z}).outputs[0]}, operation='NORMALIZE').outputs[0]
    k = mth(nt, 'MULTIPLY', ramp(nt, noise(nt, 2.6, 3, vec=nd(nt, 'VectorMath', {0: dirn, 1: nd(nt, 'CombineXYZ', {2: mth(nt, 'ADD', mth(nt, 'MULTIPLY', q, 40.), mth(nt, 'MULTIPLY', rr, .25))}).outputs[0]}, operation='ADD').outputs[0]), [(.478, 0.), (.492, 1.), (.506, 0.)]), ramp(nt, rr, [(.12, 0.), (.4, 1.)])); c = mixc(nt, k, c, '#120b07'); return mixc(nt, ramp(nt, p.outputs[0], [(.93, 0.), (.97, 1.)]), c, '#2a1c13')


def aged(m, axis):
    """Forty winters on a hewn wall: drying cracks along the grain and rime on whatever faces up."""
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; st = [8., 8., 8.]; st[axis] = .32; k = mth(nt, 'MULTIPLY', ramp(nt, noise(nt, 1.6, 5, st, rough=.45, dist=.25), [(.488, 0.), (.499, 1.), (.510, 0.)]), ramp(nt, noise(nt, .9, 3), [(.42, 0.), (.55, 1.)])); c = mixc(nt, mth(nt, 'MULTIPLY', k, .9), p.inputs['Base Color'].links[0].from_socket, '#0c0705')
    g = nd(nt, 'NewGeometry'); up, z = nd(nt, 'SeparateXYZ', {0: g.outputs['Normal']}).outputs[2], nd(nt, 'SeparateXYZ', {0: g.outputs['Position']}).outputs[2]; w = mth(nt, 'MULTIPLY', ramp(nt, mth(nt, 'ADD', up, mth(nt, 'MULTIPLY', mth(nt, 'SUBTRACT', noise(nt, 11, 8, rough=.7), .5), 1.3)), [(.62, 0.), (.92, .9)]), ramp(nt, mth(nt, 'MULTIPLY', z, .4), [(.10, 1.), (.75, .28)]))
    nt.links.new(mixc(nt, w, c, '#dde6ef'), p.inputs['Base Color']); nt.links.new(bump(nt, mth(nt, 'SUBTRACT', w, k), .9, .006, p.inputs['Normal'].links[0].from_socket), p.inputs['Normal'])


def snowpad(top, x0, x1, y0, y1, thick, m, nx=120, ny=60, seed=1, lip=.10):
    """Snow lying on something: rounded edge that creeps over and hangs a little."""
    def fn(u, t):
        e = np.minimum(np.minimum(u, 1 - u) * abs(x1 - x0), np.minimum(t, 1 - t) * abs(y1 - y0)); k = np.clip(e / (thick * 1.3), 0, 1); h = thick * (1 - (1 - k) ** 2.4) ** .5; x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * t; n = vfbm(x * 1.7 + 9, y * 1.7 + 9, 4, seed); return x, y, top(x, y) + h * (1 + .16 * n) - .02 - lip * (1 - k) ** 3 * (.6 + .7 * vfbm(x * 3 + 40, y * 3 + 3, 3, seed + 4))
    v, f = grid(nx, ny, fn); w = v.copy(); w[:, 2] = top(v[:, 0], v[:, 1]) - .03; b = np.minimum(w[:, 2], v[:, 2] - .004); g = Geo().add(v, f); g.add(np.c_[v[:, :2], b], f[:, ::-1])
    idx = np.r_[np.arange(nx), np.arange(1, ny) * nx + nx - 1, (ny - 1) * nx + np.arange(nx - 2, -1, -1), np.arange(ny - 2, 0, -1) * nx]; k = len(v); j = np.roll(idx, -1); g.add(np.r_[v, np.c_[v[:, :2], b]], np.stack([idx, j, j + k, idx + k], 1)); return g.obj('pad', m)


def snow():
    """The last slide is from the wrong box: January, a flash that lit the snowflakes instead of the house."""
    k = .42; dusk([(0, (.62 * k, .60 * k, .66 * k)), (.05, (.50 * k, .54 * k, .66 * k)), (.18, (.27 * k, .34 * k, .49 * k)), (.5, (.14 * k, .20 * k, .335 * k)), (1, (.09 * k, .135 * k, .245 * k))], (.16, .10, .07), Vector((.55, 1, .05)).normalized(), 9); r = np.random.default_rng(3); sn = snowmat('snow'); X, Y0 = -1.55, 9.0
    # ground, trodden once
    feet = []; path = curve([(.62, -6.2), (.52, -3.2), (.10, -.4), (-.32, 2.8), (-.30, 5.6), (.10, 7.9), (.20, 8.8)], 400); ds = np.r_[0, np.cumsum(np.hypot(*np.diff(path, axis=0).T))]; d = .3
    while d < ds[-1] - .25: i = int(np.searchsorted(ds, d)); t = unit(path[min(i + 3, 399)] - path[i - 3]); sd = 1 if len(feet) % 2 else -1; feet.append((*(path[i] + A3(t[1], -t[0]) * sd * (.115 + r.normal(0, .02))), math.atan2(t[1], t[0]) + sd * -.10 + r.normal(0, .07), r.uniform(.85, 1.1))); d += .66 + r.normal(0, .05)
    zf = lambda x, y: .10 * fbm(x, y, .30, 4, 12) + .16 * np.exp(-((y - 8.72) / .55) ** 2) * (np.abs(x - X) < 3.0) * (1 - np.exp(-((x - .20) / .75) ** 2)) + .10 * smooth(10, 30, y)
    def ground(x, y):
        z = zf(x, y) + .012 * vfbm(x * 6, y * 6, 4, 3)
        for fx, fy, a, dp in feet:
            m = (np.abs(x - fx) < .5) & (np.abs(y - fy) < .6)
            if not m.any(): continue
            c, s = math.cos(a), math.sin(a); u, v = (x[m] - fx) * c + (y[m] - fy) * s, -(x[m] - fx) * s + (y[m] - fy) * c; X_, Y_ = x[m], y[m]; n = vfbm(X_ * 26, Y_ * 26, 3, 7); n2 = vfbm(X_ * 9 + 30, Y_ * 9, 3, 8)
            U, V = np.abs(u + .012 * n2) / .172, np.abs(v + .010 * n) / (.082 + .010 * np.sin(u * 14 + .6)); hole = (U ** 3.2 + V ** 2.6) ** (1 / 2.9); inn = smooth(1.05, .84, hole + .05 * n)
            z[m] -= dp * inn * (.215 + .035 * smooth(.02, -.12, u) + .020 * n + .012 * vfbm(X_ * 70, Y_ * 70, 2, 9) + .010 * np.sin(u * 190) * (V < .75)); z[m] -= .030 * smooth(1., .2, np.hypot((u + .30) / .20, v / .085)) * (1 - inn); z[m] += .030 * np.exp(-((hole - 1.26) / .17) ** 2) * np.clip(.35 + 1.5 * n + 2.2 * u + .8 * n2, 0, 1.5)
        return z
    nx, ny = (520, 620) if DRAFT else (1100, 1500); v, f = grid(nx, ny, lambda u, t: (.1 * (1 - t) + np.sign(u - .5) * np.abs(2 * u - 1) ** (1.7 - .7 * t) * .5 * (5 + 62 * t ** 1.7), -6.4 + 46 * t ** 2.1, 0 * u)); v[:, 2] = ground(v[:, 0], v[:, 1]); mesh('snow', v, f, sn); cl = kit('clods', [mesh('clod', *(lambda v, f: (v * (1 + .4 * vfbm(v[:, 0] * 2 + 9 * i, v[:, 1] * 2 + v[:, 2] * 2, 3, i))[:, None], f))(*grid(11, 8, lambda u, t: (np.cos(u * TAU) * np.sin(t * PI), np.sin(u * TAU) * np.sin(t * PI), .8 * np.cos(t * PI)))), sn) for i in range(4)]); F = np.array(feet); q = r.integers(0, len(F), 260); P = np.c_[F[q, 0] + r.normal(0, .17, 260), F[q, 1] + r.normal(.05, .20, 260)]; scatter('clodS', np.c_[P, ground(P[:, 0], P[:, 1]) + .003], r.uniform(0, 6, (260, 3)), np.exp(r.normal(-4.8, .5, 260)), cl)
    tag('ground')
    # log house, 5.4 m across
    lg = wood('logs', '#6a4c34', '#2c1e15', 0, .9, .85, '#6c625a', var=.22); ly = wood('logsY', '#6a4c34', '#2c1e15', 1, .9, .85, '#6c625a', var=.22); mat('butt', rings, .9); aged(lg, 0); aged(ly, 1); W = 2.7; RL = .118; chink = mat('moss', '#4a4636', 1, bmp=((60, 1, .01),)); wins = ((X - 1.42, .92, 1.02, .98), (X + .20, .92, 1.02, .98)); door = (.24, .88, 1.94); n = 11
    holes = [(x - w / 2 - .07, x + w / 2 + .07, z - .07, z + h + .07) for x, z, w, h in wins] + [(door[0] - door[1] / 2 - .08, door[0] + door[1] / 2 + .08, -.2, door[2] + .10)]
    for i in range(n + 1):
        z = .10 + i * .232; segs = [(X - W - .30 - r.uniform(0, .08), X + W + .30 + r.uniform(0, .08))]
        for h0, h1, z0, z1 in holes:
            if z + RL * .8 > z0 and z - RL * .8 < z1: segs = [q for a, b in segs for q in ((a, min(b, h0)), (max(a, h1), b)) if q[1] - q[0] > .06]
        for a, b in segs: log((a, Y0, z), (b, Y0, z), RL, lg, r)
        for s in (-1, 1): log((X + s * W, Y0 - .34 - r.uniform(0, .06), z + .116), (X + s * W, Y0 + 5.2, z + .116), RL, ly, r)
    for (x0, x1), (z0, z1) in (((X - W, wins[0][0] - .56), (0, 2.8)), ((wins[0][0] + .56, wins[1][0] - .56), (0, 2.8)), ((X - W, X + W), (2.2, 2.85)), ((X - W, door[0] - .5), (0, .86)), ((door[0] + .5, X + W), (0, 2.8)), ((wins[1][0] + .56, door[0] - .5), (0, 2.8))): 
        if x1 > x0: box(((x0 + x1) / 2, Y0 + .03, (z0 + z1) / 2), (x1 - x0, .10, z1 - z0), chink, 0)
    zt = 2.78; pit = .74; bd = wood('gable', '#5e4430', '#2a1c14', 2, 1.1, .85, '#5e564e', var=.3); x = X - W
    while x < X + W: h = zt + (W + .02 - abs(x + .075 - X)) * pit; box((x + .075, Y0 + .02 + r.uniform(-.008, .008), (zt + h) / 2 - .04), (.146, .03, max(h - zt, .05)), bd, .004); x += .150
    mesh('attic', np.array([(X - W, Y0 + .10, zt - .1), (X + W, Y0 + .10, zt - .1), (X, Y0 + .10, zt + W * pit)]), [(0, 1, 2)], mat('attic', '#1c1410', 1))
    box((X, Y0 + .005, 2.42), (2 * W, .13, .76), chink, 0)
    # short hewn logs that close the wall above and below each window
    for x, z, w, h in wins: box((x, Y0 - .012, z + h + .110), (w + .26, .15, .175), lg, .022); box((x, Y0 - .02, z - .155), (w + .26, .17, .175), lg, .030)
    # roof: rafters, boards, bargeboard, then forty centimetres of snow
    ez = lambda x: zt + .10 + (W + .02 - np.abs(x - X)) * pit; an = math.atan(pit); L = (W + .62) / math.cos(an); wt = wood('barge', '#6e5238', '#33241a', 0, 1., .8, '#6c645a')
    for s in (-1, 1):
        mx = X + s * (W + .62) / 2; mz = float(ez(np.array(mx))) + .02; box((mx, Y0 + 2.2, mz), (L, 6.1, .06), wt, .004, (0, s * an, 0)); box((mx, Y0 - .86, mz - .045), (L + .02, .032, .19), wt, .005, (0, s * an, 0))
        for y in (-.45, .15, .9, 1.7): box((mx, Y0 + y, mz - .09), (L - .1, .07, .12), wt, .004, (0, s * an, 0))
    rt = lambda x, y: ez(x) + .055 - .14 * np.exp(-((x - X) / .28) ** 2) * 0; snowpad(rt, X - W - .74, X + W + .74, Y0 - 1.0, Y0 + 5.2, .40, sn, 190, 90, 4, .17)
    im = mat('ice', '#dfeaf2', .06); q = im.node_tree.nodes['Principled BSDF']; q.inputs['Transmission Weight'].default_value = .85; q.inputs['IOR'].default_value = 1.31; ks = []
    for _ in range(74): s = r.choice((-1, 1)); u = r.random() ** .55 * (W + .60); l = (.05 + .42 * r.random() ** 3) * (.35 + .75 * u / W); ks.append((X + s * u, Y0 - .885 + r.normal(0, .01), float(ez(np.array(X + s * u))) - .10, l))
    for x, y, z, l in ks: t = np.linspace(0, 1, 9); tube(np.c_[x + .006 * np.sin(t * 9), 0 * t + y, z - l * t], (.013 + .014 * l) * (1 - t) ** .75 * (1 + .12 * np.sin(t * 24)) + .0012, im, 8)
    # chimney and its smoke
    st = mat('stone', '#6a625a', .95, bmp=((7, 1, .05), (60, .5, .006)), var=('#4a443e', 6)); cx, cy = X + 1.15, Y0 + 2.0; cz = float(ez(np.array(cx)))
    for i in range(9):
        for j in range(3): box((cx - .19 + .19 * j + r.normal(0, .01), cy - .27 + r.normal(0, .012), cz + .05 + i * .145), (.185 + r.normal(0, .015), .10, .135), st, .022, tuple(r.normal(0, .03, 3)))
    box((cx, cy, cz + .55), (.52, .50, 1.35), st, .02); box((cx, cy, cz + 1.27), (.68, .68, .08), st, .02); snowpad(lambda x, y: 0 * x + cz + 1.31, cx - .37, cx + .37, cy - .37, cy + .37, .15, sn, 40, 40, 6, .05)
    v, f = grid(24, 30, lambda u, t: (cx + .30 * t ** 1.0 + (.13 + .75 * t) * np.cos(u * TAU) + 1.5 * t ** 1.6, cy + (.13 + .6 * t) * np.sin(u * TAU), cz + 1.25 + 3.6 * t)); g = Geo().add(v, f); g.add(np.r_[v[:24], [v[:24].mean(0)], v[-24:], [v[-24:].mean(0)]], [(i, (i + 1) % 24, 24) for i in range(23)] + [(25 + i, 25 + (i + 1) % 24, 49) for i in range(23)]); sm = bpy.data.materials.new('smoke'); sm.use_nodes = True; nt = sm.node_tree; nt.nodes.remove(nt.nodes['Principled BSDF']); p = nd(nt, 'SeparateXYZ', {0: nd(nt, 'NewGeometry').outputs['Position']}); h = mth(nt, 'DIVIDE', mth(nt, 'SUBTRACT', p.outputs[2], cz + 1.25), 3.6); ctr = mth(nt, 'ADD', mth(nt, 'ADD', cx, mth(nt, 'MULTIPLY', h, .3)), mth(nt, 'MULTIPLY', mth(nt, 'POWER', mth(nt, 'MAXIMUM', h, 0.), 1.6), 1.5)); rad = mth(nt, 'ADD', .13, mth(nt, 'MULTIPLY', h, .62)); dx, dy = mth(nt, 'DIVIDE', mth(nt, 'SUBTRACT', p.outputs[0], ctr), rad), mth(nt, 'DIVIDE', mth(nt, 'SUBTRACT', p.outputs[1], cy), rad); d2 = mth(nt, 'ADD', mth(nt, 'MULTIPLY', dx, dx), mth(nt, 'MULTIPLY', dy, dy)); body = mth(nt, 'EXPONENT', mth(nt, 'MULTIPLY', d2, -2.2)); nn = ramp(nt, noise(nt, 2.6, 6, (1, 1, .7), rough=.6, dist=.6), [(.40, 0.), (.68, 1.)]); den = mth(nt, 'MULTIPLY', mth(nt, 'MULTIPLY', body, nn), mth(nt, 'MULTIPLY', mth(nt, 'DIVIDE', 5.0, mth(nt, 'ADD', h, .12)), mth(nt, 'SUBTRACT', 1., mth(nt, 'MINIMUM', h, 1.)))); nt.links.new(nd(nt, 'VolumePrincipled', {'Color': (.96, .97, .99, 1), 'Density': den, 'Anisotropy': .2, 'Emission Strength': mth(nt, 'MULTIPLY', den, .22), 'Emission Color': (.75, .82, 1, 1)}).outputs[0], nt.nodes['Material Output'].inputs[1]); tag('house'); g.obj('smoke', sm); tag('air')
    # rooms behind the windows
    wpz = mat('paper', '#c8a87c', .95, var=('#a88858', 12)); fl = mat('floor', '#6a4a30', .7)
    box((X, Y0 + 3.4, 1.3), (5.2, .06, 2.7), wpz, 0); box((X, Y0 + 1.7, .02), (5.2, 3.4, .06), fl, 0); box((X, Y0 + 1.7, 2.66), (5.2, 3.4, .05), wpz, 0); box((X - .62, Y0 + 1.8, 1.3), (.05, 3.2, 2.7), wpz, 0)
    fw = paint('sash', '#d8d2c4', '#6a5644', .35, 8, .5); lace = mat('lace', '#f0e6d2', .95, thin=.6, bmp=((300, .5, .001),)); dk = mat('dark', '#3a2618', .6)
    gl = bpy.data.materials.new('frost'); gl.use_nodes = True; nt = gl.node_tree; c0 = attr(nt, 'col'); e = mth(nt, 'ADD', nd(nt, 'SeparateXYZ', {0: c0}).outputs[0], mth(nt, 'MULTIPLY', noise(nt, 22, 9, rough=.7), .9)); fz = ramp(nt, e, [(.92, 0.), (1.25, .75)]); x = nd(nt, 'MixShader', {0: .07, 1: nd(nt, 'BsdfTransparent').outputs[0], 2: nd(nt, 'BsdfGlossy', {'Roughness': .03}).outputs[0]}); x = nd(nt, 'MixShader', {0: fz, 1: x.outputs[0], 2: nd(nt, 'BsdfTranslucent', {0: (.9, .92, .95, 1)}).outputs[0]}); nt.links.new(x.outputs[0], nt.nodes['Material Output'].inputs[0])
    for j, (x, z, w, h) in enumerate(wins):
        for q in (-1, 1): box((x + q * (w / 2 + .01), Y0 - .10, z + h / 2), (.09, .05, h + .13), fw, .006); box((x, Y0 - .10, z + h / 2 + q * (h / 2 + .01)), (w + .11, .055, .09), fw, .006)
        box((x, Y0 - .055, z + h / 2), (.045, .04, h), fw, .004); box((x, Y0 - .055, z + h * .64), (w, .038, .036), fw, .004); box((x, Y0 - .16, z - .06), (w + .22, .17, .035), fw, .006); snowpad(lambda a, b: 0 * a + z - .038, x - w / 2 - .115, x + w / 2 + .115, Y0 - .285, Y0 - .08, .095, sn, 130, 40, 7 + j, .035)
        for q in (-1, 1): box((x + q * (w / 2 + .100), Y0 - .130, z + h / 2 + .01), (.115, .030, h + .13), fw, .005)  # casing over the ends of the logs
        box((x, Y0 - .132, z + h + .100), (w + .34, .034, .120), fw, .005); box((x, Y0 - .150, z + h + .172), (w + .40, .075, .026), fw, .006); box((x, Y0 - .128, z - .135), (w + .30, .026, .110), fw, .005); snowpad(lambda a, b: 0 * a + z + h + .196, x - w / 2 - .205, x + w / 2 + .205, Y0 - .200, Y0 - .105, .075, sn, 130, 26, 9 + j, .016)
        for q in (-1, 1):
            for t in (.06, .5, .94): ball((x + q * (w / 2 + .100), Y0 - .1455, z + h * t), .0045, mat('nail', '#2a211c', .6, .7), (1, .5, 1), seg=10)
        v, f = grid(60, 60, lambda u, t: (x + (u - .5) * w, Y0 - .045 + 0 * u, z + t * h)); u, t = [q.ravel() for q in np.meshgrid(np.linspace(0, 1, 60), np.linspace(0, 1, 60))]; ed = np.exp(-np.minimum(np.minimum(u, 1 - u) * w, np.minimum(t * .8, 1.6 - t * 1.6) * h) / .10); mesh('pane', v, f, gl, col=np.stack([ed, ed, ed], 1))
        for s in (-1, 1): v, f = grid(110, 40, lambda u, t: (x + s * (w / 2 + .02 - u * (.17 + .13 * (1 - np.exp(-((t - .38) / .30) ** 2)))), Y0 + .13 + .022 * np.sin(u * 40) + .010 * np.sin(u * 83 + t * 3), z - .06 + (h + .12) * t)); mesh('curtain', v, f, lace)
        v, f = grid(140, 12, lambda u, t: (x + (u - .5) * w, Y0 + .11 + .014 * np.sin(u * 70), z + h - .20 * t - .018 * np.abs(np.sin(u * PI * 9)) * t)); mesh('pelmet', v, f, lace)
    a, b = wins[0][0], wins[1][0]; box((a, Y0 + .9, .74), (1.1, .7, .04), dk, .006); spin([(.0, 0), (.07, 0), (.06, .02), (.02, .05), (.03, .10), (.025, .22), (.012, .24)], mat('base', '#8a5a3a', .4), (a + .16, Y0 + .85, .76)); shd = mat('shade', '#f0c888', .9, thin=.6); spin([(.075, .40), (.10, .32), (.155, .20), (.150, .195)], shd, (a + .16, Y0 + .85, .76), 64); lamp('POINT', (a + .16, Y0 + .85, 1.03), 60, '#ffb870', .035)
    ball((b - .10, Y0 + 1.7, 1.86), .15, mat('opal', '#ffe2b0', .5, emit=('#ffc684', 5.5)), (1, 1, .75)); tube([(b - .10, Y0 + 1.7, 2.62), (b - .10, Y0 + 1.7, 1.96)], .006, dk, 6); lamp('POINT', (b - .10, Y0 + 1.7, 1.62), 80, '#ffbe7c', .10); box((b + .32, Y0 + 3.0, .95), (.75, .35, 1.8), dk, .01); box((b - .26, Y0 + 3.36, 1.62), (.42, .02, .32), dk, .004); box((b - .26, Y0 + 3.345, 1.62), (.34, .02, .24), mat('print', '#8aa0a0', .8, var=('#d8c8a0', 9)), 0)
    spin([(0, 0), (.045, 0), (.058, .075), (.054, .078), (0, .070)], mat('potty', '#9a5238', .8), (b + .22, Y0 + .05, .90)); sp = kit('house', [sprig(np.random.default_rng(i), 8, .12, .045).obj('s', leafmat('hl%d' % i), leafmat('hs%d' % i)) for i in range(2)]); scatter('plant', np.tile([(b + .22, Y0 + .05, .97)], (9, 1)), np.c_[np.zeros(9), -r.uniform(.5, 1.4, 9), r.uniform(0, TAU, 9)], r.uniform(.8, 1.4, 9), sp); tube([(b - .28, Y0 + .06, .90), (b - .28, Y0 + .06, 1.03)], [.030, .032], mat('jar', '#a8b8b0', .2), 20)
    # door under its own small roof, a lamp left on for whoever made those prints
    dm = paint('door', '#31503f', '#6a5038', .40, 6, .5); dx, dw, dh = door
    for i in range(6): box((dx - dw / 2 + dw / 12 + i * dw / 6, Y0 - .03 + r.normal(0, .002), dh / 2), (dw / 6 - .006, .05, dh), dm, .006)
    for q in (.35, 1.6): box((dx, Y0 - .065, q), (dw - .06, .03, .12), dm, .006)
    for q in (-1, 1): box((dx + q * (dw / 2 + .035), Y0 - .10, dh / 2), (.09, .06, dh + .06), fw, .006)
    box((dx, Y0 - .10, dh + .05), (dw + .20, .065, .10), fw, .006); box((dx, Y0 + .014, dh / 2), (dw, .022, dh), dk, 0); box((dx, Y0 - .135, dh + .125), (dw + .34, .036, .135), fw, .005); box((dx, Y0 - .150, dh + .205), (dw + .40, .075, .026), fw, .006)
    iron = mat('iron', '#26211f', .55, .85, var=('#4a2c1c', 60), bmp=((120, .5, .001),)); hx = dx + .335; box((hx, Y0 - .0585, 1.00), (.048, .007, .26), iron, .003); tube([(hx, Y0 - .060, 1.075), (hx, Y0 - .100, 1.080), (hx, Y0 - .122, 1.040), (hx, Y0 - .122, .980), (hx, Y0 - .098, .935), (hx, Y0 - .060, .932)], [.007, .008, .0095, .0095, .008, .007], iron, 12, 36); box((hx, Y0 - .085, 1.108), (.022, .055, .007), iron, .003, (.25, 0, 0)); box((hx, Y0 - .0625, .890), (.006, .003, .020), dk, 0)
    for q in (.35, 1.6):  # strap hinges, bolts through every plank
        box((dx - dw / 2 + .235, Y0 - .084, q), (.45, .007, .036), iron, .0025); spin([(0, 0), (.030, 0), (.030, .007), (0, .007)], iron, (dx - dw / 2 + .465, Y0 - .080, q), 24, (math.pi / 2, 0, 0)); tube([(dx - dw / 2 - .002, Y0 - .090, q - .045), (dx - dw / 2 - .002, Y0 - .090, q + .045)], .0105, iron, 14)
        for i in range(6):
            for e in (-1, 1): ball((dx - dw / 2 + dw / 12 + i * dw / 6 + e * .034, Y0 - (.0875 if i < 3 else .0805), q + e * .008 * (i % 2)), .0062, iron, (1, .55, 1), seg=12)
    box((dx, Y0 - .45, .06), (1.15, .62, .12), wt, .01); snowpad(lambda a, b: 0 * a + .12, dx - .57, dx + .57, Y0 - .76, Y0 - .16, .07, sn, 50, 30, 12, .02)
    box((dx, Y0 - .42, dh + .38), (1.32, .82, .045), wt, .004, (.32, 0, 0)); snowpad(lambda a, b: dh + .405 + (b - (Y0 - .42)) * .33, dx - .69, dx + .69, Y0 - .86, Y0 - .02, .24, sn, 80, 40, 14, .09)
    for q in (-.58, .58): tube([(dx + q, Y0 - .10, dh - .20), (dx + q, Y0 - .72, dh + .22)], .030, wt, 8)
    for _ in range(13): x_ = dx + r.uniform(-.62, .62); l = .04 + .16 * r.random() ** 2; t = np.linspace(0, 1, 7); tube(np.c_[0 * t + x_, 0 * t + Y0 - .815, dh + .235 - l * t], (.010 + .02 * l) * (1 - t) ** .8 + .001, im, 7)
    ball((dx + .705, Y0 - .24, 1.845), .035, mat('bulb', '#fff0d0', emit=('#ffc27c', 26)), (1, 1, 1.25)); tube([(dx + .705, Y0 - .11, 1.985), (dx + .705, Y0 - .17, 2.035), (dx + .705, Y0 - .235, 2.020), (dx + .705, Y0 - .240, 1.925)], .0085, iron, 12, 36); spin([(0, 0), (.045, 0), (.045, .008), (.018, .016), (0, .016)], iron, (dx + .705, Y0 - .118, 1.985), 32, (math.pi / 2, 0, 0)); lamp('POINT', (dx + .705, Y0 - .245, 1.772), 78, '#ffb870', .032)
    spin([(.016, .078), (.021, .056), (.034, .046), (.064, .026), (.095, -.002), (.098, -.006)], paint('enamel', '#2c4a3c', '#1a1614', .30, 14, .22), (dx + .705, Y0 - .24, 1.872), 72); spin([(.098, -.006), (.094, -.006), (.062, .022), (.032, .042), (.0, .046)], mat('enamel white', '#e6e2d6', .3), (dx + .705, Y0 - .24, 1.872), 72); ball((dx + .705, Y0 - .245, 1.916), .060, sn, (1, .95, .42), seg=48)
    # shovel and firewood
    sh = wood('ash', '#a88a60', '#5a4028', 2, 2, .7); sx = -.50; tube([(sx, Y0 - .335, .23), (sx + .012, Y0 - .245, .78), (sx + .030, Y0 - .142, 1.39)], [.0155, .0150, .0145], sh, 16, 24); tube([(sx - .035, Y0 - .140, 1.392), (sx + .095, Y0 - .140, 1.400)], .0125, sh, 14); box((sx, Y0 - .318, .265), (.300, .010, .40), wood('ply', '#b09468', '#6a4e30', 2, 1.6, .75), .003, (-.15, 0, 0)); box((sx, Y0 - .328, .430), (.300, .016, .030), sh, .004, (-.15, 0, 0)); box((sx, Y0 - .345, .095), (.304, .014, .075), mat('tinblade', '#8a8a86', .42, .9, bmp=((40, .4, .002),)), .002, (-.15, 0, 0))
    for q in (-.10, 0, .10): ball((sx + q, Y0 - .336, .430), .006, iron, (1, .5, 1), seg=10)
    for i in range(5):
        for j in range(8 - i % 2): log((X - W - .72 - 0 * i + (j - 4) * .0, Y0 + .2 + j * .19 + .095 * (i % 2), .12 + i * .165), (X - W - .32, Y0 + .2 + j * .19 + .095 * (i % 2), .12 + i * .165), .085, lg, r, 10)
    snowpad(lambda a, b: 0 * a + .93, X - W - .80, X - W - .24, Y0 + .1, Y0 + 1.75, .20, sn, 40, 60, 15, .05)
    tag('house')
    # trees bent under it
    hz = (.006,); K = forest(5, (9, 15), .75, hz, 12); x = np.r_[r.uniform(-26, -5.4, 26), r.uniform(3.6, 26, 26)]; y = np.r_[r.uniform(12.5, 32, 52)] - .15 * np.abs(x) + 3 * (np.abs(x + 1.5) < 6); s0 = r.uniform(.5, 1.05, 52); scatter('wood', np.c_[x, y, zf(x, y) - .25], np.c_[r.normal(0, .035, (52, 2)), r.uniform(0, TAU, 52)], s0, K); near = lambda P: (np.abs(P[:, 0] + 1.5) > 4) & (P[:, 1] < 16); split(bpy.data.objects['wood'], near, 'trees', 'back'); scatter('wood2', [(-6.2, 11.2, .0), (3.9, 11.0, .1), (-9.5, 9.0, 0), (6.8, 12.5, .1), (-3.4, 19, 0), (.6, 20, 0)], [(0, .03, 1), (.02, 0, 3), (0, 0, 5), (0, .04, 2), (0, 0, 4), (.02, 0, 0)], [.62, .50, .72, .85, .95, .85], K, [0, 1, 2, 3, 4, 2]); split(bpy.data.objects['wood2'], near, 'trees', 'back'); hills(fartrees((.006,), 7), 95, 80, 14, 420, 41, 2000, (.006,), .5, sc=.02, col='#aab4c0'); v, f = grid(80, 90, lambda u, t: ((u - .5) * 420, 16 + 92 * t, .22 + .44 * t - .55 * smooth(39, 31, 16 + 92 * t) + .10 * fbm(u * 60, t * 16, .3, 3, 5))); mesh('field', v, f, haze(mat('far snow', '#a8b6c8', .9, spec=.05), .006, tint=(.84, .86, .92)))
    tag('back')
    # it is snowing, and the flash went off
    fk = mat('flake', '#f4f7fb', .7, thin=.5); fk2 = kit('flakes', [mesh('flake', *(lambda v, f: (v * (1 + .5 * vfbm(v[:, 0] * 1.5 + 5 * i, v[:, 1] * 1.5 + v[:, 2] * 2, 3, i))[:, None] * A3(1, .8, .6), f))(*grid(9, 7, lambda u, t: (np.cos(u * TAU) * np.sin(t * PI), np.sin(u * TAU) * np.sin(t * PI), np.cos(t * PI)))), fk) for i in range(4)]); n = 11000; y = -5.2 + 17 * r.random(n) ** 1.7; w = 1.2 + (y + 5.6) * .62; P = np.c_[.6 - (y + 5) * .09 + r.uniform(-1, 1, n) * w, y, r.uniform(-.1, 1, n) * (1.6 + (y + 5.6) * .62) + .25]; s1 = np.exp(r.normal(-6.4, .36, n)); k = np.hypot(P[:, 1] + 5.6, P[:, 0] - .8) > 1.35; FS = scatter('flakeS', P[k], r.uniform(0, 6, (k.sum(), 3)), s1[k], fk2); tag('air')
    cm = cam((.86, -5.6, 1.55), (-.86, 9, 1.42), 36, 8, (-1, 8.6, 1), -1); lamp('SPOT', (.93, -5.62, 1.72), 26, '#eef3ff', .02, (-.6, 6, 1.5)).data.spot_size = 1.5; fl_ = lamp('SPOT', (.93, -5.62, 1.72), 170, '#eef3ff', .02, (-.6, 6, 1.5)); fl_.data.spot_size = 1.5; lk = bpy.data.collections.new('lit by flash'); lk.objects.link(FS); fl_.light_linking.receiver_collection = lk; fl_['layer'] = 'air'  # most of the flash stops at the snowflakes
    for o in bpy.data.objects: o.hide_render = o.get('layer') == 'air'  # smoke and falling snow are alive in the room, the slide keeps still
LOOK['snow'] = dict(ev=-.30, warm=0., sat=1.05)


# ---- the same sets, taken apart ----------------------------------------------
# layer: (what the camera sees, what cuts it off without being seen, is the sky in it, what is not on the set at all)
PLAN = dict(
    snow=dict(back=(('back',), (), True, ('air',)), trees=(('trees',), ('ground',), False, ('air',)), ground=(('ground',), (), False, ('air',)), house=(('house',), ('ground',), False, ('air',)), glow=(('back', 'trees', 'ground', 'house'), (), True, ('air',)),
        whole=(('house',), ('ground',), False, ('air',)), door=(('back', 'trees', 'ground', 'house'), (), True, ('air',)), step=(('ground',), (), False, ('air',))),
    washing=dict(back=(('back', 'ground'), (), True, ('her',)), line=(('line',), ('ground',), False, ('her',)), sheets=(('sheets',), (), False, ('her',)), grass=(('grass',), ('ground',), False, ('her',)), shadow=(('sheets',), (), False, ())),
    lake=dict(back=(('back',), (), True, ()), water=(('water',), ('back',), False, ('heads',)), jetty=(('jetty',), ('water',), False, ()), boat=(('boat',), ('water',), False, ()), heads=(('heads',), ('water',), False, ())))
WIDER = 1.36  # 18 % more on every side
# pieces of the same frame, closer: world box (x, y, z ranges), pixels across, file
WALL = 8.90
CLOSE = dict(whole=((-5.45, 2.0), (8.0, 10.6), (-.35, 5.25), 2300, 'house'), door=((-2.35, 1.45), (WALL, WALL), (-.22, 2.62), 2200, 'door'), step=((-4.7, 1.9), (4.9, 9.0), (0., .25), 2200, 'step'))
PANES = ((-3.50, -2.44, .88, 1.96), (-1.88, -.82, .88, 1.96), (-.22, .70, .02, 1.96))  # glass and door, flat with the wall
LDIR = os.path.join(TMP, 'layers')


def shoot(path, border=None):
    s = bpy.context.scene; s.render.use_border = s.render.use_crop_to_border = bool(border)
    if border: s.render.border_min_x, s.render.border_max_x, s.render.border_min_y, s.render.border_max_y = border
    s.render.filepath = path; bpy.ops.render.render(write_still=True)
    import OpenImageIO as oiio
    i = oiio.ImageInput.open(path); got = {}; s = 0
    while i.seek_subimage(s, 0):  # since 5.x every pass is a part of its own
        names = i.spec().channelnames; a = i.read_image(s, 0, 0, len(names), 'float'); got.update({c: a[..., k] for k, c in enumerate(names)}); s += 1
    i.close(); at = lambda e: next(v for c, v in got.items() if e in c); return np.stack([at('Combined.' + c) for c in 'RGBA'], -1).astype(float), at('Depth')


def exr(name, rgba, z):
    import OpenImageIO as oiio
    h, w = z.shape; p = oiio.ImageSpec(w, h, 5, 'half'); p.channelnames = ('R', 'G', 'B', 'A', 'Z'); p.channelformats = ('half',) * 4 + ('float',); p.attribute('compression', 'zip'); o = oiio.ImageOutput.create(name); o.open(name, p); o.write_image(np.dstack([rgba, z]).astype('f')); o.close()


def close_up(s, raw, X, Y, Z, across):
    from bpy_extras.object_utils import world_to_camera_view as w2c
    keep = s.render.resolution_x, s.render.resolution_y; q = [w2c(s, s.camera, Vector((x, y, z))) for x in X for y in Y for z in Z]; x0, x1, y0, y1 = max(min(v.x for v in q), 0), min(max(v.x for v in q), 1), max(min(v.y for v in q), 0), min(max(v.y for v in q), 1)
    W = int(across / (x1 - x0)) // (2 if DRAFT else 1); H = round(W * keep[1] / keep[0]); a, b, c, d = int(x0 * W), int(x1 * W), int(y0 * H), int(y1 * H); s.render.resolution_x, s.render.resolution_y = W, H
    p, z = shoot(raw, ((a + .02) / W, (b + .02) / W, (c + .02) / H, (d + .02) / H)); h, w = z.shape; assert abs(w - (b - a)) < 2 and abs(h - (d - c)) < 2, (w, h, a, b, c, d); s.render.resolution_x, s.render.resolution_y = keep
    return p, z, [round(a / W, 6), round(1 - (c + h) / H, 6), round(w / W, 6), round(h / H, 6)]


def flat(s, z, box):
    """Glass and door take the distance of the wall, not of the room behind."""
    h, w = z.shape; c = s.camera; M = c.matrix_world; X, U, D, O = (np.array(v) for v in (M.col[0].xyz, M.col[1].xyz, -M.col[2].xyz, M.translation)); k = c.data.sensor_width / c.data.lens; y, x = np.mgrid[:h, :w]; u = (box[0] + (x + .5) / w * box[2] - .5) * k; v = (.5 - box[1] - (y + .5) / h * box[3]) * k * s.render.resolution_y / s.render.resolution_x
    d = D + u[..., None] * X + v[..., None] * U; t = (WALL - O[1]) / d[..., 1]; px, pz = O[0] + t * d[..., 0], O[2] + t * d[..., 2]; z = z.copy()
    for a, b, lo, hi in PANES: m = (px > a) & (px < b) & (pz > lo) & (pz < hi); z[m] = t[m]
    return z


def take_apart(scene, names):
    """One build of the set, one short render per layer. Colour is after the dye curve, without grain, vignette or dust."""
    import json
    s = reset(40); s.cycles.samples = 14 if DRAFT else 40; globals()[scene](); bpy.context.view_layer.update(); look = {k: v for k, v in LOOK[scene].items() if k in ('warm', 'sat', 'con')}; key = float(open(os.path.join(TMP, 'key-%s.txt' % scene)).read()); c = s.camera; c.data.lens /= WIDER; c.data.dof.aperture_fstop = 11; s.render.resolution_x, s.render.resolution_y = (1024, 683) if DRAFT else (2048, 1365); bpy.context.view_layer.use_pass_z = True
    f = s.render.image_settings; f.media_type = 'MULTI_LAYER_IMAGE'; f.file_format = 'OPEN_EXR_MULTILAYER'; f.color_depth = '32'; obs = list(s.collection.all_objects); M = c.matrix_world; os.makedirs(LDIR, exist_ok=True); jp = os.path.join(LDIR, scene + '.json'); info = json.load(open(jp)) if os.path.exists(jp) else {'layers': {}}; r3 = lambda v: [round(float(q), 6) for q in v]
    info.update(camera=dict(position=r3(M.translation), direction=r3(-M.col[2].xyz), up=r3(M.col[1].xyz), right=r3(M.col[0].xyz), focal_mm=c.data.lens, sensor_width_mm=c.data.sensor_width, sensor_fit='horizontal', slide_focal_mm=c.data.lens * WIDER), size=[s.render.resolution_x, s.render.resolution_y], slide_in_frame=[round(.5 - .5 / WIDER, 5), round(.5 + .5 / WIDER, 5)], units='metres, Z up; Z channel is distance along the view axis, 1e4 where there is nothing', colour='display-referred sRGB values after the dye curve, alpha premultiplied, no grain, vignette or dust')
    warm = [o for o in obs if o.type == 'LIGHT' and o.data.type == 'POINT' and scene == 'snow']; cold = [o for o in obs if o.type == 'LIGHT' and o not in warm]; lit = {m: m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value for m in bpy.data.materials if m.name in ('opal', 'bulb')}; bg = s.world.node_tree.nodes['Background'].inputs[1]
    develop = lambda a: np.dstack([dyes(a[..., :3] / np.maximum(a[..., 3:], 1e-4) * key, **look) * a[..., 3:], a[..., 3]])
    for n in names:
        t = time.time(); see, cut, air, off = PLAN[scene][n]; glow = n == 'glow'; s.render.film_transparent = not air; raw = os.path.join(LDIR, 'raw-%s-%s.exr' % (scene, n)); path = os.path.join(LDIR, '%s-%s.exr' % (scene, n))
        for o in obs: g = o.get('layer', 'light'); o.hide_render = g in off and o.type != 'EMPTY'; o.visible_camera = (g in see or g in cut) and o.type != 'LIGHT'; o.is_holdout = g in cut
        lamps = n in ('glow', 'door', 'step')
        for o in warm: o.hide_render = not lamps
        for o in cold: o.hide_render = glow or o.get('layer') in off
        for m, v in lit.items(): m.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = v if lamps else 0
        bg.default_value = 0 if glow else 1
        for m in [m for m in bpy.data.materials if m.node_tree]:  # haze carries daylight of its own
            for q in m.node_tree.nodes:
                if q.type == 'EMISSION': q.inputs['Strength'].default_value = 0 if glow else 1
        if n == 'shadow': wave_shadow(s, obs, info); json.dump(info, open(jp, 'w'), indent=1); continue
        if n in CLOSE:
            *where, across, file = CLOSE[n]; s.cycles.samples = 20 if DRAFT else 110 if n == 'door' else 64; a, z, box = close_up(s, raw, *where, across); s.cycles.samples = 14 if DRAFT else 40; os.remove(raw); z = np.where(z > 9e3, 1e4, z); z = z if n == 'step' else flat(s, z, box); exr(os.path.join(LDIR, 'snow-%s.exr' % file), develop(a), z)
            info['layers'][file] = dict(file='snow-%s.exr' % file, additive=False, lamps_baked=lamps, box=box, size=list(z.shape[::-1]), z=[round(float(q), 2) for q in np.percentile(z[a[..., 3] > .5], (1, 99))]); json.dump(info, open(jp, 'w'), indent=1); print('SLIDE', scene, n, z.shape, box, round(time.time() - t, 1), flush=True); continue
        a, z = shoot(raw); z = np.where(z > 9e3, 1e4, z); np.save(raw[:-4] + '.npy', np.dstack([a, z]).astype('f')); os.remove(raw)
        if glow:  # what the lamps add on top of the unlit slide
            b = np.zeros(a[..., :3].shape)
            for q in ('back', 'ground', 'trees', 'house'): p = os.path.join(LDIR, 'raw-snow-%s.npy' % q); e = np.load(p); b = b * (1 - e[..., 3:4]) + e[..., :3]
            d = np.clip(dyes((b + a[..., :3]) * key, **look) - dyes(b * key, **look), 0, 1); exr(path, np.dstack([d, np.ones(z.shape)]), z)
        elif n == 'sheets':  # five cloths that never overlap on screen, cut apart in the gaps
            from bpy_extras.object_utils import world_to_camera_view as w2c
            sh = sorted((o for o in obs if o.get('layer') == 'sheets'), key=lambda o: o.data.vertices[0].co.x); X = []
            for o in sh: q = [w2c(s, c, v.co).x for v in o.data.vertices]; X.append((min(q), max(q)))
            W = z.shape[1]; cuts = [0] + [int((X[i][1] + X[i + 1][0]) / 2 * W) for i in range(len(X) - 1)] + [W]; g = develop(a)
            for i in range(len(sh)): k = np.zeros(z.shape, bool); k[:, max(cuts[i], 0):max(cuts[i + 1], 0)] = True; exr(path[:-4] + '%d.exr' % i, g * k[..., None], np.where(k & (a[..., 3] > 0), z, 1e4)); info['layers']['sheets%d' % i] = dict(file='washing-sheets%d.exr' % i, additive=False)
        else: exr(path, develop(a), z)
        if n != 'sheets': info['layers'][n] = dict(file=os.path.basename(path), additive=glow, z=[round(float(q), 2) for q in np.percentile(z[a[..., 3] > .5], (1, 99))])
        json.dump(info, open(jp, 'w'), indent=1); print('SLIDE', scene, n, 'alpha %.3f' % a[..., 3].mean(), round(time.time() - t, 1), flush=True)


def wave_shadow(s, obs, info):
    """Only the sun, only the middle sheet: once without her, then once for each pose. Their ratio is the shadow."""
    from bpy_extras.object_utils import world_to_camera_view as w2c
    t = time.time(); s.world.node_tree.nodes['Background'].inputs[1].default_value = 0; s.cycles.samples = 48; s.cycles.use_adaptive_sampling = False; s.cycles.max_bounces = 3; sh = sorted((o for o in obs if o.get('layer') == 'sheets'), key=lambda o: o.data.vertices[0].co.x)[1]; q = [w2c(s, s.camera, v.co) for v in sh.data.vertices]; B = (min(v.x for v in q) - .004, max(v.x for v in q) + .004, min(v.y for v in q) - .004, max(v.y for v in q) + .004)
    for o in obs: o.visible_camera = o == sh; o.is_holdout = False
    her = [o for o in obs if o.get('layer') == 'her']; W, H = s.render.resolution_x, s.render.resolution_y; tmp = os.path.join(LDIR, 'raw-shadow.exr')
    for o in her: o.hide_render = True
    for o in obs:
        if o.get('layer') in ('back', 'line') or (o.get('layer') == 'sheets' and o != sh): o.hide_render = True
    base, z = shoot(tmp, B); L0 = base[..., :3].mean(-1); rows = []
    body = next(o for o in her if o.name == 'woman'); m = body.data.materials[0]; sway = [o for o in her if o != body]
    for o in sway: o.hide_render = False
    body.hide_render = True
    for p in [None, *range(8)]:
        v, f = sdfcard(lambda x, y: woman(x, y, p), -.46, .56, -.02, 2.10, .0045); w = mesh('pose', np.c_[v[:, 0] - .10, 2.50 - .10 * smooth(1.45, 1.9, v[:, 1]) + .12 * smooth(1.2, .5, v[:, 1]), v[:, 1]], f, m); w.visible_camera = False; a, _ = shoot(tmp, B); bpy.data.objects.remove(w); k = np.where(base[..., 3] > .02, 1 - np.clip(a[..., :3].mean(-1) / np.maximum(L0, 1e-5), 0, 1), 0); k = np.clip(k, 0, 1); name = 'washing-shadow%s.exr' % ('' if p is None else p); exr(os.path.join(LDIR, name), np.dstack([k, k, k, np.ones(k.shape)]), np.where(z > 9e3, 1e4, z)); rows.append(name)
    os.remove(tmp); h, w = z.shape; info['shadow'] = dict(files=rows, note='1 = in shadow; first is the slide itself, 0-7 loop as one wave', box=[int(B[0] * W), H - int(B[3] * H), w, h]); print('SLIDE washing shadow', w, h, round(time.time() - t, 1), flush=True)


# ---- developing --------------------------------------------------------------
def sheet(names):
    """The finished ones on one page; the last row stands in the middle."""
    W, H, G = 768, 512, 12; K = 2 if len(names) < 5 else 3; J = -(-len(names) // K); page = np.full((J * H + (J + 1) * G, K * W + (K + 1) * G, 4), .055); page[..., 3] = 1
    for i, n in enumerate(names):
        im = bpy.data.images.load(os.path.join(HERE, n + '.jpg')); im.colorspace_settings.name = 'Non-Color'; w, h = im.size; a = np.empty(w * h * 4, 'f'); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)[:H * 2, :W * 2].reshape(H, 2, W, 2, 4).mean((1, 3)); r, c = divmod(i, K); y, x = (J - 1 - r) * (H + G) + G, c * (W + G) + G + ((K * J - len(names)) * (W + G) // 2 if r == J - 1 else 0); page[y:y + H, x:x + W] = a
    save(page, os.path.join(HERE, 'sheet.jpg'), 88)


for n in [] if SHEET else NAMES:
    if LAYERS: scene, _, pick = n.partition(':'); R = np.random.default_rng(10 + len(scene)); take_apart(scene, pick.split(',') if pick else list(PLAN[scene])); continue
    t = time.time(); R = np.random.default_rng(10 + len(n)); run = n + ('-draft' if DRAFT else ''); raw = os.path.join(TMP, 'raw-' + run + '.exr')
    if not GRADE: s = reset(); globals()[n](); print('BUILT', n, round(time.time() - t, 1), flush=True); s.render.filepath = raw; bpy.ops.render.render(write_still=True)
    film(raw, os.path.join(TMP, 'draft-' + n + '.jpg') if DRAFT else os.path.join(HERE, n + '.jpg'), 3 + len(n), **LOOK.get(n, {})); print('SLIDE', run, round(time.time() - t, 1), flush=True)
if SHEET: sheet(NAMES or ALL)
