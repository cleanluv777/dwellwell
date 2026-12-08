import './style.css'
import { HouseScene, views } from './scene'
import { alerts, devices, formatTime, home, incidents, initialState, irrigationRate, layers, modes, power, rooms, runoff,
  sensorIncidents, smartRooms, tankCapacity, weather, type HomeMode, type Incident, type Layer, type Mode,
  type SmartRoom, type Weather } from './simulation'

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const panel = element('panel')
const nav = element('mode-nav')
const viewMenu = element<HTMLSelectElement>('view-select')
const layerMenu = element<HTMLSelectElement>('layer')
const cutaway = element<HTMLButtonElement>('section')
const walkButton = document.querySelector<HTMLButtonElement>('[data-view="walk"]')!
const overlay = element('loading')
const legend = element('legend')
const modeViews: Record<Mode, string> = { overview: 'overview', safety: 'bath', comfort: 'living', green: 'roof', smart: 'living' }
const viewInstructions = {
  orbit: '拖动旋转 · 滚轮缩放 · 点击设备查看详情',
  walk: 'WASD 或方向键移动 · 拖动调整朝向',
}
const layerOptions = Object.entries(layers).map(([key, layer]) => '<option value="' + key + '">' + layer.name + '</option>').join('')
let state = initialState()
let currentView = 'overview'
let scene: HouseScene

nav.innerHTML = Object.entries(modes).map(([id, mode]) =>
  '<button type="button" data-mode="' + id + '" aria-pressed="false"><span aria-hidden="true">' + mode.glyph + '</span>' + mode.name + '</button>',
).join('')
viewMenu.innerHTML = Object.entries(views).map(([id, view]) => '<option value="' + id + '">' + view.title + '</option>').join('')
layerMenu.innerHTML = layerOptions

const optionButtons = (kind: string, choices: [string, string][]) =>
  '<div class="segmented">' + choices.map(([id, title]) =>
    '<button type="button" data-' + kind + '="' + id + '" aria-pressed="false">' + title + '</button>').join('') + '</div>'

const weatherChoices = Object.entries(weather).map(([id, choice]): [string, string] => [id, choice.label])

