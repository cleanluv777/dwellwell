import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from './life-capture.mjs'
import { mkdir } from 'node:fs/promises'

test('Edge · 生活入口、键鼠、菜单、存档、图层、反复进出及分辨率',async()=>{
  const {page,close,errors}=await launch()
  const folder=process.env.CAPTURE_DIR||'.blender/shots'
  await mkdir(folder,{recursive:true}) // 创建截图目录。
  const press=k=>page.keyboard.press(k) // 真实按下并释放指定键。
  const wait=fn=>page.waitForFunction(fn,null,{timeout:30000}) // 等待页面条件，最长 30 秒。
  const read=fn=>page.evaluate(fn) // 在网页上下文读取状态。
  const click=selector=>page.click(selector) // 由浏览器点击目标元素。
  const shot=name=>page.screenshot({path:folder+'/'+name+'.jpg',quality:90}) // 输出当前视口截图。
  const ok=(v,m)=>assert.ok(v,m) // 断言界面或状态条件。
  const equal=(v,w)=>assert.deepEqual(v,w) // 核对两次状态快照。
  const life='[data-mode=life]',overview='[data-mode=overview]',canvas='#scene canvas'
  const enter=async()=>{await click(life);await wait(()=>inspectHome().life.ready)}
  const delay=ms=>page.waitForTimeout(ms) // 给渲染、动画或浏览器输入留出指定毫秒。
  const place=async id=>{
    // 只在测试站点传入校准锚点，后续全部使用真实页面操作。
    await page.evaluate(id=>{
      const q=sites.find(o=>o.id===id),{life:l}=inspectHome() // 读取模型校准位置。
      Object.assign(l.p,{x:q.x,z:q.z,yaw:q.yaw}) // 设置测试起点。
      l.motion.stop();l.camera.reset(q.yaw);l.selected=id;l.ui=0
    },id)
    await page.waitForFunction(id=>inspectHome().life.target?.id===id,id,{timeout:8000}) // 等待目标提示命中。
  }
  try{
    // 延迟首次加载，验证用户在请求中切走后的状态隔离。
    let release
    const gate=new Promise(r=>{release=r}) // 由测试放行资源请求。
    await page.route('**/adult.glb',async r=>{await gate;await r.continue()}) // 只延迟人物资源。
    await click(life);await click(overview);release()
    await delay(450)
    ok(await read(()=>!inspectHome().life.active&&!inspectHome().life.stage),'载入取消')
    await enter()
    const info=await read(()=>{
      const {scene}=inspectHome(),gl=scene.renderer.getContext() // 获取实际 WebGL 上下文。
      const ext=gl.getExtension('WEBGL_debug_renderer_info') // 读取渲染设备类型。
      return [navigator.userAgent,ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)] // 当前浏览器和驱动。
    })
    console.log(info)
    await click(canvas);await wait(()=>document.pointerLockElement||inspectHome().scene.navigation==='fallback')
    const locked=await read(()=>inspectHome().scene.navigation)
    console.log('pointer',locked)
    equal(locked,'locked')
    await page.mouse.move(680,345,{steps:3}) // 分三步移动指针以检验水平和垂直视角。
    await wait(()=>inspectHome().life.camera.yaw!==0)
    await page.mouse.wheel(0,-200) // 滚轮拉近 0.4 米。
    await wait(()=>inspectHome().life.camera.distance<2.8)
    await press('r')
    await page.keyboard.down('w') // 向正门行走。
    await wait(()=>inspectHome().life.p.z<5.45)
    await shot('Walk')
    await shot('Walk-next')
    await wait(()=>inspectHome().life.p.z<4.33)
    await shot('Door')
    await page.keyboard.up('w') // 松开前进键。
    await wait(()=>inspectHome().life.p.z<4.1)
    await press('Escape');await wait(()=>inspectHome().state.paused&&!document.pointerLockElement)
    const minute=await read(()=>inspectHome().life.p.minute)
    await delay(380);equal(await read(()=>inspectHome().life.p.minute),minute)
    await press('Space')
    await press('r')
    await page.keyboard.down('Shift');await page.keyboard.down('d') // 沿庭院向右跑步。
    await wait(()=>inspectHome().life.stage.actor.current==='Run')
    await shot('Run')
    await shot('Run-next')
    await page.keyboard.up('d');await page.keyboard.up('Shift') // 结束跑步。
    await press('r')
    await place('sofa')
    await press('Tab');ok(await read(()=>inspectHome().life.target.id!=='sofa'),'Tab')
    await place('sofa')
    await press('e');await wait(()=>inspectHome().life.hud.menu.length>0)
    await press('ArrowDown');await press('ArrowDown');await press('Enter')
    await wait(()=>inspectHome().state.roomModes.living==='cinema')
    await press('3');await wait(()=>inspectHome().state.roomModes.living==='reading')
    await press('e');await wait(()=>!inspectHome().life.behavior.job)
    await place('living');await press('e');await click('[data-l=light]')
    await wait(()=>inspectHome().state.lights?.living?.brightness===0)
    await wait(()=>!inspectHome().life.behavior.job)
    await place('bed');await press('e');await press('1')
    await wait(()=>inspectHome().life.p.rest?.action==='Sleep')
    await click('[data-l=save]');await wait(()=>document.querySelector('#life-message').textContent==='进度已保存')
    await page.reload() // 重新建页，从 IndexedDB 恢复。
    await page.waitForSelector('html[data-ready=true]') // 等待住宅加载完成。
    await enter();equal(await read(()=>inspectHome().life.behavior.job?.name),'Sleep')
    await press('r')
    await place('pool');await press('e')
    await wait(()=>inspectHome().life.p.swimming)
    await click('[data-mode=safety]');await enter()
    ok(await read(()=>inspectHome().life.p.swimming),'泳池恢复')
    await press('e');await wait(()=>!inspectHome().life.p.swimming)
    await press('r')
    await read(()=>window.dispatchEvent(new Event('blur'))) // 模拟失焦，检查暂停。
    await wait(()=>inspectHome().state.paused)
    await click('[data-l=activity]')
    await wait(()=>inspectHome().state.layer==='activity')
    await delay(1100);await shot('Heatmap')
    await click('[data-perspective=walk]');await enter()
    await wait(()=>inspectHome().scene.view==='life')
    const mem=()=>read(()=>({...inspectHome().scene.renderer.info.memory})) // 抄录 Three.js 分配计数。
    await delay(550)
    const initial=await mem()
    for(let i=0;i<10;i++){
      await click(overview)
      ok(await read(()=>{const {scene,life}=inspectHome();return !document.pointerLockElement&&!life.stage.world.visible&&life.hud.root.hidden&&scene.camera.near===.055}))
      await enter()
    }
    await delay(450)
    const end=await mem()
    console.log('ten cycles',initial,end)
    ok(end.geometries<=initial.geometries+3&&end.textures<=initial.textures+1)
    equal(await read(()=>document.querySelectorAll('#life-hud').length),1)
    for(const [width,height] of [[1920,1080],[1440,900],[1366,768],[390,844],[1280,720]]){
      await page.setViewportSize({width,height}) // 按验收尺寸调整独立测试标签页。
      await delay(500)
      const layout=await read(()=>[...document.querySelectorAll('#mode-nav button,#life-hud section:not([hidden]),#life-prompt')].every(el=>{
        const r=el.getBoundingClientRect() // 用实际边界检查是否溢出窗口。
        return r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1
      }))
      await shot('HUD-'+width);ok(layout,String(width))
    }
    const fps=await read(async()=>{
      const {scene}=inspectHome()
      const start=performance.now(),frames=scene.renderer.info.render.frame // 记录真实计时与初始帧编号。
      await new Promise(resolve=>setTimeout(resolve,4200)) // 采样约 4.2 秒。
      return [(scene.renderer.info.render.frame-frames)*1000/(performance.now()-start),document.querySelector('#fps').textContent]
    })
    console.log('1280x720 FPS',fps)
    await press('Space');await click('[data-l=new]');await click('[data-l=confirm]')
    await wait(()=>inspectHome().life.p.day===1&&inspectHome().life.p.outfit==='Daily')
    await click(overview);await wait(()=>inspectHome().scene.controls.enabled)
    equal(errors,[])
  }finally{await close()}
})
