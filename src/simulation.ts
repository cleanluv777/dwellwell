import house from './house.json' with { type: 'json' }

export const rooms = house.rooms
export type Mode = 'overview' | 'safety' | 'comfort' | 'green' | 'smart'
export type Layer = 'none' | 'sunlight' | 'airflow' | 'temperature' | 'humidity' | 'particles' | 'activity'
export type Weather = 'sunny' | 'cloudy' | 'overcast' | 'rain'
export type SunSeason = 'spring' | 'summer' | 'autumn' | 'winter'
export const sunSeasons = {
  spring: { label: '春分', day: 80 },
  summer: { label: '夏至', day: 172 },
  autumn: { label: '秋分', day: 266 },
  winter: { label: '冬至', day: 355 },
} as const
export type AirflowMechanical = 'bathExhaust' | 'kitchenHood' | 'acSupply' | 'stack'
export const airflowMechanical = {
  bathExhaust: { label: '卫生间排风' },
  kitchenHood: { label: '厨房油烟机' },
  acSupply: { label: '空调送风' },
  stack: { label: '热压 / 烟囱效应' },
} as const
export type AirflowDoorId = 'room4_dining' | 'room1_living' | 'study_dining' | 'primary_dining'
  | 'child_bath' | 'primary_bath' | 'oldbath_dining' | 'room4_bath' | 'room1_bath' | 'entry' | 'garage'
export const airflowDoors: Record<AirflowDoorId, { label: string; rooms: [string, string] }> = {
  room4_dining: { label: '老人房1 ↔ 餐厅', rooms: ['room4', 'dining'] },
  room1_living: { label: '老人房2 ↔ 客厅', rooms: ['room1', 'living'] },
  study_dining: { label: '儿童房 ↔ 餐厅', rooms: ['study', 'dining'] },
  primary_dining: { label: '主卧套间 ↔ 餐厅', rooms: ['primary', 'dining'] },
  child_bath: { label: '儿童房 ↔ 儿童房卫', rooms: ['study', 'room7'] },
  primary_bath: { label: '主卧 ↔ 主卧卫', rooms: ['primary', 'bath'] },
  oldbath_dining: { label: '老人浴室 ↔ 餐厅', rooms: ['oldbath', 'dining'] },
  room4_bath: { label: '老人房1 ↔ 老人房1卫', rooms: ['room4', 'room2'] },
  room1_bath: { label: '老人房2 ↔ 老人房2卫', rooms: ['room1', 'room3'] },
  entry: { label: '入户门 ↔ 玄关', rooms: ['hall', 'outside'] },
  garage: { label: '车库门 ↔ 室外', rooms: ['garage', 'outside'] },
}
export interface AirflowState {
  windows: Record<WindowId, boolean>
  doors: Record<AirflowDoorId, boolean>
  mechanical: Record<AirflowMechanical, boolean>
}
export function initialAirflow(): AirflowState {
  return {
    windows: Object.fromEntries(windowIds.map(id => [id, true])) as Record<WindowId, boolean>,
    doors: Object.fromEntries(Object.keys(airflowDoors).map(id => [id, true])) as Record<AirflowDoorId, boolean>,
    mechanical: { bathExhaust: false, kitchenHood: false, acSupply: false, stack: false },
  }
}
export type AlertState = 'ready' | 'pending' | 'confirmed' | 'cleared'
export type Incident = 'assistance' | 'smoke' | 'pool' | 'garage'
export type SmartRoom = 'living' | 'primary' | 'study'
export type SensorRoom = 'service' | 'kitchen' | 'oldbath'
export type HomeMode = keyof typeof home
export type Preset = keyof typeof presets
export type EnvironmentDevice = 'cooling' | 'cooking' | 'shower' | 'showerOld' | 'vent' | 'hood' | 'purifier'
export type AcId = 'living' | 'primary' | 'study' | 'room4' | 'room1'
  | 'bath' | 'room2' | 'room3' | 'room7' | 'oldbath' | 'dining' | 'kitchen'
export type AcMode = 'off' | 'cool' | 'heat'
export type TemperatureBand = 'cold' | 'comfortable' | 'hot'

