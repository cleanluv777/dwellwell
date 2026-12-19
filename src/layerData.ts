import type { History } from './life/model'
import house from './house.json' with { type: 'json' }
import { acIds, acMode, rooms, windowIds, windowState, type Layer, type State } from './simulation.ts'
import { temperatureIdentity, temperatureVariants, type TemperatureVariant } from './thermalAssumptions.ts'

export type Metric = Exclude<Layer, 'none' | 'sunlight' | 'airflow'>
export type Room = typeof house.rooms[number]
export const family = { senior: '老人', adult: '成人', child: '儿童' }
export type Member = keyof typeof family
export interface ActivityStop { x: number; z: number; seconds: number; room: string }
export interface PlaybackSample {
  index: number; x: number; z: number; room: string; seconds: number
  progress: number; moving: boolean
}
export const activitySpeed = 16
export const activityPause = .8

export function activityRoute(member: Member): ActivityStop[] {
  const entry = house.activity.find(({ resident }) => resident === member)
  return entry ? entry.points.map(([x, z, seconds]) => ({
    x, z, seconds,
    room: house.rooms.find(({ bounds: [a, b, c, d] }) => x >= a && x <= c && z >= b && z <= d)?.id ?? '',
  })) : []
}

// Each stop keeps its sampled dwell time at 16× speed. The short travel legs make
// the change of room readable without inventing new household data.
export function activityPlayback(route: ActivityStop[], speed = activitySpeed) {
  const legs: { kind: 'dwell' | 'move'; index: number; start: number; duration: number }[] = []
  let total = 0
  for (const [index, stop] of route.entries()) {
    const duration = stop.seconds / speed
    legs.push({ kind: 'dwell', index, start: total, duration })
    total += duration
    if (index < route.length - 1) {
      const next = route[index + 1]
      const duration = Math.min(1.1, .38 + Math.hypot(next.x - stop.x, next.z - stop.z) * .18)
      legs.push({ kind: 'move', index, start: total, duration })
      total += duration
    }
  }
  const totalDwell = route.reduce((sum, stop) => sum + stop.seconds, 0)
  const loop = total + activityPause
  const sample = (at: number): PlaybackSample => {
    const routeEnd = Math.max(0, route.length - 1)
    if (!route.length) return { index: 0, x: 0, z: 0, room: '', seconds: 0, progress: 0, moving: false }
    const elapsed = ((at % loop) + loop) % loop
    for (const leg of legs) {
      if (elapsed >= leg.start + leg.duration) continue
      const stop = route[leg.index]
      const local = Math.max(0, (elapsed - leg.start) / leg.duration)
      if (leg.kind === 'dwell') {
        return { index: leg.index, x: stop.x, z: stop.z, room: stop.room, seconds: stop.seconds,
          progress: elapsed / loop, moving: false }
      }
      const next = route[leg.index + 1]
      const mix = local * local * (3 - 2 * local)
      return { index: Math.min(routeEnd, leg.index + 1), x: stop.x + (next.x - stop.x) * mix,
        z: stop.z + (next.z - stop.z) * mix, room: next.room, seconds: next.seconds,
        progress: elapsed / loop, moving: true }
    }
    const stop = route[routeEnd]
    return { index: routeEnd, x: stop.x, z: stop.z, room: stop.room, seconds: stop.seconds,
      progress: elapsed / loop, moving: false }
  }
  return { legs, total, loop, totalDwell, sample }
}

