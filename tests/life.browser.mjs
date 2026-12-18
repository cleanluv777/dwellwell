import test from 'node:test'
import assert from 'node:assert/strict'
import { launch } from './life-capture.mjs'
import { mkdir } from 'node:fs/promises'

// 共享测试服务器与 Edge 进程，每个用例独享浏览器上下文及 IndexedDB。
let session
async function isolatedPage(){
  if(session)return session.openPage()
  session=await launch()
  return session
}
test.after(async()=>{await session?.close()}) // 全部用例结束后关闭 Edge 和 Vite。

test('Edge · 生活入口、键鼠、菜单、存档、图层、反复进出及分辨率',async()=>{
  const {page,errors}=await isolatedPage()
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
    await wait(()=>inspectHome().life.p.z>-5.0)
    await shot('Walk')
    await shot('Walk-next')
    await wait(()=>inspectHome().life.p.z>-4.4)
    await shot('Door')
    await page.keyboard.up('w') // 松开前进键。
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
    await click('[data-perspective=section]')
    await wait(()=>inspectHome().scene.view==='section'&&inspectHome().state.layer==='activity')
    await enter()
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
  }finally{await page.context().close()} // 回收该用例的标签和存储。
})

// 每个返修场景使用独立 Edge 存储和仅测试服务器注入的 inspectHome。
function repair(title,run){
  test('返修 · '+title,async()=>{
    const {page,errors}=await isolatedPage()
    const read=(fn,arg)=>page.evaluate(fn,arg) // 在隔离页面执行观测函数，arg 为场景参数。
    const press=k=>page.keyboard.press(k) // 按下并释放物理键。
    const click=q=>page.click(q,{timeout:10000}) // 点击可见选择器，十秒内应可操作。
    const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:15000}) // 等待给定场景条件，最多十五秒。
    const enter=async()=>{await click('[data-mode=life]');await wait(()=>inspectHome().life.ready)}
    const place=async(id,props={})=>{
      await read(([id,props])=>{
        const l=inspectHome().life,q=sites.find(t=>t.id===id) // 找到目标以设置独立场景起点。
        Object.assign(l.p,{x:q.x,z:q.z,yaw:q.yaw},props) // 覆盖本场景的起点与背包。
        l.motion.stop();l.selected=id;l.ui=0;l.target=undefined
      },[id,props])
      await wait(id=>inspectHome().life.target?.id===id,id)
    }
    const eq=(a,b)=>assert.deepEqual(a,b) // 比较实测结果和期望值。
    const ok=(v,m)=>assert.ok(v,m) // 验证条件并输出诊断。
    try{await run({page,read,press,click,wait,enter,place,eq,ok});eq(errors,[])}
    finally{await page.context().close()} // 关闭当前场景的全部标签及存储。
  })
}

repair('出生点到门、途中取消、绕障入座逐帧同步',async({enter,read,press,wait,place,eq,ok})=>{
  await enter()
  await wait(()=>inspectHome().life.target?.id==='back')
  await read(()=>{
    const l=inspectHome().life,tick=l.tick.bind(l)
    const xy=v=>[v.x,v.z]
    window.framesLog=[]
    window.captureFrame=()=>{
      const j=l.behavior.job
      return {phase:j?.phase,p:xy(l.p),root:xy(l.stage.actor.root.position),focus:xy(l.stage.focus),
        trail:xy(l.p.today.trail.at(-1)),turns:j?.path.length}
    }
    l.tick=dt=>{
      tick(dt)
      framesLog.push({...captureFrame(),dt})
    }
  })
  const start=await read(()=>captureFrame())
  eq(start.p,[1.2,-5.25])
  await place('front',{x:1.2,z:-7.6})
  const approachStart=await read(()=>{const p=inspectHome().life.p;return [p.x,p.z]})
  await read(()=>{framesLog.length=0})
  await press('e');await press('1')
  await wait(()=>inspectHome().life.p.z>-7.02)
  await press('e')
  await wait(()=>!inspectHome().life.behavior.job&&framesLog.at(-1).phase===undefined)
  const cancelled=await read(()=>framesLog.splice(0))
  const middle=cancelled.filter(f=>f.phase==='approach')
  ok(middle.length>1&&cancelled.at(-1).p[1]>-7.6)
  const verify=(frames,initial)=>{
    let previous=initial
    for(const f of frames){
      const step=Math.hypot(f.p[0]-previous[0],f.p[1]-previous[1])
      ok(step<=1.28*f.dt+1e-6,'自动走位超出本帧步长')
      previous=f.p
      for(const key of ['root','focus','trail']){
        const d=Math.hypot(f.p[0]-f[key][0],f.p[1]-f[key][1])
        ok(d<=(key==='trail'?.220001:1e-6),JSON.stringify(f))
      }
    }
  }
  verify(cancelled,approachStart)
  for(const id of ['front','sofa']){
    if(id==='front')await place('front',{x:1.2,z:-7.6})
    else await place('sofa',{x:-1.0,z:3.25})
    await press('e');await read(()=>{framesLog.length=0});await press('1')
    await wait(()=>framesLog.some(f=>f.phase==='align'))
    const walk=await read(()=>framesLog.filter(f=>['approach','align'].includes(f.phase)))
    verify(walk,id==='front'?[1.2,-7.6]:[-1.0,3.25])
    ok(walk.length>1&&walk[0].turns>=1)
    eq(walk.at(-1).p,id==='front'?[1.2,-6.9]:[-1.55,3.25])
    if(id==='front')await wait(()=>!inspectHome().life.behavior.job)
    else await wait(()=>inspectHome().life.p.rest?.action==='SitIdle')
  }
})

