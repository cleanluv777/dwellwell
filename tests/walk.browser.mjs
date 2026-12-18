// npm run test:walk 使用已安装的 Edge，也可设置 WALK_BROWSER=chrome。
import { after, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

let server, browser, page
const walk = '[data-view="walk"]'
const canvas = '#scene canvas'

// 启动本地测试站点。插件只在测试服务器上提供场景引用，生产代码不暴露测试接口。
before(async () => {
  server = await createServer({
    server: { host: '127.0.0.1', port: 0, hmr: false },
    plugins: [{
      name: 'walk-test',
      transform(code, id) {
        // 只在主入口模块末尾追加读取场景与演示状态的函数。
        if (id.endsWith('/src/main.ts')) return code + '\nwindow.readWalk = () => ({ scene, state })'
      },
    }],
  })
  await server.listen() // 监听本机可用端口。
  // channel 选用本机浏览器，启动参数允许无硬件加速环境使用软件 WebGL。
  browser = await chromium.launch({ channel: process.env.WALK_BROWSER || 'msedge', args: ['--enable-unsafe-swiftshader'] })
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } }) // 使用桌面视口。
})

// 测试结束时依次关闭浏览器和 Vite，释放本地端口。
after(async () => {
  await browser?.close()
  await server?.close()
})

// 每例重新载入页面，隔离锁定模拟、浏览器监听器及按键状态。
beforeEach(async () => {
  await page.goto(server.resolvedUrls.local[0]) // 打开当前测试站点。
  await page.waitForSelector('html[data-ready=true]') // 等待模型与事件绑定就绪。
  // 在页面中记录实际拾取次数，即使点击落空也能发现误拾取。
  await page.evaluate(() => {
    const { scene, state } = window.readWalk()
    const c = scene.renderer.domElement
    let picks = 0
    const pick = scene.pick.bind(scene) // 保留原拾取函数的场景上下文。
    scene.pick = event => { picks++; pick(event) }
    window.snapshot = () => ({
      mode: scene.navigation, lock: document.pointerLockElement === c, picks,
      pose: [scene.camera.position.x, scene.camera.position.y, scene.camera.position.z, scene.yaw, scene.pitch],
      // 读取画面实际提示和准星可见性，检查页面与输入状态的一致性。
      hint: document.getElementById('view-hint').textContent,
      cross: !document.getElementById('crosshair').hidden,
      keys: [...scene.keys], layer: state.layer, demo: state.paused,
      room: scene.analysis.options.focus, device: state.selected,
    })
  })
})

const click = selector => page.click(selector) // 按选择器在真实页面点击目标中心。
const press = key => page.keyboard.press(key) // 按下并松开指定键。
const snapshot = () => page.evaluate(() => window.snapshot()) // 读取当前页面快照。
const equal = (actual, expected) => assert.deepEqual(actual, expected) // 比较实测值与期望值。
const check = (condition, message) => assert.ok(condition, message) // 检查条件，失败时报告原因。

async function expectMode(mode) {
  // 等待浏览器异步事件送达，分别检查输入状态、提示、锁定元素和准星。
  await page.waitForFunction(expected => {
    const { mode } = window.snapshot()
    // 已进入拖动后备时，本次锁定请求已结束，继续等待只会掩盖失败原因。
    return mode === expected || (expected === 'locked' && mode === 'fallback')
  }, mode)
  const s = await snapshot()
  assert.equal(s.mode, mode, `漫游状态应为 ${mode}，实际为 ${s.mode}（${s.hint}）`)
  equal(s.lock, mode === 'locked')
  equal(s.cross, s.lock)
  const hints = { paused: '点击画面继续漫游', ready: '点击画面锁定鼠标', pending: '正在请求鼠标锁定',
    locked: 'WASD 移动', fallback: 'WASD 移动', orbit: '拖动旋转' }
  check(s.hint.startsWith(hints[mode]), s.hint) // 按模式检查提示前缀。
  return s
}

