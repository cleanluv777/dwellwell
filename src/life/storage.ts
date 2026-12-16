import { home, incidents, weather, type State } from '../simulation.ts'
import { fresh, outfitNames, type Player } from './model.ts'

export type Save={player:Player,house:State}
export function restore(raw:Save):Save{
  const {player:p,house:s}=raw
  const finite=(v:number)=>Number.isFinite(v) // 排除 NaN、无穷与非数值。
  if(!p||!s||![1,2].includes(p.version)||!Object.hasOwn(weather,s.weather)||!Object.hasOwn(incidents,s.incident)
    ||!Object.hasOwn(outfitNames,p.outfit)||![s.roomModes.living,s.roomModes.study,s.roomModes.primary].every(k=>Object.hasOwn(home,k))
    ||p.minute<0||p.minute>=1440||p.day<1||p.tank<0||p.tank>500||p.can<0||p.can>5||![1,2,5,10].includes(p.rate)
    ||p.needs.length!==5||!p.needs.every(x=>x>=0&&x<=100)
    ||![p.x,p.z,p.yaw,p.minute,p.day,p.tank,p.can,...p.needs,s.baseLoad].every(finite))throw new Error('生活记录损坏') // 校验版本、枚举键和数值域。
  const player={...fresh(),...p,version:2} // v1 缺少的统计字段从默认值迁移。
  for(const h of [player.today,player.all]){
    if(!Array.isArray(h.trail)||!h.actions||!h.cells||!Object.values(h.cells).every(c=>finite(c.seconds)&&finite(c.x)&&finite(c.z)))throw new Error('活动数据损坏') // 拒绝损坏的格点或路径。
  }
  return {player,house:s}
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
export function transfer(value?:Save|null){
  return new Promise<Save|undefined>((resolve,reject)=>{ // 在事务提交后才提示保存成功。
    if(!db)return reject(new Error('存储不可用'))
    const tx=db.transaction('life',value===undefined?'readonly':'readwrite') // 查询使用只读，替换与清除使用读写事务。
    const store=tx.objectStore('life') // 获取本事务内的存档表。
    const req=value===undefined?store.get('current'):value?store.put(value,'current'):store.delete('current') // 按固定槽名查询、原子替换或删除。
    tx.oncomplete=()=>resolve(value===undefined?req.result:undefined)
    tx.onabort=tx.onerror=()=>reject(tx.error)
  })
}
