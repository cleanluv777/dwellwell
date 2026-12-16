import './style.css'
import { LayerPanel } from './layerPanel'
import { HouseScene, views } from './scene'
import { alerts, devices, formatTime, home, incidents, initialState, irrigationRate, layers, modes, power, rooms, runoff,
  energy, applyPreset, presets, setRoomMode, alarmAction, activeAlert, ratedPower, collectionArea, collectionEfficiency, sunlight, type Preset,
  sensorIncidents, smartRooms, tankCapacity, weather, type HomeMode, type Incident, type Layer, type Mode,
  type SmartRoom, type Weather } from './simulation'

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const panel = element('content')
const nav = element('mode-nav')
const viewMenu = element<HTMLSelectElement>('view-select')
const layerMenu = element<HTMLSelectElement>('layer')
const cutaway = element<HTMLButtonElement>('section')
const walkButton = document.querySelector<HTMLButtonElement>('[data-view="walk"]')!
const overlay = element('loading')
let analysis: LayerPanel
const modeViews: Record<Mode, string> = { overview: 'overview', safety: 'bath', comfort: 'living', green: 'roof', smart: 'living' }
const viewInstructions = {
  orbit: '拖动旋转 · 滚轮缩放 · 点击设备查看详情',
  ready: '点击画面锁定鼠标',
  pending: '正在请求鼠标锁定 · Esc 暂停',
  locked: 'WASD 移动 · Shift 加速 · 鼠标转向 · Esc 释放鼠标',
  paused: '点击画面继续漫游',
  fallback: 'WASD 移动 · Shift 加速 · 拖动转向 · Esc 暂停',
  touch: '滑动转向 · 轻点选取',
}
const layerOptions = Object.entries(layers).map(([key, layer]) => '<option value="' + key + '">' + layer.name + '</option>').join('')
const state = initialState()
let currentView = 'overview'
let scene: HouseScene

nav.innerHTML = Object.entries(modes).map(([id, mode]) =>
  '<button type="button" data-mode="' + id + '" aria-pressed="false"><span aria-hidden="true">' + mode.glyph + '</span>' + mode.name + '</button>',
).join('')
// 漫游使用独立占位项，选择入户视点时也能触发视点切换。
viewMenu.innerHTML = '<option value="device" disabled hidden>设备特写</option><option value="walk" disabled hidden>切换视点</option>' +
  Object.entries(views).map(([id, view]) => '<option value="' + id + '">' + view.title + '</option>').join('')
layerMenu.innerHTML = layerOptions

const optionButtons = (kind: string, choices: [string, string][]) =>
  '<div class="segmented">' + choices.map(([id, title]) =>
    '<button type="button" data-' + kind + '="' + id + '" aria-pressed="false">' + title + '</button>').join('') + '</div>'

const weatherChoices = Object.entries(weather).map(([id, choice]): [string, string] => [id, choice.label])

const quickLabels: Record<string, string> = {
  overview: '室外总览', plan: '户型俯视', living: '客厅', window: '南窗', primary: '主卧', study: '次卧',
  bath: '卫生间', kitchen: '厨房', garage: '车库', garden: '花园', pool: '泳池', roof: '屋顶', harvest: '储水罐',
}
element('shortcuts').innerHTML = `
  <h2>视点</h2>
  <div class="quick-grid">${Object.entries(quickLabels).map(([id, title]) =>
    `<button data-camera="${id}">${title}</button>`).join('')}</div>
  <h2>环境与活动</h2>
  <div class="quick-list">${Object.entries(layers).map(([id, layer]) =>
    `<button data-layer="${id}">${layer.name}</button>`).join('')}</div>
  <h2>漫游与演示</h2>
  <button id="quick-walk" data-camera="walk">室内漫游</button>
  <details class="keys"><summary>键盘操作</summary>
  <p>点击画面锁定鼠标<br>移动鼠标转向<br>WASD / 方向键移动<br>按住 Shift 加速<br>Esc 暂停漫游<br>再点画面恢复控制<br>R 回到总览 · F 聚焦<br>H 净屏 · 空格暂停演示</p></details>`

