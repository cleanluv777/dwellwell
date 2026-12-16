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
    "pale": ("ebdfc8",.85), "clay": ("b46c56",.8), "linen": ("f4ebe0",.91),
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

# The pool sits in a cut-out in the lawn. The driveway is separate from the pedestrian route.
# 地基分块避开水下体积，池面 0.047，池底 -1.353。
for a,b,c,d in [(-11.775,-6.485,11.775,6.18),(-11.775,9.20,11.775,10.225),
                (-11.775,6.18,-8.45,9.20),(-2.41,6.18,11.775,9.20)]:
    box("Site platform",((a+c)/2,-.37,(b+d)/2),(c-a,.54,d-b),"slab",garden,bevel=.035)
for x in (-8.50,-2.36):
    box("Side liner",(x,-.65,7.70),(.12,1.45,3.08),"pool_tile",garden)
for z in (6.16,9.24):
    box("End liner",(-5.43,-.65,z),(6.25,1.45,.14),"pool_tile",garden)
for x,z,w,d in [(0,-.14,23.32,12.52),(0,9.72,23.32,1.00),(-10.068,7.68,3.184,3.12),(4.642,7.68,14.036,3.12)]:
    box("Lawn",(x,-.080,z),(w,.16,d),"grass",garden)
box("Foundation",(0,.035,.04),(13.32,.23,8.28),"slab",structure,bevel=.045)
box("Travertine terrace",(-2.34,.049,4.87),(9.60,.105,1.43),"limestone",garden,bevel=.035)
# Deck boards wrap the pool opening.
for x,z,w,d in [(-8.73,7.72,.50,4.45),(-2.03,7.72,.55,4.45),(-5.43,5.82,6.50,.73),(-5.43,9.54,6.5,.72)]:
    box("Pool deck",(x,.032,z),(w,.071,d),"oak",garden)
    for i in range(max(2,round(w/.22))):
        box("Deck board joint",(x-w/2+i*.22,.073,z),(.012,.006,d),"wood",garden)
box("Pool basin",(-5.43,-1.403,7.70),(6.16,.10,3.04),"pool_tile",garden)
for x in [-8.54,-2.32]:
    box("Pool coping",(x,.092,7.70),(.18,.16,3.25),"porcelain",garden)
for z in [6.13,9.27]:
    box("Pool coping",(-5.43,.092,z),(6.40,.16,.19),"porcelain",garden)
pool = group("PoolWater",garden)
box("Pool water surface",(-5.43,.041,7.70),(6.01,.012,2.94),"water",pool)
blockers.append([-8.50,6.15,-2.37,9.22])
for i in range(6):  # 靠近北侧平台的六级防滑踏步，向南下沉。
    box("Pool stair",(-7.71,-.064-i*.222,6.34+i*.24),(1.06,.16,.245),"pool_tile",garden)
for x in (-8.22,-7.20):
    cylinder("Pool grip",(x,.28,6.29),.028,1.12,"metal",garden)
    box("Hand rail",(x,.82,6.23),(.055,.055,.60),"metal",garden,bevel=.02)
for x in [-7.42,-6.20]:
    box("Lounger oak frame",(x,.227,9.67),(.65,.28,1.06),"wood",garden,bevel=.026)
    box("Lounger cushion",(x,.378,9.66),(.60,.068,.98),"linen",garden,bevel=.028)
    roof_strip("Reclined lounger back",x-.30,x+.30,9.84,10.27,.38,.55,.06,"linen",garden)
cylinder("Parasol pole",(-8.28,.91,9.46),.035,1.80,"metal",garden)
blob("Garden parasol",(-8.28,1.81,9.46),(.86,.13,.86),"linen",garden)
box("Pedestrian approach",(2.43,.055,7.21),(1.50,.097,5.59),"stone",garden)
for z in range(7):
    box("Path joint",(2.43,.108,4.71+z*.77),(1.482,.006,.019),"plaster",garden)
