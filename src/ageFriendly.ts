import * as THREE from 'three'
import { blocked, extras, route, type Blocked, type Point } from './life/navigation'

type Rect = [number, number, number, number]
type AgeRoute = {
  id: string
  label: string
  start: Point
  end: Point
  color: number
  oldBath: boolean
}
type BuiltRoute = {
  spec: AgeRoute
  points: Point[]
  ok: boolean
  line: THREE.Line
  walker: THREE.Group
  length: number
  offset: number
  turn: boolean
}

const routes: AgeRoute[] = [
  { id: 'elder1-suite', label: '老人房1 → 老人房1卫', start: { x: -4.39, z: -4.28 }, end: { x: -5.65, z: -1.5 }, color: 0x62d4ff, oldBath: false },
  { id: 'elder2-suite', label: '老人房2 → 老人房2卫', start: { x: -4.39, z: 3.22 }, end: { x: -5.65, z: 1.0 }, color: 0x62d4ff, oldBath: false },
  { id: 'elder1-oldbath', label: '老人房1 → 老人浴室淋浴', start: { x: -4.39, z: -4.28 }, end: { x: -3.92, z: -.45 }, color: 0xffc857, oldBath: true },
  { id: 'elder2-oldbath', label: '老人房2 → 老人浴室淋浴', start: { x: -4.39, z: 3.22 }, end: { x: -3.92, z: -.45 }, color: 0xffc857, oldBath: true },
]

const radius = .32
const walkerSpeed = .55

function makeWalker(color: number) {
  const group = new THREE.Group()
  const metal = new THREE.MeshStandardMaterial({ color, metalness: .35, roughness: .42 })
  const dark = new THREE.MeshStandardMaterial({ color: '#334155', metalness: .15, roughness: .55 })
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, z)
    mesh.castShadow = true
    group.add(mesh)
  }
  for (const x of [-.27, .27]) for (const z of [-.32, .32]) {
    add(x, .48, z, .035, .86, .035, metal)
    add(x, .05, z, .09, .09, .09, dark)
  }
  add(0, .9, -.32, .58, .045, .045, metal)
  add(0, .9, .32, .58, .045, .045, metal)
  add(0, .66, -.32, .58, .035, .035, metal)
  add(0, .66, .32, .58, .035, .035, metal)
  add(-.27, .62, 0, .035, .035, .64, metal)
  add(.27, .62, 0, .035, .035, .64, metal)
  const face = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), new THREE.MeshStandardMaterial({ color: '#f3d2b1', roughness: .85 }))
  face.position.set(0, 1.18, 0)
  group.add(face)
  group.name = 'AgeWalker'
  return group
}

let blockers: Rect[] = []
const tickRoute: Blocked = (x, z) => blocked(blockers, x, z, false, radius)

export class AgeFriendlyScene {
  readonly group = new THREE.Group()
  private readonly paths = new THREE.Group()
  private readonly walkers = new THREE.Group()
  private readonly windowGroup = new THREE.Group()
  private readonly windowLines: Record<string, THREE.LineSegments> = {}
  private readonly built: BuiltRoute[] = []
  private showWalkers = false
  private time = 0