export const acUnits = {
  living: { label: '客厅空调', power: .95 },
  primary: { label: '主卧空调', power: .80 },
  study: { label: '儿童房空调', power: .65 },
  room4: { label: '老人房1空调', power: .75 },
  room1: { label: '老人房2空调', power: .75 },
  bath: { label: '主卧卫空调', power: .40 },
  room2: { label: '老人房1卫空调', power: .40 },
  room3: { label: '老人房2卫空调', power: .40 },
  room7: { label: '儿童房卫空调', power: .40 },
  oldbath: { label: '老人浴室空调', power: .40 },
  dining: { label: '餐厅北段空调', power: .85 },
  kitchen: { label: '厨房空调', power: .75 },
} satisfies Record<AcId, { label: string; power: number }>
export const acIds = Object.keys(acUnits) as AcId[]
export const acOff = () => Object.fromEntries(acIds.map(id => [id, 'off'])) as Record<AcId, AcMode>
export const hotBandWindows: WindowId[] = ['kitchen', 'room2', 'room3', 'room7', 'bath']

// Every exterior window can be controlled independently.  The two original
// fields remain the fast path for the living/kitchen cross-ventilation view;
// both are mirrored into this complete map.
export const roomWindows = {
  living: { label: '客厅南窗', room: 'living' },
  kitchen: { label: '厨房北窗', room: 'kitchen' },
  primary: { label: '主卧南窗', room: 'primary' },
  study: { label: '儿童房东窗', room: 'study' },
  room4: { label: '老人房1北窗', room: 'room4' },
  room1: { label: '老人房2南窗', room: 'room1' },
  room2: { label: '老人房1卫西窗', room: 'room2' },
  room3: { label: '老人房2卫西窗', room: 'room3' },
  room7: { label: '儿童房卫东窗', room: 'room7' },
  bath: { label: '主卧卫东窗', room: 'bath' },
} satisfies Record<string, { label: string; room: string }>
export type WindowId = keyof typeof roomWindows
export const windowIds = Object.keys(roomWindows) as WindowId[]
export type ElderWindowId = 'room4' | 'room1'
export type WindowMode = 'closed' | 'tilt' | 'turn'

export function elderWindowMode(s: State, id: ElderWindowId): WindowMode {
  const mode = s.windowModes?.[id]
  if (mode) return mode
  return s.windows?.[id] ? 'tilt' : 'closed'
}

export function setElderWindowMode(s: State, id: ElderWindowId, mode: WindowMode) {
  s.windowModes ??= { room4: 'tilt', room1: 'tilt' }
  s.windowModes[id] = mode
  s.windows ??= Object.fromEntries(windowIds.map(window => [window, false])) as Record<WindowId, boolean>
  s.windows[id] = mode !== 'closed'
  return mode
}

export function windowState(s: State, id: WindowId) {
  if (id === 'room4' || id === 'room1') {
    const mode = s.windowModes?.[id]
    if (mode) return mode !== 'closed'
  }
  if (id === 'living') return Boolean(s.windowOpen || s.windows?.[id])
  if (id === 'kitchen') return Boolean(s.kitchenWindowOpen || s.windows?.[id])
  return Boolean(s.windows?.[id])
}

export function setWindowState(s: State, id: WindowId, open = !windowState(s, id)) {
  s.windows ??= Object.fromEntries(windowIds.map(window => [window, false])) as Record<WindowId, boolean>
  s.windows[id] = open
  if (id === 'room4' || id === 'room1') {
    s.windowModes ??= { room4: 'tilt', room1: 'tilt' }
    s.windowModes[id] = open ? 'tilt' : 'closed'
  }
  if (id === 'living') s.windowOpen = open
  if (id === 'kitchen') s.kitchenWindowOpen = open
  return open
}

export const environmentPower: Record<EnvironmentDevice, number> = {
  cooling: .95, cooking: 1.5, shower: .35, showerOld: .35, vent: .04, hood: .15, purifier: .06,
}

