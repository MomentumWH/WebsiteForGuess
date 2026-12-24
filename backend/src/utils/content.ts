// 具体禁用词库尚未提供，这里只做通用长度与空白约束，不宣称完整内容拦截。
// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：检查内容类型、长度和控制字符，允许换行并返回首个校验问题。
export function checkContent(value: string, max = 500): string | null {
  if (typeof value !== 'string') return '内容格式不正确'
  if (value.length > max) return `内容不能超过 ${max} 个字符`
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (char !== '\n' && (code < 32 || code === 127)) return '内容包含不可显示字符'
  }
  return null
}
