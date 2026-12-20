import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

let server, browser, page

before(async () => {
  server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false },
    plugins: [{
      name: 'enhancement-test',
      transform(code, id) {
        if (id.endsWith('/src/main.ts')) return code + '\nwindow.readEnhancements = () => ({ scene, state })'
      },
    }],
  })
  await server.listen()
  browser = await chromium.launch({ channel: process.env.WALK_BROWSER || 'msedge', args: ['--enable-unsafe-swiftshader'] })
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(30000)
})

after(async () => {
  await browser?.close()
  await server?.close()
})

async function open() {
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('html[data-ready=true]')
}

async function projectDevice(id, fraction = .5) {
  return page.evaluate(([id, fraction]) => {
    const { scene } = window.readEnhancements()
    const root = [...scene.selectable.entries()].find(([, value]) => value === id)?.[0]
    if (!root) return null
    const box = scene.bounds.clone().setFromObject(root)
    const point = scene.focusPoint.clone()
    point.set(box.min.x + (box.max.x - box.min.x) * fraction, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2)
    point.project(scene.camera)
    const rect = scene.renderer.domElement.getBoundingClientRect()
    return { x: rect.left + (point.x + 1) / 2 * rect.width, y: rect.top + (1 - point.y) / 2 * rect.height }
  }, [id, fraction])
}

test('晴阴对比卡显示同一时刻的发电、补电与富余', async () => {
  await open()
  await page.click('[data-mode="green"]')
  await page.waitForFunction(() => document.getElementById('compare-sunny-solar')?.textContent === '4.80')
  assert.equal(await page.locator('#compare-overcast-solar').innerText(), '1.30')
  assert.equal(await page.locator('#compare-sunny-grid').innerText(), '0.00 kW')
  assert.equal(await page.locator('#compare-overcast-grid').innerText(), '1.85 kW')
  assert.equal(await page.locator('#compare-sunny-surplus').innerText(), '1.65 kW')
  assert.equal(await page.locator('#compare-overcast-surplus').innerText(), '0.00 kW')
  assert.match(await page.locator('#weather-comparison').innerText(), /晴天比阴天多发 3\.50 kW/)
  const sunny = await page.locator('#compare-sunny-bar').evaluate(el => parseFloat(el.style.width))
  const overcast = await page.locator('#compare-overcast-bar').evaluate(el => parseFloat(el.style.width))
  assert.ok(sunny > overcast)
})

test('余电上网与电网补电流线随天气切换，退出绿色模式后隐藏', async () => {
  await open()
  const gridFlows = () => page.evaluate(() => {
    const { scene } = window.readEnhancements()
    return { supply: scene.gridFlow.group.visible, surplus: scene.exportFlow.group.visible }
  })
  await page.click('[data-mode="green"]')
  assert.match(await page.locator('.lines-legend').innerText(), /余电上网/)
  assert.deepEqual(await gridFlows(), { supply: false, surplus: true })
  await page.click('[data-weather="overcast"]')
  assert.deepEqual(await gridFlows(), { supply: true, surplus: false })
  await page.click('[data-mode="comfort"]')
  assert.deepEqual(await gridFlows(), { supply: false, surplus: false })
})

test('恢复旧版温度面板的窗户与窗扇联动', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="temperature"]')
  await page.waitForSelector('#analysis [data-window]')
  assert.equal(await page.locator('#analysis [data-window]').count(), 10)
  assert.equal(await page.locator('#analysis [data-window="living"]').getAttribute('aria-pressed'), 'true')
  await page.click('#analysis [data-window="living"]')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  await page.click('#analysis [data-window="kitchen"]')
  await page.waitForFunction(() => !window.readEnhancements().state.kitchenWindowOpen)
  await page.click('#analysis [data-window="living"]')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.evaluate(() => Boolean(window.readEnhancements().scene.model.getObjectByName('KitchenAC'))), true)
  await page.waitForFunction(() => window.readEnhancements().scene.windowSash.rotation.y < -0.8)
  await page.click('#analysis [data-window="living"]')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  await page.waitForFunction(() => window.readEnhancements().scene.windowSash.rotation.y > -0.1)
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.ventIn.group.visible), false)
})

