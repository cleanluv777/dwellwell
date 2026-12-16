import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { mkdir } from 'node:fs/promises'

// 仅向测试服务器注入观测接口，生产页面不暴露内部对象。
export async function launch(){
  const server=await createServer({server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
    name:'life-inspection',transform(code,id){
      if(id.endsWith('/src/main.ts'))return code+'\nwindow.inspectHome=()=>({scene,state,life:scene.life})' // 仅入口允许读取场景。
      if(id.endsWith('/src/life/interaction.ts'))return code+'\nwindow.sites=sites' // 暴露准备点用于重复拍摄。
    }
  }]})
  await server.listen() // 监听随机可用端口。
  const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']}) // Edge 无头浏览器支持软件 WebGL。
  const openPage=async()=>{
    const context=await browser.newContext({viewport:{width:1280,height:720}}) // 各用例独立存档，可在同一上下文中切换标签页。
    const page=await context.newPage() // 创建当前用例的游戏页面。
    page.setDefaultTimeout(120000) // 允许低内存环境首次编译着色器和冷启动。
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e)}) // 收集页面异常。
    page.on('console',m=>{if(m.type()==='error')console.error(m.text())}) // 输出渲染错误。
    await page.goto(server.resolvedUrls.local[0]) // 打开测试站点。
    await page.waitForSelector('html[data-ready=true]') // 等待住宅加载。
    return {page,errors}
  }
  const close=async()=>{await browser.close();await server.close()} // 结束独立浏览器及服务器。
  try{return {...await openPage(),openPage,close}}
  catch(error){await close();throw error}
}

if(process.argv[1].endsWith('life-capture.mjs')){
  const {page,close}=await launch()
  const folder=process.env.CAPTURE_DIR||'.blender/shots'
  await mkdir(folder,{recursive:true}) // 创建截图目录及其父目录。
  const shot=async name=>{
    await page.waitForTimeout(250) // 至少等待一次稳定渲染。
    await page.screenshot({path:folder+'/'+name+'.jpg',quality:90}) // 保存浏览器原始画面。
    console.log(name,await page.evaluate(()=>{const {scene,life}=inspectHome();return [life.stage.actor.current,scene.camera.near,scene.renderer.info.render.calls]})) // 记录动作及渲染调用次数。
  }
  try{
    await page.click('[data-mode=life]') // 通过真实导航入口进入。
    await page.waitForFunction(()=>inspectHome().life.ready,null,{timeout:90000}) // 等待异步人物资产。
    await shot('entrance')
    console.log(await page.evaluate(()=>{const {scene,life}=inspectHome();return window.sites.filter(t=>!scene.model.getObjectByName(t.node)).map(t=>t.node)})) // 列出缺失描边节点。
    for(const [name,yaw] of [['front',Math.PI],['side',Math.PI/2],['back',0]]){
      await page.evaluate(y=>{const {life}=inspectHome();life.camera.yaw=y;life.camera.distance=2.25;life.camera.pitch=.1},yaw) // 围绕当前住户设置检查方位。
      await shot(name)
    }
    if(process.env.QUICK)process.exitCode=0
    else {
      for(const [id,k,pre] of [['sofa','SitIdle'],['sofa','WatchTV'],['chair','ReadBook'],['bed','Sleep'],['desk','UseComputer'],['stove','Cook'],['meal','Eat'],['basin','WashHands'],['shower','Shower'],['tank','FillCan'],['flowers','WaterPlants'],['pool','EnterPool'],['exit','ExitPool']]){
        await page.evaluate(([id,k])=>{
          const {life:l,state:s}=inspectHome(),p=l.p,b=l.behavior
          b.stop(p,s,true)
          const q=id==='exit'?l.list.find(a=>a.id==='exit'):window.sites.find(a=>a.id===id) // 按指定家具取准备位置。
          if(!q)throw Error('缺少目标 '+id)
          p.x=q.x;p.z=q.z;p.yaw=q.yaw
          p.food=id==='meal'?'meal':id==='stove'?'clean':'empty';p.portion=1
          p.holding=id==='tank'||id==='flowers';p.can=id==='flowers'?5:0
          l.camera.distance=2.85;l.camera.reset(p.yaw)
          b.start(p,q,k,l.hit)
        },[id,k]) // 将人物预置到准备点后播放真实时间轴。
        if(id==='sofa'&&k==='SitIdle'||id==='bed'){
          await page.waitForFunction(()=>inspectHome().life.behavior.job?.progress>.21) // 拍下重心开始下降的阶段。
          await shot(k+'-start')
          if(id==='bed'){
            await page.waitForFunction(()=>inspectHome().life.behavior.job?.progress>.59) // 身体从床沿向后旋转。
            await shot('Sleep-middle')
          }
        }
        if(id==='pool'||id==='exit'){
          await page.waitForFunction(()=>inspectHome().life.behavior.job?.progress>.34) // 取台阶中间姿势。
          await shot(k)
          await page.waitForFunction(()=>!inspectHome().life.behavior.job) // 等待台阶结束。
          if(id==='pool'){
            await shot('Float')
            await page.evaluate(()=>{const l=inspectHome().life;l.camera.frame(Math.PI/2,.63)}) // 俯看水中动作。
            await page.keyboard.down('w') // 水中侧游。
            await page.waitForTimeout(590) // 等划水进入中段。
            await shot('Swim')
            await shot('Swim-stroke')
            await page.keyboard.up('w') // 停止移动。
            await page.waitForTimeout(450) // 让人物漂浮。
          }
        }else{
          await page.waitForFunction(()=>inspectHome().life.behavior.job?.elapsed>1.1,null,{timeout:15000}) // 取持续动作中段。
          await shot(k)
        }
      }
      await page.keyboard.press('r') // 复位后检查夜色。
      await page.evaluate(()=>{inspectHome().life.p.minute=1320}) // 设置 22 时。
      await page.waitForTimeout(800) // 等待光照同步。
      await shot('Night')
    }
  }finally{await close()}
}
