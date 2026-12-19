// 世界坐标均以米计。矩形顺序为西、北、东、南，+Z 指向正门外。
export type Rect = [number,number,number,number]
export type Point = {x:number,z:number}
export type Blocked = (x:number,z:number)=>boolean
// 水域为 L 形，台阶西北角只允许在上岸动画中穿过。
const steps={x:-6.69,z:-11.68}
export const poolBlocked:Blocked=(x,z)=>x< -8.58||x> -2.28||z< -13.28||z> -10.12||x<steps.x&&z<steps.z

export function swimRoute(start:Point,end:Point){
  if(poolBlocked(start.x,start.z)||poolBlocked(end.x,end.z))return null
  // 两侧分别在矩形水域内直游。跨越凹角时经过留有 1 cm 余量的转折点，避免采样漏过尖角。
  if(start.z<steps.z&&end.x<steps.x||end.z<steps.z&&start.x<steps.x)return [{x:steps.x+.01,z:steps.z+.01},end]
  return [end]
}
export const radius=.226
export const spawn = {x:1.20,z:-5.25,yaw:0}
export const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v)) // 先限制上界，再限制下界。
export const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z) // 两轴位移的欧氏长度。
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t
export const angle=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a)) // 用角差的正余弦还原 [-π,π] 内的最短转角。
export function inside(x:number,z:number,[a,b,c,d]:Rect,r=0){
  return x>=a-r && x<=c+r && z>=b-r && z<=d+r
}
export function intersects(x:number,z:number,rect:Rect,r:number){
  // 求矩形上最近点，用距离平方和人物半径平方比较，允许从圆角侧滑过。
  return (x-clamp(x,rect[0],rect[2]))**2+(z-clamp(z,rect[1],rect[3]))**2<r*r
}
export const garage:Rect=[6.72,-13.13,6.88,-10.23]
export function blocked(boxes:Rect[],x:number,z:number,closed:boolean,r:number) {
  if(x< -11.50||x>11.50||z< -13.55||z>9.95||closed&&intersects(x,z,garage,r))return true
  for(const b of boxes)if(intersects(x,z,b,r))return true
  return false
}
export const panelStand:Rect=[-99,-99,-99,-99]
export const openDoors:Rect[]=[]
export const extras:Rect[]=[
  [-10.68,-3.34,-8.64,5.47],[-1.8,6.96,.97,9.29],
  [-10.25,2.1,-9.35,2.95],
]
export function entryLeaf(open:number):Rect {
  // 玻璃门沿北墙向西滑动，与渲染位移共用同一开度。
  const x=.795-.94*open
  return [x,-6.03,x+.81,-5.97]
}
export function ground(x:number,z:number){
  if(inside(x,z,[-6.92,-5.90,6.92,5.90]))return .161
  if(inside(x,z,[7.60,-2.19,11.80,3.89]))return .131
  if(inside(x,z,[-9.1,-9.2,3.1,-6.0]))return .10
  if(inside(x,z,[-9.0,-14.5,2.5,-9.2]))return .074
  return .10
}

export function segment(a:Point,b:Point,test:Blocked){
  const n=Math.ceil(distance(a,b)/.045) // 向上取整，每次采样不跨越 4.5 cm。
  for(let i=1;i<=n;i++)if(test(mix(a.x,b.x,i/n),mix(a.z,b.z,i/n)))return false
  return true
}
// 平滑路径时，斜线可能在相邻采样点之间擦过圆角。沿法线各留 2 mm，避免实际行走被床角卡住。
function clearPath(a:Point,b:Point,test:Blocked){
  if(!segment(a,b,test))return false
  if(a.x===b.x||a.z===b.z)return true
  const scale=.002/distance(a,b)
  const dx=(b.z-a.z)*scale,dz=(a.x-b.x)*scale
  return segment(a,b,(x,z)=>test(x+dx,z+dz)||test(x-dx,z-dz))
}
type Node=Point & {cost:number,score:number,parent?:Node}
export function route(start:Point,end:Point,test:Blocked,limit=1800):Point[]|null {
  if(test(end.x,end.z))return null
  if(clearPath(start,end,test))return [end]
  // A* 以起点为网格原点。总代价为已行走距离加直线下界；二叉堆始终先弹出最小者。
  const step=.105, queue:Node[]=[{...start,cost:0,score:0}]
  const best=new Map<number,number>() // 格点编码到最短实际距离。
  for(let count=0;queue.length && count<limit;count++){
    const here=queue[0],tail=queue.pop()! // 删除堆尾，用于填补堆顶。
    if(queue.length){
      let i=0
      while(i*2+1<queue.length){
        let j=i*2+1
        if(queue[j+1]&&queue[j+1].score<queue[j].score)j++
        if(queue[j].score>=tail.score)break
        queue[i]=queue[j];i=j
      }
      queue[i]=tail
    }
    if(distance(here,end)<.19&&clearPath(here,end,test)){
      const path=[end]
      let n:Node|undefined=here
      while(n.parent){
        if(!clearPath(n.parent,path[0],test))path.unshift({x:n.x,z:n.z}) // 仅保留无法直达的转折点。
        n=n.parent
      }
      return path
    }
    for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++){
      if(!dx&&!dz)continue
      const x=here.x+dx*step,z=here.z+dz*step
      const key=Math.round((x-start.x)/step)*512+Math.round((z-start.z)/step) // 四舍五入消除浮点累积误差。
      const cost=here.cost+step*(dx&&dz?Math.SQRT2:1)
      if((best.get(key)??Infinity)<=cost+1e-7||test(x,z))continue // 跳过已知更短路线和障碍。
      if(dx&&dz&&(test(here.x,z)||test(x,here.z)))continue
      best.set(key,cost) // 记录改进后的格点代价。
      const next={x,z,parent:here,cost,score:cost+distance({x,z},end)}
      let i=queue.length
      while(i>0&&queue[(i-1)>>1].score>next.score){
        queue[i]=queue[(i-1)>>1];i=(i-1)>>1
      }
      queue[i]=next
    }
  }
  return null
}

export function input(keys:Set<string>,yaw:number){
  // has 读取每个物理方向键；方向相反时相减为零。
  const f=+keys.has('KeyW')-+keys.has('KeyS'),r=+keys.has('KeyD')-+keys.has('KeyA')
  const n=Math.hypot(f,r)||1,c=Math.cos(yaw),s=Math.sin(yaw) // 归一化键向量，求偏航角的两个基向量。
  return {x:(s*f+c*r)/n,z:(-c*f+s*r)/n}
}
export class Motion {
  vx=0
  vz=0
  stop(){this.vx=this.vz=0}
  move(p:Point&{yaw:number},dir:Point,speed:number,dt:number,test:Blocked){
    // 以时间常数 90 ms 衰减速度差，最大步长 1/90 秒；沿两轴分开解碰撞。
    let travel=0
    while(dt>0){
      const h=Math.min(dt,1/90),t=1-Math.exp(-h*11) // 限制物理步长并计算该步插值比例。
      dt-=h
      this.vx=mix(this.vx,dir.x*speed,t);this.vz=mix(this.vz,dir.z*speed,t)
      if(dir.x||dir.z)p.yaw+=angle(p.yaw,Math.atan2(dir.x,dir.z))*t // 从 +Z 朝向实际输入方向。
      const x=p.x,z=p.z
      if(!test(x+this.vx*h,z))p.x+=this.vx*h
      else this.vx=0
      if(!test(p.x,z+this.vz*h))p.z+=this.vz*h
      else this.vz=0
      travel+=distance(p,{x,z})
    }
    return travel
  }
}
