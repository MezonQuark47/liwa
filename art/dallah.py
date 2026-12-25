"""blender -b --factory-startup -P dallah.py -- <file> [--size 1400] [--samples 400]

Dallah: the brass pot that coffee is poured from when guests come, on a ledge in the morning sun. One unit is ten centimetres."""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Quaternion, Vector

from stage import *

BRASS = '#e2a94a'
WALL = '#2f8f86'
SUN = (36, 232)


def engraved(name, bands):
    """Brass with bands of stars and lines cut into it. Each band is (from, to, stars around) along the wall."""
    mat, node = graph(name)
    uv = node('SeparateXYZ', node('TexCoord', out='UV'), out='X')
    turn, along = uv.node.outputs['X'], uv.node.outputs['Y']
    cut = 0.0
    for low, high, count in bands:
        up = node('MapRange', along, low, high, -0.5, 0.5, settings={'clamp': False})
        across = math_node(node, 'SUBTRACT', math_node(node, 'FRACT', math_node(node, 'MULTIPLY', turn, count)), 0.5)
        a, b = math_node(node, 'ABSOLUTE', across), math_node(node, 'ABSOLUTE', up)
        square = math_node(node, 'MAXIMUM', a, b)
        corner = math_node(node, 'MULTIPLY', math_node(node, 'ADD', a, b), 0.70711)
        star = math_node(node, 'MINIMUM', square, corner)
        rings = [math_node(node, 'ABSOLUTE', math_node(node, 'SUBTRACT', star, r)) for r in (0.29, 0.17)]
        edges = math_node(node, 'ABSOLUTE', math_node(node, 'SUBTRACT', b, 0.45))
        near = math_node(node, 'MINIMUM', math_node(node, 'MINIMUM', *rings), edges)
        line = node('MapRange', near, 0.012, 0.034, 1, 0)
        cut = math_node(node, 'MAXIMUM', cut, math_node(node, 'MULTIPLY', line, math_node(node, 'LESS_THAN', b, 0.5)))
    spots = node('TexNoise', vector=node('TexCoord', out='Object'), scale=5, detail=6, roughness=0.6)
    hammered = node('TexNoise', vector=node('TexCoord', out='Object'), scale=7, detail=1)
    normal = node('Bump', strength=0.7, distance=0.02, height=math_node(node, 'SUBTRACT', 1.0, cut), normal=node('Bump', strength=0.1, distance=0.04, height=hammered))
    tone = node('MixRGB', math_node(node, 'MULTIPLY', cut, 0.75), BRASS, '#4a2a10')
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, metallic=1.0, roughness=node('MapRange', spots, 0.3, 0.7, 0.14, 0.3), normal=normal))
    return mat


def tube(name, points, radius, flat=1.0, sides=32):
    """A bent bar in the xz plane. 'radius' gives its thickness from one end to the other."""
    line = catmull(points, 18)
    slope = np.gradient(line, axis=0)
    slope /= np.linalg.norm(slope, axis=1, keepdims=True)
    size = np.interp(np.linspace(0, 1, len(line)), np.linspace(0, 1, len(radius)), radius)[:, None]
    turn = np.arange(sides) / sides * TAU
    out, side = np.cos(turn) * size, np.sin(turn) * size * flat
    verts = np.stack([line[:, :1] - slope[:, 1:] * out, side, line[:, 1:] + slope[:, :1] * out], -1).reshape(-1, 3)
    return mesh_from(name, verts, grid_faces(len(line), sides, closed=True))


def beak():
    """The spout: an open channel that narrows to a point, like the bill of a falcon."""
    t = np.linspace(0, 1, 70)[:, None]
    s = np.linspace(-1, 1, 49)[None, :]
    wide = 0.40 * (1 - t) ** 0.75 + 0.012
    keel = 1.46 + 1.02 * t ** 1.75
    rim = 2.20 + 0.29 * t ** 1.4
    x = 0.34 + 1.34 * t + 0.10 * np.sin(t * math.pi) * (1 - np.abs(s))
    verts = np.stack(np.broadcast_arrays(x, wide * np.sin(s * math.pi / 2), keel + (rim - keel) * np.abs(s) ** 2.1), -1).reshape(-1, 3)
    return mesh_from('beak', verts, grid_faces(70, 49))


