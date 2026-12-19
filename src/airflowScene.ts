import * as THREE from 'three'
import { acIds, airflowDoors, rooms, windowIds, type AirflowDoorId, type State, type WindowId } from './simulation'

type Vec3 = [number, number, number]
type EndpointKind = 'wind' | 'ac' | 'stack' | 'mechanical'
type Endpoint = {
  id: string
  room: string
  points: Vec3[]
  category: EndpointKind
}
type Edge = { to: string; points: Vec3[] }
type AirPath = { points: Vec3[]; color: number }

const Y = 1.3
const windowSide: Record<WindowId, 'north' | 'south' | 'east' | 'west'> = {
  living: 'south', kitchen: 'north', primary: 'south', study: 'east', room4: 'north',
  room1: 'south', room2: 'west', room3: 'west', room7: 'east', bath: 'east',
}
const windowRoom: Record<WindowId, string> = {
  living: 'living', kitchen: 'kitchen', primary: 'primary', study: 'study', room4: 'room4',
  room1: 'room1', room2: 'room2', room3: 'room3', room7: 'room7', bath: 'bath',
}
const walkDoors: AirflowDoorId[] = [
  'room4_dining', 'room1_living', 'study_dining', 'primary_dining',
  'child_bath', 'primary_bath', 'oldbath_dining', 'room4_bath', 'room1_bath',
]
const doorPoints: Record<string, Vec3> = {
  room4_dining: [-3.25, 1.25, -2.75],
  room1_living: [-3.25, 1.25, 1.0],
  study_dining: [2.05, 1.25, -3.03],
  primary_dining: [2.05, 1.25, .08],
  child_bath: [6.36, 1.25, -3.75],
  primary_bath: [3.41, 1.25, .75],
  oldbath_dining: [-3.13, 1.25, -.35],
  room4_bath: [-5.57, 1.25, -1.67],
  room1_bath: [-5.57, 1.25, 1.08],
  entry: [1.22, 1.25, -5.9],
  garage: [6.67, 1.25, -11.7],
}
const openPlan: [string, string][] = [
  ['living', 'dining'], ['dining', 'kitchen'], ['dining', 'hall'],
  ['hall', 'service'], ['hall', 'kitchen'],
]
const colors: Record<EndpointKind, number> = {
  wind: 0x59d7ff, ac: 0xc49cff, stack: 0xffd166, mechanical: 0xff9f43,
}

const roomCenter = (id: string): Vec3 => {
  if (id === 'garage') return [9.7, Y, -11.7]
  const room = rooms.find(candidate => candidate.id === id)
  if (!room) throw new Error('未知气流房间 ' + id)
  const [x0, z0, x1, z1] = room.bounds
  return [(x0 + x1) / 2, Y, (z0 + z1) / 2]
}
const windowPoint = (id: WindowId): Vec3 => {
  const room = rooms.find(candidate => candidate.id === windowRoom[id])
  if (!room) throw new Error('未知窗房间 ' + id)
  const [x0, z0, x1, z1] = room.bounds
  const side = windowSide[id]
  if (side === 'south') return [(x0 + x1) / 2, Y, z1]
  if (side === 'north') return [(x0 + x1) / 2, Y, z0]
  if (side === 'east') return [x1, Y, (z0 + z1) / 2]
  return [x0, Y, (z0 + z1) / 2]
}
const outsidePoint = (window: Vec3, side: 'north' | 'south' | 'east' | 'west'): Vec3 => {
  if (side === 'south') return [window[0], Y, window[2] + 2.5]
  if (side === 'north') return [window[0], Y, window[2] - 2.5]
  if (side === 'east') return [window[0] + 2.5, Y, window[2]]
  return [window[0] - 2.5, Y, window[2]]
}
const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const same = (a: Vec3, b: Vec3) => distance(a, b) < .001
const clean = (points: Vec3[]) => points.filter((point, index) => !index || !same(point, points[index - 1]))
const edgePoints = (from: string, to: string, point: Vec3): Vec3[] => [roomCenter(from), point, roomCenter(to)]

function makeGraph(state: State) {
  const graph = new Map<string, Edge[]>()
  const add = (a: string, b: string, points: Vec3[]) => {
    if (!graph.has(a)) graph.set(a, [])
    if (!graph.has(b)) graph.set(b, [])
    graph.get(a)!.push({ to: b, points })
    graph.get(b)!.push({ to: a, points: [...points].reverse() })
  }
  for (const [a, b] of openPlan) add(a, b, [roomCenter(a), roomCenter(b)])
  for (const id of walkDoors) {
    if (!state.airflow.doors[id]) continue
    const [a, b] = airflowDoors[id].rooms
    const point = doorPoints[id]
    add(a, b, edgePoints(a, b, point))
  }
  return graph
}

