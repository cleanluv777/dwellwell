import * as THREE from 'three'

/*
 * The 1.4.0 application still addresses a small set of named device, fixture
 * and Life anchors.  The new wall-stage plan uses different names, so we keep
 * the old GLB as a dormant rig source and move only its compatibility nodes
 * onto the new model.  Nothing from the old shell is rendered.
 */
type CenterSpec = { center: [number, number, number]; rotationY?: number }
type HingeSpec = { hinge: [number, number, number]; baseRotY?: number; initialRotY?: number }

const centered: Record<string, CenterSpec> = {
  AlarmLamp: { center: [-6.86, 2.36, -2.67] },
  LivingLamp: { center: [-.60, 2.59, 3.24] },
  SolarArray: { center: [2.05, 5.16, 1.35] },
  Inverter: { center: [3.00, 1.36, -5.40] },
  GridMeter: { center: [3.78, 1.42, -4.20] },
  SmokeSensor: { center: [-2.20, 2.82, -5.20] },
  PoolSensor: { center: [-2.48, .86, -9.60] },
  GarageSensor: { center: [11.16, 2.22, 3.862] },
  RainTank: { center: [-8.80, .65, -7.50] },
  LivingScreen: { center: [1.90, 1.42, 1.62], rotationY: Math.PI / 2 },
  StudyScreen: { center: [4.55, 1.60, -3.60] },
  LivingDiffuser: { center: [-.60, 2.80, 3.24] },
  PrimaryDiffuser: { center: [4.55, 2.80, 4.24] },
  StudyDiffuser: { center: [4.55, 2.80, -2.10] },
  MealChair: { center: [.06, .45, -1.22] },
  TableBook: { center: [1.70, 1.02, 2.70] },
  LivingPanel: { center: [1.55, 1.30, 4.35], rotationY: -Math.PI / 2 },
  AirPanel: { center: [1.55, 1.30, 1.00], rotationY: -Math.PI / 2 },
  PrimaryPanel: { center: [4.53, 1.30, 2.70] },
  StudyPanel: { center: [4.53, 1.30, -3.58] },
  BathPanel: { center: [5.60, 1.30, 2.50] },
  GaragePanel: { center: [11.26, 1.30, 3.90] },
}

const hinges: Record<string, HingeSpec> = {
  EntryPivot: { hinge: [.70, 0, -6.00] },
  FridgePivot: { hinge: [-.72, 0, -5.085] },
  WardrobeL: { hinge: [3.93, 0, 1.20], baseRotY: Math.PI, initialRotY: Math.PI },
  WardrobeR: { hinge: [3.93, 0, 2.00], baseRotY: Math.PI, initialRotY: Math.PI },
}

const origin = new THREE.Vector3()

function detach(primary: THREE.Object3D, obj: THREE.Object3D) {
  primary.updateMatrixWorld(true)
  obj.updateWorldMatrix(true, true)
  primary.attach(obj)
}

function centeredNode(primary: THREE.Object3D, legacy: THREE.Object3D, name: string, spec: CenterSpec) {
  const source = legacy.getObjectByName(name)
  if (!source) throw new Error('兼容模型缺少节点 ' + name)
  const box = new THREE.Box3().setFromObject(source)
  const center = box.getCenter(new THREE.Vector3())
  const target = new THREE.Vector3(...spec.center)
  const wrapper = new THREE.Group()
  wrapper.name = name
  wrapper.userData.compat = true
  wrapper.userData.baseX = spec.center[0]
  wrapper.position.copy(target)
  primary.add(wrapper)
  primary.updateMatrixWorld(true)
  wrapper.updateMatrixWorld(true)
  wrapper.attach(source)
  // Re-centre the source geometry on the wrapper origin.
  source.position.add(target.clone().sub(center))
  source.name = name + ' source'
  if (spec.rotationY) wrapper.rotation.y = spec.rotationY
  return wrapper
}

function hingeNode(primary: THREE.Object3D, legacy: THREE.Object3D, name: string, spec: HingeSpec) {
  const source = legacy.getObjectByName(name)
  if (!source) throw new Error('兼容模型缺少节点 ' + name)
  detach(primary, source)
  source.position.set(...spec.hinge)
  source.rotation.set(0, spec.initialRotY ?? 0, 0)
  source.userData.compat = true
  if (spec.baseRotY) source.userData.baseRotY = spec.baseRotY
  return source
}

