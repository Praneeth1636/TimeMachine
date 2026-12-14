import { createServer } from 'node:http'
import { readdir, readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReadStream } from 'node:fs'
import { once } from 'node:events'
import type { Snapshot } from './model.js'
export async function serve(data: Snapshot, port: number) {
  const root = fileURLToPath(new URL('./web/', import.meta.url))
  const assets = new Set<string>()
  async function index(dir: string) {
    for (const f of await readdir(join(root, dir), { withFileTypes: true })) {
      const name = (dir ? dir + '/' : '') + f.name
      if (f.isDirectory()) await index(name)
      else if (f.isFile() && name !== 'demo.json') assets.add('/' + name)
    }
  }
  await index('')
  const html = (await readFile(join(root, 'index.html'), 'utf8')).replace(
    '<head>',
    '<head><meta name="timemachine-local" content="1">',
  )
  const json = JSON.stringify(data)
  const types: Record<string, string> = {
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml',
    '.html': 'text/html',
    '.png': 'image/png',
    '.md': 'text/plain; charset=utf-8',
  }
  const server = createServer((req, res) => {
    const addr = server.address()
    const host =
      typeof addr === 'object' && addr ? '127.0.0.1:' + addr.port : ''
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    )
    if (
      req.headers.host !== host ||
      (req.headers.origin && req.headers.origin !== 'http://' + host) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      res.writeHead(403).end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end()
      return
    }
    const path = (req.url ?? '').split('?')[0]
    if (path === '/' || path === '/index.html') {
      res
        .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        .end(html)
      return
    }
    if (path === '/snapshot.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(json)
      return
    }
    if (!assets.has(path)) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Type': types[extname(path)] ?? 'application/octet-stream',
    })
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    createReadStream(join(root, path))
      .on('error', () => res.destroy())
      .pipe(res)
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('Unable to determine local server port.')
  return { server, url: 'http://127.0.0.1:' + address.port }
}
