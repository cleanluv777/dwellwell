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

test('舒适页开窗会转动窗扇并显示进出风流线，关窗后复位', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.waitForFunction(() => document.getElementById('window-toggle') !== null)
  await page.click('#window-toggle')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  await page.click('#kitchen-window-toggle')
  await page.waitForFunction(() => !window.readEnhancements().state.kitchenWindowOpen)
  assert.equal(await page.locator('#window-state').innerText(), '0/2 开启')
  assert.equal(await page.locator('#airflow-legend').isHidden(), true)

  await page.click('#window-toggle')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('#window-state').innerText(), '1/2 开启')
  assert.equal(await page.locator('#view-title').innerText(), '客厅南窗')
  await page.waitForFunction(() => window.readEnhancements().scene.windowSash.rotation.y < -0.8)
  assert.equal(await page.locator('#airflow-legend').isVisible(), true)
  const opened = await page.evaluate(() => ({
    vent: window.readEnhancements().scene.ventIn.group.visible,
    returnAir: window.readEnhancements().scene.ventOut.group.visible,
  }))
  assert.deepEqual(opened, { vent: true, returnAir: true })

  await page.click('#window-toggle')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  await page.waitForFunction(() => window.readEnhancements().scene.windowSash.rotation.y > -0.1)
  assert.equal(await page.locator('#airflow-legend').isHidden(), true)
  const closed = await page.evaluate(() => ({
    vent: window.readEnhancements().scene.ventIn.group.visible,
    returnAir: window.readEnhancements().scene.ventOut.group.visible,
  }))
  assert.deepEqual(closed, { vent: false, returnAir: false })

  await page.click('#window-toggle')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  await page.waitForFunction(() => window.readEnhancements().scene.windowSash.rotation.y < -0.8)
  await page.click('#reset')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('#view-title').innerText(), '客厅视点')
  await page.waitForFunction(() => window.readEnhancements().scene.windowSash.rotation.y < -0.8)
})

test('活动路线只在选中成员后播放，切换成员会停止回放', async () => {
  await open()
  await page.click('[data-layer="activity"]')
  await page.waitForSelector('#play-route')
  assert.match(await page.locator('#route-status').innerText(), /选择一位成员/)
  assert.equal(await page.locator('#play-route').isDisabled(), true)

  await page.click('[data-member="senior"]')
  assert.equal(await page.locator('#play-route').isDisabled(), false)
  assert.match(await page.locator('#route-note').innerText(), /老人路线/)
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
  await page.waitForFunction(() => window.readEnhancements().scene.analysis.activityStatus?.room === 'kitchen', null, { timeout: 8000 })
  assert.match(await page.locator('#route-status').innerText(), /厨房/)
  assert.ok(parseFloat(await page.locator('#route-progress').evaluate(el => el.style.width)) > 0)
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

test('双窗打开形成对流并实时显示更高的换气次数', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#kitchen-window-toggle')
  await page.waitForFunction(() => !window.readEnhancements().state.kitchenWindowOpen)
  await page.click('#window-toggle')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  await page.click('#kitchen-window-toggle')
  await page.waitForFunction(() => window.readEnhancements().state.kitchenWindowOpen)
  assert.equal(await page.locator('#ventilation-value').innerText(), '单窗通风')
  const single = parseFloat(await page.locator('#ventilation-rate').innerText())
  await page.click('#window-toggle')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('#view-title').innerText(), '通风视点')
  assert.equal(await page.locator('#ventilation-value').innerText(), '双窗对流')
  assert.ok(parseFloat(await page.locator('#ventilation-rate').innerText()) > single)
  assert.equal(await page.locator('#window-state').innerText(), '2/2 开启')
  const flow = await page.evaluate(() => ({
    cross: window.readEnhancements().scene.ventCrossIn.group.visible,
    single: window.readEnhancements().scene.ventIn.group.visible,
    kitchen: window.readEnhancements().scene.kitchenVentIn.group.visible,
  }))
  assert.deepEqual(flow, { cross: true, single: false, kitchen: false })
})

