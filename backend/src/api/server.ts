import { createServer, type Server } from 'node:http'
import { createApiHandler, type ApiDependencies } from './router.ts'
import { pathOf, requestIdOf, RequestLogger, userOf } from '../observability.ts'
import { HttpError, sendJson } from '../utils/http.ts'

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：创建 HTTP 服务，为请求关联编号，统一处理接口异常并记录请求结果。
export function createBackendServer(deps: ApiDependencies, logger = new RequestLogger()): Server {
  const handle = createApiHandler(deps)
  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：为每个请求回传编号，调用路由并统一处理异常与日志。
  return createServer((req, res) => {
    const startedAt = Date.now()
    const requestId = requestIdOf(req)
    res.setHeader('X-Request-Id', requestId)
    void handle(req, res)
      // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
      // 用途与逻辑：响应已开始时仅结束响应，否则区分业务错误和服务异常。
      .catch((error: unknown) => {
        if (res.headersSent) {
          res.end()
          return
        }
        if (error instanceof HttpError) {
          sendJson(res, error.status, { error: error.message, code: error.code })
          return
        }
        console.error(
          JSON.stringify({
            at: new Date().toISOString(),
            requestId,
            error: error instanceof Error ? error.message : '未预期的服务异常',
          }),
        )
        sendJson(res, 500, { error: '服务暂时不可用', code: 'internal_error' })
      })
      // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
      // 用途与逻辑：请求处理结束后记录实际状态码、耗时和识别出的用户编号。
      .finally(() => {
        logger.log({
          requestId,
          method: req.method ?? 'GET',
          path: pathOf(req),
          status: res.statusCode,
          durationMs: Date.now() - startedAt,
          userId: userOf(res),
        })
      })
  })
}