export const modes = {
  overview: { name: '总览', title: '别墅总览', description: '切换到户型俯视，叠加温湿度或活动热力图，看看家人最常在哪儿停留。', glyph: '⌂', color: '#337d62' },
  safety: { name: '安全', title: '住宅安全', description: '老人房求助、厨房烟雾等事件都会在对应房间提示并联动处理。', glyph: '✚', color: '#c65f49' },
  comfort: { name: '舒适', title: '环境与适老化', description: '对照温度、湿度、采光和全屋气流，查看日常活动动线与适老化路线。', glyph: '☀', color: '#ab761d' },
  green: { name: '绿色', title: '光伏与雨水', description: '保持负载不变，切换晴天和雨天，对照电网补电与屋面集水。', glyph: '↯', color: '#327d5b' },
  smart: { name: '智慧', title: '房间模式', description: '先切换全屋场景，再调整房间模式；用存在感应模拟人来灯亮、人走灯灭。', glyph: '◈', color: '#526bbb' },
} satisfies Record<Mode, { name: string; title: string; description: string; glyph: string; color: string }>

export const layers = {
  none: { name: '图层：关闭', min: 0, max: 0, unit: '', index: 0 },
  sunlight: { name: '采光', min: 0, max: 0, unit: '', index: 0 },
  airflow: { name: '气流', min: 0, max: 0, unit: '', index: 0 },
  temperature: { name: '温度', min: 20, max: 32, unit: '°C', index: 0 },
  humidity: { name: '相对湿度', min: 40, max: 90, unit: '%', index: 1 },
  particles: { name: 'PM2.5', min: 0, max: 48, unit: 'µg/m³', index: 2 },
  activity: { name: '活动热力', min: 0, max: 72000, unit: '秒', index: 0 },
} satisfies Record<Layer, { name: string; min: number; max: number; unit: string; index: number }>

export const weather = {
  sunny: { label: '晴天', factor: 1 },
  cloudy: { label: '多云', factor: 0.58 },
  overcast: { label: '阴天', factor: 0.27 },
  rain: { label: '雨天', factor: 0.13 },
} satisfies Record<Weather, { label: string; factor: number }>

export const home = {
  home: { label: '日常', brightness: 85, kelvin: 4100, curtain: 82, screen: false },
  away: { label: '离开', brightness: 0, kelvin: 4100, curtain: 34, screen: false },
  cinema: { label: '观影', brightness: 18, kelvin: 2600, curtain: 0, screen: true },
  reading: { label: '阅读', brightness: 100, kelvin: 4900, curtain: 56, screen: false },
  natural: { label: '自然光', brightness: 0, kelvin: 4100, curtain: 100, screen: false },
  eco: { label: '节能', brightness: 30, kelvin: 3800, curtain: 95, screen: false },
  guests: { label: '会客', brightness: 100, kelvin: 3500, curtain: 70, screen: false },
  sleep: { label: '睡眠', brightness: 0, kelvin: 2400, curtain: 0, screen: false },
} satisfies Record<string, { label: string; brightness: number; kelvin: number; curtain: number; screen: boolean }>

export const smartRooms = {
  living: { label: '客厅', fixture: 'Living', position: [-.60, 2.42, 3.24] },
  primary: { label: '主卧', fixture: 'Primary', position: [4.53, 2.43, 3.61] },
  study: { label: '儿童房', fixture: 'Study', position: [4.53, 2.43, -2.10] },
} satisfies Record<SmartRoom, { label: string; fixture: string; position: [number, number, number] }>

// Presence sensors are physical sensors in the house, not the three room
// scenes.  Automatic lighting follows these three rooms only.
export const sensorRooms = {
  service: { label: '储物间', position: [3.55, 2.74, -4.88] },
  kitchen: { label: '厨房', position: [-1.40, 2.74, -4.90] },
  oldbath: { label: '老人浴室', position: [-4.12, 2.74, -.72] },
} satisfies Record<SensorRoom, { label: string; position: [number, number, number] }>

