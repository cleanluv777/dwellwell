"""Shared millimetre mesh profiles for DwellWell."""
import bpy, bmesh, math
from mathutils import Vector

palette = {
    'Skin': 'e2a477', 'Cheek': 'da9166', 'Lip': '8b503c', 'Eye': '372d27',
    'Silver': 'c6c6c5', 'Pewter': '929394', 'Brow': '777571',
    'Knit': '818950', 'Rib': '6b7342', 'Collar': 'f6f0dd',
    'Twill': '3b4350', 'Hem': '343a44', 'Suede': '805e49', 'Sole': '513c33',
}
materials = {}
for name, hexcode in palette.items():
    mat = bpy.data.materials.new(name)
    rgb = [int(hexcode[i:i+2], 16) / 255 for i in (0, 2, 4)]
    mat.diffuse_color = (*[((c + .055) / 1.055)**2.4 for c in rgb], 1)
    if not mat.use_nodes:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = mat.diffuse_color
    bsdf.inputs['Roughness'].default_value = .84
    materials[name] = mat


class Part:
    def __init__(self, name):
        self.name = name
        self.vertices, self.faces, self.tints = [], [], []

    def solid(self, points, faces, tint):
        start = len(self.vertices)
        # x across shoulders, f forward, h above floor.
        self.vertices.extend((x/1000, -f/1000, h/1000) for x, f, h in points)
        for i, face in enumerate(faces):
            self.faces.append([start + j for j in face])
            self.tints.append(tint if isinstance(tint, str) else tint[i])

    def loft(self, rows, tint, facets=False):
        n = len(rows[0])
        end = (len(rows)-1) * n
        faces = [list(range(n)), list(range(end, end+n))]
        for k in range(len(rows)-1):
            for j in range(n):
                a, b = k*n + j, k*n + (j+1) % n
                if facets:
                    if (k+j) % 2:
                        a, b = b, a
                    faces.extend([(a, b, a+n), (b, b+n, a+n)])
                else:
                    faces.append((a, b, b+n, a+n))
        self.solid([p for row in rows for p in row], faces, tint)

    def rings(self, specs, tint, n=12, facets=False, phase=0):
        # Each horizontal section is (height, center x, center f, x radius, f radius).
        self.loft([[(x + rx*math.sin(a), f + rf*math.cos(a), h)
                    for a in angles(n, phase)] for h,x,f,rx,rf in specs], tint, facets)

    def oval(self, at, radii, tint, n=8, bands=5):
        x,f,h = at
        w,d,r = radii
        self.rings([(h+r*math.sin(a), x, f, w*math.cos(a), d*math.cos(a))
                    for a in [math.pi*(.96*i/bands-.48) for i in range(bands+1)]], tint, n)

    def tube(self, specs, tint, n=9, facets=False):
        # Swept ellipses perpendicular to the sleeve or finger axis.
        rows = []
        centers = [Vector(spec[:3]) for spec in specs]
        for i, center in enumerate(centers):
            axis = (centers[min(i+1,len(specs)-1)] - centers[max(0,i-1)]).normalized()
            u = Vector((1,0,0)) if abs(axis.x) < .9 else Vector((0,1,0))
            v = axis.cross(u).normalized()
            u = v.cross(axis)
            w, d = specs[i][3:]
            rows.append([center + u*w*math.cos(a) + v*d*math.sin(a) for a in angles(n)])
        self.loft(rows, tint, facets)

    def finish(self):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.vertices, [], self.faces)
        names = list(dict.fromkeys(self.tints))
        for name in names:
            mesh.materials.append(materials[name])
        for face, tint in zip(mesh.polygons, self.tints):
            face.material_index = names.index(tint)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bmesh.ops.triangulate(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.select_set(True)
        return obj


def angles(n, phase=0):
    return [2 * math.pi * (i+phase) / n for i in range(n)]
