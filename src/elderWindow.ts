import * as THREE from 'three'
import type { WindowMode } from './simulation'

const TILT_ANGLE = THREE.MathUtils.degToRad(7)
const TURN_ANGLE = Math.PI / 2
const metal = new THREE.MeshStandardMaterial({ color: '#a8ada8', metalness: .72, roughness: .28 })

function rod(name: string, a: THREE.Vector3, b: THREE.Vector3) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, a.distanceTo(b), 8), metal)
  mesh.name = name
  mesh.position.copy(a).add(b).multiplyScalar(.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  mesh.castShadow = true
  return mesh
}

/**
 * 老人房内开内倒窗的两个上扇。
 * 内开绕外侧竖轴转 90°，内倒绕下沿水平轴转 7°。
 * 上/下合页销、下沿承重销、侧/上锁点和斜拉杆按模式显示。
 */
export class ElderWindow {
  private readonly parts: {
    hinge: 'left' | 'right'
    pivot: THREE.Group
    sash: THREE.Group
    turn: number
    inward: 1 | -1
    pins: THREE.Group
    hinges: THREE.Group
    locks: THREE.Group
    stay: THREE.Group
  }[] = []
  private tilt = 0
  private turn = 0
  private target: WindowMode = 'closed'

  constructor(private readonly window: THREE.Group, private readonly tag: string) {
    for (const side of ['Left', 'Right'] as const) {
      const sash = window.getObjectByName(tag + 'Sash' + side) as THREE.Group | undefined
      if (!sash) throw new Error('模型缺少老人房窗扇 ' + tag + side)
      window.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(sash)
      const width = box.max.x - box.min.x
      const y0 = sash.position.y
      const y1 = box.max.y
      const z = sash.position.z
      const hinge = side === 'Left' ? 'left' : 'right'
      const hingeX = sash.position.x + (hinge === 'left' ? -width / 2 : width / 2)
      const inward: 1 | -1 = z < 0 ? 1 : -1
      const pivot = new THREE.Group()
      pivot.name = tag + 'TurnPivot' + side
      pivot.position.set(hingeX, y0, z)
      window.add(pivot)
      pivot.attach(sash)
      sash.rotation.set(0, 0, 0)

      const hinges = new THREE.Group()
      hinges.name = tag + 'HingePins' + side
      for (const y of [y0 + .07, y1 - .07]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .14, 10), metal)
        pin.position.set(hingeX, y, z)
        pin.castShadow = true
        hinges.add(pin)
      }

      const pins = new THREE.Group()
      pins.name = tag + 'BearingPins' + side
      for (const dx of [-width * .34, width * .34]) {
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, .10, 10), metal)
        pin.position.set(sash.position.x + dx, y0 + .015, z)
        pin.castShadow = true
        pins.add(pin)
      }

      const locks = new THREE.Group()
      locks.name = tag + 'Locks' + side
      for (const [dx, y] of [[-width * .44, (y0 + y1) / 2], [width * .44, y1 - .16]]) {
        const lock = new THREE.Mesh(new THREE.BoxGeometry(.035, .09, .03), metal)
        lock.position.set(sash.position.x + dx, y, z)
        lock.castShadow = true
        locks.add(lock)
      }

      const stay = new THREE.Group()
      stay.name = tag + 'Stay' + side
      // 斜拉杆/剪刀撑，上倒时连接窗扇上角与窗框上角；内开时脱开。
      const inner = hinge === 'left' ? 1 : -1
      const a = new THREE.Vector3(sash.position.x + inner * width * .32, y1 - .07, z)
      const b = new THREE.Vector3(sash.position.x + inner * width * .62, y1 + .07, z)
      const c = new THREE.Vector3(sash.position.x - inner * width * .08, y1 - .07, z)
      stay.add(rod(tag + 'StayArm' + side, a, b))
      stay.add(rod(tag + 'StayArm' + side + 'B', b, c))

      window.add(hinges, pins, locks, stay)
      this.parts.push({ hinge, pivot, sash, turn: 0, inward, pins, hinges, locks, stay })
    }
  }

  setMode(mode: WindowMode, dt: number, paused = false) {
    this.target = mode
    if (paused) {
      this.tilt = mode === 'tilt' ? 1 : 0
      this.turn = mode === 'turn' ? 1 : 0
    } else {
      this.tilt = THREE.MathUtils.damp(this.tilt, mode === 'tilt' ? 1 : 0, 8, dt)
      this.turn = THREE.MathUtils.damp(this.turn, mode === 'turn' ? 1 : 0, 8, dt)
    }
    for (const part of this.parts) {
      part.sash.rotation.x = part.inward * TILT_ANGLE * this.tilt
      const sign = part.hinge === 'left' ? -part.inward : part.inward
      part.pivot.rotation.y = sign * TURN_ANGLE * this.turn
      const open = mode !== 'closed'
      part.hinges.visible = mode === 'turn' || !open
      part.pins.visible = mode === 'tilt' || !open
      part.locks.visible = !open
      part.stay.visible = mode === 'tilt' && this.tilt > .05
    }
  }

  get mode() {
    return this.target
  }
}
