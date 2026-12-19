export type ActivityResident = 'senior' | 'senior2' | 'adult' | 'child'
export interface ActivityPoint { x: number; z: number; seconds: number; time?: number }
export interface ActivityRecord { resident: ActivityResident; points: [number, number, number, number?][] }

type Node = [number, number]
type Event = { at: number; until?: number; room: string; label?: string }
type Edge = { to: string; points: Node[] }

const centers: Record<string, Node> = {
  living: [-.6, 3.24], dining: [-.6, -1.55], kitchen: [-1.38, -4.91], primary: [4.39, 3.24],
  study: [4.39, -2.15], room4: [-5.04, -3.85], room1: [-5.04, 3.60], room2: [-6.0, -.35],
  room3: [-6.0, .85], room7: [5.9, -4.25], bath: [5.9, .75], oldbath: [-4.12, -.45],
  hall: [1.22, -4.75], service: [3.75, -4.35],
}
const doors: Record<string, { rooms: [string, string]; point: Node }> = {
  room4_dining: { rooms: ['room4', 'dining'], point: [-3.25, -2.75] },
  room1_living: { rooms: ['room1', 'living'], point: [-3.25, 1.0] },
  study_dining: { rooms: ['study', 'dining'], point: [2.05, -3.03] },
  primary_dining: { rooms: ['primary', 'dining'], point: [2.05, .08] },
  child_bath: { rooms: ['study', 'room7'], point: [6.36, -3.75] },
  primary_bath: { rooms: ['primary', 'bath'], point: [3.41, .75] },
  oldbath_dining: { rooms: ['oldbath', 'dining'], point: [-3.13, -.35] },
  room4_bath: { rooms: ['room4', 'room2'], point: [-5.57, -1.67] },
  room1_bath: { rooms: ['room1', 'room3'], point: [-5.57, 1.08] },
}
const open: [string, string][] = [
  ['living', 'dining'], ['dining', 'kitchen'], ['dining', 'hall'], ['hall', 'service'], ['hall', 'kitchen'],
]

const template: Record<ActivityResident, Event[]> = {
  senior: [
    { at: 7 * 60, room: 'room4', label: '起床' }, { at: 7 * 60 + 12, room: 'room2', label: '卫生间' },
    { at: 7 * 60 + 30, room: 'kitchen', label: '厨房' }, { at: 7 * 60 + 55, room: 'dining', label: '早餐' },
    { at: 8 * 60 + 20, room: 'living', label: '客厅' }, { at: 9 * 60 + 40, room: 'room4', label: '休息' },
    { at: 10 * 60 + 50, room: 'room2', label: '卫生间' }, { at: 11 * 60 + 10, room: 'kitchen', label: '厨房' },
    { at: 11 * 60 + 35, room: 'dining', label: '午餐' }, { at: 12 * 60 + 10, room: 'living', label: '客厅' },
    { at: 13 * 60 + 20, room: 'room4', label: '午休' }, { at: 14 * 60 + 50, room: 'oldbath', label: '淋浴' },
    { at: 15 * 60 + 20, room: 'living', label: '客厅' }, { at: 16 * 60 + 40, room: 'room4', label: '休息' },
    { at: 17 * 60 + 20, room: 'kitchen', label: '厨房' }, { at: 17 * 60 + 45, room: 'dining', label: '晚餐' },
    { at: 18 * 60 + 20, room: 'living', label: '客厅' }, { at: 19 * 60 + 50, room: 'room2', label: '卫生间' },
    { at: 20 * 60 + 10, room: 'room4', label: '卧室' }, { at: 21 * 60, room: 'room4', label: '睡觉', until: 22 * 60 + 30 },
  ],
  senior2: [
    { at: 7 * 60 + 5, room: 'room1', label: '起床' }, { at: 7 * 60 + 18, room: 'room3', label: '卫生间' },
    { at: 7 * 60 + 40, room: 'kitchen', label: '厨房' }, { at: 8 * 60, room: 'dining', label: '早餐' },
    { at: 8 * 60 + 30, room: 'living', label: '客厅' }, { at: 9 * 60 + 50, room: 'room1', label: '休息' },
    { at: 11 * 60, room: 'kitchen', label: '厨房' }, { at: 11 * 60 + 30, room: 'dining', label: '午餐' },
    { at: 12 * 60 + 10, room: 'living', label: '客厅' }, { at: 13 * 60, room: 'room1', label: '午休' },
    { at: 15 * 60 + 15, room: 'oldbath', label: '淋浴' }, { at: 15 * 60 + 45, room: 'living', label: '客厅' },
    { at: 17 * 60 + 10, room: 'room1', label: '卧室' }, { at: 17 * 60 + 40, room: 'kitchen', label: '厨房' },
    { at: 18 * 60 + 10, room: 'dining', label: '晚餐' }, { at: 18 * 60 + 50, room: 'living', label: '客厅' },
    { at: 20 * 60 + 10, room: 'room3', label: '卫生间' }, { at: 20 * 60 + 30, room: 'room1', label: '卧室' },
    { at: 21 * 60 + 10, room: 'room1', label: '睡觉', until: 22 * 60 + 40 },
  ],
  adult: [
    { at: 6 * 60 + 40, room: 'primary', label: '起床' }, { at: 6 * 60 + 50, room: 'bath', label: '卫生间' },
    { at: 7 * 60 + 10, room: 'kitchen', label: '厨房' }, { at: 7 * 60 + 35, room: 'dining', label: '早餐' },
    { at: 8 * 60, room: 'primary', label: '主卧办公' }, { at: 9 * 60 + 20, room: 'living', label: '客厅' },
    { at: 10 * 60 + 40, room: 'kitchen', label: '厨房' }, { at: 11 * 60 + 5, room: 'dining', label: '午餐' },
    { at: 11 * 60 + 40, room: 'living', label: '客厅' }, { at: 12 * 60 + 30, room: 'primary', label: '主卧办公' },
    { at: 14 * 60, room: 'living', label: '客厅' }, { at: 15 * 60 + 20, room: 'kitchen', label: '厨房' },
    { at: 15 * 60 + 50, room: 'primary', label: '主卧办公' }, { at: 16 * 60 + 50, room: 'kitchen', label: '厨房' },
    { at: 17 * 60 + 20, room: 'dining', label: '晚餐' }, { at: 18 * 60, room: 'living', label: '客厅' },
    { at: 19 * 60 + 30, room: 'primary', label: '主卧' }, { at: 21 * 60, room: 'bath', label: '卫生间' },
    { at: 21 * 60 + 20, room: 'primary', label: '睡觉', until: 23 * 60 },
  ],
  child: [
    { at: 7 * 60, room: 'study', label: '起床' }, { at: 7 * 60 + 10, room: 'room7', label: '卫生间' },
    { at: 7 * 60 + 25, room: 'dining', label: '早餐' }, { at: 7 * 60 + 50, room: 'study', label: '学习' },
    { at: 10 * 60 + 10, room: 'living', label: '客厅' }, { at: 11 * 60 + 20, room: 'kitchen', label: '厨房' },
    { at: 11 * 60 + 45, room: 'dining', label: '午餐' }, { at: 12 * 60 + 20, room: 'study', label: '学习' },
    { at: 14 * 60, room: 'living', label: '客厅' }, { at: 15 * 60 + 30, room: 'study', label: '学习' },
    { at: 16 * 60 + 50, room: 'living', label: '客厅' }, { at: 17 * 60 + 30, room: 'dining', label: '晚餐' },
    { at: 18 * 60, room: 'study', label: '学习' }, { at: 19 * 60, room: 'room7', label: '卫生间' },
    { at: 19 * 60 + 30, room: 'study', label: '学习' }, { at: 20 * 60 + 30, room: 'living', label: '客厅' },
    { at: 21 * 60 + 10, room: 'room7', label: '卫生间' }, { at: 21 * 60 + 30, room: 'study', label: '睡觉', until: 22 * 60 + 10 },
  ],
}