export const presets = {
  home: { label: '回家', living: 'home', primary: 'home', study: 'home' },
  away: { label: '离家', living: 'away', primary: 'away', study: 'away' },
  sleep: { label: '睡眠', living: 'away', primary: 'sleep', study: 'sleep' },
  eco: { label: '节能', living: 'eco', primary: 'eco', study: 'eco' },
  party: { label: '聚会', living: 'guests', primary: 'eco', study: 'eco' },
  cinema: { label: '观影', living: 'cinema', primary: 'cinema', study: 'eco' },
} satisfies Record<string, Record<SmartRoom, HomeMode> & { label: string }>

export type StandardState = {
  time: number
  livingWindow: boolean
  kitchenWindow: boolean
  windows: Record<WindowId, boolean>
  curtains: Record<SmartRoom, number>
}

// Fixed states used by the overview layer.  Comfort mode uses the live
// controls instead.  These values are also documented under 模拟方法与数据范围.
export const standardStates = {
  sunny: { time: 12, livingWindow: true, kitchenWindow: true,
    windows: { living: true, kitchen: true, primary: true, study: true, room4: true, room1: true,
      room2: true, room3: true, room7: true, bath: true },
    curtains: { living: 60, primary: 70, study: 70 } },
  cloudy: { time: 12, livingWindow: true, kitchenWindow: true,
    windows: { living: true, kitchen: true, primary: true, study: true, room4: true, room1: true,
      room2: false, room3: false, room7: false, bath: false },
    curtains: { living: 82, primary: 82, study: 82 } },
  overcast: { time: 12, livingWindow: false, kitchenWindow: false,
    windows: { living: false, kitchen: false, primary: false, study: false, room4: false, room1: false,
      room2: false, room3: false, room7: false, bath: false },
    curtains: { living: 90, primary: 90, study: 90 } },
  rain: { time: 12, livingWindow: false, kitchenWindow: false,
    windows: { living: false, kitchen: false, primary: false, study: false, room4: false, room1: false,
      room2: false, room3: false, room7: false, bath: false },
    curtains: { living: 30, primary: 35, study: 35 } },
} satisfies Record<Weather, StandardState>

export function standardSource(s: State): State {
  const std = standardStates[s.weather]
  return {
    ...s, time: std.time, windowOpen: std.livingWindow, kitchenWindowOpen: std.kitchenWindow,
    windows: { ...std.windows },
    windowModes: { room4: std.windows.room4 ? 'tilt' : 'closed', room1: std.windows.room1 ? 'tilt' : 'closed' },
    ac: acOff(),
    env: { ...s.env, cooling: false, cooking: false, shower: false, showerOld: false,
      vent: false, hood: false, purifier: false },
  }
}

export const incidents = {
  assistance: {
    label: '老人求助', sensor: 'call', lamp: 'alarm', room: 'room4', view: 'room4',
    name: '老人房1紧急呼叫器', location: '老人房1', position: [-6.87, 2.30, -2.67], interior: true,
    trigger: '触发求助', action: '确认求助', finish: '解除报警',
    steps: ['老人房呼叫器发出报警', '已确认老人房求助', '求助处置完成'],
  },
  smoke: {
    label: '厨房烟雾', sensor: 'smoke', lamp: 'smoke', room: 'kitchen', view: 'smoke',
    name: '厨房烟雾探测器', location: '厨房', position: [-2.20, 2.30, -5.20], interior: true,
    trigger: '模拟烟雾', action: '联动关闭灶台', finish: '复查并解除',
    steps: ['探测到烟雾，厨房告警', '已联动关闭灶台，烟雾消散', '复查完成，解除告警'],
  },
  pool: {
    label: '泳池越界', sensor: 'pool', lamp: 'pool', room: null, view: 'pool',
    name: '泳池入口感应器', location: '花园泳池', position: [-2.48, .94, -9.60], interior: false,
    trigger: '模拟儿童走向池边', action: '确认泳池告警', finish: '解除警戒',
    steps: ['检测到儿童独自进入警戒区', '已确认告警，核查儿童位置', '确认儿童离开警戒区，恢复监测'],
  },
  garage: {
    label: '车库门未关', sensor: 'garage', lamp: 'garage', room: null, view: 'garage',
    name: '车库门磁', location: '车库入口', position: [6.70, 2.32, -10.24], interior: false,
    trigger: '模拟车库门未关', action: '联动关闭车库门', finish: '验门并解除',
    steps: ['门磁报出车库门未关闭', '卷门落下，模拟状态已关闭', '验门完成，恢复监测'],
  },
} satisfies Record<Incident, {
  label: string; sensor: string; lamp: string; room: string | null; view: string; name: string
  location: string; position: [number, number, number]; interior: boolean
  trigger: string; action: string; finish: string; steps: string[]
}>

