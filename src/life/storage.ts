import { acIds, airflowDoors, airflowMechanical, alerts, assistancePoints, home, incidents, initialState, layers, modes, presets, rooms, sensorRooms, smartRooms, sunSeasons, weather, windowIds, type State } from '../simulation.ts'
import { history, outfitNames, type History, type Player, type Sample } from './model.ts'
import { labels, poolExit, sites } from './interaction.ts'
import { persistent } from './behavior.ts'
import { poolBlocked } from './navigation.ts'

export type Save={player:Player,house:State}
const record=(v:unknown)=>!!v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype // 只接收普通对象。
const key=(table:object,v:unknown)=>typeof v==='string'&&Object.hasOwn(table,v) // 只允许表中自有的字符串键。
const finite=(v:number)=>Number.isFinite(v) // 排除非数值和非有限值。
const range=(v:number,min=0,max=Infinity)=>finite(v)&&v>=min&&v<=max
const minute=(v:number)=>range(v)&&v<1440
const day=(v:number)=>Number.isSafeInteger(v)&&v>=1 // 天数必须是正的安全整数。
const flag=(v:unknown)=>typeof v==='boolean'
const entries=Object.entries // 逐项校验动态字典的键和值。
const roomIds=rooms.map(r=>r.id) // 从住宅配置读取合法房间名。
function validSample(v:Sample){
  return record(v)&&finite(v.x)&&finite(v.z)&&range(v.seconds)&&day(v.day)&&minute(v.minute)
    &&(roomIds.includes(v.room)||['yard','garage','pool'].includes(v.room))&&key(labels,v.action) // 室内及室外区域。
}
function validHistory(h:History){
  return record(h)&&record(h.actions)&&record(h.cells)&&Array.isArray(h.trail)&&h.trail.length<=512 // 限制轨迹缓冲区长度。
    &&entries(h.actions).every(([id,t])=>key(labels,id)&&range(t)) // 行为累计秒数。
    &&entries(h.cells).every(([,v])=>validSample(v))&&[...h.trail].every(validSample) // 展开稀疏数组以检查空洞。
}
function validPlayer(p:Player,legacy=false){
  const r=p.rest
  if(r!==null){
    if(!record(r)||p.swimming||!range(r.elapsed)||!range(r.wake)||!persistent.includes(r.action))return false // 可恢复的持续动作。
    if(!sites.some(q=>q.id===r.id&&q.actions.includes(r.action)))return false // 动作与家具必须匹配。
  }
  // 旧版只允许缺少后来加入的三项统计；字段存在时仍按当前规则校验，显式异常值不补默认值。
  const stats=legacy
    ?(!Object.hasOwn(p,'kwh')||range(p.kwh))
      &&(!Object.hasOwn(p,'pending')||Array.isArray(p.pending)&&p.pending.length<=4&&[...p.pending].every(id=>key(incidents,id)))
      &&(!Object.hasOwn(p,'all')||validHistory(p.all))
    :range(p.kwh)&&Array.isArray(p.pending)&&p.pending.length<=4&&[...p.pending].every(id=>key(incidents,id))&&validHistory(p.all)
  return range(p.x,-11.50,11.50)&&range(p.z,-13.55,9.95)&&finite(p.yaw)&&(!p.swimming||!poolBlocked(p.x,p.z))
    &&minute(p.minute)&&day(p.day)&&[1,2,5,10].includes(p.rate) // 支持的模拟倍率。
    &&range(p.tank,0,500)&&range(p.can,0,5)&&range(p.soil,0,100)&&range(p.portion,0,1)
    &&range(p.setpoint,17,28)&&range(p.exposure,0,45)
    &&[p.grid,p.solar,p.irrigated,p.water,p.poured].every(v=>range(v)) // 其余累计量始终必填且非负。
    &&stats
    &&[p.book,p.holding,p.entry,p.swimming].every(flag) // 道具和移动状态。
    &&key(outfitNames,p.outfit)&&key(outfitNames,p.beforePool)&&['empty','raw','clean','meal'].includes(p.food) // 服装与食材枚举。
    &&Array.isArray(p.needs)&&p.needs.length===5&&[...p.needs].every(v=>range(v,0,100)) // 五项属性。
    &&validHistory(p.today)
}
function validHouse(s:State){
  const {roomModes,presence,env,bedside,lights,climate,sleepTimers,windows,ac,outdoorTemp}=s
  if(!record(roomModes)||entries(roomModes).length!==3||
    !entries(roomModes).every(([id,mode])=>key(smartRooms,id)&&key(home,mode)))return false // 三个房间的模式。
  if(!record(env)||!entries(initialState().env).every(([id])=>flag(env[id as keyof State['env']])))return false // 六项环境设备。
  if(!record(windows)||entries(windows).length!==windowIds.length||
    !entries(windows).every(([id,v])=>windowIds.includes(id as typeof windowIds[number])&&flag(v)))return false // 十扇可控窗。
  if(!finite(outdoorTemp)||!range(outdoorTemp,0,40))return false
  if(!record(ac)||entries(ac).length!==acIds.length||
    !entries(ac).every(([id,v])=>acIds.includes(id as typeof acIds[number])&&['off','cool','heat'].includes(v as string)))return false // 五台空调。
  if(!record(presence)||entries(presence).length!==3||
    !entries(presence).every(([id,v])=>key(sensorRooms,id)&&flag(v)))return false // 三个实体传感器。
  if(sleepTimers!==undefined&&(!record(sleepTimers)||!entries(sleepTimers).every(([id,t])=>key(smartRooms,id)&&finite(t as number))))return false
  if(bedside!==undefined&&(!record(bedside)||!flag(bedside.primary)||!flag(bedside.study)))return false
  if(lights!==undefined&&(!record(lights)||!entries(lights).every(([id,l])=> // 逐室检查亮度、色温和开帘比例。
    key(smartRooms,id)&&record(l)&&range(l.brightness,0,100)&&range(l.kelvin,1,10000)&&range(l.curtain,0,100))))return false
  if(climate!==undefined&&(!record(climate)||!entries(climate).every(([id,d])=> // 温湿度及颗粒物偏移可以为负。
    roomIds.includes(id)&&Array.isArray(d)&&d.length===3&&[...d].every(finite))))return false
  if(!record(s.airflow)||!record(s.airflow.windows)||!record(s.airflow.doors)||!record(s.airflow.mechanical))return false
  if(!entries(s.airflow.windows).every(([id,v])=>windowIds.includes(id as typeof windowIds[number])&&flag(v)))return false
  if(!entries(s.airflow.doors).every(([id,v])=>key(airflowDoors,id)&&flag(v)))return false
  if(!entries(s.airflow.mechanical).every(([id,v])=>key(airflowMechanical,id)&&flag(v)))return false
  return key(modes,s.mode)&&key(layers,s.layer)&&key(sunSeasons,s.sunSeason)&&key(weather,s.weather)&&key(incidents,s.incident)
    &&(s.alarmAt===undefined||range(s.alarmAt,0,8640000000000000))
    &&key(alerts,s.alert)&&key(smartRooms,s.smartRoom)&&(s.preset===null||key(presets,s.preset))
    &&key(assistancePoints,s.assistPoint)
    &&range(s.time,0,24)&&range(s.rainfall)&&range(s.baseLoad)
    &&entries(roomModes).every(([id,mode])=>!(id==='study'&&mode==='cinema'))
    &&[s.irrigating,s.garageClosed,s.armed,s.paused,s.cutaway,s.roofHidden,s.presenceAuto,s.windowOpen,s.kitchenWindowOpen].every(flag) // 住宅布尔开关。
    &&(s.selected===null||typeof s.selected==='string')
}
// 1.4 新增的住宅字段与更早加入的道具字段在旧档中缺失时按默认值补齐；其余字段仍按完整规则校验。
function fillHouse(h:State){
  const defaults=initialState()
  if(!record(h.env))h.env={...defaults.env}
  else {
    const oldEnv=['cooling','cooking','shower','vent','hood','purifier']
    if(Object.keys(h.env).length===oldEnv.length&&oldEnv.every(id=>Object.hasOwn(h.env,id))
      &&!Object.hasOwn(h.env,'showerOld'))h.env.showerOld=false // 1.4 旧档只有六个环境设备。
  }
  if(!record(h.presence))h.presence={...defaults.presence}
  else {
    const oldRooms=['living','primary','study']
    if(Object.keys(h.presence).length===oldRooms.length&&oldRooms.every(id=>Object.hasOwn(h.presence,id))
      &&!Object.hasOwn(h.presence,'service'))h.presence={...defaults.presence} // 传感器已改址，旧档按新位置默认值迁移。
  }
  if(!Object.hasOwn(h,'presenceAuto'))h.presenceAuto=defaults.presenceAuto
  if(!Object.hasOwn(h,'roofHidden'))h.roofHidden=defaults.roofHidden
  if(!Object.hasOwn(h,'windowOpen'))h.windowOpen=defaults.windowOpen
  if(!Object.hasOwn(h,'kitchenWindowOpen'))h.kitchenWindowOpen=defaults.kitchenWindowOpen
  if(!record(h.windows))h.windows={...defaults.windows, living:!!h.windowOpen, kitchen:!!h.kitchenWindowOpen}
  if(!record(h.windowModes))h.windowModes={room4:h.windows.room4?'tilt':'closed', room1:h.windows.room1?'tilt':'closed'}
  if(!Object.hasOwn(h,'outdoorTemp'))h.outdoorTemp=defaults.outdoorTemp
  if(!Object.hasOwn(h,'sunSeason'))h.sunSeason=defaults.sunSeason
  if(!record(h.airflow))h.airflow=defaults.airflow
  if(!record(h.ac))h.ac={...defaults.ac}
  else for(const id of acIds)if(!Object.hasOwn(h.ac,id))h.ac[id]='off'
  if(!Object.hasOwn(h,'assistPoint'))h.assistPoint=defaults.assistPoint
  if(record(h.roomModes)&&h.roomModes.study==='cinema')h.roomModes.study='eco' // 儿童房不再有观影模式。
  delete (h as State & {appliances?:unknown}).appliances // 旧版的独立设备集合已并入 env。
  return h
}
function fillPlayer(p:Player){
  if(!Object.hasOwn(p,'book'))p.book=false // 床头的书在 57bc6a2 才加入，早于该提交的存档没有此字段。
  return p
}
export function restore(raw:Save):Save{
  if(!record(raw)||!record(raw.player)||!record(raw.house))throw new Error('生活记录损坏') // 先验证快照外层。
  // 在副本上补字段，原始对象保持原样，损坏档的手动保存备份才能逐字段一致。
  const player={...raw.player},house={...raw.house}
  // 旧户型的水域在南侧。仅迁移旧档中合法的游泳位置，避开台阶缺口。
  if(!Object.hasOwn(house,'assistPoint')&&!Object.hasOwn(house,'windows')&&player.swimming===true
    &&range(player.x,-7.72,-3.21)&&range(player.z,6.99,8.45)&&!(player.x< -6.69&&player.z<7.72)){
    player.x=poolExit.x
    player.z=poolExit.z
  }
  fillPlayer(player);fillHouse(house) // 只补有提交记录证明为后加的字段。
  if(player.version===1){
    // 先按旧版必需字段校验，仅补齐有依据的三项后续统计，再执行当前版本的完整校验。
    if(!validPlayer(player,true))throw new Error('生活记录损坏')
    const p={...player,version:2}
    if(!Object.hasOwn(p,'kwh'))p.kwh=0
    if(!Object.hasOwn(p,'pending'))p.pending=[]
    if(!Object.hasOwn(p,'all'))p.all=history()
    if(!validPlayer(p)||!validHouse(house))throw new Error('生活记录损坏') // 两部分全部通过后才允许应用。
    return {player:p,house}
  }
  if(player.version!==2||!validPlayer(player)||!validHouse(house))throw new Error('生活记录损坏')
  return {player,house}
}
let db:IDBDatabase|undefined
export async function openSave(){
  if(db)return db
  return new Promise<IDBDatabase>((resolve,reject)=>{ // 用成功与失败回调封装异步打开。
    const r=indexedDB.open('DwellWellLife',1) // 数据库结构版本 1，存档内容单独版本化。
    r.onupgradeneeded=()=>r.result.createObjectStore('life') // 首次使用创建生活存档表。
    r.onsuccess=()=>resolve(db=r.result) // 保存连接以便页面隐藏时同步创建事务。
    r.onerror=r.onblocked=()=>reject(new Error('浏览器存储不可用')) // 允许改用内存继续。
  })
}
export function transfer(value?:Save|null,backup?:unknown){
  return new Promise<Save|undefined>((resolve,reject)=>{ // 在事务提交后才提示保存成功。
    if(!db)return reject(new Error('存储不可用'))
    const tx=db.transaction('life',value===undefined?'readonly':'readwrite') // 查询使用只读，替换与清除使用读写事务。
    const store=tx.objectStore('life') // 获取本事务内的存档表。
    if(value&&backup!==undefined)store.put(backup,'recovery') // 用户首次手动保存时，在同一事务中保留损坏的原档。
    const req=value===undefined?store.get('current'):value?store.put(value,'current'):store.delete('current') // 按固定槽名查询、原子替换或删除。
    tx.oncomplete=()=>resolve(value===undefined?req.result:undefined)
    tx.onabort=tx.onerror=()=>reject(tx.error)
  })
}
