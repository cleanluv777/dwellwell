import { after, beforeEach, afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { launch } from './life-capture.mjs'

let session, page, errors
beforeEach(async () => {
  const current = session ? await session.openPage() : (session = await launch())
  page = current.page
  errors = current.errors
})
afterEach(async () => {
  await page.context().close()
  assert.deepEqual(errors, [])
})
after(async () => { await session?.close() })

const canvas = '#scene canvas'
const click = selector => page.click(selector)
const press = key => page.keyboard.press(key)
const expectMode = mode => page.waitForFunction(m => inspectHome().scene.navigation === m, mode, {timeout: 5000})
const leave = () => click('[data-mode=overview]')
async function enter() {
  await click('[data-mode=life]')
  await page.waitForFunction(() => inspectHome().life.ready)
}

test('总览、快捷工具和图层中不再提供独立漫游，退出生活后可旋转和切换视点', async () => {
  await page.selectOption('#layer', 'temperature')
  await page.waitForSelector('[data-perspective=plan]')
  assert.equal(await page.locator('[data-view=walk], [data-camera=walk], [data-perspective=walk], option[value=walk]').count(), 0)
  assert.doesNotMatch(await page.locator('body').textContent(), /漫游/)
  assert.deepEqual(await page.locator('[data-perspective]').allTextContents(), ['正交俯视', '三维剖视'])
  await click('[data-perspective=section]')
  await enter()
  assert.equal(await page.getAttribute(canvas, 'aria-describedby'), 'life-keys')
  await leave()
  await expectMode('orbit')
  await page.waitForFunction(() => inspectHome().scene.controls.enabled)
  assert.equal(await page.getAttribute(canvas, 'aria-describedby'), 'view-hint')
  const camera = () => page.evaluate(() => inspectHome().scene.camera.position.toArray())
  const initial = await camera()
  await drag()
  assert.notDeepEqual(await camera(), initial)
  assert.equal(await page.evaluate(() => document.pointerLockElement), null)
  await page.selectOption('#view-select', 'living')
  assert.equal(await page.evaluate(() => inspectHome().scene.view), 'living')
})

async function drag() {
  // 画布内从左上向右下拖动，验证偏航角和俯仰角的方向。
  await page.mouse.move(480, 340)
  await page.mouse.down() // 按住左键。
  await page.mouse.move(535, 380) // 移到拖动终点。
  await page.mouse.up() // 松开左键。
}

for (const failure of ['不支持', '拒绝 Promise', '同步异常', '错误事件']) {
  // 为四种失败路径分别注册相同的暂停与恢复检查。
  test('拖动后备暂停和恢复 / ' + failure, async () => {
    // 只替换锁定接口，仍由真实左击、键盘和拖动驱动页面。
    await page.evaluate(kind => {
      const c = inspectHome().scene.renderer.domElement
      window.attempts = 0
      c.requestPointerLock = kind === '不支持' ? undefined : () => {
        window.attempts++
        if (kind === '拒绝 Promise') return Promise.reject(new DOMException('锁定请求过于频繁', 'NotAllowedError'))
        if (kind === '同步异常') throw new Error(kind) // 模拟同步抛错。
        // 旧接口返回 void，由浏览器在下一任务派发文档级错误。
        setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0)
      }
    }, failure)
    await enter()
    if (failure !== '不支持') await click(canvas)
    await expectMode('fallback')
    const pose = () => page.evaluate(() => {
      const { life } = inspectHome()
      return [life.p.x, life.p.z, life.camera.yaw, life.camera.pitch]
    })
    const initial = await pose()
    await drag()
    assert.notDeepEqual((await pose()).slice(2), initial.slice(2))
    await page.keyboard.down('w')
    await page.waitForFunction(z => inspectHome().life.p.z !== z, initial[1])
    await press('Escape')
    await expectMode('paused')
    await page.keyboard.up('w')
    const stopped = await pose()
    await drag()
    assert.deepEqual(await pose(), stopped)
    await click('[data-l=resume]')
    await expectMode(failure === '不支持' ? 'fallback' : 'ready')
    assert.equal(await page.evaluate(() => inspectHome().scene.keys.size), 0)
    assert.equal(await page.evaluate(() => window.attempts), failure === '不支持' ? 0 : 1)
  })
}

