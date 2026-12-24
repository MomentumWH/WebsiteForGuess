import type { IncomingMessage, ServerResponse } from 'node:http'

export class HttpError extends Error {
  readonly status: number
  readonly code: string

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：保存 HTTP 状态码、错误消息和应用错误码，供统一异常处理器返回。
  constructor(status: number, message: string, code = 'request_error') {
    super(message)
    this.status = status
    this.code = code
    this.name = 'HttpError'
  }
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：以 UTF-8 JSON 写入状态码和响应，并为接口响应设置不缓存。
export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body)
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.writeHead(status)
  res.end(text)
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：按字节限额读取流式请求体，将空请求视为空对象并解析非空 JSON。
export async function readJson(req: IncomingMessage, maxBytes = 64 * 1024): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.length
    // 边接收边统计字节，防止超限请求继续累积到内存中。
    if (size > maxBytes) throw new HttpError(413, '请求内容过长')
    chunks.push(buffer)
  }
  if (!size) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    throw new HttpError(400, '请求内容不是有效的 JSON')
  }
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：从 Bearer 授权头提取会话令牌，格式不符时返回空字符串。
export function bearerToken(req: IncomingMessage): string {
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) return ''
  return header.slice(7).trim()
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：要求输入为非空的非数组对象，拒绝无法按字段读取的请求体。
export function requireObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new HttpError(400, '请求内容必须是对象')
  return value as Record<string, unknown>
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：去除字符串首尾空白，并校验必填值和长度上限。
export function requireString(value: unknown, field: string, max = 200): string {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `${field} 不能为空`)
  const text = value.trim()
  if (text.length > max) throw new HttpError(400, `${field} 过长`)
  return text
}