test('活动路线只在选中成员后播放，切换成员会停止回放', async () => {
  await open()
  await page.click('[data-layer="activity"]')
  await page.waitForSelector('#play-route')
  assert.match(await page.locator('#route-status').innerText(), /选择一位成员/)
  assert.equal(await page.locator('#play-route').isDisabled(), true)

  await page.click('[data-member="senior"]')
  assert.equal(await page.locator('#play-route').isDisabled(), false)
  assert.match(await page.locator('#route-note').innerText(), /老人1路线/)
  await page.click('#play-route')
  await page.waitForFunction(() => window.readEnhancements().scene.analysis.activityPlaying)
  assert.equal(await page.locator('#play-route').innerText(), '停止路线回放')
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.analysis.activeRoute.group.visible), true)

  await page.click('[data-member="adult"]')
  await page.waitForFunction(() => !window.readEnhancements().scene.analysis.activityPlaying)
  assert.equal(await page.locator('#play-route').innerText(), '回放路线')
  assert.match(await page.locator('#route-note').innerText(), /成人路线/)
})

test('活动路线显示当前房间和进度，可暂停并切换倍速', async () => {
  await open()
  await page.click('[data-layer="activity"]')
  await page.waitForSelector('#play-route')
  await page.click('[data-member="adult"]')
  assert.equal(await page.locator('#pause-route').isDisabled(), true)
  await page.click('[data-speed="32"]')
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.analysis.activitySpeedValue), 32)
  assert.equal(await page.locator('[data-speed="32"]').getAttribute('aria-pressed'), 'true')
  await page.click('#play-route')
  await page.waitForFunction(() => window.readEnhancements().scene.analysis.activityPlaying)
  await page.waitForFunction(() => window.readEnhancements().scene.analysis.activityStatus?.time !== undefined)
  assert.match(await page.locator('#route-status').innerText(), /当前|前往/)
  await page.waitForFunction(() => parseFloat(document.querySelector('#route-progress').style.width) > 0)
  assert.match(await page.locator('#route-note').innerText(), /32×/)

  await page.click('#pause-route')
  await page.waitForFunction(() => window.readEnhancements().scene.analysis.activityStatus.paused)
  assert.equal(await page.locator('#pause-route').innerText(), '继续回放')
  assert.match(await page.locator('#route-status').innerText(), /已暂停/)
  const paused = await page.locator('#route-progress').evaluate(el => el.style.width)
  await page.waitForTimeout(450)
  assert.equal(await page.locator('#route-progress').evaluate(el => el.style.width), paused)
  await page.click('#pause-route')
  await page.waitForFunction(() => !window.readEnhancements().scene.analysis.activityStatus.paused)
  assert.equal(await page.locator('#pause-route').innerText(), '暂停回放')

  for (const speed of ['8', '16', '32']) {
    await page.click('[data-speed="' + speed + '"]')
    assert.equal(await page.evaluate(() => window.readEnhancements().scene.analysis.activitySpeedValue), Number(speed))
    assert.equal(await page.locator('[data-speed="' + speed + '"]').getAttribute('aria-pressed'), 'true')
    assert.match(await page.locator('#route-note').innerText(), new RegExp(speed + '×'))
  }
})

test('活动分析移除旧来源，按范本生成并支持重新生成', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="activity"]')
  await page.waitForSelector('#regenerate-activity')
  assert.deepEqual(await page.locator('#analysis [data-member]').allTextContents(),
    ['全家', '老人1', '老人2', '成人', '儿童'])
  assert.equal(await page.locator('#analysis [data-source]').count(), 0)
  assert.equal(await page.locator('#life-summary, #clear-life').count(), 0)
  assert.equal(await page.evaluate(() => document.querySelector('#room-labels [data-zone="living"] strong') === null), true)
  await page.click('[data-member="senior2"]')
  assert.match(await page.locator('#route-note').innerText(), /老人2路线/)
  await page.click('#regenerate-activity')
  await page.waitForFunction(() => document.querySelector('#analysis [data-member="all"]')?.getAttribute('aria-pressed') === 'true')
  assert.equal(await page.locator('#play-route').isDisabled(), true)
})