export function buildAirflowPaths(state: State): AirPath[] {
  const graph = makeGraph(state)
  const sources: Endpoint[] = []
  const sinks: Endpoint[] = []
  const addWindow = (id: WindowId) => {
    if (!state.airflow.windows[id]) return
    const side = windowSide[id]
    const room = windowRoom[id]
    const point = windowPoint(id)
    const outside = outsidePoint(point, side)
    if (side === 'south' || side === 'east') {
      sources.push({ id: 'window-' + id, room, points: [outside, point, roomCenter(room)], category: 'wind' })
    } else {
      sinks.push({ id: 'window-' + id, room, points: [roomCenter(room), point, outside], category: 'wind' })
    }
  }
  for (const id of windowIds) addWindow(id)
  if (state.airflow.doors.entry) {
    sinks.push({ id: 'entry', room: 'hall', points: [roomCenter('hall'), doorPoints.entry, [1.22, Y, -8.5]], category: 'wind' })
  }
  if (state.airflow.doors.garage) {
    const point = doorPoints.garage
    const outside: Vec3 = [point[0] - 2.5, Y, point[2]]
    sources.push({ id: 'garage-in', room: 'garage', points: [outside, point, roomCenter('garage')], category: 'wind' })
    sinks.push({ id: 'garage-out', room: 'garage', points: [roomCenter('garage'), point, outside], category: 'wind' })
  }
  if (state.airflow.mechanical.bathExhaust) {
    for (const room of ['bath', 'room2', 'room3', 'room7', 'oldbath']) {
      const center = roomCenter(room)
      sinks.push({ id: 'bath-' + room, room, points: [center, [center[0], 2.85, center[2]]], category: 'mechanical' })
    }
  }
  if (state.airflow.mechanical.kitchenHood) {
    const center = roomCenter('kitchen')
    sinks.push({ id: 'hood', room: 'kitchen', points: [center, [center[0], 2.85, center[2]]], category: 'mechanical' })
  }
  if (state.airflow.mechanical.acSupply) {
    for (const id of acIds) {
      const center = roomCenter(id)
      const unit: Vec3 = id === 'kitchen' ? [-2.55, 2.84, -4.45] : [center[0], 2.45, center[2]]
      sources.push({ id: 'ac-' + id, room: id, points: [unit, center], category: 'ac' })
    }
  }

  const paths: AirPath[] = []
  const seen = new Set<string>()
  const bfs = (start: string, goal: string): { nodes: string[]; points: Vec3[] } | undefined => {
    if (start === goal) return { nodes: [start], points: [roomCenter(start)] }
    const queue = [start], parent = new Map<string, { from: string; points: Vec3[] }>()
    while (queue.length) {
      const current = queue.shift()!
      for (const edge of graph.get(current) ?? []) {
        if (parent.has(edge.to) || edge.to === start) continue
        parent.set(edge.to, { from: current, points: edge.points })
        if (edge.to === goal) {
          const nodes = [goal], chunks: Vec3[][] = [edge.points]
          let at = current
          while (at !== start) {
            const step = parent.get(at)!
            nodes.unshift(at)
            chunks.unshift(step.points)
            at = step.from
          }
          nodes.unshift(start)
          return { nodes, points: clean(chunks.flat()) }
        }
        queue.push(edge.to)
      }
    }
    return undefined
  }
  const addPath = (source: Endpoint, sink: Endpoint, via?: string) => {
    const key = source.id + '|' + sink.id + '|' + (via ?? '')
    if (seen.has(key)) return
    const sourceToRoom = bfs(source.room, via ?? sink.room)
    if (!sourceToRoom) return
    let points = clean([...source.points, ...sourceToRoom.points])
    if (via) {
      const roomToSink = bfs(via, sink.room)
      if (!roomToSink) return
      points = clean([...points, ...roomToSink.points])
    }
    points = clean([...points, ...sink.points])
    if (points.length < 2) return
    seen.add(key)
    const category = sink.category === 'mechanical' ? 'mechanical' : source.category
    paths.push({ points, color: colors[category] })
  }
  for (const source of sources) {
    const reachable = sinks.map(sink => ({ sink, path: bfs(source.room, sink.room) }))
      .filter((entry): entry is { sink: Endpoint; path: { nodes: string[]; points: Vec3[] } } => Boolean(entry.path))
      .sort((a, b) => a.path.points.length - b.path.points.length)
    for (const { sink } of reachable.slice(0, 3)) addPath(source, sink)
  }
  // Every room gets at least one visible stream, even when it is an internal
  // room without a facade window.
  for (const room of rooms) {
    const source = sources.map(candidate => ({ candidate, path: bfs(candidate.room, room.id) }))
      .filter((entry): entry is { candidate: Endpoint; path: { nodes: string[]; points: Vec3[] } } => Boolean(entry.path))
      .sort((a, b) => a.path.points.length - b.path.points.length)[0]
    const sink = sinks.map(candidate => ({ candidate, path: bfs(room.id, candidate.room) }))
      .filter((entry): entry is { candidate: Endpoint; path: { nodes: string[]; points: Vec3[] } } => Boolean(entry.path))
      .sort((a, b) => a.path.points.length - b.path.points.length)[0]
    if (source && sink) addPath(source.candidate, sink.candidate, room.id)
  }
  if (state.airflow.mechanical.stack) {
    for (const room of ['living', 'dining', 'kitchen']) {
      const center = roomCenter(room)
      paths.push({ points: [[center[0], .25, center[2]], [center[0], 2.8, center[2]]], color: colors.stack })
    }
  }
  return paths
}

