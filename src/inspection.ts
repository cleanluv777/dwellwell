import {
  acUnits, airflowDoors, devices, roomWindows, type AcId, type AirflowDoorId,
  type ElderWindowId, type WindowId,
} from './simulation'

export type Inspectable = {
  id: string
  name: string
  kind: string
  room?: string
  nodes?: string[]
  device?: boolean
  window?: WindowId
  ac?: AcId
  security?: boolean
  life?: boolean
  door?: AirflowDoorId
}

const entries: Inspectable[] = devices.map(device => ({
  id: device.id,
  name: device.name,
  kind: device.kind,
  room: device.room ?? undefined,
  nodes: [device.node],
  device: true,
  window: device.id === 'window' ? 'living' : undefined,
}))

const windowNodes: Record<Exclude<WindowId, 'living'>, string> = {
  kitchen: 'KitchenWindowSashes',
  primary: 'PrimaryWindowSashes',
  study: 'StudyWindowSashes',
  room4: 'Room4ElderWindow',
  room1: 'Room1ElderWindow',
  room2: 'BathWindowAwning004',
  room3: 'BathWindowAwning003',
  room7: 'BathWindowAwning001',
  bath: 'BathWindowAwning002',
}
for (const [id, node] of Object.entries(windowNodes) as [Exclude<WindowId, 'living'>, string][]) {
  entries.push({
    id: 'window:' + id,
    name: roomWindows[id].label,
    kind: id === 'room4' || id === 'room1' ? '内开内倒窗' : '可开启窗',
    room: roomWindows[id].room,
    nodes: [node],
    window: id,
  })
}

const doorNodes: Record<AirflowDoorId, string> = {
  room4_dining: 'DoorPivot000',
  room1_living: 'DoorPivot001',
  study_dining: 'DoorPivot002',
  primary_dining: 'DoorPivot003',
  child_bath: 'DoorPivot004',
  primary_bath: 'DoorPivot005',
  oldbath_dining: 'SlidingPivot000',
  room4_bath: 'SlidingPivot001',
  room1_bath: 'SlidingPivot002',
  entry: 'EntryPivot',
  garage: 'GarageDoor',
}
for (const [id, node] of Object.entries(doorNodes) as [AirflowDoorId, string][]) {
  const door = airflowDoors[id]
  entries.push({
    id: 'door:' + id,
    name: door.label + '门',
    kind: id === 'primary_bath' ? '平开门' : id === 'garage' ? '车库门' : id === 'entry' ? '入户门' : '滑动门',
    room: door.rooms[0] && door.rooms[0] !== 'outside' ? door.rooms[0] : undefined,
    nodes: [node],
    door: id,
  })
}

const acNodes: Partial<Record<AcId, string>> = {
  room4: 'Room4AC',
  room1: 'Room1AC',
  study: 'StudyAC',
  kitchen: 'KitchenAC',
}
for (const [id, unit] of Object.entries(acUnits) as [AcId, { label: string; power: number }][]) {
  entries.push({
    id: 'ac:' + id,
    name: unit.label,
    kind: '空调',
    room: id,
    nodes: acNodes[id] ? [acNodes[id]!] : undefined,
    ac: id,
  })
}

const smart: Inspectable[] = [
  { id: 'security', name: '客厅安全中控 / 生活面板', kind: '面板', room: 'living', nodes: ['LivingPanel'], security: true },
  { id: 'smart:primary-light', name: '主卧主灯', kind: '灯具', room: 'primary', nodes: ['PrimaryCeilingLight'] },
  { id: 'smart:study-light', name: '儿童房主灯', kind: '灯具', room: 'study', nodes: ['StudyCeilingLight'] },
  { id: 'smart:primary-curtain', name: '主卧窗帘', kind: '窗帘', room: 'primary', nodes: ['PrimaryCurtainLeft', 'PrimaryCurtainRight'] },
  { id: 'smart:study-curtain', name: '儿童房窗帘', kind: '窗帘', room: 'study', nodes: ['StudyCurtainLeft', 'StudyCurtainRight'] },
  { id: 'smart:living-screen', name: '客厅屏幕', kind: '屏幕', room: 'living', nodes: ['LivingScreen'] },
  { id: 'smart:primary-screen', name: '主卧投影幕布', kind: '屏幕', room: 'primary', nodes: ['PrimaryScreen'] },
  { id: 'smart:service-sensor-light', name: '储物间感应灯', kind: '感应灯', room: 'service', nodes: ['ServiceCeilingLight'] },
  { id: 'smart:kitchen-sensor-light', name: '厨房感应灯', kind: '感应灯', room: 'kitchen', nodes: ['KitchenCeilingLight'] },
  { id: 'smart:oldbath-sensor-light', name: '老人浴室感应灯', kind: '感应灯', room: 'oldbath', nodes: ['OldBathCeilingLight'] },
  { id: 'smart:air-panel', name: '客厅空调与净化面板', kind: '面板', room: 'living', nodes: ['AirPanel'] },
  { id: 'smart:primary-panel', name: '主卧面板', kind: '面板', room: 'primary', nodes: ['PrimaryPanel'] },
  { id: 'smart:study-panel', name: '儿童房面板', kind: '面板', room: 'study', nodes: ['StudyPanel'] },
  { id: 'smart:bath-panel', name: '主卫面板', kind: '面板', room: 'bath', nodes: ['BathPanel'] },
]
entries.push(...smart)

