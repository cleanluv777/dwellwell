import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const index = resolve(root, 'index.html')
if (!existsSync(index)) {
  console.error('缺少 dist/index.html。请先运行 npm ci 和 npm run build。')
  process.exit(1)
}
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'image/vnd.radiance',
  '.glb': 'model/gltf-binary',
  '.fbx': 'application/octet-stream', '.obj': 'text/plain; charset=utf-8',
  '.mtl': 'text/plain; charset=utf-8',
}
const host = '127.0.0.1'
const portValue = process.env.DWELLWELL_PORT ?? '4173'
const port = Number(portValue)
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error('DWELLWELL_PORT 必须是 0–65535 之间的整数。')
  process.exit(1)
}
const server = createServer((request, response) => {
  const { method } = request
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  let file
  try {
    const { pathname } = new URL(request.url, 'http://' + host)
    const relative = decodeURIComponent(pathname)
    file = relative === '/' ? index : resolve(root, '.' + relative)
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw new Error('Missing asset')
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('找不到本地资源')
    return
  }
  response.writeHead(200, {
    'Content-Type': types[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  })
  if (method === 'HEAD') response.end()
  else createReadStream(file).on('error', () => response.destroy()).pipe(response)
})
server.on('error', error => {
  if (error.code === 'EADDRINUSE' && process.argv.includes('--open')) server.listen(0,host)
  else {
    console.error(error.message)
    process.exitCode = 1
  }
})
server.listen(port,host)
server.once('listening', () => {
  const address = server.address()
  const url = 'http://' + host + ':' + address.port + '/'
  console.log('宜居四境已启动 · ' + url)
  if (process.argv.includes('--open') && process.env.DWELLWELL_NO_OPEN !== '1') {
    const launcher = process.platform === 'darwin' ? ['open', url]
      : process.platform === 'win32' ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
      : ['xdg-open', url]
    spawn(launcher[0], launcher.slice(1), { stdio: 'ignore', detached: true })
      .on('error', () => console.log('请在浏览器中打开上面的地址。')).unref()
  }
})
