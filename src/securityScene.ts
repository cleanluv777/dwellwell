import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { activeAlert, alerts, currentIncident, incidents, type State } from './simulation'
import { ground } from './life/navigation'
import { guardZone, poolRisk, timeLabel } from './security'

export class WallConsole extends THREE.Group {
  private canvas = document.createElement('canvas')
  private texture = new THREE.CanvasTexture(this.canvas)
  private last = ''

  constructor() {
    super()
    this.name = 'LivingPanel'
    // 电视墙右侧展示柜的两层横梁之间，屏幕朝西。
    this.position.set(1.598, 1.70, 3.96)
    this.rotation.y = -Math.PI / 2
    this.canvas.width = 960
    this.canvas.height = 540
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.anisotropy = 4
    const frame = new THREE.Mesh(new RoundedBoxGeometry(.77,.46,.12,3,.025),
      new THREE.MeshStandardMaterial({color:0x283933, roughness:.5}))
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(.72,.405),
      new THREE.MeshBasicMaterial({map:this.texture,toneMapped:false}))
    panel.position.z = .061
    this.add(frame,panel)
  }

  draw(s:State) {
    const key = [s.alarmAt,s.alert,s.incident,s.assistPoint].join('/')
    if (key === this.last) return
    this.last = key
    const ctx = this.canvas.getContext('2d')!
    const active = activeAlert(s)
    const status = active ? alerts[s.alert] : '监测正常'
    const accent = active ? '#ffc2ad' : '#c5eeab'
    const bg = ctx.createLinearGradient(0,0,960,540)
    bg.addColorStop(0,active?'#7c3027':'#1d493c')
    bg.addColorStop(1,active?'#401f1c':'#102c27')
    ctx.fillStyle = bg
    ctx.fillRect(0,0,960,540)
    const line = (text:string,x:number,y:number,size:number,color='#fffdf5') => {
      ctx.fillStyle = color
      ctx.font = '600 '+size+'px "PingFang SC",sans-serif'
      ctx.fillText(text,x,y)
    }
    line('全屋安全中控',54,82,40)
    line('●  '+status,685,82,36,accent)
    ctx.fillStyle = '#ffffff33'
    ctx.fillRect(54,122,850,2)
    line(active ? incidents[s.incident].label : '住宅安全',54,260,88)
    line(active ? currentIncident(s).location+'   ·   '+timeLabel(s.alarmAt!) : '紧急求助   /   烟雾   /   泳池   /   车库',54,346,41,accent)
    line(active ? '查看并处理报警   →' : '打开控制屏   →',54,482,39)
    this.texture.needsUpdate = true
  }
}

// 演示人物与生活模式中的住户分开，成人独自游泳不构成儿童越界。
function visitor(child:boolean) {
  const root = new THREE.Group()
  const shirt = child ? 0xffb331 : 0x297cad
  const skin = 0xe6a376
  const part = (parent:THREE.Group, color:number, size:number[], x:number,y:number,z=0) => {
    const [w,h,d] = size
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(w,h,d,2,Math.min(w,h,d)*.36),
      new THREE.MeshStandardMaterial({color,roughness:.82}))
    mesh.position.set(x,y,z)
    mesh.castShadow = true
    parent.add(mesh)
  }
  part(root,shirt,[.32,.46,.21],0,.68)
  part(root,skin,[.29,.31,.27],0,1.04)
  part(root,0x382e28,[.31,.16,.30],0,1.155,.01)
  const joints = [-1,1].map(side=>{
    const leg = new THREE.Group(), arm = new THREE.Group()
    root.add(leg,arm)
    leg.position.set(side*.083,.49,0)
    arm.position.set(side*.196,.845,0)
    part(leg,0x273f60,[.14,.43,.16],0,-.205)
    part(leg,0xf3f4ea,[.15,.105,.23],0,-.44,-.025)
    part(arm,shirt,[.11,.17,.15],0,-.04)
    part(arm,skin,[.095,.255,.105],0,-.225)
    part(root,0x382e28,[.025,.033,.012],side*.066,1.04,-.136)
    return {leg,arm,side}
  })
  root.scale.setScalar(child?1:1.38)
  return {root, place(z:number,stride:number) {
    const x = child ? -4.12 : -3.23
    root.position.set(x,ground(x,z),z)
    for(const {arm,leg,side} of joints) {
      leg.rotation.x = stride*side*.42
      arm.rotation.x = -stride*side*.38
    }
  }}
}

export class PoolWatch extends THREE.Group {
  private child = visitor(true)
  private guardian = visitor(false)
  private paint = new THREE.MeshBasicMaterial({color:0xffb52e,toneMapped:false})
  private progress = 0
  private alarmAt?: number
  private accompanied = false
  running = false

  constructor() {
    super()
    this.name = 'PoolWatch'
    this.visible = false
    const {west,east,south} = guardZone
    const line = new THREE.Mesh(new THREE.PlaneGeometry(.28,.115),this.paint)
    line.rotation.x = -Math.PI/2
    for(let x=west+.14;x<east;x+=.4) {
      const dash = line.clone()
      dash.position.set(x,.107,south)
      this.add(dash)
    }
    this.add(this.child.root,this.guardian.root)
  }

  start(accompanied:boolean) {
    this.accompanied = accompanied
    this.running = true
    this.progress = 0
  }

  update(state:State,dt:number,finish:(risk:boolean)=>void) {
    const alarm = state.incident==='pool' && activeAlert(state)
    const demo = state.incident==='pool' && state.mode==='safety'
    if(!demo || activeAlert(state)) this.running = false
    this.visible = demo || alarm
    if(!this.visible) return
    this.paint.color.set(alarm ? 0xf74a35 : 0xffb52e)
    if (alarm && this.alarmAt !== state.alarmAt) {
      this.alarmAt = state.alarmAt
      this.progress = 1
    }
    const returning = alarm && state.alert==='confirmed'
    this.child.root.visible = this.running || alarm
    this.guardian.root.visible = this.running && this.accompanied
    if(!this.child.root.visible) return
    if (this.running) this.progress = Math.min(1,this.progress+dt/2.35)
    else if (returning) this.progress = Math.max(0,this.progress-dt/1.85)
    this.child.root.rotation.y = returning ? Math.PI : 0
    const z = -7.85 - this.progress*1.84
    const stride = this.running || returning ? Math.sin(this.progress*Math.PI*6) : 0
    this.child.place(z,stride)
    this.guardian.place(z+.15,-stride)
    if(!this.running) return
    const risk = poolRisk(this.child.root.position,this.accompanied?[this.guardian.root.position]:[])
    if(risk || this.progress===1) {
      this.running = false
      if (!risk) this.progress = 0
      finish(risk)
    }
  }
}
