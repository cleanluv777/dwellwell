import house from './house.json'

export const rooms = house.rooms
export const devices = house.devices
export type Mode = 'overview' | 'safety' | 'comfort' | 'green' | 'smart'
export type Layer = 'none' | 'temperature' | 'humidity' | 'particles' | 'activity'
export type Weather = 'sunny' | 'cloudy' | 'overcast' | 'rain'
export type AlertState = 'ready' | 'pending' | 'confirmed' | 'cleared'
export type Incident = 'assistance' | 'smoke' | 'pool' | 'garage'
export type SmartRoom = 'living' | 'primary' | 'study'
export type HomeMode = 'home' | 'away' | 'cinema' | 'reading' | 'sleep'

export const modes = {
  overview: { name: '总览', title: '别墅总览', description: '查看双坡屋顶、花园、泳池和车库，也可以走进室内。', glyph: '⌂', color: '#337d62' },
  safety: { name: '安全', title: '住宅安全', description: '选择一个事件，在模型中查看报警位置与处置过程。', glyph: '✚', color: '#c65f49' },
  comfort: { name: '舒适', title: '采光与天气', description: '在客厅观察不同时间的窗影，以及雨天的自然光。', glyph: '☀', color: '#ab761d' },
  green: { name: '绿色', title: '光伏与雨水', description: '观察屋顶发电、雨水收集及花园灌溉。', glyph: '↯', color: '#327d5b' },
  smart: { name: '智慧', title: '房间模式', description: '分别设置客厅、主卧和次卧的灯光、窗帘与屏幕。', glyph: '◈', color: '#526bbb' },
} satisfies Record<Mode, { name: string; title: string; description: string; glyph: string; color: string }>

export const layers = {
  none: { name: '图层：关闭', min: 0, max: 0, unit: '', index: 0 },
  temperature: { name: '温度', min: 21, max: 29, unit: '°C', index: 0 },
  humidity: { name: '相对湿度', min: 40, max: 80, unit: '%', index: 1 },
  particles: { name: 'PM2.5', min: 0, max: 28, unit: 'µg/m³', index: 2 },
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
  sleep: { label: '睡眠', brightness: 8, kelvin: 2400, curtain: 0, screen: false },
} satisfies Record<HomeMode, { label: string; brightness: number; kelvin: number; curtain: number; screen: boolean }>

export const smartRooms = {
  living: { label: '客厅', fixture: 'Living', position: [.12, 2.42, 2.37] },
  primary: { label: '主卧', fixture: 'Primary', position: [-4.57, 2.43, -2.32] },
  study: { label: '次卧', fixture: 'Study', position: [-.54, 2.43, -2.31] },
} satisfies Record<SmartRoom, { label: string; fixture: string; position: [number, number, number] }>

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

export interface State {
  mode: Mode
  layer: Layer
  cutaway: boolean
  time: number
  weather: Weather
  rainfall: number
  irrigating: boolean
  load: number
  alert: AlertState
  incident: Incident
  smartRoom: SmartRoom
  roomModes: Record<SmartRoom, HomeMode>
  selected: string | null
}

export function initialState(mode: Mode = 'overview'): State {
  return {
    mode, layer: 'none', cutaway: mode === 'safety', time: mode === 'smart' ? 17.7 : 12,
    weather: 'sunny', rainfall: 14, irrigating: false, load: 3.1, alert: 'ready', incident: 'assistance',
    smartRoom: 'living', roomModes: { living: 'home', primary: 'home', study: 'home' }, selected: null,
  }
}

export function sunlight(time: number) {
  const phase = Math.min(1, Math.max(0, (time - 6) / 12))
  const elevation = Math.sin(phase * Math.PI) * (Math.PI / 3.18)
  const azimuth = (phase - 0.5) * Math.PI
  const factor = phase > 0 && phase < 1 ? Math.max(0, Math.sin(elevation)) / Math.sin(Math.PI / 3.18) : 0
  return { elevation, azimuth, factor }
}

export function power(time: number, sky: Weather, load: number) {
  const solar = 4.8 * sunlight(time).factor * weather[sky].factor
  return { solar, load, fromSolar: Math.min(solar, load), grid: Math.max(0, load - solar), surplus: Math.max(0, solar - load) }
}

export const tankCapacity = 500
export const irrigationRate = 12

export function runoff(state: State) {
  return state.weather === 'rain' ? state.rainfall * 82 * .8 / 60 : 0
}

export function formatTime(time: number) {
  const minute = Math.round(time * 60)
  return [Math.floor(minute / 60), minute % 60].map(value => String(value).padStart(2, '0')).join(':')
}
