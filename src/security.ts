import { assistancePoints, incidents, type State, type Incident, type AssistancePoint } from './simulation.ts'

type Point = { x: number; z: number }

// 仅为模型演示所用。与池边地面的虚线共用一个边界。
export const guardZone = { west: -9.14, east: -1.72, north: -13.84, south: -9.56 }
export function poolRisk(child: Point, adults: Point[]) {
  const {west, east, north, south} = guardZone
  return child.x >= west && child.x <= east && child.z >= north && child.z <= south &&
    !adults.some(a => Math.hypot(a.x - child.x, a.z - child.z) <= 2)
}

export type AlarmRecord = {
  at: number
  incident: Incident
  point: AssistancePoint
  status: 'pending' | 'confirmed' | 'cleared' | 'reset'
  confirmed?: number
  ended?: number
}
export const locationOf = (r: AlarmRecord) =>
  r.incident === 'assistance' ? assistancePoints[r.point].label : incidents[r.incident].location

export function message(r: AlarmRecord) {
  switch (r.incident) {
    case 'assistance': return locationOf(r) + '发出求助，请家人前往查看。'
    case 'pool': return '检测到儿童独自进入泳池危险区域，请家长立即前往花园查看。'
    case 'smoke': return '厨房烟雾探测器报警，请查看厨房情况。'
    case 'garage': return '车库门尚未关闭，请查看车库入口。'
  }
}

const dateValid = (t: unknown) => typeof t === 'number' && Number.isSafeInteger(t) && t > 0 && t <= 8640000000000000
export function readRecords(raw: string | null): AlarmRecord[] {
  try {
    const list = JSON.parse(raw || '[]')
    if (!Array.isArray(list)) return []
    return list.filter(r => r && dateValid(r.at) && Object.hasOwn(incidents,r.incident)
      && typeof r.incident === 'string' && typeof r.point === 'string' && Object.hasOwn(assistancePoints,r.point)
      && ['pending','confirmed','cleared','reset'].includes(r.status)
      && (r.confirmed === undefined || dateValid(r.confirmed))
      && (r.ended === undefined || dateValid(r.ended))).slice(0, 100)
  } catch { return [] }
}

// 状态变动时更新原记录。切换镜头、重绘或重新载入同一存档不新增报警。
export function updateRecords(records: AlarmRecord[], state: State, now = Date.now()) {
  const last = records[0]
  const open = last && !last.ended
  if (open && (state.alert === 'ready' || last.at !== state.alarmAt || last.incident !== state.incident)) {
    last.status = 'reset'
    last.ended = now
  }
  if (state.alert === 'ready') return
  if (!dateValid(state.alarmAt)) state.alarmAt = now
  let current = records.find(r => r.at === state.alarmAt && r.incident === state.incident && r.point === state.assistPoint)
  if (!current) {
    current = {at:state.alarmAt!, incident:state.incident, point:state.assistPoint, status:state.alert}
    records.unshift(current)
    records.splice(100)
  }
  // 生活存档可能早于在安全页做出的处置，不能把已结束的同一报警重新拉响。
  if (current.ended) {
    state.alert = current.status === 'reset' ? 'ready' : 'cleared'
    return
  }
  current.status = state.alert
  if (state.alert === 'confirmed') current.confirmed ??= now
  if (state.alert === 'cleared') current.ended = now
}

export function timeLabel(t: number, date = false) {
  const d = new Date(t)
  const two = (v:number) => String(v).padStart(2, '0')
  return (date ? d.getFullYear() + '/' + two(d.getMonth()+1) + '/' + two(d.getDate()) + ' ' : '') +
    [d.getHours(),d.getMinutes(),d.getSeconds()].map(two).join(':')
}
