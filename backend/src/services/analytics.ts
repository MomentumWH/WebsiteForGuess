import type { Repository } from '../db/repository.ts'
import type { IngestRun, League, Match, Prediction, SourceHealth, Stats } from '../types.ts'
import { summarize } from '../../../src/data/matches.ts'
import { matchHistory, summarizeForm } from '../../../src/data/matchDetails.ts'
import { recentSquadMatches, summarizePlayer } from '../../../src/data/squad.ts'
import { buildMatchTrend } from '../../../src/data/matchTrend.ts'
import { HttpError } from '../utils/http.ts'

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：以比赛编号为键整理预测数据，适配共有的赛果统计函数。
function toPredictionMap(
  records: {
    matchId: string
    home: number
    away: number
    confidence: number
    note: string
    savedAt: string
  }[],
): Record<string, Prediction> {
  return Object.fromEntries(
    records.map((row) => [
      row.matchId,
      {
        home: row.home,
        away: row.away,
        confidence: row.confidence,
        note: row.note,
        savedAt: row.savedAt,
      },
    ]),
  )
}

export interface PredictionSummary extends Stats {
  season: number | 'all'
  league: League
  byLeague: { pl: Stats; ucl: Stats }
}

export class AnalyticsService {
  private readonly repo: Repository
  private readonly clock: () => number

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：保存用于查询比赛、阵容和预测的仓储，以及近况分析使用的时钟。
  constructor(repo: Repository, clock: () => number = () => Date.now()) {
    this.repo = repo
    this.clock = clock
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按赛季和赛事筛选比赛，从个人预测中统计总览及分赛事结果。
  async predictionSummary(
    userId: string,
    options: { season?: number; league?: League } = {},
  ): Promise<PredictionSummary> {
    const allMatches = await this.repo.listMatches()
    const matches = allMatches.filter(
      (match) =>
        (options.season === undefined || match.season === options.season) &&
        (options.league === undefined ||
          options.league === 'all' ||
          match.league === options.league),
    )
    // 以筛选后的比赛编号限制个人预测范围，让总览和分赛事统计使用同一批数据。
    const ids = new Set(matches.map((match) => match.id))
    const stored = (await this.repo.listPredictions(userId)).filter((row) => ids.has(row.matchId))
    const predictions = toPredictionMap(stored)
    const pl = matches.filter((match) => match.league === 'pl')
    const ucl = matches.filter((match) => match.league === 'ucl')
    return {
      ...summarize(matches, predictions),
      season: options.season ?? 'all',
      league: options.league ?? 'all',
      byLeague: {
        pl: summarize(pl, predictions),
        ucl: summarize(ucl, predictions),
      },
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取指定比赛及从该赛季往前三个赛季的记录，汇总双方交手及近期表现。
  async teamForm(matchId: string): Promise<Record<string, unknown>> {
    const match = await this.repo.getMatch(matchId)
    if (!match) throw new HttpError(404, '比赛编号不在当前赛程中')
    const season = match.season ?? 0
    const records = (await this.repo.listMatches()).filter(
      (row) => (row.season ?? 0) >= season - 3 && (row.season ?? 0) <= season,
    )
    const history = matchHistory(match, records, this.clock())
    return {
      match,
      ...history,
      homeSummary: summarizeForm(history.homeForm, match.home),
      awaySummary: summarizeForm(history.awayForm, match.away),
      scope: `${season - 3}/${String(season + 1).slice(-2)}`,
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取指定赛季阵容，以所选赛事的近五场比赛为样本汇总球员表现。
  async playerSummary(season: number, league: League = 'all'): Promise<Record<string, unknown>> {
    const feed = await this.repo.getSquadFeed(season)
    if (!feed) throw new HttpError(404, '该赛季暂无阵容数据')
    const matches = recentSquadMatches(feed.matches, league)
    const players = feed.players.map((player) =>
      summarizePlayer(player, matches, feed.performances),
    )
    return { season, league, sample: matches.length, players }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取单场比赛、事件与技术统计，交由共用算法生成比赛走势。
  async matchTrend(matchId: string): Promise<Record<string, unknown> | null> {
    const match = (await this.repo.getMatch(matchId)) as Match | null
    if (!match) throw new HttpError(404, '比赛编号不在当前赛程中')
    const events = await this.repo.getEvents(matchId)
    const statistics = await this.repo.getStatistics(matchId)
    return buildMatchTrend(match, events ?? undefined, statistics ?? undefined)
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：返回当前数据来源的健康状态及最近 50 条采集记录。
  async sources(): Promise<{ health: SourceHealth[]; runs: IngestRun[] }> {
    return {
      health: await this.repo.listSourceHealth(),
      runs: await this.repo.listRuns(50),
    }
  }
}
