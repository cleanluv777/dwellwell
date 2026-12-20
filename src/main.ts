import './style.css'
import { SecurityCenter } from './securityCenter'
import { settings as roomSettings } from './simulation'
import { LayerPanel } from './layerPanel'
import { devices as environmentDevices } from './layerData'
import { HouseScene, views } from './scene'
import { inspectable, inspectables } from './inspection'
import { alerts, assistancePoints, callPoints, currentIncident, formatTime, home, incidents, initialState, irrigationRate, layers, modes, power, rooms, runoff,
  energy, applyPreset, presets, setRoomMode, alarmAction, activeAlert, lightingAt, ratedPower, collectionArea, collectionEfficiency, sunlight, type Preset,
  sensorIncidents, sensorRooms, sensorLightingAt, setWindowState, setElderWindowMode, windowState, elderWindowMode, settleSleepTimers, smartRooms, tankCapacity, ventilation, weather,
  acMode, setAcMode, type AcId, type EnvironmentDevice, type HomeMode, type Incident, type Layer, type Mode, type SensorRoom, type SmartRoom, type Weather,
  type WindowId, type WindowMode } from './simulation'

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const panel = element('content')
const nav = element('mode-nav')
const viewMenu = element<HTMLSelectElement>('view-select')
const layerMenu = element<HTMLSelectElement>('layer')
const cutaway = element<HTMLButtonElement>('section')
const overlay = element('loading')
let analysis: LayerPanel
const modeViews: Record<Mode, string> = { overview: 'overview', safety: 'room4', comfort: 'living', green: 'roof', smart: 'living' }
const layerOptions = Object.entries(layers)
  .map(([key, layer]) => '<option value="' + key + '">' + layer.name + '</option>').join('')
const state = initialState()
let resumeLife = false
const security = new SecurityCenter(state, openSecurity, resolveSecurity, () => {
  if (resumeLife && scene.life?.ready && !document.hidden) scene.life.pause(false)
  resumeLife = false
})
const eventInfo = () => currentIncident(state)
const menuViewIds = ['overview','exterior','plan','section','living','security','primary','study','room4','kitchen','garage','pool','smoke']
let currentView = 'overview'
let scene: HouseScene

nav.innerHTML = Object.entries(modes).map(([id, mode]) =>
  '<button type="button" data-mode="' + id + '" aria-pressed="false"><span aria-hidden="true">' + mode.glyph + '</span>' + mode.name + '</button>',
).join('')
nav.insertAdjacentHTML('beforeend','<button type="button" data-mode="life" aria-pressed="false"><span aria-hidden="true">♙</span>模拟生活</button>') // 在现有导航末尾追加模式。
viewMenu.innerHTML = '<option value="device" disabled hidden>对象特写</option>' +
  Object.entries(views).filter(([id]) => menuViewIds.includes(id))
    .map(([id, view]) => '<option value="' + id + '">' + view.title + '</option>').join('')
layerMenu.innerHTML = layerOptions

const optionButtons = (kind: string, choices: [string, string][]) =>
  '<div class="segmented">' + choices.map(([id, title]) =>
    '<button type="button" data-' + kind + '="' + id + '" aria-pressed="false">' + title + '</button>').join('') + '</div>'

const weatherChoices = Object.entries(weather).map(([id, choice]): [string, string] => [id, choice.label])

const quickLabels: Record<string, string> = {
  overview: '室外总览', exterior: '外观', plan: '户型俯视',
  living: '客厅', dining: '餐厅', kitchen: '厨房',
  primary: '主卧', bath: '主卧卫',
  study: '儿童房', room7: '儿童房卫',
  room4: '老人房1', room2: '老人房1卫',
  room1: '老人房2', room3: '老人房2卫',
  oldbath: '老人浴室', service: '储物间', hall: '玄关',
  window: '南窗', vent: '通风',
  garage: '车库', garden: '花园', pool: '泳池', roof: '屋顶', harvest: '储水罐',
}
element('shortcuts').innerHTML = `
  <h2>视点</h2>
  <div class="quick-grid">${Object.entries(quickLabels).map(([id, title]) =>
    `<button data-camera="${id}">${title}</button>`).join('')}</div>
  <h2>环境与活动</h2>
  <div class="quick-list">${Object.entries(layers).map(([id, layer]) =>
    `<button data-layer="${id}">${layer.name}</button>`).join('')}</div>
  <details class="keys"><summary>键盘操作</summary>
  <p>R 回到总览 · F 聚焦<br>H 净屏 · 空格暂停演示</p>
  <p>模拟生活<br>WASD 移动<br>Shift 跑步 · E 交互<br>Tab 切换目标 · Esc 菜单</p></details>`

