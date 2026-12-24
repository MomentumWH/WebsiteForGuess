import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface BackendConfig {
  port: number
  host: string
  dataDir: string
  databaseUrl: string
  season: number
  syncOnStart: boolean
  detailRefreshMs: number
  squadRefreshMs: number
  ingestEnabled: boolean
  ingestIntervalMs: number
  bootstrapAdminEmail: string
  bootstrapAdminPassword: string
  oddsApiKey?: string
}

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：把环境变量转换为正整数，缺失或超出有效范围时使用默认值。
function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：按北京时间计算赛季起始年，以 7 月为新赛季分界。
export function seasonForDate(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
  })
    .format(now)
    .split('-')
    .map(Number)
  const year = parts[0] ?? now.getFullYear()
  const month = parts[1] ?? now.getMonth() + 1
  return year - (month < 7 ? 1 : 0)
}

// 修改时间：2026-12-23；调用记录：GPT-20261223-004
// 用途与逻辑：读取服务监听、数据库、采集、初始管理员及可选赛前盘口配置。
export function loadConfig(env: NodeJS.ProcessEnv = process.env): BackendConfig {
  const configuredSeason = Number(env.FOOTBALL_SEASON)
  const season =
    Number.isInteger(configuredSeason) && configuredSeason >= 1992 && configuredSeason <= 2100
      ? configuredSeason
      : seasonForDate()
  return {
    port: positiveInt(env.PORT, 4450),
    host: env.HOST || '127.0.0.1',
    dataDir: resolve(packageRoot, env.BACKEND_DATA_DIR || '.data'),
    databaseUrl: env.DATABASE_URL || '',
    season,
    syncOnStart: env.SYNC_ON_START !== 'false',
    detailRefreshMs: positiveInt(env.DETAIL_REFRESH_MS, 86_400_000),
    squadRefreshMs: positiveInt(env.SQUAD_REFRESH_MS, 600_000),
    ingestEnabled: env.INGEST_ENABLED === 'true',
    ingestIntervalMs: positiveInt(env.INGEST_INTERVAL_MS, 300_000),
    bootstrapAdminEmail: env.BOOTSTRAP_ADMIN_EMAIL || '',
    bootstrapAdminPassword: env.BOOTSTRAP_ADMIN_PASSWORD || '',
    oddsApiKey: env.ODDS_API_KEY,
  }
}
