import type { IncomingMessage, ServerResponse } from 'node:http'
import type { BackendConfig } from '../config.ts'
import type { Repository } from '../db/repository.ts'
import type { AuthUser, FootballFeed, FootballSource, League, MatchDetails } from '../types.ts'
import type { AnalyticsService } from '../services/analytics.ts'
import type { AuthService } from '../services/auth.ts'
import type { PredictionService } from '../services/prediction.ts'
import type { IngestService } from '../sources/ingest.ts'
import { matchHistory } from '../../../src/data/matchDetails.ts'
import { sourceUrls } from '../../../server/football/service.ts'
import { createMatchOddsService } from '../../../server/football/odds.ts'
import { createMatchLineupService } from '../../../server/football/lineups.ts'
import {
  bearerToken,
  HttpError,
  readJson,
  requireObject,
  requireString,
  sendJson,
} from '../utils/http.ts'
import { rememberUser } from '../observability.ts'
import { optionalProfileText, parseAccountProfile } from '../services/profile.ts'

export interface ApiDependencies {
  repo: Repository
  config: BackendConfig
  auth: AuthService
  predictions: PredictionService
  analytics: AnalyticsService
  ingest: IngestService
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：将查询值限定为英超、欧冠或全部赛事。
function parseLeague(value: unknown): League | undefined {
  if (value === 'pl' || value === 'ucl' || value === 'all') return value
  return undefined
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：将有效的四位年份转换为赛季起始年，超出支持范围时返回空值。
function parseSeason(value: unknown): number | undefined {
  if (typeof value !== 'string' || !/^\d{4}$/.test(value)) return undefined
  const year = Number(value)
  return year >= 1992 && year <= 2100 ? year : undefined
}

// 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
// 用途与逻辑：根据赛事代码选择官方赛程来源的显示名称。
function sourceLabel(sourceId: string): string {
  return sourceId === 'pl' ? 'Premier League 官网' : 'UEFA 官网'
}

// 修改时间：2026-12-24；调用记录：GPT-20261224-001
// 用途与逻辑：组合仓储与各赛事服务，向已登录用户提供赛程、盘口和当场官方阵容。
export function createApiHandler(deps: ApiDependencies) {
  const { repo, config, auth, predictions, analytics, ingest } = deps
  const odds = createMatchOddsService({ apiKey: config.oddsApiKey })
  const lineups = createMatchLineupService()

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：从请求令牌恢复会话，拒绝未登录请求并为日志记录用户编号。
  async function requireUser(req: IncomingMessage, res: ServerResponse): Promise<AuthUser> {
    const user = await auth.session(bearerToken(req))
    if (!user) throw new HttpError(401, '需要先登录', 'unauthorized')
    rememberUser(res, user.id)
    return user
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：先验证登录，再检查管理员角色，区分未登录和权限不足。
  async function requireAdmin(req: IncomingMessage, res: ServerResponse): Promise<AuthUser> {
    const user = await requireUser(req, res)
    if (user.role !== 'admin') throw new HttpError(403, '需要管理员权限', 'forbidden')
    return user
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：组合数据库中的当季赛程和英超、欧冠来源状态，构造前端赛程响应。
  async function buildFeed(): Promise<FootballFeed> {
    const sources = await repo.listSourceHealth()
    const urls = sourceUrls(config.season)
    // 赛程列表只展示英超和欧冠两项来源，其他采集任务状态不混入列表。
    const byId = new Map(sources.map((source) => [source.sourceId, source]))
    const feedSources: FootballSource[] = (['pl', 'ucl'] as const).map((league) => {
      const health = byId.get(league)
      return {
        league,
        label: sourceLabel(league),
        url: urls[league],
        state: health?.state ?? 'error',
        updatedAt: health?.lastSuccessAt ?? null,
        message: health?.message ?? '尚未同步',
      }
    })
    const latest = sources
      .map((source) => source.lastSuccessAt)
      .filter((value): value is string => value !== null)
      .sort()
      .at(-1)
    return {
      scope: 'competitions',
      season: config.season,
      checkedAt: latest ?? new Date().toISOString(),
      sources: feedSources,
      matches: await repo.listMatches(config.season),
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：读取指定比赛及历史记录，补充已完赛场次已有的统计和时间线。
  async function buildDetails(matchId: string): Promise<MatchDetails | null> {
    const match = await repo.getMatch(matchId)
    if (!match) return null
    const feed = await buildFeed()
    const seasons = Array.from({ length: 4 }, (_, index) => config.season - index)
    const history = matchHistory(match, await repo.listMatches())
    // 从数据库读取按场次保存的附加资料，响应只在已完赛且有对应资料时包含这些字段。
    const statistics = await repo.getStatistics(matchId)
    const timeline = await repo.getEvents(matchId)
    return {
      match,
      checkedAt: feed.checkedAt,
      seasons,
      sources: seasons.flatMap((season) => feed.sources.map((source) => ({ ...source, season }))),
      ...history,
      ...(match.status === 'finished' && statistics ? { statistics } : {}),
      ...(match.status === 'finished' && timeline ? { timeline } : {}),
    }
  }

  // 注释修改时间：2026-12-22；调用记录：GPT-20261222-006
  // 用途与逻辑：按请求方法和资源路径分发会话、赛事、预测、分析及管理接口。
  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const path = url.pathname
    const method = req.method ?? 'GET'
    if (method === 'OPTIONS') {
      res.writeHead(204).end()
      return
    }

    if (path === '/api/health' && method === 'GET') {
      const health = await repo.listSourceHealth()
      sendJson(res, 200, {
        status: 'ok',
        season: config.season,
        store: 'mysql',
        sources: health.length,
        checkedAt: new Date().toISOString(),
      })
      return
    }

    // 账号入口先解析 JSON 和必填字段，再将业务校验交给认证服务。
    if (path === '/api/auth/register' && method === 'POST') {
      const body = requireObject(await readJson(req))
      const user = await auth.register(
        requireString(body.email, '邮箱', 200),
        requireString(body.password, '密码', 200),
        optionalProfileText(body.nickname, '昵称', 30) ?? '',
      )
      sendJson(res, 201, { user })
      return
    }

    if (path === '/api/auth/login' && method === 'POST') {
      const body = requireObject(await readJson(req))
      const result = await auth.login(
        requireString(body.email, '邮箱', 200),
        requireString(body.password, '密码', 200),
      )
      rememberUser(res, result.user.id)
      sendJson(res, 200, result)
      return
    }

    if (path === '/api/auth/logout' && method === 'POST') {
      await auth.logout(bearerToken(req))
      sendJson(res, 200, { ok: true })
      return
    }

    if (path === '/api/users/me' && method === 'GET') {
      const user = await requireUser(req, res)
      const profile = await repo.getUserProfile(user.id)
      sendJson(res, 200, { user, profile })
      return
    }

    // 只使用认证会话中的用户标识，客户端提交的数据不能指定资料所属账号。
    if (path === '/api/users/me/profile' && method === 'PUT') {
      const user = await requireUser(req, res)
      const profile = parseAccountProfile(
        requireObject(await readJson(req, 128 * 1024)),
        new Date(),
      )
      await repo.saveUserProfile(user.id, profile)
      sendJson(res, 200, { user, profile })
      return
    }

    if (path === '/api/users/me/password' && method === 'PUT') {
      const user = await requireUser(req, res)
      const body = requireObject(await readJson(req))
      await auth.changePassword(
        user,
        requireString(body.currentPassword, '当前密码'),
        requireString(body.newPassword, '新密码'),
      )
      sendJson(res, 200, { ok: true })
      return
    }

    if (path === '/api/football/matches' && method === 'GET') {
      await requireUser(req, res)
      sendJson(res, 200, await buildFeed())
      return
    }

    const oddsMatch = /^\/api\/football\/matches\/(pl-\d+|ucl-\d+)\/odds$/.exec(path)
    if (oddsMatch && method === 'GET') {
      await requireUser(req, res)
      if (!odds.configured) {
        sendJson(res, 200, { status: 'unconfigured' })
        return
      }
      // 以库内赛程为准，避免客户端提交球队名或开球时间导致错配。
      const match = await repo.getMatch(oddsMatch[1]!)
      if (!match || match.season !== config.season) throw new HttpError(404, '未找到这场比赛')
      sendJson(res, 200, await odds.getOdds(match))
      return
    }

    const lineupMatch = /^\/api\/football\/matches\/(pl-\d+|ucl-\d+)\/lineups$/.exec(path)
    if (lineupMatch && method === 'GET') {
      await requireUser(req, res)
      const match = await repo.getMatch(lineupMatch[1]!)
      if (!match) throw new HttpError(404, '未找到这场比赛')
      const lineup = await lineups.getLineup(match).catch(() => {
        throw new HttpError(502, '官方阵容暂时无法同步')
      })
      sendJson(res, 200, lineup)
      return
    }

    const detailMatch = /^\/api\/football\/matches\/([^/]+)$/.exec(path)
    if (detailMatch && method === 'GET') {
      await requireUser(req, res)
      const details = await buildDetails(decodeURIComponent(detailMatch[1] ?? ''))
      if (!details) throw new HttpError(404, '未找到这场比赛')
      sendJson(res, 200, details)
      return
    }

    if (path === '/api/football/arsenal/squad' && method === 'GET') {
      await requireUser(req, res)
      const feed = await repo.getSquadFeed(config.season)
      if (!feed) throw new HttpError(404, '该赛季暂无阵容数据')
      sendJson(res, 200, feed)
      return
    }

    if (path === '/api/predictions' && method === 'GET') {
      const user = await requireUser(req, res)
      sendJson(res, 200, { predictions: await predictions.list(user.id) })
      return
    }

    // 预测写入绑定已认证用户，比赛锁定和比分校验由预测服务统一处理。
    if (path === '/api/predictions' && method === 'POST') {
      const user = await requireUser(req, res)
      const body = requireObject(await readJson(req))
      const matchId = requireString(body.matchId, '比赛编号', 100)
      const raw = requireObject(body.prediction)
      const value = await predictions.save(user.id, matchId, {
        home: raw.home as number,
        away: raw.away as number,
        confidence: raw.confidence as number,
        note: typeof raw.note === 'string' ? raw.note : '',
      })
      sendJson(res, 201, { prediction: value })
      return
    }

    if (path === '/api/predictions/export' && method === 'GET') {
      const user = await requireUser(req, res)
      sendJson(res, 200, await predictions.export(user.id))
      return
    }

    if (path === '/api/predictions/import' && method === 'POST') {
      const user = await requireUser(req, res)
      const result = await predictions.import(user.id, await readJson(req))
      sendJson(res, 200, result)
      return
    }

    const deletePrediction = /^\/api\/predictions\/([^/]+)$/.exec(path)
    if (deletePrediction && method === 'DELETE') {
      const user = await requireUser(req, res)
      await predictions.remove(user.id, decodeURIComponent(deletePrediction[1] ?? ''))
      sendJson(res, 200, { ok: true })
      return
    }

    if (path === '/api/analytics/prediction-summary' && method === 'GET') {
      const user = await requireUser(req, res)
      const league = parseLeague(url.searchParams.get('league') ?? undefined)
      if (url.searchParams.has('league') && !league) throw new HttpError(400, '赛事参数不正确')
      sendJson(
        res,
        200,
        await analytics.predictionSummary(user.id, {
          league,
          season: parseSeason(url.searchParams.get('season') ?? undefined),
        }),
      )
      return
    }

    if (path === '/api/analytics/team-form' && method === 'GET') {
      await requireUser(req, res)
      const matchId = url.searchParams.get('matchId')
      if (!matchId) throw new HttpError(400, '缺少比赛编号')
      sendJson(res, 200, await analytics.teamForm(matchId))
      return
    }

    if (path === '/api/analytics/player-summary' && method === 'GET') {
      await requireUser(req, res)
      const season = parseSeason(url.searchParams.get('season') ?? undefined)
      if (!season) throw new HttpError(400, '缺少或无效的赛季参数')
      const league = parseLeague(url.searchParams.get('league') ?? undefined)
      sendJson(res, 200, await analytics.playerSummary(season, league))
      return
    }

    if (path === '/api/analytics/match-trend' && method === 'GET') {
      await requireUser(req, res)
      const matchId = url.searchParams.get('matchId')
      if (!matchId) throw new HttpError(400, '缺少比赛编号')
      sendJson(res, 200, await analytics.matchTrend(matchId))
      return
    }

    if (path === '/api/admin/sources' && method === 'GET') {
      await requireAdmin(req, res)
      sendJson(res, 200, await analytics.sources())
      return
    }

    // 仅管理员可触发入库任务，参数无效时使用默认场次限制。
    if (path === '/api/admin/ingest' && method === 'POST') {
      await requireAdmin(req, res)
      const body = requireObject(await readJson(req))
      const requested = Number(body.detailLimit ?? 5)
      const detailLimit = Number.isInteger(requested) && requested >= 0 ? requested : 5
      sendJson(res, 200, await ingest.ingestAll(detailLimit))
      return
    }

    throw new HttpError(404, '接口不存在', 'not_found')
  }
}
