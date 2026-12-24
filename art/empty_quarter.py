"""blender -b --factory-startup -P empty_quarter.py -- <folder> [--only 1,2] [--size 1200] [--samples 96]

Empty Quarter: one thing stands in the sand, at one hour of the day. Distances are in metres."""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
import numpy as np

from stage import *

# object, what it is made of, hour, dune seed, where the sun is seen from the camera, how far away the thing stands
PIECES = [(*p['traits'], p['seed'], p['sun'], p['away']) for p in pieces('empty-quarter')]

# sun height, strength of the sky, exposure, haze colour
HOURS = {
    'Before dawn': (-3.4, 1.0, 3.5),
    'Sunrise': (5.5, 0.20, 0.35),
    'Morning': (21, 0.10, 0.1),
    'Noon': (58, 0.075, 0.0),
    'Afternoon': (33, 0.09, 0.05),
    'Sunset': (3.4, 0.24, 0.45),
    'Blue hour': (-2.4, 1.0, 2.35),
    'Night': (None, 1.0, 1.0),
}


def dunes(x, y, seed):
    """Long windward slopes that end in a sharp crest, crest lines that wander, and smaller dunes riding on them."""
    turn = 0.5 + 0.9 * math.sin(seed)
    u, v = x * math.cos(turn) + y * math.sin(turn), y * math.cos(turn) - x * math.sin(turn)
    u, v = u + 37 * seed, v - 53 * seed
    height = 5.0 * layered(u / 210, v / 260, seed, 3)
    for length, tall, bend, s in ((92, 11.5, 0.85, 1), (31, 2.6, 0.7, 2), (11, 0.55, 0.6, 3)):
        t = u / length + bend * layered(v / (1.7 * length), u / (5 * length), seed + 10 * s, 3)
        cell = np.floor(t)
        f = t - cell
        crest = 0.76
        shape = np.where(f < crest, (f / crest) ** 1.55, np.clip(1 - (f - crest) / (1 - crest), 0, 1) ** 1.12)
        size = np.clip(0.55 + 0.95 * noise(v / (2.3 * length) + 5.7 * cell, 3.1 * cell, seed + 10 * s + 5), 0.05, 1.2)
        height = height + tall * size * shape
    return height


def ground(seed):
    """Rings around the camera: close together near it, far apart at the horizon, and finer in front than behind."""
    away = 1.0 * 5200 ** (np.linspace(0, 1, 900) ** 0.92)
    turn = np.concatenate([np.linspace(-1.05, 1.05, 820), np.linspace(1.05, TAU - 1.05, 202)[1:-1]])
    x, y = (away[:, None] * np.sin(turn)).ravel(), (away[:, None] * np.cos(turn)).ravel()
    return mesh_from('sand', np.column_stack([x, y, dunes(x, y, seed)]), grid_faces(900, len(turn), closed=True))


def sand(tone='#d2894a'):
    mat, node = graph('sand')
    place = node('TexCoord', out='Object')
    far = node('CameraData', out='View Distance')
    near = node('MapRange', far, 3, 85, 1, 0)
    calm = node('TexNoise', vector=place, scale=0.06, detail=2)
    ripple = node('TexWave', vector=node('Mapping', place, (0, 0, 0), (0, 0, 0.45)), scale=1.55, distortion=node('MapRange', calm, 0.3, 0.7, 2.2, 5.5), detail=2.4, detail_scale=0.35, detail_roughness=0.55)
    grain = node('TexNoise', vector=place, scale=130, detail=2)
    bump = node('Bump', strength=node('Math', near, 0.75, settings={'operation': 'MULTIPLY'}), distance=0.055, height=ripple)
    bump = node('Bump', strength=node('Math', near, 0.35, settings={'operation': 'MULTIPLY'}), distance=0.004, height=grain, normal=bump)
    streak = node('TexNoise', vector=place, scale=0.22, detail=5, roughness=0.62)
    color = node('MixRGB', node('MapRange', streak, 0.35, 0.7, 0.0, 0.42), tone, '#a85f33')
    color = node('MixRGB', node('MapRange', grain, 0.4, 0.75, 0, 0.25), color, '#eab987')
    node('OutputMaterial', node('BsdfPrincipled', base_color=color, roughness=0.92, normal=bump, specular_ior_level=0.18, sheen_weight=0.25, sheen_roughness=0.6, sheen_tint='#ffd9b0'))
    return mat