async function frames() {
  // 用渲染帧作为观察窗口，避免把同一帧的两次采样误判为静止。
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
}

async function hold(key) {
  await page.keyboard.down(key) // 按住待测键。
  await frames()
}

async function move(key) {
  await hold(key)
  await page.keyboard.up(key) // 松开本次移动键。
}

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
      const c = window.readWalk().scene.renderer.domElement
      window.attempts = 0
      c.requestPointerLock = kind === '不支持' ? undefined : () => {
        window.attempts++
        if (kind === '拒绝 Promise') return Promise.reject(new DOMException('锁定请求过于频繁', 'NotAllowedError'))
        if (kind === '同步异常') throw new Error(kind) // 模拟同步抛错。
        // 旧接口返回 void，由浏览器在下一任务派发文档级错误。
        setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0)
      }
    }, failure)
    await click(walk)
    if (failure !== '不支持') await click(canvas)
    await expectMode('fallback')
    await drag()
    await hold('w')
    await press('Escape')
    const stopped = await expectMode('paused')
    check(stopped.pose[2] > -7.6 && stopped.pose[3] > 0 && stopped.pose[4] < 0, '暂停前能够移动和转头')
    equal(stopped.keys, [])
    await page.keyboard.up('w') // 松开暂停前按住的键。
    await drag()
    for (const key of ['w', 'a', 's', 'd', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Shift']) {
      await move(key)
      equal(await snapshot(), stopped)
    }
    await hold('w')
    await click(canvas)
    await move('Shift')
    await page.keyboard.up('w') // 恢复前按住的 W 必须重新按下才生效。
    const resumed = await expectMode('fallback')
    equal([resumed.pose, resumed.picks, resumed.keys], [stopped.pose, 0, []])
    equal(await page.evaluate(() => window.attempts), failure === '不支持' ? 0 : 1) // 恢复不重试锁定。
    await drag()
    await move('w')
    const active = await snapshot()
    check(active.pose[2] > stopped.pose[2] && active.pose[3] > stopped.pose[3], '恢复后能够重新行走和转头')
    await click(canvas)
    equal((await snapshot()).picks, 1)
  })
}

