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

test('晴阴对比卡显示同一时刻的发电、补电与富余', async () => {
  await open()
  await page.click('[data-mode="green"]')
  await page.waitForFunction(() => document.getElementById('compare-sunny-solar')?.textContent === '4.80')
  assert.equal(await page.locator('#compare-overcast-solar').innerText(), '1.30')
  assert.equal(await page.locator('#compare-sunny-grid').innerText(), '0.00 kW')
  assert.equal(await page.locator('#compare-overcast-grid').innerText(), '1.77 kW')
  assert.equal(await page.locator('#compare-sunny-surplus').innerText(), '1.73 kW')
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
  assert.equal(await page.locator('#window-state').innerText(), '已关闭')
  assert.equal(await page.locator('#airflow-legend').isHidden(), true)

  await page.click('#window-toggle')
  await page.waitForFunction(() => window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('#window-state').innerText(), '已开启')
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
  await page.waitForFunction(() => !window.readEnhancements().state.windowOpen)
  assert.equal(await page.locator('#view-title').innerText(), '客厅视点')
  await page.waitForFunction(() => window.readEnhancements().scene.windowSash.rotation.y > -0.1)
})

test('活动路线只在选中成员后播放，切换成员会停止回放', async () => {
  await open()
  await page.click('[data-layer="activity"]')
  await page.waitForSelector('#play-route')
  assert.match(await page.locator('#route-note').innerText(), /选择一位成员/)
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
