"""blender -b --factory-startup -P fanous.py -- <file> [--size 1400] [--samples 400]

Fanous: a pierced brass lantern, lit from within. The one picture of ours that is kept whole on the chain. One unit is ten centimetres."""

import argparse
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np

from stage import *

BRASS = '#e0a748'
HANGS = 2.05
SIDES = 384


def pierced(name, columns, row, star=0.30):
    """Brass with rows of eight-pointed stars cut out of it, each with a line engraved around it."""
    mat, node = graph(name)
    uv = node('SeparateXYZ', node('TexCoord', out='UV'), out='X')
    turn, along = uv.node.outputs['X'], uv.node.outputs['Y']

    def cell(value, shift):
        return math_node(node, 'ABSOLUTE', math_node(node, 'SUBTRACT', math_node(node, 'FRACT', math_node(node, 'ADD', value, shift)), 0.5))

    across, up = math_node(node, 'MULTIPLY', turn, columns), math_node(node, 'DIVIDE', along, row)
    a, b = cell(across, 0.0), cell(up, 0.0)
    square = math_node(node, 'MAXIMUM', a, b)
    corner = math_node(node, 'MULTIPLY', math_node(node, 'ADD', a, b), 0.70711)
    stars = math_node(node, 'SUBTRACT', math_node(node, 'MINIMUM', square, corner), star)
    c, d = cell(across, 0.5), cell(up, 0.5)
    dots = math_node(node, 'SUBTRACT', math_node(node, 'SQRT', math_node(node, 'ADD', math_node(node, 'MULTIPLY', c, c), math_node(node, 'MULTIPLY', d, d))), 0.085)
    edge = math_node(node, 'MINIMUM', stars, dots)

    line = math_node(node, 'ABSOLUTE', math_node(node, 'SUBTRACT', edge, 0.055))
    hammered = node('TexNoise', vector=node('TexCoord', out='Object'), scale=9, detail=2)
    normal = node('Bump', strength=0.55, distance=0.02, height=node('MapRange', line, 0.0, 0.022, 0, 1), normal=node('Bump', strength=0.12, distance=0.03, height=hammered))
    metal = node('BsdfPrincipled', base_color=BRASS, metallic=1.0, roughness=0.3, normal=normal)
    node('OutputMaterial', node('MixShader', math_node(node, 'LESS_THAN', edge, 0.0), metal, node('BsdfTransparent')))
    return mat


def sheet(name, profile):
    """Like a lathe, but the last column of points lies on the first, so that the pattern closes without a seam."""
    line = np.asarray(profile, float)
    turn = np.arange(SIDES + 1) / SIDES
    verts = np.stack(np.broadcast_arrays(line[:, :1] * np.cos(turn * TAU), line[:, :1] * np.sin(turn * TAU), line[:, 1:]), -1).reshape(-1, 3)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    uvs = np.stack(np.broadcast_arrays(turn, along[:, None]), -1).reshape(-1, 2)
    return mesh_from(name, verts, grid_faces(len(line), SIDES + 1), uvs=uvs)


def bead(radius, height, thick):
    return [(radius + thick * math.sin(a), height - thick * math.cos(a)) for a in np.linspace(0, math.pi, 24)]


