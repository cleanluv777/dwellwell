"""DwellWell original low-poly resident. Author in mm, in the button-contact pose.

Each FBX part shares the floor origin. The web scene animates the shoulder,
elbow and neck around the pivots described below. No third-party meshes needed.
"""
import math
from pathlib import Path

import bpy
from mathutils import Vector
import bmesh

ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
import sys
sys.path.insert(0, str(ROOT / "scripts"))  # 让后台 Blender 从项目脚本目录加载共用放样工具。
from loft import Part, angles, materials

body = Part('ResidentBody')
head = Part('ResidentHead')
upper = Part('RightSleeve')
lower = Part('RightForearm')

# Slightly staggered stance, pleated trouser legs and separate slipper soles.
for side in (-1, 1):
    x = side*105
    f = -side*43
    shape = [(0,185),(43,176),(62,143),(61,73),(49,-48),(36,-76),
             (0,-84),(-36,-76),(-49,-48),(-61,73),(-62,143),(-43,176)]
    def shoe(rings, tint):
        body.loft([[(x+dx*scale+side*df*.085, f+df*scale, h+pitch*df)
                    for dx,df in shape] for h,scale,pitch in rings],tint)
    shoe([(0,.94,0),(7,1.02,0),(22,1.02,0)],'Sole')
    shoe([(21,1,0),(53,.99,-.055),(83,.89,-.16),(115,.52,-.23)],'Suede')
    body.rings([(80,x,f,64,68),(110,x,f,71,74),(152,x,f-10,67,68),
                (345,x,f*.62-10,76,88),(437,x,f*.62+8,78,86),(472,x,f*.6+9,73,83),
                (504,x,f*.55+20,78,92),(531,x,f*.47+14,76,86),
                (688,side*92,7,88,106),(820,side*84,2,96,118),
                (894,side*80,4,81,101)],'Twill',10,True,.5)
    body.rings([(86,x,f,66,70),(108,x,f,72,76),(116,x,f,71,74)],'Hem',10,phase=.5)
body.rings([(759,0,2,124,94),(811,0,-3,174,128),(912,0,0,156,110)],'Twill')
body.rings([(858,0,3,196,145),(887,0,4,196,145),(933,0,5,186,140)],'Rib',14)
body.rings([(911,0,6,180,137),(943,0,8,198,155),(976,0,3,190,150),
            (1016,0,13,197,158),(1154,0,21,185,147),(1264,0,34,198,147),
            (1318,0,35,194,128),(1350,0,42,170,112),(1377,0,46,100,91)],
           'Knit',14,True)
body.rings([(1359,0,43,112,99),(1379,0,45,106,98),(1387,0,48,99,93)],'Rib')
body.rings([(1358,0,48,67,72),(1450,0,63,61,65)],'Skin')
body.rings([(1375,0,47,92,86),(1405,0,54,83,78),(1416,0,57,77,73)],'Collar')
for side in (-1,1):
    # Folded shirt collar above the ribbed neckline.
    body.loft([[(side*x,f+offset,h) for x,f,h in
                [(4,134,1396),(62,101,1409),(96,142,1340),(52,145,1353)]]
               for offset in (0,7)],'Collar')

# Relaxed left sleeve, cuff, palm and separated fingers.
body.tube([(150,35,1322,49,57),(184,35,1296,80,91),(206,23,1242,78,87),
           (225,13,1105,70,73),(236,12,1041,77,76),(232,19,998,67,70),
           (232,21,956,71,74),(232,46,842,61,60),(234,52,807,56,55)],'Knit',10,True)
body.tube([(234,50,830,55,52),(235,58,783,47,47)],'Rib',10)
body.tube([(234,56,795,32,37),(235,66,733,32,47),(231,69,692,25,40)],'Skin')
for i, length in enumerate([51,67,71,63]):
    f = 39+i*20
    body.tube([(231,f,706,16,11),(230,f,680,13,10),(222,f+4,702-length,10,8),
               (218,f+4,696-length,6,6)],'Skin',6)
body.tube([(241,94,751,20,18),(242,118,713,15,13),(231,120,687,10,10)],'Skin',7)

# Pivots (x, f, h): shoulder (-190,40,1300), elbow (-218,165,1020).
upper.tube([(-151,33,1323,50,53),(-184,40,1298,80,91),(-201,62,1248,82,88),
            (-214,111,1124,74,77),(-216,129,1083,79,79),(-218,157,1036,68,71),
            (-218,167,1007,66,62),(-218,182,977,53,37)],'Knit',10,True)