export const assistancePoints = {
  room4: { sensor: 'call', node: 'CallButton', label: '老人房1床头', room: 'room4', view: 'room4', position: [-6.87, 2.30, -2.67] },
  room1: { sensor: 'call-room1', node: 'Room1BedsideControl', label: '老人房2床头', room: 'room1', view: 'room1', position: [-6.88, 2.30, 2.45] },
  room2: { sensor: 'call-room2', node: 'Room2ElderCall', label: '老人房1卫生间', room: 'room2', view: 'room2', position: [-5.13, 2.30, -1.50] },
  room3: { sensor: 'call-room3', node: 'Room3ElderCall', label: '老人房2卫生间', room: 'room3', view: 'room3', position: [-5.13, 2.30, .85] },
  oldbath: { sensor: 'call-oldbath', node: 'OldBathCallStation', label: '老人浴室', room: 'oldbath', view: 'oldbath', position: [-3.80, 2.30, -1.62] },
} satisfies Record<string, { sensor: string; node: string; label: string; room: string; view: string; position: [number, number, number] }>
export type AssistancePoint = keyof typeof assistancePoints

// 保留原有 call 编号供旧存档和老人房1的生活交互使用。
export const callPoints = new Map((Object.keys(assistancePoints) as AssistancePoint[]).map(id => [assistancePoints[id].sensor, id]))
export const devices = house.devices.flatMap(device => device.id !== 'call' ? [device] :
  Object.values(assistancePoints).map(({ sensor, node, label, room, position: [x,,z] }) => ({
    ...device, id: sensor, node, room, name: label + '紧急呼叫器', position: [x, 1.43, z],
  })))

export function assistance(s: State) {
  const point = assistancePoints[s.assistPoint]
  return { ...incidents.assistance, label: point.label + '求助', room: point.room, view: point.view, location: point.label,
    sensor: point.sensor, lamp: point.room === 'room4' ? 'alarm' : point.sensor,
    name: point.label + '紧急呼叫器', position: point.position,
    steps: [point.label + '呼叫器发出报警', '已确认' + point.label + '求助', '求助处置完成'] }
}

export function currentIncident(s: State) {
  return s.incident === 'assistance' ? assistance(s) : incidents[s.incident]
}

export const alerts: Record<AlertState, string> = { ready: '正常', pending: '报警待处理', confirmed: '处理中', cleared: '已解除' }
export const sensorIncidents: Record<string, Incident> = Object.fromEntries([
  ...Object.entries(incidents).map(([id, event]) => [event.sensor, id as Incident] as const),
  ...Array.from(callPoints.keys(), sensor => [sensor, 'assistance'] as const),
])

export type LightSettings = {brightness:number,kelvin:number,curtain:number}
export function settings(s:State,room:SmartRoom){
  const base=home[s.roomModes[room]],override=s.lights?.[room]
  return override?{...base,...override}:base
}
export interface State {
  // 模拟生活自行维护的三项状态：床头灯、逐室灯光覆盖和生活环境偏移。
  bedside?:{primary:boolean,study:boolean}
  lights?: Partial<Record<SmartRoom,LightSettings>>
  climate?: Record<string,number[]>
  // 生活模式使用电脑时单独计费，不出现在环境设备面板。
  computer?: boolean
  mode: Mode
  layer: Layer
  cutaway: boolean
  roofHidden: boolean
  time: number
  sunSeason: SunSeason
  airflow: AirflowState
  weather: Weather
  rainfall: number
  irrigating: boolean
  baseLoad: number
  preset: Preset | null
  armed: boolean
  garageClosed: boolean
  paused: boolean
  alarmAt?: number
  alert: AlertState
  incident: Incident
  assistPoint: AssistancePoint
  smartRoom: SmartRoom
  roomModes: Record<SmartRoom, HomeMode>
  presenceAuto: boolean
  presence: Record<SensorRoom, boolean>
  sleepTimers?: Partial<Record<SmartRoom, number>>
  selected: string | null
  windowOpen: boolean
  kitchenWindowOpen: boolean
  windows: Record<WindowId, boolean>
  windowModes?: Partial<Record<ElderWindowId, WindowMode>>
  outdoorTemp: number
  ac: Record<AcId, AcMode>
  env: Record<EnvironmentDevice, boolean>
}

