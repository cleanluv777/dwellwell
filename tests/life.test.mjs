import test from 'node:test'
import assert from 'node:assert/strict'
import boxes from '../public/models/collisions.json' with {type:'json'}
import { blocked, extras, entryLeaf, radius, route, spawn, Motion, input, distance, segment } from '../src/life/navigation.ts'
import { advance, fresh, refill, pour, incident } from '../src/life/model.ts'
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
  ok(hit(.37,-4.5));ok(hit(2.05,2.1));ok(hit(-3.25,4.0))
  ok(!hit(.8,2.0));ok(blocked([entryLeaf(0)],1.2,-6.04,false,radius))
  ok(blocked([],6.8,-11.5,true,radius));ok(!blocked([],6.8,-11.5,false,radius))
  eq(route(spawn,{x:.37,z:-4.5},hit),null)
})
test('墙后目标被剔除、超距无交互、碰撞后停止迈步',()=>{
  const {p,s}=setup()
  p.x=1.0;p.z=-5.0
  const wall=(x,z)=>blocked(boxes,x,z,false,.03) // 取全部新户型墙体。
  ok(!candidates(p,s,0,wall).some(t=>t.id==='primary')) // 验证隔墙不可操作。
  p.x=11;p.z=6;eq(candidates(p,s,0,wall),[])
  const m=new Motion()
  p.x=-.6;p.z=3.0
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
  act('stove','Cook');eq(p.food,'meal');ok(!s.env.cooking)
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
  Object.assign(s.env,{cooling:true,cooking:true,shower:true,purifier:true}) // 同时打开多种设备。
  close(energy(s).load-base,2.86) // 空调 0.95 + 烹饪 1.5 + 淋浴 0.35 + 净化 0.06 kW。
  p.x=0;p.z=2
  advance(p,s,10,'Shower')
  eq(p.water,70);ok(s.climate.bath[1]>0&&s.climate.kitchen[2]>0&&s.climate.living[2]<0&&s.climate.living[0]<0)
  const o={...layerDefaults(),logs:p,source:'today'}
  const field=roomField(rooms[0],'activity',scenario(s,o,.8))
  eq(field.total,600);ok(field.sample(0,2)>field.sample(-3,2))
  const pm=s.climate.kitchen[2]
  Object.assign(s.env,{hood:true,shower:false,vent:true}) // 测试排风及降尘。
  advance(p,s,12,'Idle');ok(s.climate.bath[1]<0&&s.climate.kitchen[2]<pm)
  s.env.hood=false;advance(p,s,35,'Cook');eq(s.incident,'smoke');eq(s.alert,'pending')
  incident(s,p,'pool');incident(s,p,'assistance');eq(s.incident,'smoke')
  alarmAction(s,'confirm');alarmAction(s,'clear');advance(p,s,1,'Idle');eq(s.incident,'assistance')
})
test('存档字段迁移及损坏拒绝',()=>{
  const {p,s}=setup()
  p.version=1;eq(restore({player:p,house:s}).player.version,2)
  p.tank=-1
  assert.throws(()=>restore({player:p,house:s})) // 非法储水量必须拒绝。
})

test('自动返岸按 60 Hz 绕过台阶，低体力远游可中断并继续，上岸恢复衣物',()=>{
  for(const [x,z,cancel] of [[-6.3,-11.4,false],[-8.0,-10.6,true]]){
    const {p,s,b}=setup()
    Object.assign(p,{x,z,swimming:true,beforePool:'Night',outfit:'Swimwear'}) // 从两个水中起点出发。
    if(cancel)p.needs[0]=8
    const start=()=>{
      eq(candidates(p,s,0,hit),[poolExit])
      b.start(p,poolExit,'ExitPool',hit)
      eq(b.job?.phase,'approach')
    }
    start()
    let violations=0,steps=0
    while(b.job?.phase==='approach'&&steps++<600){
      const a={x:p.x,z:p.z}
      b.tick(p,s,1/60,hit)
      // 独立按水域几何验收，每帧细分十段，覆盖拐角切线。
      for(let i=1;i<=10;i++){
        const u=a.x+(p.x-a.x)*i/10,v=a.z+(p.z-a.z)*i/10
        if(u< -8.58||u> -2.28||v< -13.28||v> -10.12||u< -6.69&&v< -11.68){violations++;break}
      }
      if(cancel&&steps===20){
        b.stop(p,s);eq(b.job,undefined);ok(p.swimming);eq(p.outfit,'Swimwear')
        start()
      }
    }
    eq(violations,0);eq(b.job?.phase,'align');close(distance(p,poolExit),0)
    for(let i=0;i<240&&b.job;i++)b.tick(p,s,1/60,hit)
    ok(!p.swimming);eq(p.outfit,'Night');close(distance(p,poolExit.end),0)
  }
})

