"""Cycles product shot. Run in a fresh Blender process with -- W H FPS COUNT FIRST LAST DIR."""

import math
import os
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def finish(name, color, metal=0.0, roughness=0.25):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    return material


def bevel(obj, material, width):
    obj.data.materials.append(material)
    edge = obj.modifiers.new("Highlight edge", "BEVEL")
    edge.width = width
    edge.segments = 3
    edge.harden_normals = True


def disk(radius, bottom, top, material, edge=0.006):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=160, radius=radius, depth=top - bottom, location=(0, 0, (bottom + top) / 2)
    )
    obj = bpy.context.object
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    bevel(obj, material, edge)


def bar(angle, start, end, width, z, material):
    # Put the pivot at the spindle so the seconds hand can sweep around the dial.
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    for vertex in obj.data.vertices:
        vertex.co.x *= width
        vertex.co.y = start + (vertex.co.y + 0.5) * (end - start)
        vertex.co.z = z + vertex.co.z * 0.012
    obj.rotation_euler.z = -angle
    bevel(obj, material, 0.0025)
    return obj


def dial():
    gold = finish("Champagne", (0.93, 0.56, 0.21), 0.92, 0.21)
    ceramic = finish("Midnight", (0.009, 0.021, 0.032), 0.45)
    teal = finish("Enamel", (0.008, 0.145, 0.16), 0.62, 0.31)
    pearl = finish("Pearl", (0.91, 0.91, 0.73), 0.15)
    orange = finish("Vermilion", (0.95, 0.067, 0.015), 0.24)
    bpy.ops.mesh.primitive_plane_add(size=100, location=(0, 0, -0.001))
    bpy.context.object.data.materials.append(finish("Slate", (0.012, 0.024, 0.032), 0.16, 0.45))
    disk(1.04, 0, 0.22, ceramic, 0.042)
    disk(1.047, 0.145, 0.17, gold)
    disk(1.0, 0.21, 0.26, gold, 0.016)
    disk(0.973, 0.256, 0.274, ceramic)
    disk(0.94, 0.27, 0.28, teal, 0.004)
    for i in range(60):
        angle = math.tau * i / 60
        if i % 5 == 0:
            bar(angle, 0.76, 0.91, 0.049, 0.287, gold)
            bar(angle, 0.78, 0.89, 0.024, 0.296, pearl)
        else:
            bar(angle, 0.863, 0.906, 0.009, 0.287, gold)
    for angle, length, z in [(-0.96, 0.49, 0.316), (1.047, 0.73, 0.338)]:
        bar(angle, -0.09, length, 0.068, z, gold)
        bar(angle, 0.11, length - 0.035, 0.033, z + 0.009, pearl)
    disk(0.067, 0.31, 0.385, gold)
    disk(0.039, 0.384, 0.398, ceramic)
    return bar(0, -0.17, 0.81, 0.014, 0.366, orange)


def dew():
    water = finish("Dew", (0.97, 0.997, 1.0), roughness=0.035)
    shader = water.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Transmission Weight"].default_value = 1.0
    shader.inputs["IOR"].default_value = 1.333
    rng = random.Random(37)
    beads = [(-0.29, -0.44, 0.064)]
    for _ in range(190):
        x, y = rng.uniform(-0.74, 0.74), rng.uniform(-0.74, 0.22)
        radius = 0.005 + 0.033 * rng.random() ** 3
        if not 0.22 < math.hypot(x, y) < 0.74 - radius or y > 0.48 * abs(x) - 0.09:
            continue
        if all(math.hypot(x - u, y - v) > radius + r + 0.008 for u, v, r in beads):
            beads.append((x, y, radius))

    # One shared mesh. Let the face of the dial clip the lower part of each drop.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16)
    base = bpy.context.object
    base.data.materials.append(water)
    for face in base.data.polygons:
        face.use_smooth = True
    for i, (x, y, radius) in enumerate(beads):
        drop = base if i == 0 else base.copy()
        if i:
            bpy.context.collection.objects.link(drop)
        drop.scale = (radius, radius * rng.uniform(0.87, 1.13), radius * 0.78)
        drop.location = (x, y, 0.28 - radius * 0.13)
    return Vector((*beads[0][:2], 0.32))


def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()


def softbox(position, size, color, power):
    bpy.ops.object.light_add(type="AREA", location=position)
    light = bpy.context.object
    light.data.shape = "RECTANGLE"
    light.data.size, light.data.size_y = size
    light.data.energy = power
    light.data.color = color
    aim(light, (0, 0, 0.28))
    return light


def render(width, height, fps, count, first, last, output):
    if min(width, height, fps) <= 0 or not 0 <= first <= last < count:
        raise ValueError("Expected positive dimensions, fps and 0 <= FIRST <= LAST < COUNT")
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = int(os.environ.get("VIDEO_SAMPLES", "32"))
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.render.fps = fps
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.view_settings.view_transform = "AgX"
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (0.065, 0.085, 0.12)
    seconds = dial()
    macro = dew()
    softbox((-3, -2, 4), (3.5, 2.4), (0.78, 0.92, 1), 370)
    softbox((3, 0.7, 1), (0.38, 3), (1, 0.69, 0.4), 190)
    strip = softbox((0, 3, 3), (0.55, 3), (0.75, 0.96, 1), 210)
    bpy.ops.object.camera_add()
    camera = scene.camera = bpy.context.object
    camera.data.sensor_fit = "HORIZONTAL"
    camera.data.lens = 63
    camera.data.dof.use_dof = True
    camera.data.dof.aperture_blades = 9

    # Compute every pose from the absolute frame, including isolated preview frames.
    for frame in range(first, last + 1):
        scene.frame_set(frame)
        t = frame / max(count - 1, 1)
        ease = t * t * (3 - 2 * t)
        target = macro.lerp(Vector((0, 0, 0.22)), ease)
        distance = 0.95 + (max(4.7, 3.4 * width / height) - 0.95) * ease
        azimuth, elevation = -0.57 + 0.81 * ease, 0.47 + 0.27 * ease
        direction = Vector((math.sin(azimuth), -math.cos(azimuth), math.tan(elevation)))
        camera.location = target + distance * direction.normalized()
        aim(camera, target)
        camera.data.dof.focus_distance = distance
        camera.data.dof.aperture_fstop = 0.85 + 2.0 * ease
        seconds.rotation_euler.z = -math.tau * (19 + frame / fps) / 60
        strip.location.x = 3 - 6 * t
        aim(strip, target)
        scene.render.filepath = str(output / f"{frame:06d}.png")
        if "FINISHED" not in bpy.ops.render.render(write_still=True):
            raise RuntimeError(f"Cycles stopped at frame {frame}")


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    if len(args) != 7:
        raise SystemExit(__doc__)
    render(*map(int, args[:6]), Path(args[6]).resolve())