export const palettes = {
  temperature: ['#275bc9', '#40bede', '#9bdfa8', '#ffbf52', '#df4633'],
  humidity: ['#e7f7ed', '#80e1e2', '#30aacd', '#2867cc', '#333582'],
  particles: ['#8be0be', '#4aba9b', '#f4cf54', '#ee8139', '#9f419d'],
  activity: ['#ffed9d', '#ffc546', '#ff782d', '#ee4130', '#b21345'],
}
export const devices = {
  cooling: '客厅空调', cooking: '厨房烹饪', shower: '主卫淋浴', showerOld: '老人浴室淋浴',
  vent: '浴室排风', hood: '油烟机', purifier: '客厅净化',
}
export type Switch = keyof typeof devices
export function layerDefaults() {
  return {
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
  const rain = s.weather === 'rain'
  const overcast = s.weather === 'overcast'
  const cloudy = s.weather === 'cloudy'
  const outdoor = {
    temperature: s.outdoorTemp ?? 24,
    humidity: rain ? 82 : overcast ? 70 : cloudy ? 62 : 52,
    particles: rain ? 5 : overcast ? 8 : cloudy ? 7 : 6,
  }
  return {
    source:options.source,activity:options.source==='family'?undefined:options.logs?.[options.source],
    climate:s.climate?structuredClone(s.climate):undefined, // 给基准对比保存各房间环境偏移的独立快照。
    sun, time: s.time, sky: s.weather, rain: s.weather === 'rain' ? s.rainfall / 14 : 0,
    smoke: s.incident === 'smoke' && s.alert === 'pending',
    member: options.member, outdoor, windowOpen: s.windowOpen, kitchenWindowOpen: s.kitchenWindowOpen,
    windows: Object.fromEntries(windowIds.map(id => [id, windowState(s, id)])) as Record<(typeof windowIds)[number], boolean>,
    cooling: s.env.cooling, ac: Object.fromEntries(acIds.map(id => [id, acMode(s, id)])),
    cooking: s.env.cooking, shower: s.env.shower, showerOld: s.env.showerOld,
    vent: s.env.vent, hood: s.env.hood, purifier: s.env.purifier,
  }
}
export type Scenario = ReturnType<typeof scenario>
type Source = [number, number, number, number, number]
const openPlan = new Set(['living','dining','kitchen'])

// 客餐厅和厨房之间没有完整隔断，三者共用同一个温度基准；局部热源和
// 空调只在共享基准上叠加分布差异，避免开放空间被误算成三个独立房间。
function openPlanTemperature(s: Scenario, variant: TemperatureVariant = temperatureIdentity) {
  const bases = ['living','dining','kitchen'].map(id => {
    const room = rooms.find(r => r.id === id)!
    const base = room.environment[0] - (1-s.sun)*1.9 - Math.min(s.rain,1.5)*.72
    const cross = s.windowOpen && s.kitchenWindowOpen
    const vent = id === 'living' ? (s.windowOpen ? (cross ? .5 : .4) : 0)
      : id === 'kitchen' ? (s.kitchenWindowOpen ? (cross ? .46 : .36) : 0)
      : (s.windowOpen || s.kitchenWindowOpen) ? (cross ? .26 : .16) : 0
    return base + (s.outdoor.temperature - base) * vent * variant.vent
  })
  const mode = s.ac as Record<string,string> | undefined
  const ac = (id: 'living'|'dining') => (mode?.[id] === 'cool' ? (id === 'living' ? -1.2 : -1.5)
    : mode?.[id] === 'heat' ? (id === 'living' ? 1.2 : 1.6) : 0) * variant.load
  const sun = (3.6 * s.sun - 1.2 * Math.min(s.rain, 1)) * variant.solar
  return bases.reduce((sum, value) => sum + value, 0) / bases.length + variant.base
    + ac('living') + ac('dining') + sun * 2 / 3
}
// Build each room independently. A gaussian never leaks through a neighbouring wall.
export function roomField(room: Room, layer: Metric, s: Scenario, variant: TemperatureVariant = temperatureIdentity) {
  const { id, environment: [temp,humidity,pm] } = room
  const sources: Source[] = []
  let base = 0, total = 0
  const kitchen = id === 'kitchen', lounge = id === 'living', bath = id === 'bath', oldbath = id === 'oldbath'
  const cooking = s.cooking || s.smoke
  const ac = s.ac?.[id] ?? 'off'
  const windowSource = ({
    living: { x: -.60, z: 5.85 }, kitchen: { x: -1.30, z: -5.85 },
    primary: { x: 4.525, z: 5.85 }, study: { x: 6.85, z: -2.10 },
    room4: { x: -4.59, z: -5.84 }, room1: { x: -4.59, z: 5.84 },
    room2: { x: -6.84, z: -1.05 }, room3: { x: -6.84, z: .45 },
    room7: { x: 6.84, z: -5.32 }, bath: { x: 6.84, z: .20 },
  } as Record<string, { x: number; z: number }>)[id]
  const cross = s.windowOpen && s.kitchenWindowOpen
  const vent = (id === 'living' && s.windowOpen ? (cross ? .5 : .4) : 0)
    || (id === 'kitchen' && s.kitchenWindowOpen ? (cross ? .46 : .36) : 0)
    || (id === 'dining' && (s.windowOpen || s.kitchenWindowOpen) ? (cross ? .26 : .16) : 0)
    || (id === 'hall' && (s.windowOpen || s.kitchenWindowOpen) ? .08 : 0)
    || (windowSource && s.windows[id as keyof typeof s.windows] ? .2 : 0)
  if (layer === 'activity') {
    // 按房间过滤生活网格，家庭预设仍按成员读取。
    const stops=s.source==='family'?roomStops(id,s.member):
      s.activity?Object.values(s.activity.cells).filter(v=>v.room===id):[] // 按房间筛选玩家记录，未加载时保持为空。
    for (const p of stops) {
      total += p.seconds
      sources.push([p.x,p.z,p.seconds,.68,.68])
    }
  } else if (layer === 'temperature') {
    if (openPlan.has(id)) {
      base = openPlanTemperature(s, variant)
    } else {
      base = temp - (1-s.sun)*1.9 - Math.min(s.rain,1.5)*.72
      base += (s.outdoor.temperature - base) * vent * variant.vent
      base += variant.base
    }
    if (windowSource) sources.push([windowSource.x + (s.time-12)*.15, windowSource.z,
      ((id === 'study' ? 1.55 : 3.6)*s.sun - 1.2*Math.min(s.rain,1)) * (openPlan.has(id) ? .15 : 1) * variant.solar,1.7,1.13])
    if (kitchen) sources.push([-2.2,-5.2,(cooking?4.5:.12) * variant.load,1.21,1.06])
    if (!openPlan.has(id) && ac === 'cool') base -= (lounge ? 1.2 : 1.5) * variant.load
    if (!openPlan.has(id) && ac === 'heat') base += (lounge ? 1.2 : 1.6) * variant.load
    if (lounge && ac === 'cool') sources.push([-2.3,3.4,-4.1 * variant.load,2.65,1.65])
    if (id === 'dining' && ac === 'cool') sources.push([-.6,-3.05,-2.4 * variant.load,1.5,1.1])
    if (id === 'dining' && ac === 'heat') sources.push([-.6,-3.05,2.4 * variant.load,1.5,1.1])
    if (bath && s.shower) sources.push([5.2,.1,3 * variant.load,1.5,1.5])
    if (oldbath && s.showerOld) sources.push([-4.1,-.7,3 * variant.load,1.5,1.5])
  } else if (layer === 'humidity') {
    base = humidity + (1-s.sun)*3 + Math.min(s.rain,2)*4.5
    base += (s.outdoor.humidity - base) * vent
    if (windowSource) sources.push([windowSource.x,windowSource.z, s.rain ? 10*s.rain : -5*s.sun,1.8,1.06])
    if (bath) {
      base += (s.shower?5:0) - (s.vent?11:0)
      sources.push([5.2,.1,(s.shower?22:11)*(s.vent?.38:1),1.41,1.45])
    }
    if (kitchen) sources.push([-2.2,-5.2,cooking?12:6,1.35,1.42])
    if (oldbath) {
      base += (s.showerOld?5:0) - (s.vent?11:0)
      sources.push([-4.1,-.7,(s.showerOld?22:11)*(s.vent?.38:1),1.41,1.45])
    }
    if (ac === 'cool') base -= lounge ? 4 : 2.5
    if (ac === 'heat') base += 2
  } else {
    base = pm
    base += (s.outdoor.particles - base) * vent * 1.35
    if (kitchen) {
      base += (cooking?9:0) - (s.hood?12:0)
      sources.push([-2.2,-5.2,(s.smoke?36:cooking?23:7)*(s.hood?.24:1),1.84,1.47])
    }
    if (id === 'dining') sources.push([-1.2,-2.4,cooking && !s.hood ? 12:3,1.32,1.5])
    if (lounge && s.purifier) {
      base *= .58
      sources.push([-2.2,3.1,-4,2.6,2.1])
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

// A label-range estimate for the 2D temperature layer.  It samples the model on
// a small grid for each conservative parameter variant; it is deliberately a
// sensitivity band, not a statistical confidence interval.  The current field
// mean is merged into the result by the renderer so the label never excludes
// the value shown by the field.
export function temperatureRange(room: Room, s: Scenario): [number, number] {
  const [x0, z0, x1, z1] = room.bounds
  let low = Infinity, high = -Infinity
  for (const variant of [...temperatureVariants, temperatureIdentity]) {
    const field = roomField(room, 'temperature', s, variant)
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const value = field.sample(x0 + (x1 - x0) * (.25 + i * .25), z0 + (z1 - z0) * (.25 + j * .25))
      low = Math.min(low, value)
      high = Math.max(high, value)
    }
  }
  return [low, high]
}
