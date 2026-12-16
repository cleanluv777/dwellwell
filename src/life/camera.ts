import { PerspectiveCamera, Vector3 } from 'three'
import { angle, clamp, inside, mix, type Rect } from './navigation'

export class Follow {
  yaw=0
  pitch=.26
  distance=2.85
  private reach=2.85
  private target=new Vector3() // 平滑后的胸口观察点。
  private eye=new Vector3() // 期望相机位置。
  private initialized=false
  private shot?:number
  reset(yaw:number){
    this.initialized=false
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
  update(camera:PerspectiveCamera,focus:Vector3,dt:number,walls:Rect[],furniture:Rect[],door:Rect,swim:boolean){
    const t=this.initialized?1-Math.exp(-dt*10):1 // 指数平滑系数，首次直接定位。
    if(this.shot!==undefined)this.yaw+=angle(this.yaw,this.shot)*t
    this.target.lerp(focus,t) // 以 t 比例跟随动作中心。
    const a=this.target
    const c=Math.cos(this.pitch),dx=-Math.sin(this.yaw)*c,dz=Math.cos(this.yaw)*c,dy=Math.sin(this.pitch) // 球面偏航和俯仰转单位后向量。
    const requested=camera.aspect<.8?this.distance*1.24:this.distance
    let hit=requested
    // 从目标向后扫描半径 10 cm 的近裁剪面，按各类障碍物的高度排除从上方越过的情形。
    for(let d=.16;d<requested;d+=.055){
      const x=a.x+d*dx,z=a.z+d*dz,y=a.y+d*dy
      if((y>2.8&&inside(x,z,[-6.65,-4.12,6.65,4.19]))||inside(x,z,door,.1)
        ||walls.some(b=>inside(x,z,b,.105)) // 将墙体外扩，覆盖近裁剪面的四角。
        ||(y<1.09&&!swim&&furniture.some((b,i)=>i>0&&!inside(a.x,a.z,b,.34)&&inside(x,z,b,.09)))){ // 在家具上沿以下检测桌柜。
        hit=d;break
      }
    }
    // 先缩臂。贴墙时仅裁掉镜头前到障碍内缘的局部空间，不改住宅共享材质。
    const want=clamp(hit,Math.min(1.95,requested),requested) // 过近时保留最低构图距离。
    this.reach=want<this.reach?want:mix(this.reach,want,t)
    const r=this.reach
    const near=hit===requested?.045:clamp(r-hit+.12,.045,Math.max(.05,r-.82)) // 保留人体和道具所需的前景深度。
    if(camera.near!==near){
      camera.near=near
      camera.updateProjectionMatrix() // 提交近裁剪面变化。
    }
    this.eye.set(a.x+dx*r,Math.max(swim?.3:.24,a.y+dy*r),a.z+dz*r) // 由目标反推镜头，并限制最低高度。
    camera.position.copy(this.eye) // 复用场景相机。
    camera.lookAt(a) // 镜头指向平滑目标。
    this.initialized=true
  }
}