test('家庭预设、尚未载入、空记录和跨日的玩家热力各自独立',()=>{
  const {p,s}=setup(),o=layerDefaults()
  const field=(source,room=rooms[0])=>roomField(room,'activity',scenario(s,{...o,source},1))
  const familyTotal=field('family').total
  ok(familyTotal>0)
  for(const source of ['today','all'])for(const room of rooms){
    eq(field(source,room).total,0);eq(field(source,room).sample(0,2),0)
  }
  o.logs=p
  eq(field('today').total,0)
  p.x=0;p.z=2;p.minute=1439;advance(p,s,3,'Idle')
  eq(field('today').total,120);eq(field('all').total,180);eq(field('family').total,familyTotal)
})

test('损坏的队列、累计值、轨迹、设备及持续动作均在应用前拒绝',()=>{
  const bad=[
    p=>p.pending=null,p=>p.kwh='oops',p=>p.pending=['bad'],p=>p.grid=Infinity,p=>p.solar=-1,
    p=>p.all.trail=[null],p=>p.today.actions.Walk='x',p=>p.today.cells.a={x:0,z:0,seconds:1},
    p=>p.rest={id:'desk',action:'Sleep',elapsed:1,wake:0},p=>p.rest={id:'bed',action:'Sleep',elapsed:NaN,wake:0},
    (p,s)=>s.env.cooling='yes',(p,s)=>s.lights={living:{}},(p,s)=>s.climate={bath:[0,null,1]},
    (p,s)=>s.roomModes=null,(p,s)=>s.alert='bogus',p=>p.beforePool='bad',p=>p.needs=null
  ]
  const accepted=[]
  for(const change of bad){
    const {p,s}=setup();change(p,s)
    try{restore({player:p,house:s})}catch{continue}
    accepted.push(String(change)) // 列出通过校验的异常变体，便于定位。
  }
  eq(accepted,[])
})

test('旧版存档补齐可选统计，保留已有数值和有效持续动作',()=>{
  const {p,s,act}=setup()
  act('desk','UseComputer',3)
  p.version=1;delete p.kwh;delete p.pending;delete p.all
  const {player}=restore({player:p,house:s})
  eq(player.version,2);eq(player.kwh,0);eq(player.pending,[]);eq(player.all.trail,[])
  eq(player.rest.action,'UseComputer');eq(player.today,p.today)
  advance(player,s,1,'UseComputer');ok(player.kwh>0)
})

test('二次返修 残缺旧版存档在迁移前按必需字段拒绝',()=>{
  const {p,s}=setup()
  for(const player of [{version:1},{version:1,day:1,minute:480}]){
    assert.throws(()=>restore({player,house:s})) // 缺失行走、属性等核心字段不得由默认值补齐。
  }
  const missing={...p,version:1};delete missing.tank
  assert.throws(()=>restore({player:missing,house:s})) // 核心数值字段缺失或类型不符同样拒绝。
  assert.throws(()=>restore({player:{...p,version:1,pending:null},house:s})) // 显式异常值不能借迁移绕过校验。
  const valid={...p,version:1};delete valid.kwh;delete valid.pending;delete valid.all
  const {player}=restore({player:valid,house:s})
  eq([player.version,player.kwh,player.pending,player.all.trail],[2,0,[],[]])
  eq(player.today,p.today)
})

test('后加字段在旧档中按默认值迁移，核心字段与异常类型仍拒绝',()=>{
  const {p,s}=setup()
  const early={...p};delete early.book // 57bc6a2 之前写出的 v2 存档没有 book。
  const a=restore({player:early,house:s})
  eq([a.player.book,a.player.version],[false,2])
  const old={...p,version:1};delete old.book;delete old.kwh;delete old.pending;delete old.all
  const b=restore({player:old,house:s})
  eq([b.player.book,b.player.kwh,b.player.pending,b.player.all.trail],[false,0,[],[]])
  assert.throws(()=>restore({player:{...p,book:'yes'},house:s})) // 显式异常类型不得由默认值掩盖。
  const partial={...p,version:1};delete partial.book;delete partial.needs
  assert.throws(()=>restore({player:partial,house:s})) // 核心字段缺失仍然拒绝。
})

