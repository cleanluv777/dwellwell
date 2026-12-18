import { activeAlert, alerts, currentIncident, incidents, type State } from './simulation'
import { locationOf, message, readRecords, timeLabel, updateRecords, type AlarmRecord } from './security'
import './security.css'

const key = 'dwellwell.security.v1'
const el = (id:string) => document.getElementById(id)!
const statusText = {...alerts, reset:'演示已重置'}

class Announcer {
  private context?: AudioContext
  private pulses?: number
  private voice?: SpeechSynthesisUtterance
  private tones = new Set<OscillatorNode>()
  muted = false

  constructor() {
    const enable = () => this.enable()
    document.addEventListener('click', enable, true)
    document.addEventListener('keydown', enable, true)
    window.speechSynthesis?.getVoices()
  }

  enable() {
    if (this.muted || this.context?.state === 'running') return
    try {
      this.context ??= new AudioContext()
      void this.context.resume().catch(()=>{})
    } catch { /* 浏览器不提供音频时保留文字通知。 */ }
  }

  private chime() {
    const ctx = this.context
    if(!ctx || ctx.state !== 'running') return
    for (const [delay,hz] of [[0,740],[.22,988],[.44,740]]) {
      const tone = ctx.createOscillator(), amp = ctx.createGain()
      const t = ctx.currentTime + delay
      tone.frequency.value = hz
      amp.gain.setValueAtTime(0,t)
      amp.gain.linearRampToValueAtTime(.075,t+.015)
      amp.gain.exponentialRampToValueAtTime(.0001,t+.18)
      tone.connect(amp).connect(ctx.destination)
      this.tones.add(tone)
      tone.onended = () => { this.tones.delete(tone); tone.disconnect(); amp.disconnect() }
      tone.start(t)
      tone.stop(t+.2)
    }
  }

  play(text:string) {
    this.stop()
    if(this.muted) return
    this.chime()
    this.pulses = window.setInterval(()=>this.chime(),10000)
    const synth = window.speechSynthesis
    const unavailable = () => { el('sound-note').textContent = '中文语音不可用，请查看文字提醒' }
    if(!synth || !window.SpeechSynthesisUtterance) return unavailable()
    const speech = this.voice = new SpeechSynthesisUtterance('安全警告！'+text)
    const chinese = synth.getVoices().find(v=>/^zh[-_]CN/i.test(v.lang))
    if(chinese) speech.voice = chinese
    speech.lang = 'zh-CN'
    speech.rate = .98
    speech.onerror = () => { if(this.voice === speech) unavailable() }
    speech.onend = () => { if(this.voice === speech) this.voice = undefined }
    try { synth.speak(speech) } catch { unavailable() }
  }

  stop() {
    window.clearInterval(this.pulses)
    for(const tone of this.tones) tone.stop()
    if(this.voice) {
      this.voice = undefined
      window.speechSynthesis.cancel()
    }
  }
}

export class SecurityCenter {
  private records: AlarmRecord[] = []
  private sound = new Announcer()
  private previous = ''
  private timeout?: number
  private dialog: HTMLDialogElement

  constructor(private state:State, open:()=>void, resolve:()=>void, close:()=>void) {
    document.body.insertAdjacentHTML('beforeend', `
      <dialog id="security-center" aria-labelledby="security-title">
        <header><div><small>宜居四境　/　客厅</small><h2 id="security-title">全屋安全中控</h2></div>
          <button id="close-center" aria-label="关闭中控" autofocus>×</button></header>
        <div class="center-body">
          <article id="center-event" aria-live="polite">
            <div><strong id="center-label"></strong><span id="center-status"></span></div>
            <p id="center-location"></p><p id="center-message"></p>
            <button id="center-resolve"></button>
          </article>
          <div class="sound-row"><div><b>警报音与中文播报</b><small id="sound-note"></small></div>
            <button id="center-sound"></button></div>
          <h3>报警记录 <small id="history-count"></small></h3>
          <p id="history-note">最近 100 条记录保存在本机浏览器，时间为本地时间。</p>
          <ol id="alarm-history"></ol>
        </div>
      </dialog>`)
    document.querySelector('.viewport')!.insertAdjacentHTML('beforeend', `
      <aside id="family-phone" hidden aria-live="assertive">
        <button id="phone-open"><small>家庭成员手机 · 模拟通知 <time id="phone-time"></time></small>
          <strong id="phone-title"></strong><span id="phone-body"></span></button>
        <button id="phone-close" aria-label="收起通知">×</button>
      </aside>`)
    this.dialog = el('security-center') as HTMLDialogElement
    el('phone-close').onclick = () => { el('family-phone').hidden = true }
    el('phone-open').onclick = open
    el('close-center').onclick = () => this.dialog.close()
    el('center-resolve').onclick = resolve
    el('center-sound').onclick = () => this.toggleSound()
    this.dialog.onclose = close
    try {
      this.records = readRecords(localStorage.getItem(key))
      this.sound.muted = localStorage.getItem(key+'.mute') === '1'
    } catch { this.storageWarning() }
    const last = this.records[0]
    if(last && (last.status === 'pending' || last.status === 'confirmed')) {
      state.incident = last.incident
      state.assistPoint = last.point
      state.alarmAt = last.at
      state.alert = last.status
      if(state.incident==='garage') state.garageClosed = last.status==='confirmed'
      if(state.incident==='smoke') state.env.cooking = last.status==='pending'
    }
  }