const controls = {
  overview: () => `
    <section class="panel-section">
      <h2>预设视点</h2>
      <div class="view-cards">
        <button type="button" data-camera="plan"><span>▧</span> 户型俯视 <b>↗</b></button>
        <button type="button" data-camera="living"><span>▱</span> 客厅 <b>↗</b></button>
        <button type="button" data-camera="primary"><span>▤</span> 主卧 <b>↗</b></button>
        <button type="button" data-camera="study"><span>▤</span> 次卧 <b>↗</b></button>
        <button type="button" data-camera="kitchen"><span>▥</span> 厨房 <b>↗</b></button>
        <button type="button" data-camera="garden"><span>♧</span> 花园 <b>↗</b></button>
        <button type="button" data-camera="pool"><span>≈</span> 泳池 <b>↗</b></button>
        <button type="button" data-camera="garage"><span>▣</span> 车库 <b>↗</b></button>
      </div>
    </section>
    <section class="panel-section layers-section">
      <h2>环境与活动</h2>
      <p>打开数据图层查看各房间的模拟环境和住户的活动分布。</p>
      <label for="panel-layer" class="sr-only">环境与活动图层</label>
      <select id="panel-layer">${layerOptions}</select>
      <div id="room-values"></div>
    </section>`,
  safety: () => {
    const event = incidents[state.incident]
    return `
      <section class="panel-section">
        <h2>选择安全事件</h2>
        ${optionButtons('incident', Object.entries(incidents).map(([id, item]) => [id, item.label]))}
      </section>
      <section class="panel-section">
        <div class="section-label"><h2>${event.name}</h2><strong id="alert-state" class="state-tag" aria-live="polite"></strong></div>
        <p>点击三维场景内的感应设备，或用下方按钮模拟事件。</p>
        <button id="trigger-alert" type="button" class="primary-button">${event.trigger}</button>
        <div class="action-row">
          <button id="confirm-alert" type="button">${event.action}</button>
          <button id="clear-alert" type="button">${event.finish}</button>
        </div>
      </section>
      <section class="panel-section">
        <h2>处置进度</h2>
        <ol id="alert-steps" class="event-list">${event.steps.map(step => `<li data-alert-step>${step}</li>`).join('')}</ol>
      </section>`
  },
  comfort: () => `
    <section class="panel-section">
      <div class="section-label"><h2><label for="time-control">模拟时间</label></h2><output id="time-value" for="time-control"></output></div>
      <input id="time-control" type="range" min="6" max="18" step="0.1" value="${state.time}">
      <div class="range-labels"><span>06:00</span><span>12:00</span><span>18:00</span></div>
      ${optionButtons('sun', [['8', '早晨'], ['12', '正午'], ['16', '傍晚']])}
    </section>
    <section class="panel-section">
      <h2>室外天气</h2>
      ${optionButtons('weather', weatherChoices)}
      <p class="weather-note" id="weather-note"></p>
      <div class="view-cards">
        <button type="button" data-camera="living">客厅窗边 <b>↗</b></button>
        <button type="button" data-camera="pool">泳池雨景 <b>↗</b></button>
      </div>
    </section>`,
  green: () => `
    <section class="panel-section generation-controls">
      <div class="section-label"><h2><label for="time-control">模拟时间</label></h2><output id="time-value" for="time-control"></output></div>
      <input id="time-control" type="range" min="6" max="18" step="0.1" value="${state.time}">
      <h2>天气</h2>
      ${optionButtons('weather', weatherChoices)}
      <div class="section-label load-label"><h2><label for="power-load">家庭负载</label></h2><output id="load-value" for="power-load"></output></div>
      <input id="power-load" type="range" min="0.5" max="7" step="0.1" value="${state.load}">
    </section>
    <section class="panel-section power-panel">
      <h2>当前功率</h2>
      <div class="metric-grid">
        <div><small>光伏发电</small><b id="solar-value"></b></div>
        <div><small>电网补电</small><b id="grid-value"></b></div>
        <div><small>家庭用电</small><b id="usage-value"></b></div>
        <div><small>富余功率</small><b id="surplus-value"></b></div>
      </div>
      <div class="lines-legend"><span><i></i> 光伏供电</span><span><i></i> 电网补电</span></div>
      <details><summary>晴天与阴天对比</summary><p id="weather-comparison"></p></details>
    </section>
    <section class="panel-section water-panel">
      <div class="section-label"><h2>雨水回收</h2><button type="button" data-camera="harvest">查看储水罐 ↗</button></div>
      <div id="rain-controls" hidden>
        <div class="section-label"><h2><label for="rain-intensity">雨强</label></h2><output id="rain-value" for="rain-intensity"></output></div>
        <input id="rain-intensity" type="range" min="5" max="32" step="1" value="${state.rainfall}">
      </div>
      <dl class="readings">
        <div><dt>屋面入罐流量</dt><dd id="collect-value"></dd></div>
        <div><dt>储水量</dt><dd id="tank-value"></dd></div>
      </dl>
      <progress id="tank-level" max="${tankCapacity}" value="120" aria-label="储水罐水位"></progress>
      <button id="irrigation" type="button" class="wide-secondary" aria-pressed="false">用雨水浇灌花园</button>
      <p id="irrigation-note" class="weather-note"></p>
    </section>`,
  smart: () => `
    <section class="panel-section">
      <h2>选择房间</h2>
      ${optionButtons('room', Object.entries(smartRooms).map(([id, room]) => [id, room.label]))}
    </section>
    <section class="panel-section">
      <h2>房间模式</h2>
      ${optionButtons('home', Object.entries(home).map(([key, value]) => [key, value.label]))}
    </section>
    <section class="panel-section">
      <h2 id="smart-device-title">房间设备</h2>
      <dl class="readings">
        <div><dt>主灯亮度</dt><dd id="light-value"></dd></div>
        <div><dt>主灯色温</dt><dd id="kelvin-value"></dd></div>
        <div><dt>窗帘开度</dt><dd id="curtain-value"></dd></div>
        <div><dt>屏幕</dt><dd id="screen-value"></dd></div>
      </dl>
    </section>
    <section class="panel-section">
      <h2>各房间当前模式</h2>
      <dl id="room-modes" class="readings"></dl>
    </section>`,

}

