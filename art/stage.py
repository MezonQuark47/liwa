"""Light, camera, materials and shapes shared by the collections. Runs inside Blender 5."""

import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

TAU = 2 * math.pi


def pieces(folder):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pieces.json'), encoding='utf-8') as file:
        return next(s['pieces'] for s in json.load(file) if s['folder'] == folder)


def srgb(value):
    c = [int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c] + [1]


def stage(size, samples, view='AgX', look='AgX - Medium High Contrast', exposure=0.0):
    """An empty scene, rendered on the graphics card."""
    for block in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.curves, bpy.data.images):
        for item in list(block):
            block.remove(item)
    scene = bpy.context.scene
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == 'OPTIX'
    scene.render.engine = 'CYCLES'
    cycles = scene.cycles
    cycles.device, cycles.samples, cycles.adaptive_threshold = 'GPU', samples, 0.015
    cycles.use_denoising, cycles.denoiser = True, 'OPENIMAGEDENOISE'
    cycles.max_bounces, cycles.transmission_bounces, cycles.transparent_max_bounces = 12, 12, 16
    cycles.sample_clamp_indirect = 8
    wide, high = size if isinstance(size, tuple) else (size, size)
    scene.render.resolution_x, scene.render.resolution_y = wide, high
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform, scene.view_settings.look, scene.view_settings.exposure = view, look, exposure
    return scene