function meshNode(primary: THREE.Object3D, legacy: THREE.Object3D, name: string, spec: CenterSpec) {
  const source = legacy.getObjectByName(name)
  if (!source) throw new Error('兼容模型缺少节点 ' + name)
  detach(primary, source)
  source.position.set(...spec.center)
  source.rotation.set(0, spec.rotationY ?? 0, 0)
  source.name = name
  source.userData.compat = true
  return source
}

function boundsOf(obj: THREE.Object3D) {
  obj.updateMatrixWorld(true)
  return new THREE.Box3().setFromObject(obj)
}

function reoriginCurtain(obj: THREE.Object3D, axis: 'x' | 'z', edge: 'min' | 'max') {
  obj.updateMatrixWorld(true)
  const box = boundsOf(obj)
  const pivot = edge === 'min' ? box.min[axis] : box.max[axis]
  obj.position[axis] = pivot
  for (const child of obj.children) child.position[axis] -= pivot
  obj.updateMatrixWorld(true)
}

function renameCurtain(primary: THREE.Object3D, from: string, to: string, axis: 'x' | 'z', edge: 'min' | 'max') {
  const group = primary.getObjectByName(from)
  if (!group) throw new Error('新模型缺少窗帘节点 ' + from)
  reoriginCurtain(group, axis, edge)
  group.name = to
  group.userData.compatCurtain = true
  return group
}

function makeLivingWindow(primary: THREE.Object3D) {
  const width = 5.10
  const height = 2.60
  const group = new THREE.Group()
  group.name = 'LivingWindow'
  group.position.set(-.60, 1.38, 6.00)
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0xb7d7d7, roughness: .24, metalness: 0, transparent: true, opacity: .23,
  })
  glassMaterial.name = 'glass'
  const trimMaterial = new THREE.MeshStandardMaterial({ color: 0x293933, roughness: .55 })
  trimMaterial.name = 'trim'
  const glass = new THREE.Mesh(new THREE.BoxGeometry(width, height - .08, .016), glassMaterial)
  glass.name = 'LivingWindow glass'
  glass.userData.name = 'LivingWindow glass'
  const trim = new THREE.Mesh(new THREE.BoxGeometry(width, .055, .06), trimMaterial)
  trim.name = 'LivingWindow trim'
  trim.userData.name = 'LivingWindow trim'
  trim.position.y = -height / 2 + .10
  group.add(glass, trim)
  primary.add(group)
  return group
}

export function installCompat(primary: THREE.Object3D, legacy: THREE.Object3D) {
  legacy.visible = false

  // New curtains already exist at the right walls; give them the old names and
  // put their scale origin at the side of each panel so opening/closing does
  // not pull them toward the world origin.
  renameCurtain(primary, 'LivingCurtainLeft', 'CurtainLeft', 'x', 'min')
  renameCurtain(primary, 'LivingCurtainRight', 'CurtainRight', 'x', 'max')
  renameCurtain(primary, 'Room11CurtainLeft', 'PrimaryCurtainLeft', 'x', 'min')
  renameCurtain(primary, 'Room11CurtainRight', 'PrimaryCurtainRight', 'x', 'max')
  renameCurtain(primary, 'Room8CurtainNorth', 'StudyCurtainLeft', 'z', 'min')
  renameCurtain(primary, 'Room8CurtainSouth', 'StudyCurtainRight', 'z', 'max')

  if (!primary.getObjectByName('LivingWindow')) makeLivingWindow(primary)

  // The 1.4.0 assistance event now belongs to the elder room.  Reuse the
  // model's existing bedside pull-cord station (elder room 1) as CallButton;
  // the former master-bathroom button is intentionally not imported.
  const elderCall = primary.getObjectByName('Room4ElderCall')
  if (!elderCall) throw new Error('新模型缺少老人房1求助按钮')
  elderCall.name = 'CallButton'
  elderCall.userData.compat = true

  // Adopt the child fixtures before any parent lamp group that contains them.
  const fixtureNames = ['LivingScreen', 'StudyScreen',
    'LivingDiffuser', 'PrimaryDiffuser', 'StudyDiffuser']
  for (const name of fixtureNames) meshNode(primary, legacy, name, centered[name])
  for (const [name, spec] of Object.entries(centered)) {
    if (!fixtureNames.includes(name)) centeredNode(primary, legacy, name, spec)
  }
  for (const [name, spec] of Object.entries(hinges)) hingeNode(primary, legacy, name, spec)

  // Keep the roof-mounted PV array under the roof group so plan/cutaway views
  // hide it together with the roof.
  const roof = primary.getObjectByName('Roof')
  const solar = primary.getObjectByName('SolarArray')
  if (roof && solar) roof.attach(solar)

  return primary
}