box("Driveway",(8.65,.05,6.66),(3.83,.10,7.23),"stone",garden)
for i in range(8):
    box("Drive paving",(8.65,.102,3.27+i*.90),(3.77,.008,.018),"plaster",garden)
box("West garden bed",(-9.65,.028,1.08),(2.01,.13,8.77),"earth",garden,bevel=.032)
box("Front flower bed",(-.41,.024,8.13),(2.76,.12,2.31),"earth",garden,bevel=.040)
for x,z,scale in [(-9.71,-2.95,1.15),(-9.95,2.84,1),(-10.04,7.56,.94),(10.50,-4.2,1.12),(10.98,8.88,.9),(-.88,8.25,.72)]:
    cylinder("Garden tree trunk",(x,.75*scale,z),.115*scale,1.58*scale,"wood",garden,10)
    for i in range(6):
        t=i*2.4
        tint=("green","leaf_light","leaf_dark")[i%3]
        blob("Tree crown",(x+.43*scale*math.cos(t),(1.89+i*.11)*scale,z+.45*scale*math.sin(t)),
             (.66*scale,.64*scale,.67*scale),tint,garden)
for i in range(26):
    z=-2.75+i*.29
    blob("Planting foliage",(-9.60+.60*math.cos(i*2.3),.25,z),(.37,.31,.34),
         random.choice(("leaf_light","moss","olive")),garden,1)
    if i % 2 == 0:
        blob("Flower spike",(-8.91,.33,z),(.12,.20,.13),("lavender","clay","pale")[i%3],garden,1)
