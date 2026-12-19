import { labels as actionNames } from './life/interaction'
import { devices, family, layerDefaults, palettes, type Metric, type Options, type Switch } from './layerData'
import { acIds, acMode, acUnits, airflowDoors, airflowMechanical, formatTime, layers, roomWindows, rooms, setAcMode, setOutdoorTemperature,
  solarPosition, standardStates, sunSeasons, ventilation, weather, windowIds, windowState,
  type AcId, type AcMode, type EnvironmentDevice, type Layer, type State, type SunSeason, type WindowId } from './simulation'
import { climateReference, comfortLabels, comfortStatus, formatTemperatureRange, standardReference, temperatureRangeNote } from './thermalAssumptions'
import type { LayerScene } from './layerScene'

const el = (id:string) => document.getElementById(id)!
const toggles:Record<Metric,Switch[]> = {
  temperature:['cooking'], humidity:['shower','showerOld','vent'], particles:['cooking','hood','purifier'], activity:[],
}
const notes = {
  sunlight: '拖动时间滑块改变太阳高度角和方位角；选择春分/夏至/秋分/冬至观察广州不同季节的室内直射光斑与阴影。',
  airflow: '全屋粒子显示空气从门窗进入、在房间之间流动并从另一侧或排风设备排出的路径。青色为室外自然进风，橙色为机械排风，紫色为空调送风，黄色为热压上升气流。',
  temperature: '设置室外温度，观察低温、适宜和高温三档的窗与空调默认联动；也可以单独开关每扇窗和每台空调。数值为参数灵敏度范围，用于粗略舒适判断，不是统计置信区间；边框颜色表示舒适、临界、偏冷、偏热。',
  humidity: '主卫淋浴与老人浴室淋浴可分别或同时打开，观察相应房间水雾。再开启排风；需要比较开窗时可回到局部分析使用客厅/厨房两扇窗。',
  particles: '粒子密度表示相对浓度。开启烹饪，再试试油烟机、客厅净化；需要开窗换气时可回到局部分析使用客厅/厨房两扇窗。',
  activity: '颜色越深，停留越集中。标签显示房间累计时长，未停留的房间留空。',
}
const name = {sunlight:'日照采光', airflow:'全屋气流', temperature:'室内温度', humidity:'相对湿度', particles:'PM2.5 浓度', activity:'活动热力'}
const icons = {
  sunlight:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/>',
  airflow:'<path d="M3 8c3-3 5 3 8 0s4-3 7 0M3 13c3-3 5 3 8 0s4-3 7 0M3 18c3-3 5 3 8 0s4-3 7 0"/>',
  temperature:'<path d="M9 13V5a3 3 0 0 1 6 0v8a5 5 0 1 1-6 0Z"/><path d="M12 8v9"/><circle cx="12" cy="17" r="1"/>',
  humidity:'<path d="M12 2C9 7 5 10 5 14a7 7 0 1 0 14 0c0-4-4-7-7-12Z"/><path d="M9 14q0 3 3 3"/>',
  particles:'<circle cx="7" cy="8" r="3"/><circle cx="16" cy="5" r="1.5"/><circle cx="16" cy="15" r="4"/><circle cx="6" cy="18" r="1.5"/>',
  activity:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
}
const choices = (key:string, pairs:string[][]) => '<div class="segmented">'+pairs.map(([value,label]) =>
  '<button data-'+key+'="'+value+'">'+label+'</button>').join('')+'</div>'
const toggle = (key:string,label:string) => '<button aria-label="'+label+'" data-switch="'+key+'">'+label+'</button>'
const pill = (key:string,label:string) => '<button type="button" role="switch" aria-label="'+label+'" class="pill-switch" data-switch="'+key+'"><span>'+label+'</span><i aria-hidden="true"></i></button>'
const acModeLabel:Record<AcMode,string> = { off:'关闭', cool:'制冷', heat:'制热' }
const acButtons = (state:State) => '<div class="switch-group ac-group"><h3>空调</h3><div class="ac-rows">'
  + acIds.map(id => '<div class="ac-row"><span>'+acUnits[id].label+'</span><div class="segmented ac-modes" role="group" aria-label="'+acUnits[id].label+'">'
    + (['off','cool','heat'] as AcMode[]).map(mode =>
      '<button type="button" data-ac="'+id+'" data-ac-mode="'+mode+'" aria-pressed="'+String(acMode(state,id)===mode)+'">'+acModeLabel[mode]+'</button>').join('')
    + '</div></div>').join('') + '</div></div>'
