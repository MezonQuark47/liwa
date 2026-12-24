"""blender -b --factory-startup -P dana.py -- <folder> [--only 1,2] [--size 1200] [--samples 160]

Dana: the word pearl divers of the Gulf kept for the finest pearl of a season. One unit is one centimetre."""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

from stage import *

# where it lies, shape, colour, colour of the bed
PIECES = [(*p['traits'], p['paint']) for p in pieces('dana')]

# body colour, colour of the lustre, thickness of the thin film that makes it shimmer
PEARLS = {
    'Cream': ('#f1e2cb', '#ffd9c4', 400), 'White': ('#f3f0ea', '#dfe6ff', 360), 'Rose': ('#eec7bd', '#ffc4dd', 430), 'Gold': ('#dfae5a', '#ffe0a0', 380),
    'Silver': ('#b9bcc2', '#d6ecff', 420), 'Peacock': ('#2f3b3a', '#8dffc9', 520),
}


def pearl_surface(kind):
    body, shine, film = PEARLS[kind]
    mat, node = graph('pearl')
    facing = node('LayerWeight', blend=0.42, out='Facing')
    cloud = node('TexNoise', vector=node('TexCoord', out='Object'), scale=1.7, detail=3)
    if kind == 'Peacock':
        tone = node('ValToRGB', math_node(node, 'ADD', facing, node('MapRange', cloud, 0.3, 0.7, -0.12, 0.12)))
        ramp = tone.node.color_ramp
        for stop, color in ((0.35, '#2f5a4d'), (0.62, '#6c3f63')):
            ramp.elements.new(stop).color = srgb(color)
        ramp.elements[0].color, ramp.elements[-1].color = srgb('#161d1f'), srgb('#7f8f6a')
    else:
        # The overtone sits in a ring between the middle and the edge, as it does on a real pearl.
        tone = node('ValToRGB', math_node(node, 'ADD', facing, node('MapRange', cloud, 0.3, 0.7, -0.08, 0.08)))
        ramp = tone.node.color_ramp
        for stop, color in ((0.30, body), (0.55, shine), (0.76, '#cfe3da' if kind != 'Gold' else '#c98b4a')):
            ramp.elements.new(stop).color = srgb(color)
        ramp.elements[0].color, ramp.elements[-1].color = srgb(body), srgb('#b9aeb4' if kind != 'Gold' else '#8f5a2a')
    film_depth = node('MapRange', cloud, 0.3, 0.7, film * 0.8, film * 1.25)
    skin = node('Bump', strength=0.05, distance=0.02, height=node('TexNoise', vector=node('TexCoord', out='Object'), scale=5, detail=5))
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, roughness=0.34, normal=skin, ior=1.55, coat_weight=0.85, coat_roughness=0.11, coat_ior=1.55,
                                subsurface_weight=0.0 if kind == 'Peacock' else 0.25, subsurface_scale=0.12, sheen_weight=0.3, sheen_tint=shine, thin_film_thickness=film_depth, thin_film_ior=1.45))
    return mat


def pearl(shape, color, seed, radius=1.0):
    fine = 256
    a, b = np.linspace(0, math.pi, fine)[:, None], np.arange(fine * 2) / (fine * 2) * TAU
    spot = np.stack(np.broadcast_arrays(np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)), -1).reshape(-1, 3)
    lift = 1 + 0.004 * layered(spot[:, 0] * 2, spot[:, 1] * 2 + 3 * spot[:, 2], seed, 3)
    if shape == 'Drop':
        up = np.clip(spot[:, 2], 0, 1)
        spot = spot * np.column_stack([1 - 0.42 * up ** 1.6, 1 - 0.42 * up ** 1.6, 1 + 0.55 * up ** 1.8])
    if shape == 'Baroque':
        lift += 0.30 * noise(spot[:, 0] * 0.8 + 4, spot[:, 1] * 0.8 + 0.7 * spot[:, 2], seed + 5) + 0.05 * noise(spot[:, 0] * 2.1, spot[:, 1] * 2.1 + 1.7 * spot[:, 2], seed + 6)
        spot = spot * (1.22, 0.92, 0.88)
    obj = add('pearl', mesh_from('pearl', spot * lift[:, None] * radius, grid_faces(fine, fine * 2, closed=True)), pearl_surface(color))
    return obj, float((spot * lift[:, None])[:, 2].min()) * -radius