def heavens(hour, bearing):
    elevation, strength, exposure = HOURS[hour]
    node = world()
    bpy.context.scene.view_settings.exposure = exposure
    if elevation is None:
        up = node('SeparateXYZ', node('TexCoord', out='Generated'), out=2)
        fade = node('MapRange', up, 0.0, 0.55, 0, 1)
        color = node('MixRGB', fade, '#2c3f7a', '#050a1e')
        cells = node('TexVoronoi', vector=node('TexCoord', out='Generated'), scale=260, settings={'feature': 'F1'})
        dots = math_node(node, 'MULTIPLY', node('MapRange', cells, 0.02, 0.085, 1, 0), node('MapRange', node('TexNoise', vector=node('TexCoord', out='Generated'), scale=90), 0.40, 0.78, 0, 9))
        stars = node('MixRGB', 1.0, color, node('CombineXYZ', dots, dots, dots), settings={'blend_type': 'ADD'})
        node('OutputWorld', node('Background', stars, 0.42))
        sunlight(34, -118, 0.42, '#a9c0ff', 0.6)
        return
    sky = node('TexSky')
    texture = sky.node
    kinds = [i.identifier for i in texture.bl_rna.properties['sky_type'].enum_items]
    texture.sky_type = next(k for k in ('MULTIPLE_SCATTERING', 'NISHITA', 'SINGLE_SCATTERING') if k in kinds)
    texture.sun_elevation, texture.sun_rotation = math.radians(elevation), math.radians(bearing)
    texture.sun_disc, texture.sun_size, texture.sun_intensity = elevation > 0, math.radians(0.9), 0.9
    texture.altitude, texture.air_density = 60, 1.15
    for name in ('dust_density', 'aerosol_density'):
        if hasattr(texture, name):
            setattr(texture, name, 1.9)
    node('OutputWorld', node('Background', sky, strength))


def solid(kind, hour, moon=False):
    looks = {
        'Plaster': dict(color='#efe6d8', roughness=0.75),
        'Mirror': dict(color='#f4f4f6', roughness=0.02, metallic=1.0),
        'Obsidian': dict(color='#07070a', roughness=0.06, coat_weight=1.0, coat_roughness=0.02),
        'Brass': dict(color='#e0a64a', roughness=0.16, metallic=1.0),
        'Linen': dict(color='#f4ead9', roughness=0.9),
        'Madder red': dict(color='#b3261c', roughness=0.85),
        'Amber glass': dict(color='#ffb04a', roughness=0.0, transmission_weight=1.0, ior=1.45),
        'Cobalt glass': dict(color='#4a74ff', roughness=0.0, transmission_weight=1.0, ior=1.45),
    }
    if kind == 'Light':
        bright = 2 ** HOURS[hour][2]
        return lamp('light', '#ffe2b0', 1.5 / bright, 24 / bright, 0.75) if moon else lamp('light', '#ffc27a', 3.4 / bright, 26 / bright)
    if kind in ('Linen', 'Madder red'):
        mat, node = graph(kind)
        color = looks[kind]['color']
        weave = node('Bump', strength=0.25, distance=0.01, height=node('TexNoise', vector=node('TexCoord', out='Object'), scale=70, detail=3))
        node('OutputMaterial', node('MixShader', 0.42, node('BsdfDiffuse', color, normal=weave), node('BsdfTranslucent', color)))
        return mat
    if kind in ('Stone', 'Plaster'):
        mat, node = graph(kind)
        place = node('TexCoord', out='Object')
        rough = node('TexNoise', vector=place, scale=3.2, detail=9, roughness=0.62)
        base, dark = ('#efe6d8', '#cbb9a2') if kind == 'Plaster' else ('#b7a08a', '#6d5a4c')
        color = node('MixRGB', node('MapRange', rough, 0.38, 0.68, 0, 1 if kind == 'Stone' else 0.45), base, dark)
        node('OutputMaterial', node('BsdfPrincipled', base_color=color, roughness=0.8, normal=node('Bump', strength=0.35, distance=0.05, height=rough)))
        return mat
    return material(kind, **looks[kind])