test('3D 客厅窗扇和老人房呼叫器可直接点击操作', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#window-toggle')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  await page.click('#kitchen-window-toggle')
  await page.waitForFunction(() => !window.readEnhancements().state.kitchenWindowOpen)
  await page.click('[data-camera="window"]')
  await page.waitForTimeout(900)
  const windowPoint = await projectDevice('window', .375)
  assert.ok(windowPoint, '应能定位到客厅窗扇')
  await page.mouse.click(windowPoint.x, windowPoint.y)
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('#view-title').innerText(), '客厅南窗')

  await page.click('[data-mode="safety"]')
  await page.waitForTimeout(900)
  const callPoint = await projectDevice('call')
  assert.ok(callPoint, '应能定位到呼叫按钮')
  await page.mouse.click(callPoint.x, callPoint.y)
  await page.waitForFunction(() => window.readEnhancements().state.alert === 'pending')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.incident), 'assistance')
  assert.equal(await page.locator('#alert-state').innerText(), '报警待处理')
})

test('温度图层读取开窗后的室内外混合空气', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="temperature"]')
  await page.waitForSelector('#field-rooms')
  await page.locator('#field-outdoor-temp').evaluate(el => {
    el.value = '32'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.waitForFunction(() => window.readEnhancements().state.outdoorTemp === 32)
  await page.click('[data-window="kitchen"]')
  await page.waitForFunction(() => !window.readEnhancements().state.kitchenWindowOpen)
  await page.waitForTimeout(350)
  const closed = await page.evaluate(() => window.readEnhancements().scene.analysis.readings.get('living').value)
  await page.click('[data-window="living"]')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  await page.waitForTimeout(350)
  const opened = await page.evaluate(() => window.readEnhancements().scene.analysis.readings.get('living').value)
  assert.match(await page.locator('#field-windows').innerText(), /客厅南窗/)
  assert.ok(opened > closed + .5, '开窗后客厅温度应向室外温度靠近')
})

test('十一台空调三态、智能预设与全屋用电共用状态', async () => {
  await open()
  const power = async () => parseFloat((await page.locator('#live').innerText()).match(/用电 ([\d.]+) kW/)[1])
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="temperature"]')
  await page.waitForSelector('[data-ac="living"]')
  assert.equal(await page.locator('[data-ac]').count(), 33)
  assert.equal(await page.locator('[data-ac]:not([data-ac-mode="off"])[aria-pressed="true"]').count(), 0)
  const before = await power()

  await page.click('[data-ac="living"][data-ac-mode="cool"]')
  await page.waitForFunction(() => window.readEnhancements().state.ac.living === 'cool')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.env.cooling), true)
  assert.equal(await page.locator('[data-ac="living"][data-ac-mode="cool"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.preset), null)
  assert.ok(Math.abs(await power() - before - .95) < .02, '客厅空调制冷应增加 0.95 kW')

  await page.click('[data-ac="living"][data-ac-mode="heat"]')
  await page.waitForFunction(() => window.readEnhancements().state.ac.living === 'heat')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.env.cooling), false)
  assert.ok(Math.abs(await power() - before - .95) < .02, '客厅空调制热同样计 .95 kW')

  await page.click('[data-ac="study"][data-ac-mode="heat"]')
  await page.waitForFunction(() => window.readEnhancements().state.ac.study === 'heat')
  assert.ok(Math.abs(await power() - before - 1.60) < .02, '儿童房空调制热再增加 0.65 kW')

  await page.click('[data-mode="smart"]')
  await page.waitForSelector('#env-summary')
  assert.equal(await page.locator('[data-env="cooling"]').count(), 0)
  await page.click('[data-preset="eco"]')
  await page.waitForFunction(() => {
    const state = window.readEnhancements().state
    return state.preset === 'eco' && Object.values(state.ac).every(mode => mode === 'off')
  })
  assert.equal(await page.evaluate(() => window.readEnhancements().state.env.cooling), false)
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="temperature"]')
  await page.waitForSelector('[data-ac="living"]')
  assert.equal(await page.locator('[data-ac]:not([data-ac-mode="off"])[aria-pressed="true"]').count(), 0)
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
  assert.equal(await page.locator('#tour-title').innerText(), '双窗对流')
  assert.equal(await page.locator('#view-title').innerText(), '通风视点')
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
  assert.equal(await page.locator('#ventilation-value').innerText(), '双窗对流')
  await next(3)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.layer), 'temperature')
  assert.match(await page.locator('#field-windows').innerText(), /客厅南窗/)
  await next(4)
  assert.equal(await page.evaluate(() => window.readEnhancements().state.mode), 'smart')
  assert.equal(await page.evaluate(() => window.readEnhancements().state.env.cooling), true)
  assert.match(await page.locator('#live').innerText(), /4\.09 kW/)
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