def lantern():
    """Returns everything made of brass, so that some of the light can be kept for it alone."""
    brass = material('brass', BRASS, 0.24, metallic=1.0)
    body = catmull([(0.40, 0.0), (0.66, 0.16), (0.90, 0.52), (0.92, 0.86), (0.70, 1.28), (0.44, 1.58), (0.36, 1.80)], 20)
    dome = catmull([(0.50, 1.86), (0.56, 1.98), (0.47, 2.20), (0.26, 2.40), (0.10, 2.52)], 16)
    foot = catmull([(0.40, 0.0), (0.33, -0.10), (0.16, -0.20), (0.06, -0.27)], 12)
    tip = catmull([(0.06, -0.27), (0.12, -0.36), (0.10, -0.46), (0.03, -0.56), (0.0, -0.66)], 10)
    cap = catmull([(0.10, 2.52), (0.17, 2.60), (0.10, 2.70), (0.05, 2.76), (0.075, 2.82), (0.0, 2.88)], 10)
    things = [
        ('body', body, pierced('stars', 16, 0.33, 0.25)), ('dome', dome, pierced('small stars', 12, 0.27, 0.24)), ('foot', foot, pierced('foot', 10, 0.21, 0.22)),
        ('tip', tip, brass), ('cap', cap, brass),
        *((f'bead{i}', bead(*at), brass) for i, at in enumerate([(0.40, 0.0, 0.045), (0.37, 1.80, 0.05), (0.49, 1.86, 0.045), (0.10, 2.52, 0.03)])),
    ]
    metal = [add(name, sheet(name, line), look, at=(0, 0, HANGS)) for name, line, look in things]
    link = lathe('link', [(0.075 + 0.016 * math.cos(a), 0.016 * math.sin(a)) for a in np.linspace(0, TAU, 14)], 40)
    for i in range(16):
        ring = add(f'link{i}', link.copy(), brass, at=(0, 0, HANGS + 2.93 + i * 0.125))
        ring.rotation_euler, ring.scale = (math.pi / 2, 0, (i % 2) * math.pi / 2), (0.8, 1, 1)
        metal.append(ring)

    flame = bpy.data.lights.new('flame', 'POINT')
    flame.energy, flame.color, flame.shadow_soft_size = 900, srgb('#ffc266')[:3], 0.012
    add('flame', flame, at=(0, 0, HANGS + 0.74))
    glass = [(0.13 * math.sin(a), 0.17 - 0.21 * math.cos(a)) for a in np.linspace(0, math.pi, 40)]
    glow = add('glow', lathe('glow', glass, 64), lamp('glow', '#ffd79a', 9, 0), at=(0, 0, HANGS + 0.58))
    glow.visible_shadow = glow.visible_diffuse = False
    return metal


def only_on(light, things):
    chosen = bpy.data.collections.new(light.name)
    for thing in things:
        chosen.objects.link(thing)
    light.light_linking.receiver_collection = chosen


def room():
    line = [(-14, 0), *((1.15 + 1.5 * math.sin(a), 1.5 - 1.5 * math.cos(a)) for a in np.linspace(0, math.pi / 2, 40)), (2.65, 18)]
    verts = [(x, y, z) for y, z in line for x in (-18, 18)]
    faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(line) - 1)]
    mat, node = graph('plaster')
    broad = node('TexNoise', vector=node('TexCoord', out='Object'), scale=1.3, detail=7, roughness=0.6)
    tone = node('MixRGB', node('MapRange', broad, 0.35, 0.7, 0, 0.22), '#b3a78f', '#ffffff', settings={'blend_type': 'SOFT_LIGHT'})
    node('OutputMaterial', node('BsdfPrincipled', base_color=tone, roughness=0.8, specular_ior_level=0.2, normal=node('Bump', strength=0.16, distance=0.05, height=broad)))
    add('room', mesh_from('room', verts, faces), mat)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('file')
    parser.add_argument('--size', type=int, default=1400)
    parser.add_argument('--samples', type=int, default=400)
    args = parser.parse_args(sys.argv[sys.argv.index('--') + 1:])
    scene = stage(args.size, args.samples, look='AgX - Punchy', exposure=0.2)
    scene.cycles.diffuse_bounces = 1
    room()
    metal = lantern()
    # What is left of the evening comes in from the right.
    softbox('evening', (6.5, -5.0, 5.0), (0, 0, 3.0), (3.0, 6.0), 520, '#3f6cff')
    only_on(softbox('edge', (-3.4, -2.2, 3.6), (0, 0, 3.0), (0.5, 4.5), 70, '#ffd9a0'), metal)
    only_on(softbox('front', (1.6, -7.5, 4.4), (0, 0, 3.0), (1.6, 3.4), 190, '#ffe2b8'), metal)
    node = world()
    node('OutputWorld', node('Background', '#1f35a0', 0.4))
    camera((0.0, -13.0, 2.75), (0, 0, 3.02), 88, 14, (0, -0.4, 3.0))
    shoot(os.path.abspath(args.file))