  private storageWarning() {
    el('history-note').textContent = '本机存储不可用，本次变更仅在当前页面保留。'
  }

  get opened() { return this.dialog.open }

  open() {
    el('family-phone').hidden = true
    this.draw()
    this.dialog.showModal()
    this.dialog.scrollTop = 0
  }

  toggleSound() {
    this.sound.muted = !this.sound.muted
    this.sound.enable()
    try { localStorage.setItem(key+'.mute', this.sound.muted?'1':'0') } catch { this.storageWarning() }
    this.sound.stop()
    this.soundControls()
    if(!this.sound.muted && this.state.alert==='pending') this.sound.play(message(this.records[0]))
  }

  soundControls() {
    for(const id of ['center-sound','panel-sound']) {
      const b = document.getElementById(id)
      if(!b) continue
      b.textContent = this.sound.muted ? '开启声音' : '静音'
      b.setAttribute('aria-pressed',String(this.sound.muted))
    }
    el('sound-note').textContent = this.sound.muted ? '已静音，仍显示灯光和通知' : '确认报警后停止，语音使用系统中文语音包'
  }

  sync() {
    const s = this.state
    const token = [s.alarmAt,s.alert,s.incident,s.assistPoint].join('/')
    if(token===this.previous) return
    const before = JSON.stringify(this.records)
    updateRecords(this.records,s)
    this.previous = [s.alarmAt,s.alert,s.incident,s.assistPoint].join('/')
    if(before!==JSON.stringify(this.records)) {
      try { localStorage.setItem(key,JSON.stringify(this.records)) } catch { this.storageWarning() }
    }
    this.sound.stop()
    this.draw()
    const phone = el('family-phone')
    phone.hidden = true
    if(s.alert!=='pending') return
    const r = this.records[0]
    el('phone-title').textContent = incidents[r.incident].label+' · '+locationOf(r)
    el('phone-time').textContent = timeLabel(r.at)
    el('phone-body').textContent = message(r)
    phone.hidden = this.opened
    window.clearTimeout(this.timeout)
    this.timeout = window.setTimeout(()=>{ phone.hidden = true },8500)
    this.sound.play(message(r))
  }

  private draw() {
    const s = this.state, r = this.records[0], active = activeAlert(s)
    const event = currentIncident(s)
    el('center-event').dataset.status = s.alert
    el('center-label').textContent = active ? incidents[s.incident].label : '全屋监测正常'
    el('center-status').textContent = alerts[s.alert]
    el('center-location').textContent = active ? locationOf(r)+'　·　'+timeLabel(r.at,true) : '紧急求助　/　厨房烟雾　/　泳池　/　车库门'
    el('center-message').textContent = !active ? '当前没有待处理的报警。' :
      s.alert==='pending' ? message(r) : event.steps[1]
    el('center-resolve').hidden = !active
    el('center-resolve').textContent = s.alert==='pending' ? event.action : event.finish
    this.soundControls()
    el('history-count').textContent = this.records.length+' 条'
    const list = el('alarm-history')
    list.replaceChildren()
    if(!this.records.length) list.textContent = '暂无报警记录'
    for(const item of this.records) {
      const row = document.createElement('li')
      const title = document.createElement('strong'), status = document.createElement('b'), detail = document.createElement('small')
      title.textContent = incidents[item.incident].label+' · '+locationOf(item)
      status.textContent = statusText[item.status]
      status.dataset.status = item.status
      detail.textContent = timeLabel(item.at,true) + ' 触发' + (item.confirmed?'　'+timeLabel(item.confirmed)+' 确认':'') +
        (item.ended?'　'+timeLabel(item.ended)+(item.status==='reset'?' 重置':' 解除'):'')
      row.append(title,status,detail)
      if (item.status==='confirmed' || item.status==='cleared') {
        const result = document.createElement('small')
        const steps = incidents[item.incident].steps
        result.textContent = item.status==='confirmed' ? steps[1] : steps[2]
        row.append(result)
      }
      list.append(row)
    }
  }
}
