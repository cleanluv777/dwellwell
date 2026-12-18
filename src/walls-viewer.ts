import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { furnish } from './furniture'
import { SkyDome } from './sky'
import {
  applyGroundTexture, applyModelTextures, groundGeometry, loadSurfaceTextures,
  type SurfaceLibrary,
} from './materials'
import './walls-viewer.css'

type ViewName = 'walls' | 'exterior' | 'plan' | 'entry' | 'pool' | 'room1' | 'room2' | 'room3' | 'room4' | 'oldbath' | 'room5_1' | 'room5_2' | 'room5_3' | 'room5_4' | 'room6' | 'room7' | 'room8' | 'room9_11' | 'room10' | 'room11'
type LabelSpec = { x: number; z: number; text: string; sub?: string; entry?: boolean }

const labelSpecs: LabelSpec[] = [
  { x: 1.75 - 7, z: 1.8 - 6, text: '4', sub: '老人房1 · S≈15m²' },
  { x: .95 - 7, z: 4.55 - 6, text: '2', sub: '老人房1卫' },
  { x: 2.8 - 7, z: 5.25 - 6, text: '浴室' },
  { x: .95 - 7, z: 6.85 - 6, text: '3', sub: '老人房2卫' },
  { x: 1.75 - 7, z: 9.6 - 6, text: '1', sub: '老人房2 · S≈15m²' },
  { x: 5.62 - 7, z: 1.05 - 6, text: '5-1', sub: '厨房 · S≈7m²' },
  { x: 8.22 - 7, z: 1.05 - 6, text: '5-2', sub: '玄关 · S≈4m²' },
  { x: 6.4 - 7, z: 4.4 - 6, text: '5-3', sub: '餐厅 · S≈18m²' },
  { x: 6.4 - 7, z: 9.3 - 6, text: '5-4', sub: '客厅 · S≈26m²' },
  { x: 10.1 - 7, z: 1.15 - 6, text: '6', sub: '储物间 · S≈4m²' },
  { x: 12.55 - 7, z: 1.15 - 6, text: '7', sub: '儿童房卫生间 · S≈5m²' },
  { x: 11.5 - 7, z: 3.9 - 6, text: '8', sub: '儿童房 · S≈16m²' },
  { x: 10.35 - 7, z: 7.03 - 6, text: '9', sub: '主人衣帽间 · S≈8m²' },
  { x: 12.82 - 7, z: 7.03 - 6, text: '10', sub: '主卧卫生间 · S≈7m²' },
  { x: 11.5 - 7, z: 10.25 - 6, text: '11', sub: '主卧 · S≈17m²' },
  { x: 1.22 - 7, z: -.38 - 6, text: '入户门', entry: true },
]

const host = document.getElementById('scene')!
const footer = document.getElementById('footer')
const loading = document.getElementById('loading')!
const roomLabels = document.getElementById('room-labels')!
const roofToggle = document.getElementById('roof-toggle') as HTMLInputElement
const labelToggle = document.getElementById('label-toggle') as HTMLInputElement
const viewButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-view]')]

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.08
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.domElement.setAttribute('aria-label', '新户型三维墙体模型，可拖动和缩放')
host.appendChild(renderer.domElement)

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(42, 1, .1, 320)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = .075
controls.minDistance = 3
controls.maxDistance = 85
controls.maxPolarAngle = Math.PI / 2 - .02
controls.target.set(0, 1.0, -.5)

const skyDome = new SkyDome()
scene.add(skyDome.mesh)

const sun = new THREE.DirectionalLight(0xfff0da, 3.1)
sun.position.set(28, 48, -34)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 25, bottom: -25, near: .5, far: 120 })
sun.shadow.bias = -.0002
sun.shadow.normalBias = .025
sun.shadow.radius = 2
const sunTarget = new THREE.Object3D()
sunTarget.position.set(0, 0, -3)
scene.add(sunTarget)
sun.target = sunTarget
scene.add(sun)

const fill = new THREE.HemisphereLight(0xf2f5ef, 0xaf9678, 1.6)
scene.add(fill)

const groundMaterial = new THREE.MeshStandardMaterial({ color: '#bacbbd', roughness: 1 })
const ground = new THREE.Mesh(groundGeometry(), groundMaterial)
ground.rotation.x = -Math.PI / 2
ground.position.y = -1.61
ground.receiveShadow = true
scene.add(ground)

const labelElements = labelSpecs.map(spec => {
  const el = document.createElement('div')
  el.className = `room-label${spec.entry ? ' entry' : ''}`
  el.innerHTML = `<b>${spec.text}</b>${spec.sub ? `<small>${spec.sub}</small>` : ''}`
  roomLabels.appendChild(el)
  return el
})

