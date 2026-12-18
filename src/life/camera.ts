import { Mesh, PerspectiveCamera, Raycaster, Vector3, type Object3D, type Intersection } from 'three'
import { angle, clamp, mix } from './navigation'

export class Follow {
  yaw=0
  pitch=.26
  distance=2.85
  private reach=2.85
  private elevation=.26
  private target=new Vector3()
  private direction=new Vector3()
  private ray=new Raycaster()
  private hits:Intersection[]=[]
  private solids:Mesh[]=[]
  private initialized=false
  private shot?:number

  install(house:Object3D){
    // 直接检测可见三角面。二维行走碰撞盒无法区分低矮座椅、门洞与天花板。
    house.traverse(o=>{
      if(!(o instanceof Mesh))return
      if(!Array.isArray(o.material)&&o.material.transparent&&o.material.opacity<.5&&!o.name.includes('Facade')&&o.parent?.name!=='EntryPivot')return
      this.solids.push(o)
    })
  }
  clear(){this.initialized=false}
  reset(yaw:number){
    this.clear()
    this.yaw=Math.PI-yaw
    this.pitch=.26
    this.shot=undefined
  }
  turn(dx:number,dy:number){
    this.shot=undefined
    this.yaw+=dx*.004
    this.pitch=clamp(this.pitch+dy*.004,-.25,1.15)
  }
  frame(yaw:number,pitch=.36){
    this.shot=yaw
    this.pitch=pitch
  }
  private clearance(pitch:number,limit:number){
    const c=Math.cos(pitch)
    this.direction.set(-Math.sin(this.yaw)*c,Math.sin(pitch),Math.cos(this.yaw)*c)
    this.ray.set(this.target,this.direction)
    this.ray.far=limit+.13
    this.hits.length=0
    this.ray.intersectObjects(this.solids,false,this.hits)
    outer:for(const hit of this.hits){
      for(let o:Object3D|null=hit.object;o;o=o.parent)if(!o.visible)continue outer
      return Math.max(.08,hit.distance-.13)
    }
    return limit
  }
  update(camera:PerspectiveCamera,focus:Vector3,dt:number,swim:boolean){
    const t=this.initialized?1-Math.exp(-dt*10):1
    if(this.shot!==undefined)this.yaw+=angle(this.yaw,this.shot)*t
    this.target.lerp(focus,t)
    // 平滑跟随不能把观察中心拖到墙的另一面。
    if(this.target.distanceToSquared(focus)>.0225)this.target.sub(focus).setLength(.15).add(focus)
    const requested=camera.aspect<.8?this.distance*1.24:this.distance
    const free=this.clearance(this.pitch,requested)
    // 靠墙时先抬高视线，维持玩家控制的水平朝向。缩臂即时生效，移开后缓慢伸展。
    const high=clamp(1.52-free*.68,this.pitch,1.48)
    const lift=free<Math.min(1.55,requested)&&this.clearance(high,requested)>free+.15
    this.elevation=lift?high:mix(this.elevation,this.pitch,t)
    const limit=this.elevation===this.pitch?free:this.clearance(this.elevation,requested)
    this.reach=Math.min(limit,mix(this.reach,requested,t))
    const fov=59+clamp((1.9-this.reach)*20,0,23)
    if(camera.near!==.025||Math.abs(camera.fov-fov)>.05){
      camera.near=.025
      camera.fov=fov
      camera.updateProjectionMatrix()
    }
    camera.position.copy(this.target).addScaledVector(this.direction,this.reach)
    camera.position.y=Math.max(swim?.3:.24,camera.position.y)
    camera.lookAt(this.target)
    this.initialized=true
  }
}