def pot():
    plain = material('brass', BRASS, 0.17, metallic=1.0)
    foot = [(0.0, 0.0), (0.60, 0.0), (0.60, 0.0), (0.66, 0.03), (0.66, 0.08), (0.58, 0.12), (0.58, 0.12)]
    body = [(0.58, 0.12), (0.74, 0.26), (0.86, 0.52), (0.80, 0.84), (0.60, 1.18), (0.44, 1.46), (0.41, 1.62), (0.48, 1.84), (0.60, 2.08), (0.66, 2.26)]
    lid = [(0.70, 2.30), (0.68, 2.36), (0.56, 2.48), (0.42, 2.66), (0.30, 2.80), (0.16, 2.90), (0.08, 2.95)]
    tip = [(0.08, 2.95), (0.15, 3.03), (0.08, 3.12), (0.05, 3.17), (0.10, 3.25), (0.05, 3.33), (0.035, 3.46), (0.018, 3.66), (0.0, 3.80)]
    ring = lambda radius, height, thick: [(radius + thick * math.sin(a), height - thick * math.cos(a)) for a in np.linspace(0, math.pi, 24)]
    things = [
        ('foot', foot, plain), ('body', body, engraved('belly', [(0.42, 0.86, 18), (1.80, 2.16, 14)])), ('lid', lid, engraved('lid', [(0.14, 0.40, 14)])), ('tip', tip, plain),
        ('waist', None, plain), ('mouth', None, plain), ('collar', None, plain),
    ]
    rings = {'waist': ring(0.41, 1.60, 0.055), 'mouth': ring(0.66, 2.27, 0.05), 'collar': ring(0.075, 2.95, 0.035)}
    for name, line, look in things:
        add(name, lathe(name, rings[name] if line is None else catmull(line, 20), 256), look)
    spout = add('beak', beak(), plain)
    for kind, more in (('SOLIDIFY', {'thickness': 0.035, 'offset': 0}), ('SUBSURF', {'levels': 1, 'render_levels': 2})):
        modifier = spout.modifiers.new(kind.lower(), kind)
        for key, value in more.items():
            setattr(modifier, key, value)
    handle = [(-0.58, 2.10), (-0.86, 2.30), (-1.18, 2.26), (-1.36, 1.96), (-1.32, 1.54), (-1.12, 1.16), (-0.94, 0.88), (-0.80, 0.70)]
    add('handle', tube('handle', handle, [0.06, 0.075, 0.095, 0.105, 0.10, 0.085, 0.07, 0.055], 1.25), plain)
    add('thumb', tube('thumb', [(-1.16, 2.25), (-1.22, 2.42), (-1.36, 2.52), (-1.50, 2.48)], [0.075, 0.06, 0.05, 0.02]), plain)
    for at, size in (((-0.58, 0, 2.10), 0.10), ((-0.82, 0, 0.71), 0.10)):
        add('rivet', lathe('rivet', [(size * math.sin(a), -size * math.cos(a)) for a in np.linspace(0, math.pi, 24)], 48), plain, at=at)


def cup(name, at, band):
    """A finjan: small, without a handle, filled to a third as good manners ask."""
    mat, node = graph(name)
    high = node('SeparateXYZ', node('TexCoord', out='Object'), out='Z')
    near = math_node(node, 'ABSOLUTE', math_node(node, 'SUBTRACT', high, 0.40))
    thin = math_node(node, 'ABSOLUTE', math_node(node, 'SUBTRACT', high, 0.32))
    paint = math_node(node, 'MAXIMUM', node('MapRange', near, 0.026, 0.03, 1, 0), node('MapRange', thin, 0.008, 0.012, 1, 0))
    node('OutputMaterial', node('BsdfPrincipled', base_color=node('MixRGB', paint, '#fbf6ea', band), roughness=0.16, coat_weight=0.6, subsurface_weight=0.12, subsurface_scale=0.05))
    wall = catmull([(0.0, 0.0), (0.17, 0.0), (0.17, 0.0), (0.17, 0.035), (0.23, 0.12), (0.305, 0.30), (0.335, 0.47), (0.325, 0.485), (0.31, 0.47), (0.28, 0.30), (0.20, 0.13), (0.0, 0.07)], 14)
    add(name, lathe(name, wall, 160), mat, at=at)
    add(name + ' coffee', lathe(name + ' coffee', [(0.0, 0.265), (0.262, 0.265), (0.272, 0.272)], 96), material(name + ' coffee', '#a8681c', 0.05, coat_weight=1.0), at=at)