export class AirflowScene {
  readonly group = new THREE.Group()
  private points?: THREE.Points
  private lines?: THREE.LineSegments
  private paths: AirPath[] = []
  private phases: number[] = []
  private signature = ''
  private geometry?: THREE.BufferGeometry
  private readonly material: THREE.PointsMaterial

  constructor() {
    this.group.name = 'WholeHouseAirflow'
    this.group.visible = false
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 64
    const context = canvas.getContext('2d')!
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(.45, 'rgba(255,255,255,.95)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 64, 64)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    this.material = new THREE.PointsMaterial({
      size: 8, sizeAttenuation: false, map: texture, transparent: true, opacity: 1, depthWrite: false,
      vertexColors: true, blending: THREE.NormalBlending, alphaTest: .01,
    })
  }

  update(state: State) {
    const visible = state.layer === 'airflow'
    this.group.visible = visible
    if (!visible) return
    const signature = JSON.stringify(state.airflow)
    if (signature === this.signature) return
    this.signature = signature
    this.rebuild(buildAirflowPaths(state))
  }

  private rebuild(paths: AirPath[]) {
    this.paths = paths
    this.geometry?.dispose()
    this.points?.removeFromParent()
    this.lines?.removeFromParent()
    this.points = undefined
    this.lines = undefined
    this.phases = []
    const perPath = 12
    const count = paths.length * perPath
    if (!count) return
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const color = new THREE.Color()
    paths.forEach((path, pathIndex) => {
      color.setHex(path.color)
      for (let i = 0; i < perPath; i++) {
        const index = pathIndex * perPath + i
        colors[index * 3] = color.r
        colors[index * 3 + 1] = color.g
        colors[index * 3 + 2] = color.b
        this.phases.push((i + .35 * Math.sin(pathIndex * 2.7 + i)) / perPath)
      }
    })
    this.geometry = new THREE.BufferGeometry()
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.points = new THREE.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = 8
    this.group.add(this.points)
    const linePositions: number[] = []
    const lineColors: number[] = []
    for (const path of paths) {
      color.setHex(path.color)
      for (let i = 1; i < path.points.length; i++) {
        linePositions.push(...path.points[i - 1], ...path.points[i])
        lineColors.push(color.r, color.g, color.b, color.r, color.g, color.b)
      }
    }
    const lineGeometry = new THREE.BufferGeometry()
    lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3))
    lineGeometry.setAttribute('color', new THREE.Float32BufferAttribute(lineColors, 3))
    this.lines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: .22, depthWrite: false,
    }))
    this.lines.frustumCulled = false
    this.lines.renderOrder = 7
    this.group.add(this.lines)
    this.tick(0)
  }

  tick(seconds: number) {
    if (!this.points || !this.geometry) return
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute
    const perPath = 12
    let index = 0
    for (const path of this.paths) {
      const lengths: number[] = []
      let total = 0
      for (let i = 1; i < path.points.length; i++) {
        const length = distance(path.points[i - 1], path.points[i])
        lengths.push(length)
        total += length
      }
      if (!total) {
        index += perPath
        continue
      }
      for (let i = 0; i < perPath; i++) {
        const t = (this.phases[index] + seconds * .12) % 1
        let remaining = t * total, segment = 0
        while (segment < lengths.length - 1 && remaining > lengths[segment]) {
          remaining -= lengths[segment]
          segment++
        }
        const a = path.points[segment], b = path.points[Math.min(path.points.length - 1, segment + 1)]
        const fraction = lengths[segment] ? remaining / lengths[segment] : 0
        position.setXYZ(index,
          a[0] + (b[0] - a[0]) * fraction,
          a[1] + (b[1] - a[1]) * fraction,
          a[2] + (b[2] - a[2]) * fraction)
        index++
      }
    }
    position.needsUpdate = true
  }
}
