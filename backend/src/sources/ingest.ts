import { resolve } from 'node:path'
import type { BackendConfig } from '../config.ts'
import type { Repository } from '../db/repository.ts'
import type {
  FootballFeed,
  FootballSource,
  Match,
  MatchEvents,
  MatchStatistics,
  SquadFeed,
  StatisticValues,
} from '../types.ts'
import { isMatchEvents } from '../../../src/data/matchEvents.ts'
import { isMatchStatistics } from '../../../src/data/matchStatistics.ts'
import { fetchCompetitionMatches } from '../../../server/football/pagination.ts'
import { sourceUrls, type FootballService } from '../../../server/football/service.ts'
import { statisticsUrl } from '../../../server/football/statistics.ts'
import {
  normalizePlStatistics,
  normalizeUefaStatistics,
} from '../../../server/football/statisticsAdapters.ts'
import { fetchMatchEvents } from '../../../server/football/events.ts'
import { createSquadService } from '../../../server/squad/service.ts'
import { hashOf, newId } from '../utils/id.ts'

type Fetcher = typeof fetch

interface IngestSummary {
  matches: number
  details: number
  skippedDetails: number
  squad: boolean
  squadSkipped: boolean
  runs: number
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：把英超和欧冠赛事代码转换为技术统计及赛况使用的来源名称。
function sourceLabel(sourceId: string): string {
  return sourceId === 'pl' ? 'Premier League 官网' : 'UEFA 官网'
}

export class IngestService {
  private readonly repo: Repository
  private readonly config: BackendConfig
  private readonly fetcher: Fetcher
  private readonly clock: () => number
  private syncTask: Promise<IngestSummary> | null = null

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：保存仓储、采集配置、请求函数和时钟，供各类采集任务共享。
  constructor(
    repo: Repository,
    config: BackendConfig,
    fetcher: Fetcher = fetch,
    clock: () => number = () => Date.now(),
  ) {
    this.repo = repo
    this.config = config
    this.fetcher = fetcher
    this.clock = clock
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：将采集时钟转换为来源状态和批次记录使用的 ISO 8601 时间。
  private now(): string {
    return new Date(this.clock()).toISOString()
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：包装官方请求，归档响应副本和摘要，再把原响应交给解析器。
  private recordingFetcher(runId: string, sourceId: string): Fetcher {
    // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
    // 用途与逻辑：委托原请求函数，归档响应副本后返回原始响应。
    return async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      const response = await this.fetcher(input, init)
      try {
        // 从响应副本读取正文，使原响应仍可交给赛事解析器。
        const body = await response.clone().text()
        await this.repo.saveRawPayload({
          id: newId('raw'),
          runId,
          sourceId,
          url,
          hash: hashOf(body),
          body,
          fetchedAt: this.now(),
        })
      } catch {
        // 原始响应归档失败不影响本次入库；批次记录仍会说明同步结果。
      }
      return response
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：根据本轮采集结果更新最近成功或失败时间、缓存状态和连续失败次数。
  private async markHealth(sourceId: string, ok: boolean, message: string): Promise<void> {
    const previous = await this.repo.getSourceHealth(sourceId)
    const at = this.now()
    await this.repo.updateSourceHealth({
      sourceId,
      state: ok ? 'success' : previous?.lastSuccessAt ? 'stale' : 'error',
      lastSuccessAt: ok ? at : (previous?.lastSuccessAt ?? null),
      lastErrorAt: ok ? (previous?.lastErrorAt ?? null) : at,
      consecutiveFailures: ok ? 0 : (previous?.consecutiveFailures ?? 0) + 1,
      message,
    })
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：为采集任务建立批次，执行后记录结果、数量和结束时间，失败时继续抛出错误。
  private async withRun<T>(
    sourceId: string,
    kind: string,
    work: (runId: string, startedAt: string) => Promise<T>,
  ): Promise<T> {
    const runId = newId('run')
    const startedAt = this.now()
    await this.repo.startRun({
      id: runId,
      sourceId,
      kind,
      season: this.config.season,
      startedAt,
      finishedAt: null,
      status: 'running',
      error: '',
      itemCount: 0,
    })
    try {
      const result = await work(runId, startedAt)
      await this.repo.finishRun(runId, 'success', '', this.countItems(result), this.now())
      return result
    } catch (error) {
      const message = error instanceof Error ? error.message : '同步失败'
      await this.repo.finishRun(runId, 'error', message, 0, this.now())
      throw error
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：将数组数量、单个对象或空结果转换为采集批次条目数。
  private countItems(value: unknown): number {
    if (Array.isArray(value)) return value.length
    if (value && typeof value === 'object') return 1
    return 0
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：并行读取英超和欧冠赛程，分别入库并按开球时间返回汇总结果。
  async ingestCompetitions(): Promise<Match[]> {
    const urls = sourceUrls(this.config.season)
    // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
    // 用途与逻辑：分页读取指定赛事，成功后更新该赛事数据，失败时返回同赛季已入库记录。
    const loadLeague = async (league: 'pl' | 'ucl'): Promise<Match[]> => {
      try {
        const matches = await this.withRun(league, 'competitions', async (runId) =>
          fetchCompetitionMatches(
            league,
            urls[league],
            this.config.season,
            this.recordingFetcher(runId, league),
            25_000,
          ),
        )
        await this.repo.upsertMatches(matches)
        await this.markHealth(league, true, '')
        return matches
      } catch (error) {
        const message = error instanceof Error ? error.message : '赛程同步失败'
        await this.markHealth(league, false, message)
        const rows = await this.repo.listMatches(this.config.season)
        return rows.filter((match) => match.league === league)
      }
    }
    const collected = (await Promise.all([loadLeague('pl'), loadLeague('ucl')])).flat()
    return collected.sort(
      (a, b) =>
        (Date.parse(a.kickoff) || Infinity) - (Date.parse(b.kickoff) || Infinity) ||
        a.id.localeCompare(b.id),
    )
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：限制只处理已完赛场次，并行读取赛况和技术统计后写入仓储。
  async ingestMatchDetails(matchId: string): Promise<void> {
    const match = await this.repo.getMatch(matchId)
    if (!match) throw new Error('比赛编号不在当前赛程中')
    if (match.status !== 'finished') throw new Error('赛后资料仅用于已完赛场次')
    // 赛事详情使用单独的采集来源标识，避免与赛程采集批次混淆。
    const sourceId = `${match.league}-details`
    await this.withRun(sourceId, 'match-details', async (runId, startedAt) => {
      const recorder = this.recordingFetcher(runId, sourceId)
      const [events, statistics] = await Promise.all([
        this.loadEvents(match, recorder, startedAt),
        this.loadStatistics(match, recorder, startedAt),
      ])
      // 赛况和技术统计均读取成功后，才依次写入数据库。
      await this.repo.upsertEvents(events)
      await this.repo.upsertStatistics(statistics)
      await this.markHealth(sourceId, true, '')
      return [events, statistics]
    })
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：在请求时限内读取赛况，封装比赛标识、队伍和来源后校验响应结构。
  private async loadEvents(
    match: Match,
    fetcher: Fetcher,
    checkedAt: string,
  ): Promise<MatchEvents> {
    const events = await fetchMatchEvents(match, fetcher, AbortSignal.timeout(12_000))
    const value: MatchEvents = {
      matchId: match.id,
      season: match.season ?? this.config.season,
      homeTeamId: match.home.id,
      awayTeamId: match.away.id,
      checkedAt,
      source: {
        league: match.league,
        label: `${sourceLabel(match.league)}赛况`,
        url: eventsUrlFor(match),
        state: 'success',
        updatedAt: checkedAt,
        message: '',
      },
      completeness: 'partial',
      events,
    }
    if (!isMatchEvents(value, match)) throw new Error('官方赛况校验失败')
    return value
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取官方全场技术统计，按赛事映射指标并校验比赛和主客队标识。
  private async loadStatistics(
    match: Match,
    fetcher: Fetcher,
    checkedAt: string,
  ): Promise<MatchStatistics> {
    const url = statisticsUrl(match)
    const response = await fetcher(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MATCHDAY-BACKEND/1.0' },
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) throw new Error(`官方统计接口返回 HTTP ${response.status}`)
    const raw: unknown = await response.json()
    const metrics: StatisticValues =
      match.league === 'pl'
        ? normalizePlStatistics(raw, match)
        : normalizeUefaStatistics(raw, match)
    const value: MatchStatistics = {
      matchId: match.id,
      season: match.season ?? this.config.season,
      homeTeamId: match.home.id,
      awayTeamId: match.away.id,
      period: 'full-match',
      checkedAt,
      metrics,
      source: {
        league: match.league,
        label: `${sourceLabel(match.league)}技术统计`,
        url,
        state: 'success',
        updatedAt: checkedAt,
        message: Object.values(metrics).some((pair) => pair.some((item) => item !== null))
          ? ''
          : '本场比赛暂无官方技术统计',
      },
    }
    if (!isMatchStatistics(value, match)) throw new Error('技术统计数据校验失败')
    return value
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：使用当季已入库的赛程生成阵容数据，采集异常时返回上次保存的同赛季阵容。
  async ingestSquad(): Promise<SquadFeed> {
    const sourceId = 'squad'
    try {
      const feed = await this.withRun(sourceId, 'squad', async (runId) => {
        const matches = await this.repo.listMatches(this.config.season)
        const sources = await this.repo.listSourceHealth()
        const feedSources: FootballSource[] = sources.map((source) => ({
          league: source.sourceId.startsWith('ucl') ? 'ucl' : 'pl',
          label: source.sourceId,
          url: '',
          state: source.state,
          updatedAt: source.lastSuccessAt,
          message: source.message,
        }))
        const official: FootballFeed = {
          scope: 'competitions',
          season: this.config.season,
          checkedAt: this.now(),
          sources: feedSources,
          matches,
        }
        // 把已入库赛程适配成阵容服务使用的赛程接口，避免在此处重复拉取赛程。
        const football = {
          season: this.config.season,
          getFeed: async () => official,
        } as FootballService
        const squad = createSquadService({
          football,
          cacheDir: resolve(this.config.dataDir, 'ingest-cache'),
          fetcher: this.recordingFetcher(runId, sourceId),
          timeoutMs: 8_000,
        })
        return squad.getFeed()
      })
      await this.repo.upsertSquadFeed(feed)
      await this.markHealth(sourceId, true, '')
      return feed
    } catch (error) {
      const message = error instanceof Error ? error.message : '阵容同步失败'
      await this.markHealth(sourceId, false, message)
      // 只回退到相同赛季的旧阵容，以免混用不同赛季的球员数据。
      const previous = await this.repo.getSquadFeed(this.config.season)
      if (previous) return previous
      throw error
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取赛况和统计，只有两份数据均成功且在刷新期限内才跳过补采。
  private async hasFreshDetails(matchId: string): Promise<boolean> {
    const [events, statistics] = await Promise.all([
      this.repo.getEvents(matchId),
      this.repo.getStatistics(matchId),
    ])
    // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
    // 用途与逻辑：验证单份赛后资料的来源状态、有效时间和数据新鲜度。
    const fresh = (value: { checkedAt: string; source: { state: string } } | null): boolean => {
      if (!value || value.source.state !== 'success') return false
      const checkedAt = Date.parse(value.checkedAt)
      return Number.isFinite(checkedAt) && this.clock() - checkedAt < this.config.detailRefreshMs
    }
    return fresh(events) && fresh(statistics)
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：检查当季阵容是否在刷新期限内，并确认已有球员以及 FPL 来源成功。
  private async hasFreshSquad(): Promise<boolean> {
    const feed = await this.repo.getSquadFeed(this.config.season)
    if (!feed) return false
    const checkedAt = Date.parse(feed.checkedAt)
    if (!Number.isFinite(checkedAt) || this.clock() - checkedAt >= this.config.squadRefreshMs)
      return false
    const fpl = feed.sources.find((source) => source.id === 'fpl')
    return feed.players.length > 0 && fpl?.state === 'success'
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：让同时触发的全量同步共用同一个任务，并在任务结束后清除引用。
  ingestAll(detailLimit = 5): Promise<IngestSummary> {
    if (this.syncTask) return this.syncTask
    // 只清除当前任务自身的引用，避免旧任务清理时影响后续任务。
    const task = this.performIngestAll(detailLimit).finally(() => {
      if (this.syncTask === task) this.syncTask = null
    })
    this.syncTask = task
    return task
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：依次安排赛程、近期完赛资料和阵容采集，汇总入库及因数据仍有效而跳过的数量。
  private async performIngestAll(detailLimit: number): Promise<IngestSummary> {
    const matches = await this.ingestCompetitions()
    const finished = recentFinishedMatches(matches, detailLimit)
    let details = 0
    let skippedDetails = 0
    // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
    // 用途与逻辑：最多并发处理两场详情，跳过未超出刷新期限的资料并记录处理数量。
    await mapLimit(finished, 2, async (match) => {
      if (await this.hasFreshDetails(match.id)) {
        skippedDetails += 1
        return
      }
      try {
        await this.ingestMatchDetails(match.id)
        details += 1
      } catch {
        // 单场资料失败不影响赛程和阵容；来源健康记录保留失败原因。
      }
    })
    let squad: boolean
    let squadSkipped = false
    if (await this.hasFreshSquad()) {
      squad = true
      squadSkipped = true
    } else {
      squad = await this.ingestSquad().then(
        () => true,
        () => false,
      )
    }
    const runs = await this.repo.listRuns(1000)
    return {
      matches: matches.length,
      details,
      skippedDetails,
      squad,
      squadSkipped,
      runs: runs.length,
    }
  }
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：从标准比赛编号提取官方编号，生成对应赛事的赛况来源地址。
function eventsUrlFor(match: Match): string {
  const id = match.id.slice(match.id.indexOf('-') + 1)
  return match.league === 'pl'
    ? `https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v2/matches/${id}/commentary?lang=en&_limit=100`
    : `https://match.uefa.com/v5/matches/${id}/events?filter=ALL&limit=500&offset=0&order=ASC`
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：只保留已完赛场次，按开球时间倒序并裁剪到请求数量。
export function recentFinishedMatches(matches: Match[], limit: number): Match[] {
  const safeLimit = Math.max(0, Math.trunc(limit))
  if (!safeLimit) return []
  return matches
    .filter((match) => match.status === 'finished')
    .sort(
      (a, b) =>
        (Date.parse(b.kickoff) || 0) - (Date.parse(a.kickoff) || 0) || a.id.localeCompare(b.id),
    )
    .slice(0, safeLimit)
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：用共享游标限制异步任务并发数量，并按输入顺序返回结果。
async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length)
  let cursor = 0
  const size = Math.max(1, Math.min(Math.trunc(limit), items.length))
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (cursor < items.length) {
        // 在等待异步任务前认领索引，避免多个工作循环处理同一项。
        const index = cursor++
        results[index] = await worker(items[index]!)
      }
    }),
  )
  return results
}
