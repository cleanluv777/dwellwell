import house from './house.json' with { type: 'json' }

export const rooms = house.rooms
export const devices = house.devices
export type Mode = 'overview' | 'safety' | 'comfort' | 'green' | 'smart'
export type Layer = 'none' | 'temperature' | 'humidity' | 'particles' | 'activity'
export type Weather = 'sunny' | 'cloudy' | 'overcast' | 'rain'
export type AlertState = 'ready' | 'pending' | 'confirmed' | 'cleared'
export type Incident = 'assistance' | 'smoke' | 'pool' | 'garage'
export type SmartRoom = 'living' | 'primary' | 'study'
export type HomeMode = keyof typeof home
export type Preset = keyof typeof presets
export type EnvironmentDevice = 'cooling' | 'cooking' | 'shower' | 'vent' | 'hood' | 'purifier'

export const environmentPower: Record<EnvironmentDevice, number> = {
  cooling: .95, cooking: 1.5, shower: .35, vent: .04, hood: .15, purifier: .06,
}

export const modes = {
  overview: { name: '总览', title: '别墅总览', description: '切换到户型俯视，叠加温湿度或活动热力图，看看家人最常在哪儿停留。', glyph: '⌂', color: '#337d62' },
  safety: { name: '安全', title: '住宅安全', description: '模拟厨房烟雾，观察关灶前后烟雾和用电的变化。', glyph: '✚', color: '#c65f49' },
  comfort: { name: '舒适', title: '采光与通风', description: '在客厅观察不同时间的窗影、雨天的自然光，以及开窗后的空气流动。', glyph: '☀', color: '#ab761d' },
  green: { name: '绿色', title: '光伏与雨水', description: '保持负载不变，切换晴天和雨天，对照电网补电与屋面集水。', glyph: '↯', color: '#327d5b' },
  smart: { name: '智慧', title: '房间模式', description: '先切换全屋场景，再调整房间模式；用存在感应模拟人来灯亮、人走灯灭。', glyph: '◈', color: '#526bbb' },
} satisfies Record<Mode, { name: string; title: string; description: string; glyph: string; color: string }>

export const layers = {
  none: { name: '图层：关闭', min: 0, max: 0, unit: '', index: 0 },
  temperature: { name: '温度', min: 20, max: 32, unit: '°C', index: 0 },
  humidity: { name: '相对湿度', min: 40, max: 90, unit: '%', index: 1 },
  particles: { name: 'PM2.5', min: 0, max: 48, unit: 'µg/m³', index: 2 },
  activity: { name: '活动热力', min: 0, max: 180, unit: '秒', index: 0 },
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
  sleep: { label: '睡眠', brightness: 8, kelvin: 2400, curtain: 0, screen: false },
} satisfies Record<string, { label: string; brightness: number; kelvin: number; curtain: number; screen: boolean }>

export const smartRooms = {
  living: { label: '客厅', fixture: 'Living', position: [.12, 2.42, 2.37] },
  primary: { label: '主卧', fixture: 'Primary', position: [-4.57, 2.43, -2.32] },
  study: { label: '次卧', fixture: 'Study', position: [-.54, 2.43, -2.31] },
} satisfies Record<SmartRoom, { label: string; fixture: string; position: [number, number, number] }>

export const presets = {
  home: { label: '回家', living: 'home', primary: 'home', study: 'home' },
  away: { label: '离家', living: 'away', primary: 'away', study: 'away' },
  sleep: { label: '睡眠', living: 'away', primary: 'sleep', study: 'sleep' },
  eco: { label: '节能', living: 'eco', primary: 'eco', study: 'eco' },
  party: { label: '聚会', living: 'guests', primary: 'eco', study: 'eco' },
  cinema: { label: '观影', living: 'cinema', primary: 'cinema', study: 'cinema' },
} satisfies Record<string, Record<SmartRoom, HomeMode> & { label: string }>

export const incidents = {
  assistance: {
    label: '老人求助', sensor: 'call', lamp: 'alarm', room: 'bath', view: 'bath',
    name: '卫生间呼叫器', location: '卫生间', position: [2.08, 2.30, -2.19], interior: true,
    trigger: '触发求助', action: '确认求助', finish: '解除报警',
    steps: ['呼叫器发出报警', '已确认卫生间求助', '求助处置完成'],
  },
  smoke: {
    label: '厨房烟雾', sensor: 'smoke', lamp: 'smoke', room: 'kitchen', view: 'smoke',
    name: '厨房烟雾探测器', location: '厨房', position: [5.58, 2.30, 2.89], interior: true,
    trigger: '模拟烟雾', action: '联动关闭灶台', finish: '复查并解除',
    steps: ['探测到烟雾，厨房告警', '已联动关闭灶台，烟雾消散', '复查完成，解除告警'],
  },
  pool: {
    label: '泳池越界', sensor: 'pool', lamp: 'pool', room: null, view: 'pool',
    name: '泳池入口感应器', location: '花园泳池', position: [-2.48, .94, 5.99], interior: false,
    trigger: '模拟越过警戒线', action: '确认泳池告警', finish: '解除警戒',
    steps: ['入口感应器报警，池边标红', '已确认泳池警戒范围', '人员撤离，恢复监测'],
  },
  garage: {
    label: '车库门未关', sensor: 'garage', lamp: 'garage', room: null, view: 'garage',
    name: '车库门磁', location: '车库入口', position: [10.16, 2.32, 3.98], interior: false,
    trigger: '模拟车库门未关', action: '联动关闭车库门', finish: '验门并解除',
    steps: ['门磁报出车库门未关闭', '卷门落下，模拟状态已关闭', '验门完成，恢复监测'],
  },
} satisfies Record<Incident, {
  label: string; sensor: string; lamp: string; room: string | null; view: string; name: string
  location: string; position: [number, number, number]; interior: boolean
  trigger: string; action: string; finish: string; steps: string[]
}>

