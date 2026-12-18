import { Life } from './life/life'
import { blocked, clamp, panelStand, intersects } from './life/navigation'
import { settings as roomSettings } from './simulation'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { LayerScene } from './layerScene'
import { installCompat } from './compat'
import { type Room } from './layerData'
import { Resident } from './resident'
import { CinemaScreen, Rain, Smoke, waterNormals } from './effects'
import { SkyDome, skyPalettes } from './sky'
import { applyGroundTexture, applyModelTextures, groundGeometry, loadSurfaceTextures, type SurfaceLibrary } from './materials'
import { assistance, devices, home, incidents, initialState, lightingAt, sensorLightingAt, sensorRooms, waterLevel, layers, energy, activeAlert, rooms, smartRooms, windowState, type SensorRoom, type WindowId,
  sunlight, tankCapacity, weather, type SmartRoom, type State } from './simulation'

type Point = [number, number, number]
type Box2 = [number, number, number, number]
type WalkMode = 'ready' | 'fallback' | 'touch'
const lockTimeout = 2000
// Promise 已明确拒绝时，文档可能在随后的任务中重复报错，仅为这类通知保留短暂的归属窗口。
const duplicateErrorWindow = 500
// held 表示画布先取得锁定，granted 表示本次 Promise 先成功。两者都到齐才接管输入。
type LockRequest = {
  state: 'pending'; phase: 'event' | 'promise' | 'held' | 'granted'
  timer: number; deadline: number
}
type WalkInput = WalkMode | { state: 'locked' } | LockRequest | { state: 'paused'; resume: WalkMode }
type Hook = { leaveLife(layer?:State['layer']):void; zone(id:string):void; pick(id: string | null): void; fps(value: number): void; navigationChanged(): void }
type Standard = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

export const views: Record<string, { title: string; camera: Point; target: Point }> = {
  overview: { title: '别墅总览', camera: [-16.5, 16.5, -25.5], target: [0, 1.0, -1.2] },
  exterior: { title: '北向外景', camera: [-18, 7, -28], target: [0, 2.1, -1.2] },
  plan: { title: '户型俯视', camera: [.01, 26.8, -.8], target: [0, .10, -2.0] },
  section: { title: '三维剖视', camera: [5, 16.6, -8.5], target: [0, .1, -1.2] },
  living: { title: '客厅视点', camera: [-1.80, 1.65, 5.40], target: [.50, 1.05, 2.40] },
  dining: { title: '餐厅视点', camera: [-2.60, 1.65, -.05], target: [.30, 1.05, -2.00] },
  window: { title: '客厅南窗', camera: [-.60, 1.7, 2.6], target: [-.60, 1.35, 6.0] },
  kitchenWindow: { title: '厨房北窗', camera: [-1.30, 1.65, -4.1], target: [-1.30, 1.55, -6.0] },
  vent: { title: '通风视点', camera: [-3.0, 2.3, .4], target: [-1.2, 1.2, -4.2] },
  primary: { title: '主卧视点', camera: [2.80, 1.65, 5.20], target: [5.40, 1.05, 4.10] },
  study: { title: '儿童房视点', camera: [3.20, 1.65, -.90], target: [4.70, 1.05, -2.60] },
  room7: { title: '儿童房卫视点', camera: [4.75, 1.65, -4.15], target: [5.80, 1.05, -5.25] },
  room4: { title: '老人房1视点', camera: [-4.50, 1.65, -4.00], target: [-6.80, 1.28, -2.67] },
  room1: { title: '老人房2视点', camera: [-4.50, 1.65, 4.00], target: [-6.80, 1.28, 2.45] },
  room2: { title: '老人房1卫视点', camera: [-6.45, 1.55, -.50], target: [-5.13, 1.38, -1.50] },
  room3: { title: '老人房2卫视点', camera: [-6.45, 1.55, 0], target: [-5.13, 1.38, .85] },
  oldbath: { title: '老人浴室视点', camera: [-3.80, 1.65, -.25], target: [-3.80, 1.37, -1.60] },
  service: { title: '储物间视点', camera: [2.35, 1.75, -4.00], target: [3.00, 1.05, -5.05] },
  hall: { title: '玄关视点', camera: [1.20, 1.65, -5.50], target: [1.20, 1.15, -3.98] },
  room9: { title: '主人衣帽间视点', camera: [2.55, 1.65, .35], target: [3.85, 1.10, 1.80] },
  kitchen: { title: '厨房视点', camera: [.05, 1.65, -4.05], target: [-1.65, 1.05, -5.20] },
  smoke: { title: '厨房告警视点', camera: [.60, 1.90, -2.80], target: [-1.80, 1.35, -5.10] },
  bath: { title: '主卧卫生间视点', camera: [6.20, 1.65, 2.10], target: [4.95, 1.05, .55] },
  roof: { title: '光伏屋顶', camera: [11.4, 11.44, 10.0], target: [1.2, 3.32, -.5] },
  garden: { title: '花园视点', camera: [-14, 7.2, -20], target: [-6.5, .9, -9.2] },
  pool: { title: '泳池视点', camera: [-14, 5.3, -23], target: [-4.8, 1.1, -9.6] },
  garage: { title: '车库视点', camera: [14.37, 4.9, 10.6], target: [9.77, 1.44, 3.64] },
  harvest: { title: '雨水回收', camera: [-15, 9.2, 8.5], target: [-9.8, 1.5, 2.5] },
  entry: { title: '入户视点', camera: [2.4, 2.8, -23], target: [1.22, 1.45, -6.0] },
}

// Screen-facing views share the normal room buttons, but frame the monitor during playback.
const cinemaViews: Partial<Record<string, { camera: Point; target: Point }>> = {
  living: { camera: [-.60, 1.50, 4.80], target: [1.85, 1.35, 3.25] },
  primary: { camera: [6.20, 1.65, 4.34], target: [2.25, 1.55, 4.34] },
}

const ROOT = import.meta.env.BASE_URL + 'models/'
const TEXTURE_ROOT = import.meta.env.BASE_URL + 'textures/'
const FLOOR = .161
const up = new THREE.Vector3(0, 1, 0)
const toVector = (p: Point) => new THREE.Vector3(...p)
function floorPlane(width: number, depth: number, material: THREE.MeshBasicMaterial) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material)
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

class Flow {
  private readonly line: THREE.Mesh
  private readonly dots: THREE.Mesh[]
  private readonly path: THREE.CurvePath<THREE.Vector3>
  private readonly speed: number
  readonly group = new THREE.Group()

  constructor(points: Point[], color: number, style: { tube?: number; dot?: number; count?: number
    opacity?: number; speed?: number; depthTest?: boolean } = {}) {
    this.path = new THREE.CurvePath()
    for (let i = 1; i < points.length; i++) {
      this.path.add(new THREE.LineCurve3(toVector(points[i - 1]), toVector(points[i])))
    }
    this.speed = style.speed ?? .24
    const depthTest = style.depthTest ?? false
    const material = new THREE.MeshBasicMaterial({ color, depthTest, toneMapped: false, transparent: true,
      opacity: style.opacity ?? .70 })
    this.line = new THREE.Mesh(new THREE.TubeGeometry(this.path, 64, style.tube ?? .027, 5, false), material)
    this.line.renderOrder = 20
    this.group.add(this.line)
    const dot = new THREE.SphereGeometry(style.dot ?? .085, 10, 7)
    const dotMaterial = new THREE.MeshBasicMaterial({ color, depthTest, toneMapped: false })
    this.dots = Array.from({ length: style.count ?? 11 }, () => {
      const mesh = new THREE.Mesh(dot, dotMaterial)
      mesh.renderOrder = 21
      this.group.add(mesh)
      return mesh
    })
    this.group.visible = false
  }

  update(elapsed: number) {
    if (!this.group.visible) return
    for (const [i, dot] of this.dots.entries()) dot.position.copy(this.path.getPoint((elapsed * this.speed + i / this.dots.length) % 1))
  }
}