test('3D 点击只选中并显示详情，操作由详情按钮触发', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="temperature"]')
  await page.waitForSelector('#analysis [data-window]')
  await page.click('#analysis [data-window="living"]')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  await page.click('#analysis [data-window="kitchen"]')
  await page.waitForFunction(() => !window.readEnhancements().state.kitchenWindowOpen)
  await page.click('[data-camera="window"]')
  await page.waitForTimeout(900)
  const windowPoint = await projectDevice('window', .375)
  assert.ok(windowPoint, '应能定位到客厅窗扇')
  await page.mouse.click(windowPoint.x, windowPoint.y)
  await page.waitForFunction(() => window.readEnhancements().state.selected === 'window')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.windowOpen), false)
  assert.equal(await page.locator('#device-detail h2').innerText(), '客厅南向窗')
  await page.click('[data-inspect-action="window"][data-window="living"][data-open="true"]')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('#view-title').innerText(), '客厅南窗')

  await page.click('[data-mode="safety"]')
  await page.waitForTimeout(900)
  const callPoint = await projectDevice('call')
  assert.ok(callPoint, '应能定位到呼叫按钮')
  await page.mouse.click(callPoint.x, callPoint.y)
  await page.waitForFunction(() => window.readEnhancements().state.selected === 'call')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.alert), 'ready')
  assert.equal(await page.locator('#device-detail h2').innerText(), '老人房1床头紧急呼叫器')
  await page.click('[data-inspect-action="call"]')
  await page.waitForFunction(() => window.readEnhancements().state.alert === 'pending')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.incident), 'assistance')
  assert.equal(await page.locator('#alert-state').innerText(), '报警待处理')
})

test('两间老人房窗三态、主卧卫平开门和对象详情', async () => {
  await open()
  await page.selectOption('#device-list', 'window:room4')
  await page.waitForSelector('#device-detail [data-inspect-action="window-mode"]')
  assert.equal(await page.locator('#device-detail [data-inspect-action="window-mode"]').count(), 3)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.windowModes.room4), 'tilt')
  await page.click('[data-inspect-action="window-mode"][data-mode="turn"]')
  await page.waitForFunction(() => window.readEnhancements().state.windowModes.room4 === 'turn')
  await page.waitForFunction(() => window.readEnhancements().scene.model.getObjectByName('Room4TurnPivotLeft').rotation.y < -1)
  assert.deepEqual(await page.evaluate(() => {
    const scene = window.readEnhancements().scene
    return {
      hinge: scene.model.getObjectByName('Room4HingePinsLeft').visible,
      bearing: scene.model.getObjectByName('Room4BearingPinsLeft').visible,
      stay: scene.model.getObjectByName('Room4StayLeft').visible,
    }
  }), { hinge: true, bearing: false, stay: false })
  await page.click('[data-inspect-action="window-mode"][data-mode="tilt"]')
  await page.waitForFunction(() => window.readEnhancements().state.windowModes.room4 === 'tilt')
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.model.getObjectByName('Room4StayLeft').visible), true)
  await page.click('[data-inspect-action="window-mode"][data-mode="closed"]')
  await page.waitForFunction(() => window.readEnhancements().state.windowModes.room4 === 'closed')
  await page.waitForFunction(() => Math.abs(window.readEnhancements().scene.model.getObjectByName('Room4TurnPivotLeft').rotation.y) < .05)

  await page.selectOption('#device-list', 'door:primary_bath')
  await page.waitForFunction(() => window.readEnhancements().state.selected === 'door:primary_bath')
  assert.match(await page.locator('#device-detail').innerText(), /主卧 ↔ 主卧卫门/)
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="airflow"]')
  await page.waitForSelector('#analysis [data-air-door="primary_bath"]')
  await page.waitForTimeout(700)
  assert.ok(await page.evaluate(() => Math.abs(window.readEnhancements().scene.model.getObjectByName('DoorPivot005').rotation.y) > 1))
  await page.click('#analysis [data-air-door="primary_bath"]')
  await page.waitForFunction(() => !window.readEnhancements().state.airflow.doors.primary_bath)
  await page.waitForFunction(() => Math.abs(window.readEnhancements().scene.model.getObjectByName('DoorPivot005').rotation.y) < .05)
})