def shoot(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def tree_builder(tree):
    """Returns a function that adds a node. An input is a number, a colour or another node's output."""
    tree.nodes.clear()

    def node(kind, *values, out=0, settings=(), **named):
        made = tree.nodes.new('ShaderNode' + kind)
        for key, value in dict(settings).items():
            setattr(made, key, value)
        label = lambda key: key.replace('_', ' ').title().replace('Ior', 'IOR')
        for socket, value in [*((made.inputs[i], v) for i, v in enumerate(values)), *((made.inputs[label(k)], v) for k, v in named.items())]:
            if isinstance(value, bpy.types.NodeSocket):
                tree.links.new(value, socket)
            elif value is not None:
                socket.default_value = srgb(value) if isinstance(value, str) else value
        return made.outputs[out] if made.outputs else None

    return node


def graph(name):
    mat = bpy.data.materials.new(name)
    return mat, tree_builder(mat.node_tree)


def math_node(node, operation, *values):
    return node('Math', *values, settings={'operation': operation})


def material(name, color='#ffffff', roughness=0.4, **more):
    mat, node = graph(name)
    node('OutputMaterial', node('BsdfPrincipled', base_color=color, roughness=roughness, **more))
    return mat


def lamp(name, color, seen, cast, limb=0.0):
    """The camera sees a glow it can still read, while the sand around gets the full light."""
    mat, node = graph(name)
    direct = node('LightPath', out='Is Camera Ray')
    if limb:
        patch = node('TexNoise', vector=node('TexCoord', out='Object'), scale=0.55, detail=7, roughness=0.6)
        color = node('MixRGB', node('MapRange', patch, 0.42, 0.62, 0, limb), color, '#c98f55')
        edge = node('LayerWeight', blend=0.35, out='Facing')
        seen = math_node(node, 'MULTIPLY', seen, node('MapRange', edge, 0, 1, 1.15, 0.45))
    node('OutputMaterial', node('Emission', color, node('MapRange', direct, 0, 1, cast, seen)))
    return mat


def add(name, data, mat=None, at=(0, 0, 0), parent=None):
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location, obj.parent = at, parent
    if mat:
        data.materials.clear()
        data.materials.append(mat)
    return obj


def mesh_from(name, verts, faces, soft=True, uvs=None):
    """Faces are all quads or all triangles, given as an array, so that a million of them load at once."""
    verts, faces = np.asarray(verts, np.float32), np.asarray(faces, np.int32)
    count, sides = faces.shape
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set('co', verts.ravel())
    mesh.loops.add(count * sides)
    mesh.loops.foreach_set('vertex_index', faces.ravel())
    mesh.polygons.add(count)
    mesh.polygons.foreach_set('loop_start', np.arange(0, count * sides, sides, np.int32))
    if uvs is not None:
        mesh.uv_layers.new(name='uv').data.foreach_set('uv', np.asarray(uvs, np.float32)[faces.ravel()].ravel())
    mesh.update(calc_edges=True)
    mesh.validate()
    if soft:
        mesh.shade_smooth()
    return mesh


def grid_faces(rows, columns, closed=False):
    """Quads between rows of points. With 'closed' the last column joins the first."""
    a = np.arange(rows * columns).reshape(rows, columns)
    b = np.roll(a, -1, axis=1) if closed else a[:, 1:]
    a = a if closed else a[:, :-1]
    return np.stack([a[:-1], b[:-1], b[1:], a[1:]], axis=-1).reshape(-1, 4)


def catmull(points, steps=14):
    """A smooth line through the points. A point given twice stays a corner."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, 1, steps, endpoint=False)[:, None]
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        if np.allclose(b, c):
            continue
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    return np.vstack([*out, p[-2]])


def lathe(name, profile, sides=128, soft=True, ribs=0, depth=0.0, squash=1.0):
    """Turns a line of (radius, height) around the z axis. 'ribs' flutes the wall, 'squash' flattens it front to back."""
    line = np.asarray(profile, float)
    angle = np.arange(sides) / sides * TAU
    radius = line[:, :1] * (1 + depth * (np.abs(np.cos(angle * ribs / 2)) - 0.5) * np.clip(line[:, :1] * 3, 0, 1)) if ribs else np.repeat(line[:, :1], sides, 1)
    verts = np.stack([radius * np.cos(angle), radius * np.sin(angle) * squash, np.repeat(line[:, 1:], sides, 1)], -1).reshape(-1, 3)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    uvs = np.stack(np.broadcast_arrays(angle / TAU, along[:, None]), -1).reshape(-1, 2)
    return mesh_from(name, verts, grid_faces(len(line), sides, closed=True), soft, uvs)


def aim(obj, at, target):
    obj.location = at
    obj.rotation_euler = (Vector(target) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()


def camera(at, target, lens, fstop=None, focus=None):
    data = bpy.data.cameras.new('camera')
    data.lens, data.clip_start, data.clip_end = lens, 0.01, 50000
    if fstop:
        data.dof.use_dof, data.dof.aperture_fstop = True, fstop
        data.dof.focus_distance = (Vector(focus or target) - Vector(at)).length
    obj = add('camera', data)
    aim(obj, at, target)
    bpy.context.scene.camera = obj
    return obj


def softbox(name, at, target, size, energy, color='#ffffff'):
    light = bpy.data.lights.new(name, 'AREA')
    light.shape, light.size, light.size_y = 'RECTANGLE', *size
    light.energy, light.color = energy, srgb(color)[:3]
    obj = add(name, light)
    aim(obj, at, target)
    return obj


def sunlight(elevation, azimuth, energy, color='#ffffff', angle=0.53):
    """Azimuth 0 is behind the camera's subject (+y), growing towards +x."""
    light = bpy.data.lights.new('sun', 'SUN')
    light.energy, light.color, light.angle = energy, srgb(color)[:3], math.radians(angle)
    e, a = math.radians(elevation), math.radians(azimuth)
    at = Vector((math.cos(e) * math.sin(a), math.cos(e) * math.cos(a), math.sin(e))) * 100
    obj = add('sun', light)
    aim(obj, at, (0, 0, 0))
    return obj


def world():
    world = bpy.context.scene.world or bpy.data.worlds.new('world')
    bpy.context.scene.world = world
    return tree_builder(world.node_tree)


_noise = {}


def noise(x, y, seed=0):
    """Smooth gradient noise, about -0.7 to 0.7."""
    if seed not in _noise:
        rng = np.random.default_rng(seed)
        turn = rng.random(1024) * TAU
        _noise[seed] = rng.permutation(1024), np.cos(turn), np.sin(turn)
    order, gx, gy = _noise[seed]
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    xf, yf = x - xi, y - yi
    fade = lambda t: t * t * t * (t * (t * 6 - 15) + 10)

    def corner(dx, dy):
        h = order[(order[(xi + dx) & 1023] + yi + dy) & 1023]
        return gx[h] * (xf - dx) + gy[h] * (yf - dy)

    u, v = fade(xf), fade(yf)
    low = corner(0, 0) + u * (corner(1, 0) - corner(0, 0))
    high = corner(0, 1) + u * (corner(1, 1) - corner(0, 1))
    return low + v * (high - low)


def layered(x, y, seed=0, octaves=4, gain=0.5):
    total, size = 0, 1.0
    for i in range(octaves):
        total = total + size * noise(x * 2 ** i + 17.3 * i, y * 2 ** i - 9.1 * i, seed + i)
        size *= gain
    return total