upper.oval((-218,165,1020),(71,70,69),'Knit',10,6)
lower.tube([(-218,146,1021,61,64),(-217,199,1014,77,76),(-209,239,1016,70,68),
            (-203,271,1012,72,74),(-190,340,1019,59,62),(-182,378,1021,63,60),
            (-176,405,1024,49,51)],'Knit',10,True)
lower.tube([(-180,388,1022,51,52),(-173,435,1025,43,42)],'Rib',10)
lower.tube([(-175,426,1025,30,26),(-164,476,1021,35,39),(-162,512,1020,30,40),
            (-162,524,1019,22,32)],'Skin',9)
# Index fingertip at (-160,600,1039), three fingers curl below it.
lower.tube([(-163,498,1041,17,15),(-160,543,1040,14,12),(-160,586,1039,11,10),
            (-160,596,1039,9,9),(-160,600,1039,5,5)],'Skin',8)
for i in range(3):
    h = 1020-i*17
    f = 543-i*6
    lower.tube([(-166,501,h,18,12),(-165,f,h-4,14,10),(-151,f+6,h-12,11,10),
                (-139,f-10,h-15,10,8)],'Skin',7)
lower.tube([(-143,464,1033,19,19),(-124,482,1039,17,15),(-121,513,1029,13,12),
            (-128,527,1023,10,10)],'Skin',8)

# Faceted chin, cheeks, temples and ears. The head tilts around the neck in Three.js.
head.rings([(1401,0,106,35,48),(1412,0,105,57,68),(1441,0,91,82,91),
            (1480,0,87,98,104),(1514,0,87,105,108),(1551,0,85,104,106),
            (1594,0,81,102,102),(1632,0,76,76,77),(1645,0,76,50,45)],
           'Skin',16,True)
for sign in (-1,1):
    head.oval((sign*103,79,1494),(18,23,33),'Skin',8)
    head.oval((sign*113,89,1495),(8,12,19),'Cheek',7)
    head.oval((sign*45,184,1515),(9,7,14),'Eye',9,6)
    head.oval((sign*45-2,190,1520),(2,2,2),'Collar',6,4)
    head.tube([(sign*20,193,1541,5,4),(sign*41,188,1547,6,6),
               (sign*60,177,1546,6,5),(sign*74,161,1538,3,3)],'Brow',6)
    head.tube([(sign*60,172,1502,1.5,1.5),(sign*74,160,1505,1,1)],'Cheek',5)
head.rings([(1471,0,192,13,9),(1479,0,195,20,20),(1488,0,200,17,21),
            (1521,0,189,8,7)],'Skin',7)
head.tube([(-33,178,1456,1.4,1.5),(-21,183,1450,2,2),(0,185,1448,2,2),
           (21,183,1450,2,2),(33,178,1456,1.4,1.5)],'Lip',6)

# Scalloped hairline rises above the brow, with silver sideburns and a left part.
hairline = [1593,1585,1561,1528,1525,1478,1461,1456,1455,1455,1461,1478,1525,1532,1572,1605]
rows = [[((112 if h>1500 else 91)*math.sin(a),76+(121 if h>1500 else 98)*math.cos(a),h) for a,h in zip(angles(16),hairline)]]
for h,x,f,w,d,tilt in [(1599,0,68,116,124,-7),(1646,6,73,85,96,10),(1667,15,84,41,50,3)]:
    rows.append([(x+w*math.sin(a),f+d*math.cos(a),h+tilt*math.sin(a)) for a in angles(16)])
head.loft(rows,'Silver',True)
for side in (-1,1):
    head.tube([(side*92,129,1574,17,22),(side*103,115,1540,11,20),
               (side*102,108,1502,6,10)],'Pewter',7)
head.tube([(-50,157,1615,15,15),(-9,173,1619,30,28),(39,169,1613,34,33),
           (76,149,1592,27,25),(95,121,1561,11,14)],'Silver',7,True)
head.tube([(-41,158,1611,14,15),(-73,151,1593,25,22),(-101,116,1554,11,14)],'Silver',7,True)

for part in (body, head, upper, lower):
    obj = part.finish()
    if part is body:
        bpy.context.view_layer.objects.active = obj
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.export_scene.fbx(filepath=str(ROOT/'public'/'models'/'resident.fbx'), use_selection=True,
                         object_types={'MESH'}, add_leaf_bones=False, bake_anim=False)
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets'/'Resident.blend'))