test('装饰家具和普通墙面开关也有可点击详情', async () => {
  await open()
  assert.equal(await page.evaluate(() => Boolean(
    window.readEnhancements().scene.selectable.get(window.readEnhancements().scene.model.getObjectByName('HallLightSwitch')),
  )), true)
  await page.click('#section')
  await page.waitForTimeout(500)
  const point = await page.evaluate(() => {
    const { scene } = window.readEnhancements()
    const root = scene.model.getObjectByName('Room4ElderWardrobe')
    const box = scene.bounds.clone().setFromObject(root)
    const point = scene.focusPoint.clone()
    point.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2)
    point.project(scene.camera)
    const rect = scene.renderer.domElement.getBoundingClientRect()
    return { x: rect.left + (point.x + 1) / 2 * rect.width, y: rect.top + (1 - point.y) / 2 * rect.height }
  })
  await page.mouse.click(point.x, point.y)
  await page.waitForFunction(() => window.readEnhancements().state.selected?.startsWith('decor:'))
  assert.ok((await page.locator('#device-detail').innerText()).trim().length > 0)
})

test('日照采光面板不显示温度、空调和窗户控制', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  assert.equal(await page.locator('#spatial-analysis [data-layer="temperature"]').count(), 1)
  assert.equal(await page.locator('#spatial-analysis [data-layer="sunlight"]').count(), 1)
  assert.equal(await page.locator('#shortcuts [data-layer="temperature"]').count(), 1)
  assert.equal(await page.locator('#shortcuts [data-layer="sunlight"]').count(), 1)
  assert.equal(await page.locator('#layer option[value="temperature"]').count(), 1)
  assert.equal(await page.locator('#layer option[value="sunlight"]').count(), 1)
  await page.click('#spatial-analysis [data-layer="sunlight"]')
  await page.waitForSelector('#field-time')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.layer), 'sunlight')
  assert.equal(await page.locator('#analysis [data-window]').count(), 0)
  assert.equal(await page.locator('#analysis [data-ac]').count(), 0)
  assert.equal(await page.locator('#field-outdoor-temp').count(), 0)
  assert.equal(await page.locator('#analysis [data-season]').count(), 4)
  assert.equal(await page.locator('#analysis [data-sky]').count(), 4)
  assert.equal(await page.locator('#analysis [data-switch="labels"]').count(), 1)
  assert.equal(await page.locator('#analysis #field-rooms').count(), 0)
  assert.match(await page.locator('#sun-position').innerText(), /太阳高度角/)
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.shadowShell.visible), true)
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.deck.get('Roof').visible), false)
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.deck.get('SouthFacade').visible), false)
  await page.waitForFunction(() => {
    const s = window.readEnhancements().scene
    return [
      ...s.roomLights.map(room => room.light.intensity),
      ...s.sensorLights.map(room => room.light.intensity),
      ...s.bedside.map(light => light.intensity),
    ].every(intensity => intensity === 0)
  })
  await page.click('#close-field')
  await page.waitForFunction(() => window.readEnhancements().scene.roomLights.some(room => room.light.intensity > 1))
})

test('日照采光的时间与季节改变太阳方向和室内光影', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="sunlight"]')
  await page.waitForSelector('#field-time')
  const sunAt = () => page.evaluate(() => window.readEnhancements().scene.sun.position.toArray())
  const noon = await sunAt()
  const noonColor = await page.evaluate(() => window.readEnhancements().scene.sun.color.toArray())
  await page.locator('#field-time').evaluate(el => {
    el.value = '9'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForFunction(() => window.readEnhancements().state.time === 9)
  const morning = await sunAt()
  assert.notDeepEqual(morning, noon)
  const morningColor = await page.evaluate(() => window.readEnhancements().scene.sun.color.toArray())
  assert.notDeepEqual(morningColor, noonColor)
  await page.click('[data-season="winter"]')
  await page.waitForFunction(() => window.readEnhancements().state.sunSeason === 'winter')
  const winter = await sunAt()
  assert.notDeepEqual(winter, morning)
  await page.click('[data-sky="rain"]')
  await page.waitForFunction(() => window.readEnhancements().state.weather === 'rain')
  assert.equal(await page.locator('#analysis [data-switch="labels"]').getAttribute('aria-pressed'), 'true')
})