def portal(seen, cast):
    """Behind the door it is always the last minute of a sunset."""
    mat, node = graph('portal')
    high = node('SeparateXYZ', node('TexCoord', out='Object'), out=1)
    tone = node('ValToRGB', node('MapRange', high, -0.6, 4.9, 0, 1))
    ramp = tone.node.color_ramp
    for stop, color in ((0.22, '#ffb14a'), (0.5, '#ff7a35'), (0.78, '#d8457a')):
        ramp.elements.new(stop).color = srgb(color)
    ramp.elements[0].color, ramp.elements[-1].color = srgb('#ffe9b8'), srgb('#5a3aa8')
    direct = node('LightPath', out='Is Camera Ray')
    node('OutputMaterial', node('MixShader', direct, node('Emission', '#ffb667', cast), node('Emission', tone, seen)))
    return mat


def slab(name, rings, depth, mat, bevel=0.03):
    """A flat outline, holes included, stood upright and given a thickness."""
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions, curve.fill_mode, curve.extrude, curve.bevel_depth, curve.bevel_resolution = '2D', 'BOTH', depth / 2, bevel, 3
    for ring in rings:
        line = curve.splines.new('POLY')
        line.points.add(len(ring) - 1)
        line.points.foreach_set('co', [v for x, y in ring for v in (x, y, 0, 1)])
        line.use_cyclic_u = True
    obj = add(name, curve, mat)
    obj.rotation_euler.x = math.pi / 2
    return obj


def box(name, size, mat, soft=0.04):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = add(name, mesh, mat)
    edge = obj.modifiers.new('bevel', 'BEVEL')
    edge.width, edge.segments = soft, 3
    return obj