const outdoorControl = (state:State) => '<div class="switch-group"><div class="section-label"><label for="field-outdoor-temp">室外温度</label><output id="field-outdoor-temp-value">'
  + state.outdoorTemp.toFixed(0) + ' °C</output></div>'
  + '<input id="field-outdoor-temp" type="range" min="0" max="40" step="1" value="'+state.outdoorTemp+'">'
  + '<div class="range-labels"><span>0°C 低温</span><span>18–26°C 适宜</span><span>40°C 高温</span></div>'
  + '<p class="weather-note">切换温度区间时自动应用该档默认窗与空调；同一区间内可继续手动调整。</p></div>'

function sunPositionLabel(state:State) {
  const sun = solarPosition(state.time, state.sunSeason)
  const altitude = Math.round(sun.elevation * 180 / Math.PI)
  const azimuth = Math.round((sun.azimuth * 180 / Math.PI + 540) % 360)
  return altitude < 0
    ? '太阳在地平线下，当前时刻没有直射日照'
    : '太阳高度角 ' + altitude + '° · 方位角 ' + azimuth + '°（从北顺时针）'
}

function sunControls(state:State) {
  const time = formatTime(state.time)
  return `
    <div class="field-heading"><span><svg viewBox="0 0 24 24" aria-hidden="true">${icons.sunlight}</svg></span>
      <div><small>空间分析 · 模拟</small><h1>${name.sunlight}</h1></div>
      <button id="close-field" aria-label="关闭图层">×</button></div>
    <section class="panel-section field-actions">
      ${choices('metric',[['sunlight','采光'],['airflow','气流'],['particles','PM2.5'],['activity','活动']])}
      <p>${notes.sunlight}</p>
      <div class="section-label"><label for="field-time">时间</label><output id="field-clock">${time}</output></div>
      <input id="field-time" type="range" min="6" max="18" step=".1" value="${state.time}">
      <p id="sun-position" class="weather-note">${sunPositionLabel(state)}</p>
      <div class="section-label"><span>季节</span></div>
      ${choices('season', Object.entries(sunSeasons).map(([key, value]) => [key, value.label]))}
      <p class="weather-note">春分/夏至/秋分/冬至采用广州（23.17°N）典型日期。屋顶与部分外墙在视图中隐藏，但仍作为阴影遮挡体，阳光只会经门窗洞口进入室内。</p>
      <div class="section-label"><span>天气</span></div>
      ${choices('sky', Object.entries(weather).map(([key, value]) => [key, value.label]))}
      <div class="sun-legend" aria-label="直射日照与阴影图例">
        <span><i class="sun-swatch direct"></i>直射日照</span>
        <span><i class="sun-swatch shade"></i>阴影区</span>
      </div>
    </section>
    <section class="panel-section field-view">
      <div class="section-label"><h2>观察视角</h2></div>
      ${choices('perspective',[['plan','正交俯视'],['section','三维剖视']])}
      <div class="switches">${toggle('labels','标签')}</div>
    </section>
    <section class="panel-section">
      <details open><summary>模型说明</summary><p>时间滑块共用“模拟时间”。太阳高度角和方位角按广州纬度与季节日期计算。室内柔和补光使用按季节预计算的天空漫射系数；允许窗户过曝，直射光斑作为细节。本模式会关闭所有室内人工灯（房间主灯、感应灯和床头灯），但不改变窗帘和门窗状态；该演示用于设计比较，不是逐时照度或采光系数计算。</p></details>
    </section>`
}

const airToggle = (kind:'window'|'door'|'mech', id:string, label:string) =>
  '<button type="button" role="switch" class="pill-switch" data-air-'+kind+'="'+id+'" aria-pressed="false"><span>'+label+'</span><i aria-hidden="true"></i></button>'

