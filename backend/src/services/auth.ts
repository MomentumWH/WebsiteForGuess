import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { BackendConfig } from '../config.ts'
import type { Repository, UserWithHash } from '../db/repository.ts'
import type { AuthUser, Session } from '../types.ts'
import { HttpError } from '../utils/http.ts'
import { checkContent } from '../utils/content.ts'
import { newId, newToken } from '../utils/id.ts'

const derive = promisify(scrypt)

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：为新密码生成独立随机盐，并将盐与派生值一起保存为字符串。
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const key = (await derive(password, salt, 64)) as Buffer
  return `${salt}:${key.toString('hex')}`
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：从已保存的记录读取盐和派生值，对登录输入派生后进行等时比较。
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, encoded] = stored.split(':')
  if (!salt || !encoded) return false
  const expected = Buffer.from(encoded, 'hex')
  const actual = (await derive(password, salt, expected.length)) as Buffer
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：取出可向客户端返回的账号字段，排除密码摘要。
function publicUser(user: UserWithHash): AuthUser {
  return {
    id: user.id,
    email: user.email,
    nickname: user.nickname,
    role: user.role,
    createdAt: user.createdAt,
  }
}

export class AuthService {
  private readonly repo: Repository
  private readonly config: BackendConfig
  private readonly clock: () => number

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：保存用户仓储、初始账号配置和用于会话有效期判断的时钟。
  constructor(repo: Repository, config: BackendConfig, clock: () => number = () => Date.now()) {
    this.repo = repo
    this.config = config
    this.clock = clock
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：将服务时钟转换成可持久化的 ISO 8601 时间。
  private now(): string {
    return new Date(this.clock()).toISOString()
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按配置检查初始管理员邮箱和密码长度，邮箱尚未注册时创建管理员。
  async ensureBootstrapAdmin(): Promise<void> {
    const email = this.config.bootstrapAdminEmail.trim().toLowerCase()
    const password = this.config.bootstrapAdminPassword
    if (!email || password.length < 8) return
    // 邮箱已存在时保留对应账号，不覆盖已有用户资料。
    if (await this.repo.getUserByEmail(email)) return
    await this.repo.createUser({
      id: newId('user'),
      email,
      nickname: '管理员',
      role: 'admin',
      passwordHash: await hashPassword(password),
      createdAt: this.now(),
    })
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：验证邮箱、密码和昵称后创建普通账号，返回公开账号字段。
  async register(email: string, password: string, nickname: string): Promise<AuthUser> {
    const normalized = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw new HttpError(400, '邮箱格式不正确')
    if (password.length < 8) throw new HttpError(400, '密码至少需要 8 个字符')
    const problem = checkContent(nickname, 30)
    if (problem) throw new HttpError(400, problem)
    if (await this.repo.getUserByEmail(normalized)) throw new HttpError(409, '该邮箱已注册')
    const user: UserWithHash = {
      id: newId('user'),
      email: normalized,
      nickname: nickname.trim(),
      role: 'user',
      passwordHash: await hashPassword(password),
      createdAt: this.now(),
    }
    await this.repo.createUser(user)
    return publicUser(user)
  }

  // 修改时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：校验邮箱和密码，确认密码未被并发修改后创建七天有效的会话。
  async login(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const user = await this.repo.getUserByEmail(email.trim().toLowerCase())
    if (!user || !(await verifyPassword(password, user.passwordHash)))
      throw new HttpError(401, '邮箱或密码不正确')
    const now = this.clock()
    const session: Session = {
      token: newToken(),
      userId: user.id,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + 7 * 86_400_000).toISOString(),
      revokedAt: null,
    }
    if (!(await this.repo.createSession(session, user.passwordHash)))
      throw new HttpError(409, '账号密码已更新，请重新登录')
    return { token: session.token, user: publicUser(user) }
  }

  // 创建时间：2026-12-22；调用记录：GPT-20261222-011
  // 用途与逻辑：校验当前密码及新密码，只在原密码仍有效时写入新摘要并撤销旧会话。
  async changePassword(
    user: AuthUser,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const stored = await this.repo.getUserByEmail(user.email)
    if (!stored || !(await verifyPassword(currentPassword, stored.passwordHash)))
      throw new HttpError(400, '当前密码不正确')
    if (newPassword.length < 8) throw new HttpError(400, '新密码至少需要 8 个字符')
    if (currentPassword === newPassword) throw new HttpError(400, '新密码须与当前密码不同')

    const newHash = await hashPassword(newPassword)
    if (!(await this.repo.changePassword(user.id, stored.passwordHash, newHash, this.now())))
      throw new HttpError(409, '账号密码已更新，请重新登录')
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：根据令牌查找会话，排除已撤销或过期的会话，再返回关联用户。
  async session(token: string): Promise<AuthUser | null> {
    if (!token) return null
    const session = await this.repo.getSession(token)
    // 撤销时间或到期时间任一条件命中时，会话即失效。
    if (!session || session.revokedAt || Date.parse(session.expiresAt) <= this.clock()) return null
    return this.repo.getUser(session.userId)
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：为提供了令牌的会话记录撤销时间。
  async logout(token: string): Promise<void> {
    if (token) await this.repo.revokeSession(token)
  }
}