def silk(color, seed):
    n = 700
    u, v = np.meshgrid(np.linspace(-9, 9, n), np.linspace(-7, 13, n))
    x, y = u.ravel(), v.ravel()
    r = np.hypot(x, y)
    turn = 0.55 + 0.4 * math.sin(seed)
    along = x * math.cos(turn) + y * math.sin(turn) + 1.5 * layered(x / 5, y / 5, seed, 2)
    fold = lambda t: np.cos(t) ** 2
    high = 0.95 * fold(along * 0.55 + 1.3 * noise(x / 6, y / 6, seed + 1)) + 0.30 * fold(along * 1.25 + 2.4 * noise(x / 5, y / 5, seed + 2) + 0.7)
    high += 0.5 * layered(x / 4.5, y / 4.5, seed + 3, 3)
    dip = np.exp(-(r / 1.55) ** 2)
    high = high * (1 - 0.92 * dip) - 0.52 * dip + 0.22 * np.exp(-((r - 1.9) / 0.6) ** 2)
    mat, node = graph('silk')
    weave = node('TexWave', vector=node('TexCoord', out='Object'), scale=26, distortion=0.4)
    node('OutputMaterial', node('BsdfPrincipled', base_color=color, roughness=0.42, metallic=0.12, anisotropic=0.4, sheen_weight=0.7, sheen_roughness=0.35, sheen_tint='#ffe9dc',
                                normal=node('Bump', strength=0.03, distance=0.01, height=weave)))
    add('silk', mesh_from('silk', np.column_stack([x, y, high]), grid_faces(n, n)), mat)
    return -0.50


def sand_bed(color, seed):
    n = 900
    u, v = np.meshgrid(np.linspace(-9, 9, n), np.linspace(-7, 13, n))
    x, y = u.ravel(), v.ravel()
    r = np.hypot(x, y)
    rings = 0.11 * np.cos(np.clip(r - 1.25, 0, None) * 5.2 + 0.5 * noise(x / 3, y / 3, seed)) * np.clip((r - 1.05) / 0.5, 0, 1) * np.clip(1.45 - r / 9, 0, 1)
    high = rings + 0.05 * layered(x / 3, y / 3, seed, 4) - 0.22 * np.exp(-(r / 1.0) ** 4)
    mat, node = graph('sand')
    grain = node('TexVoronoi', vector=node('TexCoord', out='Object'), scale=26)
    speck = node('TexNoise', vector=node('TexCoord', out='Object'), scale=60, detail=2)
    tone = node('MixRGB', node('MapRange', speck, 0.42, 0.62, 0, 0.35), color, '#fff1da')
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, roughness=0.85, normal=node('Bump', strength=0.55, distance=0.03, height=grain)))
    add('sand', mesh_from('sand', np.column_stack([x, y, high]), grid_faces(n, n)), mat)
    return -0.20


def water(color, seed):
    n = 800
    u, v = np.meshgrid(np.linspace(-10, 10, n), np.linspace(-7, 16, n))
    x, y = u.ravel(), v.ravel()
    r = np.hypot(x, y)
    high = 0.16 * np.cos(4.3 * r) * np.exp(-0.17 * r) * np.clip((r - 0.7) / 0.6, 0, 1) + 0.012 * layered(x / 1.2, y / 1.2, seed, 3)
    mat, node = graph('water')
    node('OutputMaterial', node('BsdfPrincipled', base_color=color, roughness=0.02, ior=1.33, coat_weight=1.0, coat_roughness=0.0, specular_ior_level=0.9))
    add('water', mesh_from('water', np.column_stack([x, y, high]), grid_faces(n, n)), mat)
    return -0.42