function airflowControls(state:State) {
  const doorIds = Object.keys(airflowDoors) as (keyof typeof airflowDoors)[]
  return `
    <div class="field-heading"><span><svg viewBox="0 0 24 24" aria-hidden="true">${icons.airflow}</svg></span>
      <div><small>空间分析 · 实时</small><h1>${name.airflow}</h1></div>
      <button id="close-field" aria-label="关闭图层">×</button></div>
    <section class="panel-section field-actions">
      ${choices('metric',[['sunlight','采光'],['airflow','气流'],['particles','PM2.5'],['activity','活动']])}
      <p>${notes.airflow}</p>
      <div class="sun-legend airflow-legend" aria-label="气流颜色图例">
        <span><i class="air-swatch wind"></i>室外进风</span>
        <span><i class="air-swatch mech"></i>机械排风</span>
        <span><i class="air-swatch ac"></i>空调送风</span>
        <span><i class="air-swatch stack"></i>热压</span>
      </div>
      <div class="airflow-actions">
        <button type="button" data-air-all="windows-open">外窗全开</button>
        <button type="button" data-air-all="windows-close">外窗全关</button>
        <button type="button" data-air-all="doors-open">门全开</button>
        <button type="button" data-air-all="doors-close">门全关</button>
      </div>
      <details open><summary>外窗 ${windowIds.length} 扇</summary>
        <div class="window-switches">${windowIds.map(id => airToggle('window', id, roomWindows[id].label)).join('')}</div>
      </details>
      <details open><summary>门 ${doorIds.length} 扇</summary>
        <div class="window-switches">${doorIds.map(id => airToggle('door', id, airflowDoors[id].label)).join('')}</div>
      </details>
      <div class="section-label"><h3>机械通风</h3></div>
      <div class="switches">${Object.entries(airflowMechanical).map(([id, value]) => airToggle('mech', id, value.label)).join('')}</div>
      <p class="weather-note">空气初始全部门窗打开；气流使用独立状态，不会改动采光、PM2.5 或智能家居的门窗状态。</p>
    </section>
    <section class="panel-section field-view">
      <div class="section-label"><h2>观察视角</h2></div>
      ${choices('perspective',[['plan','正交俯视'],['section','三维剖视']])}
      <div class="switches">${toggle('labels','标签')}</div>
    </section>
    <section class="panel-section">
      <details open><summary>模型说明</summary><p>按广州夏季东南风作为默认自然进风方向：南/东侧开启窗为进风口，北/西侧开启窗和北向入户门为排风口。粒子沿房间与门洞组成的网络流动；关闭门窗会切断对应路径。卫生间排风、厨房油烟机为机械排风，空调送风为机械送风，热压为公共区上升气流。该演示用于解释通风路径，不是 CFD 或换气次数计算。</p></details>
    </section>`
}

function standardLine(state: State) {
  const std = standardStates[state.weather]
  const open = windowIds.filter(id => std.windows[id]).length
  return '标准状态 · ' + weather[state.weather].label + ' · 12:00 · 开窗 ' + open + '/' + windowIds.length
    + ' · 窗帘 客厅' + std.curtains.living + '% / 主卧' + std.curtains.primary + '% / 儿童房' + std.curtains.study + '%'
}

function standardMethod() {
  return '标准状态表（总览图层固定使用；舒适页可使用实时开关）：晴天 12:00 全部 10 扇窗开启；'
    + '多云 12:00 客厅、厨房、主卧、儿童房、两间老人房开启，两间老人卫、儿童房卫、主卧卫关闭；'
    + '阴天 12:00 全部关闭；雨天 12:00 全部关闭。窗帘 晴天 60/70/70%、多云 82/82/82%、阴天 90/90/90%、雨天 30/35/35%'
    + '（客厅/主卧/儿童房）。标准状态的环境设备全部关闭。温度、湿度、PM2.5 的房间值由窗、窗帘、天气、时间和房间内设备共同估算。'
}