for(const [id,event,key] of [['stove','smoke','2'],['garage','garage','mouse'],['help','assistance'],['sensor','pool']]){
  repair('告警 '+id+' 的接触、确认、复查和再次触发',async({enter,place,read,press,click,wait,eq})=>{
    await enter();await press('f')
    eq(await read(()=>inspectHome().state.alert),'ready')
    await read(()=>{
      const b=inspectHome().life.behavior,contact=b.contact.bind(b) // 包装原接触处理器，统计真实触发次数。
      window.hits=0
      b.contact=(j,p,s)=>{if(j.action==='alarm')hits++;contact(j,p,s)}
    })
    for(let n=1;n<=2;n++){
      await place(id,id==='stove'?{food:n===1?'empty':'raw'}:id==='garage'?{z:4.8}:{})
      if(id==='sensor'&&n===1)await click('#life-prompt')
      else await press('e')
      if(key==='mouse')await click('#life-menu [data-l=alarm]')
      else if(key)await press(n===1?key:'3')
      eq(await read(()=>{const {life:l,state:s}=inspectHome();return [l.hud.menu,l.behavior.job?.action,s.alert]}),[[],'alarm',n===1?'ready':'cleared'])
      await wait(()=>inspectHome().state.alert==='pending'&&!inspectHome().life.behavior.job)
      eq(await read(()=>[inspectHome().state.incident,hits,inspectHome().life.p.pending]),[event,n,[]])
      if(id==='garage')eq(await read(()=>inspectHome().state.garageClosed),false)
      await press('f');eq(await read(()=>inspectHome().state.alert),'confirmed')
      if(id==='garage')eq(await read(()=>inspectHome().state.garageClosed),true)
      await click('#life-alert');eq(await read(()=>inspectHome().state.alert),'cleared')
    }
  })
}

repair('起床子菜单、普通菜单和动作中失焦与隐藏均只暂停保存一次',async({page,enter,read,press,click,place,wait,eq})=>{
  await enter()
  const context=page.context() // 只在本用例的无头浏览器内切换焦点。
  const cdp=await context.newCDPSession(page) // 连接到游戏标签页。
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false}) // 关闭 Playwright 的始终聚焦模拟，接收浏览器原生失焦事件。
  await read(()=>{
    const l=inspectHome().life,save=l.save.bind(l) // 保留原有数据库提交。
    window.saves=0;l.save=(...args)=>{saves++;return save(...args)}
    window.snapshot=()=>[l.p.minute,l.p.needs,l.p.tank,l.p.water,l.p.kwh,l.behavior.job?.elapsed,l.behavior.job?.progress]
    window.addEventListener('blur',e=>{if(e.isTrusted)window.onLoss=snapshot()}) // 仅在浏览器实际失焦的瞬间记录。
  })
  for(const mode of ['bed','sofa','locked','free','desk']){
    if(mode==='sofa'||mode==='locked'){
      await click('#scene canvas');await wait(()=>!!document.pointerLockElement)
    }
    if(['bed','sofa','desk'].includes(mode)){
      await place(mode);await press('e')
      if(mode==='bed'){await press('3');await wait(()=>inspectHome().life.hud.menu[0]==='at6')}
      if(mode==='desk')await wait(()=>inspectHome().life.p.rest?.action==='UseComputer')
    }
    eq(await read(()=>inspectHome().state.paused),false)
    await read(()=>{window.saves=0;window.onLoss=null})
    let before
    if(mode==='sofa'||mode==='free'){
      before=await read(()=>{
        Object.defineProperty(document,'hidden',{configurable:true,value:true}) // 在测试页面模拟浏览器隐藏标记。
        document.dispatchEvent(new Event('visibilitychange')) // 触发隐藏通知。
        delete document.hidden
        return snapshot()
      })
      eq(await read(()=>inspectHome().state.paused),true)
    }else{
      const other=await context.newPage() // 真实切换到第二个空标签，覆盖子菜单、锁定中和持续动作。
      await other.bringToFront() // 只改变隔离无头浏览器的活动页。
      await wait(()=>window.onLoss!==null)
      before=await read(()=>window.onLoss)
      await other.close() // 回到游戏页，验证仍需手动恢复。
      await page.bringToFront() // 将焦点交还测试页面。
    }
    await read(()=>window.dispatchEvent(new Event('blur'))) // 重复通知不得重复存档。
    await page.waitForTimeout(280) // 跨多个真实渲染帧检查冻结。
    eq(await read(()=>[inspectHome().state.paused,inspectHome().scene.navigation,inspectHome().life.h.keys.size,saves,snapshot()]),[true,'paused',0,1,before])
    await press('Space');await wait(()=>!inspectHome().state.paused)
  }
})