def frond(name, leaves=19, length=5.2):
    """A palm leaf that is never seen, only its shadow. It lies in the xy plane."""
    verts, faces = [], []
    along = np.linspace(0, 1, leaves)
    spine = np.stack([length * along, -0.9 * along ** 2], -1)
    for i, (x, y) in enumerate(spine):
        reach = 1.7 * math.sin(math.pi * (0.12 + 0.84 * along[i])) ** 0.7
        for side in (-1, 1):
            turn = math.radians(38 + 16 * along[i]) * side - 0.35 * along[i]
            tip = (x + reach * math.cos(turn), y + reach * math.sin(turn) - 0.16 * reach ** 2)
            wide = 0.1
            n = len(verts)
            verts += [(x - wide * abs(math.sin(turn)), y, 0), (x + reach * 0.45 * math.cos(turn) - 0.02, y + reach * 0.45 * math.sin(turn) + wide * 0.7, 0), (*tip, 0), (x + wide * abs(math.sin(turn)), y, 0)]
            faces.append((n, n + 1, n + 2, n + 3))
    n = len(verts)
    for x, y in spine:
        verts += [(x, y - 0.035, 0), (x, y + 0.035, 0)]
    faces += [(n + 2 * i, n + 2 * i + 1, n + 2 * i + 3, n + 2 * i + 2) for i in range(leaves - 1)]
    return mesh_from(name, verts, faces, soft=False)


def room():
    wall, node = graph('wall')
    space = node('TexCoord', out='Object')
    broad = node('TexNoise', vector=space, scale=0.7, detail=8, roughness=0.62)
    fine = node('TexNoise', vector=space, scale=9, detail=6, roughness=0.65)
    tone = node('MixRGB', node('MapRange', broad, 0.36, 0.68, 0, 1), '#27827b', '#3fa095')
    tone = node('MixRGB', node('MapRange', fine, 0.62, 0.74, 0, 0.35), tone, '#8cc4b6')
    height = math_node(node, 'ADD', broad, math_node(node, 'MULTIPLY', fine, 0.25))
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, roughness=0.85, specular_ior_level=0.2, normal=node('Bump', strength=0.35, distance=0.06, height=height)))
    add('wall', mesh_from('wall', [(-20, 1.75, -2), (20, 1.75, -2), (20, 1.75, 16), (-20, 1.75, 16)], [(0, 1, 2, 3)]), wall)

    stone, node = graph('stone')
    space = node('TexCoord', out='Object')
    grain = node('TexNoise', vector=space, scale=2.2, detail=9, roughness=0.65)
    pores = node('TexNoise', vector=space, scale=16, detail=3)
    tone = node('MixRGB', node('MapRange', grain, 0.34, 0.7, 0, 1), '#e3cda4', '#f4e6c8')
    height = math_node(node, 'ADD', grain, math_node(node, 'MULTIPLY', node('MapRange', pores, 0.62, 0.7, 0, 1), -0.25))
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, roughness=0.62, specular_ior_level=0.3, normal=node('Bump', strength=0.22, distance=0.05, height=height)))
    line = [(1.76, 0.0), (-1.7, 0.0), *((-1.78 - 0.09 * math.sin(a), -0.09 + 0.09 * math.cos(a)) for a in np.linspace(0, math.pi / 2, 10)), (-1.87, -0.2), (-1.87, -6.0)]
    verts = [(x, y, z) for y, z in line for x in (-20, 20)]
    add('ledge', mesh_from('ledge', verts, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(line) - 1)]), stone)


def shade(height, azimuth, places):
    """Hangs palm leaves between the sun and the wall."""
    e, a = math.radians(height), math.radians(azimuth)
    away = Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e)))
    for i, (x, z, turn, size) in enumerate(places):
        leaf = add(f'frond{i}', frond(f'frond{i}'), material(f'leaf{i}', '#20301a', 0.7), at=Vector((x, 1.75, z)) + away * 6)
        leaf.rotation_mode = 'QUATERNION'
        leaf.rotation_quaternion = away.to_track_quat('Z', 'Y') @ Quaternion((0, 0, 1), math.radians(turn))
        leaf.scale = (size,) * 3
        leaf.visible_camera = leaf.visible_glossy = False


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('file')
    parser.add_argument('--size', type=int, default=1400)
    parser.add_argument('--samples', type=int, default=400)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    stage(args.size, args.samples, exposure=0.1)
    room()
    pot()
    cup('near', (1.52, -0.86, 0), '#1f3f9a')
    cup('far', (0.98, -1.34, 0), '#c23a22')
    sunlight(*SUN, 5.6, '#ffe0b0', 0.6)
    shade(*SUN, [(-3.9, 2.5, 38, 1.0), (3.9, 5.6, 236, 1.0)])
    softbox('sky', (4.5, -7.0, 5.5), (0, 0, 1.6), (5, 5), 150, '#bfe0ff')
    softbox('front', (-3.2, -7.6, 3.4), (0, 0, 1.5), (1.4, 4.4), 130, '#fff2dc')
    softbox('rim', (-4.2, -1.0, 4.6), (0, 0, 1.8), (1.0, 4.0), 90, '#fff0d8')
    node = world()
    node('OutputWorld', node('Background', '#a9cfe8', 0.42))
    camera((0.1, -12.6, 2.9), (0.08, 0, 1.74), 94, 9, (0.2, -0.7, 1.4))
    shoot(os.path.abspath(args.file))
