import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const base = process.env.WALLS_URL || 'http://127.0.0.1:5174/walls.html'
const out = 'docs/walls-stage'
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-swiftshader'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
const errors = []
page.on('pageerror', e => { errors.push(e.message); console.error('PAGEERROR', e.message) })
page.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); console.error('CONSOLE', m.text()) } })
await page.goto(base, { waitUntil: 'networkidle' })
await page.waitForSelector('html[data-walls-ready=true]', { timeout: 120000 })
await page.waitForTimeout(600)
await page.screenshot({ path: `${out}/viewer-walls.png` })
for (const [view, name] of [
  ['exterior', 'viewer-exterior'], ['plan', 'viewer-plan'], ['entry', 'viewer-entry'], ['pool', 'viewer-pool'],
  ['room1', 'viewer-room1'], ['room2', 'viewer-room2'], ['room3', 'viewer-room3'], ['room4', 'viewer-room4'],
  ['oldbath', 'viewer-oldbath'],
  ['room5_1', 'viewer-room5-1'], ['room5_2', 'viewer-room5-2'], ['room5_3', 'viewer-room5-3'], ['room5_4', 'viewer-room5-4'],
  ['room6', 'viewer-room6'], ['room7', 'viewer-room7'], ['room8', 'viewer-room8'], ['room9_11', 'viewer-room9-11'], ['room10', 'viewer-room10'], ['room11', 'viewer-room11'],
]) {
  await page.click(`[data-view="${view}"]`)
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${out}/${name}.png` })
}
console.log(JSON.stringify({ errors, title: await page.title(), url: page.url() }, null, 2))
await browser.close()
if (errors.length) process.exitCode = 1