repair('120 L 灌溉、暂停退出、住宅耗水与同页重入',async({page,enter,click,read,press,eq})=>{
  await enter()
  const before=await read(()=>{
    const {life:l,scene,state:s}=inspectHome()
    const step=scene.updateWater.bind(scene) // 保留真实住宅计算，将后台水量更新改为手动步进。
    window.waterStep=step;scene.updateWater=()=>{}
    l.p.rate=10;l.p.tank=120;s.weather='sunny';s.irrigating=true
    l.refresh();l.tick(.12);l.pause()
    return [l.p.tank,scene.storedWater]
  })
  await click('[data-mode=overview]')
  const after=await read(()=>{
    const {scene,state}=inspectHome(),handoff=scene.storedWater
    waterStep(.25);state.irrigating=false
    return [handoff,scene.storedWater]
  })
  console.log('储水 退出前/交接/住宅耗水后',before,after)
  eq(before[0],105.6);eq(after,[105.6,99.6])
  await enter();await press('Space')
  eq(await read(()=>inspectHome().life.p.tank),99.6)
  for(const [mode,expected] of [['refill',115],['rain',15.3067],['empty',0]]){
    // 用实际仿真函数固定推进一分钟，再由页面导航交接。
    const value=await read(async mode=>{
      const {advance}=await import('/src/life/model.ts') // 仅在测试服务器加载仿真模块。
      const {life:l,state:s}=inspectHome()
      if(!s.paused)l.pause()
      l.p.tank=mode==='refill'?120:mode==='rain'?0:1
      s.weather=mode==='rain'?'rain':'sunny';s.irrigating=mode==='empty';s.paused=false
      l.p.can=0;l.p.holding=true
      advance(l.p,s,mode==='refill'?4:1,mode==='refill'?'FillCan':'Idle')
      l.pause()
      return l.p.tank
    },mode)
    await click('[data-mode=overview]')
    const handoff=await read(()=>{const {scene,state}=inspectHome();state.weather='sunny';return scene.storedWater})
    eq(handoff,value);eq(+value.toFixed(4),expected) // 以四位小数核对固定步长的收支。
    await enter();eq(await read(()=>inspectHome().life.p.tank),value)
  }
  await press('Space')
  await page.reload() // 刷新并读取退出前提交的空罐记录。
  await page.waitForSelector('html[data-ready=true]') // 等待场景可用。
  await enter();eq(await read(()=>inspectHome().life.p.tank),0)
})

repair('新页面来回切换热力来源、载入玩家活动和清除记录',async({page,enter,press,click,read,wait,ok,eq})=>{
  await page.selectOption('#layer','activity') // 通过原生图层选择框进入活动视图。
  const summary=()=>read(()=>document.querySelector('#life-summary').textContent) // 读取活动摘要。
  const counts=()=>read(()=>{
    const a=inspectHome().scene.analysis
    return [a.readings.get('living').value,a.route.visible,a.route.geometry.drawRange.count] // 读取客厅时长和路径绘制范围。
  })
  for(const source of ['today','all','family','today']){
    await click('[data-source='+source+']')
    if(source==='family')eq((await counts())[0],404)
    else{
      eq(await counts(),[0,false,0])
      ok((await summary()).includes('尚未载入')) // 未加载和已清除使用不同提示。
      ok(await read(()=>document.querySelector('#field-detail').textContent.includes('0%'))) // 占比应为零。
    }
  }
  await enter();await press('w');await wait(()=>inspectHome().life.p.today.trail.length>0)
  await press('Space');await click('#life-menu [data-l=activity]')
  await wait(()=>inspectHome().scene.analysis.route.visible)
  page.once('dialog',dialog=>dialog.accept()) // 只确认本测试的清除操作。
  await click('#clear-life')
  eq(await summary(),'暂无活动');eq(await counts(),[0,false,0])
  await click('[data-source=family]');eq((await counts())[0],404)
  await click('[data-source=all]');eq(await counts(),[0,false,0])
})