def shell(color, seed):
    """An open oyster: rough outside, mother of pearl inside, on a plain table."""
    table(color)
    rows, columns = 260, 520
    t, a = np.linspace(0, 1, rows)[:, None], np.arange(columns) / columns * TAU
    edge = 1 + 0.07 * np.sin(2 * a + 1) + 0.045 * np.sin(5 * a + seed) + 0.012 * np.sin(11 * a + 2) + 0.006 * np.sin(29 * a)
    long = 1 + 0.30 * np.clip(-np.sin(a), 0, 1) ** 2
    radius = 3.05 * t * edge * long
    x, y = radius * np.cos(a), radius * np.sin(a) * 0.92
    waves = 0.035 * np.sin(11 * a + 2) * t ** 3 + 0.07 * np.sin(5 * a + seed) * t ** 2
    z = 1.05 * t ** 2.4 + waves + 0.015 * np.sin(38 * t + 2 * np.sin(a)) * t
    inner = np.stack([x, y, z + 0.30], -1).reshape(-1, 3)
    mat, node = graph('nacre')
    place = node('TexCoord', out='Object')
    drift = node('TexNoise', vector=place, scale=0.55, detail=4, distortion=1.4)
    tone = node('ValToRGB', drift)
    ramp = tone.node.color_ramp
    for stop, shade in ((0.40, '#f6d9d6'), (0.50, '#dfe9f2'), (0.60, '#f4ecd2')):
        ramp.elements.new(stop).color = srgb(shade)
    ramp.elements[0].color, ramp.elements[-1].color = srgb('#e9e4dc'), srgb('#cfe6dc')
    lines = node('TexWave', vector=place, scale=0.9, distortion=6, detail=3, settings={'wave_type': 'RINGS'})
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, roughness=0.18, coat_weight=1.0, coat_roughness=0.06, normal=node('Bump', strength=0.10, distance=0.05, height=lines),
                                thin_film_thickness=node('MapRange', drift, 0.3, 0.7, 260, 620), thin_film_ior=1.5))
    add('inner', mesh_from('inner', inner, grid_faces(rows, columns, closed=True)), mat)
    crust = 0.16 * layered(x.ravel() * 1.3, y.ravel() * 1.3, seed, 5) + 0.05 * np.sin(46 * np.broadcast_to(t, x.shape).ravel())
    outer = np.stack([x * 1.03, y * 1.03, z + 0.30 - 0.05 - 0.42 * (1 - t ** 6)], -1).reshape(-1, 3)
    outer[:, 2] += crust * np.broadcast_to(1 - t ** 8, x.shape).ravel()
    rough, node = graph('crust')
    chalk = node('TexNoise', vector=node('TexCoord', out='Object'), scale=2.4, detail=9, roughness=0.7)
    node('OutputMaterial', node('BsdfPrincipled', base_color=node('MixRGB', node('MapRange', chalk, 0.35, 0.65, 0, 1), '#6f6257', '#c9bba6'), roughness=0.9, normal=node('Bump', strength=0.6, distance=0.08, height=chalk)))
    add('outer', mesh_from('outer', outer, grid_faces(rows, columns, closed=True)), rough)
    return 0.32


def table(color):
    bend = [(5 + 6 * math.sin(a), 6 - 6 * math.cos(a)) for a in np.linspace(0, math.pi / 2, 40)]
    line = [(-30, 0), *bend, (11, 40)]
    verts = [(x, y, z) for y, z in line for x in (-40, 40)]
    mat, node = graph('table')
    cloud = node('TexNoise', vector=node('TexCoord', out='Object'), scale=0.6, detail=8, roughness=0.6)
    node('OutputMaterial', node('BsdfPrincipled', base_color=color, roughness=0.55, normal=node('Bump', strength=0.08, distance=0.05, height=cloud), specular_ior_level=0.35))
    add('table', mesh_from('table', verts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(line) - 1)]), mat)