test('全屋气流独立控制门窗和机械通风', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="airflow"]')
  await page.waitForSelector('#analysis [data-air-window="living"]')
  assert.equal(await page.locator('#analysis [data-air-door]').count(), 11)
  assert.equal(await page.locator('#analysis [data-air-mech]').count(), 4)
  assert.deepEqual(await page.evaluate(() => {
    const s = window.readEnhancements().state
    return {
      windows: Object.values(s.airflow.windows).every(Boolean),
      doors: Object.values(s.airflow.doors).every(Boolean),
      windowsOpen: s.windowOpen,
    }
  }), { windows: true, doors: true, windowsOpen: true })
  await page.click('#analysis [data-air-window="living"]')
  await page.waitForFunction(() => window.readEnhancements().state.airflow.windows.living === false)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.windowOpen), true)
  await page.click('#analysis [data-air-door="room4_dining"]')
  await page.waitForFunction(() => window.readEnhancements().state.airflow.doors.room4_dining === false)
  await page.click('#analysis [data-air-mech="bathExhaust"]')
  await page.waitForFunction(() => window.readEnhancements().state.airflow.mechanical.bathExhaust === true)
  await page.click('#analysis [data-air-all="windows-close"]')
  await page.waitForFunction(() => Object.values(window.readEnhancements().state.airflow.windows).every(value => !value))
  assert.ok(await page.evaluate(() => window.readEnhancements().scene.airflow.paths.length >= 0))
  await page.click('#analysis [data-metric="sunlight"]')
  await page.waitForSelector('#field-time')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.airflow.windows.living), false)
})

test('存在感应自动照明会关灯、暂停自动化并随重置恢复', async () => {
  await open()
  const power = async () => parseFloat((await page.locator('#live').innerText()).match(/用电 ([\d.]+) kW/)[1])
  await page.click('[data-mode="smart"]')
  await page.waitForSelector('#presence-rooms')
  assert.equal(await page.locator('#presence-count').innerText(), '3/3 传感器有人')
  assert.equal(await page.locator('#presence-auto').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#light-value').innerText(), '85%')
  const base = await power()
  await page.click('[data-presence="service"]')
  await page.waitForFunction(() => window.readEnhancements().state.presence.service === false)
  assert.equal(await page.locator('#presence-count').innerText(), '2/3 传感器有人')
  assert.equal(await page.locator('#light-value').innerText(), '85%')
  assert.ok(Math.abs(base - await power() - .025) < .02)
  await page.waitForFunction(() => window.readEnhancements().scene.sensorLights.find(sensor => sensor.id === 'service').light.intensity < .05, null, { timeout: 8000 })

  await page.click('#presence-auto')
  await page.waitForFunction(() => window.readEnhancements().state.presenceAuto === false)
  assert.equal(await page.locator('#presence-auto').innerText(), '自动照明 · 关闭')
  assert.equal(await page.locator('#light-value').innerText(), '85%')
  assert.ok(Math.abs(await power() - base + .075) < .02)
  await page.click('#presence-auto')
  await page.waitForFunction(() => window.readEnhancements().state.presenceAuto === true)
  assert.equal(await page.locator('#light-value').innerText(), '85%')

  await page.click('#reset')
  await page.waitForFunction(() => window.readEnhancements().state.presence.service === true)
  assert.equal(await page.locator('#presence-count').innerText(), '3/3 传感器有人')
  assert.equal(await page.locator('#presence-auto').getAttribute('aria-pressed'), 'true')
})

test('自动导览会自动推进，可暂停、继续并退出重置', async () => {
  await open()
  await page.click('#tour-start')
  await page.waitForSelector('#tour:not([hidden])')
  assert.equal(await page.locator('#tour-title').innerText(), '天空与材质')
  assert.equal(await page.locator('#view-title').innerText(), '北向外景')
  await page.waitForFunction(() => document.getElementById('tour').dataset.step === '2', null, { timeout: 12000 })
  assert.equal(await page.locator('#tour-title').innerText(), '全屋气流')
  assert.equal(await page.locator('#view-title').innerText(), '户型俯视')
  assert.deepEqual(await page.evaluate(() => ({
    living: window.readEnhancements().state.windowOpen,
    kitchen: window.readEnhancements().state.kitchenWindowOpen,
  })), { living: true, kitchen: true })

  await page.click('#tour-pause')
  await page.waitForFunction(() => document.getElementById('tour-pause').getAttribute('aria-pressed') === 'true')
  const paused = await page.locator('#tour-progress').evaluate(el => el.style.width)
  await page.waitForTimeout(600)
  assert.equal(await page.locator('#tour-progress').evaluate(el => el.style.width), paused)
  assert.equal(await page.locator('#tour').getAttribute('data-step'), '2')
  await page.click('#tour-pause')
  await page.waitForFunction(() => document.getElementById('tour-pause').getAttribute('aria-pressed') === 'false')

  await page.click('#tour-exit')
  await page.waitForFunction(() => document.getElementById('tour').hidden)
  assert.equal(await page.locator('#tour-start').getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await page.evaluate(() => ({
    mode: window.readEnhancements().state.mode,
    living: window.readEnhancements().state.windowOpen,
    kitchen: window.readEnhancements().state.kitchenWindowOpen,
  })), { mode: 'overview', living: true, kitchen: true })
})

test('自动导览的步骤逐步覆盖通风、图层、智慧、路线和安全', async () => {
  await open()
  await page.click('#tour-start')
  await page.waitForSelector('#tour:not([hidden])')
  const next = async step => {
    await page.click('#tour-next')
    await page.waitForFunction(value => document.getElementById('tour').dataset.step === String(value), step)
  }

  await next(2)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.layer), 'airflow')
  assert.equal(await page.locator('#analysis [data-air-window]').count(), 10)
  await next(3)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.layer), 'sunlight')
  assert.match(await page.locator('#sun-position').innerText(), /太阳高度角/)
  await next(4)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.mode), 'smart')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.env.cooking), true)
  assert.match(await page.locator('#live').innerText(), /4\.64 kW/)
  await next(5)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.presence.service), false)
  assert.equal(await page.locator('#presence-count').innerText(), '2/3 传感器有人')
  await next(6)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.layer), 'activity')
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.analysis.activityPlaying), true)
  await next(7)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.mode), 'safety')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.alert), 'pending')
  assert.equal(await page.locator('#tour-exit').isVisible(), true)
  await next(8)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.mode), 'overview')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.alert), 'ready')
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.analysis.activityPlaying), false)
  await page.click('#tour-next')
  await page.waitForFunction(() => document.getElementById('tour').hidden)
})

