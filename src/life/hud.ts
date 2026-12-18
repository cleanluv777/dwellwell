import { activeAlert, energy, formatTime, currentIncident, rooms, weather, type State } from '../simulation.ts'
import { environment, space, type Player } from './model.ts'
import { labels } from './interaction.ts'
import type { Point } from './navigation.ts'
import './life.css'

const el=(id:string)=>document.getElementById('life-'+id)! // 按前缀定位生活界面元素。
const row=(id:string,value:string)=>{const e=el(id);if(e.textContent!==value)e.textContent=value}
const names=['体力','饱食','清洁','心情','舒适']
export class Hud {
  root=document.createElement('div') // 创建一次生活界面，退出后隐藏复用。
  menu:string[]=[]
  index=0
  private until=0
  constructor(click:(id:string)=>void){
    this.root.id='life-hud'
    this.root.hidden=true
    this.root.innerHTML=`
    <section class="vitals"><header><svg viewBox="0 0 40 40" width="35" height="35" aria-hidden="true"><circle cx="20" cy="20" r="20" fill="#e9e4c9"/><path fill="#498873" d="M5 34Q20 17 35 34Q20 46 5 34"/><ellipse cx="20" cy="18" rx="9" ry="11" fill="#eab18c"/><path fill="#392e29" d="M10 20Q6 5 20 5Q34 5 30 20L25 12 12 15Z"/><path d="M16 18v2m8-2v2" stroke="#392e29" stroke-width="2"/></svg><strong>虚拟住户</strong><small id="life-doing"></small></header>
    ${names.map((n,i)=>'<div>'+n+'<i><em id="life-bar'+i+'"></em></i><b id="life-v'+i+'"></b></div>').join('')}</section>
    <section class="time"><header><strong id="life-clock"></strong><button data-l="sky" id="life-sky"></button><button data-l="rate" id="life-rate"></button></header>
    <header><button data-l="security">中控</button><button data-l="save">保存</button><button data-l="pause" id="life-toggle">暂停</button><button data-l="exit">退出模拟</button></header></section>
    <section class="place"><strong id="life-room"></strong><span id="life-env"></span><span id="life-items"></span></section>
    <section class="power"><span id="life-power"></span><span id="life-water"></span></section>
    <div class="instructions"><button data-l="interact" id="life-prompt"></button>
    <span id="life-keys">WASD 移动　Shift 跑步　E 交互　Tab 切换　Esc 菜单</span></div>
    <div id="life-message" role="status" hidden></div>
    <button data-l="resolveAlert" id="life-alert" hidden></button>
    <section id="life-menu" hidden></section>` // 按属性数组生成进度条并拼接固定模板。
    this.root.onclick=e=>{
      const id=(e.target as HTMLElement).closest<HTMLElement>('[data-l]')?.dataset.l // 查找实际按钮。
      if(id)click(id)
    }
    document.querySelector('.viewport')!.append(this.root) // HUD 覆盖现有视口。
  }
  toast(text:string,seconds=3){
    row('message',text);el('message').hidden=false
    this.until=performance.now()+seconds*1000 // 现实时间控制提示消失。
  }
  show(title:string,items:string[],descriptions:Record<string,string>=labels){
    this.menu=items;this.index=0
    const box=el('menu')
    box.hidden=false
    box.innerHTML='<strong></strong>'+items.map((id,i)=>'<button data-l="'+id+'"><kbd>'+(i+1)+'</kbd>'+(descriptions[id]??id)+'</button>').join('') // 用内置操作名生成按键列表。
    box.firstElementChild!.textContent=title
    this.select(0)
  }
  select(step:number){
    this.index=(this.index+step+this.menu.length)%this.menu.length
    el('menu').querySelectorAll('button').forEach((b,i)=>b.classList.toggle('chosen',i===this.index)) // 仅高亮当前方向键选项。
  }
  close(){this.menu=[];el('menu').hidden=true}
  sync(p:Player,s:State){
    row('sky',weather[s.weather].label);row('rate',p.rate+'×');row('toggle',s.paused?'继续':'暂停')
  }
  draw(p:Player,s:State,action:string,prompt:string,nav:string,position:Point){
    const id=space(position),[temp,rh,dust]=environment(s,id),e=energy(s)
    const f=(x:number,n=0)=>x.toFixed(n) // 统一以 n 位小数展示环境和能源数据。
    for(const [i,n] of p.needs.entries()){ // 遍历五项当前值。
      const bar=el('bar'+i)
      bar.style.width=f(n)+'%';bar.style.background=n<20?'#f48669':n<45?'#ffca71':'#bfe9a5'
      row('v'+i,f(n))
    }
    row('doing',labels[action]??'互动')
    row('clock','第 '+p.day+' 天  '+formatTime(Math.floor(p.minute)/60)) // 取完整游戏分钟，避免提前显示次日。
    this.sync(p,s)
    row('room',rooms.find(r=>r.id===id)?.name??(id==='pool'?'泳池':id==='garage'?'车库':'庭院')) // 按房间标识取中文名称。
    row('env',f(temp,1)+' °C　湿度 '+f(rh)+'%　PM2.5 '+f(dust)+' µg/m³')
    row('items',(p.book?'随身书籍　':'')+(p.holding?'水壶 '+f(p.can,1)+' L　':'')+({raw:'新鲜食材',clean:'洗净的食材',meal:'餐盘 · '+f(p.portion*100)+'%',empty:''})[p.food])
    row('power','用电 '+f(e.load,2)+'　光伏 '+f(e.solar,2)+'　电网 '+f(e.grid,2)+' kW')
    row('water','储水 '+f(p.tank)+' L　生活用水 '+f(p.water,1)+' L　'+f(p.kwh,2)+' kWh')
    row('prompt',prompt|| (nav==='locked'?'WASD  自由探索':nav==='fallback'||nav==='touch'?'按住拖动调整视角':'点击画面锁定鼠标'))
    el('prompt').hidden=!!this.menu.length||(!prompt&&nav==='locked')
    el('alert').hidden=!activeAlert(s)
    if(activeAlert(s)){
      const event=currentIncident(s)
      row('alert',event.label+' · '+(s.alert==='pending'?event.action:event.finish)+'　F')
    }
    if(performance.now()>this.until)el('message').hidden=true // 提示到期后隐藏。
  }
}