function renderPanel() {
  const mode = modes[state.mode]
  panel.style.setProperty('--mode-color', mode.color)
  panel.innerHTML = `
    <div class="panel-head">
      <span class="mode-glyph" aria-hidden="true">${mode.glyph}</span>
      <div><span class="section-kicker">${mode.name}</span><h1>${mode.title}</h1></div>
      <p>${mode.description}</p>
    </div>
    ${controls[state.mode]()}
    <section id="device-detail" class="panel-section device-detail" hidden></section>`
}

function readout(id: string, value: string) {
  const node = document.getElementById(id)
  if (node) node.textContent = value
}

function pressed(attribute: string, current: string) {
  document.querySelectorAll<HTMLButtonElement>('button[data-' + attribute + ']').forEach(button => {
    button.setAttribute('aria-pressed', String(button.getAttribute('data-' + attribute) === current))
  })
}

function showLayers() {
  const definition = layers[state.layer]
  layerMenu.value = state.layer
  const mirror = element<HTMLSelectElement>('panel-layer')
  if (mirror) mirror.value = state.layer
  legend.hidden = state.layer === 'none'
  if (!legend.hidden) {
    legend.innerHTML = '<b>' + definition.name + ' · 模拟</b><div class="color-ramp"></div><div class="range-labels"><span>'
      + definition.min + ' ' + definition.unit + '</span><span>' + definition.max + ' ' + definition.unit + '</span></div>'
  }
  const roomValues = element('room-values')
  if (!roomValues) return
  if (state.layer === 'none' || state.layer === 'activity') {
    roomValues.innerHTML = state.layer === 'activity' ? '<p>颜色表示模拟住户在各区域累计停留的时间。</p>' : ''
    return
  }
  const offset = scene.environmentShift(state.layer)
  roomValues.innerHTML = '<dl class="readings room-readings">' + rooms.map(room => {
    const value = room.environment[definition.index] + offset
    return '<div><dt>' + room.name + '</dt><dd>' + value.toFixed(state.layer === 'temperature' ? 1 : 0) + ' ' + definition.unit + '</dd></div>'
  }).join('') + '</dl>'
}

function showDevice() {
  const section = element('device-detail')
  const device = devices.find(device => device.id === state.selected)
  section.hidden = !device
  if (!device) return
  const incident = sensorIncidents[device.id]
  const outdoor: Record<string, string> = { pv: '屋顶', tank: '西侧花园', pool: '泳池入口', garage: '车库' }
  const location = rooms.find(room => room.id === device.room)?.name ?? outdoor[device.id]
  const living = home[state.mode === 'comfort' ? 'home' : state.roomModes.living]
  const statuses: Record<string, string> = {
    call: incident === state.incident ? alerts[state.alert] : '正常',
    alarm: state.incident === 'assistance' && ['pending', 'confirmed'].includes(state.alert) ? '报警中' : '待机',
    window: formatTime(state.time) + ' · ' + weather[state.weather].label,
    curtain: living.curtain + '% 开度',
    lamp: (state.mode === 'comfort' ? 0 : living.brightness) + '% 亮度',
    pv: power(state.time, state.weather, state.load).solar.toFixed(2) + ' kW',
    inverter: '在线', meter: '在线',
    tank: Math.round(scene.waterStored()) + ' L',
  }
  if (incident) statuses[device.id] = incident === state.incident ? alerts[state.alert] : '正常'
  section.innerHTML = '<h2>' + device.name + '</h2><p>' + location + ' · ' + device.kind + '</p><strong>' + (statuses[device.id] ?? '在线') + '</strong>'
}

