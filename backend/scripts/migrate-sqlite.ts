import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createConnection } from 'mysql2/promise'
import { loadConfig } from '../src/config.ts'
import { createRepository } from '../src/db/repository.ts'

const config = loadConfig()
const sourceFile = resolve(config.dataDir, 'matchday.sqlite')
if (!existsSync(sourceFile)) throw new Error(`未找到旧 SQLite 数据文件：${sourceFile}`)
if (!config.databaseUrl) throw new Error('必须设置 DATABASE_URL')

// 表名和迁移列由脚本明确列出，按固定顺序构造 MySQL 写入参数。
const tables: { name: string; columns: string[] }[] = [
  {
    name: 'users',
    columns: ['id', 'email', 'nickname', 'role', 'password_hash', 'created_at'],
  },
  {
    name: 'sessions',
    columns: ['token', 'user_id', 'created_at', 'expires_at', 'revoked_at'],
  },
  {
    name: 'predictions',
    columns: ['user_id', 'match_id', 'payload', 'saved_at', 'updated_at'],
  },
  {
    name: 'prediction_audit',
    columns: ['id', 'user_id', 'match_id', 'action', 'previous', 'next', 'at'],
  },
  {
    name: 'matches',
    columns: ['id', 'season', 'league', 'kickoff', 'status', 'payload'],
  },
  {
    name: 'match_statistics',
    columns: ['match_id', 'season', 'payload'],
  },
  {
    name: 'match_events',
    columns: ['match_id', 'season', 'payload'],
  },
  {
    name: 'squad_feeds',
    columns: ['season', 'payload'],
  },
  {
    name: 'ingest_runs',
    columns: [
      'id',
      'source_id',
      'kind',
      'season',
      'started_at',
      'finished_at',
      'status',
      'error',
      'item_count',
    ],
  },
  {
    name: 'raw_payloads',
    columns: ['id', 'run_id', 'source_id', 'url', 'hash', 'body', 'fetched_at'],
  },
  {
    name: 'source_health',
    columns: [
      'source_id',
      'state',
      'last_success_at',
      'last_error_at',
      'consecutive_failures',
      'message',
    ],
  },
]

// 先初始化目标表，再打开专用于迁移事务的连接。
const repository = await createRepository(config)
await repository.close()

const url = new URL(config.databaseUrl)
const connection = await createConnection({
  host: url.hostname,
  port: url.port ? Number(url.port) : 3306,
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.replace(/^\//, '')),
  charset: 'utf8mb4',
  allowPublicKeyRetrieval: true,
})
const sqlite = new DatabaseSync(sourceFile)
const summary: Record<string, number> = {}

try {
  // 把各表的数据复制放在同一个事务内，任一写入失败时由下方回滚。
  await connection.beginTransaction()
  for (const table of tables) {
    const exists = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?")
      .get(table.name)
    if (!exists) {
      summary[table.name] = 0
      continue
    }
    const rows = sqlite.prepare(`SELECT * FROM ${table.name}`).all() as Record<string, unknown>[]
    // 表名和列名使用固定列表，SQLite 数据值通过参数传给 MySQL。
    const placeholders = table.columns.map(() => '?').join(', ')
    const sql = `REPLACE INTO ${table.name} (${table.columns.join(', ')}) VALUES (${placeholders})`
    for (const row of rows) {
      await connection.query(
        sql,
        table.columns.map((column) => row[column] ?? null),
      )
    }
    summary[table.name] = rows.length
  }
  await connection.commit()
} catch (error) {
  await connection.rollback()
  throw error
} finally {
  // 无论迁移结果如何，都关闭 SQLite 与 MySQL 连接。
  sqlite.close()
  await connection.end()
}

console.log(JSON.stringify({ at: new Date().toISOString(), sourceFile, summary }, null, 2))