export class HouseScene {
  private readonly world = new THREE.Scene()
  private readonly renderer: THREE.WebGLRenderer
  private composer?: EffectComposer
  private renderPass?: RenderPass
  private gtao?: GTAOPass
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
  private readonly sensorLights = Object.entries(sensorRooms).map(([id, room]) => {
    const light = new THREE.PointLight(0xffd2a3, 0, 3.6, 2)
    light.position.set(...room.position)
    const material = new THREE.MeshStandardMaterial({
      color: '#f7f1e4', emissive: '#ffd39a', emissiveIntensity: 0, roughness: .55,
    })
    const fixture = new THREE.Mesh(new THREE.CylinderGeometry(.16, .17, .045, 24), material)
    fixture.position.set(room.position[0], room.position[1], room.position[2])
    return { id: id as SensorRoom, light, material, fixture }
  })
  private readonly bedside=[new THREE.PointLight(0xffbc78,0,2),new THREE.PointLight(0xffbc78,0,2)] // 两盏暖色床头灯，初始关闭、照射范围 2 米。
  private readonly cinema = new CinemaScreen()
  private readonly rain = new Rain()
  private readonly smoke = new Smoke()
  private readonly waterNormalMap = waterNormals()
  private readonly nightSky=new THREE.Color('#1c304e') // 夜空底色。
  private readonly sky = new THREE.Color('#dce5dd')
  private readonly skyDome = new SkyDome()
  private sunnyEnvironment?: THREE.Texture
  private overcastEnvironment?: THREE.Texture
  private surfaces?: SurfaceLibrary
  private readonly groundMaterial = new THREE.MeshStandardMaterial({ color: '#bacbbd', roughness: 1 })
  private elapsed = 0
  private readonly halo = new THREE.Group()
  private readonly edgeMaterial = new THREE.LineBasicMaterial({
    color: 0xa9ffe0, transparent: true, opacity: .95, depthWrite: false, toneMapped: false,
  })
  private outlined?: THREE.Object3D
  private readonly badge = document.getElementById('device-badge')!
  private readonly focusPoint = new THREE.Vector3()
  private readonly bounds = new THREE.Box3()
  private storedWater = 120
  private garageClose = 0
  private windowOpenAmount = 0
  private kitchenWindowAmount = 0
  private windowSash?: THREE.Group
  private kitchenSash?: THREE.Group
  private readonly extraWindows = new Map<WindowId, { object: THREE.Object3D; axis: 'x' | 'y'; angle: number }>()
  private readonly extraWindowAmounts = new Map<WindowId, number>()
  private readonly waterGauge = new THREE.Mesh(new THREE.BoxGeometry(.082, .66, .018),
    new THREE.MeshBasicMaterial({ color: '#59c6ea', toneMapped: false }))
  private readonly poolAlarm = new Flow([[-8.70,.18,-10.02],[-2.16,.18,-10.02],[-2.16,.18,-13.38],
    [-8.70,.18,-13.38],[-8.70,.18,-10.02]], 0xfd562d)
  private readonly alarmLight = new THREE.PointLight(0xff4336, 11, 3.3, 2)
  private readonly roomMaps = new Map<string, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>()
  life?:Life
  readonly analysis = new LayerScene()
  private readonly orthographic = new THREE.OrthographicCamera(-1,1,1,-1,.05,110)
  private activeCamera: THREE.Camera = this.camera
  private readonly positions = new Map(rooms.map(room => [room.id, new THREE.Vector3(room.position[0], .24, room.position[1])]))
  // Put static duration labels beside the main clusters instead of on top of them.
  private readonly activityAnchors = new Map([
    ['primary', new THREE.Vector3(4.5, .24, 4.0)],
    ['study', new THREE.Vector3(4.5, .24, -2.5)],
    ['living', new THREE.Vector3(-.6, .24, 2.8)],
    ['dining', new THREE.Vector3(-.6, .24, -1.8)],
    ['kitchen', new THREE.Vector3(-1.4, .24, -4.9)],
    ['bath', new THREE.Vector3(5.8, .24, 1.2)],
    ['hall', new THREE.Vector3(1.2, .24, -4.8)],
  ])
  private readonly tags = new Map<string, HTMLElement>()
  private readonly deck = new Map<string, THREE.Object3D>()
  private readonly selectable = new Map<THREE.Object3D, string>()
  private readonly materialDefaults = new Map<Standard, { color: THREE.Color; glow: THREE.Color; gain: number }>()
  private readonly pvFlow = new Flow([[2.05,5.31,1.35],[2.05,5.31,3.0],[3.0,1.42,-5.4],
    [3.78,1.42,-4.2],[1.55,1.42,-4.55]], 0x28c890)
  private readonly gridFlow = new Flow([[10.55,1.92,4.35],[3.78,1.42,-4.2],[1.55,1.42,-4.55]], 0xf5ab4f)
  // 光伏发电超出家庭负载时，余电反向送回电网。
  private readonly exportFlow = new Flow([[1.55,1.42,-4.55],[3.78,1.42,-4.2],[10.55,1.92,4.35]], 0x5b8def)
  private readonly rainFlow = new Flow([[2.05,5.70,1.35],[2.05,4.20,-1.5],[-6.4,2.40,-5.2],
    [-8.5,.78,-7.1],[-8.8,.72,-7.5]], 0x4bc6ed)
  private readonly irrigationFlow = new Flow([[-8.8,.25,-7.1],[-8.8,.14,-6.2],[-9.2,.14,-4.7],
    [-9.8,.16,-3.5]], 0x8de9c4)
  private readonly ventIn = new Flow([[-.6,1.15,5.85],[-.6,1.30,3.5],[-.6,1.50,1.2],
    [-.8,1.75,.2],[-1.0,2.15,.2]], 0x5fc8ff,
    { tube: .005, dot: .018, count: 24, opacity: .36, speed: .16, depthTest: true })
  private readonly ventOut = new Flow([[-1.0,2.15,.2],[-.8,1.75,.2],[-.6,1.5,1.2],
    [-.6,2.25,3.5],[-.6,2.25,5.85]], 0xffb45c,
    { tube: .005, dot: .018, count: 20, opacity: .34, speed: .13, depthTest: true })
  private readonly kitchenVentIn = new Flow([[-1.30,1.50,-5.85],[-1.30,1.55,-4.3],[-1.0,1.55,-2.7],
    [-.8,1.65,-1.4]], 0x5fc8ff,
    { tube: .005, dot: .018, count: 20, opacity: .36, speed: .16, depthTest: true })
  private readonly kitchenVentOut = new Flow([[-.8,2.30,-1.4],[-1.0,2.28,-2.7],[-1.3,2.25,-4.3],
    [-1.3,2.25,-5.85]], 0xffb45c,
    { tube: .005, dot: .018, count: 18, opacity: .34, speed: .13, depthTest: true })
  private readonly ventCrossIn = new Flow([[-.60,1.15,5.85],[-.60,1.25,3.4],[-.60,1.40,1.0],
    [-.80,1.40,-1.8],[-1.20,1.45,-3.9],[-1.30,1.55,-5.85]], 0x5fc8ff,
    { tube: .005, dot: .018, count: 30, opacity: .36, speed: .14, depthTest: true })
  private readonly ventCrossOut = new Flow([[-1.30,1.65,-5.85],[-1.30,1.65,-4.3],[-1.30,1.65,-5.85]], 0xffb45c,
    { tube: .005, dot: .018, count: 12, opacity: .38, speed: .15, depthTest: true })
  private readonly flows = [
    this.pvFlow, this.gridFlow, this.exportFlow, this.rainFlow, this.irrigationFlow,
    this.ventIn, this.ventOut, this.kitchenVentIn, this.kitchenVentOut,
    this.ventCrossIn, this.ventCrossOut, this.poolAlarm,
  ] as const
  private readonly ray = new THREE.Raycaster()
  private readonly floor = new THREE.Plane(up,-.171)
  private readonly probe = document.getElementById('probe')!
  private readonly compass = document.querySelector<HTMLElement>('.compass span')!
  private readonly look = new THREE.Vector3()
  private readonly direction = new THREE.Vector3()
  private readonly velocity = new THREE.Vector3()
  private readonly keys = new Set<string>()
  private blockers: Box2[] = []
  private model?: THREE.Object3D
  private resident?: Resident
  private state = initialState()
  private view = 'overview'
  private walkInput: WalkInput = 'ready'
  // 匿名错误没有请求编号，只保留取消和拒绝两类截止时间，不持有历史请求。
  private cancelledUntil = 0
  private duplicateUntil = 0
  private yaw = 0
  private pitch = 0
  private pointer?: {
    id: number; input: WalkInput; released: boolean; touch: boolean
    origin: [number, number]; last: [number, number]; moved: boolean
  }
  private tween?: { start: number; from: THREE.Vector3; camera: THREE.Vector3; fromTarget: THREE.Vector3; target: THREE.Vector3 }
  private last = performance.now()
  private fpsTime = this.last
  private fpsCount = 0
  private shadowAt=0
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
    // 通过 aria-describedby 将画布关联到当前视点的操作说明。
    this.renderer.domElement.setAttribute('aria-describedby', 'view-hint')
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
      groundGeometry(),
      this.groundMaterial,
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -1.61
    ground.receiveShadow = true

    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(1536, 1536)
    Object.assign(this.sun.shadow.camera, { left: -15, right: 15, top: 14, bottom: -14, near: .2, far: 58 })
    this.sun.shadow.bias = -.00021
    this.sun.shadow.normalBias = .025
    this.sun.shadow.radius = 2
    this.alarmLight.position.set(4.78, 2.30, 1.50)
    this.alarmLight.visible = false
    this.waterGauge.position.set(-8.80, .39, -6.95)
    this.world.add(ground, this.sun, this.sun.target, this.fill, this.alarmLight,
      this.skyDome.mesh, ...this.flows.map(flow => flow.group),
      this.rain.drops, this.rain.ripples, this.smoke.group, this.waterGauge,
      ...this.roomLights.map(fixture => fixture.light),
      ...this.sensorLights.map(sensor => sensor.light),
      ...this.sensorLights.map(sensor => sensor.fixture))
    this.bedside[0].position.set(6.68,1.10,3.10) // 主卧床头柜。
    this.bedside[1].position.set(4.73,1.10,-1.14) // 儿童房床头柜。
    this.world.add(this.analysis.group, this.halo,...this.bedside)