test('1.4 新增住宅字段在旧档中按默认值迁移，残缺或异常值仍拒绝',()=>{
  const {p,s}=setup()
  const old={...s};delete old.env;delete old.presence;delete old.presenceAuto
  delete old.windowOpen;delete old.kitchenWindowOpen
  const {house}=restore({player:p,house:old})
  eq([house.env.cooking,house.env.cooling,house.env.showerOld,house.presenceAuto,house.presence.service],[false,false,false,true,true])
  eq([house.windowOpen,house.kitchenWindowOpen],[true,true])
  eq([house.outdoorTemp,house.ac.living],[24,'off'])
  assert.throws(()=>restore({player:p,house:{...s,env:{cooling:true}}})) // 不完整的设备集合视为损坏。
  assert.throws(()=>restore({player:p,house:{...s,outdoorTemp:41}})) // 室外温度越界。
  assert.throws(()=>restore({player:p,house:{...s,ac:{...s.ac,primary:'fan'}}})) // 空调只能关闭/制冷/制热。
  const oldAc={...s.ac};for(const id of ['bath','room2','room3','room7','oldbath','dining'])delete oldAc[id]
  const migrated=restore({player:p,house:{...s,ac:oldAc}}).house
  eq([migrated.ac.dining,migrated.ac.bath,migrated.ac.oldbath],['off','off','off']) // 五台空调的旧档补六台卫浴/餐厅空调。
  assert.throws(()=>restore({player:p,house:{...s,presence:{living:true}}})) // 三个实体传感器必须齐备。
  assert.throws(()=>restore({player:p,house:{...s,presenceAuto:'yes'}}))
})

test('旧户型泳池存档迁到新台阶，保留进度与衣物并能上岸',()=>{
  const house=initialState()
  delete house.assistPoint
  delete house.windows
  delete house.env.showerOld
  house.presence={living:true,primary:false,study:false}
  for(const [x,z] of [[-7.71,7.78],[-4,7.1],[-7.72,8.45]]){
    const player={...fresh(),x,z,swimming:true,day:12,outfit:'Swimwear',beforePool:'Night'}
    const raw={player,house:structuredClone(house)}
    const {player:p,house:s}=restore(raw)
    eq([p.x,p.z,p.swimming,p.day,p.outfit,p.beforePool],[poolExit.x,poolExit.z,true,12,'Swimwear','Night'])
    eq([raw.player.x,raw.player.z],[x,z])
    const b=new Behavior(()=>{})
    b.start(p,poolExit,'ExitPool',hit)
    for(let i=0;i<180&&b.job;i++)b.tick(p,s,1/30,hit)
    eq([p.swimming,p.outfit,p.day],[false,'Night',12])
    assert.throws(()=>restore({player,house:initialState()})) // 新档不接受旧坐标。
  }
  for(const [x,z] of [[-7.7,7.2],[-4,8.6],[0,0],[NaN,7.5]]){
    assert.throws(()=>restore({player:{...fresh(),x,z,swimming:true},house:structuredClone(house)}))
  }
})

test('生活模式的床头呼叫不沿用上次安全演示的地点',()=>{
  const {s,p}=setup()
  s.assistPoint='oldbath'
  incident(s,p,'assistance')
  eq([s.incident,s.assistPoint,s.alert],['assistance','room4','pending'])
})

test('四张床从两侧可选，绕过床角到床尾，存档可恢复且起身后站位可用',()=>{
  const wall=(x,z)=>blocked(all,x,z,false,.035)
  for(const [id,points] of Object.entries({
    bed:[[5.35,2.45],[5.50,4.82],[6.1,2.45]],
    single:[[3.13,-1.58],[4.91,-1.64],[3.06,-1.60]],
    elder1:[[-5.35,-5.25],[-5.40,-2.58]],
    elder2:[[-5.35,2.31],[-5.4,4.97]],
  })){
    for(const [x,z] of points){
      const {s,p,b}=setup()
      Object.assign(p,{x,z})
      const q=candidates(p,s,0,wall).find(q=>q.id===id)
      ok(q&&!hit(x,z),id+' 站位 '+x+','+z)
      eq(choices(q,p,s),['Sleep','Dawn','wake'])
      b.start(p,q,'Sleep',hit)
      for(let t=0;t<720&&!p.rest;t++){
        b.tick(p,s,1/60,hit)
        ok(!hit(p.x,p.z),id+' 自动走位碰撞')
      }
      eq(p.rest?.id,id)
      const save=restore({player:p,house:s})
      b.restore(save.player)
      ok(b.job.bed&&b.job.site.id===id)
      b.stop(save.player,save.house)
      for(let t=0;t<90&&b.job;t++)b.tick(save.player,save.house,1/30,hit)
      ok(!b.job&&!hit(save.player.x,save.player.z))
      eq(save.house.roomModes,initialState().roomModes)
    }
  }
})
test('隔壁房间不能选到床，老人呼叫器和床头灯仍能直接操作',()=>{
  const {s,p}=setup()
  for(const [x,z] of [[5.2,.8],[-5.8,-1.58],[2.06,-2.9]]){
    Object.assign(p,{x,z})
    ok(!candidates(p,s,0,()=>false).some(q=>q.bed))
  }
  for(const id of ['help','bedlight','studyLight']){
    const q=sites.find(q=>q.id===id)
    Object.assign(p,{x:q.x,z:q.z,yaw:q.yaw})
    const list=candidates(p,s,Math.PI-q.yaw,()=>false)
    eq(list[0].id,id)
    ok(list.some(q=>q.bed))
  }
})