const controls = {
  overview: () => `
    <section class="panel-section">
      <h2>住宅档案</h2>
      <div class="metric-grid profile">
        <div><small>主楼基底</small><b>${(13.82 * 11.82).toFixed(1)} m²</b></div>
        <div><small>场地面积</small><b>${(25 * 25).toFixed(1)} m²</b></div>
        <div><small>空间数量</small><b>${rooms.length} 个</b></div>
        <div><small>对象清单</small><b>${inspectables().length} 处</b></div>
      </div>
      <details><summary>北向入口 · 四卧两厅 · 单车库</summary>
        <p>按模型平面尺寸估算，主楼基底不含车库。泳池水面约 ${(6.01 * 2.94).toFixed(1)} m²，两处花坛共约 ${(2.01 * 8.77 + 2.76 * 2.31).toFixed(1)} m²。屋顶光伏 ${ratedPower} kW，雨水罐 ${tankCapacity} L。</p>
      </details>
    </section>
    <section class="panel-section">
      <h2>对象定位</h2>
      <select id="device-list" aria-label="选择对象查看详情"><option value="">选择对象查看详情</option>
      ${inspectables().map(d => `<option value="${d.id}">${d.kind} · ${d.name}</option>`).join('')}</select>
    </section>
    <section class="panel-section layers-section">
      <h2>环境与活动</h2>

      <label for="panel-layer" class="sr-only">环境与活动图层</label>
      <select id="panel-layer">${layerOptions}</select>
      <p>选择图层后可调整天气与设备，或查看家庭成员的停留分布。</p>
    </section>`,
  safety: () => {
    const event = eventInfo()
    const assist = state.incident === 'assistance'
      ? `<h3>选择求助点</h3>${optionButtons('assist', Object.entries(assistancePoints).map(([id, point]) => [id, point.label]))}`
      : ''
    return `
      <div class="security-tools">
        <button type="button" id="open-center">安全中控 · 记录</button>
        <button type="button" data-camera="security">定位屏幕</button>
        <button type="button" id="panel-sound">静音</button>
      </div>
      <section class="panel-section">
        <h2>选择安全事件</h2>
        ${optionButtons('incident', Object.entries(incidents).map(([id, item]) => [id, item.label]))}
        ${assist}
      </section>
      <section class="panel-section">
        <div class="section-label"><h2>${event.name}</h2><strong id="alert-state" class="state-tag" aria-live="polite"></strong></div>
        ${state.incident === 'pool' ? `
          <label id="pool-options"><input type="checkbox" id="pool-guardian">有成人陪同</label>
          <p id="pool-info" role="status">黄色虚线标出警戒区。</p>` : ''}
        ${state.incident === 'assistance' ? '<p>也可直接点击场景中的呼叫器发出求助。</p>' : ''}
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
    <section class="panel-section" id="spatial-analysis">
      <div class="analysis-cards">
        <button type="button" data-layer="temperature"><b>室内温度</b><span>室外温度、空调与窗户</span></button>
        <button type="button" data-layer="humidity"><b>相对湿度</b><span>淋浴水雾、排风与窗户</span></button>
        <button type="button" data-layer="sunlight"><b>日照采光</b><span>太阳位置、室内阴影与直射范围</span></button>
        <button type="button" data-layer="airflow"><b>全屋气流</b><span>门窗、排风与机械送风路径</span></button>
        <button type="button" data-layer="particles"><b>PM2.5</b><span>烹饪、油烟机与净化</span></button>
        <button type="button" data-layer="activity"><b>活动（人流路线）</b><span>老人、成人、儿童的一日动线</span></button>
      </div>
    </section>
    <section class="panel-section" id="age-friendly">
      <div class="section-label"><h2>适老化</h2><output id="age-friendly-status" class="state-tag">待查看</output></div>
      <div class="age-actions">
        <button type="button" data-age="seat">淋浴座椅</button>
        <button type="button" data-age="sliding">平移门</button>
        <button type="button" data-age="grab">安全抓杆</button>
        <button type="button" data-age="rounded">圆角家具</button>
        <button type="button" data-age="window1">老人房1窗户</button>
        <button type="button" data-age="window2">老人房2窗户</button>
        <button type="button" data-age="routes">无障碍路线</button>
        <button type="button" data-age="walker">助行器检查</button>
      </div>
      <p class="weather-note" id="age-friendly-note">查看老人浴室淋浴座椅、老人房卫生间平移门、安全抓杆、圆角家具、两间老人房窗户，以及从两间老人房到共享老人浴室的无障碍路线。</p>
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
    <section class="panel-section presence-panel">
      <div class="section-label"><h2>存在感应</h2><strong id="presence-count" class="state-tag"></strong></div>
      <button id="presence-auto" type="button" class="wide-secondary" aria-pressed="true">自动照明 · 开启</button>
      <div class="presence-rooms" id="presence-rooms"></div>
      <p class="weather-note">传感器位于储物间、厨房、老人浴室；自动照明开启时，有人房间的感应灯点亮，无人时熄灭。</p>
    </section>
    <section class="panel-section">
      <h2>选择房间</h2>
      ${optionButtons('room', Object.entries(smartRooms).map(([id, room]) => [id, room.label]))}
    </section>
    <section class="panel-section">
      <h2>房间模式</h2>
      ${optionButtons('home', Object.entries(home).filter(([key]) => key !== 'natural'
        && (key !== 'guests' || state.smartRoom === 'living')
        && (key !== 'cinema' || state.smartRoom !== 'study'))
        .map(([key, value]) => [key, key === 'reading' && state.smartRoom === 'study' ? '学习' : value.label]))}
      <div id="sleep-timer" class="sleep-timer" hidden>
        <div class="section-label"><h3>睡眠定时</h3><output id="sleep-status"></output></div>
        <div class="segmented">
          <button type="button" data-sleep="30">30 分钟</button>
          <button type="button" data-sleep="60">60 分钟</button>
          <button type="button" data-sleep="90">90 分钟</button>
          <button type="button" data-sleep="0">关闭定时</button>
        </div>
        <p class="weather-note">睡眠模式灯灭帘闭；定时结束后灯保持关闭，窗帘自动开启。</p>
      </div>
    </section>
    <section class="panel-section">
      <h2 id="smart-device-title">该房间设备和数据</h2>
      <dl class="readings">
        <div><dt>主灯亮度</dt><dd id="light-value"></dd></div>
        <div><dt>主灯色温</dt><dd id="kelvin-value"></dd></div>
        <div><dt>窗帘开度</dt><dd id="curtain-value"></dd></div>
        ${state.smartRoom === 'study' ? '' : '<div><dt>屏幕</dt><dd id="screen-value"></dd></div>'}
      </dl>
      <div class="section-label"><h3>环境设备</h3><strong id="env-count" class="state-tag"></strong></div>
      <div class="env-switches" id="env-summary"></div>
      <p class="weather-note" id="env-power"></p>
      <p class="weather-note">与环境分析图层共用状态；全屋预设会联动关闭，手动开关会取消当前预设。</p>
    </section>`


}

function renderPanel() {
  const mode = modes[state.mode]
  const incidentTips = {
    smoke: '模拟厨房烟雾，观察关灶前后烟雾和用电的变化。',
    garage: '模拟车库门未关，切到智慧页选择离家，再回来验门。',
    pool: '儿童进入警戒区时，若两米内没有成人陪同，系统会自动报警。此距离为演示设定。',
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
  const item = inspectable(state.selected)
  section.hidden = !item
  if (!item) return
  const incident = sensorIncidents[item.id]
  const outdoor: Record<string, string> = { pv: '屋顶', tank: '西侧花园', pool: '泳池入口', garage: '车库' }
  const location = (item.room && rooms.find(room => room.id === item.room)?.name) ?? outdoor[item.id] ?? '住宅'
  const living = home[state.roomModes.living]
  const result = energy(state)
  const statuses: Record<string, string> = {
    alarm: eventInfo().lamp === 'alarm' && activeAlert(state) ? '报警中' : '待机',
    window: (state.windowOpen ? '已开启' : '已关闭') + ' · ' + formatTime(state.time) + ' · ' + weather[state.weather].label,
    curtain: living.curtain + '% 开度',
    lamp: living.brightness + '% 亮度',
    pv: result.solar.toFixed(2) + ' kW',
    inverter: result.solar.toFixed(2) + ' kW', meter: result.load.toFixed(2) + ' kW',
    tank: Math.round(scene.waterStored()) + ' L',
  }
  if (incident) statuses[item.id] = item.id === eventInfo().sensor ? alerts[state.alert] : '正常'
  if (item.id === 'garage' && !(state.incident === 'garage' && activeAlert(state))) statuses.garage = state.garageClosed ? '已关闭' : '开启'
  element('simulate').hidden = !incident || activeAlert(state) || (state.mode === 'safety' && incident === state.incident)
  if (incident) readout('simulate', incidents[incident].trigger)

  let status = statuses[item.id] ?? '在线'
  if (item.window) {
    const id = item.window
    status = id === 'room4' || id === 'room1'
      ? ({ closed: '关闭', tilt: '内倒', turn: '内开' } as const)[elderWindowMode(state, id)]
      : windowState(state, id) ? '已开启' : '已关闭'
  }
  if (item.ac) status = ({ off: '关闭', cool: '制冷', heat: '制热' } as const)[acMode(state, item.ac)]
  if (item.security) status = activeAlert(state) ? alerts[state.alert] : '监测正常'
  if (item.life) status = '可在模拟生活中按 E 操作'
  if (item.id === 'smart:primary-light') status = roomSettings(state, 'primary').brightness + '% 亮度'
  if (item.id === 'smart:study-light') status = roomSettings(state, 'study').brightness + '% 亮度'
  if (item.id === 'smart:primary-curtain') status = roomSettings(state, 'primary').curtain + '% 开度'
  if (item.id === 'smart:study-curtain') status = roomSettings(state, 'study').curtain + '% 开度'
  if (item.id === 'smart:living-screen') status = home[state.roomModes.living].screen ? '播放中' : '已关闭'
  if (item.id === 'smart:primary-screen') status = home[state.roomModes.primary].screen ? '投影中' : '已关闭'
  if (item.id === 'smart:service-sensor-light') status = sensorLightingAt(state, 'service') ? '已开启' : '已关闭'
  if (item.id === 'smart:kitchen-sensor-light') status = sensorLightingAt(state, 'kitchen') ? '已开启' : '已关闭'
  if (item.id === 'smart:oldbath-sensor-light') status = sensorLightingAt(state, 'oldbath') ? '已开启' : '已关闭'
  if (item.door) status = state.airflow.doors[item.door] ? '全屋气流：开' : '全屋气流：关'
  if (!item.device && !item.window && !item.ac && !item.security && !item.life) status = '可查看'

  let actions = ''
  if (item.window) {
    const id = item.window
    if (id === 'room4' || id === 'room1') {
      const current = elderWindowMode(state, id)
      actions += '<div class="inspect-actions"><strong>窗扇控制</strong>'
        + (['closed', 'tilt', 'turn'] as WindowMode[]).map(mode =>
          `<button type="button" data-inspect-action="window-mode" data-window="${id}" data-mode="${mode}" aria-pressed="${current === mode}">${mode === 'closed' ? '关' : mode === 'tilt' ? '内倒' : '内开'}</button>`
        ).join('')
        + '<p class="weather-note">窗台高度 0.90 m · 把手 1.10 m · 内倒约 7°</p></div>'
    } else {
      const open = windowState(state, id)
      actions += '<div class="inspect-actions"><strong>窗扇控制</strong>'
        + `<button type="button" data-inspect-action="window" data-window="${id}" data-open="true" aria-pressed="${open}">开</button>`
        + `<button type="button" data-inspect-action="window" data-window="${id}" data-open="false" aria-pressed="${!open}">关</button></div>`
    }
  }
  if (item.ac) {
    const current = acMode(state, item.ac)
    actions += '<div class="inspect-actions"><strong>空调控制</strong>'
      + (['off', 'cool', 'heat'] as const).map(mode =>
        `<button type="button" data-inspect-action="ac" data-ac="${item.ac}" data-mode="${mode}" aria-pressed="${current === mode}">${mode === 'off' ? '关闭' : mode === 'cool' ? '制冷' : '制热'}</button>`
      ).join('') + '</div>'
  }
  if (callPoints.has(item.id)) {
    actions += '<div class="inspect-actions"><strong>求助控制</strong>'
      + `<button type="button" data-inspect-action="call" data-call="${item.id}"${activeAlert(state) ? ' disabled' : ''}>触发求助</button></div>`
  }
  if (item.security) {
    actions += '<div class="inspect-actions"><strong>中控</strong>'
      + '<button type="button" data-inspect-action="security">打开安全控制台</button></div>'
  }
  if (item.life) {
    actions += '<p class="weather-note">此物件属于生活交互物件：在模拟生活中靠近后按 E 操作。</p>'
  }
  actions += '<div class="inspect-actions"><strong>查看</strong><button type="button" data-inspect-action="focus">定位 / 特写</button></div>'
  readout('badge-name', item.name)
  readout('badge-status', status)
  section.innerHTML = '<h2>' + item.name + '</h2><p>' + location + ' · ' + item.kind + '</p><strong>' + status + '</strong>' + actions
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
  readout('warning', eventInfo().label + ' · ' + alerts[state.alert] + ' ↗')
  readout('preset-name', state.preset ? presets[state.preset].label : '分房间设置')
  document.querySelectorAll('.house-status').forEach(node => {
    node.textContent = [state.armed ? '已布防' : '在家监测', state.garageClosed ? '车库门已关闭' : '车库门开启',
      '设备用电 ' + result.added.toFixed(2) + ' kW'].join(' · ')
  })
  readout('pause', state.paused ? '继续' : '暂停')
  element('pause').setAttribute('aria-pressed', String(state.paused))
  readout('sun-math', `06:00 至 18:00 用正弦曲线模拟太阳升降。当前高度角 ${(sun.elevation * 180 / Math.PI).toFixed(1)}°，日照系数 ${sun.factor.toFixed(3)}，天气系数 ${weather[state.weather].factor}。`)
  readout('power-math', `光伏 = 额定功率 × 日照系数 × 天气系数。当前 ${ratedPower} × ${sun.factor.toFixed(3)} × ${weather[state.weather].factor} ≈ ${result.solar.toFixed(2)} kW。
用电 = 基础 ${state.baseLoad.toFixed(2)} + 设备 ${result.added.toFixed(2)} kW。设备含照明 ${result.lights.toFixed(3)}、感应照明 ${result.sensorLights.toFixed(3)}、屏幕 ${result.screens.toFixed(2)}、安防 ${result.security.toFixed(2)}、空调 ${result.cooling.toFixed(2)}、灶台 ${result.stove.toFixed(2)}、主卫淋浴 ${result.shower.toFixed(2)}、老人浴室淋浴 ${result.showerOld.toFixed(2)}、排风 ${result.vent.toFixed(2)}、油烟机 ${result.hood.toFixed(2)}、净化 ${result.purifier.toFixed(2)}、电脑 ${result.computer.toFixed(2)}、水泵 ${result.pump.toFixed(2)} kW。
用电超出光伏的部分由电网补齐，发电多出的部分计为富余。`)
  readout('water-math', `雨强 × 屋面收集面积 × 回收系数 ÷ 60。当前 ${state.weather === 'rain' ? state.rainfall : 0} × ${collectionArea} × ${collectionEfficiency} ÷ 60 ≈ ${runoff(state).toFixed(1)} L/min。储罐满后溢流，灌溉每分钟消耗 ${irrigationRate} L。`)
  pressed('sun', String(state.time))
  pressed('weather', state.weather)
  pressed('incident', state.incident)
  pressed('assist', state.assistPoint)
  pressed('room', state.smartRoom)
  pressed('home', state.roomModes[state.smartRoom])
  cutaway.setAttribute('aria-pressed', String(state.cutaway))
  viewMenu.value = currentView
  readout('view-title', currentView === 'device' ? '对象特写' : views[currentView].title)
  readout('view-hint', state.layer === 'none'
    ? '拖动旋转 · 滚轮缩放 · 点击物件查看详情' : '点击房间突出显示 · 再次点击取消')
  readout('time-value', formatTime(state.time))
  readout('load-value', state.baseLoad.toFixed(1) + ' kW')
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
    const settings = roomSettings(state,state.smartRoom)
    const lit = lightingAt(state, state.smartRoom)
    const occupied = Object.values(state.presence).filter(Boolean).length
    readout('presence-count', occupied + '/3 传感器有人')
    const presenceAuto = element<HTMLButtonElement>('presence-auto')
    presenceAuto.textContent = '自动照明 · ' + (state.presenceAuto ? '开启' : '关闭')
    presenceAuto.setAttribute('aria-pressed', String(state.presenceAuto))
    element('presence-rooms').innerHTML = Object.entries(sensorRooms).map(([id, room]) =>
      '<button type="button" data-presence="' + id + '" aria-pressed="' + state.presence[id as SensorRoom] + '">'
        + '<span>' + room.label + '</span><b>' + (state.presence[id as SensorRoom] ? '有人' : '无人') + '</b></button>').join('')
    const envKeys = (Object.keys(environmentDevices) as EnvironmentDevice[]).filter(key => key !== 'cooling')
    const activeEnv = envKeys.filter(key => state.env[key])
    readout('env-count', activeEnv.length + ' 台开启')
    readout('env-power', '环境设备合计 ' + (result.cooling + result.shower + result.showerOld + result.vent
      + result.hood + result.purifier + result.stove).toFixed(2) + ' kW')
    element('env-summary').innerHTML = envKeys.map(key =>
      '<button type="button" data-env="' + key + '" aria-pressed="' + state.env[key] + '">'
        + environmentDevices[key] + '</button>').join('')
    readout('smart-device-title', '该房间设备和数据 · ' + smartRooms[state.smartRoom].label)
    readout('screen-value', settings.screen ? '播放中' : '已关闭')
    const sleepBox = document.getElementById('sleep-timer')
    if (sleepBox) {
      const sleeping = state.roomModes[state.smartRoom] === 'sleep'
      sleepBox.hidden = !sleeping
      const deadline = state.sleepTimers?.[state.smartRoom]
      let status = '未定时'
      if (deadline) {
        const left = Math.max(0, deadline - Date.now())
        status = '定时中 · ' + Math.floor(left / 60000) + ':' + String(Math.floor(left / 1000) % 60).padStart(2, '0')
      } else if (sleeping && state.lights?.[state.smartRoom]?.brightness === 0 && state.lights?.[state.smartRoom]?.curtain === 100) {
        status = '定时结束 · 灯灭帘开'
      }
      readout('sleep-status', status)
    }
    readout('light-value', lit.brightness + '%')
    readout('kelvin-value', lit.brightness ? lit.kelvin + ' K' : '灯已关闭')
    readout('curtain-value', settings.curtain + '%')
  }
  if (state.mode === 'safety') {
    panel.querySelectorAll<HTMLButtonElement>('[data-incident]').forEach(button => {
      button.disabled = activeAlert(state) && state.incident !== button.dataset.incident
    })
    panel.querySelectorAll<HTMLButtonElement>('[data-assist]').forEach(button => {
      button.disabled = activeAlert(state) && state.assistPoint !== button.dataset.assist
    })
    security.soundControls()
    const testing = scene.poolWatch.running && state.incident === 'pool'
    const guardian = element<HTMLInputElement>('pool-guardian')
    if (guardian) {
      guardian.disabled = testing || activeAlert(state)
      if (activeAlert(state)) {
        guardian.checked = false
        readout('pool-info', state.alert === 'pending' ? eventInfo().steps[0] : eventInfo().steps[1])
      } else if (state.alert === 'cleared' && !testing) readout('pool-info',eventInfo().steps[2])
    }
    readout('alert-state', testing ? '检测中' : alerts[state.alert])
    element('alert-state').dataset.status = state.alert
    element<HTMLButtonElement>('trigger-alert').disabled = testing || activeAlert(state)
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
  scene.poolWatch.running = false
  scene.life?.exit()
  if (reset) {
    const defaults = initialState()
    state.paused = false
    if (mode === 'overview') { Object.assign(state, defaults,{appliances:undefined,bedside:undefined,lights:undefined,climate:undefined,sleepTimers:undefined}); analysis.reset() }
    if (mode === 'comfort' && state.roomModes.living === 'natural') setRoomMode(state, 'living', 'home')
    if (mode === 'comfort') {
      state.windows = { ...initialState().windows }
      state.windowModes = { ...initialState().windowModes }
      state.windowOpen = true
      state.kitchenWindowOpen = true
      state.outdoorTemp = defaults.outdoorTemp
      state.ac = { ...defaults.ac }
      state.env.cooling = false
    }
    if (mode === 'safety') {
      state.alert = 'ready'
      state.env.cooking = false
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
      state.presenceAuto = defaults.presenceAuto
      state.presence = { ...defaults.presence }
    }
  }
  readout('reset', mode === 'overview' ? '重置全部' : '重置演示')
  state.mode = mode
  state.selected = mode === 'safety' && activeAlert(state) ? eventInfo().sensor : null
  state.layer = 'none'
  scene.clearAge()
  let target = modeViews[mode]
  if (mode === 'smart') target = state.smartRoom
  if (mode === 'safety') target = eventInfo().view
  if (mode === 'green' && state.weather === 'rain') target = 'harvest'
  renderPanel()
  element('panel').scrollTop = 0
  setView(target)
}

function setView(view: string) {
  currentView = view
  if (state.mode === 'smart' && Object.hasOwn(smartRooms, view) && state.smartRoom !== view) {
    state.smartRoom = view as SmartRoom
    renderPanel()
  }
  if (view !== eventInfo().view || state.mode !== 'safety' || !activeAlert(state)) state.selected = null
  if (!['plan','section','living','kitchen','primary','study','bath','entry'].includes(view)) state.layer = 'none'
  state.cutaway = ['plan', 'section', 'bath', 'smoke'].includes(view) || state.layer !== 'none'
  state.roofHidden = state.mode === 'safety' && state.incident === 'assistance'
  const cinema = Object.hasOwn(smartRooms, view) && state.roomModes[view as SmartRoom] === 'cinema'
  scene.go(view, cinema)
  sync()
}

function openSecurity() {
  if (security.opened) return
  const life = scene.life
  resumeLife = !!life?.ready && !state.paused
  if (resumeLife) life!.pause(true)
  security.open()
}

function resolveSecurity() {
  if (!activeAlert(state)) return
  const life = scene.life
  if (life?.ready) {
    const previous = state.alert
    life.behavior.resolve(life.p,state)
    if (previous === state.alert) {
      readout('center-message','请先离开车库卷门下方，再操作车库门。')
      return
    }
    scene.apply(state)
    life.save()
  } else {
    alarmAction(state,state.alert === 'pending' ? 'confirm' : 'clear')
    sync()
  }
}

function startPoolTest() {
  if (activeAlert(state) || scene.poolWatch.running) return
  state.paused = false
  state.alert = 'ready'
  scene.poolWatch.start(element<HTMLInputElement>('pool-guardian').checked)
  setView('pool')
  readout('pool-info','儿童正走向池边，正在检测陪同情况…')
}

function triggerAlert() {
  alarmAction(state, 'trigger')
  state.selected = eventInfo().sensor
  setView(eventInfo().view)
}

function selectIncident(incident: Incident) {
  if (activeAlert(state) && incident !== state.incident) return
  if (state.incident !== incident) {
    state.incident = incident
    state.alert = 'ready'
  }
  changeMode('safety')
}

function toggleWindow(kind: 'living' | 'kitchen') {
  setWindowState(state, kind)
  if (state.windowOpen && state.kitchenWindowOpen) return setView('vent')
  if (state.windowOpen || state.kitchenWindowOpen) {
    return setView(state.windowOpen ? 'window' : 'kitchenWindow')
  }
  setView(kind === 'living' ? 'window' : 'kitchenWindow')
}

function pickDevice(id: string | null) {
  state.selected = id
  sync()
}

function focusSelected() {
  if (!state.selected) return
  state.layer = 'none'
  state.cutaway = callPoints.has(state.selected) || ['alarm', 'smoke', 'meter', 'inverter'].includes(state.selected)
  scene.apply(state)
  if (scene.focusDevice()) currentView = 'device'
  sync()
}

function setLayer(layer: Layer) {
  const entering = state.layer === 'none'
  if (layer !== 'none') scene.clearAge()
  state.layer = layer
  if (layer !== 'none') {
    if (state.mode !== 'overview' && state.mode !== 'comfort') {
      state.mode = 'overview'
      readout('reset','重置全部')
      renderPanel()
    }
    state.selected = null
    state.cutaway = true
    if (layer === 'sunlight' || layer === 'airflow') return setView('plan')
    if (entering) return setView('plan')
  }
  sync()
}

type TourStep = { title: string; text: string; duration: number; enter: () => void; focus?: string }
let tourActive = false
let tourPaused = false
let tourIndex = 0
let tourElapsed = 0
let tourLast = 0
let tourFrame = 0

const tourSteps: TourStep[] = [
  {
    title: '天空与材质',
    text: '北向外景查看程序化天空、云层、远景雾化，以及 CC0 材质和 HDRI 环境光。',
    duration: 6.5,
    enter: () => setView('exterior'),
  },
  {
    title: '全屋气流',
    text: '打开全屋气流，查看空气从门窗进入、穿过房间并从另一侧或机械排风离开的路径。',
    duration: 8,
    enter: () => {
      changeMode('comfort', true)
      setLayer('airflow')
    },
    focus: 'analysis',
  },
  {
    title: '日照与室内光影',
    text: '进入日照采光图层；拖动时间滑块观察太阳方向和室内光影。',
    duration: 7,
    enter: () => setLayer('sunlight'),
    focus: 'field-time',
  },
  {
    title: '全屋设备与用电',
    text: '切换到智慧页并打开厨房烹饪，环境设备状态与顶部全屋用电实时联动。',
    duration: 7,
    enter: () => {
      changeMode('smart', true)
      state.env.cooking = true
      state.preset = null
      setWindowState(state, 'living', false)
      setWindowState(state, 'kitchen', false)
      sync()
    },
    focus: 'env-count',
  },
  {
    title: '存在感应自动照明',
    text: '将储物间传感器设为无人，自动照明会熄灭储物间感应灯并同步降低用电；再次切换即可恢复。',
    duration: 6.5,
    enter: () => {
      state.smartRoom = 'living'
      state.presenceAuto = true
      state.presence = { service: false, kitchen: true, oldbath: true }
      setView('plan')
      sync()
    },
    focus: 'presence-count',
  },
  {
    title: '活动路线回放',
    text: '切到活动热力，选择成人路线并以 32× 回放；路线显示当前房间、进度、暂停与倍速。',
    duration: 8,
    enter: () => {
      setLayer('activity')
      clickControl('[data-member="adult"]')
      clickControl('[data-speed="32"]')
      clickControl('#play-route')
    },
    focus: 'route-status',
  },
  {
    title: '安全求助',
    text: '切换到安全事件并触发老人房求助；3D 场景中的老人房床头呼叫器也可以直接点击触发。',
    duration: 7,
    enter: () => {
      selectIncident('assistance')
      triggerAlert()
    },
    focus: 'alert-state',
  },
  {
    title: '演示完成',
    text: '已回到总览。可以再次点击“自动导览”重新播放，或继续手动探索。',
    duration: 5,
    enter: () => changeMode('overview', true),
  },
]

function clickControl(selector: string) {
  document.querySelector<HTMLButtonElement>(selector)?.click()
}

function focusTourPanel(id: string, index: number) {
  window.setTimeout(() => {
    if (!tourActive || tourIndex !== index) return
    const aside = element('panel')
    const target = document.getElementById(id)
    if (!target || !aside.contains(target)) return
    const top = target.getBoundingClientRect().top - aside.getBoundingClientRect().top + aside.scrollTop - 86
    aside.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
  }, 160)
}

function showTourStep(index: number) {
  tourIndex = index
  tourElapsed = 0
  const step = tourSteps[index]
  element('tour-step').textContent = (index + 1) + ' / ' + tourSteps.length
  element('tour-title').textContent = step.title
  element('tour-text').textContent = step.text
  element('tour').dataset.step = String(index + 1)
  element('tour-progress').style.width = '0%'
  element('tour').querySelector<HTMLElement>('.tour-progress')?.setAttribute('aria-valuenow', '0')
  element('tour-pause').textContent = tourPaused ? '继续导览' : '暂停导览'
  element('tour-pause').setAttribute('aria-pressed', String(tourPaused))
  element('tour-next').textContent = index === tourSteps.length - 1 ? '完成' : '下一步'
  step.enter()
  if (step.focus) focusTourPanel(step.focus, index)
}

function tickTour(now: number) {
  tourFrame = 0
  if (!tourActive) return
  const delta = Math.min(.2, Math.max(0, (now - tourLast) / 1000))
  tourLast = now
  if (!tourPaused) {
    tourElapsed += delta
    const step = tourSteps[tourIndex]
    const progress = Math.min(1, tourElapsed / step.duration)
    element('tour-progress').style.width = (progress * 100).toFixed(1) + '%'
    element('tour').querySelector<HTMLElement>('.tour-progress')?.setAttribute('aria-valuenow', String(Math.round(progress * 100)))
    if (progress >= 1) {
      if (tourIndex + 1 < tourSteps.length) showTourStep(tourIndex + 1)
      else return finishTour(false)
    }
  }
  tourFrame = requestAnimationFrame(tickTour)
}

function startTour() {
  if (tourActive) return finishTour(true)
  changeMode('overview', true)
  tourActive = true
  tourPaused = false
  tourLast = performance.now()
  element('tour').hidden = false
  element('tour-start').setAttribute('aria-pressed', 'true')
  showTourStep(0)
  if (tourFrame) cancelAnimationFrame(tourFrame)
  tourFrame = requestAnimationFrame(tickTour)
}

function finishTour(reset: boolean) {
  if (!tourActive) return
  tourActive = false
  tourPaused = false
  if (tourFrame) cancelAnimationFrame(tourFrame)
  tourFrame = 0
  element('tour').hidden = true
  element('tour-start').setAttribute('aria-pressed', 'false')
  element('tour-progress').style.width = '0%'
  if (reset) changeMode('overview', true)
}

function nextTour() {
  if (!tourActive) return
  if (tourIndex + 1 >= tourSteps.length) return finishTour(false)
  showTourStep(tourIndex + 1)
}

function toggleTourPause() {
  if (!tourActive) return
  tourPaused = !tourPaused
  element('tour-pause').textContent = tourPaused ? '继续导览' : '暂停导览'
  element('tour-pause').setAttribute('aria-pressed', String(tourPaused))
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
    const point = state.selected && callPoints.get(state.selected)
    if (point) state.assistPoint = point
    selectIncident(event)
    if (event === 'pool') return startPoolTest()
    triggerAlert()
  }
  element('dismiss').onclick = () => pickDevice(null)
  element('hide-ui').onclick = () => cleanView(true)
  element('restore').onclick = () => cleanView(false)
  element('tour-start').onclick = startTour
  element('tour-pause').onclick = toggleTourPause
  element('tour-next').onclick = nextTour
  element('tour-exit').onclick = () => finishTour(true)
  document.addEventListener('pointerdown', event => {
    if (!tourActive) return
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('#tour, #tour-start')) return
    finishTour(true)
  }, true)
  element('pause').onclick = togglePause
  element('fullscreen').hidden = !document.fullscreenEnabled
  element('fullscreen').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { cleanView(true) }
  }
  document.addEventListener('fullscreenchange', () => readout('fullscreen', document.fullscreenElement ? '退出全屏' : '全屏'))
  window.addEventListener('keydown', event => {
    if (security.opened) return
    if(scene.life?.active)return scene.life.key(event)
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
    if(button?.dataset.mode==='life'){
      if(scene.life?.active)return
      changeMode('overview')
      cleanView(false)
      scene.beginLife()
      pressed('mode','life')
      return
    }
    if (button) changeMode(button.dataset.mode as Mode)
  })
  element('reset').addEventListener('click', () => changeMode(state.mode, true))
  cutaway.addEventListener('click', () => {
    state.cutaway = !state.cutaway
    if (!state.cutaway) state.layer = 'none'
    state.selected = null
    sync()
  })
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
      if (!state.selected) return sync()
      return sync()
    }
  })
  panel.addEventListener('click', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button')
    if (!button) return
    if (button.dataset.inspectAction) {
      const action = button.dataset.inspectAction
      if (action === 'window-mode') {
        setElderWindowMode(state, button.dataset.window as 'room4' | 'room1', button.dataset.mode as WindowMode)
        return sync()
      }
      if (action === 'window') {
        setWindowState(state, button.dataset.window as WindowId, button.dataset.open === 'true')
        return sync()
      }
      if (action === 'ac') {
        setAcMode(state, button.dataset.ac as AcId, button.dataset.mode as 'off' | 'cool' | 'heat')
        return sync()
      }
      if (action === 'call') {
        if (activeAlert(state)) return
        const point = callPoints.get(button.dataset.call ?? '')
        if (!point) return
        state.assistPoint = point
        selectIncident('assistance')
        return triggerAlert()
      }
      if (action === 'security') return openSecurity()
      if (action === 'focus') return focusSelected()
    }
    if (button.dataset.camera) return setView(button.dataset.camera)
    if (button.dataset.layer) return setLayer(button.dataset.layer as Layer)
    if (button.dataset.incident) return selectIncident(button.dataset.incident as Incident)
    if (button.dataset.assist) {
      if (activeAlert(state)) return
      if (state.assistPoint !== button.dataset.assist) state.alert = 'ready'
      state.assistPoint = button.dataset.assist as typeof state.assistPoint
      if (state.incident === 'assistance') {
        renderPanel()
        setView(eventInfo().view)
      } else sync()
      return
    }
    if (button.dataset.room) return setView(button.dataset.room)
    if (button.dataset.age) {
      const status = scene.ageFeature(button.dataset.age)
      readout('age-friendly-status', status)
      if (button.dataset.age === 'window1' || button.dataset.age === 'window2') {
        state.selected = button.dataset.age === 'window1' ? 'window:room4' : 'window:room1'
        sync()
      }
      const views: Record<string, string> = { seat: 'oldbath', sliding: 'room4', grab: 'oldbath', rounded: 'room4', window1: 'room4Window', window2: 'room1Window' }
      setView(button.dataset.age === 'routes' || button.dataset.age === 'walker' ? 'plan' : views[button.dataset.age] ?? 'overview')
      return
    }
    if (button.dataset.preset) {
      applyPreset(state, button.dataset.preset as Preset)
      return setView(button.dataset.preset === 'away' ? 'garage' : state.smartRoom)
    }
    if (button.dataset.env) {
      const key = button.dataset.env as EnvironmentDevice
      state.env[key] = !state.env[key]
      state.preset = null
      return sync()
    }
    if (button.dataset.presence) {
      const room = button.dataset.presence as SensorRoom
      state.presence[room] = !state.presence[room]
      return sync()
    }
    if (button.id === 'presence-auto') {
      state.presenceAuto = !state.presenceAuto
      return sync()
    }
    if (button.id === 'natural') {
      setRoomMode(state, 'living', state.roomModes.living === 'natural' ? 'home' : 'natural')
      return setView('living')
    }
    if (button.id === 'window-toggle') return toggleWindow('living')
    if (button.id === 'kitchen-window-toggle') return toggleWindow('kitchen')
    if (button.id === 'irrigation') {
      state.irrigating = !state.irrigating
      if (state.irrigating) return setView('harvest')
    }
    if (button.id === 'open-center') return openSecurity()
    if (button.id === 'panel-sound') return security.toggleSound()
    if (button.id === 'trigger-alert') return state.incident === 'pool' ? startPoolTest() : triggerAlert()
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
    if (button.dataset.sleep !== undefined) {
      if (state.roomModes[state.smartRoom] !== 'sleep') return
      const minutes = Number(button.dataset.sleep)
      state.sleepTimers ??= {}
      if (minutes > 0) state.sleepTimers[state.smartRoom] = Date.now() + minutes * 60000
      else delete state.sleepTimers[state.smartRoom]
      if (!Object.keys(state.sleepTimers).length) state.sleepTimers = undefined
      state.preset = null
    }
    sync()
  })
}

async function start() {
  renderPanel()
  try {
    scene = new HouseScene(element('scene'), element('room-labels'), {
      syncSecurity:()=>security.sync(),
      openSecurity,
      poolResult:risk=>{
        if (risk) return triggerAlert()
        sync()
        readout('pool-info','检测到成人陪同，未触发报警。')
      },
      leaveLife:layer=>{
        changeMode('overview')
        if(layer==='activity')scene.analysis.options.source='today'
        if(layer)setLayer(layer)
      },
      pick: pickDevice,
      zone: id => analysis?.focus(id),
      fps: value => {
        readout('fps', value + ' FPS')
        if(scene.life?.active)return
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
    await scene.load(state)
    analysis.clearActivity=()=>scene.life?.clearRecords()
    sync()
    events()
    setInterval(() => {
      const changed = settleSleepTimers(state)
      if (changed || state.sleepTimers) sync()
    }, 1000)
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