const lives: Inspectable[] = [
  { id: 'life:sofa', name: '沙发', kind: '家具', room: 'living', nodes: ['Long_sofa_cushion', 'Long_sofa_cushion001', 'Long_sofa_cushion002'], life: true },
  { id: 'life:north-chair', name: '北侧阅读椅', kind: '家具', room: 'living', nodes: ['North_armchair_cushion'], life: true },
  { id: 'life:south-chair', name: '南侧阅读椅', kind: '家具', room: 'living', nodes: ['South_armchair_cushion'], life: true },
  { id: 'life:primary-bed', name: '主卧大床', kind: '家具', room: 'primary', nodes: ['Room11_mattress'], life: true },
  { id: 'life:child-bed', name: '儿童房单人床', kind: '家具', room: 'study', nodes: ['Room8_mattress'], life: true },
  { id: 'life:elder1-bed', name: '老人房1大床', kind: '家具', room: 'room4', nodes: ['Room1Elder_mattress001'], life: true },
  { id: 'life:elder2-bed', name: '老人房2大床', kind: '家具', room: 'room1', nodes: ['Room1Elder_mattress'], life: true },
  { id: 'life:dining-table', name: '餐桌', kind: '家具', room: 'dining', nodes: ['DiningTable'], life: true },
  { id: 'life:primary-bedlamp', name: '主卧床头灯', kind: '灯具', room: 'primary', nodes: ['PrimaryBedLamp'], life: true },
  { id: 'life:child-bedlamp', name: '儿童房床头灯', kind: '灯具', room: 'study', nodes: ['ChildBedLamp'], life: true },
  { id: 'life:book', name: '餐桌上的书', kind: '物件', room: 'dining', nodes: ['TableBook'], life: true },
  { id: 'life:wardrobe', name: '衣帽间衣柜', kind: '家具', room: 'primary', nodes: ['WardrobeL'], life: true },
  { id: 'life:desk', name: '儿童房书桌 / 笔记本电脑', kind: '家具', room: 'study', nodes: ['Laptop_keyboard'], life: true },
  { id: 'life:fridge', name: '冰箱', kind: '家电', room: 'kitchen', nodes: ['FridgePivot'], life: true },
  { id: 'life:sink', name: '厨房水槽', kind: '厨房设备', room: 'kitchen', nodes: ['Kitchen_sink_rim'], life: true },
  { id: 'life:stove', name: '灶台', kind: '厨房设备', room: 'kitchen', nodes: ['Kitchen_hob_glass'], life: true },
  { id: 'life:hood', name: '厨房油烟机', kind: '厨房设备', room: 'kitchen', nodes: ['Kitchen_jp_hood_canopy', 'Kitchen_jp_hood_front', 'Kitchen_jp_hood_chimney', 'Kitchen_jp_hood_filter'], life: true },
  { id: 'life:basin', name: '主卧卫生间洗手台', kind: '卫浴', room: 'bath', nodes: ['MasterBath_ceramic_basin'], life: true },
  { id: 'life:master-shower', name: '主卧淋浴', kind: '卫浴', room: 'bath', nodes: ['MasterBath_shower_head'], life: true },
  { id: 'life:oldbath-shower', name: '老人浴室淋浴', kind: '卫浴', room: 'oldbath', nodes: ['OldBathAgingShower'], life: true },
  { id: 'life:front-bed', name: '前院花坛', kind: '种植', room: 'yard', nodes: ['Front_flower_bed'], life: true },
  { id: 'life:west-bed', name: '西侧花坛', kind: '种植', room: 'yard', nodes: ['West_garden_bed'], life: true },
  { id: 'life:pool', name: '泳池', kind: '室外设施', room: 'yard', nodes: ['PoolWater'], life: true },
  { id: 'life:lounger', name: '池畔躺椅', kind: '家具', room: 'yard', nodes: ['Lounger_cushion001'], life: true },
  { id: 'life:car', name: '车辆', kind: '车库物件', room: 'garage', nodes: ['Car_lower_body'], life: true },
  { id: 'life:garage-panel', name: '车库内控制面板', kind: '面板', room: 'garage', nodes: ['GaragePanel'], life: true },
]
entries.push(...lives)

const catalog = new Map(entries.map(entry => [entry.id, entry]))
const generic = new Map<string, Inspectable>()

export function inspectable(id: string | null) {
  return id ? catalog.get(id) ?? generic.get(id) : undefined
}

export function registerGeneric(entry: Inspectable) {
  generic.set(entry.id, entry)
}

export function inspectables() {
  return [...catalog.values()]
}

export function readableName(name: string) {
  return name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim()
}