    for (const room of rooms) {
      const [x0, z0, x1, z1] = room.bounds
      const overlay = floorPlane(x1 - x0 - .05, z1 - z0 - .05, new THREE.MeshBasicMaterial({ transparent: true, opacity: .63, depthWrite: false, toneMapped: false }))
      overlay.position.set((x0 + x1) * .5, FLOOR, (z0 + z1) * .5)
      overlay.visible = false
      this.roomMaps.set(room.id, overlay)
      this.world.add(overlay)
      const tag = document.createElement('span')
      tag.dataset.zone = room.id
      tag.textContent = room.name
      tag.className = 'room-tag'
      labels.append(tag)
      this.tags.set(room.id, tag)
    }
    this.bindNavigation()
    new ResizeObserver(() => this.resize()).observe(host)
    this.resize()
    this.setupPostProcessing()
    this.renderer.setAnimationLoop(t => this.render(t))
  }

  private setupPostProcessing() {
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.renderPass = new RenderPass(this.world, this.camera)
    this.gtao = new GTAOPass(this.world, this.camera, 1, 1)
    this.gtao.blendIntensity = .85
    this.gtao.updateGtaoMaterial({ radius: 1.05, distanceExponent: 1, thickness: 1.3, scale: 1.15,
      samples: 16, distanceFallOff: 1, screenSpaceRadius: false })
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4,
      radiusExponent: 1, rings: 2, samples: 12 })
    this.composer.addPass(this.renderPass)
    this.composer.addPass(this.gtao)
    this.composer.addPass(new OutputPass())
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(this.host.clientWidth, this.host.clientHeight)
  }

  async load(state=this.state) {
    this.state=state
    const mtl = new MTLLoader().loadAsync(ROOT + 'stool.mtl')
    const [villa, legacy, fbx, stool, blockers, sunnyHdr, overcastHdr, surfaces] = await Promise.all([
      new GLTFLoader().loadAsync(ROOT + 'dwellwell-walls.glb'),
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
      new HDRLoader().loadAsync(TEXTURE_ROOT + 'sky_partly.hdr').catch(() => undefined),
      new HDRLoader().loadAsync(TEXTURE_ROOT + 'sky_overcast.hdr').catch(() => undefined),
      loadSurfaceTextures(this.renderer.capabilities.getMaxAnisotropy()).catch(() => undefined),
    ])
    this.model = villa.scene
    this.world.add(this.model)
    installCompat(this.model, legacy.scene)
    if (surfaces) {
      this.surfaces = surfaces
      applyModelTextures(this.model, surfaces)
      applyGroundTexture(this.groundMaterial, surfaces)
    }
    this.blockers = blockers
    const fixtures = this.roomLights.flatMap(({ room: { fixture } }) =>
      ['Left', 'Right'].map(side => (fixture === 'Living' ? 'Curtain' : fixture + 'Curtain') + side))
    for (const name of ['Roof', 'GarageRoof', 'GarageDoor', 'SouthFacade', 'EastFacade', 'NorthFacade', 'WestFacade',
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
      if (!diffuser || (!screen && prefix !== 'Study')) throw new Error('房间缺少屏幕或灯具节点 ' + prefix)
      if (screen) {
        screen.material = screen.material.clone()
        screen.material.emissiveMap = this.cinema.texture
        screen.material.emissive.set('#ffffff')
        screen.material.emissiveIntensity = 0
        fixture.screen = screen
      }
      diffuser.material = diffuser.material.clone()
      fixture.diffuser = diffuser
    }
    const rightCurtain = this.deck.get('CurtainRight')!
    this.selectable.set(rightCurtain, 'curtain')
    stool.position.set(6.0, .165, -2.72)
    stool.userData.baseX = 6.0
    stool.rotation.y = Math.PI / 9
    this.world.add(stool)
    this.resident = new Resident(fbx, this.deck.get('CallButton')!)
    this.world.add(this.resident)
    const deskChair = this.model.getObjectByName('Room8DeskChair')
    if (deskChair) deskChair.visible = false
    for (const root of [this.model, stool]) {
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
    if (sunnyHdr || overcastHdr) {
      const pmrem = new THREE.PMREMGenerator(this.renderer)
      if (sunnyHdr) this.sunnyEnvironment = pmrem.fromEquirectangular(sunnyHdr).texture
      if (overcastHdr) this.overcastEnvironment = pmrem.fromEquirectangular(overcastHdr).texture
      sunnyHdr?.dispose()
      overcastHdr?.dispose()
      pmrem.dispose()
    }
    this.buildWindowSashes()
    this.life=new Life({
      house:this.model,world:this.world,stool,camera:this.camera,keys:this.keys,boxes:this.blockers,
      records:p=>{this.analysis.options.logs={today:p.today,all:p.all}},
      nav:()=>this.navigation,release:()=>this.releaseMouse(),garage:()=>this.garageClose,
      focus:()=>{
        if(this.navigation==='paused')this.setWalkInput(this.mouseInput())
        this.renderer.domElement.focus({preventScroll:true}) // 恢复键盘输入而不滚动页面。
      },
      apply:()=>this.apply(this.state),outline:node=>this.setOutline(node),leave:this.hooks.leaveLife,
      water:level=>{if(level!==undefined)this.storedWater=level;return this.storedWater}
    },this.state)
    this.apply(this.state)
  }

  private buildWindowSashes() {
    const windowNode = this.deck.get('LivingWindow')
    const glass = windowNode?.children.find(child => child.userData.name === 'LivingWindow glass') as Standard | undefined
    const trim = windowNode?.children.find(child => child.userData.name === 'LivingWindow trim') as Standard | undefined
    if (!windowNode || !glass || !trim) throw new Error('模型缺少可开启的客厅窗扇')
    glass.geometry.computeBoundingBox()
    const glassMaterial = (glass.material as THREE.MeshStandardMaterial).clone()
    glassMaterial.opacity = .23
    glassMaterial.transparent = true
    glassMaterial.depthWrite = false
    glassMaterial.side = THREE.DoubleSide
    const trimMaterial = (trim.material as THREE.MeshStandardMaterial).clone()
    const living = this.sashes(glass.geometry.boundingBox!, 4, 1, glassMaterial, trimMaterial, 'LivingWindowSashes')
    windowNode.add(living.group)
    windowNode.remove(glass)
    this.windowSash = living.open

    const north = this.deck.get('NorthFacade')
    if (!north) throw new Error('模型缺少北立面')
    // The new plan has a north-wall kitchen window.  Its static merged glass is
    // kept, and the operable sash group is layered over it.
    const kitchen = this.sashes(
      new THREE.Box3(new THREE.Vector3(-1.85, .90, -5.98), new THREE.Vector3(-.75, 2.40, -5.98)),
      2, 0, glassMaterial, trimMaterial, 'KitchenWindowSashes',
    )
    north.add(kitchen.group)
    this.kitchenSash = kitchen.open

    // Primary (south) and study (east) were fixed panes in the wall model.
    // Add a readable sliding sash layer so the two remaining rooms can be
    // switched independently like the other rooms.
    const south = this.deck.get('SouthFacade')
    const east = this.deck.get('EastFacade')
    if (!south || !east) throw new Error('模型缺少南/东立面')
    const primary = this.sashes(
      new THREE.Box3(new THREE.Vector3(0, .90, 0), new THREE.Vector3(1.90, 2.40, 0)),
      2, 0, glassMaterial, trimMaterial, 'PrimaryWindowSashes',
    )
    primary.group.position.set(3.575, 0, 6)
    south.add(primary.group)
    this.registerExtraWindow('primary', primary.open, 1.28)
    const study = this.sashes(
      new THREE.Box3(new THREE.Vector3(0, .90, 0), new THREE.Vector3(1.90, 2.40, 0)),
      2, 0, glassMaterial, trimMaterial, 'StudyWindowSashes',
    )
    study.group.position.set(7, 0, -3.05)
    study.group.rotation.y = -Math.PI / 2
    east.add(study.group)
    this.registerExtraWindow('study', study.open, 1.28)

    // Existing tilt/turn and awning sashes.  The kitchen base awning is the
    // static copy behind the 1.4 overlay; hide it to avoid a double sash.
    const kitchenBase = this.model!.getObjectByName('BathWindowAwning')
    if (kitchenBase) kitchenBase.visible = false
    this.registerExistingWindow('room7', 'BathWindowAwning001')
    this.registerExistingWindow('bath', 'BathWindowAwning002')
    this.registerExistingWindow('room3', 'BathWindowAwning003')
    this.registerExistingWindow('room2', 'BathWindowAwning004')
    this.registerExistingWindow('room4', 'Tilt-turn_sash')
    this.registerExistingWindow('room1', 'Tilt-turn_sash001')
  }

  private registerExtraWindow(id: WindowId, object: THREE.Object3D, angle: number) {
    this.extraWindows.set(id, { object, axis: 'y', angle: -angle })
  }

  private registerExistingWindow(id: WindowId, name: string) {
    const object = this.model!.getObjectByName(name)
    if (!object) return
    const axis = Math.abs(object.rotation.x) > Math.abs(object.rotation.y) ? 'x' : 'y'
    const sign = Math.sign(object.rotation[axis] || object.rotation.x || object.rotation.y) || 1
    this.extraWindows.set(id, { object, axis, angle: sign * .5 })
    object.rotation[axis] = 0
  }

  private sashes(bounds: THREE.Box3, panes: number, openIndex: number,
    glassMaterial: THREE.Material, trimMaterial: THREE.Material, name: string) {
    const width = bounds.max.x - bounds.min.x
    const height = bounds.max.y - bounds.min.y
    const centerY = (bounds.min.y + bounds.max.y) / 2
    const depth = (bounds.min.z + bounds.max.z) / 2
    const paneWidth = width / panes
    const group = new THREE.Group()
    group.name = name
    let open: THREE.Group | undefined
    for (let i = 0; i < panes; i++) {
      const hinge = new THREE.Group()
      hinge.position.set(bounds.min.x + paneWidth * i, centerY, depth)
      const pane = new THREE.Mesh(new THREE.BoxGeometry(paneWidth - .06, height - .08, .014), glassMaterial)
      pane.position.set(paneWidth / 2, 0, 0)
      pane.receiveShadow = true
      // A slim sash border makes the moving leaf readable when it swings outward.
      const top = new THREE.Mesh(new THREE.BoxGeometry(paneWidth - .025, .045, .034), trimMaterial)
      top.position.set(paneWidth / 2, height / 2 - .035, 0)
      const bottom = top.clone()
      bottom.position.y = -height / 2 + .035
      const left = new THREE.Mesh(new THREE.BoxGeometry(.04, height - .035, .034), trimMaterial)
      left.position.set(.035, 0, 0)
      const right = left.clone()
      right.position.x = paneWidth - .035
      for (const frame of [top, bottom, left, right]) {
        frame.castShadow = true
        frame.receiveShadow = true
      }
      hinge.add(pane, top, bottom, left, right)
      group.add(hinge)
      if (i === openIndex) open = hinge
    }
    if (!open) throw new Error('可开窗扇索引无效')
    return { group, open }
  }

  apply(state: State) {
    this.state = state
    this.bedside[0].intensity=state.bedside?.primary?2:0
    this.bedside[1].intensity=state.bedside?.study?2:0
    const day = sunlight(state.time)
    const reach = Math.cos(day.elevation) * 25
    const rainy = state.weather === 'rain'
    this.sun.position.set(-Math.sin(day.azimuth) * reach, Math.sin(day.elevation) * 25 + .3, Math.cos(day.azimuth) * reach)
    this.sun.intensity = (.2 + 2.9 * day.factor) * weather[state.weather].factor
    this.sun.color.set(rainy ? '#bbcde3' : day.factor > .68 ? '#fff0da' : '#ffcf99')
    const palette = skyPalettes[state.weather]
    const exposure = .62 + .38 * day.factor
    this.sky.set(palette.horizon).multiplyScalar(exposure)
    this.world.fog?.color.copy(this.sky)
    this.skyDome.update(state.weather, this.sun.position, day.factor, this.elapsed)
    this.groundMaterial.color.set(rainy ? '#b6c0b4' : '#ffffff')
    const environment = rainy || state.weather === 'overcast' ? this.overcastEnvironment : this.sunnyEnvironment
    if (environment) this.world.environment = environment
    this.fill.color.set(rainy ? '#d1dfee' : '#f2f5ef')
    this.fill.intensity = rainy ? .94 : .93 + .53 * day.factor
    this.world.environmentIntensity = .16 + .16 * day.factor
    for (const name of ['Roof', 'GarageRoof']) {
      const target = this.deck.get(name)
      if (target) target.visible = !state.cutaway && !state.roofHidden
    }
    for (const name of ['SouthFacade', 'EastFacade', 'NorthFacade', 'WestFacade']) {
      const target = this.deck.get(name)
      if (target) target.visible = !state.cutaway
    }
    const event = state.incident === 'assistance' ? assistance(state) : incidents[state.incident]
    const running = activeAlert(state)
    this.alarmLight.visible = running
    this.alarmLight.position.set(...event.position)
    this.poolAlarm.group.visible = running && state.incident === 'pool'
    const result = energy(state)
    this.pvFlow.group.visible = state.mode === 'green' && result.fromSolar > .02
    this.gridFlow.group.visible = state.mode === 'green' && result.grid > .02
    this.exportFlow.group.visible = state.mode === 'green' && result.surplus > .02
    this.rainFlow.group.visible = state.mode === 'green' && rainy
    const venting = state.mode === 'comfort'
    const cross = state.windowOpen && state.kitchenWindowOpen
    this.ventIn.group.visible = venting && state.windowOpen && !state.kitchenWindowOpen
    this.ventOut.group.visible = this.ventIn.group.visible
    this.kitchenVentIn.group.visible = venting && state.kitchenWindowOpen && !state.windowOpen
    this.kitchenVentOut.group.visible = this.kitchenVentIn.group.visible
    this.ventCrossIn.group.visible = venting && cross
    this.ventCrossOut.group.visible = venting && cross
    for (const [mesh, original] of this.materialDefaults) {
      mesh.material.color.copy(original.color)
      mesh.material.emissive.copy(original.glow)
      mesh.material.emissiveIntensity = original.gain
    }
    const device = devices.find(d => d.id === state.selected)
    const selected = device && this.deck.get(device.node)
    if(!this.life?.active)this.setOutline(selected && this.visible(selected) ? selected : undefined)
    this.edgeMaterial.color.set(running && device?.id === event.sensor ? '#ffad7e' : '#91ffdc')
    if (state.selected) this.highlight(state.selected, '#a4edb2', .42)
    if (running) {
      this.highlight(event.sensor, '#ff3026', 1.25)
      this.highlight(event.lamp, '#ff3026', 2.2)
    }
    for (const room of rooms) {
      const map = this.roomMaps.get(room.id)!
      map.visible = running && room.id === event.room && state.layer === 'none'
      map.material.color.set('#ef5049')
    }
    this.probe.hidden = true
    this.analysis.apply(state,this.view === 'plan',this.renderer.getPixelRatio())
    for (const room of rooms) this.updateTag(room)
  }

  private updateTag(room:Room) {
    const tag = this.tags.get(room.id)!
    const {layer} = this.state
    const o = this.analysis.options
    tag.classList.toggle('reading',layer !== 'none')
    tag.classList.toggle('focused',room.id===o.focus && layer!=='none')
    if (layer==='none') {
      tag.textContent = room.name
      return
    }
    const reading = this.analysis.readings.get(room.id)!
    const decimals = layer==='temperature'?1:0
    const unit = { temperature:'°',humidity:'%',particles:'',activity:'秒' }[layer]
    const format = (v:number) => v.toFixed(decimals)+unit
    tag.innerHTML = '<span>'+room.name+'</span><strong>'+format(reading.value)+'</strong>'
    if (o.comparing) {
      tag.dataset.baseline = format(reading.previous)
      tag.dataset.current = format(reading.value)
    }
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

  private setOutline(node?: THREE.Object3D) {
    if (node === this.outlined) return
    for (const edge of this.halo.children) (edge as THREE.LineSegments).geometry.dispose()
    this.halo.clear()
    this.outlined = node
    this.badge.hidden = !node
    this.badge.classList.toggle('callout', this.state.selected === 'call')
    if (!node) return
    node.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(child.geometry, 30), this.edgeMaterial)
      line.matrixAutoUpdate = false
      line.userData.source = child
      line.renderOrder = 12
      this.halo.add(line)
    })
  }

  private trackDevice() {
    if (!this.outlined) return
    this.outlined.updateWorldMatrix(true, true)
    for (const edge of this.halo.children) {
      edge.matrix.copy(edge.userData.source.matrixWorld)
      edge.matrixWorldNeedsUpdate = true
    }
    if(this.life?.active)return
    this.bounds.setFromObject(this.outlined).getCenter(this.focusPoint)
    this.focusPoint.y = this.bounds.max.y
    // Anchor above wide sloped panels, not in the middle of their projection.
    if (this.state.selected === 'pv') this.focusPoint.z = this.bounds.min.z
    const p = this.focusPoint.project(this.activeCamera)
    const w = this.host.clientWidth, h = this.host.clientHeight
    this.badge.hidden = p.z < -1 || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1
    if (!this.badge.hidden) {
      // Keep the callout clear of the resident's face and the hand reaching the button.
      const anchor = (p.x + 1) * w / 2
      const callout = this.state.selected === 'call'
      const x = THREE.MathUtils.clamp(anchor + (callout ? 76 : 0), 95, w - 95)
      if (callout) this.badge.style.setProperty('--pointer', THREE.MathUtils.clamp(anchor - x, -66, 66) + 'px')
      const y = THREE.MathUtils.clamp((1 - p.y) * h / 2 - 12, 96, h - 90)
      this.badge.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)'
    }
  }

  focusDevice() {
    const device = devices.find(d => d.id === this.state.selected)
    if (!device || !this.outlined) return false
    const target = this.bounds.setFromObject(this.outlined).getCenter(new THREE.Vector3())
    if (device.id === 'call') target.add(new THREE.Vector3(.39, .12, 0))
    // Approach wall-mounted devices from the interior and roof panels from above.
    const offsets: Record<string, Point> = {
      call: [.19, .22, -1.54], alarm: [1.6, .3, .9], smoke: [-1.6, 1.25, .75],
      pv: [3, 6, 6], tank: [-2, 1.5, 2], pool: [-1.8, 1.4, 1.5], garage: [1, .45, 2.4],
      window: [0, .1, -3.2], curtain: [1.25, .1, -2.7], lamp: [-2, -.48, -.7],
      meter: [-1.6, .25, -.7], inverter: [-.5, .25, 1.8],
    }
    this.leaveWalk()
    this.controls.enabled = false
    this.view = 'device'
    this.camera.zoom = 1
    this.camera.fov = 55
    this.camera.updateProjectionMatrix()
    this.controls.maxPolarAngle = Math.PI * .65
    this.tween = { start: performance.now(), from: this.camera.position.clone(), fromTarget: this.controls.target.clone(),
      target, camera: target.clone().add(toVector(offsets[device.id] ?? [1, 1, 2])) }
    return true
  }

  beginLife(){
    if(!this.life||this.life.active)return
    this.leaveWalk()
    this.view='life'
    this.activeCamera=this.camera
    this.tween=undefined
    this.controls.enabled=false
    this.camera.zoom=1;this.camera.fov=59
    this.camera.updateProjectionMatrix() // 以第三人称视场角覆盖原视点投影。
    this.setWalkInput(this.mouseInput())
    void this.life.enter()
  }

  go(view: string, cinema = false) {
    this.camera.near=.055
    this.controls.maxPolarAngle = Math.PI / 2 - .032
    if (view === 'walk') {
      if (!this.firstPerson) this.startWalk()
      return
    }
    const destination = (cinema && cinemaViews[view]) || views[view]
    if (!destination) return
    this.leaveWalk()
    this.view = view
    this.camera.zoom = this.viewZoom()
    this.camera.fov = view === 'bath' || view === 'room7' || view === 'service' || view === 'hall' ? 65
      : view === 'primary' || view === 'study' ? 57 : 45
    this.camera.updateProjectionMatrix()
    this.controls.enabled = false
    const camera = toVector(destination.camera)
    const target = toVector(destination.target)
    this.tween = {
      start: performance.now(), from: this.camera.position.clone(), camera,
      fromTarget: this.controls.target.clone(), target,
    }
  }

  private get firstPerson() {
    return this.view === 'walk'||this.view==='life'
  }

  get navigation() {
    if (!this.firstPerson) return 'orbit'
    return typeof this.walkInput === 'string' ? this.walkInput : this.walkInput.state
  }

  private get locked() {
    return document.pointerLockElement === this.renderer.domElement
  }

  private get canWalk() {
    return this.dragLook || (this.navigation === 'locked' && this.locked)
  }

  private get dragLook() {
    return this.navigation === 'fallback' || this.navigation === 'touch'
  }

  private mouseInput() {
    return typeof this.renderer.domElement.requestPointerLock === 'function' ? 'ready' : 'fallback'
  }

  private startWalk() {
    this.view = 'walk'
    // matchMedia 检查主指针是否为不支持悬停的粗指针，让触屏一开始就显示滑动提示。
    this.setWalkInput(matchMedia('(pointer: coarse) and (hover: none)').matches ? 'touch' : this.mouseInput())
    this.activeCamera = this.camera
    this.camera.zoom = 1
    this.camera.fov = 45
    this.camera.updateProjectionMatrix()
    this.tween = undefined
    this.controls.enabled = false
    this.camera.position.set(1.2, 1.7, -7.6)
    this.yaw = Math.PI
    this.pitch = 0
    this.walk(0)
    // 聚焦画布，preventScroll 保持页面滚动位置。
    this.renderer.domElement.focus({ preventScroll: true })
  }

  private leaveWalk() {
    if (!this.firstPerson) return
    this.releaseMouse()
    // 复制当前位置并加上视线向量，让视点过渡从当前朝向开始。
    this.controls.target.copy(this.camera.position).add(this.direction)
  }

  private clearInput() {
    this.life?.motion.stop()
    this.keys.clear() // 同时清除方向键、WASD 和左右 Shift。
    this.pointer = undefined
  }

  private setWalkInput(next: WalkInput) {
    const previous = this.walkInput
    if (typeof previous !== 'string' && previous.state === 'pending') {
      // 离开等待态即撤销本次请求的计时器，旧回调通过对象身份与新请求隔离。
      window.clearTimeout(previous.timer)
      // 取消的请求仍可能返回结果，歧义最多持续到原申请截止。超时不留下历史记录。
      const cancelled = next === 'touch' || (typeof next !== 'string' && next.state === 'paused')
      if (cancelled && (previous.phase === 'event' || previous.phase === 'promise')) {
        this.cancelledUntil = previous.deadline
      }
    }
    this.clearInput()
    this.walkInput = next
    this.hooks.navigationChanged()
  }

  private pauseWalk(background=false) {
    // 加载期间的失焦或隐藏需要记入本次进入，等初始化完成后仍保持暂停。
    if(background&&this.life?.active)this.life.backgrounded()
    // 暂停只保留恢复方式。已锁定或正在申请时，恢复必须重新取得用户点击。
    const input = this.walkInput
    if (!this.firstPerson || this.navigation === 'paused') this.clearInput()
    else {
      const resume = input === 'touch' || input === 'fallback' ? input : 'ready'
      this.setWalkInput({ state: 'paused', resume })
    }
    // 主动打开菜单只释放导航。进入后台即使已释放导航也暂停生活，避免再次调用释放流程。
    if(this.life?.ready&&!this.state.paused&&(background||!this.life.hud.menu.length))this.life.pause(true,false)
  }

  releaseMouse(background=false) {
    this.pauseWalk(background)
    if (this.locked) document.exitPointerLock() // 仅释放当前画布持有的锁定。
  }

  private requestMouse() {
    if (this.navigation === 'pending' || this.locked) return
    const canvas = this.renderer.domElement
    if (typeof canvas.requestPointerLock !== 'function') return this.setWalkInput('fallback')
    // 每次点击创建独立请求。若浏览器一直不回应，2 秒后提供拖动操作，不异步重试。
    const request: LockRequest = {
      state: 'pending', phase: 'event',
      deadline: performance.now() + lockTimeout, // 用单调时钟计算本次申请的截止时间。
      // 在指定毫秒数后只检查该请求，状态转换会撤销这个计时器。
      timer: window.setTimeout(() => this.lockFailed(request), lockTimeout),
    }
    this.setWalkInput(request)
    try {
      const result: Promise<void> | void = canvas.requestPointerLock() // 在真实点击内申请锁定。
      if (!result) return
      request.phase = 'promise'
      // then 的成功和失败回调只结算本次请求。成功还需核对浏览器实际锁定对象。
      result.then(() => {
        if (this.walkInput !== request) return
        if (request.phase === 'held' && !this.locked) return this.pauseWalk()
        request.phase = 'granted'
        this.lockChanged()
      }, () => {
        if (this.walkInput !== request) return
        // 用单调时钟标记重复通知的有效期，拒绝本身立即结算。
        this.duplicateUntil = performance.now() + duplicateErrorWindow
        this.lockFailed(request)
      })
    } catch {
      this.lockFailed(request)
    }
  }

  private lockFailed(request: LockRequest) {
    if (this.walkInput !== request) return
    // 已观察到锁定时，即使解锁通知还在排队，也不能因超时或拒绝恢复键盘移动。
    if (request.phase === 'held' || this.locked) return this.releaseMouse()
    this.setWalkInput('fallback')
  }

  private lockChanged() {
    const request = this.walkInput
    if (!this.locked) {
      // 主动释放先切换状态，旧锁的解除通知不会暂停尚未持有锁定的新请求。
      if (this.navigation === 'locked' ||
        (typeof request !== 'string' && request.state === 'pending' && request.phase === 'held')) this.pauseWalk()
      return
    }
    if (this.navigation === 'locked') return
    if (!this.firstPerson || typeof request === 'string' || request.state !== 'pending') {
      document.exitPointerLock() // 当前没有申请意图，释放迟到的锁定。
      return
    }
    // 文档事件不带请求编号。支持 Promise 时等本次成功，旧接口按当前点击意图接收画布锁定。
    if (request.phase === 'promise' || request.phase === 'held') request.phase = 'held'
    else this.setWalkInput({ state: 'locked' }) // 每次成功生成独立对象，作为本次点击的会话标识。
  }

  private turn(dx: number, dy: number) {
    // 相机前向为 (sin(yaw), 0, -cos(yaw))，右移增大偏航角。
    if(this.life?.active)return this.life.camera.turn(dx,dy)
    this.yaw += dx * .004
    // 屏幕向下为正。clamp 把调整后的俯仰角限制在 ±1.22 弧度。
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * .004, -1.22, 1.22)
  }

  private bindNavigation() {
    const canvas = this.renderer.domElement
    // 用非被动滚轮监听阻止页面滚动，将滚轮像素换算成跟随距离。
    canvas.addEventListener('wheel',e=>{
      if(!this.life?.ready||this.state.paused)return
      e.preventDefault() // 保留画布焦点。
      const cam=this.life.camera
      cam.distance=clamp(cam.distance+e.deltaY*.002,.65,6)
    },{passive:false})
    // 监听文档的实际锁定变更，独立于 Promise 完成顺序。
    document.addEventListener('pointerlockchange', () => this.lockChanged())
    // 错误事件没有请求编号。Promise 由自身回调处理，旧接口遇到归属不明的错误时继续等待。
    document.addEventListener('pointerlockerror', () => {
      const now = performance.now() // 用单调时钟检查旧通知是否仍可能与本次错误混淆。
      if (now < this.cancelledUntil) return
      if (now < this.duplicateUntil) {
        this.duplicateUntil = 0 // 已收到拒绝后的补报，后续错误可以独立处理。
        return
      }
      const request = this.walkInput
      if (typeof request !== 'string' && request.state === 'pending' && request.phase === 'event'
        && !this.locked) this.lockFailed(request)
    })
    // 切走窗口或隐藏页面时释放鼠标，回到页面后需要重新按键。
    window.addEventListener('blur', () => this.releaseMouse(true)) // 窗口失焦时暂停生活和导航。
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.releaseMouse(true)
    })
    // 焦点移到面板或指针被取消时，丢弃当前拖动和按键。
    canvas.addEventListener('blur', () => this.clearInput())
    canvas.addEventListener('pointercancel', () => this.clearInput())

    // 只在画布接收移动键，保留面板控件和全局快捷键的原有行为。
    canvas.addEventListener('keydown', event => {
      if ((this.life?.active?!this.life.ready||this.state.paused||this.life.hud.menu.length:!this.canWalk) || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return
      // includes 检查按下的物理键码是否属于移动或加速键。
      if (!['ShiftLeft', 'ShiftRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) return
      event.preventDefault() // 避免方向键滚动页面。
      if (!event.repeat) this.keys.add(event.code) // 只记录新按下的键，忽略恢复焦点后的自动重复。
    })
    canvas.addEventListener('keyup', event => this.keys.delete(event.code)) // 移除松开的键码。

    // 左键点击只能恢复与本次按下对应的操作，Esc 前按住、暂停后松开的点击无效。
    canvas.addEventListener('click', event => {
      if(this.life?.active&&(this.life.hud.menu.length||this.state.paused))return
      if (!event.isTrusted || event.button !== 0) return
      const pointer = this.pointer
      this.pointer = undefined
      const input = this.walkInput
      // 按下、松开和点击须属于同一会话。获取锁定的手势在切换状态时已经作废。
      if (!pointer?.released || pointer.input !== input) return
      if (this.navigation === 'locked' && this.locked) return this.pick()
      if (pointer.moved || (this.navigation !== 'ready' && this.navigation !== 'paused')) return
      if (pointer.touch) return this.setWalkInput('touch')
      if (typeof input !== 'string' && input.state === 'paused' && input.resume === 'fallback') {
        return this.setWalkInput('fallback')
      }
      this.requestMouse()
    })
    // 锁定时接收鼠标的水平和竖直相对位移。
    canvas.addEventListener('mousemove', event => {
      if (this.navigation === 'locked' && this.locked) this.turn(event.movementX, event.movementY)
    })
    // 普通视点和拖动后备记录点击起点，触屏直接使用拖动。
    canvas.addEventListener('pointerdown', event => {
      if (event.button !== 0 || !event.isPrimary) return
      if (this.navigation === 'locked' && !this.locked) return
      const touch = event.pointerType === 'touch'
      // 暂停期间只记录指针来源，等完整点击后再切换输入方式。
      if (this.firstPerson && this.navigation !== 'paused' && this.navigation !== 'locked'
        && touch !== (this.walkInput === 'touch')) {
        this.setWalkInput(touch ? 'touch' : this.mouseInput())
      }
      if (this.navigation === 'pending') return
      this.pointer = { id: event.pointerId, input: this.walkInput, released: false, touch,
        origin: [event.clientX, event.clientY], last: [event.clientX, event.clientY], moved: false }
      if (this.dragLook) canvas.setPointerCapture(event.pointerId) // 捕获当前指针，拖出画布仍能收到松开事件。
    })
    canvas.addEventListener('pointerleave', () => { this.probe.hidden = true })
    // 跟踪当前指针的移动，只有拖动模式可以转头。
    canvas.addEventListener('pointermove', event => {
      if (!this.pointer) return this.inspectFloor(event)
      if (this.pointer.id !== event.pointerId) return
      this.probe.hidden = true
      const [x, y] = this.pointer.origin
      this.pointer.moved ||= Math.hypot(event.clientX - x, event.clientY - y) > 5
      if (!this.dragLook || !this.pointer.moved) return
      this.turn(event.clientX - this.pointer.last[0], event.clientY - this.pointer.last[1])
      this.pointer.last = [event.clientX, event.clientY]
    })
    // 松开当前指针时，区分普通拾取和恢复手势。
    canvas.addEventListener('pointerup', event => {
      const pointer = this.pointer
      if (pointer?.id !== event.pointerId) return
      // 锁定、申请及恢复均由随后到达的可信 click 消费此次完整手势。
      if (this.firstPerson && !this.dragLook) {
        pointer.released = event.button === 0 && (this.navigation !== 'locked' || this.locked)
        return
      }
      this.pointer = undefined
      if (!pointer.moved) this.pick(event)
    })
  }

  private inspectFloor(event: PointerEvent) {
    const layer = this.state.layer
    this.probe.hidden = true
    if (layer==='none' || this.view!=='plan' || this.tween || event.pointerType!=='mouse') return
    const {offsetX:x,offsetY:y} = event
    const w = this.host.clientWidth, h = this.host.clientHeight
    this.ray.setFromCamera(new THREE.Vector2(x/w*2-1,1-y/h*2),this.activeCamera)
    const point = this.ray.ray.intersectPlane(this.floor, this.labelClip)
    if (!point) return
    const room = rooms.find(({bounds:[a,b,c,d]})=>point.x>=a && point.x<=c && point.z>=b && point.z<=d)
    if (!room) return
    const data = this.analysis.readings.get(room.id)!
    const reference = data.reference && x/w < this.analysis.options.split/100
    const value = (reference ? data.reference! : data.field).sample(point.x,point.z)
    const prefix = data.reference ? (reference ? '基准 · ':'当前 · ') : ''
    this.probe.textContent = prefix + room.name + (layer==='activity'?' · 局部加权 ':' · ') +
      value.toFixed(layer==='temperature'?1:0)+' '+layers[layer].unit
    this.probe.style.left = Math.min(w-90,Math.max(90,x))+'px'
    this.probe.style.top = (y<56?y+20:y-41)+'px'
    this.probe.hidden = false
  }

  private pick(event?: PointerEvent) {
    if(this.life?.active)return
    const ndc = new THREE.Vector2() // 默认坐标 (0, 0) 对应画布中心。
    if (event) {
      const rect = this.renderer.domElement.getBoundingClientRect() // 读取画布在浏览器视口中的边界。
      // set 写入归一化的水平坐标和向上为正的竖直坐标。
      ndc.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2)
    }
    this.ray.setFromCamera(ndc, this.activeCamera) // 从归一化坐标和当前渲染相机生成拾取射线。
    if (this.state.layer !== 'none') {
      const point = this.ray.ray.intersectPlane(this.floor,this.labelClip)
      const room = point && rooms.find(({bounds:[a,b,c,d]})=>point.x>=a && point.x<=c && point.z>=b && point.z<=d)
      this.hooks.zone(room?.id ?? '')
      return
    }
    const roots = [...this.selectable.keys()].filter(root => this.visible(root))
    const hit = this.ray.intersectObjects(roots)[0]
    if (!hit) return this.hooks.pick(null)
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
    this.velocity.addScaledVector(this.direction, forward).normalize().multiplyScalar(delta * (down('ShiftLeft', 'ShiftRight') ? 4.25 : 2.45))
    const p = this.camera.position
    if (!this.collides(p.x + this.velocity.x, p.z)) p.x += this.velocity.x
    if (!this.collides(p.x, p.z + this.velocity.z)) p.z += this.velocity.z
    this.direction.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch))
    this.camera.up.copy(up)
    this.camera.lookAt(this.look.copy(p).add(this.direction))
  }

  private collides(x: number, z: number) {
    return blocked(this.blockers,x,z,this.garageClose>.71,.19)||intersects(x,z,panelStand,.19)
  }

  private viewZoom() {
    // Fit the site in the exterior view, but favor the occupied floor in plan view.
    if (this.view === 'overview') return Math.min(1, this.camera.aspect / 1.18)
    if (this.view === 'plan') return Math.min(1.52, this.camera.aspect / .68)
    if (this.view === 'section') return Math.min(1.16, this.camera.aspect / .99)
    return 1
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.host
    if (!width || !height) return
    this.camera.aspect = width / height
    this.camera.zoom = this.viewZoom()
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio())
      this.composer.setSize(width, height)
    }
  }

  private render(now: number) {
    const delta = THREE.MathUtils.clamp((now - this.last) / 1000, 0, this.life?.active?.25:.05)
    this.last = now
    if(this.life?.active){if(delta>0)this.life.tick(delta)}
    else if (this.firstPerson) {
      if (this.canWalk) this.walk(delta)
    } else if (this.tween) {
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
    const step = this.state.paused ? 0 : delta
    if(!this.life?.active||step>0)this.updateFixtures(step)
    this.elapsed += step
    const seconds = this.elapsed
    if (this.roomLights.some(room => home[this.state.roomModes[room.id]].screen)) this.cinema.render(seconds)
    this.rain.render(seconds, this.state.weather === 'rain' ? this.state.rainfall : 0)
    this.waterNormalMap.offset.set(seconds * .015 % 1, seconds * .012 % 1)
    const { alert, incident } = this.state
    this.smoke.render(seconds, step, incident === 'smoke' && alert === 'pending')
    this.resident?.updatePose(incident === 'assistance' && alert === 'pending', step, seconds)
    if (this.alarmLight.visible) this.alarmLight.intensity = (incident === 'assistance' ? .22 : 1) * (14 + 6 * Math.sin(seconds * 8))
    const closing = this.state.garageClosed
    this.garageClose = THREE.MathUtils.lerp(this.garageClose, closing ? 1 : 0, this.state.paused ? (this.life?.active?0:1) : 1 - Math.exp(-step * 4))
    const door = this.deck.get('GarageDoor')
    if (door) door.rotation.x = -this.garageClose * Math.PI / 2
    const livingOpening = windowState(this.state, 'living')
    this.windowOpenAmount = THREE.MathUtils.lerp(this.windowOpenAmount, livingOpening ? 1 : 0, this.state.paused ? 1 : 1 - Math.exp(-step * 7))
    if (this.windowSash) this.windowSash.rotation.y = -this.windowOpenAmount * 1.28
    const kitchenOpening = windowState(this.state, 'kitchen')
    this.kitchenWindowAmount = THREE.MathUtils.lerp(this.kitchenWindowAmount, kitchenOpening ? 1 : 0, this.state.paused ? 1 : 1 - Math.exp(-step * 7))
    if (this.kitchenSash) this.kitchenSash.rotation.y = -this.kitchenWindowAmount * 1.28
    for (const [id, opening] of this.extraWindows) {
      const current = this.extraWindowAmounts.get(id) ?? 0
      const target = windowState(this.state, id) ? 1 : 0
      const next = THREE.MathUtils.lerp(current, target, this.state.paused ? 1 : 1 - Math.exp(-step * 7))
      this.extraWindowAmounts.set(id, next)
      opening.object.rotation[opening.axis] = next * opening.angle
    }
    this.updateWater(step)
    for (const flow of this.flows) flow.update(seconds)
    this.camera.updateMatrixWorld()
    this.activeCamera = this.camera
    this.skyDome.follow(this.camera)
    if (this.view === 'plan' && !this.tween && this.state.layer !== 'none') {
      const ortho = this.orthographic
      const h = this.camera.position.distanceTo(this.controls.target) * Math.tan(this.camera.getEffectiveFOV()*Math.PI/360)
      ortho.right = h*this.camera.aspect
      ortho.left = -ortho.right
      ortho.top = h
      ortho.bottom = -h
      ortho.position.copy(this.camera.position)
      ortho.quaternion.copy(this.camera.quaternion)
      ortho.updateProjectionMatrix()
      ortho.updateMatrixWorld()
      this.activeCamera = ortho
    }
    this.analysis.render(seconds)
    this.trackDevice()
    // 生活模式下阴影以约 24 Hz 刷新，镜头和骨骼仍逐帧更新。
    this.renderer.shadowMap.autoUpdate=!this.life?.active
    if(this.life?.active&&now-this.shadowAt>40){this.renderer.shadowMap.needsUpdate=true;this.shadowAt=now}
    if (this.composer) {
      if (this.renderPass) this.renderPass.camera = this.activeCamera
      if (this.gtao) this.gtao.enabled = this.activeCamera === this.camera
      this.composer.render()
    } else this.renderer.render(this.world, this.activeCamera)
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
    const smoothing = this.state.paused ? 1 : 1 - Math.exp(-delta * 6.5)
    for (const fixture of this.roomLights) {
      const settings = roomSettings(this.state,fixture.id)
      const lit = lightingAt(this.state, fixture.id)
      fixture.opening = THREE.MathUtils.lerp(fixture.opening, settings.curtain / 100, smoothing)
      fixture.brightness = THREE.MathUtils.lerp(fixture.brightness, lit.brightness, smoothing)
      fixture.kelvin = THREE.MathUtils.lerp(fixture.kelvin, settings.kelvin, smoothing)
      const prefix = fixture.room.fixture === 'Living' ? 'Curtain' : fixture.room.fixture + 'Curtain'
      const axis = fixture.id === 'study' ? 'z' : 'x'
      for (const side of ['Left', 'Right']) {
        const curtain = this.deck.get(prefix + side)
        if (curtain) curtain.scale[axis] = 1 - fixture.opening * .84
      }
      const brightness = fixture.brightness
      fixture.light.intensity = brightness * (fixture.id === 'living' ? .24 : .141)
      fixture.light.color.copy(this.warmLight).lerp(this.neutralLight, THREE.MathUtils.clamp((fixture.kelvin - 2250) / 2900, 0, 1))
      if (fixture.diffuser) {
        fixture.diffuser.material.emissive.copy(fixture.light.color)
        fixture.diffuser.material.emissiveIntensity = brightness / 125
      }
      if (fixture.screen) {
        fixture.screen.material.emissiveIntensity = settings.screen ? .86 : 0
        if (fixture.id === 'primary') fixture.screen.visible = settings.screen
      }
    }
    for (const sensor of this.sensorLights) {
      const on = sensorLightingAt(this.state, sensor.id)
      sensor.light.intensity = THREE.MathUtils.lerp(sensor.light.intensity, on ? 1.15 : 0, smoothing)
      sensor.material.emissiveIntensity = THREE.MathUtils.lerp(sensor.material.emissiveIntensity, on ? .85 : 0, smoothing)
    }
  }

  private updateWater(delta: number) {
    if(!this.life?.active)this.storedWater = waterLevel(this.state, this.storedWater, delta)
    this.irrigationFlow.group.visible = (this.life?.active||this.state.mode === 'green') && this.state.irrigating && this.storedWater > 0
    const fill = this.storedWater / tankCapacity
    this.waterGauge.scale.y = Math.max(.012, fill)
    this.waterGauge.position.y = .194 + .33 * fill
    this.waterGauge.visible = this.view === 'harvest' || (this.state.mode === 'green' && this.state.weather === 'rain')
  }

  private positionTags() {
    const analyzing = this.state.layer !== 'none'
    const o = this.analysis.options
    const show = !this.firstPerson && this.state.cutaway && (analyzing ? o.labels && !this.tween &&
      ['plan','section'].includes(this.view) : ['plan','overview'].includes(this.view))
    const width = this.host.clientWidth
    const height = this.host.clientHeight
    const occupied: [number, number, number][] = []
    for (const [id, tag] of this.tags) {
      const activity = this.state.layer === 'activity'
      const empty = activity && !this.analysis.readings.get(id)?.value && o.focus !== id
      const incidentRoom = this.state.incident === 'assistance'
        ? assistance(this.state).room : incidents[this.state.incident].room
      if (!show || (empty && !(activeAlert(this.state) && incidentRoom === id))) {
        tag.hidden = true
        continue
      }
      const anchor = activity ? this.activityAnchors.get(id) : undefined
      this.labelClip.copy(anchor ?? this.positions.get(id)!).project(this.activeCamera)
      const { x, y, z } = this.labelClip
      tag.hidden = z > 1 || Math.abs(x) > .94 || Math.abs(y) > .86
      const active = id === (this.state.incident === 'assistance'
        ? assistance(this.state).room : incidents[this.state.incident].room)
        && ['pending', 'confirmed'].includes(this.state.alert)
      tag.classList.toggle('alert', active)
      if (tag.hidden) continue
      let left = (x * .5 + .5) * width
      let top = (.5 - y * .5) * height
      if (analyzing && o.comparing) {
        const split = width*o.split/100
        const before = left < split
        const value = before ? tag.dataset.baseline : tag.dataset.current
        const gap = width < 540 ? 21 : 27
        if (Math.abs(left-split)<gap) left = split+(before?-gap:gap)
        const number = tag.querySelector('strong')!
        if (number.textContent !== value) number.textContent = value!
      }
      const half = analyzing ? (width<540?20:26) : tag.textContent!.length * 5.5 + 9
      const overlaps = (row: number) => occupied.some(([px, py, r]) =>
        Math.abs(left - px) < half + r && Math.abs(row - py) < (analyzing ? 42 : 26))
      if (overlaps(top)) {
        const dy = (top < height / 2 ? -1 : 1)*(analyzing ? 44 : 27)
        top += overlaps(top + dy) ? -dy : dy
      }
      if (analyzing && (overlaps(top) || top < 29 || top > height - 75 || left < half || left > width-half)) {
        tag.hidden = true
        continue
      }
      occupied.push([left, top, half])
      tag.style.transform = 'translate(' + left + 'px,' + top + 'px) translate(-50%,-50%)'
    }
  }
}