repair('损坏档保护、手动保存及电脑与游泳刷新恢复',async({page,enter,click,press,read,wait,place,eq,ok})=>{
  await read(async()=>{
    const {openSave,transfer}=await import('/src/life/storage.ts') // 使用测试页面自己的 IndexedDB 连接。
    const {life,state}=inspectHome()
    await openSave();await transfer({player:{...life.p,pending:null,kwh:'bad'},house:{...state,baseLoad:9}})
  })
  await enter()
  ok(await read(()=>document.querySelector('#life-message').textContent.includes('存档损坏'))) // 提示必须明确。
  eq(await read(()=>inspectHome().state.baseLoad),2.9)
  await read(()=>{const l=inspectHome().life;l.saved=13;l.tick(.01)}) // 越过自动保存周期。
  await press('Space');await click('[data-mode=overview]')
  eq(await read(async()=>{const {transfer}=await import('/src/life/storage.ts');return (await transfer()).player.kwh}),'bad')
  await enter()
  const saveReload=async()=>{
    await click('.time [data-l=save]')
    await wait(()=>document.querySelector('#life-message').textContent==='进度已保存')
    await page.reload() // 从同一来源重新读取已提交的快照。
    await wait(()=>document.documentElement.dataset.ready==='true');await enter()
  }
  await place('desk');await press('e');await wait(()=>inspectHome().life.p.rest?.action==='UseComputer')
  await saveReload()
  eq(await read(async()=>{
    const {openSave}=await import('/src/life/storage.ts') // 在隔离页面检查备份槽。
    const db=await openSave()
    return new Promise((resolve,reject)=>{ // 等待 IndexedDB 返回原始记录。
      const r=db.transaction('life').objectStore('life').get('recovery') // 在生活表只读事务中读取损坏档备份。
      r.onsuccess=()=>resolve(r.result?.player.kwh) // 返回原始非法字段。
      r.onerror=()=>reject(r.error) // 透传读取错误。
    })
  }),'bad')
  eq(await read(()=>[inspectHome().life.behavior.job?.action,inspectHome().state.computer]),['UseComputer',true])
  await press('r');await place('pool');await press('e');await wait(()=>inspectHome().life.p.swimming)
  await saveReload();eq(await read(()=>inspectHome().life.p.swimming),true)
  await read(()=>{const l=inspectHome().life;l.p.x=-6.30;l.p.z=-11.4}) // 从新泳池台阶旁的合法水面开始。
  await press('e');await wait(()=>!inspectHome().life.p.swimming)
  eq(await read(()=>inspectHome().life.p.outfit),'Daily')
})

repair('二次返修 残缺 v1 存档保护、手动保存备份及设置修改',async({page,enter,read,press,click,wait,eq,ok})=>{
  const original=await read(async()=>{
    const {openSave,transfer}=await import('/src/life/storage.ts') // 用页面自己的数据库连接写入残缺旧档。
    const original={player:{version:1},house:inspectHome().state}
    await openSave();await transfer(original)
    return JSON.stringify(original) // 保留原始记录的可比较副本，刷新后仍由测试持有。
  })
  const same=()=>read(async expected=>{
    const {transfer}=await import('/src/life/storage.ts')
    return JSON.stringify(await transfer())===expected
  },original)
  await enter()
  ok(await read(()=>inspectHome().life.protectSave),'残缺档应进入保护')
  ok(await read(()=>document.querySelector('#life-message').textContent.includes('存档损坏')),'残缺档应提示损坏')
  ok(await same(),'进入后原档保留')
  await read(()=>{const l=inspectHome().life;l.saved=13;l.tick(.01)}) // 越过自动保存周期。
  await page.waitForTimeout(200)
  ok(await same(),'定时保存不得覆盖')
  await press('Space');await wait(()=>inspectHome().state.paused)
  await page.waitForTimeout(200)
  ok(await same(),'暂停不得覆盖')
  await read(()=>window.dispatchEvent(new Event('blur')))
  await wait(()=>inspectHome().state.paused)
  await page.waitForTimeout(200)
  ok(await same(),'失焦不得覆盖')
  await read(()=>inspectHome().life.clearRecords())
  await page.waitForTimeout(200)
  ok(await same(),'清除轨迹不得覆盖')
  await click('[data-mode=overview]')
  await page.waitForTimeout(250)
  ok(await same(),'切换模块不得覆盖')
  await page.reload()
  await page.waitForSelector('html[data-ready=true]')
  await enter()
  ok(await read(()=>inspectHome().life.protectSave),'刷新后仍保护')
  ok(await same(),'刷新后原档保留')
  await press('Space');await wait(()=>inspectHome().state.paused)
  await click('#life-rate');await click('#life-sky')
  eq(await read(()=>[inspectHome().life.p.rate,inspectHome().state.weather,
    document.querySelector('#life-rate').textContent,document.querySelector('#life-sky').textContent]),[2,'cloudy','2×','多云'])
  await page.waitForTimeout(200)
  ok(await same(),'保护中修改设置不得覆盖原档')
  await click('#life-menu [data-l=save]')
  await wait(()=>document.querySelector('#life-message').textContent==='进度已保存')
  await page.waitForTimeout(200)
  const saved=await read(async()=>{
    const {openSave,transfer,restore}=await import('/src/life/storage.ts')
    const current=await transfer()
    const db=await openSave()
    const recovery=await new Promise((resolve,reject)=>{
      const r=db.transaction('life').objectStore('life').get('recovery') // 读取同事务写入的损坏档备份。
      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)
    })
    return {current,recovery,valid:!!restore(current),protect:inspectHome().life.protectSave}
  })
  eq(JSON.stringify(saved.recovery),original) // 备份槽保存原始对象。
  ok(saved.valid,'新档必须通过完整校验')
  eq([saved.current.player.rate,saved.current.house.weather,saved.protect],[2,'cloudy',false])
})

