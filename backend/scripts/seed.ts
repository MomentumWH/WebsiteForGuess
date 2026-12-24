import { loadConfig } from '../src/config.ts'
import { createRepository } from '../src/db/repository.ts'
import { IngestService } from '../src/sources/ingest.ts'

const config = loadConfig()
const repo = await createRepository(config)
const ingest = new IngestService(repo, config)

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：为初始化进度补充时间戳，并以 JSON 输出。
function note(message: string): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), message }))
}

try {
  const matches = await ingest.ingestCompetitions()
  note(`赛程入库完成：${matches.length} 场`)

  // 初始化只抽取返回列表中的前两场完赛比赛尝试补充详情，以控制本次同步范围。
  const finished = matches.filter((match) => match.status === 'finished').slice(0, 2)
  let details = 0
  for (const match of finished) {
    try {
      await ingest.ingestMatchDetails(match.id)
      details += 1
    } catch (error) {
      note(
        `比赛 ${match.id} 的赛后资料暂不可用：${error instanceof Error ? error.message : '未知原因'}`,
      )
    }
  }
  note(`赛后资料入库完成：${details} 场`)

  try {
    await ingest.ingestSquad()
    note('阵容数据入库完成')
  } catch (error) {
    note(`阵容数据暂不可用：${error instanceof Error ? error.message : '未知原因'}`)
  }

  // 检查当前赛季已有可读取的比赛，避免把空库误报为初始化成功。
  const stored = await repo.listMatches(config.season)
  if (!stored.length) throw new Error('没有取得任何比赛数据，启动前请检查官方接口连接')
  note(`当前赛季可读取比赛：${stored.length} 场`)
} finally {
  await repo.close()
}