  constructor(world: THREE.Scene, collisionBoxes: Rect[]) {
    blockers = collisionBoxes.concat(extras)
    this.group.name = 'AgeFriendlyOverlay'
    this.paths.name = 'AgeFriendlyRoutes'
    this.walkers.name = 'AgeFriendlyWalkers'
    this.windowGroup.name = 'AgeFriendlyWindows'
    this.group.add(this.paths, this.walkers, this.windowGroup)
    this.group.visible = false
    this.windowGroup.visible = false
    const addWindow = (id: string, z: number) => {
      const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.42, 1.50, .10))
      const line = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
        color: 0xffc857, transparent: true, opacity: .95, depthTest: false, toneMapped: false,
      }))
      line.position.set(-5.125, 1.65, z)
      line.renderOrder = 32
      this.windowGroup.add(line)
      this.windowLines[id] = line
      // A small metal stay marks the 100 mm opening limiter.
      const limiter = new THREE.Group()
      limiter.name = 'WindowSafetyLimiter-' + id
      const metal = new THREE.MeshStandardMaterial({ color: '#b9bdb7', metalness: .55, roughness: .35 })
      const box = new THREE.Mesh(new THREE.BoxGeometry(.055, .18, .055), metal)
      box.position.set(-4.43, 2.17, z + (z < 0 ? .055 : -.055))
      limiter.add(box)
      const cable = new THREE.Mesh(new THREE.BoxGeometry(.30, .012, .012), metal)
      cable.position.set(-4.58, 2.25, z + (z < 0 ? .055 : -.055))
      cable.rotation.y = .12
      limiter.add(cable)
      this.windowGroup.add(limiter)
    }
    addWindow('window1', -5.93)
    addWindow('window2', 5.93)
    for (const spec of routes) {
      const found = route(spec.start, spec.end, tickRoute, 48000)
      const points = found ? [spec.start, ...found] : [spec.start, spec.end]
      const geometry = new THREE.BufferGeometry().setFromPoints(points.map(point =>
        new THREE.Vector3(point.x, .235, point.z)))
      const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({
        color: spec.color, transparent: true, opacity: found ? .95 : .75, toneMapped: false, depthTest: false,
      }))
      line.renderOrder = 30
      this.paths.add(line)
      const walker = makeWalker(spec.color)
      walker.visible = false
      this.walkers.add(walker)
      this.built.push({
        spec, points, ok: Boolean(found), line, walker,
        length: points.reduce((sum, point, index) => index ? sum + Math.hypot(point.x - points[index - 1].x, point.z - points[index - 1].z) : 0, 0),
        offset: this.built.length * .31,
        turn: !blocked(blockers, spec.end.x, spec.end.z, false, .55),
      })
    }
    world.add(this.group)
  }

  get status() {
    const failed = this.built.filter(item => !item.ok)
    const narrow = this.built.filter(item => item.ok && !item.turn)
    const parts: string[] = []
    if (failed.length) parts.push('通道不足：' + failed.map(item => item.spec.label).join('、'))
    else parts.push('4 条路线通过助行器净宽检查')
    if (narrow.length) {
      const endpoints = new Set(narrow.map(item => item.spec.end.x + ',' + item.spec.end.z))
      parts.push(endpoints.size + ' 处卫生间内缺少 0.55m 转身空间')
    }
    return parts.length ? parts.join('；') : '4 条无障碍路线均通过助行器净宽和转身检查'
  }

  showRoutes(walkers = false) {
    this.showWalkers = walkers
    this.group.visible = true
    this.paths.visible = true
    this.windowGroup.visible = false
    this.walkers.visible = walkers
    for (const item of this.built) {
      item.walker.visible = walkers
      ;(item.line.material as THREE.LineBasicMaterial).color.set(item.ok ? item.spec.color : 0xff4d4d)
    }
  }

  showWindow(id: 'window1' | 'window2') {
    this.showWalkers = false
    this.group.visible = true
    this.paths.visible = false
    this.walkers.visible = false
    this.windowGroup.visible = true
    for (const [name, line] of Object.entries(this.windowLines)) line.visible = name === id
  }

  hide() {
    this.group.visible = false
  }

  tick(delta: number) {
    if (!this.group.visible || !this.showWalkers) return
    this.time = (this.time + delta * walkerSpeed / 11) % 1
    for (const item of this.built) {
      if (!item.walker.visible) continue
      this.place(item, (this.time + item.offset) % 1)
    }
  }

  private place(item: BuiltRoute, fraction: number) {
    const path = item.points
    if (path.length < 2) {
      item.walker.position.set(path[0].x, 0, path[0].z)
      return
    }
    const total = item.length
    let remaining = fraction * total
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i]
      const part = Math.hypot(b.x - a.x, b.z - a.z)
      if (remaining > part) { remaining -= part; continue }
      const mix = part ? remaining / part : 0
      const x = a.x + (b.x - a.x) * mix, z = a.z + (b.z - a.z) * mix
      item.walker.position.set(x, 0, z)
      item.walker.rotation.y = Math.atan2(b.x - a.x, b.z - a.z)
      return
    }
    const end = path.at(-1)!
    item.walker.position.set(end.x, 0, end.z)
  }
}