repair('二次返修 有效旧档恢复坐标属性时间与持续动作',async({enter,read,press,wait,eq,ok})=>{
  const expected=await read(async()=>{
    const {fresh}=await import('/src/life/model.ts')
    const {openSave,transfer}=await import('/src/life/storage.ts')
    const p=fresh()
    Object.assign(p,{version:1,x:0,z:5.5,yaw:.7,day:2,minute:600,rate:5,needs:[60,55,70,65,75],
      tank:88.5,can:2.5,book:true,food:'clean',portion:.4,outfit:'Night',beforePool:'Daily',
      exposure:3,setpoint:23,rest:{id:'desk',action:'UseComputer',elapsed:42,wake:3*1440+420}})
    delete p.kwh;delete p.pending;delete p.all // 正常旧档缺少这三项后续统计。
    const house={...inspectHome().state,weather:'cloudy',baseLoad:3.4}
    await openSave();await transfer({player:p,house})
    return {x:p.x,z:p.z,yaw:p.yaw,day:p.day,minute:p.minute,needs:p.needs,rate:p.rate,tank:p.tank,
      can:p.can,book:p.book,food:p.food,portion:p.portion,outfit:p.outfit,exposure:p.exposure,setpoint:p.setpoint}
  })
  await enter()
  await press('Space');await wait(()=>inspectHome().state.paused)
  const actual=await read(()=>{
    const {life:l,state:s}=inspectHome(),j=l.behavior.job
    return {x:l.p.x,z:l.p.z,yaw:l.p.yaw,day:l.p.day,minute:l.p.minute,needs:l.p.needs,rate:l.p.rate,
      tank:l.p.tank,can:l.p.can,book:l.p.book,food:l.p.food,portion:l.p.portion,outfit:l.p.outfit,
      exposure:l.p.exposure,setpoint:l.p.setpoint,pending:l.p.pending,
      job:[j?.action,j?.phase,j?.progress,j?.elapsed],rest:l.p.rest?.action,weather:s.weather,baseLoad:s.baseLoad}
  })
  console.log('旧档恢复',expected,actual)
  eq([actual.x,actual.z,actual.yaw,actual.day,actual.book,actual.food,actual.portion,actual.outfit,actual.rate,
    actual.tank,actual.can,actual.setpoint,actual.pending,actual.rest,actual.weather,actual.baseLoad],
  [expected.x,expected.z,expected.yaw,expected.day,true,expected.food,expected.portion,expected.outfit,expected.rate,
    88.5,2.5,23,[],'UseComputer','cloudy',3.4])
  ok(Math.abs(actual.minute-600)<12,'恢复的分钟应接近存档值')
  ok(actual.needs.every((v,i)=>Math.abs(v-expected.needs[i])<2),'恢复的属性应接近存档值')
  ok(Math.abs(actual.exposure-expected.exposure)<2,'恢复的暴露量应接续存档')
  eq([actual.job[0],actual.job[1],actual.job[2]],['UseComputer','perform',1])
  ok(Math.abs(actual.job[3]-42)<12,'持续动作进度应接续存档')
})