async function simulateLocks() {
  // 在浏览器页面模拟文档级无编号事件，用独立的 Promise 控制每次请求的完成顺序。
  await page.evaluate(() => {
    const c = window.readWalk().scene.renderer.domElement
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
  await click(walk)
  await expectMode('ready')
  await click(canvas)
  await expectMode('pending')
}

// 检查退出、重入、快速点击和不同顺序的异步结果。
test('旧请求迟到、重入和连续点击', async () => {
  await simulateLocks()
  await startRequest()
  await press('r')
  await finish(0, 'success')
  await expectMode('orbit')
  await startRequest()
  await press('r')
  await finish(1, 'reject')
  await finish(1, 'error')
  await expectMode('orbit')

  await startRequest()
  await press('r')
  await startRequest()
  await page.dblclick(canvas) // 在同一次请求等待中连续点击两次。
  equal(await count(), 4)
  await finish(2, 'reject')
  await finish(2, 'error')
  const pending = await expectMode('pending')
  await move('w')
  equal((await snapshot()).pose, pending.pose)
  await finish(3, 'success')
  const active = await expectMode('locked')
  await move('w')
  check((await snapshot()).pose[2] > active.pose[2], '新会话取得锁定后应能行走')
  await press('r')
  await startRequest()
  await press('r')
  await click(walk)
  await finish(4, 'success')
  await expectMode('ready')
  await click(canvas)
  await press('Escape')
  await expectMode('paused')
  await click(canvas)
  await finish(6, 'success')
  await finish(5, 'reject')
  await finish(5, 'error')
  await expectMode('locked')
  equal(await count(), 7)
})

// 交错的成功不能替新 Promise 结算，旧回调也不能覆盖已经锁定的新会话。
test('异步成功交错、等待期间按 Esc 和超时后备', async () => {
  await simulateLocks()
  await startRequest()
  await press('Escape')
  await finish(0, 'success')
  await expectMode('paused')
  await click(canvas)
  await press('r')
  await startRequest()
  await finish(1, 'success')
  equal((await snapshot()).mode, 'pending')
  await finish(2, 'success')
  await expectMode('locked')
  await press('r')
  await startRequest()
  await press('r')
  await startRequest()
  await finish(4, 'success')
  await finish(3, 'success')
  await expectMode('locked')
  await press('r')
  await startRequest()
  await expectMode('fallback')
  await finish(5, 'success')
  await expectMode('fallback')
  equal(await count(), 6)
})

// 模拟 void 接口，匿名失败不能重置已重入的漫游。
test('旧接口的匿名错误与新会话锁定交错', async () => {
  await simulateLocks()
  await page.evaluate(() => { window.legacy = true }) // 切换为仅靠文档事件返回结果。
  await startRequest()
  await press('r')
  await startRequest()
  await finish(0, 'error')
  await expectMode('pending')
  await finish(1, 'change')
  await expectMode('locked')
  equal(await count(), 2)
})

// 浏览器真实锁定，分别从下拉框、滑块、文本框和按钮触发 Esc。
test('控件焦点下优先暂停漫游，保留控件默认行为', async () => {
  await click('[data-mode="comfort"]')
  // 添加临时文本框，并在事件冒泡结束时检查应用有无阻止 Esc 默认行为。
  await page.evaluate(() => {
    const input = document.createElement('input') // 创建普通文本输入控件。
    input.id = 'walk-text'
    document.body.append(input) // 把测试控件挂到当前页面。
    window.addEventListener('keydown', e => {
      if (e.code === 'Escape') window.prevented = e.defaultPrevented
    })
  })
  await click(walk)
  for (const selector of ['#view-select', '#time-control', '#walk-text', '#reset']) {
    await click(canvas)
    await expectMode('locked')
    if (selector === '#view-select') await press('Tab')
    else await page.focus(selector) // 将焦点置于本次待测控件。
    equal(await page.evaluate(() => '#' + document.activeElement.id), selector) // 核对焦点目标。
    await press('Escape')
    await expectMode('paused')
    equal(await page.evaluate(() => window.prevented), false) // 验证默认行为仍允许执行。
  }
  await page.focus('#time-control') // 聚焦模拟时间滑块，检查方向键。
  const time = () => page.inputValue('#time-control') // 获取时间滑块当前值。
  const beforeTime = await time()
  await press('ArrowRight')
  check(await time() !== beforeTime, '方向键应调整滑块')
  await page.focus('#pause') // 空格应由按钮处理一次。
  await press('Space')
  equal((await snapshot()).demo, true)
  await page.selectOption('#view-select', 'living') // 选中客厅预设视点。
  await expectMode('orbit')
  await click('#hide-ui')
  await press('Escape')
  equal(await page.isVisible('#hide-ui'), true) // 普通视点 Esc 退出净屏。
})

// 图层中用实际地面射线选中餐厅，检查净屏、演示暂停及房间选择互不干扰。
test('图层拖动期间按 Esc，松开和首次恢复均不拾取', async () => {
  // 模拟缺少锁定接口，直接进入拖动模式。
  await page.evaluate(() => { window.readWalk().scene.renderer.domElement.requestPointerLock = undefined })
  await page.selectOption('#layer', 'temperature') // 打开温度图。
  await click('[data-perspective="walk"]')
  await expectMode('fallback')
  const room = () => page.evaluate(() => window.readWalk().scene.analysis.options.focus) // 读取选中房间。
  const box = await page.locator(canvas).boundingBox() // 读取当前画布在页面中的边界。
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y) // 将指针移至画布中心。
  await page.mouse.down() // 按住左键准备俯视。
  await page.mouse.move(x, y + 105) // 向下拖动 105 像素，使中心对准餐厅。
  await page.mouse.up() // 结束拖动。
  await click(canvas)
  equal(await room(), 'hall')
  await press('Space')
  await press('h')
  await page.mouse.down() // 模拟按住鼠标时释放漫游输入。
  await press('Escape')
  await page.mouse.up() // 松开暂停前按住的鼠标。
  const paused = await expectMode('paused')
  equal([paused.layer, paused.picks, paused.demo], ['temperature', 1, true])
  equal(await page.isVisible('#restore'), true) // Esc 仍保留净屏。
  await press('h')
  await click(canvas)
  const active = await expectMode('fallback')
  equal([active.pose, active.picks, active.demo, await room()], [paused.pose, 1, true, 'hall'])
  await click(canvas)
  equal(await room(), '')
})

const down = () => page.mouse.down() // 在当前位置按下左键，保持锁定时的朝向。
const up = () => page.mouse.up() // 松开左键，让浏览器生成对应的 click。

// 在真实锁定下瞄准目标，再控制第二次请求的完成时机。
for (const target of ['hall']) {
  // 分别验证图层房间和设备两条拾取路径。
  test('跨状态点击保留选择 / ' + target, async () => {
    const layer = target === 'hall'
    if (layer) await page.selectOption('#layer', 'temperature') // 在图层菜单选择温度。
    await click(layer ? '[data-perspective="walk"]' : walk)
    await click(canvas)
    await expectMode('locked')
    const box = await page.locator(canvas).boundingBox() // 获取画布矩形，计算锁定前的点击中心。
    const x = Math.floor(box.x + box.width / 2), y = Math.floor(box.y + box.height / 2) // 取整到屏幕像素。
    await page.mouse.move(layer ? x : x - 399, y + (layer ? 105 : 44)) // 分别瞄准餐厅地面或泳池设备。
    await frames()
    await down()
    await up()
    const selected = await snapshot()
    equal([selected.picks, layer ? selected.room : selected.device], [1, target])
    await press('Escape')
    await expectMode('paused')
    await simulateLocks()
    await click(canvas)
    await expectMode('pending')
    await down()
    equal((await snapshot()).picks, 1)
    await finish(0, 'success')
    await expectMode('locked')
    await up()
    const resumed = await snapshot()
    console.log('跨状态松开', target, resumed.picks, resumed.room, resumed.device) // 记录目标、拾取数和实际选择。
    equal(resumed, selected)
    await down()
    await up()
    equal((await snapshot()).picks, 2)
    if (layer) equal((await snapshot()).room, '')
    await down()
    await press('Escape')
    await up()
    equal((await expectMode('paused')).picks, 2)
    equal(await count(), 1)
    await click(canvas)
    await finish(1, 'success')
    await expectMode('locked')
    await down()
    await press('r')
    await up()
    equal((await expectMode('orbit')).picks, 2)
  })
}

// 延迟应用收到的成功结果，锁定对象和两次 change 均由 Edge/Chrome 原生接口产生。
test('原生锁定在 Promise 交付前解除，超过超时时限仍暂停', async () => {
  await page.evaluate(() => { // 只包装首次申请，恢复时直接调用原生接口。
    const c = window.readWalk().scene.renderer.domElement
    const native = c.requestPointerLock.bind(c) // 将原生方法绑定到实际画布。
    c.requestPointerLock = () => {
      delete c.requestPointerLock
      // 原生申请成功后保存完成函数，由测试决定何时通知应用。
      return native().then(() => new Promise(resolve => { window.deliver = resolve }))
    }
  })
  await click(walk)
  await click(canvas)
  await page.waitForFunction(() => window.deliver && window.snapshot().lock) // 等待浏览器真正持有锁定。
  await frames()
  const held = await snapshot()
  equal([held.mode, held.lock, held.cross], ['pending', true, false])
  await page.evaluate(() => document.exitPointerLock()) // 由浏览器解锁，绕过应用的 Esc 分支。
  await page.waitForFunction(() => !window.snapshot().lock) // 等待画布失去实际锁定。
  await frames()
  const stopped = await snapshot()
  await page.waitForTimeout(2150) // 跨过原请求的 2 秒超时。
  await hold('w')
  await page.waitForTimeout(200) // 持续按住 W 观察相机位移，单位毫秒。
  await page.keyboard.up('w') // 松开前进键。
  const afterTimeout = await snapshot()
  console.log('原生解锁', stopped.mode, afterTimeout.mode, held.pose[2], afterTimeout.pose[2]) // 输出解锁及超时状态、前后 Z。
  equal([stopped.mode, stopped.pose, stopped.keys], ['paused', held.pose, []])
  equal(afterTimeout, stopped)
  for (const key of ['w', 'a', 's', 'd', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Shift']) {
    await hold(key)
    equal(await snapshot(), stopped)
    await page.keyboard.up(key) // 释放当前测试键。
  }
  await page.mouse.move(490, 330) // 移动到画布内另一点，验证暂停时视角不变。
  await page.evaluate(() => window.deliver()) // 向应用交付旧请求的成功结果。
  equal(await expectMode('paused'), stopped)
  await click(canvas)
  equal((await expectMode('locked')).pose, held.pose)
  await move('w')
  check((await snapshot()).pose[2] > held.pose[2], '重新锁定后应能前进')
})

// 首轮丢失事件，随后连续测量三次匿名错误到后备生效的时间。
test('旧接口超时后连续错误及时生效', async () => {
  await simulateLocks()
  await page.evaluate(() => { window.legacy = true }) // 旧接口仅发文档事件。
  await startRequest()
  await expectMode('fallback')
  const modes = []
  for (let i = 1; i <= 3; i++) {
    await press('r')
    await startRequest()
    const start = performance.now() // 记录派发错误前的单调时钟。
    await finish(i, 'error')
    const mode = (await snapshot()).mode
    modes.push(mode) // 保存事件处理完成时的实际输入状态。
    await expectMode('fallback')
    console.log('旧接口', i + 1, mode, performance.now() - start, 'ms') // 记录轮次、即时状态及到达后备的耗时。
  }
  equal(modes, ['fallback', 'fallback', 'fallback'])
})

// 每种中断单独加载页面，避免同一页面短时间反复申请原生锁定而触发浏览器限流。
for (const [reason, label] of Object.entries({
  pointercancel: '指针取消', blur: '窗口失焦', hidden: '页面隐藏', unlock: '原生解锁',
})) {
  test(label + '使按下记录失效，重新锁定后仅拾取一次', async () => {
    await click(walk)
    await click(canvas)
    await expectMode('locked')
    await down()
    await hold('Shift')
    // 在鼠标按下期间中断输入，检查松开时不会误触。
    await page.evaluate(kind => {
      const c = window.readWalk().scene.renderer.domElement
      if (kind === 'pointercancel') {
        c.dispatchEvent(new PointerEvent(kind, { pointerId: 1 })) // 取消鼠标主指针。
      } else if (kind === 'blur') {
        window.dispatchEvent(new Event(kind)) // 向窗口发送失焦事件。
      } else if (kind === 'hidden') {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true }) // 暂时模拟文档隐藏。
        document.dispatchEvent(new Event('visibilitychange')) // 通知页面可见性已变化。
        delete document.hidden
      } else document.exitPointerLock() // 浏览器直接释放当前锁定。
    }, reason)
    const mode = reason === 'pointercancel' ? 'locked' : 'paused'
    const stopped = await expectMode(mode)
    equal([stopped.keys, stopped.picks], [[], 0])
    await up()
    await page.keyboard.up('Shift') // 松开清理前按下的加速键。
    equal(await snapshot(), stopped)
    if (mode === 'locked') await press('Escape')
    await expectMode('paused')

    await click(canvas)
    equal((await expectMode('locked')).picks, 0)
    await down()
    await up()
    equal((await snapshot()).picks, 1)
  })
}