function sync() {
  scene.apply(state)
  panel.dataset.rain = String(state.mode === 'green' && state.weather === 'rain')
  pressed('mode', state.mode)
  pressed('sun', String(state.time))
  pressed('weather', state.weather)
  pressed('incident', state.incident)
  pressed('room', state.smartRoom)
  pressed('home', state.roomModes[state.smartRoom])
  cutaway.setAttribute('aria-pressed', String(state.cutaway))
  walkButton.setAttribute('aria-pressed', String(currentView === 'walk'))
  viewMenu.value = currentView === 'walk' ? 'entry' : currentView
  element('view-title').textContent = currentView === 'walk' ? '室内漫游' : views[currentView].title
  element('view-hint').textContent = viewInstructions[currentView === 'walk' ? 'walk' : 'orbit']
  readout('time-value', formatTime(state.time))
  readout('load-value', state.load.toFixed(1) + ' kW')
  readout('weather-note', state.weather === 'rain'
    ? '窗外降雨，室内直射光减弱。切到泳池可以看水面雨纹。'
    : '对照三个时段，观察窗框阴影和地板上的受光范围。')
  const timeControl = element<HTMLInputElement>('time-control')
  if (timeControl) timeControl.valueAsNumber = state.time
  if (state.mode === 'green') {
    const result = power(state.time, state.weather, state.load)
    readout('solar-value', result.solar.toFixed(2) + ' kW')
    readout('grid-value', result.grid.toFixed(2) + ' kW')
    readout('usage-value', result.load.toFixed(2) + ' kW')
    readout('surplus-value', result.surplus.toFixed(2) + ' kW')
    readout('weather-comparison', '同一时刻，晴天 ' + power(state.time, 'sunny', state.load).solar.toFixed(2)
      + ' kW，阴天 ' + power(state.time, 'overcast', state.load).solar.toFixed(2) + ' kW。')
    element('rain-controls').hidden = state.weather !== 'rain'
    readout('rain-value', state.rainfall + ' mm/h')
    readout('collect-value', runoff(state).toFixed(1) + ' L/min')
    syncWater()
  }
  if (state.mode === 'smart') {
    const settings = home[state.roomModes[state.smartRoom]]
    readout('smart-device-title', smartRooms[state.smartRoom].label + '设备')
    readout('screen-value', settings.screen ? '播放中' : '已关闭')
    element('room-modes').innerHTML = Object.entries(smartRooms).map(([id, room]) =>
      '<div><dt>' + room.label + '</dt><dd data-room-mode="' + id + '">'
        + home[state.roomModes[id as SmartRoom]].label + '</dd></div>').join('')
    readout('light-value', settings.brightness + '%')
    readout('kelvin-value', settings.brightness ? settings.kelvin + ' K' : '灯已关闭')
    readout('curtain-value', settings.curtain + '%')
  }
  if (state.mode === 'safety') {
    readout('alert-state', alerts[state.alert])
    element('alert-state').dataset.status = state.alert
    element<HTMLButtonElement>('trigger-alert').disabled = state.alert === 'pending' || state.alert === 'confirmed'
    element<HTMLButtonElement>('confirm-alert').disabled = state.alert !== 'pending'
    element<HTMLButtonElement>('clear-alert').disabled = state.alert !== 'confirmed'
    const step = ['ready', 'pending', 'confirmed', 'cleared'].indexOf(state.alert)
    panel.querySelectorAll('li[data-alert-step]').forEach((item, index) => item.classList.toggle('done', index < step))
  }
  showLayers()
  showDevice()
}

function syncWater() {
  if (state.mode !== 'green') return
  const level = scene.waterStored()
  const gauge = element<HTMLProgressElement>('tank-level')
  gauge.value = level
  readout('tank-value', Math.floor(level) + ' / ' + tankCapacity + ' L')
  if (!level) state.irrigating = false
  const irrigation = element<HTMLButtonElement>('irrigation')
  irrigation.setAttribute('aria-pressed', String(state.irrigating))
  irrigation.disabled = level === 0
  irrigation.textContent = state.irrigating ? '停止花园灌溉' : '用雨水浇灌花园'
  readout('irrigation-note', state.irrigating ? '花园灌溉 ' + irrigationRate + ' L/min' : '水位按 120 倍演示速率变化。')
}

function changeMode(mode: Mode, preserve = true) {
  const before = state
  state = initialState(mode)
  if (preserve) {
    state.roomModes = before.roomModes
    state.smartRoom = before.smartRoom
    if (['comfort', 'green'].includes(before.mode) && ['comfort', 'green'].includes(mode)) {
      state.time = before.time
      state.weather = before.weather
      state.rainfall = before.rainfall
    }
  } else if (mode === 'green') scene.resetWater()
  if (!preserve && mode !== 'smart') state.roomModes = before.roomModes
  let target = mode === 'smart' ? state.smartRoom : modeViews[mode]
  if (mode === 'safety' && !preserve) {
    state.incident = before.incident
    state.cutaway = incidents[state.incident].interior
    target = incidents[state.incident].view
  }
  if (mode === 'green' && state.weather === 'rain') target = 'harvest'
  renderPanel()
  setView(target)
}

