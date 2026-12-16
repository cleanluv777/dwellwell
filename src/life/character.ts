import { Bone, AnimationMixer, Group, LoopOnce, Mesh, Object3D, Quaternion, Vector3, type AnimationAction } from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clamp } from './navigation'

export type Outfit='Daily'|'Night'|'Swimwear'
export const vec=(x=0,y=0,z=0)=>new Vector3(x,y,z) // 以米为单位创建三轴向量。
export const node=(root:Object3D,name:string)=>{
  const child=root.getObjectByName(name) // 在指定子树按名称找唯一挂点。
  if(!child)throw new Error('模型缺少 '+name) // 反馈具体资产错误。
  return child
}
export async function loadActor(){
  const loader=new GLTFLoader() // 使用项目已有 glTF 解码器。
  const load=(id:string)=>loader.loadAsync(import.meta.env.BASE_URL+'models/'+id+'.glb') // 读取同源模型。
  const [actor,props]=await Promise.all([load('adult'),load('life-props')]) // 同时等待人物与道具。
  return new Actor(actor,props.scene)
}

// 两段式 IK。A、B、C 是根、肘膝和末端，pole 指向允许的屈曲侧。
const a=vec(),b=vec(),c=vec(),axis=vec(),bend=vec(),joint=vec(),from=vec(),to=vec()
const parent=new Quaternion(),delta=new Quaternion(),local=new Quaternion() // 缓存父节点、旋转差和待插值的局部旋转。
function aim(bone:Object3D,p:Vector3,q:Vector3,target:Vector3,w:number){
  from.subVectors(q,p).normalize();to.subVectors(target,p).normalize() // 将原方向和目标方向转为单位向量。
  bone.parent!.getWorldQuaternion(parent) // 获取父空间到世界的旋转。
  delta.setFromUnitVectors(from,to) // 求两方向之间的最短弧旋转。
  local.copy(parent).invert().multiply(delta).multiply(parent).multiply(bone.quaternion) // 以父旋转共轭把世界修正变换回局部。
  bone.quaternion.slerp(local,w) // 按动作权重做球面插值。
}
function solve(upper:Object3D,lower:Object3D,end:Object3D,target:Vector3,pole:Vector3,w:number){
  upper.getWorldPosition(a);lower.getWorldPosition(b);end.getWorldPosition(c) // 读取三个关节当前世界位置。
  const u=a.distanceTo(b),v=b.distanceTo(c) // 读取实际两段长度。
  axis.subVectors(target,a) // 根指向目标。
  const d=clamp(axis.length(),Math.abs(u-v)+.02,u+v-.001) // 避免完全折叠或过伸。
  axis.normalize() // 单位目标方向。
  const x=(u*u+d*d-v*v)/(2*d) // 由余弦定理得近端骨沿目标方向的投影。
  bend.copy(pole).addScaledVector(axis,-pole.dot(axis)).normalize() // 移除平行分量，只保留弯曲平面内的法向。
  joint.copy(a).addScaledVector(axis,x).addScaledVector(bend,Math.sqrt(u*u-x*x)) // 用勾股定理恢复关节高度。
  aim(upper,a,b,joint,w)
  lower.getWorldPosition(b);end.getWorldPosition(c) // 上段转动后重新读取末端。
  aim(lower,b,c,target,w)
}

export class Actor {
  root=new Group() // 人物与道具的共同世界参考系。
  mixer:AnimationMixer
  actions:Record<string,AnimationAction>={}
  current=''
  model:Group
  props:Group
  bones:Record<string,Object3D>={}
  private pose:{bone:Bone,rotation:Quaternion}[]=[]
  private target=vec()
  private pole=vec()
  constructor(asset:GLTF,props:Group){
    this.model=asset.scene
    this.props=props
    this.root.add(this.model,props) // 共用脚底世界坐标和朝向。
    this.root.traverse(n=>{ // 收集骨骼、打开阴影并禁用变形网格静态包围球裁剪。
      if(n instanceof Mesh){n.castShadow=n.receiveShadow=true;n.frustumCulled=false}
      if(n instanceof Bone)this.pose.push({bone:n,rotation:n.quaternion.clone()}) // 缓存未叠加 IK 的原始关节旋转。
      this.bones[n.name]=n
    })
    this.mixer=new AnimationMixer(this.model) // 仅让动画控制蒙皮。
    for(const clip of asset.animations)this.actions[clip.name]=this.mixer.clipAction(clip) // 每个动作只创建一次。
    for(const n of ['Hips','Head','RightGrip','LeftGrip','Daily','Night','Swimwear','Can','Plate','Book','Food','Spoon','Pan','Page','Remote','Spatula'])node(this.root,n)
    for(const n of ['Walk','Run','Idle','IdleLook','TurnLeft','TurnRight','Sleep','WakeUp','LieDown','SitIdle','SitDown','StandUp',
      'LeanBack','ReadBook','WatchTV','UseComputer','Eat','Swim','SwimIdle','EnterPool','ExitPool','PressButton','PickUp',
      'PutDown','WashHands','Cook','FillCan','WaterPlants','Shower','ReactAlarm'])if(!this.actions[n])throw new Error('缺少动画 '+n) // 提示损坏的片段。
    for(const obj of props.children)obj.visible=false
  }
  restorePose(){
    // Mixer 会跳过值相同的轨道，必须先撤销上帧的 IK 与呼吸叠加。
    for(const pair of this.pose)pair.bone.quaternion.copy(pair.rotation) // 还原该骨骼的上一采样值。
  }
  cachePose(){
    for(const pair of this.pose)pair.rotation.copy(pair.bone.quaternion) // 保存新基准，不分配临时四元数。
  }
  play(name:string,dt:number,outfit:Outfit,speed=1,once=false){
    this.restorePose()
    for(const n of ['Daily','Night','Swimwear'])this.bones[n].visible=n===outfit
    const next=this.actions[name]??this.actions.Idle
    if(name!==this.current){
      const last=this.actions[this.current]
      next.reset().play() // 重置时间与权重并开始新动作。
      if(once){next.setLoop(LoopOnce,1);next.clampWhenFinished=true} // 过渡片段只播一次，保持尾帧。
      if(last&&last!==next)next.crossFadeFrom(last,name==='SwimIdle'?.3:.19,false) // 混合前一动作且保持播放速度。
      this.current=name
    }
    next.timeScale=speed
    this.mixer.update(dt) // 以现实秒推进骨骼，独立于日夜倍率。
  }
  reach(side:string,x:number,y:number,z:number,w:number,foot=false){
    const n=this.bones
    this.target.set(x,y,z);this.root.localToWorld(this.target) // 把接触点从人体坐标转到世界坐标。
    this.pole.set(foot?0:side==='Left'?.32:-.32,foot?0:-1,foot?1:-.36).applyQuaternion(this.root.quaternion) // 膝朝前，肘向外下方。
    if(foot)solve(n[side+'UpperLeg'],n[side+'LowerLeg'],n[side+'Foot'],this.target,this.pole,w)
    else {
      const hand=n[side+'Hand']
      solve(n[side+'UpperArm'],n[side+'ForeArm'],hand,this.target,this.pole,w)
      hand.getWorldPosition(b);n[side+'Fingers'].getWorldPosition(c) // 手掌沿腕到指根方向对准接触点。
      const tip=this.pole.set(0,-.065,.095).applyQuaternion(this.root.quaternion).add(b) // 自然向下扣住道具。
      aim(hand,b,c,tip,w)
    }
  }
}
