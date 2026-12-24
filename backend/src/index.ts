import { loadConfig } from './config.ts'
import { createRepository } from './db/repository.ts'
import { createBackendServer } from './api/server.ts'
import { RequestLogger } from './observability.ts'
import { AuthService } from './services/auth.ts'
import { PredictionService } from './services/prediction.ts'
import { AnalyticsService } from './services/analytics.ts'
import { IngestService } from './sources/ingest.ts'

// 先完成仓储和应用服务初始化，再开始接受 HTTP 请求。
const config = loadConfig()
const repo = await createRepository(config)
const auth = new AuthService(repo, config)
await auth.ensureBootstrapAdmin()
const predictions = new PredictionService(repo)
const analytics = new AnalyticsService(repo)
const ingest = new IngestService(repo, config)
const logger = new RequestLogger()
const server = createBackendServer({ repo, config, auth, predictions, analytics, ingest }, logger)

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：执行一次赛事采集并记录触发来源、耗时和执行结果。
async function runSync(trigger: 'startup' | 'interval'): Promise<void> {
  const startedAt = Date.now()
  try {
    const summary = await ingest.ingestAll(5)
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        event: 'sync',
        trigger,
        status: 'success',
        durationMs: Date.now() - startedAt,
        ...summary,
      }),
    )
  } catch (error) {
    console.error(
      JSON.stringify({
        at: new Date().toISOString(),
        event: 'sync',
        trigger,
        status: 'error',
        durationMs: Date.now() - startedAt,
        error: error instanceof Error ? error.message : '数据同步失败',
      }),
    )
  }
}

let timer: NodeJS.Timeout | undefined
// 定时采集由配置启用，计时器本身不阻止进程退出。
if (config.ingestEnabled) {
  timer = setInterval(() => {
    void runSync('interval')
  }, config.ingestIntervalMs)
  timer.unref()
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：监听成功后记录地址与赛季，并在配置允许时启动后台同步。
server.listen(config.port, config.host, () => {
  console.log(
    JSON.stringify({
      at: new Date().toISOString(),
      event: 'listening',
      address: `http://${config.host}:${config.port}`,
      store: 'mysql',
      season: config.season,
      syncOnStart: config.syncOnStart,
    }),
  )
  if (config.syncOnStart) void runSync('startup')
})

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：停止定时同步，关闭 HTTP 服务和数据库连接后退出。
function shutdown(): void {
  if (timer) clearInterval(timer)
  // 等待 HTTP 服务关闭后再释放数据库连接。
  server.close(() => {
    void repo.close().finally(() => process.exit(0))
  })
}

process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