def ring(color, seed):
    table(color)
    brass = material('brass', '#e5ad55', 0.12, metallic=1.0)
    foot = [(0, 0), (1.25, 0), (1.25, 0), (1.32, 0.05), (1.30, 0.14), (0.9, 0.20), (0.26, 0.28), (0.13, 0.42), (0.10, 0.9), (0.10, 1.35), (0.16, 1.5), (0.34, 1.58), (0.74, 1.86), (0.78, 1.92), (0.74, 1.90), (0.34, 1.66), (0, 1.60)]
    add('foot', lathe('foot', catmull(foot, 10), 160), brass)
    return 1.72


def piece(number, size, samples):
    bed, shape, color, paint = PIECES[number - 1]
    seed = number * 7 + 3
    scene = stage(size, samples, exposure=0.1)
    low = {'Silk': silk, 'Sand': sand_bed, 'Water': water, 'Shell': shell, 'Ring': ring}[bed](paint, seed)
    obj, drop = pearl(shape, color, seed)
    if shape == 'Drop' and bed in ('Silk', 'Sand', 'Shell'):
        obj.rotation_euler = (0, math.radians(72), math.radians(-28 + 14 * math.sin(seed)))
        drop = 0.97
    if bed == 'Shell':
        obj.location = (0.25, -0.15, low + drop - 0.02)
    else:
        obj.location = (0, 0, low + drop)
        if shape == 'Baroque':
            obj.rotation_euler.z = math.radians(24)
    middle = obj.location.z

    softbox('key', (-5.2, -2.6, 7.5), (0, 0, middle), (3.2, 3.2), 620, '#ffe8cb')
    softbox('window', (5.5, 3.2, 4.2), (0, 0, middle), (1.0, 5.0), 260, '#dfe8ff')
    softbox('low', (-4.5, 5.5, 2.2), (0, 0, middle), (4.0, 0.7), 170, '#ffd3a8')
    node = world()
    if bed == 'Water':
        # Still water shows whatever is above it, so here that is an evening sky and not a studio.
        for light in bpy.data.lights:
            bpy.data.objects[light.name].visible_glossy = False
        only = bpy.data.collections.new('only the pearl')
        only.objects.link(obj)
        softbox('spark', (-3.4, -5.2, 6.2), (0, 0, middle), (1.5, 1.5), 90, '#fff0dc').light_linking.receiver_collection = only
        up = node('SeparateXYZ', node('TexCoord', out='Generated'), out=2)
        sky = node('ValToRGB', up)
        ramp = sky.node.color_ramp
        for stop, tone in ((0.10, '#ff9a5e'), (0.30, '#b0527a'), (0.60, '#2a2f6b')):
            ramp.elements.new(stop).color = srgb(tone)
        ramp.elements[0].color, ramp.elements[-1].color = srgb('#ffd9a0'), srgb('#070b22')
        node('OutputWorld', node('Background', sky, node('MapRange', node('LightPath', out='Is Glossy Ray'), 0, 1, 0.22, 0.85)))
    else:
        node('OutputWorld', node('Background', '#ffeedd', 0.12))
    if bed == 'Ring':
        camera((0, -17, 4.4), (0, 0, 1.55), 100, 3.2, (0, -0.7, middle))
    elif bed == 'Shell':
        camera((0, -12.5, 9.8), (0, 0.05, 0.55), 82, 3.6, (0.2, -0.8, middle + 0.3))
    else:
        camera((0, -12.6, 8.0), (0, 0.15, middle - 0.1), 100, 2.6, (0, -0.75, middle + 0.4))
    return scene


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('folder')
    parser.add_argument('--only')
    parser.add_argument('--size', type=int, default=1200)
    parser.add_argument('--samples', type=int, default=160)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    os.makedirs(args.folder, exist_ok=True)
    for n in [int(v) for v in args.only.split(',')] if args.only else range(1, len(PIECES) + 1):
        piece(n, args.size, args.samples)
        shoot(os.path.join(args.folder, f'{n}.png'))