async function simulateLocks() {
  // 在浏览器页面模拟文档级无编号事件，用独立的 Promise 控制每次请求的完成顺序。
  await page.evaluate(() => {
    const c = inspectHome().scene.renderer.domElement
    let owner = null
    window.requests = []
    const signal = type => document.dispatchEvent(new Event(type)) // 按给定名称派发文档事件。
    // 读取模拟锁定元素，切换锁定时沿用应用原本的事件监听器。
    Object.defineProperty(document, 'pointerLockElement', { get: () => owner, configurable: true })
    document.exitPointerLock = () => {
      owner = null
      signal('pointerlockchange')
    }
    c.requestPointerLock = () => {
      // 收集各次请求的成功与失败回调，legacy 用于模拟只返回 void 的浏览器。
      const promise = new Promise((resolve, reject) => {
        window.requests.push({ resolve, reject }) // 保存本次独立回调。
      })
      if (!window.legacy) return promise
    }
    window.finish = (index, outcome) => {
      const request = window.requests[index]
      if (outcome === 'error') return signal('pointerlockerror')
      if (outcome === 'reject') return request.reject(new Error('模拟拒绝')) // 拒绝指定请求。
      if (outcome === 'success') request.resolve()
      owner = c
      signal('pointerlockchange')
    }
  })
}

// 在页面中完成指定编号的请求，或单独发送匿名文档事件。
const finish = (index, outcome) => page.evaluate(([i, result]) => window.finish(i, result), [index, outcome])
const count = () => page.evaluate(() => window.requests.length) // 获取实际发起次数。
async function startRequest() {
  await enter()
  await expectMode('ready')
  await click(canvas)
  await expectMode('pending')
}

test('退出生活后迟到的锁定不会接管总览，重入时只接受当前请求', async () => {
  await simulateLocks()
  await startRequest()
  await leave()
  await finish(0, 'success')
  await expectMode('orbit')
  assert.equal(await page.evaluate(() => document.pointerLockElement), null)
  await startRequest()
  await leave()
  await startRequest()
  await page.dblclick(canvas)
  assert.equal(await count(), 3)
  await finish(1, 'reject')
  await finish(1, 'error')
  await expectMode('pending')
  await finish(2, 'success')
  await expectMode('locked')
  await leave()
  await expectMode('orbit')
  assert.equal(await page.evaluate(() => document.pointerLockElement), null)
})

test('等待期间暂停、迟到的成功通知和超时后的拖动控制', async () => {
  await simulateLocks()
  await startRequest()
  await press('Escape')
  await finish(0, 'success')
  await expectMode('paused')
  await click('[data-l=resume]')
  await click(canvas)
  await expectMode('fallback')
  await finish(1, 'success')
  await expectMode('fallback')
  assert.equal(await page.evaluate(() => document.pointerLockElement), null)
})

test('旧接口匿名错误不覆盖新请求，失去锁定时暂停生活', async () => {
  await simulateLocks()
  await page.evaluate(() => { window.legacy = true })
  await startRequest()
  await leave()
  await startRequest()
  await finish(0, 'error')
  await expectMode('pending')
  await finish(1, 'change')
  await expectMode('locked')
  await page.evaluate(() => document.exitPointerLock())
  await expectMode('paused')
  assert.equal(await page.evaluate(() => inspectHome().state.paused), true)
})

test('锁定在 Promise 完成之前解除，不应继续移动', async () => {
  await simulateLocks()
  await startRequest()
  await finish(0, 'change')
  await page.evaluate(() => document.exitPointerLock())
  await page.evaluate(() => window.requests[0].resolve())
  await expectMode('paused')
  assert.equal(await page.evaluate(() => inspectHome().state.paused), true)
})