def ball(name, radius, mat, rough=0.0, seed=0, flat=(1, 1, 1), fine=256):
    a = np.linspace(0, math.pi, fine // 2)[:, None]
    b = np.arange(fine) / fine * TAU
    spot = np.stack(np.broadcast_arrays(np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)), -1).reshape(-1, 3)
    if rough:
        spot = spot * (1 + rough * layered(spot[:, 0] * 1.4 + 3 * spot[:, 2], spot[:, 1] * 1.4 + 5, seed, 4))[:, None]
    return add(name, mesh_from(name, spot * radius * np.array(flat), grid_faces(fine // 2, fine, closed=True)), mat)


def crater_moon(radius, mat, seed):
    fine = 512
    a = np.linspace(0, math.pi, fine // 2)[:, None]
    b = np.arange(fine) / fine * TAU
    spot = np.stack(np.broadcast_arrays(np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)), -1).reshape(-1, 3)
    rng = np.random.default_rng(seed)
    lift = 0.012 * layered(spot[:, 0] * 3, spot[:, 1] * 3 + 4 * spot[:, 2], seed, 5)
    for size in rng.pareto(2.2, 170) * 0.035 + 0.025:
        middle = rng.normal(size=3)
        middle /= np.linalg.norm(middle)
        d = np.linalg.norm(spot - middle, axis=1) / min(size, 0.42)
        bowl = np.where(d < 1, (d ** 2 - 1) * 0.55, 0) + 0.32 * np.exp(-((d - 1) / 0.22) ** 2)
        lift += min(size, 0.42) * 0.13 * bowl
    return add('moon', mesh_from('moon', spot * radius * (1 + lift)[:, None], grid_faces(fine // 2, fine, closed=True)), mat)


def stand(kind, made_of, hour, seed, x, y, z):
    """Puts the thing on the sand and returns how high the camera should look."""
    if kind == 'Nothing':
        return 1.0
    mat, bright = solid(made_of, hour, kind == 'Moon'), 2 ** HOURS[hour][2]
    arc = lambda r, h, n=40: [(r * math.cos(t), h + r * math.sin(t)) for t in np.linspace(0, math.pi, n)]
    turn = math.radians(-14 + 9 * math.sin(3 * seed))
    if kind == 'Arch':
        parts = [slab('arch', [[(3.1, -1.5), (3.1, 7.4), (-3.1, 7.4), (-3.1, -1.5), (-1.55, -1.5), *reversed(arc(1.55, 3.9)), (1.55, -1.5)]], 1.9, mat)]
        top = 3.4
        if made_of == 'Obsidian':
            light = add('lamp', bpy.data.lights.new('lamp', 'POINT'), at=(0, 0, 2.6))
            light.data.energy, light.data.color, light.data.shadow_soft_size = 1500, srgb('#ffb765')[:3], 0.5
            parts.append(light)
    elif kind == 'Door':
        parts = [slab('frame', [[(-1.75, -1), (1.75, -1), (1.75, 5.2), (-1.75, 5.2)], [(-1.45, -0.98), (1.45, -0.98), (1.45, 4.9), (-1.45, 4.9)]], 0.5, solid('Obsidian', hour)),
                 slab('light', [[(-1.44, -0.98), (1.44, -0.98), (1.44, 4.88), (-1.44, 4.88)]], 0.05, portal(1.9 / bright, 22 / bright), bevel=0)]
        top = 2.5
    elif kind == 'Ring':
        a, b = np.linspace(0, TAU, 256, endpoint=False), np.linspace(0, TAU, 48, endpoint=False)
        big, thin = 3.3, 0.13 if made_of == 'Light' else 0.30
        spot = np.stack([(big + thin * np.cos(b)) * np.cos(a)[:, None], np.broadcast_to(thin * np.sin(b), (256, 48)), (big + thin * np.cos(b)) * np.sin(a)[:, None] + big * 0.80], -1).reshape(-1, 3)
        q = np.arange(256 * 48).reshape(256, 48)
        faces = np.stack([q, np.roll(q, -1, 0), np.roll(np.roll(q, -1, 0), -1, 1), np.roll(q, -1, 1)], -1).reshape(-1, 4)
        parts, top = [add('ring', mesh_from('ring', spot, faces), mat)], 2.9
    elif kind == 'Disc':
        line = [(0, -0.09), (3.25, -0.09), (3.25, -0.09), (3.31, -0.06), (3.33, 0), (3.31, 0.06), (3.25, 0.09), (3.25, 0.09), (0, 0.09)]
        disc = add('disc', lathe('disc', line, 256), mat)
        disc.rotation_euler.x, disc.location.z = math.radians(82), 2.7
        parts, top = [disc], 2.8
    elif kind == 'Sphere':
        parts, top = [ball('sphere', 2.9, mat)], 1.9
        parts[0].location.z = 1.95
    elif kind == 'Moon':
        parts, top = [crater_moon(4.6, mat, seed)], 3.4
        parts[0].location.z = 3.5
    elif kind == 'Monolith':
        parts, top = [box('monolith', (2.1, 0.62, 8.2), mat)], 3.3
        parts[0].location.z = 2.9
    elif kind == 'Stair':
        parts = []
        for i in range(11):
            step = box('step', (3.0, 0.62, 0.42 * (i + 1) + 2), mat, 0.02)
            step.location = (0, 0.62 * i - 3, 0.42 * (i + 1) / 2 - 1)
            parts.append(step)
        turn, top = math.radians(62), 2.4
    elif kind == 'Cairn':
        parts, high = [], -0.35
        rng = np.random.default_rng(seed)
        for i, r in enumerate((1.75, 1.38, 1.12, 0.84, 0.6, 0.4)):
            flat = 0.55 + 0.12 * rng.random()
            stone = ball('stone', r, mat, 0.16 if made_of == 'Stone' else 0.05, seed + i, (1, 0.94, flat))
            high += r * flat * 0.96
            stone.location, stone.rotation_euler.z = (0.10 * rng.normal() * r, 0.05 * rng.normal(), high), rng.random() * TAU
            high += r * flat * 0.92
            parts.append(stone)
        top = 2.4
    elif kind == 'Sail':
        s, t = np.meshgrid(np.linspace(0, 1, 120), np.linspace(0, 1, 160))
        wide = 5.4 * (1 - t) ** 0.92
        px = -2.4 + s * wide + 1.5 * t
        belly = 1.25 * np.sin(math.pi * np.clip(s, 0, 1)) * (1 - t) ** 0.6 * (0.35 + 0.65 * np.sin(math.pi * np.clip(t + 0.12, 0, 1)))
        folds = 0.05 * np.sin(26 * s + 7 * t) * (1 - s) + 0.05 * layered(4 * s, 3 * t, seed, 3)
        spot = np.stack([px, belly + folds, 0.5 + 8.4 * t + 0.35 * s * (1 - t)], -1).reshape(-1, 3)
        parts = [add('sail', mesh_from('sail', spot, grid_faces(160, 120)), mat)]
        mast = add('mast', lathe('mast', [(0, -2), (0.11, -2), (0.11, -2), (0.09, 9.6), (0.09, 9.6), (0, 9.7)], 32), material('wood', '#4a2f1d', 0.6))
        mast.location, mast.rotation_euler.y = (-2.5, 0.0, 0), math.radians(9.5)
        parts.append(mast)
        top = 3.9
    root = add('root', None, at=(x, y, z))
    root.rotation_euler.z = turn
    for part in parts:
        part.parent = root
    return top


def clear_spot(seed, eye, away):
    """The best place to stand near the wished distance: in full view, not behind a crest."""
    best, spot = -9, (0, away)
    steps = np.linspace(0.06, 0.97, 60)
    for y in np.linspace(0.8, 1.3, 11) * away:
        for x in np.linspace(-0.17, 0.17, 9) * away:
            foot = float(dunes(np.array([x]), np.array([y]), seed)[0])
            clear = np.min(eye + (foot + 0.15 - eye) * steps - dunes(x * steps, y * steps, seed))
            score = min(clear, 0.35) - 0.35 * abs(y / away - 1) - 0.6 * abs(abs(x) / away - 0.07) + 0.02 * min(foot - eye, 3)
            if score > best:
                best, spot = score, (float(x), float(y))
    return spot


def piece(number, size, samples):
    kind, made_of, hour, seed, bearing, away = PIECES[number - 1]
    scene = stage(size, samples)
    add('sand', ground(seed), sand())
    heavens(hour, bearing)
    at = lambda x, y: float(dunes(np.array([float(x)]), np.array([float(y)]), seed)[0])
    eye = max(at(dx, dy) for dx in (-1, 0, 1) for dy in (0.5, 2, 4)) + 1.7
    side, away = clear_spot(seed, eye, away)
    foot = at(side, away)
    top = stand(kind, made_of, hour, seed, side, away, foot - 0.12)
    camera((0, 0, eye), (side * 0.72, away, foot + top + 0.06 * away), 37, 5.6, (side, away, foot + top))
    return scene


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder')
    parser.add_argument('--only')
    parser.add_argument('--size', type=int, default=1200)
    parser.add_argument('--samples', type=int, default=96)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    os.makedirs(args.folder, exist_ok=True)
    for n in [int(v) for v in args.only.split(',')] if args.only else range(1, len(PIECES) + 1):
        piece(n, args.size, args.samples)
        shoot(os.path.join(args.folder, f'{n}.png'))