repair('二次返修 模型加载期间真实失焦，完成后仍保持暂停',async({page,enter,read,press,wait,eq,ok})=>{
  await read(async()=>{
    const {fresh}=await import('/src/life/model.ts')
    const {openSave,transfer}=await import('/src/life/storage.ts')
    const p=fresh()
    p.rest={id:'desk',action:'UseComputer',elapsed:30,wake:2*1440+420}
    await openSave();await transfer({player:p,house:inspectHome().state}) // 准备可观察进度的持续动作。
  })
  await read(()=>{window.blurred=0;window.addEventListener('blur',e=>{if(e.isTrusted)blurred++})})
  await read(()=>{
    const l=inspectHome().life,save=l.save.bind(l)
    window.saves=0;l.save=(...args)=>{saves++;return save(...args)} // 统计载入与后台切换触发的实际提交。
  })
  const context=page.context()
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false}) // 让浏览器发送真实失焦。
  let release
  const gate=new Promise(r=>{release=r})
  await page.route('**/adult.glb',async r=>{await gate;await r.continue()})
  await page.click('[data-mode=life]',{timeout:10000}) // 加载中的进入不能用等待 ready 的封装。
  await wait(()=>inspectHome().life.active&&!inspectHome().life.ready)
  const other=await context.newPage();await other.bringToFront()
  await wait(()=>window.blurred>0)
  release() // 保持页面在后台，放行人物模型。
  await wait(()=>inspectHome().life.ready)
  await other.close();await page.bringToFront()
  await wait(()=>inspectHome().state.paused)
  eq(await read(()=>[inspectHome().life.hud.menu.includes('resume'),inspectHome().scene.navigation,inspectHome().life.h.keys.size]),
    [true,'paused',0])
  eq(await read(()=>window.saves),1) // 加载完成只提交一次暂停快照。
  const snap=()=>read(()=>{const l=inspectHome().life,j=l.behavior.job;return {
    minute:l.p.minute,needs:l.p.needs,tank:l.p.tank,water:l.p.water,kwh:l.p.kwh,
    job:[j?.action,j?.elapsed,j?.progress]}})
  const before=await snap()
  await page.waitForTimeout(350)
  eq(await snap(),before)
  await read(()=>window.dispatchEvent(new Event('blur')))
  await wait(()=>inspectHome().state.paused)
  eq(await read(()=>[window.saves,inspectHome().scene.navigation,inspectHome().life.h.keys.size]),[1,'paused',0])
  await press('Space');await wait(()=>!inspectHome().state.paused)
  await page.waitForTimeout(350)
  ok((await read(()=>inspectHome().life.p.minute))>before.minute,'主动继续后时间恢复推进')
  await read(()=>window.dispatchEvent(new Event('blur')))
  await wait(()=>inspectHome().state.paused)
  ok(await read(()=>inspectHome().life.hud.menu.includes('resume')))
  eq(await read(()=>window.saves),2)
})

repair('二次返修 存档读取期间隐藏并在完成前恢复前台，完成后仍保持暂停',async({page,enter,read,press,wait,eq,ok})=>{
  await read(()=>{
    const d=Object.getOwnPropertyDescriptor(IDBTransaction.prototype,'oncomplete')
    window.delayRead=true;window.readHeld=false
    window.readGate=new Promise(resolve=>{window.releaseRead=resolve})
    Object.defineProperty(IDBTransaction.prototype,'oncomplete',{configurable:true,enumerable:d.enumerable,get:d.get,
      set(handler){
        d.set.call(this,event=>{
          if(window.delayRead&&this.mode==='readonly'){
            window.delayRead=false;window.readHeld=true
            window.readGate.then(()=>handler.call(this,event)) // 只延迟本次只读事务的完成回调。
          }else handler.call(this,event)
        })
      }})
    window.hiddenEvent=0
    document.addEventListener('visibilitychange',()=>hiddenEvent++)
  })
  await page.click('[data-mode=life]',{timeout:10000})
  await wait(()=>inspectHome().life.active&&!inspectHome().life.ready)
  await wait(()=>window.readHeld)
  await read(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true}) // 在隔离页面模拟隐藏。
    document.dispatchEvent(new Event('visibilitychange'))
    return window.hiddenEvent
  })
  eq(await read(()=>inspectHome().state.paused),true)
  await read(()=>{
    delete document.hidden // 先恢复前台标记，再放行尚未完成的存档读取。
    document.dispatchEvent(new Event('visibilitychange'))
    window.releaseRead()
  })
  await wait(()=>inspectHome().life.ready)
  await wait(()=>inspectHome().state.paused)
  eq(await read(()=>[inspectHome().life.hud.menu.includes('resume'),inspectHome().scene.navigation,inspectHome().life.h.keys.size]),
    [true,'paused',0])
  const before=await read(()=>{const l=inspectHome().life;return [l.p.minute,l.p.needs,l.p.tank,l.p.water,l.p.kwh]})
  await page.waitForTimeout(350)
  eq(await read(()=>{const l=inspectHome().life;return [l.p.minute,l.p.needs,l.p.tank,l.p.water,l.p.kwh]}),before)
  await press('Space');await wait(()=>!inspectHome().state.paused)
  await page.waitForTimeout(300)
  ok((await read(()=>inspectHome().life.p.minute))>before[0],'主动继续后正常运行')
})

