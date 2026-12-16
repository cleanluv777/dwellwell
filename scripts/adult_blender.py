"""原创成年住户。放样剖面按毫米描述，导出为米，面向 Web 世界 +Z。"""
import sys, math
from pathlib import Path
import bpy
from mathutils import Euler

ROOT = Path(__file__).resolve().parents[1]  # 解析本脚本的绝对位置，向上两层得到工程目录。
sys.path.insert(0, str(ROOT / 'scripts'))  # 优先查找同目录放样模块。
bpy.ops.wm.read_factory_settings(use_empty=True)  # 清空后台进程的默认场景。
from loft import Part, angles, materials

scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.render.fps = 24
for name, rgb in dict(Jade='579381', Pine='275d53', Ink='34445b', Mist='93adc3', Milk='f9eed8',
                      Sole2='c7bda5', Sea='157c88', Coral='ef825b', Hair='302625', Locks='46322b',
                      Face='e6ab82', Ear='cf896a', Iris='2b2326').items():  # 遍历衣物与皮肤的 sRGB 色表。
    mat = materials[name] = bpy.data.materials.new(name)  # 以色名创建共享材质。
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    # int 将三对十六进制通道读成整数，再将 sRGB 转为线性亮度。
    bsdf.inputs['Base Color'].default_value = tuple(((int(rgb[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4))+(1,)
    bsdf.inputs['Roughness'].default_value = .84

arm = bpy.data.armatures.new('AdultRig')  # 新建米制骨架数据。
rig = bpy.data.objects.new('ResidentRig',arm)  # 用骨架数据生成场景对象。
bpy.context.collection.objects.link(rig)  # 加入当前集合。
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')  # 切到骨架编辑模式。
def bone(name,parent,a,b):
    joint = arm.edit_bones.new(name)  # 按节点名添加骨骼，头部即关节旋转中心。
    for prop,(x,f,h) in [('head',a),('tail',b)]:
        setattr(joint,prop,(x/1000,-f/1000,h/1000))  # 将前向 f 转为 Blender 的负 Y 并写入端点。
    if parent:
        joint.parent = arm.edit_bones[parent]

bone('Root',None,(0,0,0),(0,0,100))
prev='Root'
for name,a,b in [('Hips',900,1000),('Spine',1000,1170),('Chest',1170,1390),('Neck',1390,1490),('Head',1490,1690)]:
    bone(name,prev,(0,0,a),(0,0,b))
    prev=name
bone('Gaze','Head',(0,104,1590),(0,149,1590))
bone('Capsule','Root',(0,0,860),(0,0,960))
sides=[('Right',-1),('Left',1)]
for side,s in sides:
    for chain,parent in [([('Shoulder',64,0,1360),('UpperArm',194,0,1360),('ForeArm',226,0,1060),
                           ('Hand',234,0,804),('Fingers',234,0,726),('Grip',234,0,690)],'Chest'),
                         ([('UpperLeg',92,0,900),('LowerLeg',100,8,480),('Foot',100,0,96),
                           ('Toe',100,128,32),('Sole',100,157,0)],'Hips')]:
        for i,(n,x,f,h) in enumerate(chain):  # 获取段序号以便寻找下一关节。
            u,v,w=chain[i+1][1:] if i+1<len(chain) else (x,f+18,h)
            bone(side+n,parent,(s*x,f,h),(s*u,v,w))
            parent=side+n
    bone(side+'Thumb',side+'Hand',(s*225,28,757),(s*207,53,708))
bpy.ops.object.mode_set(mode='OBJECT')  # 提交层次并允许蒙皮。

class Skin(Part):
    def __init__(self,name):
        super().__init__(name)
        self.zones=[]
    def bind(self,*chain):
        # 各分段由上到下记录骨名和关节上、下混合区间。
        self.zones.append((len(self.vertices),chain))  # 记录这组顶点的起始索引。
    def skin(self):
        obj=self.finish()
        obj.parent=rig
        obj.modifiers.new('Skin','ARMATURE').object=rig  # 给此衣物添加骨架变形器，绑定共用骨架。
        groups={b.name:obj.vertex_groups.new(name=b.name) for b in arm.bones}  # 以骨名建立权重组。
        for i,(start,chain) in enumerate(self.zones):  # 依次读取每个身体分区。
            end=self.zones[i+1][0] if i+1<len(self.zones) else len(self.vertices)
            for j in range(start,end):  # 只遍历当前分区的顶点。
                z=self.vertices[j][2]*1000
                current=chain[0]
                for nxt,hi,lo in chain[1:]:
                    if z>=hi: break
                    if z>lo:
                        w=(hi-z)/(hi-lo)
                        groups[nxt].add([j],w,'REPLACE')  # 关节远端按高度分配权重 w。
                        groups[current].add([j],1-w,'REPLACE')  # 近端分配补权，保证总和为 1。
                        break
                    current=nxt
                else:
                    groups[current].add([j],1,'REPLACE')  # 末段独立支配本顶点。
                    continue
                if z>=hi:
                    groups[current].add([j],1,'REPLACE')  # 位于混合区之上时只受近端控制。
        return obj

p=Skin('Body')
p.bind('Head')
p.rings([(1477,0,49,31,37),(1491,0,28,57,66),(1529,0,15,78,86),(1567,0,8,88,94),
         (1600,0,4,87,94),(1649,0,0,88,94),(1688,0,0,71,73),(1700,0,0,40,48)],'Face',18,True)
p.rings([(1552,0,98,12,11),(1562,0,106,11,12),(1594,0,93,7,6)],'Face',7)
p.tube([(-22,94,1531,1,2),(0,101,1529,2,3),(22,94,1532,1,2)],'Lip',6)
for side,s in sides:
    p.oval((s*86,1,1564),(13,16,27),'Ear')
    p.oval((s*34,94,1586),(7,5,8),'Iris')
    p.oval((s*33,99,1589),(2,1,2),'Milk',6,3)
    p.tube([(s*14,98,1606,2,2),(s*40,91,1610,5,5),(s*58,78,1605,2,2)],'Hair',6)
# 不对称发际线和侧分刘海；角度从正脸开始，绕后脑闭合。
theta=angles(16)
line=[1640,1649,1630,1616,1575,1559,1532,1526,1520,1526,1532,1559,1576,1613,1634,1641]
rows=[[(95*math.sin(t),106*math.cos(t)-3,h) for t,h in zip(theta,line)]]  # 正余弦将椭圆半径投到左右和前后。
for h,x,r,d in [(1652,0,100,109),(1690,-7,86,89),(1715,-14,53,58),(1722,-20,23,26)]:
    rows.append([(x+r*math.sin(t),d*math.cos(t),h+6*math.sin(t)) for t in theta])  # 逐圈向发顶收束。
p.loft(rows,'Hair',True)
for i in range(5):  # 分束塑造短发侧分。
    x=42-i*23
    p.tube([(x+18,51,1697,14,13),(x,85,1679,24,19),(x-12,98-abs(x)*.35,1640-i*4,16,11),
            (x-22,92-abs(x)*.32,1625-i*5,2,2)],'Locks' if i%2 else 'Hair',7,True)
p.bind('Neck',('Chest',1430,1370))
p.rings([(1350,0,0,66,61),(1440,0,0,55,55),(1520,0,6,53,58)],'Face')
for side,s in sides:
    x=234*s
    p.bind(side+'UpperArm',(side+'ForeArm',1120,1005),(side+'Hand',845,777),(side+'Fingers',743,709))
    p.rings([(1280,205*s,0,53,53),(1130,221*s,0,44,44),(1060,226*s,0,41,41),(1010,227*s,0,45,49),
             (945,230*s,0,41,44),(835,x,0,27,31),(798,x,0,25,29),(750,x,0,21,43),(716,x,0,15,38)],'Face',12)
    for k,l in enumerate([62,74,79,68]):  # 四指分长短。
        f=k*19-29
        p.tube([(x,f,731,10,10),(x-5*s,f,688,9,9),(x-16*s,f,720-l,7,7)],'Face',7)
    p.bind(side+'Thumb')
    p.tube([(x,27,777,14,13),(x-10*s,44,745,13,11),(x-28*s,54,708,9,8)],'Face')
p.skin()

for outfit,shirt,trim,pants in [('Daily','Jade','Pine','Ink'),('Night','Mist','Milk','Mist'),('Swimwear','Sea','Coral','Ink')]:
    p=Skin(outfit)
    p.bind('Chest',('Spine',1220,1100),('Hips',1050,955))
    p.rings([(904,0,0,181,126),(943,0,0,181,129),(1000,0,3,161,112),(1080,0,0,153,109),
             (1190,0,7,175,120),(1278,0,7,197,126),(1347,0,0,210,101),(1384,0,0,174,85),
             (1414,0,0,76,69)],shirt,16,True)
    p.rings([(1396,0,0,137,85),(1418,0,0,80,73),(1426,0,0,70,69)],trim,16)
    p.rings([(900,0,0,182,129),(925,0,0,185,132)],trim,16)
    p.tube([(56,123,1264,4,4),(92,111,1264,4,4)],'Milk',6)
    p.bind('Hips')
    p.rings([(808,0,0,158,93),(850,0,0,180,121),(941,0,0,171,110)],pants,14)
    for side,s in sides:
        p.bind('Chest',(side+'UpperArm',1412,1340))
        p.rings([(1155,221*s,0,61,64),(1264,210*s,0,68,74),(1348,195*s,0,69,78),
                 (1382,181*s,0,59,61),(1395,169*s,0,33,46)],shirt,12,True)
        p.rings([(1150,222*s,0,62,65),(1174,220*s,0,64,68)],trim)
        p.bind('Hips',(side+'UpperLeg',957,838),(side+'LowerLeg',545,420),(side+'Foot',146,57))
        x=s*100
        lower='Face' if outfit=='Swimwear' else pants
        p.rings([(78,x,0,49,54),(128,x,0,54,58),(233,x,-6,56,66),(351,x,-11,65,76),
                 (432,x,1,59,64),(476,x,7,63,71),(514,x,8,65,73),(630,x,0,71,78)],lower,12,True)
        p.rings([(568,x,0,76,87),(605,x,0,78,88),(732,96*s,0,86,101),(830,90*s,0,93,119),
                 (895,89*s,0,91,111),(933,83*s,0,78,91)],pants,12,True)
        if outfit!='Swimwear':
            p.rings([(94,x,0,57,62),(131,x,0,57,63)],trim)
        p.bind(side+'Foot')
        shoe='Face' if outfit=='Swimwear' else 'Milk'
        p.rings([(0,x,53,57,134),(14,x,53,60,136),(26,x,53,60,136)],'Sole2' if shoe=='Milk' else shoe,14)
        p.rings([(24,x,53,60,135),(50,x,52,59,132),(69,x,26,55,108),(108,x,-3,49,69)],shoe,14)
        if shoe=='Milk':
            for f in (65,85,105):
                p.tube([(x-38,f,93-f*.24,4,4),(x,f,104-f*.29,4,4),(x+38,f,93-f*.24,4,4)],trim,6)
    p.skin()
# 关节角以 Blender 世界 X 为屈伸轴，Y 为侧展轴，Z 为转身轴。
def key(name,x=0,y=0,z=0):
    b=rig.pose.bones[name]
    q=b.bone.matrix_local.to_quaternion()  # 读取静止骨骼的世界基底。
    # 用逆基底左乘、原基底右乘，将世界欧拉角转换到该骨骼自身坐标系。
    b.rotation_quaternion=q.inverted() @ Euler((x,y,z),'XYZ').to_quaternion() @ q
    b.keyframe_insert('rotation_quaternion',frame=frame)  # 在当前帧记录局部四元数。

rig.animation_data_create()  # 为整套服装创建共用动作容器。
for clip,frames in dict(Idle=72,IdleLook=72,Walk=24,Run=16,TurnLeft=16,TurnRight=16,
                        SitDown=24,SitIdle=48,StandUp=24,LeanBack=48,ReadBook=48,WatchTV=48,
                        UseComputer=16,Eat=48,LieDown=36,Sleep=72,WakeUp=36,Reach=24,PressButton=24,
                        PickUp=32,PutDown=32,WashHands=16,Cook=32,CarryPlate=24,FillCan=40,
                        WaterPlants=32,Shower=48,ReactAlarm=24,EnterPool=24,SwimIdle=48,Swim=32,ExitPool=24).items():
    action=bpy.data.actions.new(clip)  # 每个动作独占一个可编辑的 Action。
    action.use_fake_user=True
    rig.animation_data.action=action
    for i in range(9):  # 一个周期取八个等距区间，首尾相接。
        t=i/8
        frame=1+round(frames*t)  # 帧率 24，时间归一化后取最近帧。
        a=t*2*math.pi
        wave,cycle=math.sin(a),math.cos(a)  # 两个相差四分之一周期的谐波。
        pulse=math.sin(math.pi*t)**2  # 单次触碰从静止启动并在末端收回。
        run=clip=='Run'
        step=clip in ('Walk','Run','EnterPool','ExitPool','TurnLeft','TurnRight')
        sit=float(clip in ('SitIdle','LeanBack','UseComputer','WatchTV','Eat','ReadBook','LieDown','WakeUp'))
        if clip in ('StandUp','SitDown'): sit=t if clip=='SitDown' else 1-t
        lie=1 if clip=='Sleep' else (t if clip=='LieDown' else 1-t if clip=='WakeUp' else 0)
        swim=clip=='Swim'
        lean=.17 if run else -.14 if clip in ('LeanBack','WatchTV') else .01*wave
        if clip in ('SitDown','StandUp'): lean=.46*pulse
        if clip in ('PickUp','PutDown'): lean=.76*pulse
        if clip in ('WashHands','WaterPlants','FillCan','Cook','UseComputer'): lean=.18
        if clip=='ReactAlarm': lean=-.24*pulse
        key('Hips',-lie*1.571+(1.29+.13*wave if swim else 0),.025*wave if step else 0,.065*wave if step else 0)
        hips=rig.pose.bones['Hips']
        hips.location.y=-(.032 if run else .019)*wave**2 if step else 0
        hips.keyframe_insert('location',frame=frame)  # 局部 Y 沿骨盆向上，步态下沉量以米计。
        key('Spine',lean*.65)
        key('Chest',lean*.35+.012*wave,0,-.13*wave if step else 0)
        key('Head',-.91-.20*wave if swim else .24 if clip in ('Eat','ReadBook','Cook') else .025*cycle,
            0,.66*wave if clip=='IdleLook' else .12*pulse if clip=='WakeUp' else 0)
        for side,s in sides:
            swing=wave*s
            leg=-1.49*sit*(1-lie)
            knee=1.49*sit*(1-lie)
            shoulder,elbow,spread=.04,-.16,.055
            if step:
                stride=.20 if clip.startswith('Turn') else .62 if run else .41
                leg=stride*swing-(.22 if run else .08)
                knee=.14+(.99 if run else .62)*max(0,cycle*s)**2
                shoulder=-swing*(.57 if run else .35)+(.38 if run else .1)
                elbow=-1.28 if run else -.28+.14*swing
            elif swim:
                leg=-.65*max(0,wave)
                knee=1.28*max(0,wave)
                shoulder=-1.6+1.42*cycle
                spread=1.18*(1-cycle**2)
                elbow=-.7*max(0,wave)
            elif clip=='SwimIdle':
                spread=1.08+.2*wave
                shoulder,elbow,leg,knee=-.3,-.7,-.72+.25*swing,1.14-.25*swing
            elif clip in ('ReadBook','UseComputer','Eat','CarryPlate','WashHands','Cook','FillCan','WaterPlants'):
                shoulder,elbow=-.47,-1.03
                if clip=='Eat' and s<0: elbow-=.87*wave
                if clip=='WashHands': shoulder+=.14*swing
                if clip=='Cook': shoulder+=.24*swing
            elif clip in ('PressButton','Reach','PickUp','PutDown') and s<0:
                shoulder-=1.42*pulse
                elbow-=.45*pulse
            elif clip in ('Shower','ReactAlarm'):
                shoulder,elbow,spread=-1.66+.34*swing,-1.39,.42
            elif sit: shoulder,elbow=-.28*(1-lie),-.71*(1-lie)
            key(side+'UpperArm',shoulder,-s*spread)
            key(side+'ForeArm',elbow)
            key(side+'UpperLeg',leg,-s*(.29 if swim else .03*sit))
            key(side+'LowerLeg',knee)
            key(side+'Foot',-(leg+knee)*(.64 if step else 1))
    rig.animation_data.action=None
    track=rig.animation_data.nla_tracks.new()  # 新轨道单独导出此动作，保留规范片段名。
    track.name=clip
    track.strips.new(clip,1,action)  # 用同名动作从第 1 帧生成非线性片段。
    track.mute=True
scene.frame_set(1)  # 保存静止姿势。
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/Adult.blend'))  # 保存可编辑工程到 assets。
# GLB 内嵌全部蒙皮及以 NLA 轨道分组的动画，强制逐帧采样。
bpy.ops.export_scene.gltf(filepath=str(ROOT/'public/models/adult.glb'),export_format='GLB',
                          export_animation_mode='NLA_TRACKS',export_force_sampling=True)