function graph() {
  const g = new Map<string, Edge[]>()
  const add = (a: string, b: string, points: Node[]) => {
    if (!g.has(a)) g.set(a, [])
    if (!g.has(b)) g.set(b, [])
    g.get(a)!.push({ to: b, points })
    g.get(b)!.push({ to: a, points: [...points].reverse() })
  }
  for (const [a, b] of open) add(a, b, [centers[a], centers[b]])
  for (const { rooms: [a, b], point } of Object.values(doors)) add(a, b, [centers[a], point, centers[b]])
  return g
}

function routeRooms(g: Map<string, Edge[]>, from: string, to: string): Node[] {
  if (from === to) return []
  const queue = [from], parent = new Map<string, { from: string; points: Node[] }>()
  while (queue.length) {
    const at = queue.shift()!
    for (const edge of g.get(at) ?? []) {
      if (edge.to === from || parent.has(edge.to)) continue
      parent.set(edge.to, { from: at, points: edge.points })
      if (edge.to === to) {
        const chunks: Node[][] = [edge.points]
        let current = at
        while (current !== from) {
          const step = parent.get(current)!
          chunks.unshift(step.points)
          current = step.from
        }
        return chunks.flat()
      }
      queue.push(edge.to)
    }
  }
  return []
}

function rng(seed: number) {
  let state = (seed >>> 0) || 1
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

export function generateActivity(seed = 1): ActivityRecord[] {
  const g = graph()
  return (Object.keys(template) as ActivityResident[]).map(resident => {
    const random = rng(seed + Object.keys(template).indexOf(resident) * 7919)
    const events = template[resident].map((event, index) => {
      if (index === 0) return { ...event, at: event.at + Math.round((random() - .5) * 12) }
      const previous = template[resident][index - 1]
      const earliest = previous.at + 8
      return { ...event, at: Math.max(earliest, event.at + Math.round((random() - .5) * 14)) }
    })
    for (let i = 1; i < events.length; i++) {
      if (events[i].at < events[i - 1].at + 8) events[i].at = events[i - 1].at + 8
    }
    const points: [number, number, number, number?][] = []
    let lastRoom = events[0].room
    for (let i = 0; i < events.length; i++) {
      const event = events[i], next = events[i + 1]
      if (lastRoom !== event.room) {
        const path = routeRooms(g, lastRoom, event.room)
        for (const [x, z] of path) points.push([x, z, 0, event.at])
        lastRoom = event.room
      }
      const until = next?.at ?? event.until ?? event.at + 60
      const center = centers[event.room]
      points.push([center[0], center[1], Math.max(1, (until - event.at) * 60), event.at])
    }
    return { resident, points }
  })
}