repair('二次返修 加载中失焦后取消，重新进入不受上次后台影响',async({page,enter,read,click,wait,eq,ok})=>{
  await read(()=>{window.blurred=0;window.addEventListener('blur',e=>{if(e.isTrusted)blurred++})})
  const context=page.context()
  const cdp=await context.newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false})
  let release
  const gate=new Promise(r=>{release=r})
  await page.route('**/adult.glb',async r=>{await gate;await r.continue()})
  await page.click('[data-mode=life]',{timeout:10000})
  await wait(()=>inspectHome().life.active&&!inspectHome().life.ready)
  const other=await context.newPage();await other.bringToFront()
  await wait(()=>window.blurred>0)
  await click('[data-mode=overview]') // 后台期间取消本次进入。
  await wait(()=>!inspectHome().life.active&&!inspectHome().life.ready)
  release();await other.close();await page.bringToFront()
  await enter()
  eq(await read(()=>[inspectHome().state.paused,inspectHome().life.hud.menu.length]),[false,0])
  eq(await read(()=>inspectHome().scene.navigation),'ready')
})

repair('二次返修 暂停时天气与倍率即时更新并持久化',async({page,enter,read,press,click,wait,eq,ok})=>{
  await enter()
  await press('Space');await wait(()=>inspectHome().state.paused)
  const frozen=()=>read(()=>{const l=inspectHome().life;return [l.p.minute,l.p.needs,l.p.tank,l.p.water,l.p.kwh]})
  const before=await frozen()
  await click('#life-rate');await click('#life-sky')
  eq(await read(()=>[inspectHome().life.p.rate,inspectHome().state.weather,
    document.querySelector('#life-rate').textContent,document.querySelector('#life-sky').textContent]),[2,'cloudy','2×','多云'])
  await wait(async()=>{
    const {transfer}=await import('/src/life/storage.ts')
    const v=await transfer()
    return v.player.rate===2&&v.house.weather==='cloudy'
  })
  await page.waitForTimeout(350)
  eq(await frozen(),before) // 设置变化不推进时间、属性或水电。
  await click('#life-rate');await click('#life-rate')
  await click('#life-sky');await click('#life-sky')
  eq(await read(()=>[inspectHome().life.p.rate,inspectHome().state.weather,
    document.querySelector('#life-rate').textContent,document.querySelector('#life-sky').textContent]),[10,'rain','10×','雨天'])
  await wait(async()=>{
    const {transfer}=await import('/src/life/storage.ts')
    const v=await transfer()
    return v.player.rate===10&&v.house.weather==='rain'
  })
  await click('#life-rate') // 最后一次改为 1× 后直接刷新，不等待离页保存。
  await page.reload()
  await page.waitForSelector('html[data-ready=true]')
  await enter()
  eq(await read(()=>[inspectHome().life.p.rate,inspectHome().state.weather]),[1,'rain'])
  await press('Space');await wait(()=>inspectHome().state.paused)
  await click('#life-sky') // 雨天切回晴天，再直接切换模块。
  await click('[data-mode=overview]')
  await wait(async()=>{
    const {transfer}=await import('/src/life/storage.ts')
    const v=await transfer()
    return v.house.weather==='sunny'
  })
})

repair('二次返修 手动保存失败时保留保护与原档',async({press,enter,read,click,wait,eq,ok})=>{
  const original=await read(async()=>{
    const {openSave,transfer}=await import('/src/life/storage.ts')
    const original={player:{version:1},house:inspectHome().state} // 残缺旧档进入保护流程。
    await openSave();await transfer(original)
    return JSON.stringify(original)
  })
  await enter()
  ok(await read(()=>inspectHome().life.protectSave),'残缺档应进入保护')
  await read(()=>{
    const d=Object.getOwnPropertyDescriptor(IDBDatabase.prototype,'transaction')
    window.transactionDescriptor=d;window.failNextWrite=true
    Object.defineProperty(IDBDatabase.prototype,'transaction',{configurable:true,value:function(...args){
      if(window.failNextWrite&&args[1]==='readwrite'){window.failNextWrite=false;throw new Error('模拟写入失败')} // 只让下一次读写事务失败。
      return d.value.apply(this,args)
    }})
  })
  await press('Space');await wait(()=>inspectHome().state.paused)
  await click('#life-menu [data-l=save]')
  await wait(()=>document.querySelector('#life-message').textContent.includes('保存失败'))
  eq(await read(()=>inspectHome().life.protectSave),true) // 写入失败不得解除保护。
  const same=()=>read(async expected=>{
    const {transfer}=await import('/src/life/storage.ts')
    return JSON.stringify(await transfer())===expected
  },original)
  ok(await same(),'失败后原档必须逐字段保留')
  await read(()=>Object.defineProperty(IDBDatabase.prototype,'transaction',window.transactionDescriptor)) // 恢复真实事务。
  await click('#life-menu [data-l=save]')
  await wait(()=>document.querySelector('#life-message').textContent==='进度已保存')
  eq(await read(()=>inspectHome().life.protectSave),false) // 成功提交后才解除保护。
})