test('总览图层用固定标准状态，舒适页才显示实时设备开关', async () => {
  await open()
  await page.click('[data-layer="particles"]')
  await page.waitForSelector('#standard-state')
  assert.equal(await page.locator('#field-rooms').count(), 0)
  assert.equal(await page.locator('[data-window]').count(), 0)
  assert.match(await page.locator('#standard-state').innerText(), /晴天 · 12:00/)
  await page.click('[data-sky="rain"]')
  await page.waitForFunction(() => window.readEnhancements().state.weather === 'rain')
  await page.waitForFunction(() => /雨天 · 12:00/.test(document.getElementById('standard-state').innerText))
  assert.match(await page.locator('#standard-state').innerText(), /开窗 0\/10/)

  await page.click('#close-field')
  await page.click('[data-mode="comfort"]')
  await page.click('[data-layer="particles"]')
  await page.waitForSelector('[data-switch="cooking"]')
  await page.click('[data-switch="cooking"]')
  await page.waitForFunction(() => window.readEnhancements().state.env.cooking)
  assert.equal(await page.locator('[data-switch="cooking"]').getAttribute('aria-pressed'), 'true')
})

test('安全页可在五个求助点之间切换', async () => {
  await open()
  await page.click('[data-mode="safety"]')
  await page.waitForSelector('[data-assist]')
  assert.deepEqual(await page.locator('[data-assist]').allTextContents(), ['老人房1床头', '老人房2床头', '老人房1卫生间', '老人房2卫生间', '老人浴室'])
  await page.click('[data-assist="oldbath"]')
  await page.waitForFunction(() => window.readEnhancements().state.assistPoint === 'oldbath')
  assert.equal(await page.locator('#view-title').innerText(), '老人浴室视点')
  assert.match(await page.locator('#content').innerText(), /老人浴室紧急呼叫器/)
  await page.click('[data-assist="room1"]')
  await page.waitForFunction(() => window.readEnhancements().state.assistPoint === 'room1')
  assert.equal(await page.locator('#view-title').innerText(), '老人房2视点')
})

