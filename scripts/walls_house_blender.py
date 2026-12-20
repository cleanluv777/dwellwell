"""Produce the editable residential model and the matching web assets."""
import math
import random
import json
from collections import defaultdict
from pathlib import Path

import bpy
import bmesh

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "public" / "models"
SOURCE = ROOT / "assets"
ROOMS = json.loads((ROOT / "src" / "house.json").read_text(encoding="utf-8"))["rooms"]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.unit_settings.system = "METRIC"
random.seed(37)
FLOOR = 0.16
batches = defaultdict(list)
blockers = []

def color(value):
    channels = [int(value[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in channels)

def material(name, hexcolor, roughness=.78, metallic=0, alpha=1):
    mat = bpy.data.materials.new(name)
    tint = (*color(hexcolor), alpha)
    mat.diffuse_color = tint
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = tint
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Alpha"].default_value = alpha
    if alpha < 1:
        mat.surface_render_method = "DITHERED"
    return mat

def texture(material_ref, name, hexcolor, generator):
    image = bpy.data.images.new(name, 128, 128, alpha=False)
    base = color(hexcolor)
    rgba = []
    for y in range(128):
        for x in range(128):
            modulation = generator(x, y)
            for c in base:
                linear = min(1, max(0, c * modulation))
                rgba.append(12.92 * linear if linear < .0031308 else 1.055 * linear**(1/2.4) - .055)
            rgba.append(1)
    image.pixels.foreach_set(rgba)
    image.pack()
    nodes = material_ref.node_tree.nodes
    node = nodes.new("ShaderNodeTexImage")
    node.image = image
    material_ref.node_tree.links.new(node.outputs["Color"], nodes.get("Principled BSDF").inputs["Base Color"])

palette = {
    "wall": ("f4eee0",.92), "plaster": ("ddd6c6",.9), "slate": ("34403f",.76),
    "trim": ("293933",.55), "glass": ("b7d7d7",.24,0,.21), "oak": ("c99c6b",.72),
    "wood": ("9b714e",.75), "tile": ("dad9ce",.78), "floor": ("d6b082",.73),
    "slab": ("bfb8a6",.83), "soil": ("687d61",.98), "grass": ("8eab7b",.99),
    "moss": ("738f68",.99), "sage": ("7d977e",.87), "olive": ("aeb97c",.85),
    "pale": ("ebdfc8",.85), "clay": ("b46c56",.8), "sos": ("c92a2a",.38),
    "orange": ("e07b1a",.55), "linen": ("f4ebe0",.91),
    "sheer": ("f7f1e4",.95,0,.55),
    "rug": ("c4a992",.92), "blue": ("5b7887",.91), "ink": ("243138",.6),
    "metal": ("a8aea2",.32,.65), "white": ("f5f2e6",.45), "stone": ("ab9d82",.83),
    "green": ("497857",.82), "leaf_light": ("76945b",.9), "leaf_dark": ("486746",.9),
    "earth": ("665144",.9), "panel": ("264361",.29,.35), "panel_line": ("6e8e9f",.43,.3),
    "indicator": ("61ae81",.45), "sky_base": ("b8ccc3",.92), "water": ("8bbcc3",.19,0,.52),
    "roof_tile": ("405151",.67,.14), "roof_rib": ("596660",.68,.20),
    "limestone": ("e2d6bc",.86), "pool_tile": ("479eaa",.53),
    "porcelain": ("e3dfd5",.64), "car": ("b4c0b6",.27,.58), "screen": ("272e3d",.55),
    "amber": ("f2c486",.53), "lavender": ("77729d",.90), "reed": ("c0a470",.89),

}
M = {key: material(key, *values) for key, values in palette.items()}
texture(M["floor"], "Oak flooring", "d6b082", lambda x,y: (.72 if x % 24 == 0 else 1) *
        (1 + .08 * math.sin(x * 2 + math.sin(y / 11)) + .04 * math.sin(x*1.17+y*.025)))
texture(M["oak"], "Oak grain", "c99c6b", lambda x,y: 1+.09*math.sin(x*1.9+math.sin(y/13))+.03*math.sin(x*2.7+y/61))
texture(M["tile"], "Ceramic tile", "dad9ce", lambda x,y: .76 if x < 2 or y < 2 else 1 + .025*math.sin(x*.13+y*.48))
texture(M["limestone"], "Limestone", "e2d6bc", lambda x,y:
        .80 if y % 25 == 0 or (x + (y // 25 % 2) * 18) % 36 == 0 else
        1+.047*math.sin(x*.16+y*.29)+.035*math.sin(x*.79-y*.61))
texture(M["pool_tile"], "Aqua mosaic", "479eaa", lambda x,y:
        .73 if x % 16 == 0 or y % 16 == 0 else 1+.14*math.sin((x//16+y//16)*2.37))
texture(M["rug"], "Woven rug", "c4a992", lambda x,y: 1+.08*math.cos(x*1.6)*math.sin(y*2.5))

def xyz(position):
    x, height, z = position
    return x, -z, height

def group(name, parent=None, position=(0,0,0)):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = xyz(position)
    return obj

structure = group("Structure")
roof = group("Roof")
south = group("SouthFacade")
east = group("EastFacade")
garage = group("Garage")
garage_roof = group("GarageRoof")
garden = group("Garden")
interior = group("Interior")

FACES = [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
CORNERS = [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]

def box(name, center, size, mat, parent=interior, angle=0, bevel=0, pick=False, blocking=False):
    x, y, z = xyz(center)
    w, h, d = size
    cs, sn = math.cos(angle), math.sin(angle)
    coords = [(i*w/2*cs-j*d/2*sn, i*w/2*sn+j*d/2*cs, k*h/2) for i,j,k in CORNERS]
    if blocking:
        blockers.append([round(center[0]-w/2,3), round(center[2]-d/2,3), round(center[0]+w/2,3), round(center[2]+d/2,3)])
    if not (bevel or pick):
        batches[(parent,mat)].append(([(a+x,b+y,c+z) for a,b,c in coords],size))
        return None
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(coords, [], FACES)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.location = (x,y,z)
    obj.data.materials.append(M[mat])
    uv = mesh.uv_layers.new()
    for poly in mesh.polygons:
        for loop_index,uv_pair in zip(poly.loop_indices,[(0,0),(1,0),(1,1),(0,1)]):
            uv.data[loop_index].uv = uv_pair
    if bevel:
        modifier = obj.modifiers.new("Rounded edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
        modifier.affect = "EDGES"
        normal = obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
    return obj

def flush_boxes():
    for (parent,mat), parts in batches.items():
        verts, faces, uv_scales = [], [], []
        for points, (w,h,d) in parts:
            faces.extend(tuple(index + len(verts) for index in face) for face in FACES)
            verts.extend(points)
            div = .56 if mat == "tile" else 1.7
            uv_scales.extend([(w/div,d/div)]*2 + [(w/div,h/div),(d/div,h/div)]*2)
        name = f"{parent.name} {mat}"
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        mesh.materials.append(M[mat])
        uv = mesh.uv_layers.new()
        for poly,(u,v) in zip(mesh.polygons,uv_scales):
            for loop_index,uv_pair in zip(poly.loop_indices,[(0,0),(u,0),(u,v),(0,v)]):
                uv.data[loop_index].uv = uv_pair

def cylinder(name, at, radius, height, mat, parent=interior, sides=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=height, location=xyz(at))
    obj = bpy.context.object
    obj.name = name
    obj.parent = parent
    obj.data.materials.append(M[mat])
    for face in obj.data.polygons:
        face.use_smooth = abs(face.normal.z) < .5
    return obj

def blob(name, at, size, mat, parent=garden, level=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=level, radius=1, location=xyz(at))
    obj = bpy.context.object
    obj.name = name
    obj.parent = parent
    obj.scale = (size[0],size[2],size[1])
    obj.data.materials.append(M[mat])
    for p in obj.data.polygons:
        p.use_smooth = level > 1
    return obj

def wall(a, b, fixed, *, along_x=True, low=FLOOR, high=2.95, mat="wall", parent=structure, solid=False):
    center, width = (a+b)/2, b-a
    point = (center,(high+low)/2,fixed) if along_x else (fixed,(high+low)/2,center)
    size = (width,high-low,.17) if along_x else (.17,high-low,width)
    box("Wall",point,size,mat,parent,blocking=solid)

def window(a,b,z,lo,hi,parent,pick_name=None):
    node = group(pick_name,parent) if pick_name else parent
    for level in [lo,hi]:
        box("Window frame",((a+b)/2,level,z),(b-a+.05,.052,.16),"trim",node)
    divisions = 4 if b-a > 2 else 2
    for i in range(divisions+1):
        x = a+(b-a)*i/divisions
        box("Mullion",(x,(hi+lo)/2,z),(.055,hi-lo,.16),"trim",node)
    box("Glass",((a+b)/2,(hi+lo)/2,z),(b-a-.06,hi-lo-.055,.018),"glass",node)
    box("Sill",((a+b)/2,lo-.035,z-.04),(b-a+.11,.045,.31),"stone",node)

def partition(z, doors):
    last = -6.51
    for index,(lo,hi) in enumerate(doors):
        wall(last,lo,z,solid=True)
        wall(lo,hi,z,low=2.3)
        for x in (lo,hi):
            box("Door jamb",(x,1.24,z),(.046,2.16,.196),"oak",structure)
        box("Door header",((lo+hi)/2,2.31,z),(hi-lo+.046,.064,.196),"oak",structure)
        if index < 2:
            box("Pocket door stile",(hi-.064,1.256,z),(.089,2.15,.057),"oak",structure,bevel=.011)
            box("Recessed pull",(hi-.069,1.24,z-.034),(.027,.095,.018),"metal",structure)
        else:
            leaf = hi - lo - .08
            box("Open timber door",(lo+.068,1.257,z-leaf/2),(.043,2.17,leaf),"oak",structure,bevel=.016)
            box("Door handle",(lo+.104,1.22,z-leaf+.08),(.085,.041,.13),"metal",structure,bevel=.012)
        last=hi
    wall(last,6.51,z,solid=True)

def plant(x,z,scale=1,parent=interior,ground=FLOOR):
    cylinder("Terracotta pot",(x,ground+.18*scale,z),.23*scale,.36*scale,"clay",parent,14)
    cylinder("Pot rim",(x,ground+.36*scale,z),.247*scale,.045*scale,"clay",parent,14)
    cylinder("Soil",(x,ground+.38*scale,z),.218*scale,.018*scale,"earth",parent,14)
    for i in range(7):
        theta=i*2.4
        blob("Leaf",(x+.16*scale*math.cos(theta),ground+scale*(.52+i*.033),z+.16*scale*math.sin(theta)),
             (.15*scale,.22*scale,.10*scale),"green" if i%2 else "leaf_light",parent,1)

def solid_mesh(name, coords, faces, mat, parent):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([xyz(point) for point in coords], [], faces)
    edit = bmesh.new()
    edit.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(edit, faces=list(edit.faces))
    edit.to_mesh(mesh)
    edit.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.data.materials.append(M[mat])
    return obj

def roof_y(z):
    return 5.69 - .575 * abs(z - .04)

def roof_strip(name, x0, x1, z0, z1, y0, y1, thickness, mat, parent):
    vertices = [(x0,y0,z0),(x1,y0,z0),(x1,y1,z1),(x0,y1,z1)]
    return solid_mesh(name, vertices+[(x,y+thickness,z) for x,y,z in vertices],FACES,mat,parent)

def saddle(name, x0, x1, z0, z1, ridge, eaves, peak, parent):
    for start,end,h0,h1 in ((z0,ridge,eaves,peak),(ridge,z1,peak,eaves)):
        roof_strip(name,x0,x1,start,end,h0,h1,.13,"roof_tile",parent)
        for i in range(round((x1-x0)/.46)+1):
            x=x0+(x1-x0)*i/round((x1-x0)/.46)
            roof_strip("Standing seam",x-.012,x+.012,start,end,h0+.137,h1+.137,.030,"roof_rib",parent)
    box("Ridge flashing",((x0+x1)/2,peak+.15,ridge),(x1-x0,.09,.16),"slate",parent)
    for x in (x0+.34,x1-.34):
        points = [(x-.07,eaves,z0+.12),(x-.07,peak-.02,ridge),(x-.07,eaves,z1-.12)]
        solid_mesh("Gable",points+[(a+.14,b,c) for a,b,c in points],
                   [(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)],"limestone",parent)


# ---------------------------------------------------------------------------
# New 14 x 12.8 m, 11-space wall shell.
# The original garden, pool, garage and roof design are retained; the main
# house shell is replaced and all interior furniture / fittings / equipment
# are omitted for this stage.
# ---------------------------------------------------------------------------

# New facade/module groups.  SouthFacade and EastFacade already exist in the
# shared header; keeping all four facade names leaves room for later wiring.
north = group("NorthFacade")
west = group("WestFacade")

# The old pool/courtyard set is reused, but moved to the north side of the new
# house.  In DwellWell's (x, height, z) convention a group position z=-19.4
# translates its children by -19.4 in world z.  This puts the old pool/dining
# terrace group in front of the new north-facing entrance while keeping its
# original geometry, board deck, loungers and parasol.
courtyard = group("FrontCourtyard", garden, (0, 0, -19.4))

# Site dimensions and the new pool opening.  The front of the plot is north.
SITE_X0, SITE_X1 = -12.5, 12.5
SITE_NZ, SITE_SZ = -14.7, 10.3
POOL_X0, POOL_X1 = -8.58, -2.28
POOL_NZ, POOL_SZ = -13.28, -10.12

# Site platform around the pool opening.
for x0, x1, z0, z1 in [
    (SITE_X0, SITE_X1, SITE_NZ, POOL_NZ),
    (SITE_X0, SITE_X1, POOL_SZ, SITE_SZ),
    (SITE_X0, POOL_X0, POOL_NZ, POOL_SZ),
    (POOL_X1, SITE_X1, POOL_NZ, POOL_SZ),
]:
    box("Site platform", ((x0 + x1) / 2, -.37, (z0 + z1) / 2),
        (x1 - x0, .54, z1 - z0), "slab", garden, bevel=.035)

# Lawn surface, also leaving the pool opening free.  The new foundation and
# garage plinth sit on top of this layer.
for x0, x1, z0, z1 in [
    (SITE_X0 + .20, SITE_X1 - .20, SITE_NZ + .15, POOL_NZ),
    (SITE_X0 + .20, SITE_X1 - .20, POOL_SZ, SITE_SZ - .10),
    (SITE_X0 + .20, POOL_X0, POOL_NZ, POOL_SZ),
    (POOL_X1, SITE_X1 - .20, POOL_NZ, POOL_SZ),
]:
    box("Lawn", ((x0 + x1) / 2, -.080, (z0 + z1) / 2),
        (x1 - x0, .16, z1 - z0), "grass", garden)

# New main house foundation.  The walls have a clear height of about 2.8 m:
# finished floor +0.16, wall head +2.95.
box("Foundation", (0, .035, 0), (14.24, .23, 12.24), "slab", structure, bevel=.045)

# The 0.8 m deep north entrance projection accounts for the overall 12.8 m
# depth of the reference plan (14 x 12.8 m); the enclosed room walls are 12 m
# deep, matching the wall centre-line drawing.
box("Entry threshold", (1.22, .060, -6.05), (2.60, .090, .10), "stone", garden, bevel=.020)

# The old front terrace is reused as a north terrace between the house and the
# relocated pool.  The original pedestrian approach was shortened to two
# segments so that it does not enter the new building.
box("Travertine terrace", (-2.0, .049, -8.35), (9.60, .105, 1.43), "limestone", garden, bevel=.035)
box("Front approach", (1.22, .055, -11.7325), (1.50, .097, 5.335), "stone", garden)
box("Entry walk", (1.22, .055, -6.45), (1.50, .097, .70), "stone", garden)

# Pool/courtyard group: copied from the original villa but parented to the
# transformed FrontCourtyard group.  The set includes the pool basin, liner,
# coping, deck boards, submerged steps, handrails, loungers and parasol.
for x in (-8.50, -2.36):
    box("Side liner", (x, -.65, 7.70), (.12, 1.45, 3.08), "pool_tile", courtyard)
for z in (6.16, 9.24):
    box("End liner", (-5.43, -.65, z), (6.25, 1.45, .14), "pool_tile", courtyard)
for x, z, w, d in [(-8.73, 7.72, .50, 4.45), (-2.03, 7.72, .55, 4.45),
                    (-5.43, 5.82, 6.50, .73), (-5.43, 9.54, 6.5, .72)]:
    box("Pool deck", (x, .032, z), (w, .071, d), "oak", courtyard)
    for i in range(max(2, round(w / .22))):
        box("Deck board joint", (x - w / 2 + i * .22, .073, z), (.012, .006, d), "wood", courtyard)
box("Pool basin", (-5.43, -1.403, 7.70), (6.16, .10, 3.04), "pool_tile", courtyard)
for x in [-8.54, -2.32]:
    box("Pool coping", (x, .092, 7.70), (.18, .16, 3.25), "porcelain", courtyard)
for z in [6.13, 9.27]:
    box("Pool coping", (-5.43, .092, z), (6.40, .16, .19), "porcelain", courtyard)
pool = group("PoolWater", courtyard)
box("Pool water surface", (-5.43, .041, 7.70), (6.01, .012, 2.94), "water", pool)
for i in range(6):
    box("Pool stair", (-7.71, -.064 - i * .222, 6.34 + i * .24), (1.06, .16, .245), "pool_tile", courtyard)
for x in (-8.22, -7.20):
    cylinder("Pool grip", (x, .28, 6.29), .028, 1.12, "metal", courtyard)
    box("Hand rail", (x, .82, 6.23), (.055, .055, .60), "metal", courtyard, bevel=.02)
for x in [-7.42, -6.20]:
    box("Lounger oak frame", (x, .227, 9.67), (.65, .28, 1.06), "wood", courtyard, bevel=.026)
    box("Lounger cushion", (x, .378, 9.66), (.60, .068, .98), "linen", courtyard, bevel=.028)
    roof_strip("Reclined lounger back", x - .30, x + .30, 9.84, 10.27, .38, .55, .06, "linen", courtyard)
cylinder("Parasol pole", (-8.28, .91, 9.46), .035, 1.80, "metal", courtyard)
blob("Garden parasol", (-8.28, 1.81, 9.46), (.86, .13, .86), "linen", courtyard)

# Driveway and garage are retained but shifted east to clear the new, wider
# main house.  The garage walls/roof/car are all children of their groups, so
# moving the groups moves the complete garage.
box("Driveway", (9.65, .05, 6.66), (3.83, .10, 7.23), "stone", garden)
for i in range(8):
    box("Drive paving", (9.65, .102, 3.27 + i * .90), (3.77, .008, .018), "plaster", garden)

# Garden beds, trees and planting.  Positions that conflict with the new house
# have been adjusted; all other existing courtyard vegetation is kept.
box("West garden bed", (-9.65, .028, 1.08), (2.01, .13, 8.77), "earth", garden, bevel=.032)
box("Front flower bed", (-.41, .024, 8.13), (2.76, .12, 2.31), "earth", garden, bevel=.040)
for x, z, scale in [(-9.71, -2.95, 1.15), (-9.95, 2.84, 1), (-10.04, 7.56, .94),
                     (10.50, -4.2, 1.12), (12.05, -6.55, .90), (-.88, 8.25, .72)]:
    cylinder("Garden tree trunk", (x, .75 * scale, z), .115 * scale, 1.58 * scale, "wood", garden, 10)
    for i in range(6):
        t = i * 2.4
        tint = ("green", "leaf_light", "leaf_dark")[i % 3]
        blob("Tree crown", (x + .43 * scale * math.cos(t), (1.89 + i * .11) * scale, z + .45 * scale * math.sin(t)),
             (.66 * scale, .64 * scale, .67 * scale), tint, garden)
for i in range(26):
    z = -2.75 + i * .29
    blob("Planting foliage", (-9.60 + .60 * math.cos(i * 2.3), .25, z), (.37, .31, .34),
         random.choice(("leaf_light", "moss", "olive")), garden, 1)
    if i % 2 == 0:
        blob("Flower spike", (-8.91, .33, z), (.12, .20, .13), ("lavender", "clay", "pale")[i % 3], garden, 1)
for i in range(14):
    x = -1.56 + (i % 7) * .38
    z = 7.19 + (i // 7) * 1.67
    blob("Front planting", (x, .21, z), (.26, .22, .26), ("green", "lavender", "olive", "clay")[i % 4], garden, 1)
for z in [-.81, 1.35, 3.55]:
    plant(-7.64, z, .78, garden, .013)

# Rear garden fence from the old model now closes the new north edge, with an
# opening aligned to the new front approach.
for x in range(-11, 12):
    if -1.2 <= x <= 2.4:
        continue
    box("Rear garden fence post", (x, .48, -14.55), (.082, 1.02, .105), "trim", garden)
for a, b in [(-11, -1.2), (2.4, 11)]:
    box("Rear garden fence rails", ((a + b) / 2, .66, -14.55), (b - a, .060, .085), "trim", garden)
    box("Rear garden fence rails", ((a + b) / 2, .28, -14.55), (b - a, .060, .085), "trim", garden)

# Garage.
box("Garage plinth", (8.70, .034, .86), (4.20, .192, 6.05), "slab", garage)
wall(-2.10, 3.75, 6.77, along_x=False, parent=garage, solid=True)
wall(-2.10, 3.75, 10.59, along_x=False, parent=garage, solid=True)
wall(6.77, 10.59, -2.11, parent=garage, solid=True)
wall(6.77, 7.30, 3.77, parent=garage, solid=True)
wall(10.13, 10.59, 3.77, parent=garage, solid=True)
wall(7.30, 10.13, 3.77, low=2.39, parent=garage)
for x in [7.26, 10.17]:
    box("Garage jamb", (x, 1.28, 3.785), (.10, 2.28, .18), "trim", garage)
box("Garage lintel", (8.71, 2.44, 3.80), (3.05, .18, .19), "trim", garage)
garage_door = group("GarageDoor", garage, (8.71, 2.38, 3.75))
box("Garage shutter", (0, 0, -1.09), (2.86, .10, 2.18), "oak", garage_door)
for i in range(1, 9):
    box("Garage door seam", (0, -.053, -i * .24), (2.78, .013, .012), "wood", garage_door)
saddle("Garage pitched roof", 6.49, 10.91, -2.37, 4.13, .88, 3.03, 4.27, garage_roof)
box("Car lower body", (8.75, .54, .67), (1.73, .53, 4.28), "car", garage, bevel=.17, blocking=True)
box("Car upper body", (8.75, 1.00, .45), (1.56, .54, 2.06), "slate", garage, bevel=.24)
box("Car upper roof", (8.75, 1.24, .37), (1.39, .15, 1.62), "car", garage, bevel=.15)
for x in [7.86, 9.62]:
    for z in [-.66, 2.02]:
        tire = cylinder("Car tire", (x, .325, z), .31, .23, "ink", garage, 20)
        tire.rotation_euler.y = math.pi / 2
        hub = cylinder("Wheel face", (x + (.121 if x > 8.5 else -.121), .325, z), .17, .031, "metal", garage, 16)
        hub.rotation_euler.y = math.pi / 2
for x in [8.14, 9.36]:
    box("Car headlamp", (x, .61, 2.81), (.37, .12, .055), "pale", garage, bevel=.014)
    box("Car tail lamp", (x, .59, -1.48), (.34, .10, .054), "clay", garage, bevel=.014)
garage.location.x += 1.0
garage_roof.location.x += 1.0

# ---------------------------------------------------------------------------
# New wall shell, from the 11-space reference plan.
# ---------------------------------------------------------------------------

# Plan nodes (metres, x east, y south) and walls.  Mapping into the DwellWell
# scene is x_world = x_plan - 7, z_world = y_plan - 6, so the top/north wall of
# the reference drawing sits at z = -6 and the entrance faces north.
PLAN_NODES = {
    "n0": (0, 0), "n1": (3.75, 0), "n2": (7.37, 0), "n3": (9.05, 0), "n4": (11.15, 0), "n5": (14, 0),
    "n6": (14, 2.25), "n7": (14, 5.55), "n8": (14, 8.5), "n9": (14, 12),
    "n10": (9.05, 12), "n11": (3.75, 12), "n12": (0, 12),
    "n24": (9.05, 2.25), "n25": (9.05, 5.55), "n26": (9.05, 8.5), "n27": (11.15, 2.25),
    # Kitchen width: 3300 clear; 200 shared wall; entrance 1500 clear.
    "n47": (3.82, 0), "n48": (3.82, 2.25),
    # Foyer south wall moved north to the shoe-cabinet end; the kitchen east
    # wall is shortened to the same cabinet-aligned point.
    "n49": (7.37, 2.132), "n50": (7.37, 2.132), "n51": (9.05, 2.132),
    "n28": (11.65, 5.55), "n29": (11.65, 8.5),
    # New west-side bathroom / bedroom block.
    "n30": (0, 4.2), "n31": (0, 5.7), "n32": (0, 7.2),
    "n33": (2.0, 4.2), "n34": (2.0, 4.2), "n35": (2.0, 5.7), "n36": (2.0, 6.33), "n37": (2.0, 7.2),
    "n38": (3.75, 2.25), "n39": (3.75, 4.2), "n40": (3.75, 4.2), "n41": (3.75, 6.33),
    "n42": (3.75, 6.5), "n43": (3.75, 7.2),
    # Kitchen + 450 mm service shaft + entrance.
    "n44": (6.94, 0), "n45": (6.94, 2.25), "n46": (7.37, 2.25),
    # New master-suite bathroom: 1.2 m entry corridor on the west, 1.7 m
    # deep en-suite against the north side, full-width wardrobe to its south.
    "n52": (10.41, 5.55), "n53": (10.41, 7.41), "n54": (14, 7.41),
}
WORLD_NODES = {k: (x - 7.0, y - 6.0) for k, (x, y) in PLAN_NODES.items()}

WALLS = [
    # exterior
    ("ext_top_4", "n0", "n1", "ext"), ("ext_top_5", "n1", "n2", "ext"),
    ("ext_top_entry", "n2", "n3", "ext"), ("ext_top_6", "n3", "n4", "ext"),
    ("ext_top_7", "n4", "n5", "ext"), ("ext_right_7", "n5", "n6", "ext"),
    ("ext_right_8", "n6", "n7", "ext"), ("ext_right_10", "n7", "n8", "ext"),
    ("ext_right_11", "n8", "n9", "ext"), ("ext_bottom_1", "n12", "n11", "ext"),
    ("ext_bottom_5", "n11", "n10", "ext"), ("ext_bottom_11", "n10", "n9", "ext"),
    ("ext_left_1", "n32", "n12", "ext"), ("ext_left_2", "n31", "n32", "ext"),
    ("ext_left_3", "n30", "n31", "ext"), ("ext_left_4", "n0", "n30", "ext"),
    # interior
    ("int_r5_w", "n38", "n11", "int"),
    ("int_wet_x2", "n33", "n37", "int"),
    ("int_wet_bath1_n", "n30", "n33", "int"),
    ("int_wet_bath_split", "n31", "n35", "int"),
    ("int_wet_bath2_s", "n32", "n37", "int"),
    ("int_wet_ext_s", "n34", "n40", "int"),
    ("int_wet_ext_n", "n36", "n41", "int"),
    ("int_kitchen_w", "n47", "n48", "int"),
    ("int_entry_w", "n2", "n49", "int"),
    ("int_kitchen_s", "n48", "n46", "int"),
    ("int_entry_s", "n50", "n51", "int"),
    ("int_r8_w", "n24", "n25", "int"), ("int_r9_w", "n25", "n26", "int"),
    ("int_r11_w", "n26", "n10", "int"), ("int_r6_r7", "n4", "n27", "int"),
    ("int_r6_s", "n24", "n27", "int"), ("int_r7_s", "n27", "n6", "int"),
    ("int_r8_s1", "n25", "n28", "int"), ("int_r10_s", "n28", "n7", "int"),
    # int_r9_b is intentionally omitted: rooms 9 and 11 now form one suite.
    ("int_bath_west", "n52", "n53", "int"),
    ("int_bath_south", "n53", "n54", "int"),
]

# Opening type, offset from wall start, width (all from the reference base).
OPENINGS = {
    "ext_top_4": [("tilt_turn", 1.175, 1.40)],
    "ext_left_3": [("bath_window", .35, .80)],
    "ext_left_2": [("bath_window", .35, .80)],
    "ext_bottom_1": [("tilt_turn", 1.175, 1.40)],
    "ext_bottom_5": [("floor_window", .10, 5.10)],
    "ext_bottom_11": [("window", 1.525, 1.90)],
    # Room 8 east window: same 1.70 m size, now centred on the desk below it.
    "ext_right_8": [("window", .70, 1.90)],
    "ext_right_7": [("bath_window", .285, .80)],
    "ext_right_10": [("bath_window", .25, .80)],
    "ext_top_5": [("bath_window", 1.40, 1.10)],
    "ext_top_entry": [("entry", .33, 1.00)],
    "int_r5_w": [("door", .55, .90), ("slider", 3.00, .80), ("door", 4.30, .90)],
    "int_wet_x2": [],
    "int_wet_bath1_n": [("slider", 1.00, .85)],
    "int_wet_bath2_s": [("slider", 1.00, .85)],
    # The old 1.0 m kitchen doorway is closed.  The whole south wall is a half
    # wall, matching the former blue sink section; the old east sink unit is
    # removed and the sink moves to the middle/green bay.
    "int_kitchen_s": [("half_wall", 0.0, 2.70), ("clear", 2.70, .85)],
    "int_entry_s": [("opening", .38, .90)],
    # Room 7 door: 750 clear between jambs, starting 150 mm from the finished
    # south-west corner; the 35 mm wall finish is added below.
    "int_r7_s": [("door", 1.78, .86)],
    # Room 8 door moved north so the single bed can sit with its head on the
    # west wall without overlapping the doorway.
    "int_r8_w": [("door", .25, .95)],
    "int_r9_w": [("door", .05, .95)],
    "int_r11_w": [],
    "int_bath_west": [("door", .80, .80)],
}

W_BOTTOM = FLOOR
W_TOP = 2.95
HALF_WALL_H = 1.05
WIN_SILL = .90
WIN_HEAD = 2.40
FLOOR_WIN_SILL = .08
FLOOR_WIN_HEAD = 2.68
DOOR_HEAD = 2.40
EXT_THICK = .20
INT_THICK = .16

# Bathroom window: 30 cm fixed lower pane plus a top-hung upper sash.  The
# opening is on the west wall of room 2.  The window sill is also used as the
# tissue-box ledge.
BATH_WIN_SILL = .95
BATH_WIN_HEAD = 1.92
BATH_WIN_FIXED_TOP = 1.30
BATH_WIN_Z0, BATH_WIN_Z1 = .55, 1.35
FROST_SILL = 1.25
FROST_HEAD = 2.25


def segment(axis, start, end, fixed, thick, low, high, parent, tag="Wall"):
    if end - start < .005:
        return
    if axis == "h":
        box(tag, ((start + end) / 2, (low + high) / 2, fixed), (end - start, high - low, thick), "wall", parent)
    else:
        box(tag, (fixed, (low + high) / 2, (start + end) / 2), (thick, high - low, end - start), "wall", parent)


def frame_box(axis, start, end, fixed, thick, low, high, parent, name, mat="trim"):
    """A frame/panel box inside a wall plane (used for jambs, heads and sashes)."""
    if axis == "h":
        box(name, ((start + end) / 2, (low + high) / 2, fixed), (end - start, high - low, thick), mat, parent)
    else:
        box(name, (fixed, (low + high) / 2, (start + end) / 2), (thick, high - low, end - start), mat, parent)


def window_unit(axis, start, end, fixed, thick, parent):
    width = end - start
    height = WIN_HEAD - WIN_SILL
    mid = (start + end) / 2
    # outer frame
    frame_box(axis, start, end, fixed, thick + .06, WIN_SILL - .026, WIN_SILL + .026, parent, "Window frame")
    frame_box(axis, start, end, fixed, thick + .06, WIN_HEAD - .026, WIN_HEAD + .026, parent, "Window frame")
    divisions = 4 if width > 2 else 2
    for i in range(divisions + 1):
        at = start + width * i / divisions
        frame_box(axis, at, at + .05, fixed, thick + .06, WIN_SILL, WIN_HEAD, parent, "Mullion")
    # glass
    if axis == "h":
        box("Glass", (mid, (WIN_SILL + WIN_HEAD) / 2, fixed), (width - .06, height - .055, .018), "glass", parent)
    else:
        box("Glass", (fixed, (WIN_SILL + WIN_HEAD) / 2, mid), (.018, height - .055, width - .06), "glass", parent)
    # sill / exterior ledge
    if axis == "h":
        box("Sill", (mid, WIN_SILL - .035, fixed), (width + .11, .045, .31), "stone", parent)
    else:
        box("Sill", (fixed, WIN_SILL - .035, mid), (.31, .045, width + .11), "stone", parent)


def floor_window_unit(axis, start, end, fixed, thick, parent):
    """Full-height sliding-style living-room glazing."""
    width = end - start
    height = FLOOR_WIN_HEAD - FLOOR_WIN_SILL
    mid = (start + end) / 2
    frame_box(axis, start, end, fixed, thick + .07, FLOOR_WIN_SILL, FLOOR_WIN_SILL + .05,
              parent, "Floor window frame")
    frame_box(axis, start, end, fixed, thick + .07, FLOOR_WIN_HEAD - .05, FLOOR_WIN_HEAD,
              parent, "Floor window frame")
    for at in (start, end - .05):
        frame_box(axis, at, at + .05, fixed, thick + .07, FLOOR_WIN_SILL, FLOOR_WIN_HEAD,
                  parent, "Floor window stile")
    divisions = 4 if width > 4 else 2
    for i in range(1, divisions):
        at = start + width * i / divisions
        frame_box(axis, at, at + .045, fixed, thick + .07, FLOOR_WIN_SILL, FLOOR_WIN_HEAD,
                  parent, "Floor window mullion")
    if axis == "h":
        box("Floor window glass", (mid, (FLOOR_WIN_SILL + FLOOR_WIN_HEAD) / 2, fixed),
            (width - .08, height - .08, .018), "glass", parent)
    else:
        box("Floor window glass", (fixed, (FLOOR_WIN_SILL + FLOOR_WIN_HEAD) / 2, mid),
            (.018, height - .08, width - .08), "glass", parent)


def tilt_turn_unit(axis, start, end, fixed, thick, parent, tag="Elder"):
    """Inward tilt-and-turn window: one wide fixed centre pane, a fixed
    lower strip on each side, and one operable upper sash per side.  The
    sashes are exported closed; the runtime drives their turn/tilt motion
    and the associated hinge, lock and stay hardware."""
    width = end - start
    height = WIN_HEAD - WIN_SILL
    mid = (start + end) / 2
    window = group(tag + "ElderWindow", parent, (0, 0, 0))
    frame_box(axis, start, end, fixed, thick + .05, WIN_SILL - .026, WIN_SILL + .026,
              window, "Tilt-turn frame", "white")
    frame_box(axis, start, end, fixed, thick + .05, WIN_HEAD - .026, WIN_HEAD + .026,
              window, "Tilt-turn frame", "white")
    for at in (start, end - .05):
        frame_box(axis, at, at + .05, fixed, thick + .05, WIN_SILL, WIN_HEAD,
                  window, "Tilt-turn stile", "white")
    if axis != "h":
        # No vertical-wall tilt-turn windows are used in this stage; fall back
        # to a fixed pane so the opening stays readable if one is added later.
        box("Tilt-turn glass", (fixed, (WIN_SILL + WIN_HEAD) / 2, mid),
            (.018, height - .06, width - .08), "glass", window)
        return
    side = width * .24
    centre = width - 2 * side
    inward = 1 if fixed < 0 else -1
    split = 1.10
    # The wide centre pane remains fixed full height.
    box("Tilt-turn fixed glass", (mid, (WIN_SILL + WIN_HEAD) / 2, fixed),
        (centre - .09, height - .06, .018), "glass", window)
    for at in (start + side, end - side):
        frame_box(axis, at, at + .05, fixed, thick + .05, WIN_SILL, WIN_HEAD,
                  window, "Tilt-turn mullion", "white")
    # Each side section has a fixed lower pane and an operable tilt/turn
    # upper sash.  Transoms divide at 1.10 m.
    for s0, s1 in ((start, start + side), (end - side, end)):
        frame_box(axis, s0 + .035, s1 - .035, fixed, thick + .04, split - .02, split + .02,
                  window, "Tilt-turn side transom", "white")
    box("Tilt-turn fixed glass", (start + side / 2, (WIN_SILL + split) / 2, fixed),
        (side - .09, split - WIN_SILL - .07, .018), "glass", window)
    box("Tilt-turn fixed glass", (end - side / 2, (WIN_SILL + split) / 2, fixed),
        (side - .09, split - WIN_SILL - .07, .018), "glass", window)

    upper_lo = split + .02
    upper_hi = WIN_HEAD - .05
    sash_h = upper_hi - upper_lo
    sash_w = side - .08
    plane = fixed + inward * (thick / 2 + .02)
    for label, sash_mid, handle_x in (
            ("Left", start + side / 2, sash_w / 2 - .02),
            ("Right", end - side / 2, -(sash_w / 2 - .02))):
        sash = group(tag + "Sash" + label, window, (sash_mid, upper_lo, plane))
        box("Tilt-turn sash glass", (0, sash_h / 2, 0),
            (sash_w - .04, sash_h - .06, .018), "glass", sash)
        for x in (-(sash_w - .04) / 2, (sash_w - .04) / 2):
            box("Tilt-turn sash stile", (x, sash_h / 2, 0),
                (.05, sash_h, .045), "white", sash, bevel=.008)
        for y in (.0, sash_h - .05):
            box("Tilt-turn sash rail", (0, y, 0),
                (sash_w - .02, .05, .045), "white", sash, bevel=.008)
        box("Tilt-turn handle", (handle_x, 1.10 - upper_lo, inward * .045),
            (.035, .11, .045), "metal", sash, bevel=.009)

def door_unit(axis, start, end, fixed, thick, parent, entry=False, slider=False):
    width = end - start
    mid = (start + end) / 2
    if slider:
        # Refined single-leaf horizontal sliding door: slim overhead track that
        # extends to the left, two hanger rollers, a framed timber leaf with an
        # inset panel, a vertical pull at 1.10 m, and a floor guide.
        if axis == "h":
            inward = 1 if fixed < 0 else -1
            plane = fixed + inward * (thick / 2 + .045)
            track_lo = start - .85
            box("Sliding door track", ((track_lo + end) / 2, DOOR_HEAD + .025, plane),
                (end - track_lo, .035, .050), "metal", parent, bevel=.006)
            box("Sliding door track end stop", (track_lo, DOOR_HEAD + .025, plane),
                (.045, .070, .060), "metal", parent, bevel=.006)
            # leaf is closed over the opening; the track lets it slide left
            leaf_c = mid
            leaf_w = width + .05
            leaf_h = DOOR_HEAD - W_BOTTOM - .09
            leaf_y = W_BOTTOM + leaf_h / 2 + .02
            box("Sliding door leaf", (leaf_c, leaf_y, plane), (leaf_w, leaf_h, .045),
                "oak", parent, bevel=.012)
            box("Sliding door inset panel", (leaf_c, leaf_y, plane + inward * .026),
                (leaf_w - .18, leaf_h - .20, .020), "pale", parent, bevel=.040)
            for xx in (leaf_c - .27, leaf_c + .27):
                box("Sliding door hanger", (xx, DOOR_HEAD - .01, plane),
                    (.055, .075, .045), "metal", parent, bevel=.010)
                cylinder("Sliding door roller", (xx, DOOR_HEAD + .025, plane),
                         .025, .035, "metal", parent, 16).rotation_euler.x = math.pi / 2
            box("Sliding door floor guide", (leaf_c + leaf_w / 2 - .12, .19, plane),
                (.05, .06, .04), "metal", parent, bevel=.008)
            box("Sliding door pull", (leaf_c + leaf_w / 2 - .12, 1.10, plane + inward * .065),
                (.030, .26, .030), "metal", parent, bevel=.008)
        else:
            inward = 1 if fixed < 0 else -1
            plane = fixed + inward * (thick / 2 + .045)
            track_lo = start - .85
            box("Sliding door track", (plane, DOOR_HEAD + .025, (track_lo + end) / 2),
                (.050, .035, end - track_lo), "metal", parent, bevel=.006)
            box("Sliding door track end stop", (plane, DOOR_HEAD + .025, track_lo),
                (.060, .070, .045), "metal", parent, bevel=.006)
            leaf_c = mid
            leaf_w = width + .05
            leaf_h = DOOR_HEAD - W_BOTTOM - .09
            leaf_y = W_BOTTOM + leaf_h / 2 + .02
            box("Sliding door leaf", (plane, leaf_y, leaf_c), (.045, leaf_h, leaf_w),
                "oak", parent, bevel=.012)
            box("Sliding door inset panel", (plane + inward * .026, leaf_y, leaf_c),
                (.020, leaf_h - .20, leaf_w - .18), "pale", parent, bevel=.040)
            for zz in (leaf_c - .27, leaf_c + .27):
                box("Sliding door hanger", (plane, DOOR_HEAD - .01, zz),
                    (.045, .075, .055), "metal", parent, bevel=.010)
                cylinder("Sliding door roller", (plane, DOOR_HEAD + .025, zz),
                         .025, .035, "metal", parent, 16).rotation_euler.y = math.pi / 2
            box("Sliding door floor guide", (plane, .19, leaf_c + leaf_w / 2 - .12),
                (.04, .06, .05), "metal", parent, bevel=.008)
            box("Sliding door pull", (plane + inward * .065, 1.10, leaf_c + leaf_w / 2 - .12),
                (.030, .26, .030), "metal", parent, bevel=.008)
        return
    # jambs and head
    frame_box(axis, start, start + .055, fixed, thick + .04, W_BOTTOM, DOOR_HEAD, parent, "Door jamb", "trim")
    frame_box(axis, end - .055, end, fixed, thick + .04, W_BOTTOM, DOOR_HEAD, parent, "Door jamb", "trim")
    frame_box(axis, start, end, fixed, thick + .04, DOOR_HEAD - .04, DOOR_HEAD + .03, parent, "Door head", "trim")
    leaf_w = width - .12
    leaf_lo = W_BOTTOM + .015
    leaf_hi = DOOR_HEAD - .075
    if axis == "h":
        if entry:
            box("Entry door glazed leaf", (mid, (leaf_lo + leaf_hi) / 2, fixed), (leaf_w - .07, leaf_hi - leaf_lo, .045), "glass", parent)
        else:
            box("Door leaf", (mid, (leaf_lo + leaf_hi) / 2, fixed), (leaf_w, leaf_hi - leaf_lo, .045), "oak", parent, bevel=.012)
            box("Door handle", (end - .16, 1.18, fixed - .07), (.045, .12, .035), "metal", parent)
    else:
        if entry:
            box("Entry door glazed leaf", (fixed, (leaf_lo + leaf_hi) / 2, mid), (.045, leaf_hi - leaf_lo, leaf_w - .07), "glass", parent)
        else:
            box("Door leaf", (fixed, (leaf_lo + leaf_hi) / 2, mid), (.045, leaf_hi - leaf_lo, leaf_w), "oak", parent, bevel=.012)
            box("Door handle", (fixed - .07, 1.18, end - .16), (.035, .12, .045), "metal", parent)
    if entry:
        # slim timber frame around the glazed entry leaf
        for at in (start + .03, end - .035):
            frame_box(axis, at, at + .035, fixed, thick + .05, W_BOTTOM, DOOR_HEAD, parent, "Entry door stile", "trim")
        frame_box(axis, start, end, fixed, thick + .05, DOOR_HEAD - .04, DOOR_HEAD + .02, parent, "Entry door top rail", "trim")
        frame_box(axis, start, end, fixed, thick + .05, W_BOTTOM, W_BOTTOM + .04, parent, "Entry door bottom rail", "trim")


def door_out_unit(axis, start, end, fixed, thick, parent, out_sign=1):
    """Opening-out swing door, shown fully open toward the public side."""
    width = end - start
    frame_box(axis, start, start + .055, fixed, thick + .04, W_BOTTOM, DOOR_HEAD, parent, "Door jamb", "trim")
    frame_box(axis, end - .055, end, fixed, thick + .04, W_BOTTOM, DOOR_HEAD, parent, "Door jamb", "trim")
    frame_box(axis, start, end, fixed, thick + .04, DOOR_HEAD - .04, DOOR_HEAD + .03, parent, "Door head", "trim")
    leaf_w = width - .12
    leaf_lo = W_BOTTOM + .015
    leaf_hi = DOOR_HEAD - .075
    if axis != "v":
        box("Outward door leaf", (start + .055 + leaf_w / 2, (leaf_lo + leaf_hi) / 2, fixed),
            (leaf_w, leaf_hi - leaf_lo, .045), "oak", parent, bevel=.012)
        return
    hinge_z = start + .055
    leaf = group("Outward door leaf", parent, (fixed, 0.0, hinge_z))
    leaf.rotation_euler.y = math.radians(90) * out_sign
    box("Outward door slab", (0, (leaf_lo + leaf_hi) / 2, leaf_w / 2),
        (.045, leaf_hi - leaf_lo, leaf_w), "oak", leaf, bevel=.012)
    box("Outward door inset", (0, (leaf_lo + leaf_hi) / 2 + .02, leaf_w / 2),
        (.050, leaf_hi - leaf_lo - .22, leaf_w - .16), "pale", leaf, bevel=.022)
    box("Outward door pull", (-.075, 1.10, leaf_w - .12),
        (.035, .24, .035), "metal", leaf, bevel=.010)
    box("Outward door pull", (.075, 1.10, leaf_w - .12),
        (.035, .24, .035), "metal", leaf, bevel=.010)
    for y in (leaf_lo + .22, leaf_hi - .22):
        box("Outward door hinge", (fixed, y, hinge_z), (.06, .15, .045), "metal", parent, bevel=.010)


def bath_window_unit(axis, start, end, fixed, thick, parent):
    """Bath window: fixed lower pane plus a top-hung outward awning sash.
    Supports both vertical walls and the horizontal north kitchen wall."""
    frame_depth = thick + .06
    width = end - start
    mid = (start + end) / 2
    frame_box(axis, start, end, fixed, frame_depth, BATH_WIN_SILL, BATH_WIN_SILL + .05,
              parent, "Bath window frame", "white")
    frame_box(axis, start, end, fixed, frame_depth, BATH_WIN_HEAD - .05, BATH_WIN_HEAD,
              parent, "Bath window frame", "white")
    frame_box(axis, start, start + .05, fixed, frame_depth, BATH_WIN_SILL, BATH_WIN_HEAD,
              parent, "Bath window stile", "white")
    frame_box(axis, end - .05, end, fixed, frame_depth, BATH_WIN_SILL, BATH_WIN_HEAD,
              parent, "Bath window stile", "white")
    lower_h = BATH_WIN_FIXED_TOP - (BATH_WIN_SILL + .05)
    if axis == "v":
        box("Bath window fixed glass", (fixed, (BATH_WIN_SILL + .05 + BATH_WIN_FIXED_TOP) / 2, mid),
            (.018, lower_h, width - .12), "glass", parent)
    else:
        box("Bath window fixed glass", (mid, (BATH_WIN_SILL + .05 + BATH_WIN_FIXED_TOP) / 2, fixed),
            (width - .12, lower_h, .018), "glass", parent)
    frame_box(axis, start + .04, end - .04, fixed, frame_depth,
              BATH_WIN_FIXED_TOP - .02, BATH_WIN_FIXED_TOP + .02,
              parent, "Bath window transom", "white")

    sash_w = width - .10
    sash_h = (BATH_WIN_HEAD - .05) - (BATH_WIN_FIXED_TOP + .02)
    hinge_y = BATH_WIN_HEAD - .05
    if axis == "v":
        awning = group("BathWindowAwning", parent, (fixed, hinge_y, mid))
        for z in (-sash_w / 2 + .025, sash_w / 2 - .025):
            box("Awning sash stile", (0, -sash_h / 2, z), (.05, sash_h, .05), "white", awning, bevel=.012)
        for y in (-.025, -(sash_h - .025)):
            box("Awning sash rail", (0, y, 0), (.05, .05, sash_w), "white", awning, bevel=.012)
        box("Awning sash glass", (0, -sash_h / 2, 0), (.018, sash_h - .12, sash_w - .10), "glass", awning)
        box("Awning sash handle", (0, -(sash_h - .10), sash_w / 2 - .10), (.065, .035, .13), "metal", awning, bevel=.010)
        awning.rotation_euler.y = math.radians(-18 if fixed > 0 else 18)
    else:
        awning = group("BathWindowAwning", parent, (mid, hinge_y, fixed))
        for x in (-sash_w / 2 + .025, sash_w / 2 - .025):
            box("Awning sash stile", (x, -sash_h / 2, 0), (.05, sash_h, .05), "white", awning, bevel=.012)
        for y in (-.025, -(sash_h - .025)):
            box("Awning sash rail", (0, y, 0), (sash_w, .05, .05), "white", awning, bevel=.012)
        box("Awning sash glass", (0, -sash_h / 2, 0), (sash_w - .10, sash_h - .12, .018), "glass", awning)
        box("Awning sash handle", (sash_w / 2 - .10, -(sash_h - .10), 0), (.13, .035, .065), "metal", awning, bevel=.010)
        awning.rotation_euler.x = math.radians(18 if fixed < 0 else -18)

def frosted_window_unit(axis, start, end, fixed, thick, parent):
    """Narrow fixed frosted-glass light between old bath and the wet block."""
    if axis != "v":
        raise ValueError("Frosted light is modelled on the west wall only.")
    width = end - start
    height = FROST_HEAD - FROST_SILL
    mid = (start + end) / 2
    frame_box("v", start, end, fixed, thick + .05, FROST_SILL, FROST_SILL + .04,
              parent, "Frosted window frame", "white")
    frame_box("v", start, end, fixed, thick + .05, FROST_HEAD - .04, FROST_HEAD,
              parent, "Frosted window frame", "white")
    frame_box("v", start, start + .04, fixed, thick + .05, FROST_SILL, FROST_HEAD,
              parent, "Frosted window frame", "white")
    frame_box("v", end - .04, end, fixed, thick + .05, FROST_SILL, FROST_HEAD,
              parent, "Frosted window frame", "white")
    box("Frosted window glass", (fixed, (FROST_SILL + FROST_HEAD) / 2, mid),
        (.018, height - .08, width - .08), "frosted", parent)


# Build walls in world space.  Each opening is cut through the wall; walls are
# removed below/above the opening instead of being hidden behind frames.
for wall_id, na, nb, kind in WALLS:
    ax, az = WORLD_NODES[na]
    bx, bz = WORLD_NODES[nb]
    if abs(ax - bx) < 1e-6:
        axis = "v"
        fixed = ax
        start, end = sorted((az, bz))
        length = end - start
    else:
        axis = "h"
        fixed = az
        start, end = sorted((ax, bx))
        length = end - start
    # opening offsets in the reference plan are measured from node a.  All
    # reference walls are defined in increasing coordinate order, but handle
    # the reverse case defensively.
    reverse = (az > bz) if axis == "v" else (ax > bx)
    spec = []
    for typ, off, width in OPENINGS.get(wall_id, []):
        if reverse:
            off = length - (off + width)
        spec.append((typ, off, width))
    spec.sort(key=lambda t: t[1])
    thick = EXT_THICK if kind == "ext" else INT_THICK
    if wall_id == "int_entry_w":
        thick = .20
    if wall_id == "int_kitchen_w":
        thick = .30
    if wall_id.startswith("ext_top"):
        parent = north
    elif wall_id.startswith("ext_right"):
        parent = east
    elif wall_id.startswith("ext_bottom"):
        parent = south
    elif wall_id.startswith("ext_left"):
        parent = west
    else:
        parent = structure

    pos = 0.0
    for typ, off, width in spec:
        if off > pos + .005:
            segment(axis, start + pos, start + off, fixed, thick, W_BOTTOM, W_TOP, parent)
        a0, a1 = start + off, start + off + width
        if typ == "window":
            segment(axis, a0, a1, fixed, thick, W_BOTTOM, WIN_SILL, parent)
            segment(axis, a0, a1, fixed, thick, WIN_HEAD, W_TOP, parent)
            window_unit(axis, a0, a1, fixed, thick, parent)
        elif typ == "floor_window":
            segment(axis, a0, a1, fixed, thick, W_BOTTOM, FLOOR_WIN_SILL, parent)
            segment(axis, a0, a1, fixed, thick, FLOOR_WIN_HEAD, W_TOP, parent)
            floor_window_unit(axis, a0, a1, fixed, thick, parent)
        elif typ == "tilt_turn":
            segment(axis, a0, a1, fixed, thick, W_BOTTOM, WIN_SILL, parent)
            segment(axis, a0, a1, fixed, thick, WIN_HEAD, W_TOP, parent)
            tilt_turn_unit(axis, a0, a1, fixed, thick, parent,
                           "Room4" if wall_id == "ext_top_4" else "Room1")
        elif typ == "bath_window":
            segment(axis, a0, a1, fixed, thick, W_BOTTOM, BATH_WIN_SILL, parent)
            segment(axis, a0, a1, fixed, thick, BATH_WIN_HEAD, W_TOP, parent)
            bath_window_unit(axis, a0, a1, fixed, thick, parent)
        elif typ == "frosted":
            segment(axis, a0, a1, fixed, thick, W_BOTTOM, FROST_SILL, parent)
            segment(axis, a0, a1, fixed, thick, FROST_HEAD, W_TOP, parent)
            frosted_window_unit(axis, a0, a1, fixed, thick, parent)
        elif typ == "entry":
            segment(axis, a0, a1, fixed, thick, DOOR_HEAD, W_TOP, parent)
            door_unit(axis, a0, a1, fixed, thick, parent, entry=True)
        elif typ == "slider":
            segment(axis, a0, a1, fixed, thick, DOOR_HEAD, W_TOP, parent)
            door_unit(axis, a0, a1, fixed, thick, parent, slider=True)
        elif typ == "door_out":
            segment(axis, a0, a1, fixed, thick, DOOR_HEAD, W_TOP, parent)
            door_out_unit(axis, a0, a1, fixed, thick, parent, out_sign=1)
        elif typ == "half_wall":
            segment(axis, a0, a1, fixed, thick, W_BOTTOM, HALF_WALL_H, parent)
            if axis == "h":
                box("Half-wall cap", ((a0 + a1) / 2, HALF_WALL_H + .012, fixed),
                    (a1 - a0, .035, thick + .04), "porcelain", parent, bevel=.008)
            else:
                box("Half-wall cap", (fixed, HALF_WALL_H + .012, (a0 + a1) / 2),
                    (thick + .04, .035, a1 - a0), "porcelain", parent, bevel=.008)
        elif typ == "clear":
            # Fully open wall section from floor to ceiling.
            pass
        elif typ == "opening":
            # Cased opening without a door leaf.
            segment(axis, a0, a1, fixed, thick, DOOR_HEAD, W_TOP, parent)
        else:
            segment(axis, a0, a1, fixed, thick, DOOR_HEAD, W_TOP, parent)
            door_unit(axis, a0, a1, fixed, thick, parent)
        pos = off + width
    if pos < length - .005:
        segment(axis, start + pos, end, fixed, thick, W_BOTTOM, W_TOP, parent)

# The old 450 mm service shaft is gone; the kitchen/entrance partition is the
# 200 mm shared wall built by int_entry_w.

# One continuous oak floor for the whole house.  Room functions are not
# defined by the reference plan yet; a neutral floor finish is intentional.
box("Ground floor", (0, .145, 0), (13.82, .031, 11.82), "floor", structure)
box("Floor slab", (0, .040, 0), (13.92, .210, 11.92), "slab", structure)

# ---------------------------------------------------------------------------
# Interior furniture, added room by room.
# Room 1 is the south-west secondary bedroom:
#   - double bed, head against the west wall
#   - tall wardrobe against the north wall in the north-west corner
#   - wider wardrobe, with a larger bed-to-wardrobe gap
#   - rounded nightstand on the south (window) side of the bed
#   - curtains on the south window
# Everything is still on the local wall-stage model; no other room has
# furniture yet.
# ---------------------------------------------------------------------------
room1 = group("Room1Furniture", interior)

# Double bed (1.80 m wide) with its head against the west wall.
bed = group("Room1Bed", room1)
BED_CX, BED_CZ = -5.75, 3.95
box("Bed frame", (BED_CX, .42, BED_CZ), (2.04, .38, 1.80), "oak", bed, bevel=.049, blocking=True)
box("Bed headboard", (BED_CX - 1.08, .71, BED_CZ), (.12, .91, 1.95), "wood", bed, bevel=.048)
box("Mattress", (BED_CX, .68, BED_CZ), (2.01, .28, 1.77), "linen", bed, bevel=.075)
box("Bed linen", (BED_CX + .28, .843, BED_CZ), (1.26, .095, 1.745), "blue", bed, bevel=.063)
box("Bed runner", (BED_CX + .69, .897, BED_CZ), (.32, .037, 1.74), "pale", bed, bevel=.025)
for pz in (BED_CZ - .38, BED_CZ + .38):
    box("Pillow", (BED_CX - .60, .87, pz), (.41, .17, .62), "white", bed, bevel=.08)

# Tall wardrobe in the north-west corner, against the north wall.  Two oak
# doors face into the room; the body touches both the north and west walls.
wardrobe = group("Room1Wardrobe", room1)
box("Wardrobe", (-6.10, 1.185, 1.98), (1.60, 2.05, .60), "pale", room1, bevel=.036, blocking=True)
for dx in (-.40, .40):
    box("Wardrobe door", (-6.10 + dx, 1.17, 2.30), (.775, 1.92, .035), "oak", wardrobe, bevel=.012)
    box("Wardrobe handle", (-6.10 + dx + .27 if dx < 0 else -6.10 + dx - .27, 1.15, 2.335),
        (.028, .26, .035), "trim", wardrobe, bevel=.009)


def soften(obj, segments=4):
    """Increase the bevel segments of a shared-bevel box for a softer form."""
    if obj is not None:
        modifier = obj.modifiers.get("Rounded edges")
        if modifier:
            modifier.segments = segments
    return obj


# Rounded bedside table on the south (window) side of the bed.  The east-facing
# drawer and its small metal knob keep the piece recognisable as a nightstand;
# all the corners use a large bevel and extra bevel segments so there are no
# hard, sharp-looking edges.
nightstand = group("Room1Nightstand", room1)
NS_X, NS_Z = -6.66, 5.23
soften(box("Nightstand base", (NS_X, .205, NS_Z), (.34, .08, .28), "wood", nightstand, bevel=.04))
soften(box("Nightstand body", (NS_X, .41, NS_Z), (.46, .34, .38), "pale", nightstand, bevel=.12), 4)
soften(box("Nightstand top", (NS_X, .60, NS_Z), (.48, .06, .44), "oak", nightstand, bevel=.055), 4)
soften(box("Nightstand drawer", (NS_X + .245, .41, NS_Z), (.03, .17, .30), "oak", nightstand, bevel=.055), 4)
blob("Nightstand knob", (NS_X + .285, .42, NS_Z), (.038, .038, .038), "metal", nightstand, 2)


# South-window curtains: a slim metal rail and two softly pleated linen panels
# pulled to the sides so the window remains visible.  The panels hang from the
# rail down to just above the floor.
curtain_rail = group("Room1CurtainRail", room1)
box("Curtain rail", (-5.395, 2.66, 5.81), (2.00, .04, .045), "metal", curtain_rail, bevel=.012)
for x in (-6.40, -4.39):
    blob("Curtain finial", (x, 2.66, 5.81), (.045, .045, .045), "metal", curtain_rail, 1)
    box("Curtain bracket", (x, 2.66, 5.85), (.04, .055, .10), "trim", curtain_rail, bevel=.008)


def curtain_panel(name, anchor_x, direction):
    panel = group(name, room1, (anchor_x, 0, 5.80))
    fold_width = .052
    for i in range(9):
        box("Curtain fold",
            (direction * (.035 + i * fold_width), 1.42, .030 * math.sin(i * 1.5)),
            (fold_width + .012, 2.40, .075), "linen", panel)


curtain_panel("Room1CurtainLeft", -6.25, 1)
curtain_panel("Room1CurtainRight", -4.54, -1)

# ---------------------------------------------------------------------------
# Room 2: small WC / bathroom (north wall toilet, west window).
# Default design style from this stage onward: Nordic / IKEA — light oak,
# off-white and soft sage-blue, simple functional forms, minimal decoration.
# ---------------------------------------------------------------------------
room2 = group("Room2Bathroom", interior)
finish = group("Room2Tile", room2)

M["bath_wall"] = material("bath_wall", "e8ede8", .64)
texture(M["bath_wall"], "Bath wall tile", "e8ede8",
        lambda x, y: .70 if x % 32 < 2 or y % 32 < 2 else 1 + .012 * math.sin(x * .21 + y * .34))
M["bath_floor"] = material("bath_floor", "c2cecb", .72)
texture(M["bath_floor"], "Bath floor tile", "c2cecb",
        lambda x, y: .72 if x % 20 < 2 or y % 20 < 2 else 1 + .018 * math.sin(x * .23 + y * .41))

# Floor: tile overlay on the room-2 footprint.
box("Room2 floor tile", (-6.39, .153, .575), (1.02, .022, 1.89), "bath_floor", finish)

# Full-height wall tiling on the room-2 side of the four walls.  Openings for
# the west window and the east door are left clear.
TILE_TOP = 2.93
TILE_CY = (W_BOTTOM + TILE_TOP) / 2
TILE_H = TILE_TOP - W_BOTTOM
tile_t = .012

# West wall, inner face x = -6.90.  Window: z .55..1.35, y .95..1.92.
box("Room2 west tile", (-6.894, TILE_CY, .09), (tile_t, TILE_H, .92), "bath_wall", finish)
box("Room2 west tile", (-6.894, TILE_CY, 1.435), (tile_t, TILE_H, .17), "bath_wall", finish)
box("Room2 west tile", (-6.894, (W_BOTTOM + BATH_WIN_SILL) / 2, .95),
    (tile_t, BATH_WIN_SILL - W_BOTTOM, .80), "bath_wall", finish)
box("Room2 west tile", (-6.894, (BATH_WIN_HEAD + TILE_TOP) / 2, .95),
    (tile_t, TILE_TOP - BATH_WIN_HEAD, .80), "bath_wall", finish)

# East wall, inner face x = -5.88.  Door: z .55..1.35, y .16..2.40.
box("Room2 east tile", (-5.886, TILE_CY, .09), (tile_t, TILE_H, .92), "bath_wall", finish)
box("Room2 east tile", (-5.886, TILE_CY, 1.435), (tile_t, TILE_H, .17), "bath_wall", finish)
box("Room2 east tile", (-5.886, (DOOR_HEAD + TILE_TOP) / 2, .95),
    (tile_t, TILE_TOP - DOOR_HEAD, .80), "bath_wall", finish)

# North and south walls, inner faces z = -.37 and z = 1.52.
box("Room2 north tile", (-6.39, TILE_CY, -.364), (1.02, TILE_H, tile_t), "bath_wall", finish)
box("Room2 south tile", (-6.39, TILE_CY, 1.514), (1.02, TILE_H, tile_t), "bath_wall", finish)

# Window-sill ledge, deep enough to hold a tissue box.
box("Bath window ledge", (-6.78, .97, .95), (.30, .04, 1.02), "oak", room2, bevel=.018)

# Tissue box on the sill; pale oak and white tissue paper.
tissue = group("Room2TissueBox", room2)
box("Tissue box", (-6.78, 1.045, .72), (.16, .11, .24), "oak", tissue, bevel=.030)
box("Tissue slot", (-6.78, 1.101, .72), (.030, .004, .17), "trim", tissue, bevel=.004)
box("Tissue sheet", (-6.78, 1.15, .675), (.022, .09, .075), "white", tissue, angle=.22, bevel=.010)
box("Tissue sheet", (-6.78, 1.155, .765), (.022, .10, .065), "white", tissue, angle=-.17, bevel=.010)

# White toilet against the north wall, facing south.  Large-radius rounded
# boxes keep the silhouette simple and soft, in the Nordic / IKEA language.
toilet = group("Room2Toilet", room2)
soften(box("Toilet base", (-6.39, .205, .02), (.28, .09, .34), "white", toilet, bevel=.055), 3)
soften(box("Toilet pedestal", (-6.39, .35, .04), (.30, .24, .38), "white", toilet, bevel=.13), 4)
soften(box("Toilet bowl", (-6.39, .53, .10), (.38, .20, .50), "white", toilet, bevel=.14), 4)
soften(box("Toilet lid", (-6.39, .65, .10), (.41, .05, .53), "white", toilet, bevel=.11), 4)
soften(box("Toilet tank", (-6.39, .78, -.23), (.40, .55, .20), "white", toilet, bevel=.075), 4)
box("Toilet flush button", (-6.39, 1.061, -.23), (.13, .012, .055), "metal", toilet, bevel=.010)

# Aging-friendly wall equipment: a horizontal stainless grab bar on the west
# wall north of the window, and a wall-mounted emergency call station with a
# pull cord on the north wall beside the toilet.
grab = group("Room2GrabBar", room2)
box("Grab bar", (-6.86, .84, -.05), (.045, .045, .70), "metal", grab, bevel=.022)
for z in (-.36, .26):
    box("Grab bar mount", (-6.885, .84, z), (.03, .10, .11), "metal", grab, bevel=.015)

call = group("Room2CallStation", room2)
box("Call panel", (-6.75, 1.45, -.334), (.12, .20, .04), "white", call, bevel=.025)
box("Call sign", (-6.75, 1.60, -.315), (.28, .045, .018), "orange", call, bevel=.008)
blob("Call button", (-6.75, 1.50, -.307), (.038, .038, .038), "sos", call, 2)
# The pull cord reaches close to the floor so a person who has fallen can
# still reach the handle.
box("Call pull cord", (-6.75, .815, -.307), (.012, 1.07, .012), "sos", call)
box("Call pull handle", (-6.75, .23, -.307), (.045, .12, .045), "sos", call, bevel=.022)

# Fold-down support arm on the east wall beside the toilet, opposite the west
# grab bar.  This gives support on both sides when sitting or standing.
support2 = group("Room2FoldDownSupportArm", room2)
box("Support arm wall plate", (-5.905, .80, .12), (.035, .14, .12), "metal", support2, bevel=.012)
box("Support arm hinge", (-5.94, .80, .12), (.055, .09, .09), "metal", support2, bevel=.012)
box("Support arm", (-6.10, .79, .12), (.36, .05, .07), "white", support2, bevel=.022)

# Toilet-paper holder on the west wall, below the grab bar.
paper2 = group("Room2ToiletPaperHolder", room2)
box("Toilet paper holder plate", (-6.887, .68, .42), (.03, .10, .14), "metal", paper2, bevel=.010)
box("Toilet paper holder arm", (-6.855, .68, .42), (.08, .03, .03), "metal", paper2, bevel=.008)
paper_roll2 = cylinder("Toilet paper roll", (-6.82, .68, .42), .060, .12, "white", paper2, 24)
paper_roll2.rotation_euler.x = math.pi / 2

# Small wall-mounted trash bin beside the toilet, on the north wall.
bin = group("Room2TrashBin", room2)
box("Trash bin body", (-5.98, .58, -.302), (.17, .30, .10), "sage", bin, bevel=.045)
box("Trash bin lid", (-5.98, .74, -.297), (.19, .035, .12), "white", bin, bevel=.025)
box("Trash bin bracket", (-5.98, .65, -.352), (.12, .04, .03), "metal", bin, bevel=.010)

# ---------------------------------------------------------------------------
# Room 3: Japanese-oriented aging-friendly shower room.
# Warm light stone/tile walls, anti-slip dark floor, wall-mounted fold-down
# seat, handheld shower, grab bars and an emergency call cord.
# ---------------------------------------------------------------------------
room3 = group("Room3Shower", interior)
finish3 = group("Room3Tile", room3)

M["shower_wall"] = material("shower_wall", "e6e0d3", .66)
texture(M["shower_wall"], "Shower wall tile", "e6e0d3",
        lambda x, y: .73 if x % 32 < 2 or y % 32 < 2 else 1 + .012 * math.sin(x * .19 + y * .31))
M["shower_floor"] = material("shower_floor", "8f8a7e", .86)
texture(M["shower_floor"], "Anti-slip shower floor", "8f8a7e",
        lambda x, y: .78 if x % 16 < 2 or y % 16 < 2 else 1 + .040 * math.sin(x * 1.3 + y * .7))
M["mirror"] = material("mirror", "e4edea", .04, .62)
M["gloss_white"] = material("gloss_white", "f3f2ee", .16, .04)
M["entry_wood"] = material("entry_wood", "d8b88d", .62)
M["ikea_white"] = material("ikea_white", "f2efe7", .38, .01)
M["entry_beige"] = material("entry_beige", "d9c6ad", .52)
M["entry_cream"] = material("entry_cream", "e7ddd0", .46)
M["frosted"] = material("frosted", "e8f0ea", .55, 0, .45)

# Floor tile (room 3 footprint: x -6.90..-4.53, z -2.17..-0.53).
box("Room3 floor tile", (-5.715, .153, -1.35), (2.37, .022, 1.64), "shower_floor", finish3)

# Full-height wall tiles on the room-3 side.  The east door is left clear.
box("Room3 west tile", (-6.894, TILE_CY, -1.35), (tile_t, TILE_H, 1.64), "shower_wall", finish3)
box("Room3 north tile", (-5.715, TILE_CY, -2.164), (2.37, TILE_H, tile_t), "shower_wall", finish3)
box("Room3 south tile", (-5.715, TILE_CY, -.536), (2.37, TILE_H, tile_t), "shower_wall", finish3)
box("Room3 east tile", (-4.536, TILE_CY, -1.76), (tile_t, TILE_H, .82), "shower_wall", finish3)
box("Room3 east tile", (-4.536, TILE_CY, -.54), (tile_t, TILE_H, .02), "shower_wall", finish3)
box("Room3 east tile", (-4.536, (DOOR_HEAD + TILE_TOP) / 2, -.95),
    (tile_t, TILE_TOP - DOOR_HEAD, .80), "shower_wall", finish3)

# Linear floor drain near the north wall.
drain3 = group("Room3FloorDrain", room3)
box("Shower linear drain", (-5.25, .168, -2.06), (.80, .006, .06), "metal", drain3, bevel=.004)
for i in range(6):
    box("Shower drain slot", (-5.59 + i * .13, .172, -2.06), (.03, .003, .035), "trim", drain3)

# Wall-mounted fold-down shower seat on the west wall.
seat3 = group("Room3FoldDownSeat", room3)
for z in (-1.53, -1.44, -1.35, -1.26, -1.17):
    box("Fold-down seat slat", (-6.70, .595, z), (.34, .05, .075), "oak", seat3, bevel=.015)
for z in (-1.57, -1.13):
    box("Fold-down seat bracket", (-6.87, .57, z), (.055, .12, .08), "metal", seat3, bevel=.015)
# Backrest cushion and fold-down armrests make the seat usable for a longer
# sit and give support when standing up.
box("Shower seat backrest", (-6.88, .90, -1.35), (.04, .44, .46), "oak", seat3, bevel=.018)
box("Shower seat back cushion", (-6.85, .90, -1.35), (.04, .30, .38), "white", seat3, bevel=.030)
for z in (-1.60, -1.10):
    box("Shower seat armrest", (-6.70, .82, z), (.36, .05, .055), "oak", seat3, bevel=.018)
    box("Shower armrest wall bracket", (-6.875, .82, z), (.05, .10, .07), "metal", seat3, bevel=.010)

# A small anti-slip mat at the entrance helps a wet barefoot user.
mat3 = group("Room3NonSlipMat", room3)
box("Shower anti-slip mat", (-5.10, .171, -.86), (.68, .012, .50), "sage", mat3, bevel=.020)

# Handheld shower on a vertical slide bar, with mixer and hose.
shower = group("Room3ShowerSet", room3)
box("Shower mixer plate", (-6.88, .86, -1.86), (.02, .16, .16), "metal", shower, bevel=.020)
box("Shower mixer lever", (-6.85, .86, -1.86), (.05, .11, .035), "metal", shower, bevel=.012)
box("Shower slide bar", (-6.845, 1.32, -1.86), (.03, .90, .03), "metal", shower, bevel=.015)
box("Shower slide top", (-6.845, 1.78, -1.86), (.055, .035, .055), "metal", shower, bevel=.012)
shower_head = cylinder("Handheld shower head", (-6.78, 1.58, -1.79), .085, .045, "white", shower, 24)
shower_head.rotation_euler.x = math.radians(52)
box("Shower hose", (-6.82, 1.22, -1.81), (.018, .72, .018), "trim", shower, bevel=.007)
blob("Shower mixer knob", (-6.84, .90, -1.80), (.032, .032, .032), "metal", shower, 2)

# Grab bars: horizontal on the north wall and vertical on the east wall next
# to the door.  Stainless steel and rounded in line with the aging-friendly
# Japanese shower reference.
grab3 = group("Room3GrabBars", room3)
box("North shower grab bar", (-6.20, .86, -2.115), (.80, .04, .04), "metal", grab3, bevel=.020)
for x in (-6.55, -5.85):
    box("North grab bar mount", (x, .86, -2.14), (.10, .10, .025), "metal", grab3, bevel=.010)
box("East shower grab bar", (-4.585, 1.20, -1.74), (.04, .65, .04), "metal", grab3, bevel=.020)
for y in (.93, 1.47):
    box("East grab bar mount", (-4.56, y, -1.74), (.05, .04, .10), "metal", grab3, bevel=.010)

# Emergency call in the shower.
call3 = group("Room3CallStation", room3)
box("Room3 call panel", (-5.05, 1.38, -2.14), (.12, .20, .04), "white", call3, bevel=.025)
box("Room3 call sign", (-5.05, 1.53, -2.125), (.28, .045, .018), "orange", call3, bevel=.008)
blob("Room3 call button", (-5.05, 1.43, -2.11), (.038, .038, .038), "sos", call3, 2)
box("Room3 call pull cord", (-5.05, .80, -2.11), (.012, 1.00, .012), "sos", call3)
box("Room3 call pull handle", (-5.05, .25, -2.11), (.045, .12, .045), "sos", call3, bevel=.022)

# ---------------------------------------------------------------------------
# Washbasin outside the south wall of room 3, facing the central room.
# Ceramic one-piece oval basin, mirror cabinet with storage, two-door vanity.
# ---------------------------------------------------------------------------


def oval_basin_top(name, parent, cx, cz, top_y, outer_a, outer_b, inner_a, inner_b,
                   basin_depth, mat="porcelain", n=40):
    """One-piece oval ceramic countertop and basin (open bowl, no separate bowl)."""
    ang = [2 * math.pi * i / n for i in range(n)]
    o_top = [(cx + outer_a * math.cos(a), top_y, cz + outer_b * math.sin(a)) for a in ang]
    i_top = [(cx + inner_a * math.cos(a), top_y, cz + inner_b * math.sin(a)) for a in ang]
    o_side = [(cx + outer_a * math.cos(a), top_y - .05, cz + outer_b * math.sin(a)) for a in ang]
    i_bottom = [(cx + inner_a * .62 * math.cos(a), top_y - basin_depth,
                 cz + inner_b * .62 * math.sin(a)) for a in ang]
    verts = o_top + i_top + o_side + i_bottom
    faces = []
    O, I, S, B = 0, n, 2 * n, 3 * n
    for i in range(n):
        j = (i + 1) % n
        faces.append((O + i, O + j, I + j, I + i))        # top ceramic rim
        faces.append((O + i, S + i, S + j, O + j))        # outer edge
        faces.append((I + i, I + j, B + j, B + i))        # basin wall
    faces.append(tuple(B + i for i in range(n)))           # basin floor
    obj = solid_mesh(name, verts, faces, mat, parent)
    bevel = obj.modifiers.new("Rounded ceramic rim", "BEVEL")
    bevel.width = .008
    bevel.segments = 2
    return obj


vanity = group("Room3Washbasin", interior)
VX, VZ = -5.125, -.12
box("Vanity toe kick", (VX, .180, VZ), (.84, .08, .36), "trim", vanity, bevel=.010)
soften(box("Vanity cabinet", (VX, .57, VZ), (.98, .74, .48), "pale", vanity, bevel=.035, blocking=True), 3)
# double cabinet doors, facing south
for dx in (-.245, .245):
    soften(box("Vanity door", (VX + dx, .56, .125), (.46, .66, .03), "oak", vanity, bevel=.020), 3)
    box("Vanity door handle", (VX + dx + (.17 if dx < 0 else -.17), .53, .150),
        (.028, .17, .035), "trim", vanity, bevel=.008)

# One-piece oval ceramic basin top.
oval_basin_top("Vanity ceramic basin", vanity, VX, VZ, .99, .49, .25, .30, .15, .14)
cylinder("Basin drain", (VX, .868, VZ), .024, .008, "metal", vanity, 16)
# faucet
cylinder("Washbasin tap base", (VX, 1.06, -.31), .022, .14, "metal", vanity, 16)
box("Washbasin tap spout", (VX, 1.135, -.26), (.035, .035, .16), "metal", vanity, bevel=.010)
box("Washbasin tap lever", (VX, 1.075, -.31), (.11, .025, .03), "metal", vanity, bevel=.010)

# Mirror cabinet with storage above the basin.
mirror_cab = group("WashbasinMirrorCabinet", vanity)
soften(box("Mirror cabinet body", (VX, 1.66, -.29), (.92, .70, .16), "pale", mirror_cab, bevel=.025), 3)
for dx in (-.22, .22):
    box("Mirror door", (VX + dx, 1.66, -.195), (.445, .64, .02), "mirror", mirror_cab, bevel=.010)
    box("Mirror door handle", (VX + dx + (.12 if dx < 0 else -.12), 1.48, -.175),
        (.028, .13, .03), "trim", mirror_cab, bevel=.006)
box("Mirror cabinet door seam", (VX, 1.66, -.182), (.012, .66, .012), "trim", mirror_cab)

# ---------------------------------------------------------------------------
# Room 4: double bedroom.  Head of the 1.8 m double bed against the north
# wall, bedside tables both sides, sliding-door wardrobe in the north-east
# corner, west-window curtains, bedside call/light switch, door switch and
# small nightlights.
# ---------------------------------------------------------------------------
room4 = group("Room4Bedroom", interior)

bed4 = group("Room4Bed", room4)
# The whole bed group is pushed west until the west nightstand is flush with
# the west wall.  The west nightlight is shifted to the outer edge of the top
# so its shade also meets the wall.
BED4_CX, BED4_Z = -5.42, -4.76
box("Room4 bed headboard", (BED4_CX, .71, -5.84), (1.95, .91, .12), "wood", bed4, bevel=.048)
box("Room4 bed frame", (BED4_CX, .42, BED4_Z), (1.80, .38, 2.04), "oak", bed4, bevel=.049, blocking=True)
box("Room4 mattress", (BED4_CX, .68, BED4_Z), (1.77, .28, 2.01), "linen", bed4, bevel=.075)
box("Room4 bed linen", (BED4_CX, .843, BED4_Z + .28), (1.745, .095, 1.26), "sage", bed4, bevel=.063)
box("Room4 bed runner", (BED4_CX, .897, BED4_Z + .69), (1.74, .037, .32), "pale", bed4, bevel=.025)
for px in (BED4_CX - .38, BED4_CX + .38):
    box("Room4 pillow", (px, .87, BED4_Z - .60), (.62, .17, .41), "white", bed4, bevel=.08)


def room4_nightstand(name, cx, cz):
    stand = group(name, room4)
    soften(box("Nightstand base", (cx, .205, cz), (.34, .08, .28), "wood", stand, bevel=.04))
    soften(box("Nightstand body", (cx, .41, cz), (.46, .34, .38), "pale", stand, bevel=.12), 4)
    soften(box("Nightstand top", (cx, .60, cz), (.48, .06, .44), "oak", stand, bevel=.055), 4)
    soften(box("Nightstand drawer", (cx, .41, cz + .205), (.30, .17, .03), "oak", stand, bevel=.055), 4)
    blob("Nightstand knob", (cx, .42, cz + .245), (.038, .038, .038), "metal", stand, 2)


room4_nightstand("Room4NightstandWest", -6.66, -5.68)
room4_nightstand("Room4NightstandEast", -4.18, -5.68)


def nightlight4(name, cx, cz):
    lamp = group(name, room4)
    cylinder("Nightlight base", (cx, .647, cz), .060, .03, "oak", lamp, 20)
    cylinder("Nightlight stem", (cx, .73, cz), .014, .14, "metal", lamp, 12)
    blob("Nightlight shade", (cx, .84, cz), (.075, .075, .075), "amber", lamp, 2)


nightlight4("Room4NightlightWest", -6.825, -5.68)
nightlight4("Room4NightlightEast", -4.18, -5.68)

# Minimal Nordic ceiling light, corresponding to the bedside / door switches.
ceiling4 = group("Room4CeilingLight", roof)
cylinder("Ceiling lamp mount", (-4.765, 2.90, -4.05), .12, .04, "trim", ceiling4, 20)
cylinder("Ceiling lamp shade", (-4.765, 2.82, -4.05), .27, .12, "white", ceiling4, 32)
cylinder("Ceiling lamp oak rim", (-4.765, 2.755, -4.05), .215, .018, "oak", ceiling4, 32)

# Sliding-door wardrobe tight into the north-east corner.
wardrobe4 = group("Room4Wardrobe", room4)
soften(box("Room4 wardrobe", (-2.93, 1.26, -5.0), (.60, 2.20, 1.80), "pale", wardrobe4, bevel=.036, blocking=True), 3)
for z, door_x in ((-5.45, -3.243), (-4.55, -3.263)):
    soften(box("Room4 wardrobe sliding door", (door_x, 1.22, z), (.026, 2.00, .88),
               "oak", wardrobe4, bevel=.012), 3)
    box("Room4 wardrobe handle", (door_x - .036, 1.20, z + .34),
        (.028, .26, .028), "trim", wardrobe4, bevel=.008)

# West-window curtains; the rod and panels are set inside the west wall.
box("Room4 curtain rail", (-6.80, 2.66, -3.705), (.04, .04, 2.00), "metal", room4, bevel=.012)
for z in (-4.70, -2.71):
    blob("Room4 curtain finial", (-6.80, 2.66, z), (.045, .045, .045), "metal", room4, 1)
    box("Room4 curtain bracket", (-6.86, 2.66, z), (.10, .055, .04), "trim", room4, bevel=.008)


def room4_curtain_panel(name, anchor_z, direction):
    panel = group(name, room4, (-6.84, 0, anchor_z))
    fold_width = .052
    for i in range(9):
        box("Curtain fold",
            (.030 * math.sin(i * 1.5), 1.42, direction * (.035 + i * fold_width)),
            (.075, 2.40, fold_width + .012), "linen", panel)


room4_curtain_panel("Room4CurtainNorth", -4.56, 1)
room4_curtain_panel("Room4CurtainSouth", -2.85, -1)

# Bedside emergency call and bedroom light switch on the north wall, above the
# east nightstand.  Both are standard white plates; the call has a short red
# pull cord.  A separate light switch sits beside the door on the south wall.
bedside4 = group("Room4BedsideControl", room4)
box("Bedside call plate", (-3.89, 1.22, -5.885), (.11, .13, .025), "white", bedside4, bevel=.022)
box("Bedside call sign", (-3.89, 1.36, -5.875), (.20, .040, .018), "orange", bedside4, bevel=.007)
blob("Bedside call button", (-3.89, 1.24, -5.867), (.036, .036, .036), "sos", bedside4, 2)
box("Bedside call cord", (-3.89, .72, -5.867), (.012, .88, .012), "sos", bedside4)
box("Bedside call pull", (-3.89, .23, -5.867), (.040, .10, .040), "sos", bedside4, bevel=.020)
box("Bedside light switch plate", (-3.78, 1.22, -5.885), (.075, .13, .025), "white", bedside4, bevel=.018)
box("Bedside light rocker", (-3.78, 1.23, -5.865), (.042, .070, .012), "pale", bedside4, bevel=.008)

door_switch4 = group("Room4DoorSwitch", room4)
box("Door light switch plate", (-2.82, 1.22, -2.3425), (.09, .13, .025), "white", door_switch4, bevel=.020)
box("Door light rocker", (-2.82, 1.23, -2.365), (.045, .070, .012), "pale", door_switch4, bevel=.008)

# ---------------------------------------------------------------------------
# New elderly bedrooms (rooms 1 and 4), built from the new plan.
# Both have head-west double beds, bedside tables on the north and south
# sides, a desk between the bed and the exterior window, and a 2.5 m
# north-south wardrobe on the east wall.
# ---------------------------------------------------------------------------


def curtain_layer_x(name, parent, x0, x1, z, mat):
    panel = group(name, parent)
    width = x1 - x0
    fold = .055
    count = max(1, int(round(width / fold)))
    fw = width / count
    for i in range(count):
        box("Curtain fold",
            (x0 + (i + .5) * fw, 1.36, z + .018 * math.sin(i * 1.5)),
            (fw * .88, 2.40, .060), mat, panel)


def curtain_layer_z(name, parent, z0, z1, x, mat):
    panel = group(name, parent)
    length = z1 - z0
    fold = .055
    count = max(1, int(round(length / fold)))
    fw = length / count
    for i in range(count):
        box("Curtain fold",
            (x + .018 * math.sin(i * 1.5), 1.36, z0 + (i + .5) * fw),
            (.060, 2.40, fw * .88), mat, panel)


def curtain_rail_x(name, parent, x0, x1, y, z, wall_z):
    box("Curtain rail", ((x0 + x1) / 2, y, z), (x1 - x0, .04, .045), "metal", parent, bevel=.012)
    for xx in (x0 + .05, x1 - .05):
        blob("Curtain finial", (xx, y, z), (.045, .045, .045), "metal", parent, 1)
        box("Curtain bracket", (xx, y, wall_z), (.04, .055, .10), "trim", parent, bevel=.008)


def curtain_rail_z(name, parent, z0, z1, y, x, wall_x):
    box("Curtain rail", (x, y, (z0 + z1) / 2), (.045, .04, z1 - z0), "metal", parent, bevel=.012)
    for zz in (z0 + .05, z1 - .05):
        blob("Curtain finial", (x, y, zz), (.045, .045, .045), "metal", parent, 1)
        box("Curtain bracket", (wall_x, y, zz), (.10, .055, .04), "trim", parent, bevel=.008)


def elder_bed(parent, name, cz, linen_mat):
    grp = group(name, parent)
    cx = -5.76
    box("Room1Elder bed frame", (cx, .42, cz), (2.04, .38, 1.80), "oak", grp, bevel=.049, blocking=True)
    box("Room1Elder bed headboard", (cx - 1.08, .71, cz), (.12, .91, 1.95), "wood", grp, bevel=.048)
    box("Room1Elder mattress", (cx, .68, cz), (2.01, .28, 1.77), "linen", grp, bevel=.075)
    box("Room1Elder bed linen", (cx + .28, .843, cz), (1.26, .095, 1.745), linen_mat, grp, bevel=.063)
    box("Room1Elder bed runner", (cx + .69, .897, cz), (.32, .037, 1.74), "pale", grp, bevel=.025)
    for pz in (cz - .38, cz + .38):
        box("Room1Elder pillow", (cx - .60, .87, pz), (.41, .17, .62), "white", grp, bevel=.08)


def elder_nightstand(parent, name, cz):
    grp = group(name, parent)
    cx = -6.52
    soften(box("Room1Elder nightstand base", (cx, .205, cz), (.34, .08, .28), "wood", grp, bevel=.04))
    soften(box("Room1Elder nightstand body", (cx, .41, cz), (.44, .34, .40), "pale", grp, bevel=.12), 4)
    soften(box("Room1Elder nightstand top", (cx, .60, cz), (.46, .06, .44), "oak", grp, bevel=.055), 4)
    soften(box("Room1Elder nightstand drawer", (cx + .225, .41, cz), (.03, .17, .30), "oak", grp, bevel=.045), 4)
    blob("Room1Elder nightstand knob", (cx + .265, .42, cz), (.038, .038, .038), "metal", grp, 2)


def elder_desk(parent, name, cx, cz):
    grp = group(name, parent)
    box("Room1Elder desk top", (cx, .915, cz), (1.60, .05, .60), "oak", grp, bevel=.025)
    for x in (cx - .76, cx + .76):
        for z in (cz - .24, cz + .24):
            box("Room1Elder desk leg", (x, .525, z), (.05, .73, .05), "trim", grp, bevel=.010)


def elder_wardrobe(parent, name, cz):
    grp = group(name, parent)
    cx = -3.63
    soften(box("Room1Elder wardrobe", (cx, 1.26, cz), (.60, 2.20, 2.50), "pale", grp, bevel=.036, blocking=True), 3)
    for dz in (-.90, -.30, .30, .90):
        soften(box("Room1Elder wardrobe door", (cx - .315, 1.22, cz + dz), (.03, 1.98, .55), "oak", grp, bevel=.018), 3)
        box("Room1Elder wardrobe handle", (cx - .338, 1.10, cz + dz + (.17 if dz < 0 else -.17)),
            (.022, .16, .026), "trim", grp, bevel=.006)


# Room 1 = 老人房2 (south-facing window, desk in the south-west corner).
room1e = group("Room1ElderFurniture", interior)
elder_bed(room1e, "Room1ElderBed", 3.60, "blue")
elder_nightstand(room1e, "Room1ElderNightstandNorth", 2.45)
elder_nightstand(room1e, "Room1ElderNightstandSouth", 4.75)
elder_wardrobe(room1e, "Room1ElderWardrobe", 4.52)
curtain_rail_x("Room1CurtainRail", room1e, -6.84, -3.39, 2.66, 5.83, 5.88)
curtain_layer_x("Room1CurtainSheerLeft", room1e, -6.84, -5.94, 5.86, "sheer")
curtain_layer_x("Room1CurtainSheerRight", room1e, -4.29, -3.39, 5.86, "sheer")
curtain_layer_x("Room1CurtainLinenLeft", room1e, -6.84, -5.94, 5.80, "linen")
curtain_layer_x("Room1CurtainLinenRight", room1e, -4.29, -3.39, 5.80, "linen")

# Bedside emergency call in Room 1 / 老人房2: wall plate above the north
# nightstand with a short red pull cord.  The matching elder room (Room 4) has
# its own cord station above the east nightstand.
call1 = group("Room1BedsideControl", room1e)
box("Room1 call plate", (-6.895, 1.42, 2.45), (.035, .16, .12), "white", call1, bevel=.018)
box("Room1 call sign", (-6.885, 1.56, 2.45), (.016, .040, .20), "orange", call1, bevel=.007)
blob("Room1 call button", (-6.865, 1.44, 2.45), (.032, .032, .032), "sos", call1, 2)
box("Room1 call cord", (-6.865, .94, 2.45), (.012, .82, .012), "sos", call1)
box("Room1 call pull", (-6.865, .48, 2.45), (.040, .10, .040), "sos", call1, bevel=.020)

# The elder bed has a nightstand and call station on both sides.  Room 1
# already has the north-side station; the south-side station is added here.
call1s = group("Room1BedsideControlSouth", room1e)
box("Room1 call plate south", (-6.895, 1.42, 4.75), (.035, .16, .12), "white", call1s, bevel=.018)
box("Room1 call sign south", (-6.885, 1.56, 4.75), (.016, .040, .20), "orange", call1s, bevel=.007)
blob("Room1 call button south", (-6.865, 1.44, 4.75), (.032, .032, .032), "sos", call1s, 2)
box("Room1 call cord south", (-6.865, .94, 4.75), (.012, .82, .012), "sos", call1s)
box("Room1 call pull south", (-6.865, .48, 4.75), (.040, .10, .040), "sos", call1s, bevel=.020)

# Room 4 = 老人房1 (north-facing window, desk in the north-west corner,
# wardrobe in the north-east corner).
room4e = group("Room4ElderFurniture", interior)
elder_bed(room4e, "Room4ElderBed", -3.90, "sage")
elder_nightstand(room4e, "Room4ElderNightstandNorth", -5.13)
elder_nightstand(room4e, "Room4ElderNightstandSouth", -2.67)
elder_wardrobe(room4e, "Room4ElderWardrobe", -4.52)
curtain_rail_x("Room4CurtainRail", room4e, -6.84, -3.39, 2.66, -5.83, -5.88)
curtain_layer_x("Room4CurtainSheerLeft", room4e, -6.84, -5.94, -5.86, "sheer")
curtain_layer_x("Room4CurtainSheerRight", room4e, -4.29, -3.39, -5.86, "sheer")
curtain_layer_x("Room4CurtainLinenLeft", room4e, -6.84, -5.94, -5.80, "linen")
curtain_layer_x("Room4CurtainLinenRight", room4e, -4.29, -3.39, -5.80, "linen")

# Bedside pull-cord station in the retained elder-room 1 furniture group,
# on the west wall above the south nightstand.  The curly cord reaches the
# floor so the caller can reach it from the bed or the floor.
call4e = group("Room4ElderCall", room4e)
box("Room4 elder call panel", (-6.895, 1.42, -2.67), (.035, .16, .12), "white", call4e, bevel=.018)
box("Room4 elder call sign", (-6.885, 1.56, -2.67), (.016, .040, .20), "orange", call4e, bevel=.007)
blob("Room4 elder call button", (-6.865, 1.44, -2.67), (.032, .032, .032), "sos", call4e, 2)
box("Room4 elder call cord", (-6.865, .94, -2.67), (.012, .82, .012), "sos", call4e)
box("Room4 elder call pull", (-6.865, .48, -2.67), (.040, .10, .040), "sos", call4e, bevel=.020)

# The other side of the same bed (north nightstand).
call4n = group("Room4BedsideControlNorth", room4e)
box("Room4 elder call panel north", (-6.895, 1.42, -5.13), (.035, .16, .12), "white", call4n, bevel=.018)
box("Room4 elder call sign north", (-6.885, 1.56, -5.13), (.016, .040, .20), "orange", call4n, bevel=.007)
blob("Room4 elder call button north", (-6.865, 1.44, -5.13), (.032, .032, .032), "sos", call4n, 2)
box("Room4 elder call cord north", (-6.865, .94, -5.13), (.012, .82, .012), "sos", call4n)
box("Room4 elder call pull north", (-6.865, .48, -5.13), (.040, .10, .040), "sos", call4n, bevel=.020)

# Room 6: L-shaped 800库 storage.  Adjustable-height, open-grid metal shelving
# runs along the north and east walls, leaving the bottom bay open for the
# suitcase and folded wheelchair.  The west wall and slider have been removed
# and replaced with a full-height linen curtain.
# ---------------------------------------------------------------------------
room6 = group("Room6Storage", interior)
shelf6 = group("Room6StorageShelves", room6)


def wire_shelf6(name, parent, x0, x1, z0, z1, y):
    """One open-grid metal shelf made from a frame and thin wire crossbars."""
    box(name + " frame", ((x0 + x1) / 2, y, z0), (x1 - x0, .016, .016), "metal", parent)
    box(name + " frame", ((x0 + x1) / 2, y, z1), (x1 - x0, .016, .016), "metal", parent)
    box(name + " frame", (x0, y, (z0 + z1) / 2), (.016, .016, z1 - z0), "metal", parent)
    box(name + " frame", (x1, y, (z0 + z1) / 2), (.016, .016, z1 - z0), "metal", parent)
    for f in (.18, .39, .61, .82):
        z = z0 + (z1 - z0) * f
        box(name + " wire", ((x0 + x1) / 2, y, z), (x1 - x0 - .02, .008, .008), "metal", parent)
    for i in range(11):
        x = x0 + (x1 - x0) * i / 10
        box(name + " wire", (x, y, (z0 + z1) / 2), (.008, .008, z1 - z0 - .02), "metal", parent)


# Slotted uprights for the north and east runs.
for x in (2.17, 3.11, 4.05):
    for z in (-5.87, -5.43):
        box("North shelf upright", (x, 1.35, z), (.035, 2.38, .035), "metal", shelf6, bevel=.006)
for x in (3.49, 4.05):
    for z in (-5.87, -4.86, -3.85):
        box("East shelf upright", (x, 1.35, z), (.035, 2.38, .035), "metal", shelf6, bevel=.006)
for y in (.95, 1.25, 1.55, 1.85, 2.15, 2.45):
    for x in (2.17, 3.11, 4.05):
        box("North upright slot", (x, y, -5.410), (.020, .022, .012), "trim", shelf6)
    for z in (-5.87, -4.86, -3.85):
        box("East upright slot", (3.470, y, z), (.012, .022, .020), "trim", shelf6)

# Wire shelves at adjustable heights.
for y in (1.15, 1.55, 1.95, 2.35):
    wire_shelf6("North wire shelf", shelf6, 2.15, 4.07, -5.9, -5.4, y)
    wire_shelf6("East wire shelf", shelf6, 3.47, 4.07, -5.9, -3.83, y)

# Suitcase in the open bottom bay, clear of the north run.
suitcase6 = group("Room6Suitcase", room6)
soften(box("Suitcase body", (3.68, .52, -5.14), (.28, .72, .50), "sage", suitcase6, bevel=.06), 3)
box("Suitcase top handle", (3.68, .905, -5.14), (.055, .035, .24), "trim", suitcase6, bevel=.012)
for z in (-5.34, -4.94):
    caster = cylinder("Suitcase wheel", (3.55, .195, z), .035, .045, "trim", suitcase6, 12)
    caster.rotation_euler.y = math.pi / 2
box("Suitcase front pocket", (3.50, .52, -5.14), (.04, .36, .34), "pale", suitcase6, bevel=.02)

# Folded wheelchair, collapsed and standing in the south end of the bay.
chair6 = group("Room6FoldedWheelchair", room6)
for x in (3.56, 3.80):
    wheel = cylinder("Folded wheelchair wheel", (x, .41, -4.35), .24, .04, "trim", chair6, 24)
    wheel.rotation_euler.y = math.pi / 2
    hub = cylinder("Folded wheelchair hub", (x, .41, -4.35), .055, .045, "metal", chair6, 16)
    hub.rotation_euler.y = math.pi / 2
    box("Folded wheelchair frame rail", (x, .80, -4.30), (.028, .60, .04), "metal", chair6, bevel=.008)
    box("Folded wheelchair push handle", (x, 1.00, -4.26), (.03, .20, .03), "metal", chair6, bevel=.010)
soften(box("Folded wheelchair seat", (3.68, .62, -4.37), (.20, .42, .34), "sage", chair6, bevel=.035), 3)
soften(box("Folded wheelchair back", (3.68, .78, -4.25), (.20, .36, .08), "sage", chair6, bevel=.025), 3)
box("Folded wheelchair footrest", (3.68, .30, -4.53), (.20, .04, .16), "metal", chair6, bevel=.015)

# Open-grid shelving storage bins (they also make the L-shape legible).
for z, mat in ((-5.12, "pale"), (-4.28, "sage")):
    box("Storage bin", (3.77, 1.35, z), (.55, .34, .52), mat, shelf6, bevel=.025)
box("Storage bin", (3.77, 1.77, -4.82), (.55, .34, .70), "pale", shelf6, bevel=.025)
box("Storage bin", (3.77, 2.15, -5.02), (.55, .34, .62), "sage", shelf6, bevel=.025)
box("Storage bin", (2.85, 1.77, -5.65), (.55, .34, .42), "pale", shelf6, bevel=.025)

# Full-height linen curtain on the opened west side.
curtain6 = group("Room6Curtain", room6)
rod6 = cylinder("Room6 curtain rod", (2.08, 2.74, -4.865), .020, 2.16, "metal", curtain6, 12)
rod6.rotation_euler.x = math.pi / 2
for z in (-5.93, -3.80):
    blob("Room6 curtain finial", (2.08, 2.74, z), (.045, .045, .045), "metal", curtain6, 1)
    box("Room6 curtain hanger", (2.08, 2.83, z), (.03, .16, .03), "trim", curtain6, bevel=.008)


def room6_curtain_panel(name, anchor_z, direction):
    panel = group(name, room6, (2.10, 0, anchor_z))
    fold_width = .052
    for i in range(7):
        box("Room6 curtain fold",
            (.030 * math.sin(i * 1.5), 1.43, direction * (.035 + i * fold_width)),
            (.060, 2.54, fold_width + .012), "linen", panel)


room6_curtain_panel("Room6CurtainNorth", -5.87, 1)
room6_curtain_panel("Room6CurtainSouth", -3.86, -1)

# ---------------------------------------------------------------------------
# Room 8: single bed with its head on the south wall, placed north-south in
# the south half, centre-east.  The large wardrobe runs along the west wall at
# the south-west corner with its doors facing east.  The east window starts
# about one third down from the north end, with the desk/chair below its
# northern part.  The west door stays at the north end.
# ---------------------------------------------------------------------------
room8 = group("Room8Bedroom", interior)
bed8 = group("Room8Bed", room8)
BED8_X = 3.96
box("Room8 bed headboard", (BED8_X, .72, .36), (1.16, .86, .12), "wood", bed8, bevel=.04)
box("Room8 bed frame", (BED8_X, .42, -.72), (1.00, .36, 2.04), "oak", bed8, bevel=.045, blocking=True)
box("Room8 mattress", (BED8_X, .66, -.72), (.96, .28, 2.01), "linen", bed8, bevel=.07)
box("Room8 bed linen", (BED8_X, .843, -1.00), (.94, .095, 1.26), "blue", bed8, bevel=.06)
box("Room8 bed runner", (BED8_X, .897, -1.41), (.93, .037, .32), "pale", bed8, bevel=.025)
box("Room8 pillow", (BED8_X, .86, -.12), (.62, .17, .41), "white", bed8, bevel=.075)

# Wardrobe along the west wall south segment, tight into the south-west
# corner, with its doors facing east.  The clear west-wall run south of the
# door is about 2.9 m, so the wardrobe is fitted to that length rather than
# colliding with the door.
wardrobe8 = group("Room8Wardrobe", room8)
soften(box("Room8 wardrobe", (2.43, 1.26, -1.575), (.60, 2.20, 1.95), "pale", wardrobe8, bevel=.036, blocking=True), 3)
for i, cz in enumerate((-2.325, -1.825, -1.325, -.825)):
    soften(box("Room8 wardrobe door", (2.745, 1.22, cz), (.03, 1.98, .45), "oak", wardrobe8, bevel=.018), 3)
    box("Room8 wardrobe handle", (2.768, 1.10, cz + (-.14 if i % 2 == 0 else .14)),
        (.026, .16, .026), "trim", wardrobe8, bevel=.008)

# Bedside table at the new south head, east side, against the south wall.
stand8 = group("Room8HeadNightstand", room8)
soften(box("Room8 nightstand base", (4.73, .205, .21), (.30, .08, .26), "wood", stand8, bevel=.04), 3)
soften(box("Room8 nightstand body", (4.73, .41, .21), (.38, .34, .42), "pale", stand8, bevel=.12), 4)
soften(box("Room8 nightstand top", (4.73, .60, .20), (.44, .06, .44), "oak", stand8, bevel=.055), 4)
soften(box("Room8 nightstand drawer", (4.73, .41, .005), (.30, .17, .03), "oak", stand8, bevel=.045), 4)
blob("Room8 nightstand knob", (4.73, .42, -.025), (.038, .038, .038), "metal", stand8, 2)
# Child room is shortened by 950 mm at the south; move bed and nightstand north.
bed8.location.y += 0.95
stand8.location.y += 0.95

# Desk and chair back against the east wall, under the east window.
desk8 = group("Room8Desk", room8)
box("Room8 desk top", (6.47, .925, -2.00), (.55, .05, 1.70), "oak", desk8, bevel=.025)
for x in (6.26, 6.69):
    for z in (-2.78, -1.22):
        box("Room8 desk leg", (x, .54, z), (.05, .76, .05), "trim", desk8, bevel=.010)

chair8 = group("Room8DeskChair", room8)
soften(box("Room8 chair seat", (5.79, .60, -2.00), (.45, .06, .44), "blue", chair8, bevel=.08), 3)
soften(box("Room8 chair back", (5.57, .86, -2.00), (.05, .46, .44), "blue", chair8, bevel=.045), 3)
for x in (5.58, 5.96):
    for z in (-2.18, -1.82):
        box("Room8 chair leg", (x, .36, z), (.035, .40, .035), "trim", chair8, bevel=.008)

# Curtains on the east window run from the north wall corner to the north edge
# of the bookcase; the bookcase itself remains uncovered.
curtain_rail_z("Room8CurtainRail", room8, -3.64, -1.15, 2.66, 6.80, 6.87)
curtain_layer_z("Room8CurtainNorth", room8, -3.64, -3.14, 6.82, "linen")
curtain_layer_z("Room8CurtainSouth", room8, -1.65, -1.15, 6.82, "linen")

# South-east L-shaped corner bookcase: the bookcase is now opposite the
# north-wall desk, wrapping the south and east walls.
books8 = group("Room8CornerBookcase", room8)
for x in (5.15, 6.90):
    soften(box("Room8 bookcase south side", (x, 1.35, -.60), (.035, 2.38, .30), "pale", books8, bevel=.012), 2)
box("Room8 bookcase south back", (6.025, 1.35, -.455), (1.71, 2.38, .03), "pale", books8, bevel=.008)
box("Room8 bookcase south top", (6.025, 2.54, -.60), (1.75, .035, .30), "oak", books8, bevel=.012)
for y in (.18, .52, .86, 1.20, 1.54, 1.88, 2.22):
    box("Room8 bookcase south shelf", (6.025, y, -.60), (1.69, .025, .28), "pale", books8)
    box("Room8 bookcase south light", (6.025, y - .025, -.745), (1.61, .010, .018), "amber", books8)
for z in (-.50, -1.16):
    soften(box("Room8 bookcase east side", (6.75, 1.35, z), (.30, 2.38, .035), "pale", books8, bevel=.012), 2)
box("Room8 bookcase east back", (6.885, 1.35, -.83), (.03, 2.38, .66), "pale", books8, bevel=.008)
box("Room8 bookcase east top", (6.75, 2.54, -.83), (.30, .035, .70), "oak", books8, bevel=.012)
for y in (.18, .52, .86, 1.20, 1.54, 1.88, 2.22):
    box("Room8 bookcase east shelf", (6.75, y, -.83), (.28, .025, .60), "pale", books8)
    box("Room8 bookcase east light", (6.62, y - .025, -.83), (.018, .010, .54), "amber", books8)
book_cols = ("blue", "sage", "oak", "pale", "wood", "linen")
for row, y in enumerate((.52, .86, 1.20, 1.54, 1.88)):
    for j in range(10):
        bx = 5.32 + j * .135 + .02 * ((j + row) % 2)
        h = .20 + .035 * ((j + row) % 3)
        box("Room8 book", (bx, y + h / 2, -.70), (.060 + .018 * ((j + row) % 2), h, .20),
            book_cols[(j + row) % len(book_cols)], books8)
for row, y in enumerate((.52, .86, 1.20, 1.54, 1.88)):
    for j in range(4):
        bz = -1.04 + j * .135 + .018 * ((j + row) % 2)
        h = .19 + .035 * ((j + row) % 3)
        box("Room8 book", (6.63, y + h / 2, bz), (.20, h, .060 + .018 * ((j + row) % 2)),
            book_cols[(j + row * 2) % len(book_cols)], books8)

# Built-in desk drawer pedestals under the east desk.
for z in (-2.55, -1.45):
    soften(box("Room8 desk pedestal", (6.50, .44, z), (.44, .56, .44), "white", room8, bevel=.028), 3)
    for y in (.30, .54):
        box("Room8 desk drawer", (6.265, y, z), (.022, .19, .36), "white", room8, bevel=.012)
        box("Room8 desk drawer pull", (6.245, y, z), (.020, .03, .16), "metal", room8, bevel=.006)

# White Roman blind at the top of the east window.
blind8 = group("Room8RomanBlind", room8)
box("Room8 blind cassette", (6.88, 2.42, -2.10), (.055, .08, 1.96), "white", blind8, bevel=.012)
for i in range(4):
    box("Room8 Roman blind fold", (6.865, 2.30 - i * .12, -2.10), (.035, .11, 1.90), "linen", blind8, bevel=.018)

# ---------------------------------------------------------------------------
# Rooms 9 and 11: the wall between them has been removed.  Room 9 is now an
# open walk-in closet at the north end of room 11.  Room 11 has a double bed
# with its head on the east wall and a two-person desk tucked into the
# southwest corner, with two stools in front.
# ---------------------------------------------------------------------------
closet9 = group("Room9WalkInCloset", interior)

# East wardrobe: refitted to the full east wall, touching the north wall while
# retaining the current south end.  Two fluted-glass doors, thirteen solid
# doors and two drawers sit under the glass pair.
box("Master wardrobe east back", (4.545, 1.355, 1.97), (.03, 2.39, 2.78), "white", closet9)
for z in (.58, 3.36):
    box("Master wardrobe east side", (4.27, 1.355, z), (.58, 2.39, .03), "white", closet9)
box("Master wardrobe east top", (4.27, 2.55, 1.97), (.58, .03, 2.78), "white", closet9)
box("Master wardrobe east bottom", (4.27, .16, 1.97), (.58, .03, 2.78), "white", closet9)
box("Master wardrobe east plinth", (4.26, .22, 1.97), (.58, .12, 2.78), "pale", closet9)
box("Master wardrobe east cornice", (4.27, 2.51, 1.97), (.58, .08, 2.78), "white", closet9)

# The two fluted-glass doors sit at the north end, over two drawers.
for z in (.675, .865):
    box("Master wardrobe glass door", (3.965, 1.535, z), (.025, 2.03, .19), "glass", closet9)
    for i in range(5):
        box("Master wardrobe glass rib", (3.955, 1.535, z - .075 + i * .037),
            (.012, 2.03, .008), "white", closet9)
    box("Master wardrobe glass frame", (3.965, 2.55, z), (.03, .04, .21), "white", closet9)
for y in (.34, .49):
    soften(box("Master wardrobe east drawer", (3.955, y, .77), (.035, .18, .36), "white", closet9, bevel=.018), 3)
    box("Master wardrobe east drawer pull", (3.93, y, .77), (.022, .025, .20), "metal", closet9, bevel=.006)

# Thirteen solid white doors, with recessed panels and small brass-coloured pulls.
for i in range(13):
    z = 1.05 + i * .18
    soften(box("Master wardrobe solid door", (3.965, 1.355, z), (.03, 2.39, .176), "white", closet9, bevel=.014), 3)
    box("Master wardrobe solid inset", (3.948, 1.40, z), (.008, 1.58, .10), "pale", closet9, bevel=.018)
    box("Master wardrobe solid pull", (3.925, 1.30, z + (-.052 if i % 2 == 0 else .052)),
        (.022, .10, .018), "oak", closet9, bevel=.005)
box("Master wardrobe south filler", (3.965, 1.355, 3.33), (.03, 2.39, .06), "white", closet9, bevel=.010)

room11 = group("Room11Bedroom", interior)
bed11 = group("Room11Bed", room11)
# The remaining east wall centre is the new bed / screen / projector axis.
BED11_Z = 3.61
box("Room11 bed headboard", (6.84, .71, BED11_Z), (.12, .91, 1.95), "wood", bed11, bevel=.048)
box("Room11 bed frame", (5.76, .42, BED11_Z), (2.04, .38, 1.80), "oak", bed11, bevel=.049, blocking=True)
box("Room11 mattress", (5.76, .68, BED11_Z), (2.01, .28, 1.77), "linen", bed11, bevel=.075)
box("Room11 bed linen", (5.48, .843, BED11_Z), (1.26, .095, 1.745), "linen", bed11, bevel=.063)
box("Room11 bed runner", (5.07, .897, BED11_Z), (.32, .037, 1.74), "sage", bed11, bevel=.025)
for pz in (BED11_Z - .38, BED11_Z + .38):
    box("Room11 pillow", (6.36, .87, pz), (.41, .17, .62), "white", bed11, bevel=.08)


def room11_nightstand(name, cz):
    stand = group(name, room11)
    soften(box("Room11 nightstand base", (6.68, .205, cz), (.28, .08, .30), "wood", stand, bevel=.04), 3)
    soften(box("Room11 nightstand body", (6.68, .41, cz), (.38, .34, .46), "pale", stand, bevel=.12), 4)
    soften(box("Room11 nightstand top", (6.68, .60, cz), (.44, .06, .48), "oak", stand, bevel=.055), 4)
    soften(box("Room11 nightstand drawer", (6.475, .41, cz), (.03, .17, .30), "oak", stand, bevel=.045), 4)
    blob("Room11 nightstand knob", (6.445, .42, cz), (.038, .038, .038), "metal", stand, 2)


room11_nightstand("Room11NightstandNorth", 2.37)
room11_nightstand("Room11NightstandSouth", 4.85)

# Full-wall curtains on the south wall.
curtain_rail_x("Room11CurtainRail", room11, 2.16, 6.84, 2.66, 5.82, 5.88)
curtain_layer_x("Room11CurtainLeft", room11, 2.16, 3.01, 5.80, "linen")
curtain_layer_x("Room11CurtainRight", room11, 5.99, 6.84, 5.80, "linen")

# Two-person desk moved to the west wall, long side north-south; the two
# round stools move to its east side and face the west wall.
desk11 = group("Room11DoubleDesk", room11)
box("Room11 desk top", (2.36, .915, 4.60), (.60, .05, 1.60), "oak", desk11, bevel=.025)
for x in (2.11, 2.61):
    for z in (3.94, 5.26):
        box("Room11 desk leg", (x, .525, z), (.05, .73, .05), "trim", desk11, bevel=.010)
box("Room11 desk back rail", (2.07, .82, 4.60), (.04, .06, 1.60), "pale", desk11, bevel=.010)


def stool11(name, cx, cz):
    stool = group(name, room11)
    cylinder("Stool seat", (cx, .60, cz), .17, .04, "oak", stool, 24)
    for dx in (-.11, .11):
        for dz in (-.11, .11):
            box("Stool leg", (cx + dx, .37, cz + dz), (.035, .42, .035), "trim", stool, bevel=.008)


stool11("Room11StoolWest", 2.95, 4.15)
stool11("Room11StoolEast", 2.95, 5.05)

# Retractable projector screen on the west wall opposite the bed, with the
# projector mounted at the east/south corner beside the window.  The screen
# surface is the 1.4.0 `PrimaryScreen` fixture so cinema mode can drive it.
proj_screen = group("PrimaryProjectorScreen", room11)
box("PrimaryProjectorScreenCase", (2.18, 2.58, 3.61), (.14, .12, 2.40), "white", proj_screen, bevel=.020)
box("PrimaryScreen", (2.255, 1.86, 3.61), (.012, 1.30, 2.24), "screen", proj_screen, bevel=.008)
box("PrimaryProjectorScreenBottom", (2.255, 1.21, 3.61), (.030, .035, 2.24), "white", proj_screen, bevel=.010)
projector11 = group("PrimaryProjector", room11)
# Centred on the east wall, directly opposite the west-wall projection screen.
box("PrimaryProjectorBody", (6.72, 2.45, 3.61), (.30, .20, .34), "white", projector11, bevel=.035)
box("PrimaryProjectorLens", (6.555, 2.45, 3.61), (.035, .11, .11), "ink", projector11, bevel=.020)
box("PrimaryProjectorMount", (6.875, 2.55, 3.61), (.06, .09, .24), "metal", projector11, bevel=.012)
box("PrimaryProjectorVent", (6.72, 2.36, 3.61), (.16, .022, .20), "trim", projector11, bevel=.006)

# Bedside lamp on the new south nightstand (the previous 4.34m bed centre
# was the origin of the life interaction anchor).
bedlamp11 = group("PrimaryBedLamp", room11)
cylinder("PrimaryBedLamp base", (6.68, .66, 4.85), .055, .035, "oak", bedlamp11, 20)
cylinder("PrimaryBedLamp stem", (6.68, .79, 4.85), .018, .22, "metal", bedlamp11, 16)
blob("PrimaryBedLamp shade", (6.68, .93, 4.85), (.10, .12, .10), "linen", bedlamp11, 2)

# ---------------------------------------------------------------------------
# Shared bathroom fixture helpers for rooms 10 and 7.
# ---------------------------------------------------------------------------


def toilet_south(name, parent, cx, cz):
    """Toilet with its cistern against a north wall; cz is the bowl centre."""
    grp = group(name, parent)
    soften(box("Toilet base", (cx, .205, cz - .08), (.28, .09, .34), "white", grp, bevel=.055), 3)
    soften(box("Toilet pedestal", (cx, .35, cz - .06), (.30, .24, .38), "white", grp, bevel=.13), 4)
    soften(box("Toilet bowl", (cx, .53, cz), (.38, .20, .50), "white", grp, bevel=.14), 4)
    soften(box("Toilet lid", (cx, .65, cz), (.41, .05, .53), "white", grp, bevel=.11), 4)
    soften(box("Toilet tank", (cx, .78, cz - .33), (.40, .55, .20), "white", grp, bevel=.075), 4)
    box("Toilet flush button", (cx, 1.061, cz - .33), (.13, .012, .055), "metal", grp, bevel=.010)


def toilet_north(name, parent, cx, cz):
    """Toilet with its cistern against a south wall; cz is the bowl centre."""
    grp = group(name, parent)
    soften(box("Toilet base", (cx, .205, cz + .08), (.28, .09, .34), "white", grp, bevel=.055), 3)
    soften(box("Toilet pedestal", (cx, .35, cz + .06), (.30, .24, .38), "white", grp, bevel=.13), 4)
    soften(box("Toilet bowl", (cx, .53, cz), (.38, .20, .50), "white", grp, bevel=.14), 4)
    soften(box("Toilet lid", (cx, .65, cz), (.41, .05, .53), "white", grp, bevel=.11), 4)
    soften(box("Toilet tank", (cx, .78, cz + .33), (.40, .55, .20), "white", grp, bevel=.075), 4)
    box("Toilet flush button", (cx, 1.061, cz + .33), (.13, .012, .055), "metal", grp, bevel=.010)


def toilet_west(name, parent, cx, cz):
    """Toilet facing west, with its cistern against an east wall."""
    grp = group(name, parent)
    soften(box("Toilet base", (cx + .08, .205, cz), (.34, .09, .28), "white", grp, bevel=.055), 3)
    soften(box("Toilet pedestal", (cx + .06, .35, cz), (.38, .24, .30), "white", grp, bevel=.13), 4)
    soften(box("Toilet bowl", (cx, .53, cz), (.50, .20, .38), "white", grp, bevel=.14), 4)
    soften(box("Toilet lid", (cx, .65, cz), (.53, .05, .41), "white", grp, bevel=.11), 4)
    soften(box("Toilet tank", (cx + .30, .78, cz), (.20, .55, .40), "white", grp, bevel=.075), 4)
    box("Toilet flush button", (cx + .30, 1.061, cz), (.055, .012, .13), "metal", grp, bevel=.010)


def glass_shower_south(name, parent, x0, x1, z0, z1, top=2.12):
    """Glass shower with a south-facing sliding door and a fixed east glass."""
    low = W_BOTTOM + .015
    width = x1 - x0
    box(name + " bottom rail", ((x0 + x1) / 2, low, z1), (width, .030, .045), "trim", parent, bevel=.006)
    box(name + " top rail", ((x0 + x1) / 2, top, z1), (width, .035, .050), "trim", parent, bevel=.006)
    for cx, zz in ((x0 + width * .28, z1 + .012), (x0 + width * .72, z1 - .012)):
        box(name + " sliding glass", (cx, (low + top) / 2, zz),
            (width * .52 - .050, top - low - .080, .016), "glass", parent)
    box(name + " door handle", (x0 + width * .50, 1.15, z1 + .025),
        (.030, .16, .025), "metal", parent, bevel=.008)
    box(name + " east glass", (x1, (low + top) / 2, (z0 + z1) / 2),
        (.016, top - low - .080, z1 - z0 - .040), "glass", parent)
    box(name + " east post", (x1, top, (z0 + z1) / 2), (.040, .040, z1 - z0), "trim", parent, bevel=.008)


# Room 10 interior intentionally cleared at the user's request.

# ---------------------------------------------------------------------------
# Room 10: master bathroom, refitted after being cleared.
# North-west corner shower with glass partition, toilet against the north wall
# at the east end, and the same 994 mm vanity/mirror cabinet as room 7 on the
# east wall, tight to the south wall.  Floor tile matches room 7.
# ---------------------------------------------------------------------------
room10 = group("Room10Bathroom", interior)
box("Room10 floor tile", (5.825, .153, 1.025), (2.19, .022, 2.79), "bath_floor", room10)

# North-west corner shower with glass partition.
glass_shower_south("Room10 shower glass", room10, 4.73, 5.73, -.37, .63)
shower10 = group("Room10ShowerSet", room10)
box("Room10 shower mixer", (4.75, .86, .13), (.02, .16, .16), "metal", shower10, bevel=.020)
box("Room10 shower lever", (4.78, .86, .13), (.05, .11, .035), "metal", shower10, bevel=.012)
box("Room10 shower slide", (4.78, 1.30, .13), (.03, .80, .03), "metal", shower10, bevel=.015)
head10 = cylinder("Room10 shower head", (4.84, 1.55, .13), .075, .040, "white", shower10, 24)
head10.rotation_euler.x = math.radians(52)
box("Room10 shower hose", (4.80, 1.20, .13), (.018, .68, .018), "trim", shower10, bevel=.007)
box("Room10 shower drain", (5.52, .166, .35), (.16, .008, .10), "metal", room10, bevel=.004)

# Toilet against the north wall, east end.
toilet10 = group("Room10Toilet", room10)
toilet_south("Room10 toilet", toilet10, 6.465, .06)

# East-wall vanity and 994 mm three-door mirror cabinet, tight to the south wall.
vanity10 = group("Room10Vanity", room10)
soften(box("Room10 vanity cabinet", (6.63, .57, 1.923), (.47, .74, .96), "pale", vanity10, bevel=.030), 3)
for dz in (-.356, .356):
    soften(box("Room10 vanity door", (6.38, .56, 1.923 + dz), (.03, .66, .248), "oak", vanity10, bevel=.018), 3)
    box("Room10 vanity handle", (6.36, .53, 1.923 + dz + (.09 if dz < 0 else -.09)),
        (.022, .16, .028), "trim", vanity10, bevel=.006)
for dy in (.47, .77):
    soften(box("Room10 vanity drawer", (6.38, dy, 1.923), (.03, .27, .46), "oak", vanity10, bevel=.018), 3)
    box("Room10 vanity drawer pull", (6.36, dy + .02, 1.923), (.022, .035, .22), "trim", vanity10, bevel=.006)
box("Room10 vanity top", (6.615, .965, 1.923), (.50, .05, .994), "porcelain", vanity10, bevel=.012)
oval_basin_top("Room10 ceramic basin", vanity10, 6.615, 1.923, 1.005, .20, .325, .15, .20, .13)
cylinder("Room10 basin drain", (6.615, .868, 1.923), .022, .008, "metal", vanity10, 16)
cylinder("Room10 tap base", (6.80, 1.06, 1.923), .022, .14, "metal", vanity10, 16)
box("Room10 tap spout", (6.72, 1.135, 1.923), (.16, .035, .035), "metal", vanity10, bevel=.010)
box("Room10 tap lever", (6.80, 1.075, 2.013), (.03, .025, .11), "metal", vanity10, bevel=.010)

mirror10 = group("Room10MirrorCabinet", room10)
soften(box("Room10 mirror cabinet body", (6.79, 1.805, 1.923), (.15, 1.17, .994), "pale", mirror10, bevel=.012), 2)
soften(box("Room10 mirror cabinet top", (6.79, 2.39, 1.923), (.15, .025, .994), "oak", mirror10, bevel=.008), 2)
for z, width in ((1.55, .248), (1.923, .498), (2.296, .248)):
    box("Room10 mirror door", (6.695, 1.805, z), (.025, 1.17, width), "mirror", mirror10, bevel=.010)
for z in (1.426, 1.674, 2.172, 2.42):
    box("Room10 mirror frame", (6.682, 1.805, z), (.012, 1.18, .010), "metal", mirror10, bevel=.004)
for z in (1.70, 2.146):
    box("Room10 mirror pull", (6.675, 1.68, z), (.012, .16, .018), "metal", mirror10, bevel=.004)

# ---------------------------------------------------------------------------
# New master suite: a 1.7 m deep en-suite along the north wall, entered from
# the 1.2 m corridor on its west, with a full-width wardrobe against its south
# face.  The old walk-in closet and the old deeper bathroom are removed below.
# ---------------------------------------------------------------------------
master_bath = group("MasterBathroom", interior)
box("MasterBath floor tile", (5.205, .153, .48), (3.43, .022, 1.66), "bath_floor", master_bath)

# Vanity against the north wall at the west end.
vanity_new = group("MasterBath_vanity", master_bath)
VNX, VNZ = 3.98, -.14
box("MasterBath vanity toe kick", (VNX, .18, VNZ), (.84, .08, .36), "trim", vanity_new, bevel=.010)
soften(box("MasterBath vanity cabinet", (VNX, .57, VNZ), (.90, .74, .46), "pale", vanity_new, bevel=.035, blocking=True), 3)
for dx in (-.205, .205):
    soften(box("MasterBath vanity door", (VNX + dx, .56, .102), (.40, .66, .03), "oak", vanity_new, bevel=.020), 3)
    box("MasterBath vanity handle", (VNX + dx + (.14 if dx < 0 else -.14), .53, .132),
        (.026, .16, .032), "trim", vanity_new, bevel=.008)
box("MasterBath vanity top", (VNX, .965, VNZ), (.94, .05, .50), "porcelain", vanity_new, bevel=.012)
oval_basin_top("MasterBath_ceramic_basin", vanity_new, VNX, VNZ, 1.005, .32, .20, .20, .14, .14)
cylinder("MasterBath basin drain", (VNX, .868, VNZ), .022, .008, "metal", vanity_new, 16)
cylinder("MasterBath tap base", (VNX, 1.06, -.30), .022, .14, "metal", vanity_new, 16)
box("MasterBath tap spout", (VNX, 1.135, -.25), (.16, .035, .035), "metal", vanity_new, bevel=.010)
box("MasterBath tap lever", (VNX, 1.075, -.30), (.03, .025, .11), "metal", vanity_new, bevel=.010)

mirror_new = group("MasterBath_mirror", master_bath)
soften(box("MasterBath mirror body", (VNX, 1.80, -.29), (.94, 1.16, .15), "pale", mirror_new, bevel=.012), 2)
box("MasterBath mirror top", (VNX, 2.40, -.29), (.96, .03, .16), "oak", mirror_new, bevel=.008)
for dx, width in ((-.31, .28), (0, .28), (.31, .28)):
    box("MasterBath mirror door", (VNX + dx, 1.80, -.205), (width, 1.10, .018), "mirror", mirror_new, bevel=.010)
    box("MasterBath mirror pull", (VNX + dx + .11, 1.67, -.188), (.012, .15, .018), "metal", mirror_new, bevel=.004)

# Toilet in the middle bay, cistern against the north wall.
toilet_new = group("MasterBath_toilet", master_bath)
toilet_south("MasterBath toilet bowl", toilet_new, 4.95, .06)

# Glass shower occupying the east bay.
glass_new = group("MasterBath_shower_glass", master_bath)
for z in (-.34, 1.30):
    box("MasterBath shower glass post", (5.78, 1.16, z), (.035, 2.16, .035), "trim", glass_new, bevel=.008)
box("MasterBath shower glass bottom rail", (5.78, .10, .48), (.035, .035, 1.64), "trim", glass_new, bevel=.006)
box("MasterBath shower glass top rail", (5.78, 2.12, .48), (.035, .035, 1.64), "trim", glass_new, bevel=.006)
box("MasterBath shower fixed glass", (5.78, 1.16, -.02), (.016, 1.96, .62), "glass", glass_new)
shower_slider = group("ShowerSlider", master_bath)
box("MasterBath shower sliding glass", (5.78, 1.16, .88), (.016, 1.96, .64), "glass", shower_slider)
box("MasterBath shower slider handle", (5.745, 1.18, .64), (.020, .18, .030), "metal", shower_slider, bevel=.006)

shower_new = group("MasterBath_shower", master_bath)
box("MasterBath shower mixer", (6.25, .88, -.325), (.16, .16, .025), "metal", shower_new, bevel=.018)
box("MasterBath shower lever", (6.25, .88, -.305), (.06, .11, .045), "metal", shower_new, bevel=.010)
box("MasterBath shower slide", (6.25, 1.30, -.33), (.03, .80, .03), "metal", shower_new, bevel=.012)
shower_head_new = group("MasterBath_shower_head", master_bath)
head_new = cylinder("MasterBath shower head mesh", (6.25, 1.58, -.18), .075, .040, "white", shower_head_new, 24)
head_new.rotation_euler.x = math.radians(52)
box("MasterBath shower hose", (6.21, 1.20, -.26), (.018, .68, .018), "trim", shower_new, bevel=.007)
box("MasterBath shower drain", (6.36, .166, .50), (.16, .008, .10), "metal", master_bath, bevel=.004)

# Full-width wardrobe on the bathroom's external south wall.
wardrobe_new = group("PrimaryWardrobe", interior)
box("Primary wardrobe body", (5.125, 1.355, 1.765), (3.59, 2.38, .55), "white", wardrobe_new, bevel=.012)
box("Primary wardrobe cornice", (5.125, 2.545, 1.765), (3.63, .06, .59), "white", wardrobe_new, bevel=.010)
box("Primary wardrobe plinth", (5.125, .19, 1.765), (3.59, .10, .55), "pale", wardrobe_new, bevel=.008)
door_w = 3.59 / 8
for i in range(8):
    cx = 3.33 + (i + .5) * door_w
    if i == 0:
        hinged = group("WardrobeL", wardrobe_new, (3.35, 0, 2.045))
        soften(box("Primary wardrobe door", (.21, 1.35, 0), (.42, 2.28, .025), "white", hinged, bevel=.010), 3)
        box("Primary wardrobe pull", (.38, 1.35, .022), (.020, .24, .020), "metal", hinged, bevel=.006)
    elif i == 7:
        hinged = group("WardrobeR", wardrobe_new, (6.90, 0, 2.045))
        soften(box("Primary wardrobe door", (-.21, 1.35, 0), (.42, 2.28, .025), "white", hinged, bevel=.010), 3)
        box("Primary wardrobe pull", (-.38, 1.35, .022), (.020, .24, .020), "metal", hinged, bevel=.006)
    else:
        soften(box("Primary wardrobe door", (cx, 1.35, 2.045), (.42, 2.28, .025), "white", wardrobe_new, bevel=.010), 3)
        box("Primary wardrobe pull", (cx + (.15 if i < 4 else -.15), 1.35, 2.067),
            (.020, .24, .020), "metal", wardrobe_new, bevel=.006)

# ---------------------------------------------------------------------------
# Room 7: compact ensuite bathroom laid out from the user's millimetre grid.
# The 35 mm tile finish on all four walls makes the clear floor exactly
# 2600 x 2000 mm with the origin at the finished south-west corner.
# Coordinates: X east 0..2600, Y north 0..2000.
# ---------------------------------------------------------------------------
room7 = group("Room7Bathroom", interior)
finish7 = group("Room7Tile", room7)

box("Room7 floor tile", (5.565, .153, -4.865), (2.60, .022, 2.00), "bath_floor", finish7)
box("Room7 west tile", (4.2475, TILE_CY, -5.6575), (.035, TILE_H, .415), "bath_wall", finish7)
box("Room7 west tile", (4.2475, TILE_CY, -4.4075), (.035, TILE_H, 1.085), "bath_wall", finish7)
box("Room7 west tile", (4.2475, (W_BOTTOM + 1.05) / 2, -5.2), (.035, 1.05 - W_BOTTOM, .50), "bath_wall", finish7)
box("Room7 west tile", (4.2475, (1.65 + TILE_TOP) / 2, -5.2), (.035, TILE_TOP - 1.65, .50), "bath_wall", finish7)
# Shallow shower niche cut into the west wall tile layer.
box("Room7 niche back", (4.232, 1.35, -5.2), (.006, .60, .50), "bath_floor", finish7)
box("Room7 niche side", (4.2475, 1.35, -5.445), (.035, .60, .010), "bath_wall", finish7)
box("Room7 niche side", (4.2475, 1.35, -4.955), (.035, .60, .010), "bath_wall", finish7)
box("Room7 niche top", (4.2475, 1.645, -5.2), (.035, .010, .50), "bath_wall", finish7)
box("Room7 niche bottom", (4.2475, 1.055, -5.2), (.035, .010, .50), "bath_wall", finish7)
box("Room7 niche shelf", (4.2475, 1.35, -5.2), (.035, .012, .50), "pale", finish7)
cylinder("Room7 niche bottle", (4.247, 1.20, -5.36), .016, .18, "sage", finish7, 12)
cylinder("Room7 niche bottle", (4.247, 1.20, -5.25), .020, .14, "white", finish7, 12)
cylinder("Room7 niche bottle", (4.247, 1.44, -5.14), .018, .16, "oak", finish7, 12)
box("Room7 east tile", (6.8825, TILE_CY, -5.79), (.035, TILE_H, .15), "bath_wall", finish7)
box("Room7 east tile", (6.8825, TILE_CY, -4.39), (.035, TILE_H, 1.05), "bath_wall", finish7)
box("Room7 east tile", (6.8825, (W_BOTTOM + BATH_WIN_SILL) / 2, -5.315),
    (.035, BATH_WIN_SILL - W_BOTTOM, .80), "bath_wall", finish7)
box("Room7 east tile", (6.8825, (BATH_WIN_HEAD + TILE_TOP) / 2, -5.315),
    (.035, TILE_TOP - BATH_WIN_HEAD, .80), "bath_wall", finish7)
box("Room7 north tile", (5.565, TILE_CY, -5.8825), (2.60, TILE_H, .035), "bath_wall", finish7)
# South wall: the door now sits at the east end of the south wall, mirrored
# from the former west-end opening.
box("Room7 south tile", (5.0975, TILE_CY, -3.8475), (1.665, TILE_H, .035), "bath_wall", finish7)
box("Room7 south tile", (6.8275, TILE_CY, -3.8475), (.075, TILE_H, .035), "bath_wall", finish7)
box("Room7 south tile", (6.36, (DOOR_HEAD + TILE_TOP) / 2, -3.8475),
    (.86, TILE_TOP - DOOR_HEAD, .035), "bath_wall", finish7)

# Shower zone: X 200..1400, Y 900..2000; glass sliding door on south side
# (Y=900), fixed east glass, drain at the south-east inner corner.
glass_shower_south("Room7 shower glass", room7, 4.465, 5.665, -5.865, -4.765)
box("Room7 shower drain", (5.625, .166, -4.80), (.018, .008, .12), "metal", room7, bevel=.004)

shower7 = group("Room7ShowerSet", room7)
box("Room7 shower mixer", (5.00, .86, -5.84), (.16, .16, .02), "metal", shower7, bevel=.020)
box("Room7 shower lever", (4.94, .86, -5.82), (.11, .11, .03), "metal", shower7, bevel=.012)
box("Room7 shower slide", (5.00, 1.30, -5.83), (.03, .80, .03), "metal", shower7, bevel=.015)
head7 = cylinder("Room7 shower head", (5.00, 1.55, -5.75), .075, .040, "white", shower7, 24)
head7.rotation_euler.x = math.radians(-52)
box("Room7 shower hose", (5.00, 1.20, -5.82), (.018, .68, .018), "trim", shower7, bevel=.007)

# Toilet: against the north wall, X2200; tank back at Y2000 and bowl centre
# about Y1570.  The east-wall window sits beside it.
toilet7 = group("Room7Toilet", room7)
toilet_south("Room7 toilet", toilet7, 6.465, -5.435)

# Washbasin and mirror cabinet: mirrored to the west wall south side.  The unit
# is shortened to 0.86m so it clears the shower glass at its north end; the
# mirror cabinet is 0.88m long.  The countertop and mirror cabinet are both
# 880 mm wide; the mirror cabinet is 1170 mm high with three mirror doors.
vanity7 = group("Room7Vanity", room7)
soften(box("Room7 vanity cabinet", (4.50, .57, -4.312), (.47, .74, .86), "pale", vanity7, bevel=.030), 3)
# Side doors (248 mm each) and a central pair of drawers, echoing the
# 248 + 498 + 248 mirror-cabinet rhythm.
for dz in (-.306, .306):
    soften(box("Room7 vanity door", (4.75, .56, -4.312 + dz), (.03, .66, .248), "oak", vanity7, bevel=.018), 3)
    box("Room7 vanity handle", (4.77, .53, -4.312 + dz + (.09 if dz < 0 else -.09)),
        (.022, .16, .028), "trim", vanity7, bevel=.006)
for dy in (.47, .77):
    soften(box("Room7 vanity drawer", (4.75, dy, -4.312), (.03, .27, .36), "oak", vanity7, bevel=.018), 3)
    box("Room7 vanity drawer pull", (4.77, dy + .02, -4.312), (.022, .035, .22), "trim", vanity7, bevel=.006)

# 880 mm wide stone/ceramic top with a centred oval basin.
box("Room7 vanity top", (4.515, .965, -4.312), (.50, .05, .88), "porcelain", vanity7, bevel=.012)
oval_basin_top("Room7 ceramic basin", vanity7, 4.515, -4.312, 1.005, .20, .325, .15, .20, .13)
cylinder("Room7 basin drain", (4.515, .868, -4.312), .022, .008, "metal", vanity7, 16)
cylinder("Room7 tap base", (4.33, 1.06, -4.312), .022, .14, "metal", vanity7, 16)
box("Room7 tap spout", (4.41, 1.135, -4.312), (.16, .035, .035), "metal", vanity7, bevel=.010)
box("Room7 tap lever", (4.33, 1.075, -4.222), (.03, .025, .11), "metal", vanity7, bevel=.010)

# Three-door mirror cabinet, 994 mm wide x 1170 mm high, mounted above the
# basin and aligned over the countertop.  The door widths are 248 / 498 /
# 248 mm; the vertical leaf order is the same on the basin cabinet below.
mirror7 = group("Room7MirrorCabinet", room7)
soften(box("Room7 mirror cabinet body", (4.34, 1.805, -4.312), (.15, 1.17, .88), "pale", mirror7, bevel=.012), 2)
soften(box("Room7 mirror cabinet top", (4.34, 2.39, -4.312), (.15, .025, .88), "oak", mirror7, bevel=.008), 2)
for z, width in ((-4.642, .22), (-4.312, .44), (-3.982, .22)):
    box("Room7 mirror door", (4.435, 1.805, z), (.025, 1.17, width), "mirror", mirror7, bevel=.010)
for z in (-4.752, -4.532, -4.092, -3.872):
    box("Room7 mirror frame", (4.448, 1.805, z), (.012, 1.18, .010), "metal", mirror7, bevel=.004)
for z in (-4.535, -4.089):
    box("Room7 mirror pull", (4.455, 1.68, z), (.012, .16, .018), "metal", mirror7, bevel=.004)

# ---------------------------------------------------------------------------
# Rooms 2 and 3: the two elderly bathrooms.  They are mirror images across
# the shared wet wall; in the model the outer doors and back-to-back
# toilets/basins are kept functional.  Grab rails, fold-up toilet arm and the
# tissue platform follow the new detailed brief.
# ---------------------------------------------------------------------------


def aging_bath_vanity(parent, name, cx, cz, back_z, inward):
    grp = group(name, parent)
    soften(box("Aging vanity cabinet", (cx, .55, cz), (.795, .70, .38), "pale", grp, bevel=.028), 3)
    box("Aging vanity top", (cx, .88, cz), (.795, .05, .42), "porcelain", grp, bevel=.012)
    oval_basin_top("Aging basin", grp, cx, cz, .905, .16, .26, .11, .16, .10)
    cylinder("Aging basin drain", (cx, .865, cz), .018, .006, "metal", grp, 16)
    cylinder("Aging tap base", (cx, .955, back_z + inward * .025), .018, .12, "metal", grp, 16)
    box("Aging tap spout", (cx, 1.00, back_z + inward * .10), (.04, .03, .16), "metal", grp, bevel=.008)
    box("Aging tap lever", (cx + .09, .975, back_z + inward * .035), (.08, .025, .03), "metal", grp, bevel=.008)
    box("Aging mirror", (cx, 1.35, back_z + inward * .010), (.795, .70, .02), "mirror", grp, bevel=.012)


bath1a = group("Room2AgingBath", interior)
box("Room2 bath floor tile", (-6.0, .158, -1.05), (1.84, .018, 1.34), "bath_floor", bath1a)
toilet_north("Room2 elderly toilet", bath1a, -6.32, -0.81)
aging_bath_vanity(bath1a, "Room2 elderly vanity", -5.4775, -0.57, -0.38, -1)
soften(box("Room2 tissue platform", (-6.86, .70, -1.35), (.28, .06, .50), "oak", bath1a, bevel=.018), 2)
vertical1 = cylinder("Room2 platform vertical grab", (-6.98, 1.025, -1.60), .020, .65, "metal", bath1a, 16)
box("Room2 platform grab top", (-6.98, 1.35, -1.60), (.05, .035, .05), "metal", bath1a, bevel=.010)
box("Room2 toilet fold-up arm", (-6.00, .70, -.66), (.045, .045, .55), "metal", bath1a, bevel=.012)
box("Room2 fold-up arm wall plate", (-6.00, .70, -.385), (.16, .10, .03), "metal", bath1a, bevel=.008)
box("Room2 east-wall grab", (-4.99, .70, -1.00), (.04, .04, .70), "metal", bath1a, bevel=.012)

# Pull-cord emergency station on the east wall of the elder-room 1 bathroom
# (Room 2), beside the shared wet wall and opposite the entrance.
call2e = group("Room2ElderCall", bath1a)
box("Room2 elder call panel", (-5.10, 1.40, -1.50), (.04, .20, .12), "white", call2e, bevel=.025)
box("Room2 elder call sign", (-5.115, 1.56, -1.50), (.018, .045, .28), "orange", call2e, bevel=.008)
blob("Room2 elder call button", (-5.13, 1.45, -1.50), (.038, .038, .038), "sos", call2e, 2)
box("Room2 elder call pull cord", (-5.13, .82, -1.50), (.012, 1.00, .012), "sos", call2e)
box("Room2 elder call pull handle", (-5.13, .27, -1.50), (.045, .12, .045), "sos", call2e, bevel=.022)

bath2a = group("Room3AgingBath", interior)
box("Room3 bath floor tile", (-6.0, .158, .45), (1.84, .018, 1.34), "bath_floor", bath2a)
toilet_south("Room3 elderly toilet", bath2a, -6.32, 0.21)
aging_bath_vanity(bath2a, "Room3 elderly vanity", -5.4775, -0.03, -0.22, 1)
soften(box("Room3 tissue platform", (-6.86, .70, .75), (.28, .06, .50), "oak", bath2a, bevel=.018), 2)
vertical2 = cylinder("Room3 platform vertical grab", (-6.98, 1.025, 1.00), .020, .65, "metal", bath2a, 16)
box("Room3 platform grab top", (-6.98, 1.35, 1.00), (.05, .035, .05), "metal", bath2a, bevel=.010)
box("Room3 toilet fold-up arm", (-6.00, .70, .06), (.045, .045, .55), "metal", bath2a, bevel=.012)
box("Room3 fold-up arm wall plate", (-6.00, .70, -.215), (.16, .10, .03), "metal", bath2a, bevel=.008)
box("Room3 east-wall grab", (-4.99, .70, .40), (.04, .04, .70), "metal", bath2a, bevel=.012)

# Mirrored pull-cord emergency station on the east wall of the elder-room 2
# bathroom (Room 3).
call3e = group("Room3ElderCall", bath2a)
box("Room3 elder call panel", (-5.10, 1.40, .85), (.04, .20, .12), "white", call3e, bevel=.025)
box("Room3 elder call sign", (-5.115, 1.56, .85), (.018, .045, .28), "orange", call3e, bevel=.008)
blob("Room3 elder call button", (-5.13, 1.45, .85), (.038, .038, .038), "sos", call3e, 2)
box("Room3 elder call pull cord", (-5.13, .82, .85), (.012, 1.00, .012), "sos", call3e)
box("Room3 elder call pull handle", (-5.13, .27, .85), (.045, .12, .045), "sos", call3e, bevel=.022)

# Elderly bathroom (oldbath): tiled wet room, shower on the west wall with a
# grab bar to its right, and a shower stool against the north wall.  Its
# outward-opening door is built by door_out_unit above.
oldbath_finish = group("OldBathTile", interior)
box("OldBath floor tile", (-4.125, .153, -.735), (1.59, .022, 2.13), "bath_floor", oldbath_finish)
box("OldBath west tile", (-4.914, TILE_CY, -.735), (tile_t, TILE_H, 1.974), "bath_wall", oldbath_finish)
box("OldBath north tile", (-4.125, TILE_CY, -1.724), (1.59, TILE_H, tile_t), "bath_wall", oldbath_finish)
box("OldBath south tile", (-4.125, TILE_CY, .244), (1.59, TILE_H, tile_t), "bath_wall", oldbath_finish)
# East wall: door opening z -.75... .05 is left clear.
box("OldBath east tile", (-3.336, TILE_CY, -1.235), (tile_t, TILE_H, .97), "bath_wall", oldbath_finish)
box("OldBath east tile", (-3.336, TILE_CY, .15), (tile_t, TILE_H, .20), "bath_wall", oldbath_finish)
box("OldBath east tile", (-3.336, (DOOR_HEAD + TILE_TOP) / 2, -.35),
    (tile_t, TILE_TOP - DOOR_HEAD, .80), "bath_wall", oldbath_finish)

oldbath_grp = group("OldBathAgingShower", interior)
# Shower on the west wall.
box("OldBath shower mixer", (-4.89, .86, -.20), (.02, .16, .16), "metal", oldbath_grp, bevel=.020)
box("OldBath shower lever", (-4.86, .86, -.20), (.05, .11, .035), "metal", oldbath_grp, bevel=.012)
box("OldBath shower slide", (-4.855, 1.32, -.20), (.03, .90, .03), "metal", oldbath_grp, bevel=.015)
box("OldBath shower slide top", (-4.855, 1.78, -.20), (.055, .035, .055), "metal", oldbath_grp, bevel=.012)
head_ob = cylinder("OldBath shower head", (-4.79, 1.58, -.13), .085, .045, "white", oldbath_grp, 24)
head_ob.rotation_euler.x = math.radians(52)
box("OldBath shower hose", (-4.83, 1.22, -.15), (.018, .72, .018), "trim", oldbath_grp, bevel=.007)
# Grab bar to the right of the shower head (north side when facing the west wall).
box("OldBath shower grab", (-4.855, 1.20, -.76), (.04, .62, .04), "metal", oldbath_grp, bevel=.020)
for y in (.98, 1.42):
    box("OldBath shower grab mount", (-4.875, y, -.76), (.035, .10, .10), "metal", oldbath_grp, bevel=.012)
# Shower stool in the south-west corner.
stool = group("OldBathShowerStool", oldbath_grp)
soften(box("OldBath stool seat", (-4.55, .47, .02), (.44, .055, .38), "white", stool, bevel=.10), 4)
for x in (-4.70, -4.40):
    for z in (-.12, .16):
        box("OldBath stool leg", (x, .30, z), (.045, .32, .045), "oak", stool, bevel=.012)
        box("OldBath stool foot", (x, .155, z), (.055, .022, .055), "metal", stool, bevel=.008)
# Toilet against the west wall, facing east.
oldbath_toilet = group("OldBathToilet", oldbath_grp)
soften(box("OldBath toilet base", (-4.63, .205, -1.30), (.34, .09, .28), "white", oldbath_toilet, bevel=.055), 3)
soften(box("OldBath toilet pedestal", (-4.61, .35, -1.30), (.38, .24, .30), "white", oldbath_toilet, bevel=.13), 4)
soften(box("OldBath toilet bowl", (-4.55, .53, -1.30), (.50, .20, .38), "white", oldbath_toilet, bevel=.14), 4)
soften(box("OldBath toilet lid", (-4.55, .65, -1.30), (.53, .05, .41), "white", oldbath_toilet, bevel=.11), 4)
soften(box("OldBath toilet tank", (-4.80, .78, -1.30), (.20, .55, .40), "white", oldbath_toilet, bevel=.075), 4)
box("OldBath toilet flush button", (-4.80, 1.061, -1.30), (.055, .012, .13), "metal", oldbath_toilet, bevel=.010)
box("OldBath linear drain", (-4.35, .168, -.05), (.62, .006, .07), "metal", oldbath_grp, bevel=.004)

# Emergency pull-cord station on the north wall of the elderly bathroom.
# The long cord reaches close to the floor so someone who has fallen can still
# reach the handle; the orange label and red SOS button match the supplied
# reference image and the two elder-room bathrooms.
oldbath_call = group("OldBathCallStation", oldbath_finish)
box("OldBath call panel", (-3.80, 1.38, -1.69), (.12, .20, .04), "white", oldbath_call, bevel=.025)
box("OldBath call sign", (-3.80, 1.54, -1.675), (.28, .045, .018), "orange", oldbath_call, bevel=.008)
blob("OldBath call button", (-3.80, 1.43, -1.66), (.038, .038, .038), "sos", oldbath_call, 2)
box("OldBath call pull cord", (-3.80, .80, -1.66), (.012, 1.00, .012), "sos", oldbath_call)
box("OldBath call pull handle", (-3.80, .25, -1.66), (.045, .12, .045), "sos", oldbath_call, bevel=.022)

# ---------------------------------------------------------------------------
# 5-1 Kitchen: the old centred door opening is closed; the east 0.85 m of the
# south wall is open to the dining area.  South wall = white high-gloss
# cabinetry with sink/hob/hood (image 2); north wall = wood worktop, white
# tile, two timber shelves, fridge and appliances, without the decorative
# objects from image 3.  The east/kitchen side stays plain, matching image 4.
# ---------------------------------------------------------------------------
kitchen = group("Kitchen5_1", interior)

# The kitchen floor is tiled rather than continuous oak.  It sits just above
# the shell floor so the room edge remains legible under the cabinets.
box("Kitchen tile floor", (-1.38, .167, -4.905), (3.26, .012, 1.96), "tile", kitchen, bevel=.002)

# Kitchen is 3300 clear east-west. South wall: east = sink against a half
# wall; west = Japanese hood/hob against a full wall. North wall: timber
# worktop, white tile, fridge on the east wall and a tilt/turn window.
# South wall run: middle/green sink bay and west/orange appliance bay.  The
# old east/blue sink base is removed entirely.
box("Kitchen south carcass", (-1.78, .51, -4.13), (2.50, .70, .58), "white", kitchen)
box("Kitchen south plinth", (-1.78, .23, -4.42), (2.50, .14, .08), "pale", kitchen)
box("Kitchen south worktop", (-1.78, .90, -4.12), (2.52, .055, .64), "porcelain", kitchen, bevel=.015)
for cx in (-2.78, -2.30, -1.82, -1.34, -.86):
    box("Kitchen south gloss door", (cx, .52, -4.432), (.46, .66, .025), "ikea_white", kitchen, bevel=.014)
    box("Kitchen south door shadow", (cx, .18, -4.415), (.42, .06, .012), "trim", kitchen, bevel=.004)
    box("Kitchen south door inset", (cx, .52, -4.447), (.34, .52, .012), "ikea_white", kitchen, bevel=.018)
    box("Kitchen south oak pull", (cx + .17, .68, -4.462), (.026, .16, .026), "oak", kitchen, bevel=.008)
box("Kitchen south oak worktop edge", (-1.78, .875, -4.432), (2.48, .028, .020), "oak", kitchen, bevel=.006)
# Sink in the middle/green bay.
box("Kitchen sink rim", (-1.35, .905, -4.12), (.62, .020, .42), "metal", kitchen, bevel=.028)
box("Kitchen sink basin", (-1.35, .910, -4.12), (.52, .010, .32), "ink", kitchen, bevel=.025)
box("Kitchen tap riser", (-1.35, .98, -3.95), (.045, .18, .045), "metal", kitchen, bevel=.012)
box("Kitchen tap spout", (-1.35, 1.05, -4.05), (.045, .045, .18), "metal", kitchen, bevel=.012)
# White microwave, rice cooker and coffee machine move to the west/orange bay.
soften(box("Kitchen microwave", (-2.72, 1.20, -4.12), (.50, .34, .42), "white", kitchen, bevel=.030), 3)
box("Kitchen microwave glass", (-2.72, 1.20, -4.335), (.33, .22, .020), "ink", kitchen, bevel=.012)
soften(box("Kitchen rice cooker", (-2.10, 1.08, -4.12), (.32, .30, .32), "white", kitchen, bevel=.060), 4)
box("Kitchen rice cooker lid", (-2.10, 1.235, -4.12), (.28, .025, .28), "pale", kitchen, bevel=.030)
soften(box("Kitchen coffee machine", (-1.78, 1.22, -4.12), (.32, .48, .34), "white", kitchen, bevel=.030), 3)
box("Kitchen coffee front", (-1.78, 1.22, -4.295), (.24, .26, .018), "ink", kitchen, bevel=.010)
box("Kitchen coffee drip tray", (-1.78, .99, -4.32), (.26, .025, .14), "metal", kitchen, bevel=.008)

# North wall: 2500 counter + white tile, no shelves or decorative objects.
box("Kitchen north carcass", (-1.88, .51, -5.60), (2.30, .70, .58), "white", kitchen)
box("Kitchen north plinth", (-1.88, .23, -5.34), (2.30, .14, .08), "pale", kitchen)
box("Kitchen north worktop", (-1.88, .90, -5.59), (2.30, .055, .64), "oak", kitchen, bevel=.015)
for cx in (-2.84, -2.38, -1.92, -1.46, -1.00):
    box("Kitchen north cabinet door", (cx, .53, -5.305), (.42, .66, .025), "ikea_white", kitchen, bevel=.014)
    box("Kitchen north door inset", (cx, .53, -5.320), (.30, .52, .012), "ikea_white", kitchen, bevel=.018)
    box("Kitchen north oak pull", (cx + .15, .68, -5.335), (.026, .16, .026), "oak", kitchen, bevel=.008)
box("Kitchen north tile", (-2.44, 1.25, -5.895), (1.18, 1.10, .020), "bath_wall", kitchen)
# Japanese slim white hood and two-burner hob at the north-west/black bay.
box("Kitchen hob glass", (-2.20, .91, -5.59), (.72, .025, .42), "ink", kitchen, bevel=.025)
for cx in (-2.34, -2.06):
    cylinder("Kitchen hob burner", (cx, .932, -5.59), .095, .018, "metal", kitchen, 20)
    cylinder("Kitchen hob cap", (cx, .948, -5.59), .045, .020, "ink", kitchen, 16)
box("Kitchen jp hood canopy", (-2.20, 1.92, -5.50), (.86, .12, .46), "white", kitchen, bevel=.022)
box("Kitchen jp hood front", (-2.20, 1.99, -5.43), (.86, .12, .06), "white", kitchen, bevel=.018)
box("Kitchen jp hood chimney", (-2.20, 2.31, -5.69), (.30, .62, .24), "white", kitchen, bevel=.012)
box("Kitchen jp hood filter", (-2.20, 1.855, -5.50), (.62, .012, .30), "trim", kitchen, bevel=.008)

# Double-door fridge, 1000 wide x 800 deep, at the north-east corner, facing
# south (back against the north wall).  The north cabinet run is shortened to
# 2300 mm so the rotated fridge does not clash with it.
fridge = group("KitchenFridge", kitchen)
soften(box("Fridge body", (-.23, 1.03, -5.50), (1.00, 1.72, .80), "white", fridge, bevel=.035), 3)
box("Fridge split", (-.23, 1.05, -5.085), (.018, 1.66, .018), "pale", fridge, bevel=.004)
box("Fridge left door", (-.48, 1.07, -5.085), (.470, 1.68, .030), "white", fridge, bevel=.015)
box("Fridge right door", (.02, 1.07, -5.085), (.470, 1.68, .030), "white", fridge, bevel=.015)
box("Fridge left handle", (-.70, 1.22, -5.055), (.045, .70, .035), "metal", fridge, bevel=.012)
box("Fridge right handle", (.24, 1.22, -5.055), (.045, .70, .035), "metal", fridge, bevel=.012)
box("Fridge centre hinge", (-.23, 1.05, -5.065), (.035, 1.62, .035), "metal", fridge, bevel=.008)
box("Fridge vent", (-.23, .21, -5.085), (1.00, .06, .030), "trim", fridge, bevel=.008)

# ---------------------------------------------------------------------------
# 5-2 Entrance: the 5-2 west wall (same thick wall as 5-1 east) gets the
# pegboard / bench / upper cabinets / shoe drawers shown in image 1.
# ---------------------------------------------------------------------------
entry = group("EntryShoeCabinet", interior)
# Freestanding 350-deep shoe cabinet against the foyer west wall, per the
# supplied drawings.  The 400 mm side housekeeping cabinet is omitted because
# the usable west wall is only about 1950 mm long; the main unit is 1892 mm
# (18 + 674 pegboard/bench + 1200 shoe cabinet), 2400 mm high above the floor.
# Foyer clear width after the cabinet: 1500 - 350 = 1150 mm.
ew0, ew1 = .470, .820
ez0, ez1 = -5.840, -3.948
eb, et = .16, 2.56
exm = (ew0 + ew1) / 2
ezm = (ez0 + ez1) / 2
# Carcass, back, end panels and top.
box("Entry back", (ew0 + .010, (eb + et) / 2, ezm), (.020, et - eb, ez1 - ez0), "entry_cream", entry)
box("Entry bottom", (exm, eb + .018, ezm), (ew1 - ew0, .036, ez1 - ez0), "entry_cream", entry)
box("Entry top", (exm, et - .018, ezm), (ew1 - ew0, .036, ez1 - ez0), "entry_cream", entry)
box("Entry north end panel", (exm, (eb + et) / 2, ez0 + .009), (ew1 - ew0, et - eb, .018), "entry_cream", entry, bevel=.008)
box("Entry south end panel", (exm, (eb + et) / 2, ez1 - .009), (ew1 - ew0, et - eb, .018), "entry_cream", entry, bevel=.008)
# --- Left 674 mm pegboard / bench bay (south end) ---
ps0, ps1 = -4.622, ez1
psm = (ps0 + ps1) / 2
box("Entry pegboard back", (ew0 + .035, 1.25, psm), (.030, 1.40, ps1 - ps0 - .036), "entry_wood", entry)
box("Entry pegbd top cabinet", (exm, 2.25, psm), (.320, .60, ps1 - ps0 - .036), "entry_cream", entry, bevel=.012)
box("Entry pegbd top door", (ew1 - .012, 2.25, psm), (.022, .54, ps1 - ps0 - .10), "entry_cream", entry, bevel=.014)
box("Entry pegbd top pull", (ew1 + .010, 2.03, psm + .12), (.022, .13, .022), "metal", entry, bevel=.006)
# Pegboard shelves and holes.
for yy in (1.50, 1.75):
    box("Entry pegboard shelf", (exm, yy, psm), (.300, .032, ps1 - ps0 - .06), "entry_wood", entry, bevel=.008)
for iy in range(11):
    for iz in range(7):
        box("Entry pegboard hole", (ew0 + .052, .62 + iy * .105, ps0 + .06 + iz * .085),
            (.012, .012, .012), "trim", entry, bevel=.004)
# Hooks, coat, tote, plush toys.
for z in (ps0 + .14, ps0 + .32, ps0 + .50, ps0 + .66):
    box("Entry hook", (ew1 - .16, 1.22, z), (.16, .025, .025), "metal", entry, bevel=.008)
    box("Entry hook tip", (ew1 - .10, 1.19, z), (.025, .08, .025), "metal", entry, bevel=.008)
soften(box("Entry hanging coat", (ew1 - .12, .91, ps0 + .24), (.09, .66, .30), "clay", entry, bevel=.045), 3)
box("Entry coat collar", (ew1 - .12, 1.24, ps0 + .24), (.10, .12, .20), "pale", entry, bevel=.025)
soften(box("Entry hanging tote", (ew1 - .14, .96, ps1 - .18), (.10, .38, .28), "linen", entry, bevel=.035), 3)
box("Entry tote handle", (ew1 - .14, 1.20, ps1 - .23), (.025, .14, .035), "oak", entry, bevel=.008)
box("Entry tote handle", (ew1 - .14, 1.20, ps1 - .13), (.025, .14, .035), "oak", entry, bevel=.008)
# Bench and lower drawer.
box("Entry bench seat", (exm, .50, psm), (ew1 - ew0 - .02, .050, ps1 - ps0 - .04), "entry_wood", entry, bevel=.018)
box("Entry bench drawer body", (exm, .305, psm), (.310, .300, ps1 - ps0 - .06), "entry_cream", entry)
box("Entry bench drawer front", (ew1 - .012, .305, psm), (.022, .270, ps1 - ps0 - .12), "entry_cream", entry, bevel=.012)
box("Entry bench drawer pull", (ew1 + .010, .305, psm), (.022, .10, .26), "metal", entry, bevel=.006)
# --- Right 1200 mm shoe bay (north end) ---
ss0, ss1 = -5.822, -4.622
ssm = (ss0 + ss1) / 2
# Open shoe shelves, four tiers.
for yy in (.335, .505, .675, .845):
    box("Entry shoe shelf", (exm, yy, ssm), (ew1 - ew0 - .04, .025, ss1 - ss0 - .04), "entry_wood", entry, bevel=.006)
for row, yy in enumerate((.245, .415, .585, .755)):
    for j, z in enumerate((ss0 + .14, ss0 + .40, ss0 + .68, ss0 + .96)):
        mat = ("white", "blue", "pale", "linen")[(j + row) % 4]
        soften(box("Entry shoe", (ew1 - .12, yy, z), (.200, .090, .180), mat, entry, bevel=.030), 3)
        box("Entry shoe sole", (ew1 - .12, yy - .050, z), (.210, .022, .190), "trim", entry, bevel=.008)
# Three lower shoe-cabinet doors close the blue-circled shoe shelves.
for z in (ss0 + .20, ssm, ss1 - .20):
    box("Entry shoe lower door", (ew1 - .012, .500, z), (.022, .670, .390), "entry_cream", entry, bevel=.014)
    box("Entry shoe lower pull", (ew1 + .010, .300, z + .13), (.022, .12, .022), "metal", entry, bevel=.006)
# Three 150 mm drawers under the niche.
for z in (ss0 + .20, ssm, ss1 - .20):
    box("Entry shoe drawer", (ew1 - .012, .925, z), (.022, .140, .390), "entry_cream", entry, bevel=.012)
    box("Entry shoe drawer pull", (ew1 + .010, .925, z), (.022, .035, .16), "metal", entry, bevel=.006)
# 379 mm open niche with timber back.
box("Entry niche back", (ew0 + .032, 1.20, ssm), (.028, .380, ss1 - ss0 - .04), "entry_wood", entry)
box("Entry niche shelf", (exm, 1.00, ssm), (ew1 - ew0 - .03, .032, ss1 - ss0 - .04), "entry_wood", entry, bevel=.010)
box("Entry niche book", (ew1 - .15, 1.045, ssm - .10), (.22, .025, .26), "linen", entry, bevel=.006)
box("Entry niche bowl", (ew1 - .14, 1.11, ssm + .20), (.16, .10, .16), "pale", entry, bevel=.040)
box("Entry niche lamp", (ew1 - .13, 1.24, ssm + .42), (.12, .32, .12), "clay", entry, bevel=.040)
# Four upper doors.
for z in (ss0 + .165, ss0 + .465, ss0 + .765, ss1 - .135):
    box("Entry shoe upper door", (ew1 - .012, 1.96, z), (.022, 1.15, .285), "entry_cream", entry, bevel=.014)
    box("Entry shoe upper pull", (ew1 + .010, 1.56, z + .10), (.022, .13, .022), "metal", entry, bevel=.006)
# Entry end trim / filler strip (18 mm) and one narrow side panel.
box("Entry side filler", (exm, (eb + et) / 2, ez0 + .009), (ew1 - ew0, et - eb, .018), "entry_cream", entry, bevel=.008)

# ---------------------------------------------------------------------------
# 5-3 dining: one 2400 x 1000 east-west table, eight chairs, aligned with the
# kitchen sink view.  5-4 living: a long sofa facing east, two armchairs
# facing each other from north/south, and a wall-mounted TV on the east wall.
# ---------------------------------------------------------------------------


def dining_chair(name, parent, cx, cz, facing):
    """Simple Nordic dining chair. facing = direction the sitter looks."""
    grp = group(name, parent)
    dx, dz = {"north": (0, -1), "south": (0, 1), "east": (1, 0), "west": (-1, 0)}[facing]
    box("Chair seat", (cx, .45, cz), (.46, .06, .46), "oak", grp, bevel=.028)
    for lx in (-.19, .19):
        for lz in (-.19, .19):
            box("Chair leg", (cx + lx, .24, cz + lz), (.035, .38, .035), "wood", grp, bevel=.008)
    bx, bz = cx - dx * .20, cz - dz * .20
    if abs(dx) > .5:
        box("Chair back", (bx, .73, cz), (.045, .52, .44), "oak", grp, bevel=.025)
        box("Chair back rail", (bx, .50, cz), (.035, .05, .40), "wood", grp, bevel=.008)
    else:
        box("Chair back", (cx, .73, bz), (.44, .52, .045), "oak", grp, bevel=.025)
        box("Chair back rail", (cx, .50, bz), (.40, .05, .035), "wood", grp, bevel=.008)


dining53 = group("Dining5_3", interior)
table = group("DiningTable", dining53)
box("Dining table top", (-.95, .76, -2.00), (2.60, .065, 1.00), "oak", table, bevel=.030)
box("Dining table apron north", (-.95, .68, -2.42), (2.40, .12, .06), "wood", table, bevel=.012)
box("Dining table apron south", (-.95, .68, -1.58), (2.40, .12, .06), "wood", table, bevel=.012)
box("Dining table apron east", (.24, .68, -2.00), (.06, .12, .86), "wood", table, bevel=.012)
box("Dining table apron west", (-2.14, .68, -2.00), (.06, .12, .86), "wood", table, bevel=.012)
for x in (-2.11, .21):
    for z in (-2.36, -1.64):
        box("Dining table leg", (x, .40, z), (.065, .68, .065), "wood", table, bevel=.012)
# Four chairs on each long side, facing each other; no short-end chairs.
for cx in (-1.95, -1.28, -.61, .06):
    dining_chair("Dining north chair", dining53, cx, -2.78, "south")
    dining_chair("Dining south chair", dining53, cx, -1.22, "north")

living54 = group("Living5_4", interior)
# Long sofa on the west side, north-south, facing east.
longsofa = group("LivingLongSofa", living54)
box("Long sofa base", (-2.55, .35, 3.25), (.95, .36, 2.65), "sage", longsofa, bevel=.055)
box("Long sofa back", (-2.96, .73, 3.25), (.17, .74, 2.65), "sage", longsofa, bevel=.055)
for z in (2.05, 4.45):
    box("Long sofa arm", (-2.55, .63, z), (.95, .55, .17), "sage", longsofa, bevel=.050)
for z in (2.60, 3.25, 3.90):
    soften(box("Long sofa cushion", (-2.42, .55, z), (.62, .16, .60), "linen", longsofa, bevel=.050), 3)
for x in (-2.92, -2.18):
    for z in (2.02, 4.48):
        box("Long sofa leg", (x, .19, z), (.06, .20, .06), "wood", longsofa, bevel=.010)
# Two armchairs at the north and south ends, facing each other.
northchair = group("LivingNorthArmchair", living54)
box("North armchair base", (-.55, .35, 1.05), (.95, .36, .90), "blue", northchair, bevel=.055)
box("North armchair back", (-.55, .73, .68), (.95, .74, .17), "blue", northchair, bevel=.055)
for x in (-.97, -.13):
    box("North armchair arm", (x, .63, 1.05), (.17, .55, .90), "blue", northchair, bevel=.050)
soften(box("North armchair cushion", (-.55, .55, 1.14), (.63, .16, .58), "linen", northchair, bevel=.050), 3)
southchair = group("LivingSouthArmchair", living54)
box("South armchair base", (-.55, .35, 4.15), (.95, .36, .90), "pale", southchair, bevel=.055)
box("South armchair back", (-.55, .73, 4.52), (.95, .74, .17), "pale", southchair, bevel=.055)
for x in (-.97, -.13):
    box("South armchair arm", (x, .63, 4.15), (.17, .55, .90), "pale", southchair, bevel=.050)
soften(box("South armchair cushion", (-.55, .55, 4.06), (.63, .16, .58), "linen", southchair, bevel=.050), 3)
# East feature wall in the style of reference image 2: timber panel + TV,
# open display shelves and a dark glass display cabinet, with white upper and
# lower cabinets.  The old simple TV is removed.
feature = group("LivingEastFeature", living54)
# White upper and lower cabinet bands.
box("Feature upper cabinets", (1.79, 2.42, 2.62), (.36, .56, 3.78), "white", feature, bevel=.010)
box("Feature lower cabinets", (1.79, .48, 2.06), (.36, .64, 2.72), "white", feature, bevel=.010)
for z in (1.05, 1.52, 1.99, 2.46, 2.93):
    box("Feature upper door", (1.602, 2.42, z), (.025, .50, .43), "white", feature, bevel=.008)
    box("Feature upper pull", (1.582, 2.42, z + .15), (.020, .13, .020), "metal", feature, bevel=.005)
for z in (1.0, 1.45, 1.90, 2.35, 2.80):
    box("Feature lower door", (1.602, .48, z), (.025, .56, .42), "white", feature, bevel=.008)
    box("Feature lower pull", (1.582, .75, z + .14), (.020, .13, .020), "metal", feature, bevel=.005)
# Timber panel behind the TV, with vertical grain slats.  The TV is centred on
# z=3.25 so it faces the long sofa on the west side, not the north armchair.
box("Feature timber panel", (1.94, 1.45, 3.25), (.06, 1.30, 1.60), "wood", feature, bevel=.010)
for z in (2.65, 2.75, 2.85, 2.95, 3.05, 3.15, 3.25, 3.35, 3.45, 3.55, 3.65, 3.75, 3.85):
    box("Feature timber slat", (1.905, 1.45, z), (.012, 1.30, .045), "oak", feature, bevel=.004)
# TV screen, facing west.
box("Feature TV body", (1.885, 1.42, 3.25), (.055, .88, 1.46), "ink", feature, bevel=.025)
box("Feature TV screen", (1.852, 1.42, 3.25), (.008, .80, 1.38), "screen", feature, bevel=.010)
# Open shelving bay, moved to the north side of the centred TV.
box("Feature shelf back", (1.955, 1.48, 1.23), (.03, 1.36, 1.02), "trim", feature, bevel=.008)
for x in (1.60, 1.96):
    box("Feature shelf side", (x, 1.48, .72), (.035, 1.36, .06), "white", feature, bevel=.010)
for y in (.82, 1.20, 1.58, 1.96, 2.14):
    box("Feature shelf", (1.79, y, 1.23), (.36, .035, .98), "white", feature, bevel=.010)
    box("Feature shelf light", (1.61, y - .025, 1.23), (.018, .010, .88), "amber", feature)
for z in (.92, 1.32, 1.62):
    box("Feature shelf divider", (1.79, 1.47, z), (.36, 1.28, .025), "white", feature, bevel=.006)
soften(box("Feature shelf vase", (1.75, 1.45, .92), (.15, .40, .15), "pale", feature, bevel=.05), 3)
box("Feature shelf book", (1.77, .96, 1.15), (.24, .20, .10), "linen", feature, bevel=.012)
box("Feature shelf book", (1.75, 1.36, 1.55), (.22, .26, .09), "sage", feature, bevel=.012)

# South utility/laundry bay: 1300 mm deep to the full-height south window.
# Wall piers define the bay; the east pier area has the image-1 laundry unit,
# the west pier area has a floor-to-ceiling cabinet.
box("Living west pier", (-2.975, 1.55, 4.70), (.55, 2.80, .16), "wall", living54, bevel=.010)
box("Living east pier", (1.775, 1.55, 4.70), (.55, 2.80, .16), "wall", living54, bevel=.010)
# South floor-to-ceiling window curtains, kept open.
curtain_rail_x("LivingCurtainRail", living54, -3.15, 1.95, 2.66, 5.84, 5.90)
curtain_layer_x("LivingCurtainLeft", living54, -3.15, -2.35, 5.82, "linen")
curtain_layer_x("LivingCurtainRight", living54, 1.15, 1.95, 5.82, "linen")
# East pier laundry: stacked washer/dryer, sink and upper cabinet (image 1).
laundry = group("LivingLaundry", living54)
box("Laundry back", (1.955, 1.30, 5.28), (.03, 2.16, .94), "entry_wood", laundry, bevel=.008)
box("Laundry upper cabinet", (1.74, 2.28, 5.30), (.46, .52, .96), "white", laundry, bevel=.012)
for z in (5.06, 5.33, 5.60):
    box("Laundry upper door", (1.505, 2.28, z), (.025, .46, .25), "white", laundry, bevel=.008)
for y, name in ((.60, "Washer"), (1.46, "Dryer")):
    soften(box(f"Laundry {name} body", (1.67, y, 5.06), (.54, .80, .48), "white", laundry, bevel=.03), 3)
    cylinder(f"Laundry {name} drum", (1.39, y, 5.06), .20, .045, "ink", laundry, 24).rotation_euler.y = math.pi / 2
    cylinder(f"Laundry {name} rim", (1.385, y, 5.06), .225, .020, "white", laundry, 24).rotation_euler.y = math.pi / 2
box("Laundry sink cabinet", (1.68, .58, 5.54), (.52, .80, .38), "white", laundry, bevel=.02)
box("Laundry sink top", (1.68, .91, 5.54), (.54, .05, .40), "porcelain", laundry, bevel=.012)
box("Laundry sink basin", (1.68, .92, 5.54), (.38, .008, .26), "ink", laundry, bevel=.02)
box("Laundry tap", (1.88, 1.02, 5.54), (.04, .16, .04), "metal", laundry, bevel=.010)
box("Laundry tap spout", (1.76, 1.08, 5.54), (.18, .04, .04), "metal", laundry, bevel=.010)
# West pier floor-to-ceiling cabinet.
cab = group("LivingWestTallCabinet", living54)
box("West tall cabinet body", (-2.88, 1.35, 5.28), (.58, 2.38, .92), "white", cab, bevel=.012)
for z in (5.045, 5.515):
    box("West tall cabinet door", (-2.58, 1.35, z), (.025, 2.28, .43), "white", cab, bevel=.008)
    box("West tall cabinet pull", (-2.56, 1.35, z + .13), (.020, .24, .020), "metal", cab, bevel=.006)

# Child room 8 is 2900 mm north-south; the walk-in closet and master bath move
# north by 1350 mm, which expands the master bedroom northward.
closet9.location.y += 0.95

# ---------------------------------------------------------------------------
# Roof: the original double-pitched roof design, stretched to the new shell.
# Keep the original eave/ridge heights; only extend the plan dimensions and
# widen the roof planes, soffits, gutters and ceiling.
# ---------------------------------------------------------------------------
ROOF_X0, ROOF_X1 = -7.20, 7.20
ROOF_Z0, ROOF_Z1 = -7.10, 6.30
ROOF_RIDGE = -0.40
saddle("Villa pitched roof", ROOF_X0, ROOF_X1, ROOF_Z0, ROOF_Z1, ROOF_RIDGE, 3.07, 5.69, roof)
for x in [-6.92, 7.00]:
    def gable_inlay(name, width, low, peak, tint, offset):
        vertices = [(x + offset, low, -width / 2 + .04), (x + offset, peak, .04), (x + offset, low, width / 2 + .04)]
        return solid_mesh(name, vertices + [(a + .032, b, c) for a, b, c in vertices],
                          [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], tint, roof)
    gable_inlay("Gable window frame", 2.25, 4.20, 5.28, "trim", 0)
    gable_inlay("Gable window inset", 1.97, 4.25, 5.16, "panel", .025 if x > 0 else -.032)
box("Painted ceiling", (0, 2.935, 0), (13.82, .062, 11.82), "wall", roof)
for z in [ROOF_Z0 + .10, ROOF_Z1 - .08]:
    box("Timber soffit", (0, 3.055, z), (14.10, .07, .61), "oak", roof)
    box("Eaves gutter", (0, 3.13, z), (14.35, .13, .15), "trim", roof)
for x in [-6.55, 6.55]:
    for z in [-6.30, 5.50]:
        box("Roof bracket", (x, 3.11, z), (.10, .13, .35), "oak", roof)

# Collision layout for the main app and Life mode.  Every wall's solid
# intervals are exported; door/slider/opening/entry/clear openings are left
# open, while windows and half walls still block.  Major furniture is added as
# simple world-space rectangles (the wall-stage builder only tags a few large
# furniture pieces).
OPEN_TYPES = {"door", "slider", "opening", "entry", "clear"}
WALL_BOXES = []
for wall_id, na, nb, kind in WALLS:
    ax, az = WORLD_NODES[na]
    bx, bz = WORLD_NODES[nb]
    if abs(ax - bx) < 1e-6:
        fixed = ax
        start, end = sorted((az, bz))
        axis = "v"
    else:
        fixed = az
        start, end = sorted((ax, bx))
        axis = "h"
    length = end - start
    reverse = (az > bz) if axis == "v" else (ax > bx)
    openings = []
    for typ, off, width in OPENINGS.get(wall_id, []):
        if reverse:
            off = length - (off + width)
        openings.append((typ, off, width))
    openings.sort(key=lambda item: item[1])
    pos = 0.0
    thick = .24 if kind == "ext" else .16
    for typ, off, width in openings:
        if typ in OPEN_TYPES:
            if off > pos + .01:
                a, b = start + pos, start + off
                if axis == "v":
                    WALL_BOXES.append([fixed - thick / 2, a, fixed + thick / 2, b])
                else:
                    WALL_BOXES.append([a, fixed - thick / 2, b, fixed + thick / 2])
            pos = off + width
    if pos < length - .01:
        a, b = start + pos, end
        if axis == "v":
            WALL_BOXES.append([fixed - thick / 2, a, fixed + thick / 2, b])
        else:
            WALL_BOXES.append([a, fixed - thick / 2, b, fixed + thick / 2])

# Large furniture / fixed cabinets (world x0, z0, x1, z1).
MAJOR_BLOCKERS = [
    [-3.05, 1.92, -2.07, 4.58],
    [-1.05, 0.59, -0.045, 1.5],
    [-1.05, 3.7, -0.045, 4.61],
    [1.58, 0.58, 1.97, 4.6],
    [1.05, 4.7, 1.97, 5.88],
    [-3.17, 4.72, -2.57, 5.76],
    [-2.25, -2.5, 0.35, -1.5],
    [-3.03, -4.45, -0.53, -3.83],
    [-3.03, -5.92, -0.73, -5.28],
    [-0.73, -5.9, 0.27, -5.05],
    [0.47, -5.84, 0.84, -3.95],
    [3.46, -2.7, 4.46, -0.64],
    [2.13, -2.55, 2.78, -0.6],
    [5.15, -0.76, 6.9, -0.45],
    [6.18, -2.86, 6.75, -1.14],
    [4.74, 2.71, 6.8, 4.51],
    [2.05, 3.8, 2.66, 5.4],
    [3.33, 1.49, 6.92, 2.04],
    [3.49, -0.37, 4.41, 0.1],
    [4.74, -0.37, 5.16, 0.3],
    [5.76, -0.37, 6.92, 1.33],
    [8.88, -1.47, 10.62, 2.81],
    [-2.1, -3.05, 0.2, -2.59],
    [-2.1, -1.35, 0.2, -0.89],
    [5.545, -2.22, 6.015, -1.78],
    [4.51, -1.01, 4.95, -0.53],
    [2.78, 3.98, 3.12, 4.32],
    [2.78, 4.88, 3.12, 5.22],
    [6.41, 2.13, 6.9, 2.61],
    [6.41, 4.61, 6.9, 5.09],
    [-6.9, -4.88, -4.74, -2.925],
    [-6.9, 2.625, -4.74, 4.58],
    [-3.98, -5.77, -3.33, -3.27],
    [-3.98, 3.27, -3.33, 5.77],
    [-6.75, -2.89, -6.22, -2.45],
    [-6.75, -5.35, -6.22, -4.91],
    [-6.75, 2.23, -6.22, 2.67],
    [-6.75, 4.53, -6.22, 4.97],
    [3.47, -5.87, 4.08, -3.86],
    [2.15, -5.88, 3.47, -5.43],
    [-7.095, -10.26, -6.445, -9.2],
    [-5.875, -10.26, -5.225, -9.2],
    [-8.54, -13.28, -2.3, -10.12],
    [-6.53, -1.08, -6.11, -0.38],
    [-6.53, -0.22, -6.11, 0.48],
    [-5.88, -0.83, -5.08, -0.31],
    [-5.88, -0.29, -5.08, 0.23],
    [-4.9, -1.5, -4.29, -1.1],
    [-4.77, -0.17, -4.33, 0.21],
    [4.47, -5.86, 5.68, -4.75],
    [6.26, -5.87, 6.67, -5.17],
    [4.265, -4.752, 4.765, -3.872],
    [7.69, -2.19, 11.67, -2.05],
    [7.69, -2.05, 7.83, 3.85],
    [11.53, -2.05, 11.67, 3.85],
    [7.69, 3.68, 8.27, 3.85],
    [11.17, 3.68, 11.67, 3.85],
    [-9.21, -7.95, -8.39, -7.05],
]
COLLISION = WALL_BOXES + MAJOR_BLOCKERS
(MODELS / "collisions.json").write_text(json.dumps(COLLISION), encoding="utf-8")

# ---------------------------------------------------------------------------
# Room lighting and wall switches.  Every interior space has a ceiling lamp
# and a wall switch.  The three smart rooms keep the legacy diffuser names so
# the existing room-lighting controls can still drive them; the presence-sensor
# rooms already get their own diffuser from the runtime.
# ---------------------------------------------------------------------------

def ceiling_light(name, x, z, diffuser_name=None):
    lamp = group(name, interior)
    cylinder("Ceiling lamp mount", (x, 2.90, z), .12, .04, "trim", lamp, 20)
    cylinder("Ceiling lamp shade", (x, 2.82, z), .27, .12, "white", lamp, 32)
    cylinder("Ceiling lamp oak rim", (x, 2.755, z), .215, .018, "oak", lamp, 32)
    if diffuser_name:
        cylinder(diffuser_name, (x, 2.74, z), .20, .025, "white", lamp, 24)


def wall_switch(name, x, z, axis, sign):
    sw = group(name, interior)
    if axis == "x":
        box("Switch plate", (x, 1.25, z), (.025, .13, .08), "white", sw, bevel=.015)
        box("Switch rocker", (x + sign * .014, 1.25, z), (.012, .070, .040), "pale", sw, bevel=.006)
    else:
        box("Switch plate", (x, 1.25, z), (.08, .13, .025), "white", sw, bevel=.015)
        box("Switch rocker", (x, 1.25, z + sign * .014), (.040, .070, .012), "pale", sw, bevel=.006)


# Smart-room lamps (diffuser names consumed by src/scene.ts).
ceiling_light("LivingCeilingLight", -.60, 3.24, "LivingDiffuser")
ceiling_light("PrimaryCeilingLight", 4.53, 3.61, "PrimaryDiffuser")
ceiling_light("StudyCeilingLight", 4.55, -2.10, "StudyDiffuser")

# Dining and the remaining rooms without runtime fixtures.
ceiling_light("DiningCeilingLight", -.95, -2.00, "DiningCeilingDiffuser")
ceiling_light("BathCeilingLight", 5.2, .48, "BathCeilingDiffuser")
ceiling_light("PrimaryEntryCeilingLight", 2.73, .20, "PrimaryEntryCeilingDiffuser")
ceiling_light("HallCeilingLight", 1.22, -4.90, "HallCeilingDiffuser")
ceiling_light("Room1CeilingLight", -5.10, 3.60, "Room1CeilingDiffuser")
ceiling_light("Room2CeilingLight", -6.05, -1.05, "Room2CeilingDiffuser")
ceiling_light("Room3CeilingLight", -6.05, .45, "Room3CeilingDiffuser")
ceiling_light("Room7CeilingLight", 5.57, -4.80, "Room7CeilingDiffuser")

# These three rooms have a runtime sensor diffuser; a shade only avoids a
# doubled light fitting.  Room 4 already has Room4CeilingLight.
ceiling_light("KitchenCeilingLight", -1.40, -4.90)
ceiling_light("ServiceCeilingLight", 3.55, -4.88)
ceiling_light("OldBathCeilingLight", -4.12, -.72)

# Wall switches, one per room (Room 4 also keeps its existing switches).
wall_switch("LivingLightSwitch", -3.08, 1.15, "x", 1)
wall_switch("DiningLightSwitch", -3.08, -1.20, "x", 1)
wall_switch("KitchenLightSwitch", -2.94, -4.40, "x", 1)
wall_switch("PrimaryLightSwitch", 2.14, .95, "x", 1)
wall_switch("BathLightSwitch", 3.62, 1.25, "z", -1)
wall_switch("StudyLightSwitch", 2.14, -2.80, "x", 1)
wall_switch("Room7LightSwitch", 5.40, -3.84, "z", -1)
wall_switch("Room2LightSwitch", -6.35, -1.71, "z", 1)
wall_switch("Room3LightSwitch", -6.35, 1.11, "z", -1)
wall_switch("OldBathLightSwitch", -3.34, .20, "x", -1)
wall_switch("ServiceLightSwitch", 3.00, -5.81, "z", 1)
wall_switch("HallLightSwitch", 1.88, -4.60, "x", -1)
wall_switch("Room1LightSwitch", -3.34, 1.60, "x", -1)
wall_switch("Room4LightSwitch", -3.34, -2.15, "x", -1)

# Wall-mounted air-conditioner indoor units.  Living and primary are simulated
# through the comfort panel without a physical unit; the three rooms below
# receive visible units at the wall positions requested by the user.
def ac_unit(name, x, z, horizontal, front):
    ac = group(name, interior)
    if horizontal:
        box("AC body", (x, 2.65, z), (.90, .28, .20), "white", ac, bevel=.035)
        box("AC lower vent", (x, 2.555, z + front * .101), (.74, .032, .012), "trim", ac, bevel=.004)
        box("AC display", (x + .34, 2.685, z + front * .101), (.06, .024, .008), "ink", ac, bevel=.004)
    else:
        box("AC body", (x, 2.65, z), (.20, .28, .90), "white", ac, bevel=.035)
        box("AC lower vent", (x + front * .101, 2.555, z), (.012, .032, .74), "trim", ac, bevel=.004)
        box("AC display", (x + front * .101, 2.685, z + .34), (.008, .024, .06), "ink", ac, bevel=.004)

ac_unit("Room4AC", -4.25, -1.90, True, -1)   # 老人房1 · 南墙
ac_unit("Room1AC", -3.35, 3.60, False, -1)   # 老人房2 · 东墙
ac_unit("StudyAC", 4.50, -3.57, True, 1)     # 儿童房 · 北墙

# Export the wall-stage model under its own name.  The main app now loads it
# and uses the original DwellWell GLB only as a compatibility rig source.
flush_boxes()

# Rooms 1-4 and the old central zone are being rebuilt from the new plan.
# Their previous furniture/fittings are removed; rooms 6-11 keep their
# furnishing and are only renamed.
for obsolete_group in (
    "Room1Furniture", "Room2Bathroom", "Room3Shower", "Room3Washbasin",
    "Room4Bedroom", "Room9WalkInCloset", "Room10Bathroom",
):
    obj = bpy.data.objects.get(obsolete_group)
    if obj is None:
        continue
    for child in list(obj.children_recursive):
        bpy.data.objects.remove(child, do_unlink=True)
    bpy.data.objects.remove(obj, do_unlink=True)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / "DwellWell-walls.blend"))
bpy.ops.export_scene.gltf(filepath=str(MODELS / "dwellwell-walls.glb"), export_format="GLB",
                          export_cameras=False, export_lights=False, export_animations=False, export_apply=True)
