import type { Object3D, PerspectiveCamera } from 'three'
import { activeAlert, initialState, weather, type Layer, type State, type Weather } from '../simulation.ts'
import { Follow } from './camera'
import { loadActor } from './character'
import { Stage } from './stage'
import { Hud } from './hud'
import { Behavior } from './behavior'
import { candidates, choices, interactionPoint, labels, poolExit, type Site } from './interaction'
import { advance, fresh, history } from './model'
import { blocked, clamp, distance, entryLeaf, extras, input, intersects, Motion, openDoors, panelStand, poolBlocked, radius, spawn, type Rect } from './navigation'
import { openSave, restore, transfer } from './storage'

type Host={
  house:Object3D,world:Object3D,camera:PerspectiveCamera,boxes:Rect[],keys:Set<string>,
  nav:()=>string,release:()=>void,focus:()=>void,apply:()=>void,outline:(node?:Object3D)=>void,
  security:()=>void
  records:(p:ReturnType<typeof fresh>)=>void,leave:(layer?:Layer)=>void,water:(level?:number)=>number,garage:()=>number
}
const menu:Record<string,string>={resume:'继续生活',save:'保存进度',reset:'返回门口',new:'重新开始',exit:'退出模拟',
  activity:'查看活动轨迹',temperature:'查看环境图层',cancel:'取消',confirm:'确认清除并重新开始',retry:'重试加载'}
