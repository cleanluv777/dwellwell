"""生活道具。原点为握持点或桌面接触点，轴向同成年住户。"""
from pathlib import Path
import sys, bpy
ROOT=Path(__file__).resolve().parents[1]  # 从脚本文件推算项目根目录。
sys.path.insert(0,str(ROOT/'scripts'))  # 加载本项目放样工具。
bpy.ops.wm.read_factory_settings(use_empty=True)  # 后台新建空场景。
from loft import Part

def block(p,x,f,h,w,d,t,color):
    p.loft([[(x+i*w/2,f+j*d/2,z) for i,j in [(-1,-1),(1,-1),(1,1),(-1,1)]] for z in [h,h+t]],color)

p=Part('Can')
p.rings([(-265,0,0,96,108),(-251,0,0,107,121),(-83,0,0,100,114),(-72,0,0,92,103)],'Knit',16)
p.rings([(-91,0,0,103,117),(-78,0,0,103,117)],'Collar',16)
p.tube([(0,-98,-103,14,14),(0,-78,-8,15,15),(0,0,0,14,14),(0,76,-8,15,15),(0,100,-94,15,15)],'Rib')
p.tube([(0,80,-220,34,32),(0,166,-174,24,23),(0,320,-56,14,14),(0,348,-36,36,36)],'Knit')
p.finish()
p=Part('Book')
for s in [-1,1]:
    block(p,s*75,0,-19,150,198,5,'Twill')
    block(p,s*74,0,-14,144,188,14,'Collar')
    for i in range(8):  # 八行深色印刷纹理。
        block(p,s*74,i*16-62,0,102,3,1,'Pewter')
p.finish()
p=Part('Page')
block(p,70,0,2,140,184,1,'Collar')
p.finish()
p=Part('Remote')
block(p,0,0,0,43,144,18,'Twill')
for i in range(5):  # 五个独立按键。
    block(p,0,i*21-37,18,21,10,3,'Cheek' if i==4 else 'Collar')
p.finish()
p=Part('Pan')
p.rings([(0,0,0,107,107),(58,0,0,148,148),(66,0,0,148,148)],'Hem',20)
block(p,0,-183,39,44,216,26,'Suede')
p.finish()
p=Part('Plate')
p.rings([(0,0,0,103,103),(20,0,0,142,142),(28,0,0,143,143)],'Collar',20)
p.finish()
p=Part('Food')
for i in range(11):  # 用不同颜色与位置组合一盘蔬菜。
    p.oval(((i%4-1.5)*39,(i//4-1)*44,24+i%3*7),(30,29,26),['Cheek','Knit','Skin'][i%3])
p.finish()
for name,length in [('Spatula',270),('Spoon',127)]:
    p=Part(name)
    block(p,0,length/2,0,15,length+58,13,'Suede')
    p.oval((0,length,0),(44 if length>200 else 21,46,9),'Pewter')
    p.finish()
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/LifeProps.blend'))  # 保存道具源文件。
bpy.ops.export_scene.gltf(filepath=str(ROOT/'public/models/life-props.glb'),export_format='GLB',export_animations=False)  # 输出本地静态二进制道具包。