// 让新旧申请交错，验证退出后到达的通知及重复失败不会结算新请求。
test('连续取消重入、迟到解锁与 Promise 拒绝后的匿名错误', async () => {
  await simulateLocks()
  for (let i = 0; i < 4; i++) {
    await startRequest()
    await press('Escape')
    await expectMode('paused')
    await press('r')
    await expectMode('orbit')
  }
  await finish(0, 'success')
  await expectMode('orbit')
  await startRequest()
  // 模拟旧锁主动清理的 change 迟到，此时新申请尚未获得画布。
  await page.evaluate(() => document.dispatchEvent(new Event('pointerlockchange')))
  await finish(1, 'reject')
  await finish(1, 'error')
  await expectMode('pending')
  await finish(4, 'change')
  await page.evaluate(() => document.exitPointerLock()) // 在 Promise 完成前释放模拟锁定。
  const paused = await expectMode('paused')
  await finish(4, 'reject')
  await finish(4, 'error')
  equal(await snapshot(), paused)
  await click(canvas)
  await finish(5, 'reject')
  await expectMode('fallback')
  await press('r')
  await page.evaluate(() => { window.legacy = true }) // 接下来改用没有请求编号的旧接口。
  await startRequest()
  await finish(5, 'error')
  await expectMode('pending')
  await finish(6, 'change')
  const active = await expectMode('locked')
  await finish(2, 'success')
  await finish(3, 'reject')
  await finish(3, 'error')
  equal(await snapshot(), active)
  await move('w')
  check((await snapshot()).pose[2] > active.pose[2], '新会话可正常行走')
  await press('r')
  // 等待最近取消或拒绝的请求越过有效期，再检查一次旧接口匿名错误。
  await page.waitForTimeout(2100)
  await startRequest()
  await finish(7, 'error')
  equal((await snapshot()).mode, 'fallback')
  equal(await count(), 8)
})

