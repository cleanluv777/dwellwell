import test from 'node:test'
import assert from 'node:assert/strict'
import {
  acIds, acMode, acUnits, activeAlert, alarmAction, applyPreset, assistance, energy, home, incidents, initialState, presets,
  environmentPower, hotBandWindows, lightingAt, power, runoff, sensorLightingAt, setAcMode, setOutdoorTemperature, setRoomMode, settleSleepTimers,
  setWindowState, windowState, setElderWindowMode, elderWindowMode, solarPosition, standardSource, standardStates, sunlight, weather, waterLevel,
} from '../src/simulation.ts'

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ≠ ' + b)

test('全屋预设覆盖三间房，手动覆盖只影响当前房间', () => {
  for (const preset of Object.keys(presets)) {
    const s = initialState()
    applyPreset(s, preset)
    const {living, primary, study} = s.roomModes
    assert.ok(home[living] && home[primary] && home[study])
    setRoomMode(s, 'primary', 'reading')
    assert.deepEqual(s.roomModes, {living, primary: 'reading', study})
    assert.equal(s.preset, null)
  }
})

test('离家后车库关闭，单独操作灯光不撤防，回家不自动开门', () => {
  const s = initialState()
  const original = energy(s).load
  applyPreset(s, 'away')
  assert.ok(s.armed && s.garageClosed)
  assert.ok(energy(s).load < original)
  near(energy(s).screens + energy(s).lights, 0)
  setRoomMode(s, 'living', 'cinema')
  assert.ok(s.armed)
  applyPreset(s, 'home')
  assert.ok(!s.armed && s.garageClosed)
})

test('观影屏幕、关灯开帘及水泵用电与基础负载分开计算', () => {
  const s = initialState()
  s.baseLoad = 1.2
  applyPreset(s, 'cinema')
  near(energy(s).screens, .25)
  near(energy(s).lights, .042)
  setRoomMode(s, 'living', 'natural')
  near(energy(s).screens, .09)
  near(energy(s).lights, .024)
  s.irrigating = true
  near(energy(s).load, 1.2 + .09 + .024 + .12 + .075)
})

test('每类安全事件均须先确认再解除，并允许再次触发', () => {
  for (const incident of Object.keys(incidents)) {
    const s = initialState()
    s.incident = incident
    alarmAction(s, 'confirm')
    assert.equal(s.alert, 'ready')
    alarmAction(s, 'trigger')
    alarmAction(s, 'clear')
    assert.equal(s.alert, 'pending')
    alarmAction(s, 'confirm')
    assert.ok(activeAlert(s))
    if (incident === 'garage') assert.equal(s.garageClosed, true)
    alarmAction(s, 'clear')
    assert.ok(!activeAlert(s))
    alarmAction(s, 'trigger')
    assert.equal(s.alert, 'pending')
  }
})

test('离家可联动关闭车库，仍需验门解除告警', () => {
  const s = initialState()
  s.incident = 'garage'
  alarmAction(s, 'trigger')
  applyPreset(s, 'away')
  assert.equal(s.alert, 'confirmed')
  assert.equal(s.garageClosed, true)
})

test('跨主题保留烟雾事件，关灶后减少 1.5 kW', () => {
  const s = initialState('safety')
  s.incident = 'smoke'
  alarmAction(s, 'trigger')
  s.mode = 'green'
  const before = energy(s).load
  applyPreset(s, 'home')
  assert.equal(s.alert, 'pending')
  alarmAction(s, 'confirm')
  near(before - energy(s).load, 1.5)
})

test('雨水只在雨天收集，暂停和储罐容量限制有效', () => {
  const s = initialState()
  s.rainfall = 24
  near(runoff(s), 0)
  s.weather = 'rain'
  near(runoff(s), 26.24)
  near(energy(s).solar, .624)
  near(waterLevel(s, 120, 1), 172.48)
  near(waterLevel(s, 490, 1), 500)
  s.paused = true
  near(waterLevel(s, 120, 60), 120)
  s.irrigating = true
  s.paused = false
  s.weather = 'sunny'
  near(waterLevel(s, 20, 1), 0)
})

