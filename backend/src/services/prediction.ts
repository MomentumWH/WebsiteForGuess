import type { Repository } from '../db/repository.ts'
import type { Match, Prediction, StoredPrediction } from '../types.ts'
import { isMatchLocked } from '../../../src/data/matches.ts'
import type { PredictionAudit } from '../types.ts'
import { checkContent } from '../utils/content.ts'
import { HttpError } from '../utils/http.ts'
import { newId } from '../utils/id.ts'

type PredictionInput = Omit<Prediction, 'savedAt'>

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：限定单队预测比分为 0 至 20 的整数。
function validScore(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 20
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：校验主客队比分、信心值及预测理由，并返回首个发现的问题。
function validate(input: PredictionInput): string | null {
  if (!validScore(input.home) || !validScore(input.away)) return '比分必须是 0–20 的整数'
  if (!Number.isInteger(input.confidence) || input.confidence < 0 || input.confidence > 100)
    return '信心值必须在 0–100 之间'
  if (typeof input.note !== 'string') return '预测理由格式不正确'
  return checkContent(input.note, 500)
}

export class PredictionService {
  private readonly repo: Repository
  private readonly clock: () => number

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：保存预测仓储和用于判断开赛锁定的服务时钟。
  constructor(repo: Repository, clock: () => number = () => Date.now()) {
    this.repo = repo
    this.clock = clock
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：把服务时钟转换为预测和审计记录使用的 ISO 8601 时间。
  private now(): string {
    return new Date(this.clock()).toISOString()
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：查找比赛并应用开赛锁定规则，只返回允许修改预测的场次。
  private async lockedMatch(matchId: string): Promise<Match> {
    const match = await this.repo.getMatch(matchId)
    if (!match) throw new HttpError(404, '比赛编号不在当前赛程中')
    if (isMatchLocked(match, this.clock()))
      throw new HttpError(409, '比赛已经开赛或结束，预测已锁定')
    return match
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：在比赛允许预测时验证内容，区分创建、修改或导入，并保存预测和审计快照。
  private async write(
    userId: string,
    matchId: string,
    input: PredictionInput,
    forcedAction?: PredictionAudit['action'],
  ): Promise<StoredPrediction> {
    await this.lockedMatch(matchId)
    const problem = validate(input)
    if (problem) throw new HttpError(400, problem)
    const previous = await this.repo.getPrediction(userId, matchId)
    const at = this.now()
    const value: StoredPrediction = {
      home: input.home,
      away: input.away,
      confidence: input.confidence,
      note: input.note.trim(),
      savedAt: at,
      userId,
      matchId,
      updatedAt: at,
    }
    // 把操作者、比赛和修改前后的比分一起写入审计快照，供后续追溯。
    const audit: PredictionAudit = {
      id: newId('audit'),
      userId,
      matchId,
      action: forcedAction ?? (previous ? 'update' : 'create'),
      previous: previous
        ? {
            home: previous.home,
            away: previous.away,
            confidence: previous.confidence,
            note: previous.note,
            savedAt: previous.savedAt,
          }
        : null,
      next: {
        home: value.home,
        away: value.away,
        confidence: value.confidence,
        note: value.note,
        savedAt: value.savedAt,
      },
      at,
    }
    await this.repo.savePrediction(value, audit)
    return value
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：将个人比分预测交给通用写入流程完成校验、持久化和审计。
  async save(userId: string, matchId: string, input: PredictionInput): Promise<StoredPrediction> {
    return this.write(userId, matchId, input)
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：核对比赛和个人预测是否允许撤回，删除记录并保存撤回前的快照。
  async remove(userId: string, matchId: string): Promise<void> {
    await this.lockedMatch(matchId)
    const previous = await this.repo.getPrediction(userId, matchId)
    if (!previous) throw new HttpError(404, '本场没有可撤回的预测')
    const at = this.now()
    await this.repo.deletePrediction(userId, matchId, {
      id: newId('audit'),
      userId,
      matchId,
      action: 'delete',
      previous: {
        home: previous.home,
        away: previous.away,
        confidence: previous.confidence,
        note: previous.note,
        savedAt: previous.savedAt,
      },
      next: null,
      at,
    })
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按用户编号取得该用户已保存的预测。
  async list(userId: string): Promise<StoredPrediction[]> {
    return this.repo.listPredictions(userId)
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：将个人预测与对应比赛信息整理为带版本号的可导出记录。
  async export(userId: string): Promise<Record<string, unknown>> {
    const records = await this.repo.listPredictions(userId)
    return {
      app: 'MATCHDAY',
      version: 2,
      exportedAt: this.now(),
      demoFixtures: false,
      records: await Promise.all(
        records.map(async (prediction) => ({
          matchId: prediction.matchId,
          match: await this.repo.getMatch(prediction.matchId),
          prediction: {
            home: prediction.home,
            away: prediction.away,
            confidence: prediction.confidence,
            note: prediction.note,
            savedAt: prediction.savedAt,
          },
        })),
      ),
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：逐条读取导入记录，复用开赛限制和字段校验，并汇总导入与跳过数量。
  async import(userId: string, payload: unknown): Promise<{ imported: number; skipped: number }> {
    if (!payload || typeof payload !== 'object') throw new HttpError(400, '导入内容必须是对象')
    const records = (payload as { records?: unknown }).records
    if (!Array.isArray(records)) throw new HttpError(400, '导入内容缺少 records 数组')
    let imported = 0
    let skipped = 0
    // 单条记录失败时继续处理后续记录，最终返回成功及跳过数。
    for (const row of records) {
      try {
        if (!row || typeof row !== 'object') throw new Error('记录格式不正确')
        const record = row as { matchId?: unknown; prediction?: unknown }
        const matchId = typeof record.matchId === 'string' ? record.matchId : ''
        const source = record.prediction
        if (!matchId || !source || typeof source !== 'object') throw new Error('记录缺少字段')
        const p = source as Record<string, unknown>
        await this.write(
          userId,
          matchId,
          {
            home: p.home as number,
            away: p.away as number,
            confidence: p.confidence as number,
            note: typeof p.note === 'string' ? p.note : '',
          },
          'import',
        )
        imported += 1
      } catch {
        skipped += 1
      }
    }
    return { imported, skipped }
  }
}
