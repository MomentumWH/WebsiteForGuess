import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConnection } from 'mysql2/promise'
import type { BackendConfig } from '../src/config.ts'
import type { Match, Team } from '../src/types.ts'

export interface TestContext {
  config: BackendConfig
  cleanup: () => Promise<void>
}

interface ConnectionOptions {
  host: string
  port: number
  user: string
  password: string
}

function parseTestUrl(raw: string): { options: ConnectionOptions; url: URL } {
  if (!raw) throw new Error('运行后端测试必须设置 TEST_DATABASE_URL')
  const url = new URL(raw)
  if (!['mysql:', 'mysql2:'].includes(url.protocol))
    throw new Error('TEST_DATABASE_URL 必须使用 mysql:// 协议')
  return {
    url,
    options: {
      host: url.hostname,
      port: url.port ? Number(url.port) : 3306,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
    },
  }
}

async function adminConnection(raw: string) {
  const { options } = parseTestUrl(raw)
  return createConnection({
    ...options,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: true,
  })
}

export async function testConfig(season = 2026): Promise<TestContext> {
  const raw = process.env.TEST_DATABASE_URL || ''
  const { url } = parseTestUrl(raw)
  const database = `matchday_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`
  const admin = await adminConnection(raw)
  await admin.query(
    `CREATE DATABASE \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  )
  await admin.end()
  url.pathname = `/${database}`
  return {
    config: {
      port: 0,
      host: '127.0.0.1',
      dataDir: join(tmpdir(), 'matchday-backend-test'),
      databaseUrl: url.toString(),
      season,
      syncOnStart: false,
      detailRefreshMs: 86_400_000,
      squadRefreshMs: 600_000,
      ingestEnabled: false,
      ingestIntervalMs: 300_000,
      bootstrapAdminEmail: '',
      bootstrapAdminPassword: '',
    },
    cleanup: async () => {
      const connection = await adminConnection(raw)
      try {
        await connection.query(`DROP DATABASE IF EXISTS \`${database}\``)
      } finally {
        await connection.end()
      }
    },
  }
}

function team(id: string, name: string): Team {
  return { id, name, short: name.slice(0, 3), color: '#315f49' }
}

export function sampleMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'pl-1001',
    league: 'pl',
    season: 2026,
    round: '第 1 轮',
    home: team('pl-team-1', '阿森纳'),
    away: team('pl-team-2', '曼城'),
    kickoff: '2026-12-20T12:00:00Z',
    status: 'upcoming',
    venue: '酋长球场',
    ...overrides,
  }
}
