import { request as httpRequest, type IncomingHttpHeaders } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'

function forwardedHeaders(headers: IncomingHttpHeaders) {
  const result = { ...headers }
  const connectionHeaders = (headers.connection ?? '').split(',')
  for (const name of [
    ...connectionHeaders,
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade',
  ]) {
    delete result[name.trim().toLowerCase()]
  }
  return result
}

export function createBackendProxy(target: string) {
  const upstream = new URL(target)
  if (!['http:', 'https:'].includes(upstream.protocol)) {
    throw new Error('BACKEND_PROXY_TARGET 必须使用 HTTP 或 HTTPS')
  }
  const request = upstream.protocol === 'https:' ? httpsRequest : httpRequest

  return (req: IncomingMessage, res: ServerResponse) => {
    let timedOut = false
    const headers = forwardedHeaders(req.headers)
    delete headers.host
    const proxy = request(upstream, { method: req.method, path: req.url, headers }, (incoming) => {
      res.writeHead(incoming.statusCode ?? 502, forwardedHeaders(incoming.headers))
      incoming.on('error', () => res.destroy())
      incoming.pipe(res)
    })
    proxy.setTimeout(28_000, () => {
      timedOut = true
      proxy.destroy(new Error('赛事后端连接超时'))
    })
    proxy.on('error', () => {
      if (res.destroyed) return
      if (res.headersSent) {
        res.destroy()
        return
      }
      res.writeHead(timedOut ? 504 : 502, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify({ error: timedOut ? '赛事后端响应超时' : '赛事后端暂不可用' }))
    })
    req.on('error', () => proxy.destroy())
    res.on('close', () => {
      if (!res.writableFinished) proxy.destroy()
    })
    req.pipe(proxy)
  }
}