let model: THREE.Object3D | undefined
let roofGroup: THREE.Object3D | undefined
let garageRoof: THREE.Object3D | undefined
const labelVectors = labelSpecs.map(spec => new THREE.Vector3(spec.x, .23, spec.z))
let currentView: ViewName = 'walls'
let surfaces: SurfaceLibrary | undefined

function updateLabelVisibility(visible: boolean) {
  roomLabels.classList.toggle('visible', visible)
}

function setRoof(visible: boolean) {
  roofToggle.checked = visible
  if (roofGroup) roofGroup.visible = visible
  if (garageRoof) garageRoof.visible = visible
  updateLabelVisibility(!visible && labelToggle.checked)
  updateLabels()
}

function setView(view: ViewName) {
  currentView = view
  for (const button of viewButtons) {
    button.classList.toggle('active', button.dataset.view === view)
  }
  const showRoof = view === 'exterior' || view === 'entry' || view === 'pool'
  setRoof(showRoof)
  camera.fov = view === 'room2' ? 68 : view === 'room3' ? 72 : view === 'room6' ? 80 : view === 'room9_11' ? 50
    : view === 'room5_2' ? 76 : view === 'room5_1' ? 68 : 42
  camera.updateProjectionMatrix()

  if (view === 'walls') {
    camera.up.set(0, 1, 0)
    camera.position.set(-16.5, 16.5, -25.5)
    controls.target.set(0, 1.0, -1.2)
    controls.enableRotate = true
  } else if (view === 'exterior') {
    camera.up.set(0, 1, 0)
    camera.position.set(-18.0, 7.0, -28.0)
    controls.target.set(0, 2.1, -1.2)
    controls.enableRotate = true
  } else if (view === 'plan') {
    camera.up.set(0, 0, -1)
    camera.position.set(0, 35, -2.0)
    controls.target.set(0, 0, -2.0)
    controls.enableRotate = false
  } else if (view === 'entry') {
    camera.up.set(0, 1, 0)
    camera.position.set(2.4, 2.8, -23.0)
    controls.target.set(1.22, 1.45, -6.0)
    controls.enableRotate = true
  } else if (view === 'room1') {
    camera.up.set(0, 1, 0)
    camera.position.set(-8.2, 11.0, 6.2)
    controls.target.set(-5.2, .70, 3.8)
    controls.enableRotate = true
  } else if (view === 'room2') {
    camera.up.set(0, 1, 0)
    camera.position.set(-6.0, 6.0, 1.6)
    controls.target.set(-6.0, .80, -1.05)
    controls.enableRotate = true
  } else if (view === 'room3') {
    camera.up.set(0, 1, 0)
    camera.position.set(-6.0, 9.5, 2.4)
    controls.target.set(-6.0, .80, .45)
    controls.enableRotate = true
  } else if (view === 'room4') {
    camera.up.set(0, 1, 0)
    camera.position.set(-8.2, 11.0, 1.0)
    controls.target.set(-5.1, .75, -3.4)
    controls.enableRotate = true
  } else if (view === 'oldbath') {
    camera.up.set(0, 1, 0)
    camera.position.set(-4.125, 6.5, .9)
    controls.target.set(-4.125, .80, -.35)
    controls.enableRotate = true
  } else if (view === 'room5_1') {
    camera.up.set(0, 1, 0)
    camera.position.set(-3.05, 2.7, -4.9)
    controls.target.set(-.35, 1.05, -4.9)
    controls.enableRotate = true
  } else if (view === 'room5_2') {
    camera.up.set(0, 1, 0)
    camera.position.set(1.45, 1.75, -4.85)
    controls.target.set(.58, 1.25, -4.85)
    controls.enableRotate = true
  } else if (view === 'room5_3') {
    camera.up.set(0, 1, 0)
    camera.position.set(-.6, 10.0, 2.5)
    controls.target.set(-.6, .75, -1.6)
    controls.enableRotate = true
  } else if (view === 'room5_4') {
    camera.up.set(0, 1, 0)
    camera.position.set(-.6, 10.5, 7.0)
    controls.target.set(-.6, .75, 3.3)
    controls.enableRotate = true
  } else if (view === 'room6') {
    camera.up.set(0, 1, 0)
    camera.position.set(2.18, 1.55, -3.95)
    controls.target.set(3.58, .95, -4.88)
    controls.enableRotate = true
  } else if (view === 'room7') {
    camera.up.set(0, 1, 0)
    camera.position.set(5.45, 9.0, -5.85)
    controls.target.set(5.55, .75, -4.2)
    controls.enableRotate = true
  } else if (view === 'room8') {
    camera.up.set(0, 1, 0)
    camera.position.set(4.6, 11.0, -6.2)
    controls.target.set(4.4, .75, -2.1)
    controls.enableRotate = true
  } else if (view === 'room9_11') {
    camera.up.set(0, 1, 0)
    camera.position.set(-.5, 13.0, 7.0)
    controls.target.set(4.1, .65, 2.8)
    controls.enableRotate = true
  } else if (view === 'room10') {
    camera.up.set(0, 1, 0)
    camera.position.set(5.2, 9.0, 4.2)
    controls.target.set(5.8, .75, 1.03)
    controls.enableRotate = true
  } else if (view === 'room11') {
    camera.up.set(0, 1, 0)
    camera.position.set(4.4, 10.0, 1.2)
    controls.target.set(4.55, .75, 4.25)
    controls.enableRotate = true
  } else {
    camera.up.set(0, 1, 0)
    camera.position.set(-14.0, 5.3, -23.0)
    controls.target.set(-4.8, 1.1, -9.6)
    controls.enableRotate = true
  }
  controls.minDistance = ['room2', 'room3', 'room6', 'oldbath'].includes(view) ? .6 : 3
  camera.lookAt(controls.target)
  controls.update()
  updateLabels()
}

