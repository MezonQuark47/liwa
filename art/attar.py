"""blender -b --factory-startup -P attar.py -- <folder> [--only 1,2] [--size 1200] [--samples 128]

Attar: perfume bottles in window light. One unit is ten centimetres."""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

from stage import *

# silhouette, cut, scent, stopper, wall behind it, what the light comes through
PIECES = [(*p['traits'][:4], p['wall'], p['traits'][4]) for p in pieces('attar')]

SCENTS = {
    'Amber': ('#ff9a2e', '#fff1df'), 'Rose': ('#ff5f7f', '#ffeef0'), 'Oud': ('#8a3312', '#f7e6d8'), 'Jasmine': ('#ffe79a', '#fffdf4'),
    'Iris': ('#8f7bff', '#f1eeff'), 'Sea': ('#2fb7c9', '#ecfbfd'), 'Saffron': ('#ff6a1a', '#fff0e2'), 'Mint': ('#4fc58a', '#effbf4'),
}

# Half outlines, (radius, height), from the foot to the shoulder. A point given twice stays an edge.
BODIES = {
    'Onion': [(0, 0), (0.62, 0), (0.62, 0), (0.74, 0.05), (0.98, 0.42), (1.02, 0.78), (0.82, 1.20), (0.44, 1.48), (0.22, 1.70), (0.17, 1.92), (0.17, 1.92)],
    'Column': [(0, 0), (0.60, 0), (0.60, 0), (0.66, 0.06), (0.66, 0.12), (0.66, 1.75), (0.64, 1.86), (0.50, 1.97), (0.25, 2.01), (0.18, 2.05), (0.18, 2.2), (0.18, 2.2)],
    'Drop': [(0, 0), (0.50, 0), (0.50, 0), (0.66, 0.05), (0.86, 0.34), (0.86, 0.68), (0.62, 1.22), (0.34, 1.72), (0.19, 2.10), (0.16, 2.3), (0.16, 2.3)],
    'Disc': [(0, 0), (0.42, 0), (0.42, 0), (0.60, 0.05), (1.02, 0.55), (1.10, 0.95), (0.98, 1.42), (0.62, 1.78), (0.26, 1.90), (0.18, 1.96), (0.18, 2.12), (0.18, 2.12)],
    'Dome': [(0, 0), (0.92, 0), (0.92, 0), (0.98, 0.05), (0.98, 0.14), (0.95, 0.66), (0.78, 1.14), (0.44, 1.44), (0.22, 1.52), (0.18, 1.57), (0.18, 1.72), (0.18, 1.72)],
    'Amphora': [(0, 0), (0.40, 0), (0.40, 0), (0.44, 0.05), (0.38, 0.16), (0.42, 0.28), (0.74, 0.74), (0.88, 1.24), (0.78, 1.62), (0.42, 1.86), (0.20, 1.98), (0.17, 2.2), (0.17, 2.2)],
    'Block': [(0, 0), (0.78, 0), (0.78, 0), (0.86, 0.07), (0.86, 0.16), (0.86, 1.30), (0.82, 1.42), (0.62, 1.52), (0.27, 1.56), (0.19, 1.60), (0.19, 1.76), (0.19, 1.76)],
    'Moon': [(0, 0), (0.44, 0), (0.44, 0), (0.60, 0.04), (0.96, 0.44), (1.06, 0.92), (0.96, 1.40), (0.60, 1.80), (0.26, 1.90), (0.17, 1.98), (0.17, 2.12), (0.17, 2.12)],
}
FLAT = {'Disc': 0.42, 'Moon': 1.0}


def clear(name, color, ior, deep=0.0):
    """Glass that also lets the lamp through, in its own colour, so the shadow is lit like a real bottle's."""
    mat, node = graph(name)
    body = node('BsdfPrincipled', base_color=color, roughness=0.0, ior=ior, transmission_weight=1.0)
    path = math_node(node, 'MAXIMUM', node('LightPath', out='Is Shadow Ray'), node('LightPath', out='Is Diffuse Ray'))
    node('OutputMaterial', node('MixShader', path, body, node('BsdfTransparent', color)))
    return mat