function controls(layer:Metric,o:Options,detailed:boolean,state:State) {
  const activity = layer==='activity'
  const standard = !activity && !detailed
  const env = activity ? '' : detailed ? `
    ${layer==='temperature'?outdoorControl(state)+acButtons(state):''}
    <div class="switch-group"><h3>设备</h3>
      <div class="switches">${toggles[layer].map(key=>pill(key,devices[key])).join('')}</div></div>
    <p id="field-windows" class="weather-note"></p>
    <div class="section-label"><label for="field-time">日照与天气</label><output id="field-clock"></output></div>
    <input id="field-time" type="range" min="6" max="18" step=".1" value="12">
    ${choices('sky',Object.entries(weather).map(([key,v])=>[key,v.label]))}
    <button id="compare-field" class="wide-secondary"></button>
    <p id="compare-note" hidden>左侧保留此刻的数值，调整参数后拖动分界线比较。对比时隐藏粒子。</p>` : `
    <p class="weather-note" id="standard-state">${standardLine(state)}</p>
    ${choices('sky',Object.entries(weather).map(([key,v])=>[key,v.label]))}
    <p class="weather-note">总览图层按标准状态计算，不读取当前开关；需要逐个开窗/开淋浴并看详细数据，请到“舒适”页的空间分析。</p>`
  const members = activity ? choices('member', [['all','全家'], ...Object.entries(family)]) : ''
  const route = activity ? `
    <div class="route-controls">
      <div class="route-actions">
        <button id="play-route" type="button" class="wide-secondary" aria-pressed="false">回放路线</button>
        <button id="pause-route" type="button" class="wide-secondary" aria-pressed="false" disabled>暂停回放</button>
      </div>
      <div class="route-speed">
        <span>回放速度</span>
        ${choices('speed', [['8', '8×'], ['16', '16×'], ['32', '32×']])}
      </div>
      <div class="route-progress" role="progressbar" aria-label="活动路线回放进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="route-progress"></i></div>
      <p id="route-status">选择一位成员后可回放其活动路线。</p>
      <p id="route-note"></p>
    </div>` : ''
  const method = activity
    ? '热点按同一房间内的模拟停留秒数加权，距离越远，权重越低。局部色标上限为 180 秒。房间时长按所选成员的停留记录累加，占比按所选成员在全屋的总时长计算。'
    : '各房间用示例值和局部高斯分布估计。客厅、餐厅和厨房之间没有完整隔断，温度层按一个开放空间共享基准，烹饪、窗边日照和空调只在共享基准上形成局部梯度。'
      + (layer === 'temperature' ? temperatureRangeNote + ' ' + climateReference + ' ' + standardReference : '')
      + '标签取区域采样均值，色标两端封顶。任一房间开窗都会把室外空气混入该房间；客厅与厨房同时开窗时还会形成双窗对流。等值线间距 '
      + ({temperature:'1 °C',humidity:'5 个百分点',particles:'6 µg/m³'}[layer]) + '。' + standardMethod()
  return `
    <div class="field-heading"><span><svg viewBox="0 0 24 24" aria-hidden="true">${icons[layer]}</svg></span>
      <div><small>空间分析 · ${standard ? '标准状态' : '模拟'}</small><h1>${name[layer]}</h1></div>
      <button id="close-field" aria-label="关闭图层">×</button></div>
    <section class="panel-section field-actions">
      ${choices('metric',[['sunlight','采光'],['airflow','气流'],['particles','PM2.5'],['activity','活动']])}
      <p>${notes[layer]}</p>
      ${env}${activity?choices('source',[['family','家庭预设'],['today','玩家今天'],['all','生活累计']])+'<div id="activity-family">'+members+'</div><p id="life-summary"></p><button class="wide-secondary" id="clear-life">清除本次生活全部轨迹与统计</button>':''}${route}
    </section>
    <section class="panel-section field-view">
      <div class="section-label"><h2>观察视角</h2><span id="field-unit"></span></div>
      ${choices('perspective',[['plan','正交俯视'],['section','三维剖视']])}
      <div class="switches">${toggle('labels','标签')}${activity?'':toggle('contours','等值线')}
      ${layer==='particles'||layer==='humidity'?toggle('motion',layer==='particles'?'颗粒':'水雾'):''}</div>
      <div class="opacity-row"><label for="field-opacity">透明度</label>
        <input type="range" id="field-opacity" min="0" max="100" value="${100-o.opacity}"><output id="percent"></output></div>
    </section>
    ${detailed ? `<section class="panel-section">
      <div class="section-label"><h2>${activity?'停留时长':'房间均值'}</h2><small>点选房间查看详情</small></div>
      <div id="field-detail"></div>
      <div id="field-rooms">${rooms.map(r=>'<button data-zone="'+r.id+'"><span>'+r.name+'</span><i></i><b></b></button>').join('')}</div>
      <details><summary>模拟方法与数据范围</summary><p>${method}</p></details>
    </section>` : `<section class="panel-section">
      <details open><summary>模拟方法与数据范围</summary><p>${method}</p></details>
    </section>`}`
}

