"""Build a posed elderly human from the CC0 MakeHuman body mesh and age morph."""
import gzip
import math
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets" / "character"
bpy.ops.wm.read_factory_settings(use_empty=True)

vertices, faces = [], []
group = ""
for line in (SOURCE/"base.obj").read_text().splitlines():
    fields = line.split()
    if not fields:
        continue
    if fields[0] == "v":
        vertices.append(list(map(float, fields[1:4])))
    elif fields[0] == "g":
        group = fields[1]
    elif fields[0] == "f" and group == "body":
        faces.append([int(point.split("/")[0])-1 for point in fields[1:]])
for line in gzip.decompress((SOURCE/"asian-male-old.target.gz").read_bytes()).decode().splitlines():
    if not line or line.startswith("#"):
        continue
    index, *delta = line.split()
    for axis, value in enumerate(delta):
        vertices[int(index)][axis] += float(value)
active = sorted(set(index for face in faces for index in face))
minimum = min(vertices[i][1] for i in active)
maximum = max(vertices[i][1] for i in active)
unit = 1.68/(maximum-minimum)
remap = {index: i for i,index in enumerate(active)}
coords, raw = [], []
for index in active:
    x,y,front = vertices[index]
    x,h,z = x*unit,(y-minimum)*unit,front*unit
    raw.append((x,h,z))
    # Lower the arms around the shoulder and shift the hands slightly forward.
    sign = 1 if x >= 0 else -1
    offset = max(0,abs(x)-.138)
    blend = min(1,max(0,(h-1.05)/.14))
    if offset and blend:
        rotation = (.98 if sign > 0 else 1.13) * blend
        drop = 1.34 - h
        x = sign*(.138+offset*math.cos(rotation)-drop*math.sin(rotation))
        h = 1.34-(drop*math.cos(rotation)+offset*math.sin(rotation))
        z += offset*.19
    coords.append((x,-z,h))
mesh = bpy.data.meshes.new("MakeHuman elderly body")
mesh.from_pydata(coords, [], [[remap[index] for index in face] for face in faces])
mesh.update()
obj = bpy.data.objects.new("ElderlyResident", mesh)
bpy.context.collection.objects.link(obj)
palette = [
    ("Skin",(.53,.275,.174,1)),("Moss cardigan",(.18,.29,.21,1)),
    ("Charcoal trousers",(.12,.15,.17,1)),("Indoor shoes",(.039,.033,.026,1)),
    ("Silver hair",(.28,.29,.29,1)),("Collar",(.62,.60,.48,1))
]
for name,tint in palette:
    material=bpy.data.materials.new(name)
    material.diffuse_color=tint
    material.use_nodes=True
    shader=material.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value=tint
    shader.inputs["Roughness"].default_value=.87
    mesh.materials.append(material)
for polygon in mesh.polygons:
    x,h,z=(sum(raw[i][axis] for i in polygon.vertices)/len(polygon.vertices) for axis in range(3))
    arm = abs(x)>.17 and h>1.06
    if h < .090:
        material_index=3
    elif h < .84:
        material_index=2
    elif h < 1.405 or arm:
        material_index=0 if abs(x)>.365 and arm else 1
    elif h < 1.458 and abs(x)<.091:
        material_index=5
    elif h > 1.614 or (h>1.53 and z<.025):
        material_index=4
    else:
        material_index=0
    polygon.material_index=material_index
    polygon.use_smooth=True
bpy.context.view_layer.objects.active=obj
obj.select_set(True)
bpy.context.preferences.filepaths.save_version=0
# FBX records the active Blender file path, so export before saving the source scene.
bpy.ops.export_scene.fbx(filepath=str(ROOT/"public"/"models"/"resident.fbx"), use_selection=True,
                         object_types={"MESH"}, add_leaf_bones=False, bake_anim=False)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/"assets"/"Resident.blend"))
