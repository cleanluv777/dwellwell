import test from 'node:test'
import assert from 'node:assert/strict'
import boxes from '../public/models/collisions.json' with {type:'json'}
import { blocked, extras, entryLeaf, radius, route, spawn, Motion, input, distance, segment } from '../src/life/navigation.ts'
import { advance, fresh, newDevices, refill, pour, incident } from '../src/life/model.ts'
import { sites, choices, candidates, poolExit } from '../src/life/interaction.ts'
import { Behavior } from '../src/life/behavior.ts'
import { initialState, energy, alarmAction } from '../src/simulation.ts'
import { restore } from '../src/life/storage.ts'
import { layerDefaults, roomField, scenario } from '../src/layerData.ts'
import { rooms } from '../src/simulation.ts'

const all=boxes.concat(extras,[entryLeaf(1)]) // 组合完整陆地障碍列表。
const hit=(x,z)=>blocked(all,x,z,false,radius)
const ok=(v,m)=>assert.ok(v,m) // 检验条件并附带场景标识。
const eq=(v,w)=>assert.deepEqual(v,w) // 深比较实测值与期望值。
const close=(a,b,e=.00001)=>ok(Math.abs(a-b)<e,a+' ≠ '+b) // 校验数值绝对误差小于 e。
function setup(){
  const s=initialState(),p=fresh(),b=new Behavior(()=>{})
  s.appliances=newDevices()
  function act(id,action,seconds=18){
    const q=id==='exit'?poolExit:sites.find(t=>t.id===id) // 取要测试的准备点。
    Object.assign(p,{x:q.x,z:q.z,yaw:q.yaw}) // 固定起始位姿以隔离行为测试。
    ok(choices(q,p,s).includes(action),action) // 必须来自真实可选菜单。
    b.start(p,q,action,hit)
    ok(b.job,id)
    for(let i=0;i<seconds*30&&b.job;i++){
      b.tick(p,s,1/30,hit)
      advance(p,s,1/30,b.job?.fired?b.job.name:'Idle')
    }
  }
  return {s,p,b,act}
}
test('四向、归一化、反向抵消与不同帧率的真实位移',()=>{
  const key=(...codes)=>input(new Set(codes),0) // 模拟同时按下多键。
  eq(key('KeyW'),{x:0,z:-1});eq(key('KeyD'),{x:1,z:0})
  eq(key('KeyS'),{x:0,z:1});eq(key('KeyA'),{x:-1,z:-0})
  eq(key('KeyW','KeyS'),{x:0,z:0})
  const diagonal=key('KeyW','KeyD')
  close(distance(diagonal,{x:0,z:0}),1)
  for(const fps of [12,30,60,144]){
    const p={...spawn},m=new Motion()
    let d=0
    for(let i=0;i<fps;i++)d+=m.move(p,diagonal,3.2,1/fps,()=>false)
    close(d,2.92,.025);close(d,distance(spawn,p))
  }
})
test('开放车库和入户门时所有准备点可达，平滑路径逐段不穿墙',()=>{
  for(const q of sites){
    const path=route(spawn,q,hit,48000)
    ok(path,q.id)
    let last=spawn
    for(const t of path){ok(segment(last,t,hit),q.id);last=t}
  }
  ok(hit(-.1,1.27));ok(hit(2.45,2.1));ok(hit(-6.5,1))
  ok(!hit(2.4,4.1));ok(blocked([entryLeaf(0)],2.4,4.1,false,radius))
  ok(blocked([],8.6,3.75,true,radius));ok(!blocked([],8.6,3.75,false,radius))
  eq(route(spawn,{x:2.45,z:2},hit),null)
})
test('墙后目标被剔除、超距无交互、碰撞后停止迈步',()=>{
  const {p,s}=setup()
  p.x=-2.61;p.z=-.3
  const wall=(x,z)=>blocked(boxes.slice(7,28),x,z,false,.03) // 取房屋隔墙。
  ok(!candidates(p,s,0,wall).some(t=>t.id==='primary')) // 验证隔墙不可操作。
  p.x=11;p.z=6;eq(candidates(p,s,0,wall),[])
  const m=new Motion()
  p.x=2.45;p.z=3.5
  for(let i=0;i<20;i++)m.move(p,{x:0,z:-1},1.7,.1,hit)
  eq(m.move(p,{x:0,z:-1},1.7,.1,hit),0)
})
test('就座、恢复、退出与一次性开关事件',()=>{
  const {s,p,b,act}=setup()
  act('sofa','WatchTV',3);eq(s.roomModes.living,'cinema');ok(p.rest)
  const other=setup()
  other.b.restore(p);eq(other.b.job.phase,'perform')
  b.stop(p,s);for(let i=0;i<15;i++)b.tick(p,s,.1,hit)
  eq(p.rest,null);eq(b.job,undefined)
  act('living','light',.35);b.stop(p,s);eq(s.lights,undefined)
  act('living','light');eq(s.lights.living.brightness,0)
  act('bed','Sleep',5);eq(p.outfit,'Night');eq(s.roomModes.primary,'sleep')
})
test('食材互斥、洗菜、烹饪、进餐中断与份量守恒',()=>{
  const {s,p,b,act}=setup()
  act('cold','PickUp');eq(p.food,'raw')
  act('sink','WashFood');eq(p.food,'clean');ok(p.water>0)
  act('stove','Cook');eq(p.food,'meal');ok(!s.appliances.cooking)
  const before=p.minute
  p.needs[1]=15;act('meal','Eat',5);b.stop(p,s,true)
  ok(p.portion<1&&p.portion>0)
  act('meal','Eat');eq(p.food,'empty');eq(p.portion,0);close(p.needs[1],70-(p.minute-before)*3.18/60)
})
test('泳池进出恢复原衣物，装水、灌溉和手动浇花使用独立收支',()=>{
  const {p,s,act}=setup()
  p.outfit='Night';act('pool','EnterPool');ok(p.swimming);eq(p.outfit,'Swimwear')
  act('exit','ExitPool');ok(!p.swimming);eq(p.outfit,'Night')
  act('tank','can');act('tank','FillCan');close(p.can,5);close(p.tank,115)
  act('flowers','WaterPlants');close(p.can,0);close(p.poured,5);close(p.tank,115)
  p.tank=1.5;refill(p,8);pour(p,10);close(p.tank+p.can+p.poured,6.5)
  p.tank=10;s.irrigating=true;advance(p,s,2,'Idle');eq(p.tank,0);eq(p.irrigated,10);ok(!s.irrigating)
  s.weather='rain';advance(p,s,90,'Idle');eq(p.tank,500)
})
test('暂停、跨日、光伏归零、能量积分、日统计切分与睡到次日',()=>{
  const {p,s,act}=setup()
  s.paused=true;advance(p,s,120,'Run');eq(p.minute,480);eq(p.kwh,0)
  s.paused=false;p.minute=1410;advance(p,s,60,'Run')
  eq(p.day,2);eq(p.minute,30);eq(energy(s).solar,0)
  close(p.kwh,energy(s).load);close(p.today.actions.Run,1800);close(p.all.actions.Run,3600)
  p.minute=1320;act('single','Dawn',16)
  eq(p.day,3);close(p.minute,420,3)
  ok(p.needs.every(v=>v>=0&&v<=100)) // 所有属性都在有效区间。
})
test('空调、淋浴、排风、烟雾、净化及热力数据',()=>{
  const {p,s}=setup()
  const base=energy(s).load
  Object.assign(s.appliances,{cooling:true,cooking:true,shower:true,purifier:true}) // 同时打开多种设备。
  close(energy(s).load-base,4.695)
  p.x=0;p.z=2
  advance(p,s,10,'Shower')
  eq(p.water,70);ok(s.climate.bath[1]>0&&s.climate.kitchen[2]>0&&s.climate.living[2]<0&&s.climate.living[0]<0)
  const o={...layerDefaults(),logs:p,source:'today'}
  const field=roomField(rooms[0],'activity',scenario(s,o,.8))
  eq(field.total,600);ok(field.sample(0,2)>field.sample(-3,2))
  const pm=s.climate.kitchen[2]
  Object.assign(s.appliances,{hood:true,shower:false,vent:true}) // 测试排风及降尘。
  advance(p,s,12,'Idle');ok(s.climate.bath[1]<0&&s.climate.kitchen[2]<pm)
  s.appliances.hood=false;advance(p,s,35,'Cook');eq(s.incident,'smoke');eq(s.alert,'pending')
  incident(s,p,'pool');incident(s,p,'assistance');eq(s.incident,'smoke')
  alarmAction(s,'confirm');alarmAction(s,'clear');advance(p,s,1,'Idle');eq(s.incident,'assistance')
})
test('存档字段迁移及损坏拒绝',()=>{
  const {p,s}=setup()
  p.version=1;eq(restore({player:p,house:s}).player.version,2)
  p.tank=-1
  assert.throws(()=>restore({player:p,house:s})) // 非法储水量必须拒绝。
})