def inside(profile, wall, foot, top):
    """The hollow of a bottle: the same outline, a wall thinner, starting above a heavy glass foot."""
    line = np.array([p for p in profile if p[1] < top])
    out = [(0.0, foot)]
    for r, z in line:
        if z > foot * 0.9 and r - wall > 0.03:
            out.append((r - wall, max(z, foot + 0.02)))
    r = np.interp(top, [z for _, z in out], [r for r, _ in out])
    return np.array(out + [(r, top), (r, top)])


def flip(mesh):
    mesh.flip_normals()
    return mesh


def wall_and_floor(color):
    bend = [(1.6 + 2.6 * math.sin(a), 2.6 - 2.6 * math.cos(a)) for a in np.linspace(0, math.pi / 2, 40)]
    line = [(-14, 0), *bend, (4.2, 16)]
    verts = [(x, y, z) for y, z in line for x in (-16, 16)]
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(line) - 1)]
    mat, node = graph('wall')
    plaster = node('TexNoise', vector=node('TexCoord', out='Object'), scale=2.2, detail=8, roughness=0.62)
    fine = node('TexNoise', vector=node('TexCoord', out='Object'), scale=38, detail=4)
    tone = node('MixRGB', node('MapRange', plaster, 0.35, 0.7, 0, 0.16), color, '#ffffff', settings={'blend_type': 'SOFT_LIGHT'})
    bump = node('Bump', strength=0.12, distance=0.04, height=plaster, normal=node('Bump', strength=0.08, distance=0.01, height=fine))
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, roughness=0.62, normal=bump, specular_ior_level=0.3))
    add('wall', mesh_from('wall', verts, faces), mat)


def lattice(at, aim_at):
    """A carved screen between the lamp and the wall: rows of eight-pointed stars."""
    curve = bpy.data.curves.new('lattice', 'CURVE')
    curve.dimensions, curve.fill_mode, curve.extrude = '2D', 'BOTH', 0.02
    rings = [[(-6, -6), (6, -6), (6, 6), (-6, 6)]]
    step = 0.62
    for i in range(-7, 8):
        for j in range(-7, 8):
            cx, cy = i * step, j * step
            star = [(cx + r * math.cos(a), cy + r * math.sin(a)) for k in range(16) for r, a in [((0.265 if k % 2 == 0 else 0.185), k * TAU / 16)]]
            rings.append(star)
            rings.append([(cx + step / 2 + 0.105 * math.cos(a), cy + step / 2 + 0.105 * math.sin(a)) for a in np.linspace(0, TAU, 5)[:-1]])
    outline(curve, rings)
    obj = add('lattice', curve, material('wood', '#000000', 1.0))
    aim(obj, at, aim_at)
    obj.visible_camera = obj.visible_glossy = obj.visible_transmission = False


def outline(curve, rings):
    for ring in rings:
        line = curve.splines.new('POLY')
        line.points.add(len(ring) - 1)
        line.points.foreach_set('co', [v for x, y in ring for v in (x, y, 0, 1)])
        line.use_cyclic_u = True


def palm(at, aim_at, seed):
    """Two fronds close to the lamp. Only their shadow is ever seen."""
    curve = bpy.data.curves.new('palm', 'CURVE')
    curve.dimensions, curve.fill_mode, curve.extrude = '2D', 'BOTH', 0.002
    rng = np.random.default_rng(seed)
    leaves = []
    for x0, y0, lean, long in ((-2.4, -2.3, 0.95, 4.6), (2.6, -2.0, 2.25, 4.2), (-2.6, 1.6, -0.15, 3.6)):
        for t in np.linspace(0.12, 1, 24):
            bend = lean + 0.5 * t
            px, py = x0 + long * t * math.cos(lean + 0.25 * t), y0 + long * t * math.sin(lean + 0.25 * t)
            for side in (-1, 1):
                a = bend + side * (0.85 - 0.45 * t) + 0.05 * rng.normal()
                size = 1.25 * math.sin(math.pi * (0.18 + 0.78 * t)) + 0.1
                nx, ny = -math.sin(a), math.cos(a)
                spine = [(px + size * s * math.cos(a), py + size * s * math.sin(a), 0.055 * math.sin(math.pi * s ** 0.7)) for s in np.linspace(0, 1, 9)]
                leaves.append([(x + nx * w, y + ny * w) for x, y, w in spine] + [(x - nx * w, y - ny * w) for x, y, w in reversed(spine[1:-1])])
    for leaf in leaves:
        part = curve if leaf is leaves[0] else None
        if part is None:
            part = bpy.data.curves.new('leaf', 'CURVE')
            part.dimensions, part.fill_mode, part.extrude = '2D', 'BOTH', 0.002
        outline(part, [leaf])
        obj = add('leaf', part, material('leaf', '#000000', 1.0) if leaf is leaves[0] else bpy.data.materials['leaf'])
        aim(obj, at, aim_at)
        obj.visible_camera = obj.visible_glossy = obj.visible_transmission = False


