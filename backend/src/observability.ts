import type { IncomingMessage, ServerResponse } from 'node:http'
import { newId } from './utils/id.ts'

export interface RequestLog {
  requestId: string
  method: string
  path: string
  status: number
  durationMs: number
  userId: string | null
}

export class RequestLogger {
  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：为请求日志补充当前时间，并以单行 JSON 输出。
  log(entry: RequestLog): void {
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        ...entry,
      }),
    )
  }
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：优先使用请求头中现有的编号，缺失时生成新的请求编号。
export function requestIdOf(req: IncomingMessage): string {
  const header = req.headers['x-request-id']
  if (typeof header === 'string' && header.trim()) return header.trim()
  return newId('req')
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：提取请求路径供日志使用，忽略查询参数。
export function pathOf(req: IncomingMessage): string {
  return new URL(req.url ?? '/', 'http://localhost').pathname
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：把已识别的用户编号附加到响应对象，供请求完成时读取。
export function rememberUser(res: ServerResponse, userId: string | null): void {
  ;(res as ServerResponse & { matchdayUserId?: string | null }).matchdayUserId = userId
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：取回请求日志对应的用户编号，未识别身份时返回空值。
export function userOf(res: ServerResponse): string | null {
  return (res as ServerResponse & { matchdayUserId?: string | null }).matchdayUserId ?? null
}
