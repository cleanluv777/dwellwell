import type { History } from './life/model'
import house from './house.json' with { type: 'json' }
import type { Layer, State } from './simulation'

export type Metric = Exclude<Layer, 'none'>
export type Room = typeof house.rooms[number]
export const family = { senior: '老人', adult: '成人', child: '儿童' }
export type Member = keyof typeof family
export const palettes = {
  temperature: ['#275bc9', '#40bede', '#9bdfa8', '#ffbf52', '#df4633'],
  humidity: ['#e7f7ed', '#80e1e2', '#30aacd', '#2867cc', '#333582'],
  particles: ['#8be0be', '#4aba9b', '#f4cf54', '#ee8139', '#9f419d'],
  activity: ['#ffed9d', '#ffc546', '#ff782d', '#ee4130', '#b21345'],
}
export const devices = {
  cooling: '客厅空调', cooking: '厨房烹饪', shower: '淋浴', vent: '浴室排风', hood: '油烟机', purifier: '客厅净化',
}
export type Switch = keyof typeof devices
export function layerDefaults() {
  return {
    cooling: false, cooking: false, shower: false, vent: false, hood: false, purifier: false,
    opacity: 74, labels: true, contours: true, motion: true,
    source:'family' as 'family'|'today'|'all', logs:undefined as undefined|{today:History,all:History},
    member: 'all' as Member | 'all',
    split: 50, focus: '', comparing: false,
  }
}
export type Options = ReturnType<typeof layerDefaults>
// Each sample contributes only within its own room, independent of recording order.
const samples = house.activity.flatMap(({resident, points}) =>
  points.map(([x, z, seconds]) => ({
    x, z, seconds, resident,
    room: house.rooms.find(({bounds: [a,b,c,d]}) => x >= a && x <= c && z >= b && z <= d)!.id,
  })),
)
export function roomStops(id: string, member: Options['member']) {
  return samples.filter(p => p.room === id && (member === 'all' || member === p.resident))
}

export function scenario(s: State, options: Options, sun: number) {
  return {
    source:options.source,activity:options.source==='family'?undefined:options.logs?.[options.source],
    climate:s.climate?structuredClone(s.climate):undefined, // 给基准对比保存各房间环境偏移的独立快照。
    sun, time: s.time, sky: s.weather, rain: s.weather === 'rain' ? s.rainfall / 14 : 0,
    smoke: s.incident === 'smoke' && s.alert === 'pending',
    member: options.member, cooling: options.cooling, cooking: options.cooking, shower: options.shower,
    vent: options.vent, hood: options.hood, purifier: options.purifier,
  }
}
export type Scenario = ReturnType<typeof scenario>
type Source = [number, number, number, number, number]
// Build each room independently. A gaussian never leaks through a neighbouring wall.
export function roomField(room: Room, layer: Metric, s: Scenario) {
  const { id, environment: [temp,humidity,pm] } = room
  const sources: Source[] = []
  let base = 0, total = 0
  const kitchen = id === 'kitchen', lounge = id === 'living', bath = id === 'bath'
  const cooking = s.cooking || s.smoke
  const windowX = ({living:-3.42, primary:-4.49, study:-.57, kitchen:4.88} as Record<string,number>)[id]
  const south = lounge || kitchen
  if (layer === 'activity') {
    // 按房间过滤生活网格，家庭预设仍按成员读取。
    const stops=s.source==='family'?roomStops(id,s.member):
      s.activity?Object.values(s.activity.cells).filter(v=>v.room===id):[] // 按房间筛选玩家记录，未加载时保持为空。
    for (const p of stops) {
      total += p.seconds
      sources.push([p.x,p.z,p.seconds,.68,.68])
    }
  } else if (layer === 'temperature') {
    base = temp - (1-s.sun)*1.9 - Math.min(s.rain,1.5)*.72
    if (windowX !== undefined) sources.push([windowX + (s.time-12)*.15,south?3.72:-3.64,
      (south ? 3.6 : 1.55)*s.sun - 1.2*Math.min(s.rain,1),south ? 2.26 : 1.35,1.13])
    if (kitchen) sources.push([6.04,2.9,cooking?6.7:2.5,1.21,1.06])
    if (lounge && s.cooling) {
      base -= 1.2
      sources.push([-.7,1.36,-4.1,2.65,1.65])
    }
    if (bath && s.shower) sources.push([2.32,-3.46,3,1.5,1.5])
  } else if (layer === 'humidity') {
    base = humidity + (1-s.sun)*3 + Math.min(s.rain,2)*4.5
    if (windowX !== undefined) sources.push([windowX,south?3.96:-3.9, s.rain ? 10*s.rain : -5*s.sun,1.8,1.06])
    if (bath) {
      base += (s.shower?5:0) - (s.vent?11:0)
      sources.push([2.32,-3.46,(s.shower?22:11)*(s.vent?.38:1),1.41,1.45])
    }
    if (kitchen) sources.push([6,1.78,cooking?12:6,1.35,1.42])
    if (lounge && s.cooling) base -= 4
  } else {
    base = pm
    if (kitchen) {
      base += (cooking?9:0) - (s.hood?12:0)
      sources.push([6.04,2.9,(s.smoke?36:cooking?23:7)*(s.hood?.24:1),1.84,1.47])
    }
    if (id === 'dining') sources.push([3.55,2.55,cooking && !s.hood ? 12:3,1.32,1.5])
    if (lounge && s.purifier) {
      base *= .58
      sources.push([-3.7,2.3,-4,2.6,2.1])
    }
  }
  if(layer!=='activity')base+=s.climate?.[id]?.[layer==='temperature'?0:layer==='humidity'?1:2]??0
  function sample(x: number,z: number) {
    let value = base
    for (const [cx,cz,gain,rx,rz] of sources) {
      value += gain * Math.exp(-(((x-cx)/rx)**2 + ((z-cz)/rz)**2))
    }
    return Math.max(0, layer === 'humidity' ? Math.min(100,value) : value)
  }
  return { sample, total }
}