def window(at, aim_at):
    curve = bpy.data.curves.new('window', 'CURVE')
    curve.dimensions, curve.fill_mode, curve.extrude = '2D', 'BOTH', 0.02
    rings = [[(-6, -6), (6, -6), (6, 6), (-6, 6)]]
    for cx in (-1.32, 0, 1.32):
        arch = [(cx + 0.52 * math.cos(a), 0.85 + 0.52 * math.sin(a) * 1.25) for a in np.linspace(0, math.pi, 30)]
        rings.append([(cx + 0.52, -2.1), *arch, (cx - 0.52, -2.1)])
    outline(curve, rings)
    obj = add('window', curve, material('frame', '#000000', 1.0))
    aim(obj, at, aim_at)
    obj.visible_camera = obj.visible_glossy = obj.visible_transmission = False


def stopper(kind, neck):
    gold = material('gold', '#e8b45a', 0.14, metallic=1.0)
    collar = [(0, neck - 0.10), (0.215, neck - 0.10), (0.215, neck - 0.10), (0.235, neck - 0.08), (0.235, neck + 0.05), (0.215, neck + 0.07), (0.215, neck + 0.07), (0, neck + 0.07)]
    add('collar', lathe('collar', collar, 96), gold)
    base = neck + 0.07
    if kind == 'Gold spire':
        line = catmull([(0, 0), (0.17, 0), (0.17, 0), (0.20, 0.05), (0.11, 0.13), (0.09, 0.17), (0.21, 0.30), (0.24, 0.42), (0.14, 0.62), (0.05, 0.86), (0.028, 1.12), (0.0, 1.22)], 12)
        add('spire', lathe('spire', line + [0, base], 96), gold)
    elif kind == 'Gold ball':
        line = [(0.27 * math.sin(a), 0.29 - 0.27 * math.cos(a)) for a in np.linspace(0, math.pi, 60)]
        add('ball', lathe('ball', np.array(line) + [0, base], 96, ribs=18, depth=0.10), gold)
    elif kind == 'Pearl':
        line = [(0.29 * math.sin(a), 0.29 - 0.29 * math.cos(a)) for a in np.linspace(0, math.pi, 70)]
        pearl = material('pearl', '#f3e9dc', 0.16, coat_weight=1.0, coat_roughness=0.04, sheen_weight=0.35, sheen_tint='#ffd2dd', subsurface_weight=0.15, thin_film_thickness=420.0, thin_film_ior=1.6)
        add('pearl', lathe('pearl', np.array(line) + [0, base + 0.01], 96), pearl)
    elif kind == 'Onyx':
        line = catmull([(0, 0), (0.15, 0), (0.15, 0), (0.27, 0.12), (0.31, 0.30), (0.24, 0.46), (0.24, 0.46), (0, 0.50)], 12)
        add('onyx', lathe('onyx', line + [0, base], 10, soft=False), material('onyx', '#08080b', 0.05, coat_weight=1.0, coat_roughness=0.02))
    else:
        line = [(0, 0), (0.13, 0), (0.34, 0.26), (0.36, 0.36), (0.22, 0.60), (0, 0.66)]
        add('crystal', lathe('crystal', np.array(line) + [0, base], 8, soft=False), clear('crystal', '#ffffff', 1.62))