test('儿童房没有观影，睡眠定时结束后灯灭帘开', async () => {
  await open()
  await page.click('[data-mode="smart"]')
  await page.click('[data-room="study"]')
  assert.equal(await page.locator('[data-home="cinema"]').count(), 0)
  await page.click('[data-home="sleep"]')
  await page.waitForSelector('#sleep-timer:not([hidden])')
  await page.click('[data-sleep="30"]')
  await page.waitForFunction(() => Boolean(window.readEnhancements().state.sleepTimers?.study))
  await page.evaluate(() => {
    const { state } = window.readEnhancements()
    state.sleepTimers.study = Date.now() - 1
  })
  await page.waitForFunction(() => window.readEnhancements().state.sleepTimers === undefined)
  await page.waitForFunction(() => {
    const { state } = window.readEnhancements()
    const light = state.lights?.study
    return state.roomModes.study === 'sleep' && light?.brightness === 0 && light?.curtain === 100
  })
  assert.equal(await page.locator('#light-value').innerText(), '0%')
  assert.equal(await page.locator('#curtain-value').innerText(), '100%')
  assert.match(await page.locator('#sleep-status').innerText(), /灯灭帘开/)
})

test('主卧观影使用西墙可收起幕布与东墙投影仪', async () => {
  await open()
  await page.click('[data-mode="smart"]')
  await page.click('[data-room="primary"]')
  const reading = () => page.evaluate(() => {
    const { scene } = window.readEnhancements()
    const screen = scene.roomLights.find(room => room.id === 'primary').screen
    const projector = scene.model.getObjectByName('PrimaryProjector')
    return { visible: screen?.visible, x: screen ? Number(screen.position.x.toFixed(3)) : null, projector: Boolean(projector) }
  })
  assert.deepEqual(await reading(), { visible: false, x: 2.255, projector: true })
  await page.click('[data-home="cinema"]')
  await page.waitForFunction(() => window.readEnhancements().scene.roomLights.find(room => room.id === 'primary').screen.visible)
  assert.deepEqual(await reading(), { visible: true, x: 2.255, projector: true })
})

test('舒适页移除局部分析，平铺温度湿度并保留适老化板块', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  assert.equal(await page.locator('#local-analysis').count(), 0)
  assert.equal(await page.locator('#content .category-heading').count(), 0)
  assert.equal(await page.locator('#air-analysis').count(), 0)
  assert.deepEqual(await page.locator('#spatial-analysis [data-layer]').evaluateAll(buttons =>
    buttons.map(button => button.dataset.layer)),
    ['temperature', 'humidity', 'sunlight', 'airflow', 'particles', 'activity'])
  assert.equal(await page.locator('#age-friendly [data-age]').count(), 8)
  assert.deepEqual(await page.evaluate(() => {
    const model = window.readEnhancements().scene.model
    return {
      oldFeature: Boolean(model.getObjectByName('LivingEastFeature')),
      cabinetWall: Boolean(model.getObjectByName('LivingCabinetWall')),
      screenScale: model.getObjectByName('LivingScreen')?.scale.toArray(),
    }
  }), { oldFeature: false, cabinetWall: true, screenScale: [1.4, 1.506, 1] })
  await page.click('#spatial-analysis [data-layer="temperature"]')
  await page.waitForSelector('#field-outdoor-temp')
  assert.equal(await page.locator('#analysis [data-window]').count(), 10)
  assert.equal(await page.locator('#analysis [data-ac]').count(), 36)
  assert.equal(await page.locator('#analysis [data-ac="kitchen"]').count(), 3)
  assert.equal(await page.locator('#analysis [data-metric]').count(), 6)
  await page.click('[data-metric="humidity"]')
  await page.waitForSelector('#analysis [data-switch="shower"]')
  assert.equal(await page.locator('#analysis [data-window]').count(), 10)
  assert.equal(await page.locator('#analysis [data-switch="showerOld"]').count(), 1)
  await page.click('[data-metric="airflow"]')
  await page.waitForSelector('#analysis [data-air-window]')
  assert.equal(await page.locator('#analysis [data-air-window]').count(), 10)
  assert.equal(await page.locator('#analysis [data-air-door]').count(), 11)
  assert.equal(await page.locator('#analysis [data-air-mech]').count(), 4)
  await page.click('#close-field')
  for (const [kind, label] of [['seat', /淋浴座椅/], ['sliding', /平移门/], ['grab', /抓杆/], ['rounded', /圆角家具/]]) {
    await page.click(`[data-age="${kind}"]`)
    assert.match(await page.locator('#age-friendly-status').innerText(), label)
  }
  for (const [kind, label] of [['window1', /老人房1北窗/], ['window2', /老人房2南窗/]]) {
    await page.click(`[data-age="${kind}"]`)
    const status = await page.locator('#age-friendly-status').innerText()
    assert.match(status, label)
    assert.match(status, /窗台高度 0\.90 m/)
    assert.match(status, /内开内倒/)
    assert.match(status, /把手 1\.10 m/)
  }
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.ageFriendly.windowGroup.visible), true)
  await page.click('[data-age="walker"]')
  await page.waitForFunction(() => window.readEnhancements().scene.ageFriendly?.group.visible)
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.view), 'plan')
  assert.match(await page.locator('#age-friendly-status').innerText(), /转身空间|无障碍路线/)
  assert.equal(await page.evaluate(() => window.readEnhancements().scene.ageFriendly.walkers.visible), true)
})