export function initialState(mode: Mode = 'overview'): State {
  return {
    mode, layer: 'none', cutaway: mode === 'safety', roofHidden: false, time: 12, sunSeason: 'spring', airflow: initialAirflow(),
    weather: 'sunny', rainfall: 14, irrigating: false, baseLoad: 2.9,
    preset: 'home', armed: false, garageClosed: false, paused: false, alarmAt: undefined, alert: 'ready', incident: 'assistance',
    smartRoom: 'living', roomModes: { living: 'home', primary: 'home', study: 'home' }, assistPoint: 'room4',
    presenceAuto: true, presence: { service: true, kitchen: true, oldbath: true }, selected: null,
    windowOpen: true, kitchenWindowOpen: true,
    windows: { living: true, kitchen: true, primary: true, study: true, room4: true, room1: true,
      room2: true, room3: true, room7: true, bath: true },
    windowModes: { room4: 'tilt', room1: 'tilt' },
    outdoorTemp: 24,
    ac: acOff(),
    env: { cooling: false, cooking: false, shower: false, showerOld: false, vent: false, hood: false, purifier: false },
  }
}

export function acMode(s: State, id: AcId): AcMode {
  const mode = s.ac?.[id] ?? 'off'
  // 旧存档只保留客厅空调的布尔状态；把它当作客厅制冷模式的兼容入口。
  return id === 'living' && mode === 'off' && s.env.cooling ? 'cool' : mode
}

export function setAcMode(s: State, id: AcId, mode: AcMode) {
  s.ac ??= acOff()
  s.ac[id] = mode
  if (id === 'living') s.env.cooling = mode === 'cool'
}

export function temperatureBand(temp: number): TemperatureBand {
  return temp < 18 ? 'cold' : temp > 26 ? 'hot' : 'comfortable'
}

export function acDefaultMode(id: AcId, band: TemperatureBand): AcMode {
  if (band === 'comfortable') return 'off'
  if (band === 'cold') return id === 'dining' ? 'off' : 'heat'
  return 'cool'
}

export function applyTemperatureBand(s: State, band: TemperatureBand) {
  const open = band === 'comfortable' ? windowIds : band === 'hot' ? hotBandWindows : []
  s.windows = Object.fromEntries(windowIds.map(id => [id, open.includes(id)])) as Record<WindowId, boolean>
  s.windowModes = { room4: s.windows.room4 ? 'tilt' : 'closed', room1: s.windows.room1 ? 'tilt' : 'closed' }
  s.windowOpen = s.windows.living
  s.kitchenWindowOpen = s.windows.kitchen
  for (const id of acIds) setAcMode(s, id, acDefaultMode(id, band))
  s.preset = null
}

export function setOutdoorTemperature(s: State, temp: number) {
  const value = Math.max(0, Math.min(40, temp))
  const before = temperatureBand(s.outdoorTemp ?? 24)
  s.outdoorTemp = value
  const after = temperatureBand(value)
  if (before !== after) applyTemperatureBand(s, after)
  return after
}

export function sunlight(time: number) {
  const phase = Math.min(1, Math.max(0, (time - 6) / 12))
  const elevation = Math.sin(phase * Math.PI) * (Math.PI / 3.18)
  const azimuth = (phase - 0.5) * Math.PI
  const factor = phase > 0 && phase < 1 ? Math.max(0, Math.sin(elevation)) / Math.sin(Math.PI / 3.18) : 0
  return { elevation, azimuth, factor }
}