export class LayerPanel {
  clearActivity?:()=>void
  private root = el('analysis')
  private legend = el('legend')
  private divider = el('divider')
  private o:Options
  private active:Layer = 'none'
  private detailed = false
  private field:LayerScene
  private state:State
  private refresh:()=>void
  private history: number[][] = []
  private routeFrame = 0

  constructor(field:LayerScene,state:State,refresh:()=>void,select:(id:Layer)=>void,go:(id:string)=>void) {
    this.field = field
    this.o = field.options
    this.state = state
    this.refresh = refresh
    const o = this.o
    this.root.onclick = event => {
      const button = (event.target as HTMLElement).closest('button')
      if (!button) return
      const d = button.dataset
      if (d.metric) return select(d.metric as Layer)
      if (d.perspective) return go(d.perspective)
      if (d.zone) return this.focus(d.zone)
      if(d.source)o.source=d.source as Options['source']
      if(button.id==='clear-life'&&confirm('清除本次生活的所有日期、行为统计与轨迹？家庭预设和当前生活进度保留。'))this.clearActivity?.() // 确认只删除活动数据。
      if (d.speed) this.field.setActivitySpeed(Number(d.speed))
      if (d.member) {
        o.member = d.member as Options['member']
        this.field.stopActivityRoute()
      }
      if (d.sky) state.weather = d.sky as State['weather']
      if (d.season) state.sunSeason = d.season as SunSeason
      if (d.airWindow) {
        state.airflow.windows[d.airWindow as WindowId] = !state.airflow.windows[d.airWindow as WindowId]
      }
      if (d.airDoor) {
        state.airflow.doors[d.airDoor as keyof typeof airflowDoors] = !state.airflow.doors[d.airDoor as keyof typeof airflowDoors]
      }
      if (d.airMech) {
        state.airflow.mechanical[d.airMech as keyof typeof airflowMechanical] =
          !state.airflow.mechanical[d.airMech as keyof typeof airflowMechanical]
      }
      if (d.airAll) {
        const [what, mode] = d.airAll.split('-')
        const open = mode === 'open'
        if (what === 'windows') windowIds.forEach(id => { state.airflow.windows[id] = open })
        if (what === 'doors') Object.keys(airflowDoors).forEach(id => {
          state.airflow.doors[id as keyof typeof airflowDoors] = open
        })
      }
      if (d.ac && d.acMode) {
        setAcMode(state, d.ac as AcId, d.acMode as AcMode)
        state.preset = null
      }
      if (d.switch) {
        const key = d.switch as Switch|'motion'|'labels'|'contours'
        if (key === 'motion' || key === 'labels' || key === 'contours') {
          o[key] = !o[key]
        } else {
          state.env[key as EnvironmentDevice] = !state.env[key as EnvironmentDevice]
          state.preset = null
        }
      }
      switch (button.id) {
        case 'close-field': return select('none')
        case 'compare-field': o.comparing = !o.comparing; o.split = 50; break
        case 'play-route':
          if (o.member !== 'all') {
            if (this.field.activityPlaying) this.field.stopActivityRoute()
            else this.field.startActivityRoute(o.member)
          }
          break
        case 'pause-route':
          this.field.toggleActivityPause()
          break
      }
      refresh()
    }
    this.root.oninput = event => {
      const input = event.target as HTMLInputElement
      if (input.id==='field-time') state.time = input.valueAsNumber
      if (input.id==='field-outdoor-temp') setOutdoorTemperature(state, input.valueAsNumber)
      if (input.id==='field-opacity') o.opacity = 100-input.valueAsNumber
      refresh()
    }
    const grip = el('split-grip')
    const move = (value:number) => {
      o.split = Math.min(95,Math.max(5,value))
      this.divider.style.left = o.split+'%'
      field.setSplit(o.split)
    }
    grip.onpointerdown = e => grip.setPointerCapture(e.pointerId)
    grip.onpointermove = e => {
      if (!grip.hasPointerCapture(e.pointerId)) return
      const rect = this.divider.parentElement!.getBoundingClientRect()
      move(100*(e.clientX-rect.left)/rect.width)
    }
    grip.onkeydown = e => {
      if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
        e.preventDefault()
        move(o.split+(e.key==='ArrowRight'?3:-3))
      }
    }
    el('room-labels').onclick = event => {
      const zone = (event.target as HTMLElement).closest<HTMLElement>('[data-zone]')?.dataset.zone
      if (zone && this.active!=='none') this.focus(zone)
    }
  }

  focus(id:string) {
    this.o.focus = id===this.o.focus ? '' : id
    this.refresh()
  }

  reset() {
    Object.assign(this.o,layerDefaults())
    this.history = []
    this.field.stopActivityRoute()
    this.cancelRouteFrame()
  }

  private cancelRouteFrame() {
    if (this.routeFrame) cancelAnimationFrame(this.routeFrame)
    this.routeFrame = 0
  }

  private tickRoute = () => {
    this.routeFrame = 0
    if (this.active !== 'activity' || !this.field.activityPlaying) return this.paintRoute()
    this.paintRoute()
    this.routeFrame = requestAnimationFrame(this.tickRoute)
  }

  private paintRoute() {
    if (this.active !== 'activity') return
    const status = this.field.activityStatus
    const playing = this.field.activityPlaying
    const play = el('play-route') as HTMLButtonElement
    const pause = el('pause-route') as HTMLButtonElement
    play.disabled = this.o.member === 'all'
    play.textContent = playing ? '停止路线回放' : '回放路线'
    play.setAttribute('aria-pressed', String(playing))
    pause.disabled = !playing
    pause.textContent = status?.paused ? '继续回放' : '暂停回放'
    pause.setAttribute('aria-pressed', String(Boolean(status?.paused)))
    this.root.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === this.field.activitySpeedValue))
    })
    const bar = el('route-progress')
    const track = bar.parentElement
    if (!status) {
      bar.style.width = '0%'
      track?.setAttribute('aria-valuenow', '0')
      el('route-status').textContent = this.o.member === 'all'
        ? '选择一位成员后可回放其活动路线。' : '点击回放，查看停留顺序'
      el('route-note').textContent = this.o.member === 'all'
        ? '' : family[this.o.member] + '路线 · 圆环越大停留越久'
      return
    }
    const percent = Math.min(100, Math.max(0, status.progress * 100))
    bar.style.width = percent.toFixed(1) + '%'
    track?.setAttribute('aria-valuenow', Math.round(percent).toString())
    const room = rooms.find(candidate => candidate.id === status.room)?.name ?? '房间'
    el('route-status').textContent = (status.paused ? '已暂停 · ' : '')
      + (status.moving ? '前往 ' + room : '当前 ' + room + ' · 停留 ' + Math.round(status.seconds) + ' 秒')
    el('route-note').textContent = family[status.member] + '路线 · 圆环越大停留越久 · ' + status.speed + '× 循环播放'
  }

  update(view:string) {
    const s = this.state, o = this.o, layer = s.layer
    const detailed = s.mode === 'comfort' || layer === 'activity'
    const changed = this.active!==layer || this.detailed!==detailed
    if (changed) this.field.stopActivityRoute()
    if (layer !== 'activity') this.cancelRouteFrame()
    this.active = layer
    this.detailed = detailed
    const off = layer==='none'
    this.root.hidden = this.legend.hidden = off
    el('content').hidden = !off
    this.divider.hidden = off || !o.comparing
    this.divider.style.left = o.split+'%'
    if (changed) el('panel').scrollTop = 0
    if (off) { if (changed) this.root.replaceChildren(); return }
    if (layer === 'airflow') {
      this.legend.hidden = true
      this.divider.hidden = true
      if (changed) {
        this.history = []
        this.root.innerHTML = airflowControls(s)
        this.root.style.setProperty('--accent', '#2f8e92')
      }
      for (const [key, value] of Object.entries({ metric: layer, perspective: view })) {
        this.root.querySelectorAll<HTMLButtonElement>('[data-' + key + ']').forEach(button =>
          button.setAttribute('aria-pressed', String(button.dataset[key] === value)))
      }
      const labels = this.root.querySelector<HTMLButtonElement>('[data-switch="labels"]')
      labels?.setAttribute('aria-pressed', String(o.labels))
      labels?.setAttribute('aria-checked', String(o.labels))
      this.root.querySelectorAll<HTMLButtonElement>('[data-air-window]').forEach(button =>
        button.setAttribute('aria-pressed', String(s.airflow.windows[button.dataset.airWindow as WindowId])))
      this.root.querySelectorAll<HTMLButtonElement>('[data-air-door]').forEach(button =>
        button.setAttribute('aria-pressed', String(s.airflow.doors[button.dataset.airDoor as keyof typeof airflowDoors])))
      this.root.querySelectorAll<HTMLButtonElement>('[data-air-mech]').forEach(button =>
        button.setAttribute('aria-pressed', String(s.airflow.mechanical[button.dataset.airMech as keyof typeof airflowMechanical])))
      return
    }
    if (layer === 'sunlight') {
      this.legend.hidden = true
      this.divider.hidden = true
      if (changed) {
        this.history = []
        this.root.innerHTML = sunControls(s)
        this.root.style.setProperty('--accent', '#bd7a1e')
      }
      for (const [key, value] of Object.entries({ metric: layer, season: s.sunSeason, sky: s.weather, perspective: view })) {
        this.root.querySelectorAll<HTMLButtonElement>('[data-' + key + ']').forEach(button =>
          button.setAttribute('aria-pressed', String(button.dataset[key] === value)))
      }
      const labels = this.root.querySelector<HTMLButtonElement>('[data-switch="labels"]')
      labels?.setAttribute('aria-pressed', String(o.labels))
      labels?.setAttribute('aria-checked', String(o.labels))
      const input = document.getElementById('field-time') as HTMLInputElement | null
      if (input) input.valueAsNumber = s.time
      const clock = document.getElementById('field-clock')
      if (clock) clock.textContent = formatTime(s.time)
      const position = document.getElementById('sun-position')
      if (position) position.textContent = sunPositionLabel(s)
      return
    }
    const activity = layer==='activity'
    const {min,max,unit,name:label} = layers[layer]
    if (changed) {
      this.history = []
      this.root.innerHTML = controls(layer,o,detailed,s)
      this.root.style.setProperty('--accent',({sunlight:'#bd7a1e',temperature:'#b75b25',humidity:'#226ca4',particles:'#19755d',activity:'#a55913'})[layer])
      this.legend.innerHTML = '<b>'+label+' · '+(detailed?'模拟':'标准状态')+'</b><div class="color-ramp"></div><div class="range-labels"><span>'+min+' '+unit+'</span><span>'+max+'+ '+unit+'</span></div>'
      this.legend.querySelector<HTMLElement>('.color-ramp')!.style.background = 'linear-gradient(to right,'+palettes[layer].join(',')+')'
    }
    for (const [key,value] of Object.entries({metric:layer,source:o.source,member:o.member,sky:s.weather,perspective:view,zone:o.focus})) {
      this.root.querySelectorAll<HTMLButtonElement>('[data-'+key+']').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[key]===value)))
    }
    this.root.querySelectorAll<HTMLButtonElement>('[data-switch]').forEach(b=>{
      const key = b.dataset.switch as keyof Options|EnvironmentDevice
      const value = key in this.state.env
        ? this.state.env[key as EnvironmentDevice] : o[key as keyof Options]
      b.setAttribute('aria-pressed',String(value))
      b.setAttribute('aria-checked',String(value))
      b.disabled = b.dataset.switch==='motion' && o.comparing
    })
    this.root.querySelectorAll<HTMLButtonElement>('[data-ac]').forEach(b=>{
      b.setAttribute('aria-pressed', String(acMode(s, b.dataset.ac as AcId) === b.dataset.acMode))
    })
    const outdoorValue = document.getElementById('field-outdoor-temp-value')
    if (outdoorValue) outdoorValue.textContent = s.outdoorTemp.toFixed(0) + ' °C'
    const outdoorInput = document.getElementById('field-outdoor-temp') as HTMLInputElement | null
    if (outdoorInput) outdoorInput.valueAsNumber = s.outdoorTemp
    if(activity){
      const h=o.source==='family'?undefined:o.logs?.[o.source]
      el('activity-family').hidden=o.source!=='family'
      el('clear-life').hidden=!h
      el('life-summary').textContent=o.source==='family'?'':h?
        Object.entries(h.actions).sort((a,b)=>b[1]-a[1]).slice(0,6).map(([id,t])=>(actionNames[id]??'活动')+' '+(t/60).toFixed(1)+' 分').join(' · ')||'暂无活动':
        '尚未载入生活记录，请先进入模拟生活。' // 按秒数排序展示前六项，用分钟显示。
    }
    if (!activity && detailed) {
      const compare = document.getElementById('compare-field') as HTMLButtonElement | null
      if (compare) {
        compare.textContent = o.comparing?'结束对比':'保存当前状态并对比'
        compare.setAttribute('aria-pressed',String(o.comparing))
      }
      const note = document.getElementById('compare-note')
      if (note) note.hidden = !o.comparing
      if (document.getElementById('field-clock')) {
        el('field-clock').textContent = formatTime(s.time)
        ;(el('field-time') as HTMLInputElement).valueAsNumber = s.time
      }
    }
    el('field-unit').textContent = activity ? '' : unit
    if (!activity && detailed) {
      const air = ventilation(s)
      const open = windowIds.filter(id => windowState(s, id))
      el('field-windows').textContent = open.length
        ? '开窗 ' + open.length + '/' + windowIds.length + '：' + open.map(id => roomWindows[id].label).join('、')
          + (air.windows ? ' · 换气 ' + air.rate.toFixed(1) + ' 次/h' : '')
        : '全部窗户关闭。可在本页打开任意房间的窗户，或回到“舒适”页观察采光与气流。'
    }
    const standard = document.getElementById('standard-state')
    if (standard) standard.textContent = !activity && !detailed ? standardLine(s) : ''
    el('percent').textContent = (100-o.opacity)+'%'
    if (!detailed) return this.cancelRouteFrame()
    const data = this.field.readings
    const values = rooms.map(r=>data.get(r.id)!.value)
    if (layer==='particles' && (!this.history.length || values.some((v,i)=>v!==this.history.at(-1)![i]))) {
      this.history.push(values)
      if (this.history.length>12) this.history.shift()
    }
    const total = values.reduce((sum, value) => sum + value, 0)
    const top = Math.max(...values)
    const selected = o.focus || rooms[values.indexOf(top)].id
    const precision = layer==='temperature'?1:0
    for (const [i,room] of rooms.entries()) {
      const d = data.get(room.id)!
      const row = this.root.querySelector<HTMLElement>('[data-zone="'+room.id+'"]')!
      const range = layer==='temperature' ? d.temperatureRange : undefined
      const previousRange = layer==='temperature' ? d.previousRange : undefined
      const numberText = range ? formatTemperatureRange(range, '') : d.value.toFixed(precision)
      const previousText = previousRange ? formatTemperatureRange(previousRange, '') : d.previous.toFixed(precision)
      row.querySelector('b')!.textContent = (o.comparing ? previousText+' → ':'')+numberText+' '+unit
      if (activity) row.style.order = String(-d.value)
      const bar = row.querySelector('i')!
      bar.style.setProperty('--width',Math.min(100,100*Math.max(0,d.value-min)/Math.max(1,(activity?top:max)-min))+'%')
      if (room.id!==selected) continue
      if (activity) {
        const share = total ? Math.round(100 * d.value / total) : 0
        const who = o.source!=='family'?'玩家室内':o.member === 'all' ? '全家' : family[o.member]
        el('field-detail').innerHTML = '<b>'+room.name+' · '+d.value.toFixed(0)+' 秒</b><span>占'+who+'总时长 '+share+'%</span>'
        continue
      }
      const text = range
        ? '范围 '+formatTemperatureRange(range)+' · '+comfortLabels[comfortStatus(range)]+' · 均值 '+d.value.toFixed(precision)+' · 峰值 '+d.peak.toFixed(precision)+' '+unit
        : '均值 '+d.value.toFixed(precision)+' · 峰值 '+d.peak.toFixed(precision)+' '+unit
      const series = this.history.length > 1 ? this.history.map((v,j)=> (3+194*j/(this.history.length-1))+','+(31-28*Math.min(1,v[i]/48))).join(' ') : ''
      el('field-detail').innerHTML = '<b>'+room.name+'</b>　'+text+
        (this.history.length>1?'<svg viewBox="0 0 200 34" aria-label="最近各次调整的房间均值"><polyline points="'+series+'" fill="none" stroke="currentColor" stroke-width="2"/></svg>最近 '+this.history.length+' 次模拟读数':'')
    }
    if (!activity) return this.cancelRouteFrame()
    this.paintRoute()
    if (!this.field.activityPlaying) return this.cancelRouteFrame()
    if (!this.routeFrame) this.routeFrame = requestAnimationFrame(this.tickRoute)
  }
}