test('检查所有天气、每六分钟的发电与用电平衡', () => {
  const s = initialState()
  near(sunlight(6).factor, 0)
  near(sunlight(18).factor, 0)
  near(energy(s).solar, 4.8)
  for (const sky of Object.keys(weather)) {
    s.weather = sky
    for (let tenth = 60; tenth <= 180; tenth++) {
      s.time = tenth / 10
      const result = energy(s)
      near(result.grid + result.solar, result.load + result.surplus)
      assert.equal(result.grid * result.surplus, 0)
    }
  }
})

test('同一时刻晴阴对比：晴天多发，阴天补电更多', () => {
  const s = initialState()
  const load = energy(s).load
  const sunny = power(s.time, 'sunny', load)
  const overcast = power(s.time, 'overcast', load)
  near(sunny.solar, 4.8)
  near(overcast.solar, 1.296)
  near(sunny.grid, 0)
  near(overcast.grid, load - 1.296)
  near(sunny.surplus, 4.8 - load)
  near(overcast.surplus, 0)
  assert.ok(sunny.solar - overcast.solar > 3.4)
  assert.ok(overcast.grid > sunny.grid)
  assert.equal(initialState().windowOpen, true)
})

test('室外温度分档联动十扇窗和十二台空调，餐厅空调冷档关闭，同一档内保留手动状态', () => {
  const s = initialState()
  assert.equal(s.outdoorTemp, 24)
  assert.ok(Object.values(s.windows).every(Boolean))
  assert.ok(acIds.every(id => acMode(s, id) === 'off'))

  setOutdoorTemperature(s, 17)
  assert.ok(Object.values(s.windows).every(open => !open))
  assert.ok(acIds.filter(id => id !== 'dining').every(id => acMode(s, id) === 'heat'))
  assert.equal(acMode(s, 'dining'), 'off')

  setOutdoorTemperature(s, 24)
  assert.ok(Object.values(s.windows).every(Boolean))
  assert.ok(acIds.every(id => acMode(s, id) === 'off'))

  s.windows.primary = false
  setAcMode(s, 'study', 'cool')
  setOutdoorTemperature(s, 25)
  assert.equal(s.windows.primary, false)
  assert.equal(acMode(s, 'study'), 'cool')

  setOutdoorTemperature(s, 27)
  assert.deepEqual(Object.entries(s.windows).filter(([, open]) => open).map(([id]) => id).sort(), [...hotBandWindows].sort())
  assert.ok(acIds.every(id => acMode(s, id) === 'cool'))
  assert.equal(s.env.cooling, true)
})

test('空调制冷、制热均计入设备功率', () => {
  const s = initialState()
  const base = energy(s).load
  setAcMode(s, 'primary', 'cool')
  setAcMode(s, 'study', 'heat')
  near(energy(s).load - base, acUnits.primary.power + acUnits.study.power)
})

test('环境设备与全屋用电和智能模式共享状态', () => {
  const s = initialState()
  const base = energy(s).load
  s.env.cooling = true
  near(energy(s).load - base, environmentPower.cooling)
  s.env.purifier = true
  near(energy(s).load - base, environmentPower.cooling + environmentPower.purifier)
  applyPreset(s, 'away')
  assert.equal(s.env.cooling, false)
  assert.equal(s.env.purifier, false)
  s.incident = 'smoke'
  alarmAction(s, 'trigger')
  assert.equal(s.env.cooking, true)
  alarmAction(s, 'confirm')
  assert.equal(s.env.cooking, false)
})

test('存在感应只驱动储物间、厨房和老人浴室感应灯，不改变三间房的主灯', () => {
  const s = initialState()
  const base = energy(s).load
  assert.equal(lightingAt(s, 'living').brightness, home.home.brightness)
  assert.ok(['service', 'kitchen', 'oldbath'].every(room => sensorLightingAt(s, room)))
  s.presence.service = false
  assert.equal(sensorLightingAt(s, 'service'), false)
  assert.equal(lightingAt(s, 'living').brightness, home.home.brightness)
  near(energy(s).load, base - .025)
  s.presenceAuto = false
  assert.ok(['service', 'kitchen', 'oldbath'].every(room => !sensorLightingAt(s, room)))
  assert.equal(lightingAt(s, 'living').brightness, home.home.brightness)
  near(energy(s).load, base - .075)
  s.presenceAuto = true
  near(energy(s).load, base - .025)
})

