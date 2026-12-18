import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PointLight, RingGeometry, SphereGeometry } from 'three'
import { type Actor, node, vec } from './character'
import { smooth, type Job } from './behavior'
import { clamp, ground, mix, type Point } from './navigation'
import type { Player } from './model'

const pi=Math.PI

export class Stage {
  actor:Actor
  world=new Group() // 模式内特效单独挂载，退出时整体隐藏。
  focus=vec()
  entry=1
  clock=0
  private home:Record<string,Object3D>={}
  private ripple:Mesh
  private drops:Mesh[]=[]
  private stream:Mesh
  private screen:Mesh<BoxGeometry,MeshStandardMaterial>
  private frost=new Mesh(new BoxGeometry(.98,1.23,.018),new MeshStandardMaterial({color:0xc7e8e6,roughness:1,transparent:true,opacity:.5,depthWrite:false})) // 淋浴正面局部磨砂层，宽高与底盘一致。
  private light=new PointLight(0xffdfae,0,6) // 暖色入口灯，按时刻调节亮度，半径六米。
  private tmp=vec()
  constructor(actor:Actor,house:Object3D){
    this.actor=actor
    for(const n of ['EntryPivot','ShowerSlider','FridgePivot','WardrobeL','WardrobeR','TableBook','Dining_south_chair003','Room8DeskChair'])this.home[n]=node(house,n)
    for(const chair of [this.home.Dining_south_chair003,this.home.Room8DeskChair]){
      chair.userData.rest=chair.position.clone()
    }
    this.world.add(actor.root,this.light) // 加入人物和入口灯。
    this.light.position.set(1.2,2.27,-5.90) // 安装在北侧入口顶棚下。
    const water=new MeshBasicMaterial({color:0xa1e5ff,transparent:true,opacity:.62,depthWrite:false}) // 半透明水流。
    this.stream=new Mesh(new CylinderGeometry(.013,.018,1,8),water) // 单位长度八边水柱，运行时按端点缩放。
    this.ripple=new Mesh(new RingGeometry(.89,1,40),water) // 内外半径控制波纹宽度，40 段。
    this.ripple.rotation.x=-pi/2
    this.screen=node(house,'Laptop_display') as Mesh<BoxGeometry,MeshStandardMaterial>
    this.frost.position.set(6.35,1.04,.62) // 新主卧卫浴东侧淋浴隔断内侧。
    this.world.add(this.stream,this.ripple,this.frost) // 复用同一组设备效果。
    const ball=new SphereGeometry(1,6,4) // 以单位半径和低分段构造水滴、蒸汽共用几何。
    for(let i=0;i<42;i++){
      const drop=new Mesh(ball,water) // 所有粒子共用几何和透明材质。
      this.drops.push(drop);this.world.add(drop) // 保存粒子引用并加入场景。
    }
  }
  reset(){
    const h=this.home
    this.world.visible=false
    h.EntryPivot.position.x=-.94
    h.ShowerSlider.position.z=h.FridgePivot.rotation.y=0
    h.WardrobeL.rotation.y=h.WardrobeL.userData.baseRotY??0
    h.WardrobeR.rotation.y=h.WardrobeR.userData.baseRotY??0
    this.screen.material.emissiveIntensity=0
    for(const chair of [h.Dining_south_chair003,h.Room8DeskChair])chair.position.copy(chair.userData.rest)
    h.TableBook.visible=true
    this.actor.restorePose()
    this.actor.mixer.stopAllAction() // 停止并复位混合器中的动作。
    this.actor.cachePose()
    this.actor.current=''
  }
  draw(p:Player,j:Job|undefined,dt:number,speed:number,react:number,hour:number,pos:Point){
    const a=this.actor,r=a.root,n=a.bones,h=this.home
    this.clock+=dt
    const time=this.clock,wave=Math.sin(time*5) // 平滑动作周期。
    const q=j?.site,k=j?.name??'',phase=j?.phase,perform=phase==='perform',e=j?.elapsed??0
    const t=j?.progress??0,v=smooth(t),seat=j?.seated?v:0
    const lie=j?.bed?smooth((t-.4)/.6):0
    const floor=ground(p.x,p.z)
    const pool=j?.swimming?(p.swimming?1-v:v):p.swimming?1:0
    const swimming=p.swimming&&(!j||j.phase==='approach'||j.phase==='align')
    const moving=speed>.08,run=speed>1.82
    const swim=moving&&swimming
    let y=floor,clip=moving?(run?'Run':'Walk'):p.needs[3]<35||time%18>15?'IdleLook':'Idle',once=false,rate=1
    if(moving)rate=speed/(run?3.2:1.4) // 以碰撞后速度除以标定步幅每秒对应的速度。
    if(swimming){
      clip=swim?'Swim':'SwimIdle';rate=1
    }else if(j){
      if(phase==='align')clip=p.yaw<j.site.yaw?'TurnRight':'TurnLeft'
      if(j.seated){
        const sit=j.bed?smooth(t/.4):j.site.id==='desk'||j.site.id==='meal'?smooth((t-.25)/.75):v
        y=mix(floor,j.site.height+.105-.9,sit)
        if(j.bed)y+=.035*lie+.055*Math.sin(lie*pi)
        if(phase==='enter'||phase==='leave'){
          const up=phase==='leave'
          clip=j.bed&&t>.4?(up?'WakeUp':'LieDown'):(up?'StandUp':'SitDown')
          once=true
        }else if(perform)clip=j.name
      }else if(j.swimming&&t>0){clip=p.swimming?'ExitPool':'EnterPool';rate=.84}
      else if(perform){
        clip=k==='WashFood'?'WashHands':k==='can'||k==='takeBook'?'PickUp':k==='drop'||k==='returnBook'?'PutDown':a.actions[k]?k:'PressButton'
        once=clip==='PressButton'||clip==='PickUp'||clip==='PutDown'
        if(clip==='PressButton'&&q?.id==='closet')rate=.52
      }
    }
    const shower=k==='Shower'&&perform?smooth((e-.24)/.78)*smooth((j!.length-e-.24)/.78):0
    if(shower)pos={x:6.25,z:mix(pos.z,.0,shower)}
    if(pool>0){
      const deep=swim?-1.015:-1.37
      y=mix(.135,deep,pool)+.025*wave*pool
    }
    if(react&&!seat&&!pool){clip='ReactAlarm';once=true}
    const suit=pool>0||k==='Shower'&&perform?'Swimwear':j?.bed&&t>.16?'Night':p.outfit
    a.play(clip,dt,suit,rate,once)
    // 过渡片段跟随同一进度条，避免低帧率时先站起后移回床边。
    if(j&&once&&j.seated&&!react){
      const f=j.bed?(t>.4?(t-.4)/.6:t/.4):t
      const action=a.actions[clip]
      action.time=(phase==='leave'?1-f:f)*action.getClip().duration // 读取片段时长，把归一化进度映射到秒。
      a.mixer.update(0) // 应用精确的当前姿势。
    }
    a.cachePose()
    if(q?.id==='lounge'&&k==='LeanBack'){
      n.Spine.rotateX(-.51*seat);n.Head.rotateX(.23*seat) // 贴合躺椅倾斜的靠背并略收下颌。
      n.LeftLowerLeg.rotateX(-.18*seat);n.RightLowerLeg.rotateX(-.18*seat) // 伸腿，双脚落在椅边。
    }
    if(clip==='Walk'||clip==='Run'){
      const stride=a.actions[clip]
      const phase=stride.time/stride.getClip().duration // 以片段总长归一化当前步态。
      y-=.04*Math.sin(phase*2*pi)**2*stride.getEffectiveWeight() // 跨步时降低骨盆，使支撑腿能伸到地面。
    }
    r.position.set(pos.x,y,pos.z) // 根节点只负责世界位移，躺卧与游姿由骨骼完成。
    r.rotation.y=j?.seated&&t>0?j.site.yaw:p.yaw
    this.focus.set(pos.x,mix(y+1.01,1.01,lie),pos.z) // 观察点随坐卧下降。
    if(pool)this.focus.y=mix(1.1,.11,pool)
    if(j?.bed)this.focus.y+=.09*lie
    this.entry=mix(this.entry,+p.entry,clamp(dt*5,0,1))
    h.EntryPivot.position.x=-.94*this.entry
    h.ShowerSlider.position.z=k==='Shower'&&perform?.44*(smooth(e/.25)*smooth((1.5-e)/.45)+smooth((e-8.5)/.45)*smooth((10-e)/.25)):0
    const open=perform?smooth(e/.68)*smooth((j!.length-e)/.6):0
    h.FridgePivot.rotation.y=(h.FridgePivot.userData.baseRotY??0)+(k==='PickUp'?-1.42*open:0)
    h.WardrobeL.rotation.y=(h.WardrobeL.userData.baseRotY??0)+(q?.id==='closet'?-1.38*open:0)
    h.WardrobeR.rotation.y=-h.WardrobeL.rotation.y
    // 椅子从人物身后归位，侧身进入时给小腿留出空间。
    const pull=smooth(t/.25)*smooth((.83-t)/.41)
    h.Dining_south_chair003.position.z=h.Dining_south_chair003.userData.rest.z+(q?.id==='meal'?.26*pull:0)
    h.Room8DeskChair.position.x=h.Room8DeskChair.userData.rest.x-(q?.id==='desk'?.25*pull:0)
    h.TableBook.visible=!p.book&&!(k==='ReadBook'&&perform)
    this.frost.visible=shower===1&&h.ShowerSlider.position.z===0
    this.light.intensity=8*(1-smooth((hour-5)/2)*smooth((19-hour)/2))
    this.screen.material.emissiveIntensity=k==='UseComputer'&&perform?1.4:0
    const held=perform&&j!.fired
    const weight=smooth(e/.35)
    const contact=smooth(e/.46)*smooth(((j?.length??0)-e)/.44)
    if(perform&&!j?.seated&&clip==='PressButton'){
      const target=this.tmp
      if(q?.id==='help')target.set(-6.87,1.23,-2.67) // 老人房1呼叫器中心。
      else if(q?.id==='front'||q?.id==='back')target.set(1.20,1.16,-6.00) // 门锁控制点。
      else target.set(pos.x+.42*Math.sin(p.yaw),1.27,pos.z+.42*Math.cos(p.yaw)) // 向面前控制器伸手。
      r.worldToLocal(target) // 将接触点换到人物脚底坐标系。
      a.reach('Right',target.x,target.y,target.z-.11,contact)
    }
    for(const obj of a.props.children)obj.visible=false
    const prop=(name:string,x:number,y:number,z:number,tilt=0)=>{
      const o=n[name]
      o.visible=true;o.position.set(x,y,z);o.rotation.set(tilt,0,0) // 以手部或桌面局部锚点摆放道具，绕 X 轴倾斜。
      return o
    }
    const both=(x:number,h:number,z:number,w=weight)=>{
      for(const side of [-1,1])a.reach(side<0?'Right':'Left',side*x,h+.065,z-.075,w)
    }
    if(perform&&(k==='takeBook'||k==='returnBook'||k==='can'||k==='drop')){
      const book=k==='takeBook'||k==='returnBook'
      const lift=smooth((k==='takeBook'||k==='can'?e:1.6-e)-.52)
      if(book){
        prop('Book',0,mix(.694,1.02,lift),mix(.51,.36,lift))
        both(.14,mix(.694,1.02,lift),mix(.51,.36,lift),contact)
        h.TableBook.visible=false
      }else{
        prop('Can',-.30,mix(.27,.77,lift),mix(.32,.12,lift))
        a.reach('Right',-.30,mix(.33,.84,lift),mix(.24,.05,lift),contact)
      }
    }else if(k==='ReadBook'&&perform){
      prop('Book',0,1.177,.40,-.52);prop('Page',0,1.177,.40,-.52).rotation.z=pi*smooth((e%4-3)/.9)
      both(.15,1.17,.39)
    }else if(k==='WatchTV'&&perform){
      const press=smooth(e/.35)*smooth((2-e)/.7)
      prop('Remote',-.2,1.03+.18*press,.44,-.21*press);a.reach('Right',-.2,1.09+.18*press,.36,weight)
    }else if(k==='UseComputer'&&perform){
      for(const side of [-1,1])a.reach(side<0?'Right':'Left',side*.085,1.215+side*wave*.009,.445,weight)
    }else if(k==='Eat'&&perform){
      prop('Plate',0,.918-y,.59);prop('Food',0,.95-y,.59).scale.setScalar(p.portion**.33) // 体积随剩余份量减少。
      const bite=.5-.5*Math.cos(e*3) // 每次从盘中抬至嘴边再放下。
      prop('Spoon',-.10,1.11+.36*bite,.46-.26*bite,-bite*.6)
      a.reach('Right',-.13,1.15+.31*bite,.38-.22*bite,weight);a.reach('Left',.16,1.15,.37,weight)
    }else if(held&&k==='Cook'){
      prop('Pan',0,1.005-y,.62);prop('Food',0,1.06-y,.62).scale.setScalar(1) // 重置原料比例。
      prop('Spatula',-.10+.08*wave,1.19,.33,.74)
      a.reach('Right',-.13+.08*wave,1.24,.26,weight);a.reach('Left',.06,1.06,.23,weight)
    }else if(held&&(k==='WashHands'||k==='WashFood')){
      n.Spine.rotateX(.21*weight)
      both(.043,(q?.id==='sink'?.81:.91)+.009*wave,.60)
      if(k==='WashFood')prop('Food',0,.81,.60).scale.setScalar(.65) // 生食材缩放至掌心。
    }else if(k==='PickUp'&&perform){
      a.reach('Left',.19,1.15,.34,contact)
      if(j!.fired)prop('Food',.17,1.09,.37).scale.setScalar(1) // 新取食材恢复完整尺寸。
    }else if(k==='FillCan'&&perform||k==='WaterPlants'&&perform){
      const pour=k==='WaterPlants',tilt=pour?.88*contact:0
      const high=pour?1.01:.38
      prop('Can',0,high,.38,tilt)
      if(!pour)n.Spine.rotateX(.84*weight) // 弯腰靠近低位出水口。
      both(.054,high,.38,weight)
    }else if(!seat&&!pool&&!perform){
      if(p.holding){
        prop('Can',-.34,.77,.12)
        a.reach('Right',-.34,.84,.05,1)
      }else if(p.book){
        prop('Book',0,1.02,.36);both(.14,1.02,.36,1)
      }else if(p.food!=='empty'){
        both(.13,1.05,.4,1)
        if(p.food==='meal')prop('Plate',0,1.05,.4)
        prop('Food',0,1.08,.4).scale.setScalar(p.food==='meal'?p.portion**.33:1) // 端盘时维持剩余食物体积。
      }
    }
    if(k==='ReadBook'||k==='Cook'||k==='UseComputer')n.Head.rotateX(.17*weight) // 让视线落向工作面。
    if(!pool&&(!j?.bed||t<.4)&&seat>.6&&q?.id!=='lounge'){
      for(const s of [-1,1])a.reach(s<0?'Right':'Left',s*.11,floor-y+.096,.416,smooth((seat-.6)/.4),true)
    }
    if(j?.bed&&t>.4){
      // 收腿后再跨过床尾，脚跟在越过床沿前抬到床品上方。
      const lift=smooth((t-.45)/.4)
      for(const s of [-1,1])a.reach(s<0?'Right':'Left',s*.10,.52+.38*lift,.48+.32*lift,Math.sin(lie*pi),true)
    }
    if(q?.id==='lounge'&&seat>.4){
      for(const s of [-1,1])a.reach(s<0?'Right':'Left',s*.22,.85,.24,smooth((seat-.4)/.6))
    }
    if(pool>0&&pool<.72)for(const s of [-1,1])a.reach(s<0?'Right':'Left',s*.48,.82-y,.14,smooth(pool/.14)*smooth((.72-pool)/.27),false)
    // 步态锁脚以实测速度确定支撑期，摆动腿抬高。仅在支撑区间使用 IK。
    if((clip==='Walk'||clip==='Run')&&!p.swimming){
      const action=a.actions[clip],cycle=action.time/action.getClip().duration // 当前步态周期的归一化相位。
      for(const s of [-1,1]){
        const phase=(cycle+(s>0?.25:.75))%1
        // 支撑阶段踝点相对身体以行进速度退后，世界中保持静止。跑步腾空期更长。
        const support=run?.34:.5
        const z=(support/2-phase)*(run?3.2*2/3:1.4)
        const w=smooth(phase/.06)*smooth((support-phase)/.06)*action.getEffectiveWeight() // 两端按混合器当前权重淡入淡出。
        if(w>0)a.reach(s<0?'Right':'Left',s*.1,.096+floor-y,z,w,true)
      }
    }
    if(!p.holding&&!n.Can.visible){
      const spot=this.tmp.set(-8.45,.174,-6.55) // 未取用时，壶放在储罐旁地面。
      r.worldToLocal(spot) // 道具由人物组统一管理，把静态放置位置变换到组内。
      prop('Can',spot.x,spot.y,spot.z).rotation.y=-r.rotation.y
    }
    this.effects(held&&(k!=='Shower'||shower===1)?k:'',time,pool,pos.x,pos.z)
  }
  private effects(k:string,time:number,pool:number,x:number,z:number){
    const water=k==='WaterPlants',fill=k==='FillCan',wash=k==='WashFood'||k==='WashHands',steam=k==='Cook',bath=k==='Shower'
    const flow=this.stream
    flow.visible=water||wash||fill
    if(flow.visible){
      if(water){
        const v=this.tmp.set(0,-.036,.348) // 壶嘴末端相对提手的局部偏移。
        this.actor.bones.Can.localToWorld(v) // 变到世界坐标，让水柱跟随壶嘴。
        flow.position.set(v.x,(v.y+.23)/2,v.z);flow.scale.y=v.y-.23 // 以端点中点与高度确定圆柱。
      }else if(fill){
        flow.position.set(-8.80,.23,-7.05);flow.scale.y=.17 // 储罐出水口。
      }else{
        const kitchen=z < -3
        flow.position.set(kitchen?-1.35:6.64,kitchen?.97:1.05,kitchen?-4.13:1.923);flow.scale.y=.14 // 按厨房或主卫选择水龙头。
      }
    }
    this.ripple.visible=pool>0
    this.ripple.position.set(x,.067,z);this.ripple.scale.setScalar(.32+time%1.3*.49) // 扩散后重新生成水环。
    for(const [i,drop] of this.drops.entries()){ // 复用粒子序号产生稳定相位。
      drop.visible=!!pool||flow.visible||bath||steam
      if(!drop.visible)continue
      const f=(time*(steam?.66:1.8)+i*.342)%1,dx=Math.cos(i*5),dz=Math.sin(i*5) // 计算粒子的圆周偏移与寿命比例。
      if(steam||bath){
        drop.position.set((steam?-2.20:5.0)+dx*.18,steam?1.06+f*.45:2.25-f*1.87,(steam?-5.59:.10)+dz*.16) // 蒸汽上升或花洒下降。
        drop.scale.set(steam?.04:.009,steam?.036:.066,steam?.04:.009) // 分别使用团雾和细水滴。
      }else{
        drop.position.set((pool?x:flow.position.x)+dx*f*(pool?.66:.12),(pool?.061:flow.position.y-flow.scale.y/2)+.42*f*(1-f),(pool?z:flow.position.z)+dz*f*(pool?.66:.12)) // 抛物线水花轨迹。
        drop.scale.setScalar(pool?.018:.007) // 调整飞溅粒径。
      }
    }
  }
}
