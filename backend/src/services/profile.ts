import { maxAvatarBytes, type AccountProfile } from '../../../src/data/account.ts'
import { checkContent } from '../utils/content.ts'
import { HttpError } from '../utils/http.ts'

// 创建时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：校验可选资料文本，空白视为未填写，并限制字段长度和内容格式。
export function optionalProfileText(value: unknown, label: string, max: number): string | null {
  if (value == null) return null
  if (typeof value !== 'string') throw new HttpError(400, `${label}格式不正确`)
  const text = value.trim()
  const error = checkContent(text, max)
  if (error) throw new HttpError(400, `${label}：${error}`)
  return text || null
}

// 创建时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：仅接受大小受限、编码完整的 JPEG 头像数据，拒绝外部 URL 和其他内容。
function optionalAvatar(value: unknown): string | null {
  if (value == null || value === '') return null
  const prefix = 'data:image/jpeg;base64,'
  if (typeof value !== 'string' || !value.startsWith(prefix))
    throw new HttpError(400, '头像格式不正确，请重新选择照片')
  const encoded = value.slice(prefix.length)
  if (encoded.length > Math.ceil(maxAvatarBytes / 3) * 4)
    throw new HttpError(400, '头像过大，请重新选择照片')
  const bytes = Buffer.from(encoded, 'base64')
  if (
    bytes.length < 5 ||
    bytes.length > maxAvatarBytes ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9 ||
    bytes.toString('base64') !== encoded
  )
    throw new HttpError(400, '头像格式不正确，请重新选择照片')
  return value
}

// 创建时间：2026-12-22；调用记录：GPT-20261222-011
// 用途与逻辑：从资料请求提取允许编辑的字段，验证日期、年龄、性别及头像后保留未填空值。
export function parseAccountProfile(body: Record<string, unknown>, now: Date): AccountProfile {
  const arsenalSince = optionalProfileText(body.arsenalSince, '入坑日期', 10)
  if (arsenalSince) {
    const date = new Date(arsenalSince)
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
    // 用 ISO 往返校验排除自动滚动到次月的无效日期。
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(arsenalSince) ||
      arsenalSince < '1000-01-01' ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== arsenalSince ||
      arsenalSince > today
    )
      throw new HttpError(400, '入坑日期须为有效日期，且不能晚于今天')
  }

  const age = body.age ?? null
  if (age !== null && (typeof age !== 'number' || !Number.isInteger(age) || age < 0 || age > 130))
    throw new HttpError(400, '年龄须为 0 至 130 的整数')

  const gender = body.gender ?? null
  if (gender !== null && gender !== 'female' && gender !== 'male' && gender !== 'other')
    throw new HttpError(400, '性别选项无效')

  return {
    nickname: optionalProfileText(body.nickname, '昵称', 30),
    avatar: optionalAvatar(body.avatar),
    arsenalSince,
    age,
    gender,
    favoritePlayer: optionalProfileText(body.favoritePlayer, '球员姓名', 80),
  }
}