test('老人求助自动隐藏屋顶，两个老人卫求助点已移到东墙', async () => {
  await open()
  await page.click('[data-mode="safety"]')
  await page.click('[data-incident="assistance"]')
  await page.waitForFunction(() => window.readEnhancements().state.roofHidden)
  assert.equal(await page.locator('#section').getAttribute('aria-pressed'), 'false')
  assert.deepEqual(await page.evaluate(() => {
    const { scene } = window.readEnhancements()
    return { roof: scene.deck.get('Roof').visible, south: scene.deck.get('SouthFacade').visible }
  }), { roof: false, south: true })
  const positions = await page.evaluate(() => {
    const { scene } = window.readEnhancements()
    scene.model.updateMatrixWorld(true)
    const at = name => {
      const object = scene.model.getObjectByName(name)
      return object ? { x: Number(object.matrixWorld.elements[12].toFixed(2)), z: Number(object.matrixWorld.elements[14].toFixed(2)) } : null
    }
    return { room2: at('Room2_elder_call_panel'), room3: at('Room3_elder_call_panel') }
  })
  assert.deepEqual(positions, { room2: { x: -5.1, z: -1.5 }, room3: { x: -5.1, z: .85 } })
  await page.click('[data-assist="room2"]')
  await page.waitForFunction(() => window.readEnhancements().state.assistPoint === 'room2')
  assert.equal(await page.locator('#view-title').innerText(), '老人房1卫视点')
  await page.click('[data-assist="room3"]')
  await page.waitForFunction(() => window.readEnhancements().state.assistPoint === 'room3')
  assert.equal(await page.locator('#view-title').innerText(), '老人房2卫视点')
})

test('五个呼叫器各自定位，待处理与处理中都不能改写报警来源', async () => {
  await open()
  await page.click('[data-mode="safety"]')
  const points = {
    oldbath: 'OldBathCallStation', room1: 'Room1BedsideControl', room2: 'Room2ElderCall',
    room3: 'Room3ElderCall', room4: 'CallButton',
  }
  for (const [id, node] of Object.entries(points)) {
    const button = page.locator('[data-assist="' + id + '"]')
    const label = await button.textContent()
    await button.click()
    assert.equal(await page.locator('#alert-state').textContent(), '正常')
    await page.click('#trigger-alert')
    for (const status of ['报警待处理', '处理中']) {
      assert.equal(await page.locator('#alert-state').textContent(), status)
      assert.equal(await page.locator('[data-assist]:disabled').count(), 4)
      await page.evaluate(() => {
        // 绕过 disabled 派发冒泡事件，验证处理函数也保护来源。
        document.querySelector('[data-assist]:disabled').dispatchEvent(new MouseEvent('click', { bubbles: true }))
      })
      assert.equal(await page.locator('#device-detail h2').textContent(), label + '紧急呼叫器')
      assert.equal(await page.locator('#badge-name').textContent(), label + '紧急呼叫器')
      assert.deepEqual(await page.evaluate(() => {
        const {scene, state} = window.readEnhancements()
        return [state.assistPoint, scene.outlined.name, scene.roomMaps.get(state.assistPoint).visible]
      }), [id, node, true])
      await page.click(status === '报警待处理' ? '#confirm-alert' : '#clear-alert')
    }
    assert.equal(await page.locator('[data-assist]:disabled').count(), 0)
  }
})
