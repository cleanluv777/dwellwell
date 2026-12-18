import * as THREE from 'three'

const pool = { x: -5.43, z: -11.70, width: 5.8, depth: 2.7 }

export class Rain {
  readonly drops: THREE.LineSegments
  readonly ripples = new THREE.Group()
  private readonly positions: THREE.BufferAttribute
  private readonly seeds: { x: number; z: number; phase: number; size: number }[] = []

  constructor() {
    while (this.seeds.length < 1500) {
      const x = THREE.MathUtils.randFloat(-14, 14)
      const z = THREE.MathUtils.randFloat(-14.0, 10.5)
      const villa = Math.abs(x) < 7.19 && z > -6.20 && z < 6.20
      const garage = x > 7.50 && x < 11.90 && z > -2.40 && z < 4.10
      if (!villa && !garage) this.seeds.push({ x, z, phase: Math.random(), size: THREE.MathUtils.randFloat(.20, .48) })
    }
    const geo = new THREE.BufferGeometry()
    this.positions = new THREE.BufferAttribute(new Float32Array(this.seeds.length * 6), 3).setUsage(THREE.DynamicDrawUsage)
    geo.setAttribute('position', this.positions)
    this.drops = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color: '#bdddf1', transparent: true, opacity: .55, depthWrite: false, toneMapped: false,
    }))
    this.drops.frustumCulled = false
    this.drops.visible = false
    const ring = new THREE.RingGeometry(.82, 1, 24)
    for (let i = 0; i < 22; i++) {
      const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: '#d6f8ff', transparent: true, depthWrite: false }))
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(pool.x + THREE.MathUtils.randFloatSpread(pool.width), .066 + i * .00002,
        pool.z + THREE.MathUtils.randFloatSpread(pool.depth))
      this.ripples.add(mesh)
    }
    this.ripples.visible = false
  }

  render(seconds: number, rainfall: number) {
    this.drops.visible = this.ripples.visible = rainfall > 0
    if (!rainfall) return
    this.drops.geometry.setDrawRange(0, Math.floor(THREE.MathUtils.clamp(rainfall / 32, .29, 1) * this.seeds.length) * 2)
    for (const [i, drop] of this.seeds.entries()) {
      const y = (1 - ((drop.phase + seconds * (.64 + drop.size * .85)) % 1)) * 10.4
      this.positions.setXYZ(i * 2, drop.x, y, drop.z)
      this.positions.setXYZ(i * 2 + 1, drop.x + .07, y + drop.size, drop.z - .02)
    }
    this.positions.needsUpdate = true
    for (const [i, node] of this.ripples.children.entries()) {
      const ring = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
      const age = (seconds * .78 + i * .461) % 1
      ring.scale.setScalar(.035 + age * .22)
      ring.material.opacity = (1 - age) * .62
    }
  }
}

function smokeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 96
  const ctx = canvas.getContext('2d')!
  const gradient = ctx.createRadialGradient(48, 48, 4, 48, 48, 46)
  gradient.addColorStop(0, '#eff2ef')
  gradient.addColorStop(.42, '#a6aea9bd')
  gradient.addColorStop(1, '#68736f00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 96, 96)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export class Smoke {
  readonly group = new THREE.Group()
  private opacity = 0
  private readonly puffs: THREE.Sprite[]

  constructor() {
    const map = smokeTexture()
    this.puffs = Array.from({ length: 13 }, () => new THREE.Sprite(new THREE.SpriteMaterial({
      map, color: '#b8bdb9', transparent: true, depthWrite: false, opacity: 0,
    })))
    this.group.add(...this.puffs)
    this.group.visible = false
  }

  render(seconds: number, delta: number, active: boolean) {
    this.opacity = THREE.MathUtils.lerp(this.opacity, active ? 1 : 0, 1 - Math.exp(-delta * (active ? 4 : 1.8)))
    this.group.visible = this.opacity > .015
    if (!this.group.visible) return
    for (const [i, puff] of this.puffs.entries()) {
      const age = (seconds * .33 + i / this.puffs.length) % 1
      puff.position.set(-2.20 - age * .52 + Math.sin(i * 2.4 + age * 2) * age * .18,
        1.11 + age * 1.54, -5.20 + Math.cos(i * 2 + age * 3) * age * .38)
      puff.scale.setScalar(.16 + age * .76)
      puff.material.opacity = (1 - age) * Math.min(1, age * 13) * this.opacity * .83
    }
  }
}

export function waterNormals() {
  const width = 64
  const pixels = new Uint8Array(width * width * 4)
  const normal = new THREE.Vector3()
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const angleX = x / width * Math.PI * 2
      const angleY = y / width * Math.PI * 2
      normal.set(.29 * Math.cos(2 * angleX + angleY) + .13 * Math.cos(4 * angleX - 3 * angleY),
        .30 * Math.sin(angleX + 3 * angleY) + .11 * Math.cos(3 * angleY - 5 * angleX), 1).normalize()
      const i = (y * width + x) * 4
      pixels[i] = (normal.x * .5 + .5) * 255
      pixels[i+1] = (normal.y * .5 + .5) * 255
      pixels[i+2] = (normal.z * .5 + .5) * 255
      pixels[i+3] = 255
    }
  }
  const map = new THREE.DataTexture(pixels, width, width)
  map.needsUpdate = true
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(1.4, 1.4)
  return map
}

export class CinemaScreen {
  readonly texture: THREE.CanvasTexture
  private readonly context: CanvasRenderingContext2D
  private lastFrame = -1

  constructor() {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 144
    this.context = canvas.getContext('2d')!
    this.texture = new THREE.CanvasTexture(canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.flipY = false
    this.render(0)
  }

  render(seconds: number) {
    const frame = Math.floor(seconds * 12)
    if (frame === this.lastFrame) return
    this.lastFrame = frame
    const ctx = this.context
    const drift = seconds * 12
    const sky = ctx.createLinearGradient(0, 0, 0, 145)
    sky.addColorStop(0, '#263857')
    sky.addColorStop(.64, '#bd807c')
    sky.addColorStop(1, '#e3ad83')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 256, 144)
    ctx.fillStyle = '#ffe1a5'
    ctx.beginPath()
    ctx.arc(174 + Math.sin(seconds * .22) * 22, 54, 17, 0, Math.PI * 2)
    ctx.fill()
    for (const [layer, tint] of ['#626988', '#414c6c', '#273b58'].entries()) {
      ctx.fillStyle = tint
      ctx.beginPath()
      ctx.moveTo(0, 145)
      for (let x = 0; x <= 256; x += 8) {
        const offset = x + drift * (.25 + layer * .37)
        ctx.lineTo(x, 93 + layer * 13 + 9 * Math.sin(offset / 23 + layer) + 5 * Math.cos(offset / 10 + layer * 2))
      }
      ctx.lineTo(256, 145)
      ctx.fill()
    }
    this.texture.needsUpdate = true
  }
}