function updateLabels() {
  if (!roomLabels.classList.contains('visible')) return
  const width = renderer.domElement.clientWidth
  const height = renderer.domElement.clientHeight
  for (let i = 0; i < labelElements.length; i++) {
    const p = labelVectors[i].clone().project(camera)
    const el = labelElements[i]
    if (p.z < -1 || p.z > 1 || p.x < -1.08 || p.x > 1.08 || p.y < -1.08 || p.y > 1.08) {
      el.style.visibility = 'hidden'
      continue
    }
    el.style.visibility = 'visible'
    el.style.transform = `translate(-50%, -50%) translate(${(p.x * .5 + .5) * width}px, ${(-p.y * .5 + .5) * height}px)`
  }
}

function resize() {
  const width = host.clientWidth
  const height = host.clientHeight
  renderer.setSize(width, height, false)
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  camera.aspect = width / Math.max(1, height)
  camera.updateProjectionMatrix()
  updateLabels()
}

window.addEventListener('resize', resize)

for (const button of viewButtons) {
  button.addEventListener('click', () => setView(button.dataset.view as ViewName))
}
roofToggle.addEventListener('change', () => setRoof(roofToggle.checked))
labelToggle.addEventListener('change', () => {
  roomLabels.classList.toggle('visible', !roofToggle.checked && labelToggle.checked)
  updateLabels()
})

const clock = new THREE.Clock()
let elapsed = 0

function animate() {
  const delta = clock.getDelta()
  elapsed += delta
  controls.update()
  if (model) {
    const sunDir = sun.position.clone().sub(sun.target.position).normalize()
    skyDome.update('sunny', sunDir, 1, elapsed)
    skyDome.follow(camera)
    updateLabels()
  }
  renderer.render(scene, camera)
  requestAnimationFrame(animate)
}

async function init() {
  resize()
  const gltfLoader = new GLTFLoader()
  const [gltf, surfaceTexts, hdr] = await Promise.all([
    gltfLoader.loadAsync('./models/dwellwell-walls.glb'),
    loadSurfaceTextures(renderer.capabilities.getMaxAnisotropy()).catch(() => undefined),
    new HDRLoader().loadAsync('./textures/sky_partly.hdr').catch(() => undefined),
  ])
  if (hdr) {
    const pmrem = new THREE.PMREMGenerator(renderer)
    scene.environment = pmrem.fromEquirectangular(hdr).texture
    scene.environmentIntensity = .24
    hdr.dispose()
    pmrem.dispose()
  }
  model = gltf.scene
  furnish(model)
  scene.add(model)
  model.traverse(object => {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
  })
  surfaces = surfaceTexts
  if (surfaces) {
    applyModelTextures(model, surfaces)
    applyGroundTexture(groundMaterial, surfaces)
  }
  roofGroup = model.getObjectByName('Roof') ?? undefined
  garageRoof = model.getObjectByName('GarageRoof') ?? undefined

  // The reference plan is north-up: north is -Z in Three.js coordinates.
  // Labels only become visible when the roof is hidden, matching the "wall
  // stage" cutaway workflow.  Start directly in that review state.
  loading.classList.add('done')
  const requested = new URLSearchParams(window.location.search).get('view')
  const startView = (['walls', 'exterior', 'plan', 'entry', 'pool', 'room1', 'room2', 'room3', 'room4', 'oldbath', 'room5_1', 'room5_2', 'room5_3', 'room5_4', 'room6', 'room7', 'room8', 'room9_11', 'room10', 'room11'] as string[])
    .includes(requested ?? '') ? requested as ViewName : 'walls'
  setView(startView)
  window.setTimeout(() => loading.remove(), 500)
  document.documentElement.dataset.wallsReady = 'true'
  // Compass-style orientation note in the footer.
  if (footer) {
    footer.dataset.ready = 'true'
  }
}

animate()
init().catch(error => {
  console.error(error)
  loading.innerHTML = `<p>模型载入失败：${String(error instanceof Error ? error.message : error)}</p>`
})