test('总览图层用固定标准状态，舒适页才显示实时窗与双淋浴开关', async () => {
  await open()
  await page.click('[data-layer="temperature"]')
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
  await page.click('[data-layer="humidity"]')
  await page.waitForSelector('[data-window="living"]')
  assert.equal(await page.locator('[data-switch="shower"]').count(), 1)
  assert.equal(await page.locator('[data-switch="showerOld"]').count(), 1)
  const before = await page.evaluate(() => window.readEnhancements().scene.analysis.readings.get('oldbath').value)
  await page.click('[data-switch="shower"]')
  await page.click('[data-switch="showerOld"]')
  await page.waitForFunction(() => {
    const s = window.readEnhancements().state
    return s.env.shower && s.env.showerOld
  })
  await page.waitForTimeout(350)
  assert.equal(await page.locator('[data-switch="shower"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('[data-switch="showerOld"]').getAttribute('aria-pressed'), 'true')
  assert.ok(await page.evaluate(() => window.readEnhancements().scene.analysis.readings.get('oldbath').value) > before)
  await page.click('[data-window="living"]')
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('[data-window="living"]').getAttribute('aria-pressed'), 'false')
  await page.click('[data-window="living"]')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('[data-window="living"]').getAttribute('aria-pressed'), 'true')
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

test('舒适页分为局部分析与空间分析，温度面板提供十扇窗的独立药丸开关', async () => {
  await open()
  await page.click('[data-mode="comfort"]')
  assert.deepEqual(await page.locator('#content .panel-section > .category-heading h2').allTextContents(), ['局部分析', '空间分析'])
  assert.deepEqual(await page.locator('#local-analysis .analysis-item > h3, #local-analysis .analysis-item .section-label h3').allTextContents(),
    ['模拟时间', '室外天气', '自然通风'])
  assert.equal(await page.locator('#air-analysis').count(), 0)
  assert.equal(await page.locator('#spatial-analysis [data-layer]').count(), 4)
  await page.click('#spatial-analysis [data-layer="temperature"]')
  await page.waitForSelector('#analysis [data-window="room2"]')
  assert.equal(await page.locator('#analysis [data-window]').count(), 10)
  assert.equal(await page.locator('#analysis [data-ac]').count(), 33)
  assert.equal(await page.locator('#field-outdoor-temp').inputValue(), '24')
  assert.deepEqual(await page.evaluate(() => [...window.readEnhancements().scene.extraWindows.keys()].sort()),
    ['bath', 'primary', 'room1', 'room2', 'room3', 'room4', 'room7', 'study'])
  assert.equal(await page.locator('#analysis .pill-switch[data-window]').count(), 10)
  assert.equal(await page.locator('#analysis .pill-switch[data-switch]').count(), 1)
  await page.waitForFunction(() => document.querySelectorAll('#room-labels .room-tag.reading strong').length >= 10)
  assert.match(await page.locator('#room-labels .room-tag.reading strong').first().innerText(), /–/)
  assert.ok(await page.locator('#room-labels .room-tag.reading').first().getAttribute('title'))
  assert.equal(await page.locator('#analysis [data-window="room2"]').getAttribute('aria-pressed'), 'true')
  await page.click('#analysis [data-window="room2"]')
  await page.waitForFunction(() => window.readEnhancements().state.windows.room2 === false)
  await page.click('#analysis [data-window="room2"]')
  await page.waitForFunction(() => window.readEnhancements().state.windows.room2 === true)
  await page.waitForFunction(() => {
    const opening = window.readEnhancements().scene.extraWindows.get('room2')
    return opening && Math.abs(opening.object.rotation[opening.axis]) > .1
  })
  assert.equal(await page.locator('#analysis [data-window="room2"]').getAttribute('aria-pressed'), 'true')

  await page.click('#close-field')
  await page.click('[data-mode="comfort"]')
  await page.click('#spatial-analysis [data-layer="particles"]')
  await page.waitForSelector('#analysis [data-window="living"]')
  assert.equal(await page.locator('#analysis [data-window]').count(), 2)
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
