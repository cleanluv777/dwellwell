import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from './life-capture.mjs'

let session
test.after(async()=>{await session?.close()})
async function home(t) {
  const current = session ? await session.openPage() : (session = await launch())
  const {page,errors} = current
  t.after(async()=>{await page.context().close();assert.deepEqual(errors,[])})
  page.setDefaultTimeout(10000)
  await page.click('[data-mode=safety]')
  return page
}

test('泳池有陪同不报警，独自越线自动触发声光和手机通知，点击墙面中控处理',async t=>{
  const p = await home(t)
  await p.evaluate(()=>{
    window.spoken = []
    window.tones = []
    window.stops = 0
    speechSynthesis.speak = u => spoken.push([u.lang,u.text])
    speechSynthesis.cancel = () => {stops++}
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function(...args){tones.push(this.frequency.value);return start.apply(this,args)}
  })
  await p.click('[data-incident=pool]')
  await p.check('#pool-guardian')
  await p.click('#trigger-alert')
  await p.waitForFunction(()=>document.querySelector('#pool-info').textContent.includes('未触发'))
  assert.equal(await p.locator('#alarm-history li').count(),0)
  assert.equal(await p.locator('#family-phone').isVisible(),false)
  await p.uncheck('#pool-guardian')
  await p.click('#trigger-alert')
  assert.equal(await p.locator('#alert-state').textContent(),'检测中')
  await p.waitForSelector('#family-phone')
  assert.match(await p.locator('#phone-body').textContent(),/儿童独自进入泳池/)
  assert.deepEqual(await p.evaluate(()=>tones),[740,988,740])
  assert.match(await p.evaluate(()=>spoken[0].join('/')),/^zh-CN\/安全警告！.*儿童/)
  const intensity = await p.evaluate(()=>inspectHome().scene.alarmLight.intensity)
  await p.waitForFunction(i=>Math.abs(inspectHome().scene.alarmLight.intensity-i)>2,intensity)
  await p.click('[data-camera=security]')
  await p.waitForFunction(()=>!inspectHome().scene.tween)
  await p.click('#scene canvas')
  await p.waitForSelector('#device-detail h2')
  assert.match(await p.locator('#device-detail h2').textContent(),/客厅安全中控/)
  assert.equal(await p.locator('#security-center[open]').count(),0)
  await p.click('[data-inspect-action="security"]')
  await p.waitForSelector('#security-center[open]')
  assert.match(await p.locator('#center-location').textContent(),/花园泳池.*\d\d:\d\d:\d\d/)
  assert.equal(await p.evaluate(()=>spoken.length),1)
  await p.click('#center-resolve')
  assert.equal(await p.evaluate(()=>stops),1)
  await p.click('#center-resolve')
  assert.equal(await p.evaluate(()=>inspectHome().scene.alarmLight.visible),false)
  await p.reload()
  await p.waitForSelector('html[data-ready=true]')
  await p.click('[data-mode=safety]')
  await p.click('#open-center')
  assert.equal(await p.locator('#alarm-history li').count(),1)
  assert.match(await p.locator('#alarm-history li').textContent(),/泳池越界.*已解除.*触发.*确认.*解除/)
})

test('模拟生活可从客厅屏幕处理安全页发出的求助，关闭中控恢复控制',async t=>{
  const p = await home(t)
  await p.click('#panel-sound')
  await p.click('[data-assist=oldbath]')
  await p.click('#trigger-alert')
  await p.click('[data-mode=life]')
  await p.waitForFunction(()=>inspectHome().life.ready)
  await p.evaluate(()=>{
    const l=inspectHome().life, q=sites.find(s=>s.id==='living')
    Object.assign(l.p,{x:q.x,z:q.z,yaw:q.yaw})
    l.camera.reset(q.yaw);l.selected=q.id;l.ui=0
  })
  await p.waitForFunction(()=>inspectHome().life.target?.id==='living')
  await p.keyboard.press('e')
  await p.click('#life-menu [data-l=security]')
  await p.waitForSelector('#security-center[open]')
  assert.equal(await p.evaluate(()=>inspectHome().state.paused),true)
  assert.match(await p.locator('#center-location').textContent(),/老人浴室/)
  assert.equal(await p.locator('#center-sound').textContent(),'开启声音')
  await p.click('#center-resolve')
  await p.click('#center-resolve')
  await p.keyboard.press('Escape')
  await p.waitForFunction(()=>!inspectHome().state.paused)
  assert.deepEqual(await p.evaluate(()=>[inspectHome().state.alert,document.activeElement.tagName]),['cleared','CANVAS'])
  await p.click('[data-mode=safety]')
  assert.equal(await p.locator('#alert-state').textContent(),'已解除')
})

test('手机通知可进入中控，静音不影响厨房、车库联动和记录',async t=>{
  const p = await home(t)
  await p.click('#panel-sound')
  await p.evaluate(()=>{window.spoken=0;speechSynthesis.speak=()=>{spoken++}})
  for (const id of ['smoke','garage']) {
    await p.click('[data-incident='+id+']')
    await p.click('#trigger-alert')
    await p.click('#phone-open')
    await p.click('#center-resolve')
    assert.equal(await p.evaluate(()=>inspectHome().state.incident==='garage'?inspectHome().state.garageClosed:!inspectHome().state.env.cooking),true)
    await p.click('#center-resolve')
    await p.click('#close-center')
  }
  assert.equal(await p.evaluate(()=>spoken),0)
  assert.equal(await p.locator('#alarm-history li').count(),2)
})