// Guangzhou (23.17°N, 113.33°E) solar position for a typical season date.
// The returned azimuth is measured from south, matching the scene's sun rig.
export function solarPosition(time: number, season: SunSeason = 'spring', latitude = 23.17) {
  const day = sunSeasons[season].day
  const radians = Math.PI / 180
  const declination = 23.44 * radians * Math.sin(2 * Math.PI * (284 + day) / 365)
  const latitudeRadians = latitude * radians
  const B = 2 * Math.PI * (day - 81) / 364
  const equationOfTime = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B)
  // Standard meridian for China Standard Time is 120°E; the house is at 113.33°E.
  const solarTime = time + (113.33 - 120) / 15 + equationOfTime / 60
  const hourAngle = (solarTime - 12) * 15 * radians
  const sinElevation = Math.sin(latitudeRadians) * Math.sin(declination)
    + Math.cos(latitudeRadians) * Math.cos(declination) * Math.cos(hourAngle)
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinElevation)))
  const azimuth = Math.atan2(
    Math.sin(hourAngle),
    Math.cos(hourAngle) * Math.sin(latitudeRadians) - Math.tan(declination) * Math.cos(latitudeRadians),
  )
  const factor = elevation > 0
    ? Math.max(0, Math.min(1, Math.sin(elevation) / Math.sin(Math.PI / 3.18)))
    : 0
  return { elevation, azimuth, factor }
}

export const ratedPower = 4.8
export const collectionArea = 82
export const collectionEfficiency = .8
export const interiorVolume = 286.8

export function power(time: number, sky: Weather, load: number) {
  const solar = ratedPower * sunlight(time).factor * weather[sky].factor
  return { solar, load, fromSolar: Math.min(solar, load), grid: Math.max(0, load - solar), surplus: Math.max(0, solar - load) }
}

export const tankCapacity = 500
export const irrigationRate = 12

export function runoff(state: State) {
  return state.weather === 'rain' ? state.rainfall * collectionArea * collectionEfficiency / 60 : 0
}

// One real second stands for two simulated minutes.
export function waterLevel(state: State, current: number, seconds: number, minutesPerSecond=2) {
  if (state.paused) return current
  const released = state.irrigating && current > 0 ? irrigationRate : 0
  return Math.max(0, Math.min(tankCapacity, current + (runoff(state) - released) * seconds * minutesPerSecond))
}

export function formatTime(time: number) {
  const minute = Math.round(time * 60)
  return [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':')
}

// Illustrative single-sided/cross-flow model. Each open sash is about 1.55-2.16 m².
export function ventilation(s: State) {
  const living = s.windowOpen ? 1.1 * 1.965 : 0
  const kitchen = s.kitchenWindowOpen ? 1.1 * 1.41 : 0
  const windows = Number(s.windowOpen) + Number(s.kitchenWindowOpen)
  if (!windows) return { windows, mode: '关闭', rate: 0 }
  const wind = { sunny: 1.15, cloudy: 1, overcast: .82, rain: .68 }[s.weather]
  const cross = s.windowOpen && s.kitchenWindowOpen
  const flow = .04 * wind * (living + kitchen) * 3600
  const rate = flow / interiorVolume * (cross ? 1.35 : 1)
  return { windows, mode: cross ? '双窗对流' : '单窗通风', rate }
}

export function activeAlert(s: State) {
  return s.alert === 'pending' || s.alert === 'confirmed'
}

export function applyPreset(s: State, id: Preset) {
  const { living, primary, study } = presets[id]
  s.lights = {}
  s.bedside=undefined
  s.sleepTimers=undefined
  s.preset = id
  s.roomModes = { living, primary, study }
  s.armed = id === 'away'
  // A preset must not silently clear an existing alarm or open a closed door.
  if (id === 'away' || id === 'sleep') {
    s.garageClosed = true
    if (s.incident === 'garage' && s.alert === 'pending') s.alert = 'confirmed'
  }
  if (id === 'away' || id === 'sleep' || id === 'eco') {
    for (const device of ['cooling', 'shower', 'showerOld', 'vent', 'hood', 'purifier'] as const) s.env[device] = false
    if (!(s.incident === 'smoke' && activeAlert(s))) s.env.cooking = false
    for (const id of acIds) s.ac[id] = 'off'
  }
}