const controls = {
  overview: () => `
    <section class="panel-section">
      <h2>住宅档案</h2>
      <div class="metric-grid profile">
        <div><small>主楼基底</small><b>${(13.32 * 8.28).toFixed(1)} m²</b></div>
        <div><small>场地面积</small><b>${(23.55 * 16.71).toFixed(1)} m²</b></div>
        <div><small>室内分区</small><b>${rooms.length} 个</b></div>
        <div><small>可选设备与构件</small><b>${devices.length} 处</b></div>
      </div>
      <details><summary>南向双坡顶 · 两卧一厅 · 单车库</summary>
        <p>按模型平面尺寸估算，主楼基底不含车库。泳池水面约 ${(6.01 * 2.94).toFixed(1)} m²，两处花坛共约 ${(2.01 * 8.77 + 2.76 * 2.31).toFixed(1)} m²。屋顶光伏 ${ratedPower} kW，雨水罐 ${tankCapacity} L。</p>
      </details>
    </section>
    <section class="panel-section">
      <h2>设备定位</h2>
      <select id="device-list" aria-label="定位设备"><option value="">选择设备查看特写</option>
      ${devices.map(d => `<option value="${d.id}">${d.name}</option>`).join('')}</select>
    </section>
    <section class="panel-section layers-section">
      <h2>环境与活动</h2>

      <label for="panel-layer" class="sr-only">环境与活动图层</label>
      <select id="panel-layer">${layerOptions}</select>
      <p>选择图层后可调整天气与设备，或查看家庭成员的停留分布。</p>
    </section>`,
  safety: () => {
    const event = incidents[state.incident]
    return `
      <section class="panel-section">
        <p class="house-status"></p>
        <h2>选择安全事件</h2>
        ${optionButtons('incident', Object.entries(incidents).map(([id, item]) => [id, item.label]))}
      </section>
      <section class="panel-section">
        <div class="section-label"><h2>${event.name}</h2><strong id="alert-state" class="state-tag" aria-live="polite"></strong></div>
        <p>用下方按钮模拟事件，完成处置后可切换其他事件。</p>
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
      <button id="natural" class="wide-secondary">客厅采光测试 · 关灯开帘</button>
      <details><summary>日照计算原理</summary><p id="sun-math"></p></details>
      <div class="view-cards">
        <button type="button" data-camera="living">客厅窗边 <b>↗</b></button>
        <button type="button" data-camera="pool">泳池雨景 <b>↗</b></button>
      </div>
    </section>
    <section class="panel-section window-panel">
      <div class="section-label"><h2>客厅南窗</h2><strong id="window-state" class="state-tag">已关闭</strong></div>
      <p>打开窗后，空气从低处进入客厅、在室内回流后从高处排出。风线会随暂停键停止。</p>
      <div class="airflow-legend" id="airflow-legend"><span><i></i>进风</span><span><i></i>出风</span></div>
      <button id="window-toggle" type="button" class="wide-secondary" aria-pressed="false">打开客厅南窗</button>
      <dl class="readings">
        <div><dt>窗扇状态</dt><dd id="window-value"></dd></div>
        <div><dt>通风方式</dt><dd id="ventilation-value"></dd></div>
      </dl>
    </section>`,
  green: () => `
    <section class="panel-section generation-controls">
      <div class="section-label"><h2><label for="time-control">模拟时间</label></h2><output id="time-value" for="time-control"></output></div>
      <input id="time-control" type="range" min="6" max="18" step="0.1" value="${state.time}">
      <h2>天气</h2>
      ${optionButtons('weather', weatherChoices)}
      <div class="section-label load-label"><h2><label for="power-load">基础负载</label></h2><output id="load-value" for="power-load"></output></div>
      <input id="power-load" type="range" min="0.5" max="7" step="0.1" value="${state.baseLoad}">
    </section>
      <section class="panel-section power-panel">
      <h2>当前功率</h2>
      <div class="metric-grid">
        <div><small>光伏发电</small><b id="solar-value"></b></div>
        <div><small>电网补电</small><b id="grid-value"></b></div>
        <div><small>家庭用电</small><b id="usage-value"></b></div>
        <div><small>富余功率</small><b id="surplus-value"></b></div>
      </div>
      <details><summary>功率计算原理</summary><p id="power-math"></p></details>
      <div class="lines-legend"><span><i></i> 光伏供电</span><span><i></i> 电网补电</span><span><i></i> 余电上网</span></div>
      <div class="section-label compare-heading"><h2>晴天与阴天对比</h2><small>同一时刻 · 同一负载</small></div>
      <div class="weather-compare">
        <article class="weather-card" data-compare="sunny">
          <div class="weather-card-head"><span>晴天</span><small>× ${weather.sunny.factor.toFixed(2)}</small></div>
          <p class="weather-power"><b id="compare-sunny-solar">—</b><span>kW</span></p>
          <small class="weather-card-label">光伏发电</small>
          <div class="compare-meter" aria-hidden="true"><i id="compare-sunny-bar"></i></div>
          <dl><div><dt>电网补电</dt><dd id="compare-sunny-grid"></dd></div><div><dt>富余</dt><dd id="compare-sunny-surplus"></dd></div></dl>
        </article>
        <article class="weather-card" data-compare="overcast">
          <div class="weather-card-head"><span>阴天</span><small>× ${weather.overcast.factor.toFixed(2)}</small></div>
          <p class="weather-power"><b id="compare-overcast-solar">—</b><span>kW</span></p>
          <small class="weather-card-label">光伏发电</small>
          <div class="compare-meter" aria-hidden="true"><i id="compare-overcast-bar"></i></div>
          <dl><div><dt>电网补电</dt><dd id="compare-overcast-grid"></dd></div><div><dt>富余</dt><dd id="compare-overcast-surplus"></dd></div></dl>
        </article>
      </div>
      <p id="weather-comparison"></p>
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
      <details><summary>集水计算原理</summary><p id="water-math"></p></details>
      <progress id="tank-level" max="${tankCapacity}" value="120" aria-label="储水罐水位"></progress>
      <button id="irrigation" type="button" class="wide-secondary" aria-pressed="false">用雨水浇灌花园</button>
      <p id="irrigation-note" class="weather-note"></p>
    </section>`,
  smart: () => `
    <section class="panel-section">
      <div class="section-label"><h2>全屋场景</h2><strong id="preset-name" class="state-tag"></strong></div>
      ${optionButtons('preset', Object.entries(presets).map(([id, preset]) => [id, preset.label]))}
      <p class="house-status"></p>
      <button class="wide-secondary" data-camera="garage">查看车库门 ↗</button>
    </section>
    <section class="panel-section">
      <h2>选择房间</h2>
      ${optionButtons('room', Object.entries(smartRooms).map(([id, room]) => [id, room.label]))}
    </section>
    <section class="panel-section">
      <h2>房间模式</h2>
      ${optionButtons('home', Object.entries(home).filter(([key]) => key !== 'natural' && (key !== 'guests' || state.smartRoom === 'living'))
        .map(([key, value]) => [key, key === 'reading' && state.smartRoom === 'study' ? '学习' : value.label]))}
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
  const incidentTips = {
    smoke: '模拟厨房烟雾，观察关灶前后烟雾和用电的变化。',
    garage: '模拟车库门未关，切到智慧页选择离家，再回来验门。',
    pool: '模拟泳池越界，观察池边警戒线与感应器的变化。',
    assistance: '触发求助后，观察报警灯和房间高亮，再确认并解除。'
  }
  panel.style.setProperty('--mode-color', mode.color)
  panel.innerHTML = `
    <div class="panel-head">
      <span class="mode-glyph" aria-hidden="true">${mode.glyph}</span>
      <div><span class="section-kicker">${mode.name}</span><h1>${mode.title}</h1></div>
      <p>${state.mode === 'safety' ? incidentTips[state.incident] : mode.description}</p>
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
  layerMenu.value = state.layer
  const mirror = element<HTMLSelectElement>('panel-layer')
  if (mirror) mirror.value = state.layer
  analysis.update(currentView)
}

function showDevice() {
  const section = element('device-detail')
  const picker = element<HTMLSelectElement>('device-list')
  if (picker) picker.value = state.selected ?? ''
  const device = devices.find(device => device.id === state.selected)
  section.hidden = !device
  if (!device) return
  const incident = sensorIncidents[device.id]
  const outdoor: Record<string, string> = { pv: '屋顶', tank: '西侧花园', pool: '泳池入口', garage: '车库' }
  const location = rooms.find(room => room.id === device.room)?.name ?? outdoor[device.id]
  const living = home[state.roomModes.living]
  const result = energy(state)
  const statuses: Record<string, string> = {
    call: incident === state.incident ? alerts[state.alert] : '正常',
    alarm: state.incident === 'assistance' && ['pending', 'confirmed'].includes(state.alert) ? '报警中' : '待机',
    window: (state.windowOpen ? '已开启' : '已关闭') + ' · ' + formatTime(state.time) + ' · ' + weather[state.weather].label,
    curtain: living.curtain + '% 开度',
    lamp: living.brightness + '% 亮度',
    pv: result.solar.toFixed(2) + ' kW',
    inverter: result.solar.toFixed(2) + ' kW', meter: result.load.toFixed(2) + ' kW',
    tank: Math.round(scene.waterStored()) + ' L',
  }
  if (incident) statuses[device.id] = incident === state.incident ? alerts[state.alert] : '正常'
  if (device.id === 'garage' && !(state.incident === 'garage' && activeAlert(state))) statuses.garage = state.garageClosed ? '已关闭' : '开启'
  element('simulate').hidden = !incident || activeAlert(state) || (state.mode === 'safety' && incident === state.incident)
  if (incident) readout('simulate', incidents[incident].trigger)
  readout('badge-name', device.name)
  readout('badge-status', statuses[device.id] ?? '在线')
  section.innerHTML = '<h2>' + device.name + '</h2><p>' + location + ' · ' + device.kind + '</p><strong>' + (statuses[device.id] ?? '在线') + '</strong>'
}

function syncNavigation() {
  const input = scene.navigation
  element('view-hint').textContent = input === 'orbit' && state.layer !== 'none'
    ? '点击房间突出显示 · 再次点击取消' : viewInstructions[input]
  element('crosshair').hidden = input !== 'locked'
}

function sync() {
  scene.apply(state)
  panel.dataset.rain = String(state.mode === 'green' && state.weather === 'rain')
  pressed('mode', state.mode)
  pressed('camera', currentView)
  pressed('layer', state.layer)
  pressed('preset', state.preset ?? '')
  const result = energy(state)
  const sun = sunlight(state.time)
  element('live').innerHTML = `<span>${formatTime(state.time)} · ${weather[state.weather].label}</span><b>用电 ${result.load.toFixed(2)} kW ↗</b>`
  element('warning').hidden = !activeAlert(state) || state.mode === 'safety'
  readout('warning', incidents[state.incident].label + ' · ' + alerts[state.alert] + ' ↗')
  readout('preset-name', state.preset ? presets[state.preset].label : '分房间设置')
  document.querySelectorAll('.house-status').forEach(node => {
    node.textContent = [state.armed ? '已布防' : '在家监测', state.garageClosed ? '车库门已关闭' : '车库门开启',
      '设备用电 ' + result.added.toFixed(2) + ' kW'].join(' · ')
  })
  readout('pause', state.paused ? '继续' : '暂停')
  element('pause').setAttribute('aria-pressed', String(state.paused))
  readout('sun-math', `06:00 至 18:00 用正弦曲线模拟太阳升降。当前高度角 ${(sun.elevation * 180 / Math.PI).toFixed(1)}°，日照系数 ${sun.factor.toFixed(3)}，天气系数 ${weather[state.weather].factor}。`)
  readout('power-math', `光伏 = 额定功率 × 日照系数 × 天气系数。当前 ${ratedPower} × ${sun.factor.toFixed(3)} × ${weather[state.weather].factor} ≈ ${result.solar.toFixed(2)} kW。
用电 = 基础 ${state.baseLoad.toFixed(2)} + 设备 ${result.added.toFixed(2)} kW。设备含照明 ${result.lights.toFixed(3)}、屏幕 ${result.screens.toFixed(2)}、安防 ${result.security.toFixed(2)}、灶台 ${result.stove.toFixed(2)}、水泵 ${result.pump.toFixed(2)} kW。
用电超出光伏的部分由电网补齐，发电多出的部分计为富余。`)
  readout('water-math', `雨强 × 屋面收集面积 × 回收系数 ÷ 60。当前 ${state.weather === 'rain' ? state.rainfall : 0} × ${collectionArea} × ${collectionEfficiency} ÷ 60 ≈ ${runoff(state).toFixed(1)} L/min。储罐满后溢流，灌溉每分钟消耗 ${irrigationRate} L。`)
  pressed('sun', String(state.time))
  pressed('weather', state.weather)
  pressed('incident', state.incident)
  pressed('room', state.smartRoom)
  pressed('home', state.roomModes[state.smartRoom])
  cutaway.setAttribute('aria-pressed', String(state.cutaway))
  walkButton.setAttribute('aria-pressed', String(currentView === 'walk'))
  viewMenu.value = currentView
  readout('view-title', currentView === 'walk' ? '室内漫游' : currentView === 'device' ? '设备特写' : views[currentView].title)
  syncNavigation()
  walkButton.textContent = currentView === 'walk' ? '退出漫游' : '室内漫游'
  readout('quick-walk', walkButton.textContent)
  readout('time-value', formatTime(state.time))
  readout('load-value', state.baseLoad.toFixed(1) + ' kW')
  readout('natural', state.roomModes.living === 'natural' ? '结束采光测试 · 恢复日常' : '客厅采光测试 · 关灯开帘')
  readout('weather-note', state.weather === 'rain'
    ? '窗外降雨，室内直射光减弱。切到泳池可以看水面雨纹。'
    : '对照三个时段，观察窗框阴影和地板上的受光范围。')
  if (state.mode === 'comfort') {
    const windowButton = element<HTMLButtonElement>('window-toggle')
    windowButton.textContent = state.windowOpen ? '关闭客厅南窗' : '打开客厅南窗'
    windowButton.setAttribute('aria-pressed', String(state.windowOpen))
    readout('window-state', state.windowOpen ? '已开启' : '已关闭')
    element('window-state').dataset.status = state.windowOpen ? 'open' : 'closed'
    readout('window-value', state.windowOpen ? '窗扇打开' : '窗扇关闭')
    readout('ventilation-value', state.windowOpen ? '单侧循环通风' : '未通风')
    element('airflow-legend').hidden = !state.windowOpen
  }
  const timeControl = element<HTMLInputElement>('time-control')
  if (timeControl) timeControl.valueAsNumber = state.time
  if (state.mode === 'green') {
    readout('solar-value', result.solar.toFixed(2) + ' kW')
    readout('grid-value', result.grid.toFixed(2) + ' kW')
    readout('usage-value', result.load.toFixed(2) + ' kW')
    readout('surplus-value', result.surplus.toFixed(2) + ' kW')
    const sunny = power(state.time, 'sunny', result.load)
    const overcast = power(state.time, 'overcast', result.load)
    for (const [id, value] of [['sunny', sunny], ['overcast', overcast]] as const) {
      readout('compare-' + id + '-solar', value.solar.toFixed(2))
      readout('compare-' + id + '-grid', value.grid.toFixed(2) + ' kW')
      readout('compare-' + id + '-surplus', value.surplus.toFixed(2) + ' kW')
      const bar = document.getElementById('compare-' + id + '-bar')
      if (bar) bar.style.width = Math.min(100, value.solar / ratedPower * 100).toFixed(1) + '%'
      panel.querySelector<HTMLElement>('[data-compare="' + id + '"]')?.classList.toggle('is-current', state.weather === id)
    }
    readout('weather-comparison', '同一时刻、同一负载：晴天比阴天多发 ' + (sunny.solar - overcast.solar).toFixed(2)
      + ' kW；阴天需补电 ' + overcast.grid.toFixed(2) + ' kW。')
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
        + (id === 'study' && state.roomModes.study === 'reading' ? '学习' : home[state.roomModes[id as SmartRoom]].label) + '</dd></div>').join('')
    readout('light-value', settings.brightness + '%')
    readout('kelvin-value', settings.brightness ? settings.kelvin + ' K' : '灯已关闭')
    readout('curtain-value', settings.curtain + '%')
  }
  if (state.mode === 'safety') {
    panel.querySelectorAll<HTMLButtonElement>('[data-incident]').forEach(button => {
      button.disabled = activeAlert(state) && state.incident !== button.dataset.incident
    })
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
  const irrigation = element<HTMLButtonElement>('irrigation')
  irrigation.setAttribute('aria-pressed', String(state.irrigating))
  irrigation.disabled = level === 0
  irrigation.textContent = state.irrigating ? '停止花园灌溉' : '用雨水浇灌花园'
  readout('irrigation-note', state.irrigating ? '花园灌溉 ' + irrigationRate + ' L/min' : '水位按 120 倍演示速率变化。')
}

function changeMode(mode: Mode, reset = false) {
  if (reset) {
    const defaults = initialState()
    state.paused = false
    if (mode === 'overview') { Object.assign(state, defaults); analysis.reset() }
    if (mode === 'comfort' && state.roomModes.living === 'natural') setRoomMode(state, 'living', 'home')
    if (mode === 'comfort') state.windowOpen = false
    if (mode === 'safety') {
      state.alert = 'ready'
      if (state.incident === 'garage') state.garageClosed = state.armed || state.preset === 'sleep'
    }
    if (mode === 'comfort' || mode === 'green') {
      state.weather = defaults.weather
      state.time = defaults.time
      state.rainfall = defaults.rainfall
    }
    if (mode === 'green' || mode === 'overview') {
      scene.resetWater()
      state.baseLoad = defaults.baseLoad
      state.irrigating = false
    }
    if (mode === 'smart') {
      applyPreset(state, 'home')
      state.smartRoom = 'living'
    }
  }
  readout('reset', mode === 'overview' ? '重置全部' : '重置演示')
  state.mode = mode
  state.selected = mode === 'safety' && activeAlert(state) ? incidents[state.incident].sensor : null
  state.layer = 'none'
  let target = modeViews[mode]
  if (mode === 'smart') target = state.smartRoom
  if (mode === 'safety') target = incidents[state.incident].view
  if (mode === 'green' && state.weather === 'rain') target = 'harvest'
  renderPanel()
  element('panel').scrollTop = 0
  setView(target)
}

function setView(view: string) {
  // 工具栏、快捷工具和图层面板共用同一条进入和退出路径。
  if (view === 'walk' && currentView === 'walk') view = state.layer === 'none' ? 'overview' : 'plan'
  currentView = view
  if (state.mode === 'smart' && Object.hasOwn(smartRooms, view) && state.smartRoom !== view) {
    state.smartRoom = view as SmartRoom
    renderPanel()
  }
  if (view !== incidents[state.incident].view || state.mode !== 'safety' || !activeAlert(state)) state.selected = null
  if (!['plan','section','walk','living','kitchen','primary','study','bath','entry'].includes(view)) state.layer = 'none'
  state.cutaway = ['plan', 'section', 'bath', 'smoke'].includes(view) || state.layer !== 'none'
  const cinema = Object.hasOwn(smartRooms, view) && state.roomModes[view as SmartRoom] === 'cinema'
  scene.go(view, cinema)
  sync()
}

function triggerAlert() {
  alarmAction(state, 'trigger')
  state.selected = incidents[state.incident].sensor
  setView(incidents[state.incident].view)
}

function selectIncident(incident: Incident) {
  if (activeAlert(state) && incident !== state.incident) return
  if (state.incident !== incident) {
    state.incident = incident
    state.alert = 'ready'
  }
  changeMode('safety')
}

function pickDevice(id: string | null) {
  state.selected = id
  sync()
}

function focusSelected() {
  if (!state.selected) return
  state.layer = 'none'
  state.cutaway = ['call', 'alarm', 'smoke', 'meter', 'inverter'].includes(state.selected)
  scene.apply(state)
  if (scene.focusDevice()) currentView = 'device'
  sync()
}

function setLayer(layer: Layer) {
  const entering = state.layer === 'none'
  state.layer = layer
  if (layer !== 'none') {
    if (state.mode !== 'overview') {
      state.mode = 'overview'
      readout('reset','重置全部')
      renderPanel()
    }
    state.selected = null
    state.cutaway = true
    if (entering) return setView('plan')
  }
  sync()
}

const narrow = matchMedia('(max-width: 1140px)')
function foldTools(collapse: boolean) {
  document.body.classList.toggle('folded', collapse)
  element('expand').setAttribute('aria-expanded', String(!collapse))
  element('quick').inert = collapse
}
function cleanView(hidden: boolean) {
  document.body.classList.toggle('clean', hidden)
  element('restore').hidden = !hidden
}

function togglePause() {
  state.paused = !state.paused
  sync()
}

function events() {
  foldTools(narrow.matches)
  narrow.addEventListener('change', () => foldTools(narrow.matches))
  element('fold').onclick = () => foldTools(true)
  element('expand').onclick = () => foldTools(false)
  element('live').onclick = () => changeMode('green')
  element('warning').onclick = () => changeMode('safety')
  element('focus').onclick = focusSelected
  element('simulate').onclick = () => {
    const event = state.selected && sensorIncidents[state.selected]
    if (!event || activeAlert(state)) return
    selectIncident(event)
    triggerAlert()
  }
  element('dismiss').onclick = () => pickDevice(null)
  element('hide-ui').onclick = () => cleanView(true)
  element('restore').onclick = () => cleanView(false)
  element('pause').onclick = togglePause
  element('fullscreen').hidden = !document.fullscreenEnabled
  element('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { cleanView(true) }
  }
  document.addEventListener('fullscreenchange', () => readout('fullscreen', document.fullscreenElement ? '退出全屏' : '全屏'))
  // 监听窗口按键事件，先处理漫游暂停，再分派其他快捷键。
  window.addEventListener('keydown', event => {
    // 漫游的 Esc 优先于控件过滤，不阻止控件自身关闭下拉列表等默认行为。
    if (currentView === 'walk' && event.code === 'Escape') return scene.releaseMouse()
    if (event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.target instanceof HTMLElement && event.target.matches('input,select,textarea,[contenteditable]')) return
    switch (event.code) {
      case 'Escape':
        if (document.body.classList.contains('clean')) cleanView(false)
        else if (narrow.matches && !element('quick').inert) foldTools(true)
        else pickDevice(null)
        break
      case 'KeyR': state.layer = 'none'; setView('overview'); break
      case 'KeyH': cleanView(!document.body.classList.contains('clean')); break
      case 'KeyF': focusSelected(); break
      case 'Space':
        if (event.target instanceof HTMLElement && event.target.closest('button,summary,a')) return
        event.preventDefault()
        togglePause()
        break
    }
  })
  nav.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]')
    if (button) changeMode(button.dataset.mode as Mode)
  })
  element('reset').addEventListener('click', () => changeMode(state.mode, true))
  cutaway.addEventListener('click', () => {
    state.cutaway = !state.cutaway
    if (!state.cutaway) state.layer = 'none'
    state.selected = null
    sync()
  })
  // 点击工具栏按钮时由 setView 统一判断进入或退出漫游。
  walkButton.addEventListener('click', () => setView('walk'))
  viewMenu.addEventListener('change', () => setView(viewMenu.value))
  layerMenu.addEventListener('change', () => setLayer(layerMenu.value as Layer))
  element('shortcuts').addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest('button')
    if (!button) return
    if (button.dataset.camera) setView(button.dataset.camera)
    if (button.dataset.layer) setLayer(button.dataset.layer as Layer)
    if (narrow.matches) foldTools(true)
  })
  panel.addEventListener('input', event => {
    const input = event.target as HTMLInputElement
    if (input.id === 'time-control') state.time = input.valueAsNumber
    else if (input.id === 'power-load') state.baseLoad = input.valueAsNumber
    else if (input.id === 'rain-intensity') state.rainfall = input.valueAsNumber
    else return
    sync()
  })
  panel.addEventListener('change', event => {
    const select = event.target as HTMLSelectElement
    if (select.id === 'panel-layer') setLayer(select.value as Layer)
    if (select.id === 'device-list') {
      state.selected = select.value || null
      if (!state.selected) return setView('overview')
      focusSelected()
    }
  })
  panel.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!button) return
    if (button.dataset.camera) return setView(button.dataset.camera)
    if (button.dataset.incident) return selectIncident(button.dataset.incident as Incident)
    if (button.dataset.room) return setView(button.dataset.room)
    if (button.dataset.preset) {
      applyPreset(state, button.dataset.preset as Preset)
      return setView(button.dataset.preset === 'away' ? 'garage' : state.smartRoom)
    }
    if (button.id === 'natural') {
      setRoomMode(state, 'living', state.roomModes.living === 'natural' ? 'home' : 'natural')
      return setView('living')
    }
    if (button.id === 'window-toggle') {
      state.windowOpen = !state.windowOpen
      return state.windowOpen ? setView('window') : sync()
    }
    if (button.id === 'irrigation') {
      state.irrigating = !state.irrigating
      if (state.irrigating) return setView('harvest')
    }
    if (button.id === 'trigger-alert') return triggerAlert()
    if (button.id === 'confirm-alert') alarmAction(state, 'confirm')
    if (button.id === 'clear-alert') alarmAction(state, 'clear')
    if (button.dataset.sun) state.time = Number(button.dataset.sun)
    if (button.dataset.weather) {
      state.weather = button.dataset.weather as Weather
      if (state.mode === 'green') return setView(state.weather === 'rain' ? 'harvest' : 'roof')
    }
    if (button.dataset.home) {
      const wasCinema = state.roomModes[state.smartRoom] === 'cinema'
      setRoomMode(state, state.smartRoom, button.dataset.home as HomeMode)
      if (currentView !== state.smartRoom || wasCinema || button.dataset.home === 'cinema') return setView(state.smartRoom)
    }
    sync()
  })
}

async function start() {
  renderPanel()
  try {
    scene = new HouseScene(element('scene'), element('room-labels'), {
      pick: pickDevice,
      navigationChanged: syncNavigation,
      zone: id => analysis?.focus(id),
      fps: value => {
        readout('fps', value + ' FPS')
        if (state.irrigating && scene.waterStored() <= 0) {
          state.irrigating = false
          sync()
        } else {
          syncWater()
          if (state.selected === 'tank') showDevice()
        }
      },
    })
    analysis = new LayerPanel(scene.analysis,state,sync,setLayer,setView)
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
