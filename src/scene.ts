import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import house from './house.json'
import { CinemaScreen, Rain, Smoke, waterNormals } from './effects'
import { devices, home, incidents, initialState, irrigationRate, layers, power, rooms, runoff, smartRooms,
  sunlight, tankCapacity, weather, type Layer, type SmartRoom, type State } from './simulation'

type Point = [number, number, number]
type Box2 = [number, number, number, number]
type Hook = { pick(id: string): void; fps(value: number): void }
type Standard = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

export const views: Record<string, { title: string; camera: Point; target: Point }> = {
  overview: { title: '别墅总览', camera: [18.4, 16.9, 25.4], target: [0, .90, 2.15] },
  plan: { title: '户型俯视', camera: [.01, 26.8, 2.1], target: [0, .10, .45] },
  living: { title: '客厅视点', camera: [-4.72, 1.76, 1.35], target: [-.23, 1.15, 3.21] },
  primary: { title: '主卧视点', camera: [-2.46, 1.75, -2.27], target: [-4.83, 1.17, -2.21] },
  study: { title: '次卧视点', camera: [1.36, 1.75, -2.24], target: [-1.03, 1.16, -2.19] },
  kitchen: { title: '厨房视点', camera: [3.47, 1.75, 3.35], target: [6.08, 1.17, 2.53] },
  smoke: { title: '厨房告警视点', camera: [3.46, 4.99, 5.62], target: [5.71, 1.01, 2.85] },
  bath: { title: '卫生间视点', camera: [5.05, 6.17, -.39], target: [2.70, .66, -2.16] },
  roof: { title: '光伏屋顶', camera: [11.4, 11.44, 13.0], target: [1.26, 3.32, 1.10] },
  garden: { title: '花园视点', camera: [-13.5, 7.2, 13.1], target: [-5.55, .90, 4.90] },
  pool: { title: '泳池视点', camera: [-11.05, 6.10, 11.48], target: [-5.12, .16, 7.25] },
  garage: { title: '车库视点', camera: [13.37, 4.90, 10.60], target: [8.77, 1.44, 3.64] },
  harvest: { title: '雨水回收', camera: [-13.4, 9.2, 11.9], target: [-5.65, 2.15, 3.70] },
  entry: { title: '入户视点', camera: [2.48, 1.75, 5.87], target: [2.48, 1.75, .18] },
}

const ROOT = import.meta.env.BASE_URL + 'models/'
const FLOOR = .193
const up = new THREE.Vector3(0, 1, 0)
const toVector = (p: Point) => new THREE.Vector3(...p)
const colors = [new THREE.Color('#316bc9'), new THREE.Color('#f4d05d'), new THREE.Color('#e2523e')]

function heatColor(t: number) {
  const amount = THREE.MathUtils.clamp(t, 0, 1)
  return amount < .5
    ? colors[0].clone().lerp(colors[1], amount * 2)
    : colors[1].clone().lerp(colors[2], (amount - .5) * 2)
}

function heatTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 260
  canvas.height = 164
  const context = canvas.getContext('2d')!
  const buffer = context.createImageData(canvas.width, canvas.height)
  const points = house.activity.flatMap(route => route.points).map(([x, z, seconds]) => ({
    x, z, seconds, room: rooms.find(({ bounds: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1)?.id,
  }))
  const ramp = Array.from({ length: 181 }, (_, i) => heatColor(i / 180).getHex())
  for (let j = 0; j < canvas.height; j++) {
    for (let i = 0; i < canvas.width; i++) {
      const x = -6.6 + (i + .5) / canvas.width * 13.2
      const z = -4.12 + (j + .5) / canvas.height * 8.24
      const room = rooms.find(({ bounds: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1)
      if (!room) continue
      let stay = 0
      for (const p of points) {
        if (p.room === room.id) stay += p.seconds * Math.exp(-((x - p.x) ** 2 + (z - p.z) ** 2) / .42)
      }
      const color = ramp[Math.round(Math.min(180, stay))]
      const pixel = (j * canvas.width + i) * 4
      buffer.data[pixel] = (color >> 16) & 255
      buffer.data[pixel + 1] = (color >> 8) & 255
      buffer.data[pixel + 2] = color & 255
      buffer.data[pixel + 3] = Math.min(205, 83 + Math.round(stay * 1.1))
    }
  }
  context.putImageData(buffer, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function floorPlane(width: number, depth: number, material: THREE.MeshBasicMaterial) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material)
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

class Flow {
  private readonly line: THREE.Mesh
  private readonly dots: THREE.Mesh[]
  private readonly path: THREE.CurvePath<THREE.Vector3>
  readonly group = new THREE.Group()

  constructor(points: Point[], color: number) {
    this.path = new THREE.CurvePath()
    for (let i = 1; i < points.length; i++) {
      this.path.add(new THREE.LineCurve3(toVector(points[i - 1]), toVector(points[i])))
    }
    const material = new THREE.MeshBasicMaterial({ color, depthTest: false, toneMapped: false, transparent: true, opacity: .70 })
    this.line = new THREE.Mesh(new THREE.TubeGeometry(this.path, 64, .027, 5, false), material)
    this.line.renderOrder = 20
    this.group.add(this.line)
    const dot = new THREE.SphereGeometry(.085, 10, 7)
    const dotMaterial = new THREE.MeshBasicMaterial({ color, depthTest: false, toneMapped: false })
    this.dots = Array.from({ length: 11 }, () => {
      const mesh = new THREE.Mesh(dot, dotMaterial)
      mesh.renderOrder = 21
      this.group.add(mesh)
      return mesh
    })
    this.group.visible = false
  }

  update(elapsed: number) {
    if (!this.group.visible) return
    for (const [i, dot] of this.dots.entries()) dot.position.copy(this.path.getPoint((elapsed * .24 + i / this.dots.length) % 1))
  }
}

export class HouseScene {
  private readonly world = new THREE.Scene()
  private readonly renderer: THREE.WebGLRenderer
  private readonly camera = new THREE.PerspectiveCamera(45, 1, .055, 100)
  private readonly controls: OrbitControls
  private readonly sun = new THREE.DirectionalLight(0xffe7c4, 3.1)
  private readonly fill = new THREE.HemisphereLight(0xf2f5ef, 0xaf9678, 1.6)
  private readonly warmLight = new THREE.Color('#ff9c55')
  private readonly neutralLight = new THREE.Color('#fff2d7')
  private readonly roomLights = Object.entries(smartRooms).map(([id, room]) => {
    const light = new THREE.PointLight(0xffd2a3, 7, id === 'living' ? 5.7 : 3.38, 2)
    light.position.set(...room.position)
    return { id: id as SmartRoom, room, light, opening: .82, brightness: 85, kelvin: 4100,
      diffuser: undefined as Standard | undefined, screen: undefined as Standard | undefined }
  })
  private readonly cinema = new CinemaScreen()
  private readonly rain = new Rain()
  private readonly smoke = new Smoke()
  private readonly waterNormalMap = waterNormals()
  private readonly sky = new THREE.Color('#dce5dd')
  private readonly groundMaterial = new THREE.MeshStandardMaterial({ color: '#bacbbd', roughness: 1 })
  private storedWater = 120
  private garageClose = 0
  private readonly waterGauge = new THREE.Mesh(new THREE.BoxGeometry(.082, .66, .018),
    new THREE.MeshBasicMaterial({ color: '#59c6ea', toneMapped: false }))
  private readonly poolAlarm = new Flow([[-8.53,.18,6.06],[-2.30,.18,6.06],[-2.30,.18,9.35],
    [-8.53,.18,9.35],[-8.53,.18,6.06]], 0xfd562d)
  private readonly alarmLight = new THREE.PointLight(0xff4336, 11, 3.3, 2)
  private readonly roomMaps = new Map<string, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>()
  private readonly heat = floorPlane(13.2, 8.24, new THREE.MeshBasicMaterial({ map: heatTexture(), transparent: true, depthWrite: false, toneMapped: false }))
  private readonly positions = new Map(rooms.map(room => [room.id, new THREE.Vector3(room.position[0], .24, room.position[1])]))
  private readonly tags = new Map<string, HTMLElement>()
  private readonly deck = new Map<string, THREE.Object3D>()
  private readonly selectable = new Map<THREE.Object3D, string>()
  private readonly materialDefaults = new Map<Standard, { color: THREE.Color; glow: THREE.Color; gain: number }>()
  private readonly pvFlow = new Flow([[2.09,5.31,1.0],[5.68,5.31,1.0],[5.68,3.31,4.49],[5.68,1.47,4.33],
    [5.68,1.47,-3.48],[5.68,1.45,.14],[3.7,1.45,.14]], 0x28c890)
  private readonly gridFlow = new Flow([[7.78,1.92,4.28],[6.68,1.92,4.28],[6.68,1.42,-1.43],
    [6.15,1.42,-1.43],[6.15,1.42,.60],[3.7,1.42,.60]], 0xf5ab4f)
  private readonly rainFlow = new Flow([[-2.47,5.68,.62],[-2.47,3.26,4.54],[-6.90,3.20,4.54],
    [-6.90,.51,4.50],[-6.90,.51,3.71],[-7.33,.73,3.71]], 0x4bc6ed)
  private readonly irrigationFlow = new Flow([[-7.33,.25,4.07],[-7.76,.23,4.08],[-7.77,.14,5.15],
    [-9.05,.14,5.15],[-9.08,.14,3.69],[-9.37,.16,2.70]], 0x8de9c4)
  private readonly ray = new THREE.Raycaster()
  private readonly compass = document.querySelector<HTMLElement>('.compass span')!
  private readonly look = new THREE.Vector3()
  private readonly direction = new THREE.Vector3()
  private readonly velocity = new THREE.Vector3()
  private readonly keys = new Set<string>()
  private blockers: Box2[] = []
  private model?: THREE.Object3D
  private resident?: THREE.Group
  private state = initialState()
  private view = 'overview'
  private firstPerson = false
  private yaw = 0
  private pitch = 0
  private pointer?: { origin: [number, number]; last: [number, number]; moved: boolean }
  private tween?: { start: number; from: THREE.Vector3; camera: THREE.Vector3; fromTarget: THREE.Vector3; target: THREE.Vector3 }
  private last = performance.now()
  private fpsTime = this.last
  private fpsCount = 0
  private readonly labelClip = new THREE.Vector3()

  constructor(private readonly host: HTMLElement, labels: HTMLElement, private readonly hooks: Hook) {
    this.world.background = this.sky
    this.world.fog = new THREE.Fog(this.sky, 42, 95)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.3))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.domElement.setAttribute('aria-label', '可拖动和缩放的住宅三维模型')
    this.renderer.domElement.tabIndex = 0
    host.append(this.renderer.domElement)
    this.camera.position.copy(toVector(views.overview.camera))
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.copy(toVector(views.overview.target))
    this.controls.enableDamping = true
    this.controls.minDistance = 1.4
    this.controls.maxDistance = 48
    this.controls.maxPolarAngle = Math.PI / 2 - .032
    this.controls.update()

    const reflection = new RoomEnvironment()
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.world.environment = pmrem.fromScene(reflection, .05).texture
    this.world.environmentIntensity = .22
    reflection.dispose()
    pmrem.dispose()

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      this.groundMaterial,
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -.653
    ground.receiveShadow = true

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 1536)
    Object.assign(this.sun.shadow.camera, { left: -15, right: 15, top: 14, bottom: -14, near: .2, far: 58 })
    this.sun.shadow.bias = -.00021
    this.sun.shadow.normalBias = .025
    this.sun.shadow.radius = 2
    this.alarmLight.position.set(2.08, 2.30, -2.19)
    this.alarmLight.visible = false
    this.waterGauge.position.set(-7.33, .39, 4.045)
    this.world.add(ground, this.sun, this.sun.target, this.fill, this.alarmLight,
      this.pvFlow.group, this.gridFlow.group, this.rainFlow.group, this.irrigationFlow.group,
      this.poolAlarm.group, this.rain.drops, this.rain.ripples, this.smoke.group, this.waterGauge,
      ...this.roomLights.map(fixture => fixture.light))
    this.heat.position.y = FLOOR + .008
    this.heat.visible = false
    this.world.add(this.heat)

    for (const room of rooms) {
      const [x0, z0, x1, z1] = room.bounds
      const overlay = floorPlane(x1 - x0 - .05, z1 - z0 - .05, new THREE.MeshBasicMaterial({ transparent: true, opacity: .63, depthWrite: false, toneMapped: false }))
      overlay.position.set((x0 + x1) * .5, FLOOR, (z0 + z1) * .5)
      overlay.visible = false
      this.roomMaps.set(room.id, overlay)
      this.world.add(overlay)
      const tag = document.createElement('span')
      tag.textContent = room.name
      tag.className = 'room-tag'
      labels.append(tag)
      this.tags.set(room.id, tag)
    }
    this.bindNavigation()
    new ResizeObserver(() => this.resize()).observe(host)
    this.resize()
    this.renderer.setAnimationLoop(t => this.render(t))
  }

  async load() {
    const mtl = new MTLLoader().loadAsync(ROOT + 'stool.mtl')
    const [villa, fbx, stool, blockers] = await Promise.all([
      new GLTFLoader().loadAsync(ROOT + 'dwellwell.glb'),
      new FBXLoader().loadAsync(ROOT + 'resident.fbx'),
      mtl.then(materials => {
        materials.preload()
        return new OBJLoader().setMaterials(materials).loadAsync(ROOT + 'stool.obj')
      }),
      fetch(ROOT + 'collisions.json').then(response => {
        if (!response.ok) throw new Error('漫游碰撞配置读取失败')
        return response.json() as Promise<Box2[]>
      }),
    ])
    this.model = villa.scene
    this.world.add(this.model)
    this.blockers = blockers
    const fixtures = this.roomLights.flatMap(({ room: { fixture } }) =>
      ['Left', 'Right'].map(side => (fixture === 'Living' ? 'Curtain' : fixture + 'Curtain') + side))
    for (const name of ['Roof', 'GarageRoof', 'GarageDoor', 'SouthFacade', 'EastFacade',
      ...fixtures, ...devices.map(d => d.node)]) {
      const object = this.model.getObjectByName(name)
      if (!object) throw new Error('模型缺少节点 ' + name)
      this.deck.set(name, object)
    }
    for (const device of devices) {
      const node = this.deck.get(device.node)!
      this.selectable.set(node, device.id)
      node.traverse(object => {
        const mesh = object as Standard
        if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.material.isMeshStandardMaterial) return
        mesh.material = mesh.material.clone()
        this.materialDefaults.set(mesh, {
          color: mesh.material.color.clone(),
          glow: mesh.material.emissive.clone(),
          gain: mesh.material.emissiveIntensity,
        })
      })
    }
    for (const fixture of this.roomLights) {
      const prefix = fixture.room.fixture
      const screen = this.model.getObjectByName(prefix + 'Screen') as Standard | undefined
      const diffuser = this.model.getObjectByName(prefix + 'Diffuser') as Standard | undefined
      if (!screen || !diffuser) throw new Error('房间缺少屏幕或灯具节点 ' + prefix)
      screen.material = screen.material.clone()
      screen.material.emissiveMap = this.cinema.texture
      screen.material.emissive.set('#ffffff')
      screen.material.emissiveIntensity = 0
      diffuser.material = diffuser.material.clone()
      fixture.screen = screen
      fixture.diffuser = diffuser
    }
    const rightCurtain = this.deck.get('CurtainRight')!
    this.selectable.set(rightCurtain, 'curtain')
    stool.position.set(.57, .165, -1.90)
    stool.rotation.y = Math.PI / 9
    this.world.add(stool)
    const humanBounds = new THREE.Box3().setFromObject(fbx)
    if (humanBounds.isEmpty()) throw new Error('人物 FBX 中没有可渲染模型')
    const size = humanBounds.getSize(new THREE.Vector3())
    fbx.scale.setScalar(1.67 / size.y)
    const scaleBounds = new THREE.Box3().setFromObject(fbx)
    fbx.position.set(0, -scaleBounds.min.y, 0)
    this.resident = new THREE.Group()
    this.resident.position.set(2.44, .161, -2.14)
    this.resident.rotation.y = -Math.PI / 2
    this.resident.add(fbx)
    this.world.add(this.resident)
    for (const root of [this.model, stool, fbx]) {
      root.traverse(object => {
        const mesh = object as Standard
        if (!mesh.isMesh) return
        const glass = !Array.isArray(mesh.material) && ['glass', 'water'].includes(mesh.material.name)
        if (glass) {
          mesh.material.transparent = true
          mesh.material.opacity = mesh.material.name === 'glass' ? .23 : .60
          if (mesh.material.name === 'water') {
            mesh.material.normalMap = this.waterNormalMap
            mesh.material.normalScale.set(.30, .30)
            mesh.material.roughness = .31
          }
          mesh.material.depthWrite = false
          mesh.material.alphaTest = 0
        }
        mesh.castShadow = !glass
        mesh.receiveShadow = true
      })
    }
    this.apply(this.state)
  }

  apply(state: State) {
    this.state = state
    const day = sunlight(state.time)
    const reach = Math.cos(day.elevation) * 25
    const rainy = state.weather === 'rain'
    this.sun.position.set(-Math.sin(day.azimuth) * reach, Math.sin(day.elevation) * 25 + .3, Math.cos(day.azimuth) * reach)
    this.sun.intensity = (.2 + 2.9 * day.factor) * weather[state.weather].factor
    this.sun.color.set(rainy ? '#bbcde3' : day.factor > .68 ? '#fff0da' : '#ffcf99')
    this.sky.set(rainy ? '#9aaaaf' : '#dce5dd')
    this.world.fog?.color.copy(this.sky)
    this.groundMaterial.color.set(rainy ? '#94a4a0' : '#bacbbd')
    this.fill.color.set(rainy ? '#d1dfee' : '#f2f5ef')
    this.fill.intensity = rainy ? .94 : .93 + .53 * day.factor
    this.world.environmentIntensity = .12 + .13 * day.factor
    for (const name of ['Roof', 'GarageRoof', 'SouthFacade', 'EastFacade']) {
      const target = this.deck.get(name)
      if (target) target.visible = !state.cutaway
    }
    const event = incidents[state.incident]
    const running = state.mode === 'safety' && ['pending', 'confirmed'].includes(state.alert)
    this.alarmLight.visible = running
    this.alarmLight.position.set(...event.position)
    this.poolAlarm.group.visible = running && state.incident === 'pool'
    const result = power(state.time, state.weather, state.load)
    this.pvFlow.group.visible = state.mode === 'green' && result.fromSolar > .02
    this.gridFlow.group.visible = state.mode === 'green' && result.grid > .02
    this.rainFlow.group.visible = state.mode === 'green' && rainy
    for (const [mesh, original] of this.materialDefaults) {
      mesh.material.color.copy(original.color)
      mesh.material.emissive.copy(original.glow)
      mesh.material.emissiveIntensity = original.gain
    }
    if (state.selected) this.highlight(state.selected, '#a4edb2', .42)
    if (running) {
      this.highlight(event.sensor, '#ff3026', 1.25)
      this.highlight(event.lamp, '#ff3026', 2.2)
    }
    for (const room of rooms) {
      const map = this.roomMaps.get(room.id)!
      const layer = layers[state.layer]
      const environment = !['none', 'activity'].includes(state.layer)
      const alert = running && room.id === event.room
      map.visible = environment || alert
      if (alert) map.material.color.set('#ef5049')
      else if (environment) {
        const metric = room.environment[layer.index] + this.environmentShift(state.layer, day.factor)
        map.material.color.copy(heatColor((metric - layer.min) / (layer.max - layer.min)))
      }
    }
    this.heat.visible = state.layer === 'activity'
  }

  environmentShift(layer: Layer, factor = sunlight(this.state.time).factor) {
    const rainy = this.state.weather === 'rain'
    if (layer === 'temperature') return (factor - 1) * 1.8 - (rainy ? 1.2 : 0)
    if (layer === 'humidity') return (1 - factor) * 3 + (rainy ? 7 : 0)
    return 0
  }

  waterStored() {
    return this.storedWater
  }

  resetWater() {
    this.storedWater = 120
  }

  private highlight(id: string, color: string, gain: number) {
    const device = devices.find(candidate => candidate.id === id)
    if (!device) return
    this.deck.get(device.node)?.traverse(object => {
      const mesh = object as Standard
      if (!this.materialDefaults.has(mesh)) return
      mesh.material.emissive.set(color)
      mesh.material.emissiveIntensity = gain
    })
  }

  go(view: string, animate = true) {
    if (view === 'walk') {
      this.startWalk()
      return
    }
    const destination = views[view]
    if (!destination) return
    this.view = view
    this.camera.fov = view === 'primary' || view === 'study' ? 57 : 45
    this.camera.updateProjectionMatrix()
    if (this.firstPerson) {
      this.controls.target.copy(this.camera.position).add(this.direction)
      this.firstPerson = false
    }
    this.controls.enabled = false
    const camera = toVector(destination.camera)
    const target = toVector(destination.target)
    if (animate) {
      this.tween = {
        start: performance.now(), from: this.camera.position.clone(), camera,
        fromTarget: this.controls.target.clone(), target,
      }
    } else {
      this.camera.position.copy(camera)
      this.controls.target.copy(target)
      this.controls.update()
      this.controls.enabled = true
    }
  }

  private startWalk() {
    this.firstPerson = true
    this.view = 'walk'
    this.camera.fov = 45
    this.camera.updateProjectionMatrix()
    this.tween = undefined
    this.controls.enabled = false
    this.camera.position.copy(toVector(views.entry.camera))
    this.yaw = 0
    this.pitch = 0
    this.renderer.domElement.focus({ preventScroll: true })
  }

  private bindNavigation() {
    const canvas = this.renderer.domElement
    addEventListener('keydown', event => {
      if (!this.firstPerson || !['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) return
      if (event.target instanceof HTMLElement && ['BUTTON', 'INPUT', 'SELECT'].includes(event.target.tagName)) return
      event.preventDefault()
      this.keys.add(event.code)
    })
    addEventListener('keyup', event => this.keys.delete(event.code))
    addEventListener('blur', () => this.keys.clear())
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0) return
      this.pointer = { origin: [event.clientX, event.clientY], last: [event.clientX, event.clientY], moved: false }
      if (this.firstPerson) canvas.setPointerCapture(event.pointerId)
    })
    canvas.addEventListener('pointermove', event => {
      if (!this.pointer) return
      const [x, y] = this.pointer.origin
      this.pointer.moved ||= Math.hypot(event.clientX - x, event.clientY - y) > 5
      if (!this.firstPerson || !this.pointer.moved) return
      this.yaw -= (event.clientX - this.pointer.last[0]) * .004
      this.pitch = THREE.MathUtils.clamp(this.pitch - (event.clientY - this.pointer.last[1]) * .004, -1.22, 1.22)
      this.pointer.last = [event.clientX, event.clientY]
    })
    canvas.addEventListener('pointercancel', () => { this.pointer = undefined })
    canvas.addEventListener('pointerup', event => {
      const pointer = this.pointer
      this.pointer = undefined
      if (!pointer || pointer.moved) return
      this.pick(event)
    })
  }

  private pick(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.camera)
    const roots = [...this.selectable.keys()].filter(root => this.visible(root))
    const hit = this.ray.intersectObjects(roots)[0]
    if (!hit) return
    if (this.model) {
      const foreground = this.ray.intersectObject(this.model).find(intersection =>
        this.visible(intersection.object) && !this.transparent(intersection.object))
      if (foreground && foreground.distance < hit.distance - .055) return
    }
    let node: THREE.Object3D | null = hit.object
    while (node) {
      const id = this.selectable.get(node)
      if (id) {
        this.hooks.pick(id)
        break
      }
      node = node.parent
    }
  }

  private transparent(object: THREE.Object3D) {
    const material = (object as Standard).material
    return !Array.isArray(material) && Boolean(material?.transparent)
  }

  private visible(object: THREE.Object3D | null): boolean {
    for (let node = object; node; node = node.parent) if (!node.visible) return false
    return true
  }

  private walk(delta: number) {
    const down = (...keys: string[]) => keys.some(key => this.keys.has(key))
    const forward = Number(down('KeyW', 'ArrowUp')) - Number(down('KeyS', 'ArrowDown'))
    const side = Number(down('KeyD', 'ArrowRight')) - Number(down('KeyA', 'ArrowLeft'))
    this.direction.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw))
    this.velocity.set(Math.cos(this.yaw), 0, Math.sin(this.yaw)).multiplyScalar(side)
    this.velocity.addScaledVector(this.direction, forward).normalize().multiplyScalar(delta * 2.45)
    const p = this.camera.position
    if (!this.collides(p.x + this.velocity.x, p.z)) p.x += this.velocity.x
    if (!this.collides(p.x, p.z + this.velocity.z)) p.z += this.velocity.z
    this.direction.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch))
    this.camera.up.copy(up)
    this.camera.lookAt(this.look.copy(p).add(this.direction))
  }

  private collides(x: number, z: number) {
    const r = .19
    const garageShut = this.garageClose > .71 && x > 7.12 && x < 10.32 && Math.abs(z - 3.76) < .32
    return x < -11.35 || x > 11.35 || z < -5.45 || z > 9.93 || garageShut
      || this.blockers.some(([x0, z0, x1, z1]) => x > x0 - r && x < x1 + r && z > z0 - r && z < z1 + r)
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
  }

  private render(now: number) {
    const delta = THREE.MathUtils.clamp((now - this.last) / 1000, 0, .05)
    this.last = now
    if (this.firstPerson) this.walk(delta)
    else if (this.tween) {
      const tween = this.tween
      const raw = THREE.MathUtils.clamp((now - tween.start) / 780, 0, 1)
      const fraction = raw * raw * (3 - 2 * raw)
      this.camera.position.lerpVectors(tween.from, tween.camera, fraction)
      this.controls.target.lerpVectors(tween.fromTarget, tween.target, fraction)
      this.camera.lookAt(this.controls.target)
      if (raw === 1) {
        this.tween = undefined
        this.controls.enabled = true
        this.controls.update()
      }
    } else this.controls.update()
    this.updateFixtures(delta)
    const seconds = now / 1000
    if (this.roomLights.some(room => home[this.state.roomModes[room.id]].screen)) this.cinema.render(seconds)
    this.rain.render(seconds, this.state.weather === 'rain' ? this.state.rainfall : 0)
    this.waterNormalMap.offset.set(seconds * .015 % 1, seconds * .012 % 1)
    const { mode, alert, incident } = this.state
    this.smoke.render(seconds, delta, mode === 'safety' && incident === 'smoke' && alert === 'pending')
    if (this.resident) this.resident.rotation.z = this.alarmLight.visible && incident === 'assistance' ? Math.sin(now * .004) * .037 : 0
    if (this.alarmLight.visible) this.alarmLight.intensity = 8 + 6 * (1 + Math.sin(now * .008))
    const closing = mode === 'safety' && incident === 'garage' && (alert === 'confirmed' || alert === 'cleared')
    this.garageClose = THREE.MathUtils.lerp(this.garageClose, closing ? 1 : 0, 1 - Math.exp(-delta * 4))
    const door = this.deck.get('GarageDoor')
    if (door) door.rotation.x = -this.garageClose * Math.PI / 2
    this.updateWater(delta)
    for (const flow of [this.pvFlow, this.gridFlow, this.rainFlow, this.irrigationFlow, this.poolAlarm]) flow.update(seconds)
    this.renderer.render(this.world, this.camera)
    this.camera.getWorldDirection(this.look)
    this.compass.style.transform = 'rotate(' + (-Math.atan2(this.look.x, -this.look.z)) + 'rad)'
    this.positionTags()
    this.fpsCount++
    if (now - this.fpsTime > 1050) {
      this.hooks.fps(Math.round(this.fpsCount * 1000 / (now - this.fpsTime)))
      this.fpsTime = now
      this.fpsCount = 0
    }
  }

  private updateFixtures(delta: number) {
    const smoothing = 1 - Math.exp(-delta * 6.5)
    for (const fixture of this.roomLights) {
      const daylight = this.state.mode === 'comfort'
      const settings = home[daylight && fixture.id === 'living' ? 'home' : this.state.roomModes[fixture.id]]
      fixture.opening = THREE.MathUtils.lerp(fixture.opening, settings.curtain / 100, smoothing)
      fixture.brightness = THREE.MathUtils.lerp(fixture.brightness, settings.brightness, smoothing)
      fixture.kelvin = THREE.MathUtils.lerp(fixture.kelvin, settings.kelvin, smoothing)
      const prefix = fixture.room.fixture === 'Living' ? 'Curtain' : fixture.room.fixture + 'Curtain'
      for (const side of ['Left', 'Right']) {
        const curtain = this.deck.get(prefix + side)
        if (curtain) curtain.scale.x = 1 - fixture.opening * .84
      }
      const brightness = daylight ? 0 : fixture.brightness
      fixture.light.intensity = brightness * (fixture.id === 'living' ? .24 : .141)
      fixture.light.color.copy(this.warmLight).lerp(this.neutralLight, THREE.MathUtils.clamp((fixture.kelvin - 2250) / 2900, 0, 1))
      if (fixture.diffuser) {
        fixture.diffuser.material.emissive.copy(fixture.light.color)
        fixture.diffuser.material.emissiveIntensity = brightness / 125
      }
      if (fixture.screen) fixture.screen.material.emissiveIntensity = settings.screen && !daylight ? .86 : 0
    }
  }

  private updateWater(delta: number) {
    const collecting = this.state.mode === 'green' || this.state.mode === 'comfort' ? runoff(this.state) : 0
    const irrigating = this.state.mode === 'green' && this.state.irrigating && this.storedWater > 0
    const released = irrigating ? irrigationRate : 0
    this.storedWater = THREE.MathUtils.clamp(this.storedWater + (collecting - released) * delta * 2, 0, tankCapacity)
    this.irrigationFlow.group.visible = irrigating
    const fill = this.storedWater / tankCapacity
    this.waterGauge.scale.y = Math.max(.012, fill)
    this.waterGauge.position.y = .194 + .33 * fill
    this.waterGauge.visible = this.view === 'harvest' || (this.state.mode === 'green' && this.state.weather === 'rain')
  }

  private positionTags() {
    const show = !this.firstPerson && this.state.cutaway && ['plan', 'overview'].includes(this.view)
    const width = this.host.clientWidth
    const height = this.host.clientHeight
    for (const [id, tag] of this.tags) {
      if (!show) {
        tag.hidden = true
        continue
      }
      this.labelClip.copy(this.positions.get(id)!).project(this.camera)
      const { x, y, z } = this.labelClip
      tag.hidden = z > 1 || Math.abs(x) > .94 || Math.abs(y) > .86
      const active = id === incidents[this.state.incident].room && ['pending', 'confirmed'].includes(this.state.alert)
      tag.classList.toggle('alert', active)
      tag.style.transform = 'translate(' + (x * .5 + .5) * width + 'px,' + (.5 - y * .5) * height + 'px) translate(-50%,-50%)'
    }
  }
}