test('儿童房没有观影模式，全屋观影不会把儿童房切成观影', () => {
  const s = initialState()
  applyPreset(s, 'cinema')
  assert.equal(s.roomModes.living, 'cinema')
  assert.equal(s.roomModes.primary, 'cinema')
  assert.notEqual(s.roomModes.study, 'cinema')
  setRoomMode(s, 'study', 'cinema')
  assert.notEqual(s.roomModes.study, 'cinema')
})

test('双淋浴可独立开启，标准状态使用固定的不同天气窗帘', () => {
  const s = initialState()
  const base = energy(s).load
  s.env.shower = true
  near(energy(s).load, base + .35)
  s.env.showerOld = true
  near(energy(s).load, base + .70)
  applyPreset(s, 'away')
  assert.equal(s.env.shower, false)
  assert.equal(s.env.showerOld, false)
  assert.equal(standardStates.sunny.livingWindow, true)
  assert.equal(standardStates.rain.livingWindow, false)
  const standard = standardSource(s)
  assert.equal(standard.time, 12)
  assert.equal(standard.windowOpen, standardStates[s.weather].livingWindow)
  assert.equal(standard.kitchenWindowOpen, standardStates[s.weather].kitchenWindow)
  assert.ok(Object.values(standard.env).every(value => value === false))
})

test('睡眠定时到期后保持灯灭并打开窗帘', () => {
  const s = initialState()
  setRoomMode(s, 'study', 'sleep')
  assert.equal(lightingAt(s, 'study').brightness, 0)
  assert.equal(lightingAt(s, 'study').curtain, 0)
  s.sleepTimers = { study: 1000 }
  assert.equal(settleSleepTimers(s, 999), false)
  assert.equal(settleSleepTimers(s, 1000), true)
  assert.equal(lightingAt(s, 'study').brightness, 0)
  assert.equal(lightingAt(s, 'study').curtain, 100)
  assert.equal(s.sleepTimers, undefined)
  assert.equal(s.roomModes.study, 'sleep')
})

test('安全求助可切换五个房间与视点', () => {
  const s = initialState()
  for (const [id, point] of Object.entries({ room4: 'room4', room1: 'room1', room2: 'room2', room3: 'room3', oldbath: 'oldbath' })) {
    s.assistPoint = id
    const event = assistance(s)
    assert.equal(event.room, point)
    assert.equal(event.view, point)
    assert.equal(event.position.length, 3)
  }
})

test('两间老人房窗的内开、内倒、关闭三态都只按开窗参与环境', () => {
  const s = initialState()
  assert.deepEqual(s.windowModes, { room4: 'tilt', room1: 'tilt' })
  assert.equal(windowState(s, 'room4'), true)
  setElderWindowMode(s, 'room4', 'turn')
  assert.equal(elderWindowMode(s, 'room4'), 'turn')
  assert.equal(windowState(s, 'room4'), true)
  setElderWindowMode(s, 'room1', 'closed')
  assert.equal(elderWindowMode(s, 'room1'), 'closed')
  assert.equal(windowState(s, 'room1'), false)
  setWindowState(s, 'room4', false)
  assert.equal(elderWindowMode(s, 'room4'), 'closed')
  setWindowState(s, 'room1', true)
  assert.equal(elderWindowMode(s, 'room1'), 'tilt')
})

test('广州太阳位置随季节改变高度角和方位角', () => {
  const spring = solarPosition(12, 'spring')
  const summer = solarPosition(12, 'summer')
  const winter = solarPosition(12, 'winter')
  assert.ok(summer.elevation > spring.elevation && spring.elevation > winter.elevation)
  assert.notEqual(spring.azimuth, summer.azimuth)
  assert.ok(winter.factor > 0)
})