export const alerts: Record<AlertState, string> = { ready: '正常', pending: '报警待处理', confirmed: '处理中', cleared: '已解除' }
export const sensorIncidents = Object.fromEntries(Object.entries(incidents).map(([id, event]) => [event.sensor, id as Incident]))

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
  time: number
  weather: Weather
  rainfall: number
  irrigating: boolean
  baseLoad: number
  preset: Preset | null
  armed: boolean
  garageClosed: boolean
  paused: boolean
  alert: AlertState
  incident: Incident
  smartRoom: SmartRoom
  roomModes: Record<SmartRoom, HomeMode>
  presenceAuto: boolean
  presence: Record<SmartRoom, boolean>
  selected: string | null
  windowOpen: boolean
  kitchenWindowOpen: boolean
  env: Record<EnvironmentDevice, boolean>
}

export function initialState(mode: Mode = 'overview'): State {
  return {
    mode, layer: 'none', cutaway: mode === 'safety', time: 12,
    weather: 'sunny', rainfall: 14, irrigating: false, baseLoad: 2.9,
    preset: 'home', armed: false, garageClosed: false, paused: false, alert: 'ready', incident: 'assistance',
    smartRoom: 'living', roomModes: { living: 'home', primary: 'home', study: 'home' },
    presenceAuto: true, presence: { living: true, primary: true, study: true }, selected: null,
    windowOpen: false, kitchenWindowOpen: false,
    env: { cooling: false, cooking: false, shower: false, vent: false, hood: false, purifier: false },
  }
}

export function sunlight(time: number) {
  const phase = Math.min(1, Math.max(0, (time - 6) / 12))
  const elevation = Math.sin(phase * Math.PI) * (Math.PI / 3.18)
  const azimuth = (phase - 0.5) * Math.PI
  const factor = phase > 0 && phase < 1 ? Math.max(0, Math.sin(elevation)) / Math.sin(Math.PI / 3.18) : 0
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
  s.preset = id
  s.roomModes = { living, primary, study }
  s.armed = id === 'away'
  // A preset must not silently clear an existing alarm or open a closed door.
  if (id === 'away' || id === 'sleep') {
    s.garageClosed = true
    if (s.incident === 'garage' && s.alert === 'pending') s.alert = 'confirmed'
  }
  if (id === 'away' || id === 'sleep' || id === 'eco') {
    for (const device of ['cooling', 'shower', 'vent', 'hood', 'purifier'] as const) s.env[device] = false
    if (!(s.incident === 'smoke' && activeAlert(s))) s.env.cooking = false
  }
}

export function setRoomMode(s: State, room: SmartRoom, mode: HomeMode) {
  if(s.lights)delete s.lights[room]
  if (s.roomModes[room] === mode) return
  s.roomModes[room] = mode
  s.preset = null
  // Arm/disarm is a whole-home action, independent of local lighting.
}

// The presence layer only removes light; room scenes, curtains and screens stay as chosen.
export function lightingAt(s: State, room: SmartRoom) {
  const setting = settings(s, room)
  return s.presenceAuto && !s.presence[room] ? { ...setting, brightness: 0 } : setting
}

export function alarmAction(s: State, action: 'trigger' | 'confirm' | 'clear') {
  if (action === 'trigger' && !activeAlert(s)) {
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
    if (home[mode].screen) screens += room === 'living' ? .16 : .09
  }
  const security = (s.armed ? .01 : 0) + (activeAlert(s) ? .03 : 0)
  const stove = s.env.cooking ? environmentPower.cooking : 0
  const computer = s.computer ? .09 : 0
  const pump = s.irrigating ? .12 : 0
  const cooling = s.env.cooling ? environmentPower.cooling : 0
  const shower = s.env.shower ? environmentPower.shower : 0
  const vent = s.env.vent ? environmentPower.vent : 0
  const hood = s.env.hood ? environmentPower.hood : 0
  const purifier = s.env.purifier ? environmentPower.purifier : 0
  const added = lights + screens + security + stove + computer + pump + cooling + shower + vent + hood + purifier
  return { ...power(s.time, s.weather, s.baseLoad + added), lights, screens, security,
    stove, computer, pump, cooling, shower, vent, hood, purifier, added }
}
