import { acMode, activeAlert, alarmAction, applyPreset, energy, currentIncident, setAcMode, setRoomMode, settings, type SmartRoom, type State } from '../simulation.ts'
import { labels, poolExit, sites, type Site } from './interaction.ts'
import { angle, clamp, distance, mix, poolBlocked, route, swimRoute, type Blocked, type Point } from './navigation.ts'
import { advance, incident, type Player } from './model.ts'

export const smooth=(x:number)=>{const t=clamp(x,0,1);return t*t*(3-2*t)}
const duration:Record<string,number>={PickUp:2.3,Cook:9,Eat:12,WashFood:4,WashHands:4,Shower:10,FillCan:7,WaterPlants:8,takeBook:1.6,returnBook:1.6,can:1.6,drop:1.6,Daily:2,Night:2,Swimwear:2}
export const persistent=['SitIdle','WatchTV','LeanBack','ReadBook','UseComputer','Sleep','Dawn']
export class Job {
  site:Site
  action:string
  path:Point[]=[]
  phase:'approach'|'align'|'enter'|'perform'|'leave'='approach'
  elapsed=0
  progress=0
  fired=false
  wake=0
  swimming=false
  seated=false
  bed=false
  constructor(site:Site,action:string){
    this.site=site;this.action=action
    this.swimming=site===poolExit||action==='EnterPool'
    this.bed=!!site.bed
    this.seated=site.height>0
  }
  get name(){return this.action==='Dawn'?'Sleep':this.action}
  get time(){return this.bed?2.5:this.swimming?2.45:this.seated?1:.01}
  get length(){return persistent.includes(this.action)?Infinity:duration[this.action]??1.12} // 持续行为由用户结束。
  position(player:Point){
    // 寻路时只读取实际位移。到达准备点后再沿坐卧或上下水的动作曲线移动。
    if(this.phase==='approach'||this.phase==='align')return player
    const q=this.site
    let t=smooth(this.progress)
    if(this.bed){
      // 先背向床脚坐到边沿，双腿抬起再向枕头方向移入。起身沿原轨迹返回。
      const edge=smooth(this.progress/.40),slide=smooth((this.progress-.59)/.41)
      const offset=.49*edge
      return {x:mix(q.x-Math.sin(q.yaw)*offset,q.end.x,slide),
        z:mix(q.z-Math.cos(q.yaw)*offset,q.end.z,slide)}
    }
    // 侧向入座时先移到椅面上方，再下坐，避免横穿椅背。
    if(q.id==='meal'||q.id==='desk')t=smooth(this.progress/.68)
    return {x:mix(q.x,q.end.x,t),z:mix(q.z,q.end.z,t)}
  }
}
export class Behavior {
  job?:Job
  reaction=0
  private notified=false
  private toast:(msg:string,seconds?:number)=>void
  constructor(toast:(msg:string,seconds?:number)=>void){this.toast=toast}
  start(p:Player,site:Site,action:string,blocked:Blocked){
    if(this.job)return
    if(action==='PickUp'&&(p.holding||p.book)||action==='takeBook'&&(p.holding||p.food!=='empty')||action==='can'&&(p.book||p.food!=='empty')){
      this.toast('请先归还手中物品或完成用餐')
      return
    }
    const path=p.swimming?swimRoute(p,site):route(p,site,blocked)
    if(!path)return this.toast('前方受阻，请绕到家具正面')
    const j=this.job=new Job(site,action)
    j.path=path
    j.wake=(p.day+1)*1440+420
  }
  restore(p:Player){
    this.job=undefined;this.reaction=0
    if(!p.rest)return
    const {id,action,elapsed,wake}=p.rest
    const site=sites.find(q=>q.id===id) // 只恢复仍存在且允许此动作的家具。
    if(!site||!persistent.includes(action)||!site.actions.includes(action)){p.rest=null;return}
    const j=this.job=new Job(site,action)
    j.phase='perform';j.progress=1;j.fired=true;j.elapsed=elapsed;j.wake=wake
  }
  stop(p:Player,s:State,force=false){
    const j=this.job
    if(!j||j.phase==='leave'&&!force)return
    // 中途离开淋浴时同样先开门、走出，再交回行走控制。
    if(!force&&j.action==='Shower'&&j.phase==='perform'&&j.elapsed>.24){
      j.elapsed=Math.max(j.elapsed,j.length-Math.min(j.elapsed,1.5))
      return
    }
    const d=s.env // 生活动作与图层共用同一组环境设备开关。
    if(j.fired){
      if(j.action==='Cook')d.cooking=false
      if(j.action==='Shower')d.shower=false
      if(j.action==='UseComputer')s.computer=false
      if(j.action==='WatchTV'||j.action==='ReadBook')setRoomMode(s,'living','home')
      if(j.bed&&(j.site.room==='primary'||j.site.room==='study'))setRoomMode(s,j.site.room,'home')
    }
    p.rest=null
    if(force||!j.seated&&!j.swimming||!j.progress){this.job=undefined;return}
    j.phase='leave';j.elapsed=0
  }
  resolve(p:Player,s:State){
    if(!activeAlert(s))return
    if(s.incident==='garage'&&Math.abs(p.x-6.80)<.55&&p.z>-13.15&&p.z<-10.20)return this.toast('请先离开卷门下方') // 核对新西侧卷门下净空。
    if(s.incident==='smoke')s.env.cooking=false
    alarmAction(s,s.alert==='pending'?'confirm':'clear')
  }
  private contact(j:Job,p:Player,s:State){
    const {site:q,action:k}=j,d=s.env
    const room=q.room as SmartRoom
    switch(k){
      case 'takeBook':case 'returnBook':p.book=k==='takeBook';break
      case 'bedLight':{
        const lamps=s.bedside??={primary:false,study:false}
        const id=q.room==='study'?'study':'primary'
        lamps[id]=!lamps[id]
        break
      }
      case 'entry':p.entry=!p.entry;break
      case 'home':case 'away':applyPreset(s,k);p.entry=k==='home';break
      case 'light':case 'dim':case 'tone':case 'curtain':{
        const {brightness,kelvin,curtain}=settings(s,room)
        const lamp=(s.lights??={})[room]={brightness,kelvin,curtain}
        if(k==='light')lamp.brightness=brightness?0:85
        if(k==='dim')lamp.brightness=brightness>=100?25:clamp(brightness+25,0,100)
        if(k==='tone')lamp.kelvin=kelvin>=4000?2600:5100
        if(k==='curtain')lamp.curtain=curtain?0:100
        s.preset=null
        this.toast('亮度 '+lamp.brightness+'% · '+lamp.kelvin+' K · 开帘 '+lamp.curtain+'%')
        break
      }
      case 'mode':setRoomMode(s,room,s.roomModes[room]==='reading'?'home':'reading');break
      case 'WatchTV':case 'ReadBook':setRoomMode(s,'living',k==='WatchTV'?'cinema':'reading');break
      case 'UseComputer':s.computer=true;break
      case 'Sleep':case 'Dawn':
        if(room==='primary'||room==='study')setRoomMode(s,room,'sleep')
        p.outfit='Night'
        break
      case 'Daily':case 'Night':case 'Swimwear':p.outfit=k;break
      case 'cooling':{
        const mode=acMode(s,'living')==='off'?'cool':'off'
        setAcMode(s,'living',mode)
        this.toast('客厅空调 · '+(mode==='off'?'已关闭':'制冷'))
        break
      }
      case 'purifier':case 'hood':case 'vent':
        d[k]=!d[k];this.toast(labels[k]+' · '+(d[k]?'已开启':'已关闭'));break
      case 'cooler':case 'warmer':p.setpoint=clamp(p.setpoint+(k==='cooler'?-1:1),17,28);setAcMode(s,'living','cool');this.toast('空调目标 '+p.setpoint+' °C');break
      case 'PickUp':if(p.food==='empty')p.food='raw';break
      case 'Shower':d.shower=true;break
      case 'Cook':d.cooking=true;break
      case 'pump':s.irrigating=!s.irrigating&&p.tank>0;this.toast(s.irrigating?'自动灌溉已开启':p.tank?'灌溉已停止':'储罐已空');break
      case 'can':case 'drop':p.holding=k==='can';break
      case 'garage':
        if(s.incident==='garage'&&s.alert==='pending')alarmAction(s,'confirm')
        else s.garageClosed=!s.garageClosed
        break
      case 'car':this.toast('车辆停放中 · 车门已锁 · 车灯关闭');break
      case 'alarm':incident(s,p,q.id==='sensor'?'pool':q.id==='help'?'assistance':q.id==='garage'?'garage':'smoke');break
      case 'handle':this.resolve(p,s);break
      case 'meter':{
        const e=energy(s)
        this.toast(`家庭 ${e.load.toFixed(2)} kW · 光伏 ${e.solar.toFixed(2)} · 电网 ${e.grid.toFixed(2)}\n照明 ${e.lights.toFixed(2)} · 屏幕 ${e.screens.toFixed(2)} · 灶台 ${e.stove} · 水泵 ${e.pump} · 空调 ${e.cooling.toFixed(2)} · 净化 ${e.purifier.toFixed(2)}`,7) // 功率保留两位小数。
      }
    }
  }
  tick(p:Player,s:State,dt:number,test:Blocked){
    const j=this.job
    if(!activeAlert(s))this.notified=false
    if(s.alert==='pending'&&!this.notified){
      this.notified=true;this.reaction=1
      this.toast(currentIncident(s).steps[0])
      if(j?.action==='Cook'||j?.bed)this.stop(p,s)
    }
    this.reaction=clamp(this.reaction-dt,0,1)
    if(!j||this.job!==j)return
    const q=j.site,k=j.action
    if(j.phase==='approach'){
      const target=j.path[0],d=distance(p,target)
      const t=d===0?1:clamp(dt*1.28/d,0,1)
      const x=mix(p.x,target.x,t),z=mix(p.z,target.z,t)
      if(p.swimming?poolBlocked(x,z):test(x,z)){this.job=undefined;return this.toast('通道被占用')}
      if(d>.02)p.yaw+=angle(p.yaw,Math.atan2(x-p.x,z-p.z))*clamp(dt*10,0,1) // 沿自动路线转身。
      p.x=x;p.z=z
      if(t===1)j.path.shift() // 移除已抵达的路径点。
      if(!j.path.length)j.phase='align'
    }else if(j.phase==='align'){
      const a=angle(p.yaw,q.yaw)
      p.yaw+=clamp(a,-dt*5,dt*5)
      if(Math.abs(a)<.02){p.yaw=q.yaw;j.phase='enter'} // 小于约一度才开始动作。
    }else if(j.phase==='enter'||j.phase==='leave'){
      const entering=j.phase==='enter'
      j.progress=clamp(j.progress+(entering?dt:-dt)/j.time,0,1)
      if(!entering&&j.progress===0)this.job=undefined
      else if(entering&&j.progress===1){
        if(j.swimming){
          if(p.swimming)p.outfit=p.beforePool
          else {p.beforePool=p.outfit;p.outfit='Swimwear'}
          p.swimming=!p.swimming;p.x=q.end.x;p.z=q.end.z
          this.job=undefined;return
        }
        j.phase='perform'
      }
    }else{
      j.elapsed+=dt
      const hit=j.seated?0:k==='takeBook'||k==='returnBook'||k==='can'||k==='drop'?.82:k==='PickUp'||q.id==='closet'?1.04:.55
      if(!j.fired&&j.elapsed>=hit){j.fired=true;this.contact(j,p,s)}
      if(!j.fired)return
      if(j.length===Infinity)p.rest={id:q.id,action:k,elapsed:j.elapsed,wake:j.wake}
      if(k==='Eat'){
        const bite=Math.min(p.portion,dt/j.length) // 本次进食按实际剩余份量封顶。
        p.portion-=bite;p.needs[1]=clamp(p.needs[1]+bite*55,0,100)
      }
      if(k==='Dawn'&&j.elapsed>1){
        const skip=Math.min(90*dt,j.wake-p.day*1440-p.minute) // 每秒最多跳过 90 个模拟分钟。
        advance(p,s,skip,'Sleep',q.end)
        if(p.day*1440+p.minute>=j.wake-.001)this.stop(p,s)
      }
      if(j.elapsed>=j.length||k==='FillCan'&&(p.can>=5||!p.tank)||k==='WaterPlants'&&!p.can){
        if(k==='Cook'&&s.env.cooking){p.food='meal';p.portion=1}
        if(k==='Eat'){p.food='empty';p.portion=0}
        if(k==='WashFood')p.food='clean'
        this.stop(p,s,k==='Shower')
      }
    }
  }
}