repair('二次返修 载入失败后重试不受上次后台影响',async({page,read,click,wait,eq,ok})=>{
  let requests=0
  let release
  const gate=new Promise(resolve=>{release=resolve})
  await page.route('**/adult.glb',async route=>{requests++;await gate;await route.abort()}) // 首次进入在后台失败。
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:false})
  await page.click('[data-mode=life]',{timeout:10000})
  await wait(()=>inspectHome().life.active&&!inspectHome().life.ready)
  const other=await page.context().newPage();await other.bringToFront() // 加载期间切到后台。
  await wait(()=>inspectHome().life.interrupted===true)
  release()
  await wait(()=>document.querySelector('#life-menu [data-l=retry]')) // 后台失败同样给出重试入口。
  eq(await read(()=>inspectHome().life.loading===undefined),true) // 失败的共享加载必须释放，重试才能重新请求。
  await other.close();await page.bringToFront()
  await page.unroute('**/adult.glb')
  await click('#life-menu [data-l=retry]')
  await wait(()=>inspectHome().life.ready)
  eq(await read(()=>[inspectHome().state.paused,inspectHome().scene.navigation,inspectHome().life.hud.menu.length]),[false,'ready',0]) // 新会话不受上次后台影响。
  ok(requests>=1,'重试必须重新请求模型')
})

repair('新户型的交互节点、座面、枕头和相机近裁面与实际模型对齐',async({enter,read,eq,ok})=>{
  await enter()
  const data=await read(()=>{
    const {life:l,state:s,scene}=inspectHome(),actor=l.stage.actor
    const object=name=>scene.model.getObjectByName(name)
    const bounds=name=>scene.bounds.clone().setFromObject(object(name))
    const missing=sites.filter(q=>!object(q.node)).map(q=>q.id)
    const failures=[]
    const check=(v,msg)=>{if(!v)failures.push(msg)}
    const bone=name=>actor.bones[name].getWorldPosition(actor.root.position.clone())
    const covers=(box,p)=>p.x>=box.min.x&&p.x<=box.max.x&&p.z>=box.min.z&&p.z<=box.max.z
    for(const [id,seat] of Object.entries({
      meal:'Chair_seat007',desk:'Room8_chair_seat',sofa:'Long_sofa_cushion001',
      chair:'North_armchair_cushion',south:'South_armchair_cushion',
      single:'Room8_pillow',bed:'Room11_pillow',elder1:'Room1Elder_pillow002',elder2:'Room1Elder_pillow',
    })){
      const q=sites.find(q=>q.id===id),p=l.p,b=l.behavior
      Object.assign(p,{x:q.x,z:q.z,yaw:q.yaw})
      l.motion.stop();l.camera.reset(q.yaw)
      b.start(p,q,q.actions.includes('Sleep')?'Sleep':id==='desk'?'UseComputer':'SitIdle',l.hit)
      for(let frame=0;frame<115;frame++)l.tick(1/30)
      actor.root.updateMatrixWorld(true)
      check(b.job?.phase==='perform',id+' 未完成入座')
      check(scene.camera.near<.05,id+' 近裁面过远')
      const surface=bounds(seat),head=bone('Head'),hip=bone('Hips')
      if(b.job?.bed){
        check(covers(surface,head)&&Math.abs(head.y-surface.max.y-.1)<.05,id+' 头部未枕在枕头上')
        const bed=bounds(q.node)
        for(const part of ['Hips','LeftFoot','RightFoot']){
          const pos=bone(part)
          check(covers(bed,pos)&&pos.y>bed.max.y,id+' 身体超出床垫 '+part)
        }
      }else{
        check(covers(surface,hip)&&Math.abs(hip.y-surface.max.y-.105)<.025,id+' 未坐到座面')
        check(Math.abs(bone('LeftFoot').y-.257)<.035,id+' 脚未着地')
      }
      b.stop(p,s)
      for(let i=0;b.job&&i<90;i++)l.tick(1/30)
      check(!b.job&&!l.hit(p.x,p.z),id+' 起身后被卡住')
    }
    return {missing,failures,duplicate:!!object('MealChair'),chairs:object('Dining5_3').children.filter(o=>o.name.includes('chair')).length}
  })
  eq(data.missing,[])
  eq(data.failures,[])
  ok(!data.duplicate,'餐厅不能叠放旧版椅子')
  eq(data.chairs,8)
})