// Promise 拒绝只结算一次，收到补报或越过补报窗口后，新的旧接口错误应立即生效。
test('拒绝后有无重复通知均可切换到旧接口', async () => {
  await simulateLocks()
  for (const i of [0, 2]) {
    await page.evaluate(() => { window.legacy = false }) // 本轮先使用 Promise 接口。
    await startRequest()
    await finish(i, 'reject')
    const failed = await expectMode('fallback')
    if (i === 0) await finish(i, 'error')
    else await page.waitForTimeout(600) // 模拟 600 毫秒内始终没有补报。
    equal(await snapshot(), failed)
    await press('r')
    await page.evaluate(() => { window.legacy = true }) // 重入时切换为只返回 void 的接口。
    await startRequest()
    await finish(i + 1, 'error')
    equal((await snapshot()).mode, 'fallback')
    await press('r')
  }
})

test('漫游时北立面外墙会阻挡镜头，避免穿墙', async () => {
  await page.evaluate(() => {
    const c = window.readWalk().scene.renderer.domElement
    c.requestPointerLock = undefined
  })
  await click(walk)
  await expectMode('fallback')
  await page.keyboard.down('d')
  await page.waitForTimeout(1000)
  await page.keyboard.up('d')
  const side = await snapshot()
  check(side.pose[0] < 1.2, '应先移动到北侧入口外墙前')
  await page.keyboard.down('w')
  await page.waitForTimeout(1600)
  await page.keyboard.up('w')
  const stopped = await snapshot()
  check(stopped.pose[2] < -6.0, '镜头应被北墙挡住，不能进入墙体')
  check(stopped.pose[2] > side.pose[2], '靠近墙面时应仍能前进')
})
