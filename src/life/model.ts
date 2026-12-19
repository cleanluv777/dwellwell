import { acMode, activeAlert, alarmAction, energy, rooms, runoff, irrigationRate, waterLevel, settings, sunlight, weather, type State, type Incident } from '../simulation.ts'
import { clamp, distance, spawn, type Point } from './navigation.ts'
import type { Outfit } from './character'

export type Sample=Point & {room:string,seconds:number,day:number,minute:number,action:string}
export function history(){
  return {cells:{} as Record<string,Sample>,actions:{} as Record<string,number>,trail:[] as Sample[]}
}
export type History=ReturnType<typeof history>
export const outfitNames={Daily:'日常装',Night:'睡衣',Swimwear:'泳装'}
export function fresh(){
  return {version:2, ...spawn, day:1,minute:480,rate:1,outfit:'Daily' as Outfit,beforePool:'Daily' as Outfit,
    needs:[85,75,90,75,80],book:false,can:0,holding:false,tank:120,soil:20,water:0,irrigated:0,poured:0,kwh:0,grid:0,solar:0,
    food:'empty' as 'empty'|'raw'|'clean'|'meal',portion:0,entry:true,swimming:false,setpoint:22,
    today:history(),all:history(),rest:null as {id:string,action:string,elapsed:number,wake:number}|null,
    pending:[] as Incident[], exposure:0}
}
export type Player=ReturnType<typeof fresh>
export function space(p:Point){
  for(const r of rooms){
    const [a,b,c,d]=r.bounds
    if(p.x>=a&&p.x<=c&&p.z>=b&&p.z<=d)return r.id
  }
  if(p.x>6.67&&p.x<12.72&&p.z>-13.80&&p.z<-9.60)return 'garage'
  if(p.x< -2.28&&p.x> -8.58&&p.z> -13.28&&p.z< -10.12)return 'pool'
  return 'yard'
}
export function environment(s:State,id:string){
  const sun=sunlight(s.time).factor*weather[s.weather].factor
  const base=rooms.find(r=>r.id===id)?.environment // 根据房间 ID 取初始温湿度和浓度。
  if(!base)return [19+sun*11,s.weather==='rain'?88:62,13]
  const d=s.climate?.[id]??[0,0,0]
  return [base[0]+d[0]-(1-sun)*1.9,clamp(base[1]+d[1]+(1-sun)*3,0,100),clamp(base[2]+d[2],0,150)]
}
function record(h:History,p:Player,room:string,action:string,seconds:number){
  // 空间按 25 cm 分箱，按实际坐标留一个代表点，轨迹仅保留最近 512 个转移点。
  const k=room+':'+Math.round(p.x*4)+':'+Math.round(p.z*4) // 取最近网格中心索引。
  const v=h.cells[k]??={x:p.x,z:p.z,room,action,day:p.day,minute:p.minute,seconds:0}
  v.seconds+=seconds
  h.actions[action]=(h.actions[action]??0)+seconds
  const last=h.trail.at(-1) // 读取最近的轨迹段。
  if(!last||distance(last,p)>.22||last.action!==action||last.day!==p.day){
    h.trail.push({...v,x:p.x,z:p.z,day:p.day,minute:p.minute,action,seconds}) // 记录移动、跨日或行为改变。
    if(h.trail.length>512)h.trail.shift() // 释放最早一段。
  }else last.seconds+=seconds
}
export function incident(s:State,p:Player,id:Incident){
  if(!activeAlert(s)){
    // 生活模式唯一可操作的求助设备在老人房1，不能沿用安全页上次选中的地点。
    if(id==='assistance')s.assistPoint='room4'
    s.incident=id;alarmAction(s,'trigger')
  }
  else if(s.incident!==id&&!p.pending.includes(id))p.pending.push(id) // 同类去重，当前事件处理完再调度。
}
export function refill(p:Player,litres:number){
  const transfer=Math.min(5-p.can,p.tank,litres) // 受余量、壶容量及本次流量共同约束。
  p.can+=transfer;p.tank-=transfer
}
export function pour(p:Player,litres:number){
  const transfer=Math.min(p.can,litres) // 壶中余水为流量上限。
  p.can-=transfer;p.poured+=transfer;p.soil=clamp(p.soil+transfer*6,0,100)
}
const effort:Record<string,number>={Walk:4,Run:15,Swim:12,SwimIdle:5,Sleep:-13,LeanBack:-8,SitIdle:-6,UseComputer:3}
export function advance(p:Player,s:State,minutes:number,action:string,position:Point=p){
  if(s.paused||p.minute>=1440||p.minute<0)return
  const devices=s.env // 1.4 起环境设备由 env 统一保存，生活模式直接读写同一份开关。
  const climate=s.climate??={}
  const room=space(position)
  while(minutes>1e-8){
    const m=Math.min(minutes,1440-p.minute,1),h=m/60 // 按模拟分钟积分，在午夜精确切分。
    minutes-=m
    s.time=p.minute/60
    const e=energy(s)
    p.kwh+=e.load*h;p.grid+=e.grid*h;p.solar+=e.solar*h
    if(s.irrigating){
      const used=Math.min(p.tank+runoff(s)*m,irrigationRate*m) // 计算此步实际灌溉量。
      p.irrigated+=used;p.soil=clamp(p.soil+used*.16,0,100)
    }
    p.tank=waterLevel(s,p.tank,m,1)
    if(p.tank<=0)s.irrigating=false
    p.water+=m*(action==='Shower'?7:action==='WashHands'||action==='WashFood'?2:0)
    if(action==='FillCan')refill(p,1.6*m)
    if(action==='WaterPlants')pour(p,1.1*m)
    const smoke=s.incident==='smoke'&&s.alert==='pending'
    for(const r of rooms){
      const d=climate[r.id]??=[0,0,0]
      const heat=r.id==='kitchen'&&devices.cooking,steam=r.id==='bath'&&devices.shower
      const ac=acMode(s,r.id as Parameters<typeof acMode>[1])
      const cool=ac==='cool'
      const heatAc=ac==='heat'
      const shade=r.id==='living'||r.id==='primary'||r.id==='study'?settings(s,r.id).curtain/100:1
      const temperature=(heat?5:0)+(heatAc?3:0)+(cool?p.setpoint-r.environment[0]:0)-1.3*(1-shade)*sunlight(s.time).factor
      const humidity=(steam?25:0)+(heat?10:0)-(r.id==='bath'&&devices.vent?13:0)
      const dust=r.id==='kitchen'?((smoke?50:heat?34:0)*(devices.hood?.24:1)-(devices.hood?6:0)):r.id==='living'&&devices.purifier?-6:0
      // 每种环境量按自身时间常数向平衡值靠拢，关机后逐渐消散。
      d[0]+=(temperature-d[0])*(1-Math.exp(-m/12))
      d[1]+=(humidity-d[1])*(1-Math.exp(-m/5))
      d[2]+=(dust-d[2])*(1-Math.exp(-m/6))
    }
    p.exposure=clamp(p.exposure+m*(devices.cooking&&!devices.hood?1:-.5),0,45)
    if(p.exposure>=32){incident(s,p,'smoke');p.exposure=0;devices.cooking=false}
    if(!activeAlert(s)&&p.pending.length){
      for(const id of ['assistance','smoke','pool','garage'] as const){
        const i=p.pending.indexOf(id) // 按事件优先级查找首个等待项。
        if(i>=0){p.pending.splice(i,1);incident(s,p,id);break} // 从队列移除并启动。
      }
    }
    const [temp,rh,pm]=environment(s,room)
    const n=p.needs,work=effort[action]??1
    n[0]-=h*work
    n[1]-=h*(action==='Sleep'?2:3+Math.max(0,work)*.18) // 考虑额外运动消耗。
    n[2]+=m*(action==='Shower'?5:action==='WashHands'?2:-(1.4+Math.max(0,work)*.35)/60) // 每分钟清洁变化。
    const fun=['ReadBook','WatchTV','Swim','LeanBack','UseComputer'].includes(action) // 匹配娱乐活动。
    n[3]+=h*((fun?9:-.55)-(n[1]<25||n[0]<15||n[4]<45?6:0))
    const comfort=100-5*Math.abs(temp-24)-.6*Math.abs(rh-54)-.8*Math.max(0,pm-12) // 以温湿度偏差和超额颗粒物作扣分。
    n[4]+=(comfort-n[4])*(1-Math.exp(-m/6)) // 六分钟内逐渐感知环境。
    for(let i=0;i<5;i++)n[i]=clamp(n[i],0,100)
    const sample=position===p?p:{...p,x:position.x,z:position.z}
    record(p.today,sample,room,action,m*60);record(p.all,sample,room,action,m*60)
    p.minute+=m
    if(p.minute>=1440){p.minute=0;p.day++;p.today=history()}
    s.time=p.minute/60
  }
}