def glow_card(level, wide):
    """A soft light behind the scent. Only the glass sees it, so the liquid glows from within and its edges stay dark."""
    mat, node = graph('card')
    place = node('Mapping', node('TexCoord', out='Object'), (0, 0, 0), (0, 0, 0), (1 / (0.92 * wide), 1, 1 / (0.62 * level)))
    near = node('MapRange', node('VectorMath', place, out='Value', settings={'operation': 'LENGTH'}), 0.0, 1.0, 1, 0, settings={'interpolation_type': 'SMOOTHERSTEP'})
    seen = math_node(node, 'MULTIPLY', node('LightPath', out='Is Transmission Ray'), near)
    node('OutputMaterial', node('MixShader', seen, node('BsdfTransparent'), node('Emission', '#fff0da', 1.55)))
    card = add('card', mesh_from('card', [(-2, 0, -2), (2, 0, -2), (2, 0, 2), (-2, 0, 2)], [(0, 1, 2, 3)]), mat, at=(0.10 * wide, 1.15, 0.40 * level))
    card.visible_camera = card.visible_shadow = card.visible_diffuse = card.visible_glossy = False


def piece(number, size, samples):
    body, cut, scent, top, paint, light = PIECES[number - 1]
    scene = stage(size, samples, exposure=0.15)
    wall_and_floor(paint)
    line = catmull(BODIES[body], 16)
    neck, squash = line[-1][1], FLAT.get(body, 1.0)
    how = {'Smooth': dict(sides=192), 'Fluted': dict(sides=576, ribs=36, depth=0.085), 'Faceted': dict(sides=10, soft=False)}[cut]
    liquid, tint = SCENTS[scent]
    parts = [add('glass', lathe('glass', np.vstack([line, [0, neck]]), squash=squash, **how), clear('glass', tint, 1.48))]
    foot, level = 0.20, 0.62 * neck
    hollow = inside(line, 0.085, foot, neck - 0.02)
    plain = dict(sides=how['sides'] if cut == 'Faceted' else 192, soft=cut != 'Faceted')
    parts.append(add('hollow', flip(lathe('hollow', np.vstack([hollow, [0, neck - 0.02]]), squash=squash, **plain)), clear('air', tint, 1.48)))
    wet = inside(line, 0.083, foot - 0.002, level)
    parts.append(add('scent', lathe('scent', np.vstack([wet, [0, level]]), squash=squash, **plain), clear('scent', liquid, 1.36)))
    turn = math.radians(18 if cut == 'Faceted' else 0) + (math.radians(-16) if squash < 1 else 0)
    for part in parts:
        part.rotation_euler.z = turn
    stopper(top, neck)
    glow_card(level, max(r for r, _ in line))

    key_at, key_to = (-6.2, -5.4, 6.4), (0.5, 0.9, 1.2)
    screen_at = [k + (t - k) * 0.52 for k, t in zip(key_at, key_to)]
    lampe = bpy.data.lights.new('key', 'SPOT')
    lampe.energy, lampe.color, lampe.spot_size, lampe.spot_blend, lampe.shadow_soft_size = 6400, srgb('#ffe2ba')[:3], math.radians(62), 0.5, 0.07
    aim(add('key', lampe), key_at, key_to)
    {'Lattice': lattice, 'Window': window}.get(light, lambda a, b: palm(a, b, number))(screen_at, key_to)
    softbox('rim', (4.6, 1.8, 3.4), (0, 0, 1.1), (1.0, 4.2), 210, '#fff4e6')
    softbox('strip', (-3.2, -1.2, 2.2), (0, 0, 1.2), (0.35, 3.4), 60, '#ffffff')
    softbox('sky', (0, -4, 9), (0, 0.5, 0.5), (8, 8), 150, '#cfe0ff')
    node = world()
    node('OutputWorld', node('Background', '#fff3e4', 0.16))
    tall = neck + (1.3 if top == 'Gold spire' else 0.72)
    camera((0.0, -13.5, 2.5), (0, 0, tall * 0.485), 92 * 2.95 / max(tall, 2.6), 4.5, (0, -0.6, 1.0))
    return scene


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder')
    parser.add_argument('--only')
    parser.add_argument('--size', type=int, default=1200)
    parser.add_argument('--samples', type=int, default=128)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    os.makedirs(args.folder, exist_ok=True)
    for n in [int(v) for v in args.only.split(',')] if args.only else range(1, len(PIECES) + 1):
        piece(n, args.size, args.samples)
        shoot(os.path.join(args.folder, f'{n}.png'))