function setView(view: string) {
  currentView = view
  if (view === 'plan') state.cutaway = true
  if (['roof', 'garden', 'harvest', 'garage', 'pool'].includes(view)) {
    state.cutaway = false
    state.layer = 'none'
  }
  scene.go(view)
  sync()
}

function selectIncident(incident: Incident) {
  if (state.incident !== incident) {
    state.incident = incident
    state.alert = 'ready'
    state.selected = null
  }
  state.cutaway = incidents[incident].interior
  state.layer = 'none'
  renderPanel()
  setView(incidents[incident].view)
}

function pickDevice(id: string) {
  const incident = sensorIncidents[id]
  if (incident) {
    if (state.mode !== 'safety') changeMode('safety')
    selectIncident(incident)
    triggerAlert()
    return
  }
  state.selected = id
  sync()
}

function triggerAlert() {
  if (state.alert === 'pending' || state.alert === 'confirmed') return
  state.alert = 'pending'
  const event = incidents[state.incident]
  state.selected = event.sensor
  state.cutaway = event.interior
  state.layer = 'none'
  setView(event.view)
}

function setLayer(layer: Layer) {
  state.layer = layer
  if (layer !== 'none') {
    state.cutaway = true
    if (currentView !== 'overview' && currentView !== 'plan') {
      setView('plan')
      return
    }
  }
  sync()
}

function events() {
  nav.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]')
    if (button) changeMode(button.dataset.mode as Mode)
  })
  element('reset').addEventListener('click', () => changeMode(state.mode, false))
  cutaway.addEventListener('click', () => {
    state.cutaway = !state.cutaway
    if (!state.cutaway) state.layer = 'none'
    sync()
  })
  walkButton.addEventListener('click', () => setView(currentView === 'walk' ? 'overview' : 'walk'))
  viewMenu.addEventListener('change', () => setView(viewMenu.value))
  layerMenu.addEventListener('change', () => setLayer(layerMenu.value as Layer))
  panel.addEventListener('input', event => {
    const input = event.target as HTMLInputElement
    if (input.id === 'time-control') state.time = input.valueAsNumber
    else if (input.id === 'power-load') state.load = input.valueAsNumber
    else if (input.id === 'rain-intensity') state.rainfall = input.valueAsNumber
    else return
    sync()
  })
  panel.addEventListener('change', event => {
    const select = event.target as HTMLSelectElement
    if (select.id === 'panel-layer') setLayer(select.value as Layer)
  })
  panel.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!button) return
    if (button.dataset.camera) return setView(button.dataset.camera)
    if (button.dataset.incident) return selectIncident(button.dataset.incident as Incident)
    if (button.dataset.room) {
      state.smartRoom = button.dataset.room as SmartRoom
      state.cutaway = false
      state.layer = 'none'
      return setView(state.smartRoom)
    }
    if (button.id === 'irrigation') {
      state.irrigating = !state.irrigating
      if (state.irrigating) return setView('harvest')
    }
    if (button.id === 'trigger-alert') return triggerAlert()
    if (button.id === 'confirm-alert' && state.alert === 'pending') state.alert = 'confirmed'
    if (button.id === 'clear-alert' && state.alert === 'confirmed') state.alert = 'cleared'
    if (button.dataset.sun) state.time = Number(button.dataset.sun)
    if (button.dataset.weather) {
      state.weather = button.dataset.weather as Weather
      if (state.weather === 'rain' && state.mode === 'green') return setView('harvest')
    }
    if (button.dataset.home) state.roomModes[state.smartRoom] = button.dataset.home as HomeMode
    sync()
  })
}

async function start() {
  renderPanel()
  try {
    scene = new HouseScene(element('scene'), element('room-labels'), {
      pick: pickDevice,
      fps: value => {
        readout('fps', value + ' FPS')
        syncWater()
      },
    })
    await scene.load()
    sync()
    events()
    overlay.hidden = true
    document.documentElement.dataset.ready = 'true'
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    overlay.innerHTML = '<div><strong>场景载入失败</strong><p>请确认通过本地启动器运行，并使用支持 WebGL 2 的浏览器。</p></div>'
    console.error(error)
    overlay.title = message
  }
}

void start()
