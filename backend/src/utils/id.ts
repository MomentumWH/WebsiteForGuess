import { createHash, randomBytes, randomUUID } from 'node:crypto'

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：生成 UUID，并按需拼接业务对象前缀。
export function newId(prefix = ''): string {
  const id = randomUUID()
  return prefix ? `${prefix}-${id}` : id
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：生成用于会话的随机令牌并转换为 Base64URL 字符串。
export function newToken(): string {
  return randomBytes(32).toString('base64url')
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：生成文本的 SHA-256 十六进制摘要，用于记录原始响应的内容指纹。
export function hashOf(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}