export class Life {
  active=false
  ready=false
  p=fresh()
  camera=new Follow()
  motion=new Motion()
  hud=new Hud(id=>this.click(id))
  behavior=new Behavior((msg,seconds)=>this.hud.toast(msg,seconds))
  stage?:Stage
  target?:Site
  private session=0
  private first=true
  private interrupted=false
  private protectSave=false
  private original?:unknown
  private saved=0
  private ui=0
  private update=0
  private pauseBefore=false
  private selected=''
  private list:Site[]=[]
  private boxes:Rect[]
  private walls:Rect[]
  private leaf=entryLeaf(1)
  private loading?:ReturnType<typeof loadActor>
  private h:Host
  private state:State
  constructor(h:Host,state:State){
    this.h=h;this.state=state
    this.camera.install(h.house)
    this.boxes=h.boxes.concat(extras) // 保留原始碰撞顺序并补足家具和花坛。
    this.walls=h.boxes.concat(openDoors,[panelStand]) // 新布局按显式碰撞表使用全部墙体与家具。
    window.addEventListener('pagehide',()=>{if(!this.state.paused)this.save()}) // 失焦暂停已提交快照，直接离页时补存。
  }
  backgrounded(){
    // 只记录本次进入尚未就绪时的后台事件，退出或重入时在 enter 中清空。
    if(this.active&&!this.ready)this.interrupted=true
  }
  async enter(){
    if(this.active)return
    const id=++this.session,h=this.h,s=this.state
    this.active=true;this.ready=false;this.interrupted=false;this.pauseBefore=s.paused;s.paused=true
    this.hud.root.hidden=false
    document.body.classList.add('living') // 收拢原有面板。
    this.hud.toast('正在载入住户和生活道具…',90)
    try{
      const loading=this.loading??=loadActor()
      let actor
      try{actor=await loading}catch(error){
        // 即使本次进入已取消，也要释放失败的共享加载，后续重试或重入才能重新请求资源。
        if(this.loading===loading)this.loading=undefined
        throw error
      }
      if(this.session!==id)return
      if(!this.stage){
        this.stage=new Stage(actor,h.house)
        h.world.add(this.stage.world) // 仅在首次有效进入时挂载。
      }
      let alert=''
      this.p.tank=h.water()
      if(this.first){
        try{
          await openSave()
          const raw=await transfer()
          if(this.session!==id)return
          if(raw!==undefined){
            this.original=structuredClone(raw) // 备份与正在使用的对象脱钩，原档保持进入时逐字段一致。
            const data=restore(raw)
            const keep=activeAlert(s)?{incident:s.incident,alert:s.alert,alarmAt:s.alarmAt,assistPoint:s.assistPoint}:{}
            Object.assign(s,data.house,keep) // 已有未解除事件优先。
            this.p=data.player
            this.original=undefined
            alert='已继续上次生活'
          }
        }catch{
          if(this.session!==id)return
          this.protectSave=true
          alert=this.original!==undefined?'存档损坏，已保留原档。手动保存后将备份原档并启用自动保存。':'存档读取失败，已暂停自动保存。'
        }
        if(this.session!==id)return
        this.first=false
      }
      const p=this.p
      s.env.cooking=s.env.shower=false
      s.computer=p.rest?.action==='UseComputer'
      s.paused=false;s.layer='none';s.cutaway=false;s.mode='overview';s.selected=null;s.time=p.minute/60
      this.stage.entry=+p.entry;this.leaf=entryLeaf(+p.entry)
      if(!p.swimming&&this.hit(p.x,p.z)){Object.assign(p,spawn);p.rest=null} // 存档站位因门状态失效时安全复位。
      this.behavior.restore(p)
      this.camera.reset(p.yaw)
      this.stage.world.visible=true
      this.hud.close();this.hud.toast(alert||'点击画面锁定鼠标 · 靠近目标按 E',4)
      this.ready=true;this.ui=this.update=this.saved=0
      if(this.interrupted){
        this.interrupted=false
        h.keys.clear() // 后台期间按下的移动键不得在恢复后生效。
        this.pause(true,false) // 保持暂停并显示继续入口，不抢回焦点。
      }else h.focus()
      this.refresh()
    }catch(error){
      if(this.session!==id)return
      this.loading=undefined
      this.hud.toast('载入失败，请检查本地模型')
      this.hud.show(error instanceof Error?error.message:'载入失败',['retry','exit'],menu)
    }
  }
  clearRecords(){
    this.p.all=history();this.p.today=history()
    this.h.records(this.p)
    if(!this.protectSave)transfer({player:this.p,house:this.state}).catch(()=>this.hud.toast('清除记录保存失败')) // 保护原档时仅清除内存记录。
  }
  exit(){
    if(!this.active)return
    if(this.ready){
      // 在住宅接管计时之前交接最后一帧，避免使用上次界面刷新时的水量。
      this.h.water(this.p.tank)
      this.save();this.h.records(this.p)
    }
    this.session++;this.active=this.ready=false;this.interrupted=false
    this.h.release();this.motion.stop();this.h.outline()
    this.camera.clear()
    this.stage?.reset()
    this.state.paused=this.pauseBefore
    this.state.env.cooking=this.state.env.shower=false;this.state.computer=false
    this.hud.root.hidden=true;this.hud.close()
    this.hud.root.classList.remove('quiet');document.body.classList.remove('living') // 恢复原页面的 HUD 和布局。
    this.target=undefined;this.selected=''
  }
  save(manual=false){
    if(!this.ready||this.protectSave&&!manual)return
    this.saved=0
    transfer({player:this.p,house:this.state},this.original).then(()=>{ // 事务提交后才解除保护。
      if(manual){
        this.protectSave=false;this.original=undefined
        this.hud.toast('进度已保存')
      }
    },()=>this.hud.toast('保存失败，请检查浏览器存储空间'))
  }
  pause(paused=true,release=true){
    if(!this.ready)return
    this.state.paused=paused
    this.motion.stop();this.hud.sync(this.p,this.state)
    if(paused){
      this.hud.show('生活暂停',['resume','save','reset','activity','temperature','new','exit'],menu)
      if(release)this.h.release()
      this.save()
    }else this.close()
  }
  private close(){
    this.hud.close();this.h.focus()
  }
  private refresh(){
    this.h.water(this.p.tank)
    this.h.apply()
    this.hud.sync(this.p,this.state) // 暂停中修改设置也要立即刷新天气和倍率标签。
    this.update=.18
  }
  private hit=(x:number,z:number)=>blocked(this.boxes,x,z,this.state.garageClosed||this.h.garage()>.18,radius)||intersects(x,z,this.leaf,radius)
  private wall=(x:number,z:number)=>blocked(this.walls,x,z,this.state.garageClosed,.035)||intersects(x,z,this.leaf,.035)
  private nearby(){
    this.list=candidates(this.p,this.state,this.camera.yaw,this.wall)
    const previous=this.list.find(q=>q.id===this.selected) // 保留 Tab 指定的有效目标。
    if(!previous)this.selected=''
    const held=this.target&&this.list.includes(this.target)&&this.list[0]&&distance(this.p,interactionPoint(this.p,this.target))<=distance(this.p,interactionPoint(this.p,this.list[0]))+.10 // 在十厘米迟滞区内保留当前目标。
    this.target=previous??(held?this.target:this.list[0])
  }
  private execute(k:string){
    if(!this.target||!choices(this.target,this.p,this.state).includes(k))return // 防止菜单打开后条件变化。
    if(k==='security')return this.h.security()
    if(k==='wake'){
      this.hud.show('次日起床时间',['at6','at7','at8','at9','cancel'],{at6:'06:00',at7:'07:00',at8:'08:00',at9:'09:00',cancel:'取消'})
      this.h.release()
      return
    }
    this.behavior.start(this.p,this.target,k,this.hit)
    if(this.behavior.job){this.motion.stop();this.h.keys.clear()} // 交出移动权。
  }
  private interact(){
    if(this.behavior.job)return this.behavior.stop(this.p,this.state)
    this.nearby()
    if(!this.target)return
    const list=choices(this.target,this.p,this.state)
    if(list.length===1)return this.execute(list[0])
    this.hud.show(this.target.name,[...list,'cancel'],{...labels,cancel:'取消'})
    this.motion.stop();this.h.release()
  }
  click(id:string){
    const s=this.state,p=this.p
    if(id==='exit')return this.h.leave()
    if(id==='retry'){this.exit();void this.enter();return}
    if(!this.ready)return
    switch(id){
      case 'at6':case 'at7':case 'at8':case 'at9':
        this.close();this.execute('Dawn')
        if(this.behavior.job)this.behavior.job.wake=(p.day+1)*1440+Number(id[2])*60 // 从选项中取小时，转换成绝对分钟。
        break
      case 'pause':case 'resume':return this.pause(!s.paused)
      case 'save':this.save(true);break
      case 'cancel':if(s.paused)return this.pause();this.close();break
      case 'new':return this.hud.show('清除本次存档与活动记录？',['cancel','confirm'],menu)
      case 'confirm':
        this.behavior.stop(p,s,true)
        this.p=fresh()
        Object.assign(s,initialState(),{time:8,bedside:undefined,computer:false,lights:{},climate:{}}) // 清除生活关联状态并保留同一共享对象。
        this.stage!.entry=1
        this.save(true);this.refresh();this.pause(false);this.camera.reset(this.p.yaw);break
      case 'reset':
        this.behavior.stop(p,s,true)
        if(p.swimming)p.outfit=p.beforePool
        p.swimming=false
        Object.assign(p,spawn) // 安全回到住宅门外。
        this.camera.reset(p.yaw);this.motion.stop();this.pause(false);break
      case 'temperature':case 'activity':return this.h.leave(id)
      case 'sky':{
        const skies=Object.keys(weather) as Weather[] // 依次遍历四种天气。
        s.weather=skies[(skies.indexOf(s.weather)+1)%skies.length] // 找到当前天气的后一项。
        this.refresh();this.save();break
      }
      case 'rate':p.rate=({1:2,2:5,5:10,10:1} as Record<number,number>)[p.rate];this.refresh();this.save();break
      case 'security':return this.h.security()
      case 'resolveAlert':
        if(!s.paused && activeAlert(s)){
          this.behavior.resolve(p,s)
          this.refresh()
        }
        break
      case 'interact':if(!this.hud.menu.length)this.interact();break
      default:this.close();this.execute(id)
    }
    if(!this.hud.menu.length)this.h.focus()
  }
  key(e:KeyboardEvent){
    if(e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return
    const key=e.code,ui=this.hud
    if(key==='Tab'||key==='Space'||key.startsWith('Arrow'))e.preventDefault() // 生活模式由键盘导航接管方向键、空格和 Tab。
    if(e.repeat)return
    if(key==='Space')return this.pause(!this.state.paused)
    if(key==='KeyR')return this.click('reset')
    if(key==='Escape'){
      if(ui.menu.length&&!this.state.paused)return this.close()
      return this.pause(true)
    }
    if(ui.menu.length){
      if(key==='ArrowDown'||key==='ArrowUp')return ui.select(key==='ArrowDown'?1:-1)
      const id=ui.menu[key==='Enter'?ui.index:Number(e.key)-1] // 将数字键转成从零开始的菜单索引。
      if(id)this.click(id)
      return
    }
    if(!this.ready)return
    const seated=this.behavior.job
    if(seated?.phase==='perform'&&seated.site.actions.includes('WatchTV')&&['Digit1','Digit2','Digit3'].includes(key)){
      const next=({Digit1:'LeanBack',Digit2:'WatchTV',Digit3:'ReadBook'} as Record<string,string>)[key]
      if(seated.action!==next){
        this.behavior.stop(this.p,this.state,true)
        seated.action=next;seated.elapsed=0;seated.fired=false
        this.behavior.job=seated
        this.camera.frame(next==='WatchTV'?-.55:-.78)
      }
      return
    }
    if(key==='KeyH')ui.root.classList.toggle('quiet') // 切换净屏。
    if(key==='KeyF')this.click('resolveAlert')
    if(key==='KeyE')this.interact()
    if(key==='Tab'&&!this.behavior.job&&this.list.length){
      this.target=this.list[(this.list.indexOf(this.target!)+1)%this.list.length] // 循环切换当前候选。
      this.selected=this.target.id
    }
  }
  tick(dt:number){
    if(!this.ready||this.state.paused||!this.stage)return
    const p=this.p,h=this.h,s=this.state,b=this.behavior
    const dir=input(h.keys,this.camera.yaw)
    const startX=p.x,startZ=p.z
    if(p.swimming&&p.needs[0]<12&&!b.job){
      this.hud.toast('体力较低，按 E 沿台阶安全上岸',1)
    }
    if(this.hud.menu.length)this.motion.stop()
    else if((dir.x||dir.z)&&b.job)b.stop(p,s)
    const running=p.needs[0]>8&&(h.keys.has('ShiftLeft')||h.keys.has('ShiftRight')) // 任一 Shift 按住且体力足够。
    if(!b.job&&!this.hud.menu.length){
      const targetSpeed = p.swimming ? .9 : running ? 3.2 : 1.7 // 米/秒。步行动画按实际速度调整播放速率。
      this.motion.move(p,dir,targetSpeed,dt,p.swimming?poolBlocked:this.hit)
    }
    const wasSwimming=p.swimming
    const old=b.job?.phase
    b.tick(p,s,dt,this.hit)
    const j=b.job,q=j?.site
    if(j?.phase==='enter'&&old!=='enter'&&q){
      const yaw:Record<string,number>={bed:1.10,single:-1.15,elder1:-.75,elder2:-2.30,desk:2.72,meal:-1.07,chair:-.58,south:-2.67,stove:-1.64,sink:-1.54,basin:1.23,shower:-.50,cold:-.70,closet:.35,book:2.54,
        flowers:1.11,west:-.72,pool:2.26,exit:2.26,lounge:1.15,tank:.91}
      if(j.seated||q.id in yaw)this.camera.frame(yaw[q.id]??(j.name==='WatchTV'?-.55:-.78),j.bed?.77:j.swimming?.42:.35)
    }
    const speed=wasSwimming===p.swimming?distance(p,{x:startX,z:startZ})/dt:0
    const moving=speed>.08
    const action=j?.phase==='perform'&&j.fired?j.name:p.swimming?(moving?'Swim':'SwimIdle'):moving?(speed>1.82?'Run':'Walk'):'Idle'
    const wet=s.irrigating
    const position=j?.position(p)??p
    if(!(j?.action==='Dawn'&&j.elapsed>1))advance(p,s,dt*p.rate,action,position)
    if(wet&&!s.irrigating)this.hud.toast('雨水储罐已空，灌溉停止')
    this.stage.draw(p,j,dt,speed,b.reaction,s.time,position)
    this.leaf=entryLeaf(this.stage.entry)
    this.camera.update(h.camera,this.stage.focus,dt,p.swimming)
    this.update-=dt;this.ui-=dt;this.saved+=dt
    if(!this.protectSave&&this.saved>12)this.save()
    if(this.update<=0)this.refresh()
    if(this.ui<=0){
      this.ui=.09
      if(!j&&!this.hud.menu.length)this.nearby()
      const obj=this.target
      h.outline(!j&&obj?h.house.getObjectByName(obj.node):undefined) // 复用设备轮廓边线。
      const prompt=j?'E　'+(j.phase==='perform'?'结束':'取消')+labels[j.action]+(j.phase==='perform'&&j.site.actions.includes('WatchTV')?' · 1 休息  2 电视  3 阅读':''):obj?'E　'+obj.name+' · '+labels[choices(obj,p,s)[0]]+(this.list.length>1?'　Tab 切换':''):p.swimming?'游向池边台阶上岸':p.needs[1]<25?'饥饿 · 去厨房准备食物':p.needs[2]<30?'清洁度偏低 · 去洗漱':''
      this.hud.draw(p,s,action,prompt,h.nav(),position)
    }
  }
}
