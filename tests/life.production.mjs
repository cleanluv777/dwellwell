import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const base=process.env.DWELLWELL_URL??'http://127.0.0.1:4173/'
const folder=process.env.CAPTURE_DIR??'.blender/shots'
await mkdir(folder,{recursive:true}) // 创建独立检查目录。
const browser=await chromium.launch({channel:'msedge'}) // 在隔离的 Edge 中运行真实生产构建。
try{
  const page=await browser.newPage({viewport:{width:1440,height:900}}) // 创建 1440×900 测试页。
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message)) // 记录运行异常。
  page.on('response',r=>{
    if(new URL(r.url()).origin!==new URL(base).origin||!r.ok())errors.push(r.url()) // 按源校验本机 HTTP 和 GLB 内嵌纹理产生的 blob URL。
    if(r.url().endsWith('.js')||r.url().endsWith('.glb'))console.log(r.status(),r.url()) // 记录实际脚本及模型。
  })
  await page.goto(base) // 从本地启动器连接生产页面。
  await page.waitForSelector('html[data-ready=true]') // 确认住宅就绪。
  await page.click('[data-mode=life]') // 使用真实导航入口。
  await page.waitForSelector('#life-clock:not(:empty)') // 确认动画与 HUD 已驱动。
  await page.waitForTimeout(4500) // 略过初次加载和引导。
  await page.screenshot({path:folder+'/production.jpg',quality:93}) // 生产构建实机图。
  const sample=async label=>{
    const fps=await page.evaluate(async()=>{
      const values=[]
      for(let i=0;i<6;i++){
        await new Promise(resolve=>setTimeout(resolve,1100)) // 场景每 1.05 秒更新一次帧率计。
        values.push(parseInt(document.querySelector('#fps').textContent,10)) // 将帧率文本按十进制解析。
      }
      return values
    })
    console.log(label,fps,fps.reduce((a,b)=>a+b,0)/fps.length) // 报告六次读数及均值。
  }
  await sample('入口')
  await page.click('#scene canvas') // 真实鼠标锁定。
  await page.keyboard.down('w') // 走进入户门。
  await page.waitForFunction(()=>document.querySelector('#life-room').textContent==='餐厅',null,{timeout:8000}) // 以空间变化为准。
  await page.keyboard.up('w') // 停在餐厅。
  await sample('餐厅')
  await page.keyboard.press('Escape') // 暂停并释放指针。
  await page.click('#life-menu [data-l=exit]') // 退出生活模式。
  await page.waitForSelector('#life-hud',{state:'hidden'}) // 确认原页面恢复。
  assert.deepEqual(errors,[]) // 验证资源全部本地加载且页面无异常。
}finally{await browser.close()} // 只关闭本轮浏览器。