export function setRoomMode(s: State, room: SmartRoom, mode: HomeMode) {
  if (room === 'study' && mode === 'cinema') return
  if(s.lights)delete s.lights[room]
  if (s.roomModes[room] === mode) return
  if (s.sleepTimers) {
    delete s.sleepTimers[room]
    if (!Object.keys(s.sleepTimers).length) s.sleepTimers=undefined
  }
  s.roomModes[room] = mode
  s.preset = null
  // Arm/disarm is a whole-home action, independent of local lighting.
}

export function lightingAt(s: State, room: SmartRoom) {
  return settings(s, room)
}

export function sensorLightingAt(s: State, room: SensorRoom) {
  return s.presenceAuto && s.presence[room]
}

// A per-room sleep timer leaves the light off but opens the curtains when it
// expires.  Timers are wall-clock deadlines so they also work in other modes.
export function settleSleepTimers(s: State, now=Date.now()) {
  if (!s.sleepTimers) return false
  let changed=false
  for (const room of ['living','primary','study'] as SmartRoom[]) {
    const deadline=s.sleepTimers[room]
    if (deadline===undefined || now<deadline) continue
    s.lights ??= {}
    s.lights[room]={ brightness:0, kelvin:home.sleep.kelvin, curtain:100 }
    delete s.sleepTimers[room]
    changed=true
  }
  if (s.sleepTimers && !Object.keys(s.sleepTimers).length) s.sleepTimers=undefined
  if (changed) s.preset=null
  return changed
}

export function alarmAction(s: State, action: 'trigger' | 'confirm' | 'clear') {
  if (action === 'trigger' && !activeAlert(s)) {
    s.alarmAt = Date.now()
    s.alert = 'pending'
    if (s.incident === 'garage') s.garageClosed = false
    if (s.incident === 'smoke') s.env.cooking = true
  } else if (action === 'confirm' && s.alert === 'pending') {
    if (s.incident === 'garage') s.garageClosed = true
    if (s.incident === 'smoke') s.env.cooking = false
    s.alert = 'confirmed'
  } else if (action === 'clear' && s.alert === 'confirmed') s.alert = 'cleared'
}

// Illustrative electrical loads, in kW. The slider controls only the background load.
export function energy(s: State) {
  let lights = .008*(Number(!!s.bedside?.primary)+Number(!!s.bedside?.study)) // 每盏独立床头灯 8 W，布尔开关转换为 0 或 1。
  let screens = 0
  for (const [room, mode] of Object.entries(s.roomModes)) {
    const setting = lightingAt(s, room as SmartRoom)
    lights += (room === 'living' ? .10 : .05) * setting.brightness / 100
    // The child room no longer has a TV, so even a migrated cinema state
    // must not bill a screen there.
    if (home[mode].screen && room !== 'study') screens += room === 'living' ? .16 : .09
  }
  const security = (s.armed ? .01 : 0) + (activeAlert(s) ? .03 : 0)
  const stove = s.env.cooking ? environmentPower.cooking : 0
  const computer = s.computer ? .09 : 0
  const pump = s.irrigating ? .12 : 0
  const cooling = acIds.reduce((sum, id) => sum + (acMode(s, id) === 'off' ? 0 : acUnits[id].power), 0)
  const shower = s.env.shower ? environmentPower.shower : 0
  const showerOld = s.env.showerOld ? environmentPower.showerOld : 0
  const vent = s.env.vent ? environmentPower.vent : 0
  const hood = s.env.hood ? environmentPower.hood : 0
  const purifier = s.env.purifier ? environmentPower.purifier : 0
  const sensorLights = (['service','kitchen','oldbath'] as SensorRoom[])
    .filter(room => sensorLightingAt(s, room)).length * .025
  const added = lights + screens + security + stove + computer + pump + cooling + shower + showerOld
    + vent + hood + purifier + sensorLights
  return { ...power(s.time, s.weather, s.baseLoad + added), lights, screens, security,
    stove, computer, pump, cooling, shower, showerOld, sensorLights, vent, hood, purifier, added }
}
