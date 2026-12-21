/**
 * Zero-dependency static server for the pre-built site.
 * Works on Node.js 14+ so the delivered dist/ can be opened without upgrading Node.
 *
 * Usage: node start.mjs            → http://127.0.0.1:4173
 *        PORT=8080 node start.mjs
 */
import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(here, 'dist')
const host = process.env.HOST || '127.0.0.1'
const port = Number(process.env.PORT || 4173)
const indexFile = path.join(root, 'index.html')

if (!fs.existsSync(indexFile)) {
  console.error('未找到 dist/index.html。请先在 Node.js 20+ 环境下运行 pnpm install && pnpm build。')
  process.exit(1)
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
}

const server = http.createServer((request, response) => {
  try {
    const url = new URL(request.url || '/', `http://${host}`)
    let pathname = decodeURIComponent(url.pathname)
    if (pathname === '/') pathname = '/index.html'

    const requested = path.resolve(root, `.${pathname}`)
    if (requested !== root && !requested.startsWith(root + path.sep)) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Forbidden')
      return
    }

    let file = requested
    if (!path.extname(file)) file = indexFile
    if (path.extname(requested) && !fs.existsSync(requested)) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Not found')
      return
    }

    fs.readFile(file, (error, data) => {
      if (error) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        response.end('Not found')
        return
      }
      const isAsset = pathname.startsWith('/assets/')
      response.writeHead(200, {
        'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': data.length,
        'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      })
      if (request.method === 'HEAD') response.end()
      else response.end(data)
    })
  } catch (error) {
    response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Bad request')
  }
})

server.listen(port, host, () => {
  console.log(`流浪者 FC 管理台已启动：http://${host}:${port}`)
  console.log('按 Ctrl+C 停止服务')
})
