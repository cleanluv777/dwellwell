"""Render quick review images for the wall-stage model."""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BLEND = os.path.join(ROOT, "assets", "DwellWell-walls.blend")
OUT = os.path.join(ROOT, "docs", "walls-stage")
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.open_mainfile(filepath=BLEND)
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1600
scene.render.resolution_y = 1100
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.look = "None"
scene.view_settings.view_transform = "AgX"
scene.world = bpy.data.worlds.new("Review World")
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.78, 0.86, 0.92, 1)
bg.inputs["Strength"].default_value = 0.8

# Sun light
sun_data = bpy.data.lights.new("Review Sun", "SUN")
sun_data.energy = 3.0
sun_data.angle = math.radians(8)
sun = bpy.data.objects.new("Review Sun", sun_data)
scene.collection.objects.link(sun)
sun.rotation_euler = (math.radians(52), 0, math.radians(-35))

# Camera
cam_data = bpy.data.cameras.new("Review Camera")
cam = bpy.data.objects.new("Review Camera", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam


def look_at(obj, target, loc, up="Y"):
    obj.location = Vector(loc)
    direction = Vector(target) - Vector(loc)
    obj.rotation_euler = direction.to_track_quat("-Z", up).to_euler()


def hide_tree(root_name, hidden):
    root = bpy.data.objects.get(root_name)
    if not root:
        return
    stack = [root]
    while stack:
        obj = stack.pop()
        obj.hide_render = hidden
        stack.extend(obj.children)


# Exterior from the north-west / pool side.
hide_tree("Roof", False)
look_at(cam, (0, 4.0, 1.8), (-13.0, 25.0, 5.0))
cam_data.type = "PERSP"
cam_data.lens = 46
scene.render.filepath = os.path.join(OUT, "north-west-exterior.png")
bpy.ops.render.render(write_still=True)

# Exterior from the north-east / garage side.
look_at(cam, (0, 3.0, 1.8), (15.0, 25.0, 5.0))
scene.render.filepath = os.path.join(OUT, "north-east-exterior.png")
bpy.ops.render.render(write_still=True)

# Top cutaway: hide the roof (and the ceiling belonging to it) so the interior
# wall network can be reviewed.  Keep the garden/pool context.
hide_tree("Roof", True)
cam_data.type = "ORTHO"
cam_data.ortho_scale = 27.0
cam.location = (0, 0, 40)
cam.rotation_euler = (0, 0, 0)
scene.render.resolution_x = 1600
scene.render.resolution_y = 1400
scene.render.filepath = os.path.join(OUT, "plan-roof-off.png")
bpy.ops.render.render(write_still=True)