for i in range(14):
    x = -1.56 + (i%7)*.38
    z = 7.19 + (i//7)*1.67
    blob("Front planting",(x,.21,z),(.26,.22,.26),("green","lavender","olive","clay")[i%4],garden,1)
for z in [-.81,1.35,3.55]:
    plant(-7.64,z,.78,garden,.013)
for x in range(-11,12):
    box("Rear garden fence post",(x,.48,-5.65),(.082,1.02,.105),"trim",garden)
box("Rear garden fence rails",(0,.66,-5.65),(22.1,.060,.085),"trim",garden)
box("Rear garden fence rails",(0,.28,-5.65),(22.1,.060,.085),"trim",garden)

# Single car garage, with an open bay and a parked vehicle.
box("Garage plinth",(8.70,.034,.86),(4.20,.192,6.05),"slab",garage)
wall(-2.10,3.75,6.77,along_x=False,parent=garage,solid=True)
wall(-2.10,3.75,10.59,along_x=False,parent=garage,solid=True)
wall(6.77,10.59,-2.11,parent=garage,solid=True)
wall(6.77,7.30,3.77,parent=garage,solid=True)
wall(10.13,10.59,3.77,parent=garage,solid=True)
wall(7.30,10.13,3.77,low=2.39,parent=garage)
for x in [7.26,10.17]:
    box("Garage jamb",(x,1.28,3.785),(.10,2.28,.18),"trim",garage)
box("Garage lintel",(8.71,2.44,3.80),(3.05,.18,.19),"trim",garage)
garage_door = group("GarageDoor",garage,(8.71,2.38,3.75))
box("Garage shutter",(0,0,-1.09),(2.86,.10,2.18),"oak",garage_door)
for i in range(1,9):
    box("Garage door seam",(0,-.053,-i*.24),(2.78,.013,.012),"wood",garage_door)
saddle("Garage pitched roof",6.49,10.91,-2.37,4.13,.88,3.03,4.27,garage_roof)
box("Car lower body",(8.75,.54,.67),(1.73,.53,4.28),"car",garage,bevel=.17,blocking=True)
box("Car upper body",(8.75,1.00,.45),(1.56,.54,2.06),"slate",garage,bevel=.24)
box("Car upper roof",(8.75,1.24,.37),(1.39,.15,1.62),"car",garage,bevel=.15)
for x in [7.86,9.62]:
    for z in [-.66,2.02]:
        tire=cylinder("Car tire",(x,.325,z),.31,.23,"ink",garage,20)
        tire.rotation_euler.y = math.pi/2
        hub=cylinder("Wheel face",(x+(.121 if x>8.5 else -.121),.325,z),.17,.031,"metal",garage,16)
        hub.rotation_euler.y = math.pi/2
for x in [8.14,9.36]:
    box("Car headlamp",(x,.61,2.81),(.37,.12,.055),"pale",garage,bevel=.014)
    box("Car tail lamp",(x,.59,-1.48),(.34,.10,.054),"clay",garage,bevel=.014)

for room in ROOMS:
    x0,z0,x1,z1 = room["bounds"]
    mat = "tile" if room["id"] in ("bath","kitchen","service") else "floor"
    box(room["name"],((x0+x1)/2,.145,(z0+z1)/2),(x1-x0,.031,z1-z0),mat,structure)

for a,b in [(-6.6,-5.50),(-3.49,-1.62),(.48,6.6)]:
    wall(a,b,-4.0,solid=True)
for a,b in [(-5.50,-3.49),(-1.62,.48)]:
    wall(a,b,-4.0,high=.86,solid=True)
    wall(a,b,-4.0,low=2.43)
    window(a,b,-4.0,.86,2.43,structure)
wall(-4.02,4.12,-6.54,along_x=False,solid=True)
wall(-4.02,4.12,6.54,along_x=False,parent=east,solid=True)
partition(-.68,[(-3.91,-2.90),(-.91,.09),(2.10,3.09),(4.79,5.76)])
for x in [-2.21,1.66,4.34]:
    wall(-3.96,-.68,x,along_x=False,solid=True)
for a,b in [(-6.6,-5.66),(-1.20,1.77),(3.14,3.78),(5.98,6.61)]:
    wall(a,b,4.10,parent=south,solid=True)
for a,b,name in [(-5.66,-1.20,"LivingWindow"),(3.78,5.98,None)]:
    lo = .52 if name else 1.13
    wall(a,b,4.10,high=lo,parent=south,solid=True)
    wall(a,b,4.10,low=2.54,parent=south)
    window(a,b,4.10,lo,2.54,south,name)
wall(1.77,3.14,4.10,low=2.37,parent=south)
for x in [1.77,3.14]:
    box("Entry jamb",(x,1.29,4.1),(.055,2.20,.20),"trim",south)
box("Entry threshold",(2.455,.163,4.10),(1.34,.035,.23),"stone",south)
entry=group("EntryPivot",south,(3.105,0,4.10))
box("Open glazed entry door",(0,1.25,.64),(.051,2.15,1.28),"glass",entry)
for y in [.205,2.317]:
    box("Entry door horizontal frame",(0,y,.64),(.080,.069,1.30),"trim",entry)
for z in [.001,1.27]:
    box("Entry door vertical frame",(0,1.257,z),(.080,2.16,.060),"trim",entry)
box("Entry door handle",(-.045,1.14,1.16),(.087,.12,.034),"metal",entry,bevel=.008)
saddle("Villa pitched roof",-6.97,6.97,-4.55,4.60,.04,3.07,5.69,roof)
for x in [-6.73,6.87]:
    def gable_inlay(name, width, low, peak, tint, offset):
        vertices=[(x+offset,low,-width/2+.04),(x+offset,peak,.04),(x+offset,low,width/2+.04)]
        return solid_mesh(name,vertices+[(a+.032,b,c) for a,b,c in vertices],
                          [(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)],tint,roof)
    gable_inlay("Gable window frame",2.25,4.20,5.28,"trim",0)
    gable_inlay("Gable window inset",1.97,4.25,5.16,"panel",.025 if x > 0 else -.032)
box("Painted ceiling",(0,2.935,.04),(13.19,.062,8.23),"wall",roof)
for z in [-4.48,4.54]:
    box("Timber soffit",(0,3.055,z),(13.65,.07,.61),"oak",roof)
    box("Eaves gutter",(0,3.13,z),(13.91,.13,.15),"trim",roof)
for x in [-6.38,6.38]:
    for z in [2.98,-2.98]:
        box("Roof bracket",(x,3.11,z),(.10,.13,.35),"oak",roof)
box("Covered entry canopy",(2.47,2.72,4.43),(2.22,.14,1.02),"oak",south,bevel=.035)
for x in [1.46,3.46]:
    box("Canopy post",(x,1.40,4.91),(.13,2.60,.13),"trim",south)
for x in [-6.04,1.49,6.29]:
    box("Limestone entry accent",(x,1.48,4.167),(.49,2.64,.13),"limestone",south)
for x in [1.56,3.42]:
    box("Entry lantern",(x,1.86,4.24),(.15,.22,.13),"trim",south,bevel=.014)
    box("Lantern glass",(x,1.86,4.31),(.098,.13,.049),"amber",south)
downspout = group("Downspout",garden)
cylinder("Downspout",(-6.89,1.76,4.48),.055,2.72,"trim",downspout)
box("Downspout elbow",(-6.89,.48,4.10),(.12,.11,.81),"metal",downspout)
tank = group("RainTank",garden)
cylinder("Rainwater cistern",(-7.33,.50,3.65),.39,.95,"sage",tank,24)
cylinder("Tank cap",(-7.33,.993,3.65),.405,.052,"trim",tank,24)
for y in [.25,.52,.80]:
    cylinder("Rain barrel band",(-7.33,y,3.65),.400,.055,"trim",tank,24)
box("Tank outlet",(-7.33,.28,4.065),(.095,.092,.16),"metal",tank)
box("Stone base for rain tank",(-7.33,.015,3.65),(.97,.08,.97),"limestone",garden,bevel=.022)

# Living and dining rooms.
box("Living rug",(-.06,.176,2.46),(3.21,.032,2.28),"rug",interior,bevel=.026)
box("Sofa plinth",(-.10,.40,1.28),(2.72,.39,.88),"sage",bevel=.105,blocking=True)
box("Sofa back",(-.10,.86,.933),(2.72,.59,.21),"sage",bevel=.077)
for x in [-1.33,1.13]:
    box("Sofa arm",(x,.67,1.28),(.27,.44,.87),"sage",bevel=.076)
for x in [-.91,-.10,.71]:
    box("Sofa seat",(x,.62,1.47),(.78,.18,.63),"pale",bevel=.073)
    box("Sofa cushion",(x,.86,1.09),(.72,.38,.20),"sage",bevel=.080)
for x,tint,angle in [(-1.065,"clay",.18),(.868,"linen",-.27)]:
    box("Throw cushion",(x,.91,1.245),(.37,.34,.19),tint,angle=angle,bevel=.062)
box("Coffee table",(-.06,.568,2.55),(1.51,.085,.61),"oak",bevel=.072,blocking=True)
for x in [-.57,.47]:
    box("Coffee table leg",(x,.351,2.55),(.11,.38,.47),"trim")
box("TableBook",(-.22,.628,2.55),(.24,.030,.17),"blue",angle=.16,pick=True)
cylinder("Decorative bowl",(.29,.634,2.51),.113,.056,"clay",interior,18)
box("Wall-mounted media console",(.06,.49,3.85),(2.48,.30,.368),"oak",bevel=.036,blocking=True)
box("Media wall panel",(.06,1.41,4.003),(1.98,1.32,.045),"wood",bevel=.01)
box("Television bezel",(.06,1.53,3.956),(1.65,.91,.057),"ink",bevel=.024)
box("LivingScreen",(.06,1.53,3.918),(1.55,.81,.026),"screen",bevel=.012,pick=True)
plant(-6.06,3.72,.85)
plant(1.34,3.80,.60)
box("Reading chair seat",(-5.13,.55,2.90),(.77,.26,.76),"blue",angle=.14,bevel=.086,blocking=True)
box("Reading chair back",(-5.13,.88,3.235),(.77,.53,.17),"blue",angle=.14,bevel=.060)
for x in [-5.42,-4.84]:
    box("Reading chair arm",(x,.714,2.88),(.097,.091,.65),"oak",bevel=.028)
    for z in [2.65,3.13]:
        box("Reading chair leg",(x,.30,z),(.059,.31,.064),"wood",bevel=.014)
cylinder("Reading side table",(-4.37,.596,3.19),.23,.069,"oak",interior,20)
cylinder("Reading table pedestal",(-4.37,.368,3.19),.060,.444,"trim",interior,12)
box("Low west wall cabinet",(-6.18,.61,1.53),(.46,.78,1.33),"wood",bevel=.043,blocking=True)
for z in [1.12,1.53,1.94]:
    box("Cabinet handle",(-5.93,.73,z),(.027,.030,.16),"trim")
box("Dining table",(2.67,.91,2.16),(1.12,.085,1.59),"oak",bevel=.061,blocking=True)
for x in [2.25,3.09]:
    for z in [1.56,2.76]:
        box("Table leg",(x,.51,z),(.09,.72,.09),"wood")
for x,z,yaw in [(1.73,1.65,0),(1.73,2.65,0),(3.62,1.65,math.pi),(3.62,2.65,math.pi)]:
    chair = group("MealChair" if x>3 and z>2 else "DiningSeat",interior)
    box("Dining chair seat",(x,.62,z),(.49,.11,.51),"sage",chair,angle=yaw,bevel=.05)
    box("Dining chair back",(x-.19*math.cos(yaw),.88,z),(.078,.47,.51),"oak",chair,bevel=.046)
    for sx in [-.18,.18]:
        for sz in [-.17,.17]:
            box("Dining chair leg",(x+sx,.385,z+sz),(.042,.43,.042),"wood",chair)
cylinder("Dining centerpiece",(2.67,1.00,2.16),.15,.08,"clay")
box("Hall runner",(-1.04,.172,.08),(4.15,.022,.48),"blue",bevel=.021)
for x in [-2.74,-1.60,-.48,.65]:
    box("Runner stripe",(x,.186,.08),(.028,.006,.46),"linen")
for x in [-5.75,-5.28,-4.81]:
    box("Hall art",(x,1.72,-.56),(.31,.42,.052),"wood",bevel=.014)
    box("Art inset",(x,1.72,-.525),(.26,.37,.015),"sage")

# Kitchen.
box("Kitchen base cupboards",(6.14,.56,2.64),(.66,.80,2.30),"sage",bevel=.022,blocking=True)
box("Kitchen counter",(6.12,1.01,2.64),(.76,.095,2.34),"white",bevel=.033)
for i in range(5):
    z=1.69+i*.44
    box("Kitchen cabinet fronts",(5.80,.55,z),(.044,.73,.410),"sage",bevel=.015)
    box("Kitchen pulls",(5.76,.83,z),(.045,.029,.18),"trim")
box("Sink rim",(6.13,1.065,1.76),(.44,.023,.55),"metal",bevel=.045)
box("Sink inset",(6.13,1.082,1.76),(.32,.014,.41),"slate",bevel=.037)
cylinder("Faucet",(6.35,1.20,1.74),.022,.23,"metal")
box("Faucet spout",(6.25,1.31,1.74),(.18,.037,.037),"metal",bevel=.010)
box("Induction cooktop",(6.04,1.067,2.90),(.53,.020,.57),"ink",bevel=.028)
for x in [5.93,6.14]:
    for z in [2.79,3.00]:
        cylinder("Induction zone",(x,1.079,z),.077,.005,"slate")
box("Integrated refrigerator",(6.04,1.171,1.065),(.78,1.99,.73),"metal",bevel=.042,blocking=True)
cold=group("FridgePivot",interior,(5.624,0,.719))
box("Refrigerator door",(0,1.171,.346),(.07,1.91,.692),"pale",cold,bevel=.028)
box("Refrigerator handle",(-.054,1.40,.521),(.067,.46,.038),"trim",cold,bevel=.012)
box("Freezer seam",(-.045,.73,.346),(.011,.012,.645),"slate",cold)
box("Fridge interior",(5.646,1.30,1.065),(.022,1.40,.64),"white")
for y in (.80,1.22,1.6):
    box("Cold shelf",(5.633,y,1.065),(.03,.04,.61),"sage")
box("Hood",(6.24,2.18,2.90),(.43,.16,.82),"metal",bevel=.025)
box("Window-side kitchen cabinet",(4.74,.58,3.65),(1.24,.82,.55),"sage",bevel=.031,blocking=True)
box("Window-side worktop",(4.74,1.031,3.65),(1.32,.072,.62),"white",bevel=.033)
box("Cutting board",(4.46,1.084,3.59),(.23,.026,.37),"oak",angle=.11,bevel=.022)
for i in range(3):
    blob("Fruit",(4.87+i*.12,1.116,3.66),(.067,.058,.068),"clay",interior)

# Two furnished bedrooms.
def bedroom(x,z,width,quilt,has_desk):
    box("Bed frame",(x,.42,z),(width,.38,2.04),"oak",bevel=.049,blocking=True)
    box("Bed headboard",(x,.71,z-.99),(width+.15,.91,.12),"wood",bevel=.048)
    box("Mattress",(x,.68,z),(width-.03,.28,1.95),"linen",bevel=.075)
    box("Bed linen",(x,.843,z+.28),(width-.055,.095,1.26),quilt,bevel=.063)
    box("Bed runner",(x,.897,z+.69),(width-.06,.037,.32),"pale",bevel=.025)
    pillows=[x] if width<1.4 else [x-.38,x+.38]
    for px in pillows:
        box("Pillow",(px,.87,z-.60),(.62,.17,.41),"white",bevel=.08)
    for dx in [-width/2-.30,width/2+.30]:
        box("Nightstand",(x+dx,.45,z-.62),(.42,.56,.48),"oak",bevel=.037)
        cylinder("Table lamp stem",(x+dx,.83,z-.62),.026,.21,"trim")
        blob("Table lamp shade",(x+dx,.96,z-.62),(.125,.13,.125),"linen",interior)
    if has_desk:
        box("Study desk",(1.05,.90,-2.04),(.62,.08,1.04),"oak",bevel=.040,blocking=True)
        box("Desk cabinet",(1.11,.48,-2.34),(.49,.70,.39),"wood",bevel=.033)
        box("Laptop keyboard",(1.02,.955,-1.88),(.27,.02,.21),"ink",bevel=.01)
        box("Laptop display",(1.16,1.05,-1.88),(.024,.19,.22),"slate",bevel=.01)
    else:
        box("Wardrobe",(-5.95,1.20,-2.18),(.65,2.05,1.41),"pale",bevel=.036,blocking=True)
        for side in (-1,1):
            wing=group("WardrobeL" if side<0 else "WardrobeR",interior,(-5.95+.32*side,0,-1.45))
            box("Wardrobe front",(-side*.158,1.20,0),(.31,2.02,.04),"oak",wing,bevel=.015)
            box("Wardrobe handle",(-side*.26,1.16,.035),(.033,.32,.045),"trim",wing)

bedroom(-4.51,-2.65,1.83,"sage",False)
bedroom(-.72,-2.67,1.26,"blue",True)

# Bathroom and utility.
box("Bath vanity",(3.84,.54,-2.67),(.69,.75,1.03),"sage",bevel=.045,blocking=True)
box("Vanity counter",(3.82,.963,-2.67),(.77,.094,1.10),"white",bevel=.046)
blob("Washbasin",(3.76,1.028,-2.64),(.245,.026,.28),"tile",interior)
box("Mirror",(4.21,1.66,-2.63),(.047,.82,.69),"metal",bevel=.055)
box("Shower tray",(2.32,.196,-3.46),(1.02,.054,.91),"white",bevel=.041)
box("Shower pane",(2.85,1.19,-3.49),(.025,1.94,.76),"glass",pick=True)
box("Shower post",(2.86,1.19,-3.14),(.048,1.95,.057),"metal")
box("Grab rail",(1.82,1.00,-2.49),(.20,.048,.62),"metal",bevel=.018)
box("Toilet tank",(3.70,.695,-3.70),(.43,.65,.33),"white",bevel=.07)
blob("Toilet bowl",(3.70,.483,-3.45),(.24,.16,.31),"white",interior)
box("Toilet base",(3.70,.33,-3.49),(.29,.35,.37),"white",bevel=.076,blocking=True)
box("Bath mat",(2.42,.178,-1.48),(.75,.029,.55),"blue",bevel=.04)
box("Utility cabinet",(6.01,.63,-2.92),(.72,.94,1.25),"pale",bevel=.032,blocking=True)
box("Heat pump",(5.24,.64,-3.40),(.59,.93,.66),"white",bevel=.05)
for i in range(9):
    box("Utility grille",(5.24,.41+i*.053,-3.057),(.42,.016,.018),"trim")

# Interactive elements remain named and individually selectable in glTF.
def device(name,at,size,mat,owner=interior):
    return box(name,at,size,mat,owner,bevel=.022,pick=True)

box("Call plate",(1.79,1.20,-2.18),(.10,.23,.23),"white",bevel=.025)
device("CallButton",(1.857,1.20,-2.18),(.061,.137,.137),"indicator")
device("AlarmLamp",(1.845,2.36,-2.19),(.103,.18,.22),"white")
device("Inverter",(5.72,1.36,-3.76),(.61,.61,.29),"white")
box("Inverter gauge",(5.72,1.43,-3.60),(.22,.08,.037),"panel",bevel=.017)
device("GridMeter",(6.37,1.42,-1.45),(.26,.55,.58),"white")
box("Meter display",(6.225,1.49,-1.45),(.027,.10,.23),"panel",bevel=.015)
def smart_fixture(prefix, at, a, b, z, height, radius):
    lamp = group(prefix+"Lamp",interior,at)
    cylinder("Lamp shade",(0,0,0),radius,.14,"pale",lamp,24)
    cylinder(prefix+"Diffuser",(0,-.073,0),radius*.88,.023,"white",lamp,24)
    box("Curtain rail",((a+b)/2,height+.04,z),(b-a+.04,.043,.061),"metal",interior)
    for suffix,anchor,direction in [("Left",a,1),("Right",b,-1)]:
        name = ("Curtain" if prefix=="Living" else prefix+"Curtain")+suffix
        cloth = group(name,interior,(anchor,0,z))
        fold_width=(b-a)/32
        for i in range(16):
            box("Curtain fold",(direction*(.020+i*fold_width),(height+.50)/2,.035*math.sin(i*1.5)),
                (fold_width+.029,height-.50,.080),"linen",cloth)

smart_fixture("Living",(.12,2.59,2.37),-5.64,-1.19,3.80,2.65,.40)
smart_fixture("Primary",(-4.57,2.60,-2.32),-5.53,-3.46,-3.76,2.55,.28)
smart_fixture("Study",(-.54,2.60,-2.31),-1.66,.53,-3.76,2.55,.27)
for prefix,x,width in [("Primary",-4.91,1.25),("Study",-1.52,.92)]:
    box("Bedroom monitor bezel",(x,1.51,-.800),(width,.71,.058),"ink",bevel=.020)
    box(prefix+"Screen",(x,1.51,-.839),(width-.078,.628,.026),"screen",bevel=.013,pick=True)
box("Kitchen smoke sensor",(5.95,2.822,2.89),(.21,.095,.21),"indicator",interior,bevel=.037,pick=True).name="SmokeSensor"
box("Pool entry sensor",(-2.48,.448,5.99),(.18,.82,.18),"trim",garden,bevel=.017)
box("PoolSensor",(-2.48,.861,5.99),(.20,.091,.19),"indicator",garden,bevel=.021,pick=True)
box("Pool safety rail",(-2.13,.44,7.43),(.066,.061,2.32),"metal",garden)
for z in [6.38,7.55,8.50]:
    box("Pool rail post",(-2.13,.244,z),(.082,.49,.083),"metal",garden)
box("GarageSensor",(10.16,2.22,3.862),(.110,.13,.084),"indicator",garage,bevel=.018,pick=True)

solar = group("SolarArray",roof)
for row in range(2):
    for col in range(4):
        x,z = -.12+col*1.16,.79+row*1.40
        left,right = x-.54,x+.54
        low,high = z,z+1.28
        def fitting(name, x0,x1,z0,z1, lift, thickness, mat):
            return roof_strip(name,x0,x1,z0,z1,roof_y(z0)+lift,roof_y(z1)+lift,thickness,mat,solar)
        fitting("PV aluminum frame",left,right,low,high,.265,.052,"metal")
        fitting("Photovoltaic cells",left+.032,right-.032,low+.032,high-.032,.318,.012,"panel")
        for i in range(1,7):
            at = low+i*1.28/7
            fitting("Conductive stripes",left+.042,right-.042,at,at+.009,.331,.004,"panel_line")
        for i in range(1,6):
            at = left+i*1.08/6
            fitting("Photovoltaic cell seam",at,at+.010,low+.035,high-.035,.331,.004,"panel_line")

# 生活控制面板的正面朝向可通行区域。
for label,x,z in [("LivingPanel",-1.65,.795),("PrimaryPanel",-2.66,-.786),("StudyPanel",.46,-.786),
                  ("GaragePanel",10.34,3.89),("BathPanel",3.47,-.795)]:
    box(label,(x,1.31,z),(.19,.26,.04),"trim",bevel=.014)
    box("Panel indicator",(x,1.32,z+(.024 if z>0 else -.024)),(.13,.105,.014),"pale")
box("Panel stand",(-1.73,.83,.73),(.36,1.34,.08),"wood",bevel=.025)
box("AirPanel",(-1.78,1.31,.673),(.18,.24,.045),"white",bevel=.01)
box("AC",(.10,2.49,3.91),(1.10,.26,.22),"white",bevel=.035)
box("BasinTap",(3.97,1.17,-2.64),(.044,.32,.04),"metal")
box("BasinSpout",(3.86,1.32,-2.64),(.25,.04,.04),"metal")
box("RainShower",(2.33,2.29,-3.57),(.33,.04,.4),"metal")
box("ShowerFeed",(2.33,1.69,-3.85),(.04,1.24,.04),"metal")
flush_boxes()
(MODELS / "collisions.json").write_text(json.dumps(blockers, separators=(",",":"))+"\n")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE / "DwellWell.blend"))
# 保存编辑工程后才合并重复装饰。按父节点和材质分组，使光伏设备仍可整体拾取。
repeated={"Standing seam","Conductive stripes","Photovoltaic cell seam","Tree crown","Leaf",
          "Planting foliage","Front planting","Flower spike","Photovoltaic cells","PV aluminum frame"}
parts=defaultdict(list)  # 每个组合键维护独立的网格列表。
for obj in bpy.context.scene.objects:
    if obj.type=="MESH" and obj.name.split(".")[0] in repeated:  # 忽略 Blender 自动追加的数字后缀。
        parts[(obj.parent,obj.active_material)].append(obj)  # 归入同一局部坐标系和材质。
for objects in parts.values():  # 逐组烘焙局部变换，保留材质与法线。
    if len(objects)<2:continue
    bpy.ops.object.select_all(action="DESELECT")  # 清除本轮以外的选择。
    for obj in objects:obj.select_set(True)  # 选择组内网格。
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.object.join()  # 合并到组内首个对象。
bpy.ops.export_scene.gltf(filepath=str(MODELS / "dwellwell.glb"), export_format="GLB",
                          export_cameras=False, export_lights=False, export_animations=False, export_apply=True)
