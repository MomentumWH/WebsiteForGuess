import {
  canLoadMatchLineup,
  isMatchLineup,
  type LineupPlayer,
  type MatchLineup,
  type TeamMatchLineup,
} from '../../src/data/matchLineup.ts'
import type { Match, Team } from '../../src/data/matches.ts'
import { providerTeamId } from './statisticsAdapters.ts'

type Row = Record<string, unknown>
const row = (v: unknown): Row | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : undefined
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const officialId = (v: unknown) =>
  (typeof v === 'string' || typeof v === 'number') && /^\d+$/.test(String(v))
    ? String(v)
    : undefined

export function lineupsUrl(match: Match) {
  if (!/^(pl|ucl)-\d+$/.test(match.id) || !match.id.startsWith(`${match.league}-`))
    throw new Error('比赛编号无效')
  const id = match.id.split('-')[1]
  return match.league === 'pl'
    ? `https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v2/matches/${id}/lineups`
    : `https://match.uefa.com/v5/matches/${id}/lineups`
}

function player(
  idValue: unknown,
  name: string | undefined,
  shortName: string | undefined,
  numberValue: unknown,
  captain: boolean,
): LineupPlayer | undefined {
  const id = officialId(idValue)
  if (!id || !name) return
  const shirt = officialId(numberValue)
  return {
    id,
    name,
    shortName: shortName ?? name,
    number: shirt && Number(shirt) <= 999 ? Number(shirt) : null,
    captain,
  }
}

function lineupFromRows(groups: LineupPlayer[][], goalkeeper: string | undefined) {
  const lengths = groups.map((group) => group.length)
  return goalkeeper &&
    groups[0]?.[0]?.id === goalkeeper &&
    lengths[0] === 1 &&
    lengths.length >= 3 &&
    lengths.length <= 6 &&
    lengths.every((count) => count >= 1 && count <= 6) &&
    lengths.reduce((sum, count) => sum + count, 0) === 11
    ? lengths
    : null
}

function plSide(side: Row, team: Team): TeamMatchLineup | null {
  const sources = list(side.players).flatMap((item) => {
    const p = row(item)
    if (!p) return []
    const name =
      text(p.knownName) ?? [text(p.firstName), text(p.lastName)].filter(Boolean).join(' ')
    const value = player(
      p.id,
      name,
      text(p.knownName) ?? text(p.lastName),
      p.shirtNum,
      p.isCaptain === true,
    )
    return value ? [{ ...value, position: p.position }] : []
  })
  const byId = new Map(sources.map((p) => [p.id, p]))
  if (byId.size !== sources.length) throw new Error('英超阵容包含重复球员')
  const findPlayers = (values: unknown[]) =>
    values.flatMap((value) => {
      const found = byId.get(officialId(value) ?? '')
      return found ? [found] : []
    })
  const officialRows = list(side.lineup)
  const groups = officialRows.map((value) => findPlayers(list(value)))
  const positioned = groups.flat()
  const declared = text(side.formation)
  const parsed = lineupFromRows(groups, sources.find((p) => p.position === 'Goalkeeper')?.id)
  const rows =
    parsed &&
    groups.every((group, i) => group.length === list(officialRows[i]).length) &&
    (!declared || declared === parsed.slice(1).join('-'))
      ? parsed
      : null
  const starters = rows
    ? positioned
    : [
        ...new Map(
          [
            ...positioned,
            ...sources.filter((p) =>
              ['Goalkeeper', 'Defender', 'Midfielder', 'Forward'].includes(String(p.position)),
            ),
          ].map((p) => [p.id, p]),
        ).values(),
      ]
  const bench = Array.isArray(side.subs)
    ? findPlayers(side.subs)
    : sources.some((p) => p.position === 'Substitute')
      ? sources.filter((p) => p.position === 'Substitute')
      : null
  return starters.length || bench?.length ? { teamId: team.id, starters, bench, rows } : null
}

function uefaPlayer(value: unknown) {
  const item = row(value)
  const p = row(item?.player)
  if (!item || !p) return
  const translated = row(p.translations)
  const name = text(row(translated?.name)?.ZH) ?? text(p.internationalName)
  const shortName =
    text(row(translated?.shortName)?.ZH) ??
    text(row(translated?.shortName)?.EN) ??
    text(p.clubShirtName)
  return player(p.id, name, shortName, item.jerseyNumber, item.type === 'CAPTAIN')
}

function uefaSide(side: Row, team: Team): TeamMatchLineup | null {
  const field = list(side.field)
  const starters = field.flatMap((entry) => uefaPlayer(entry) ?? [])
  const bench = Array.isArray(side.bench)
    ? side.bench.flatMap((entry) => uefaPlayer(entry) ?? [])
    : null
  if (!starters.length && !bench?.length) return null
  const coordinates = new Map<number, { x: number; player: LineupPlayer }[]>()
  let goalkeeper: string | undefined
  for (const entry of field) {
    const item = row(entry)
    const p = uefaPlayer(entry)
    const { x, y } = row(item?.fieldCoordinate) ?? {}
    if (
      !p ||
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    )
      return { teamId: team.id, starters, bench, rows: null }
    if (item?.type === 'GOALKEEPER' || row(item?.player)?.fieldPosition === 'GOALKEEPER')
      goalkeeper = p.id
    const line = coordinates.get(y) ?? []
    line.push({ x, player: p })
    coordinates.set(y, line)
  }
  // UEFA 坐标以门将一侧为起点，对每条横线按横向坐标排序。
  const groups = [...coordinates]
    .sort(([a], [b]) => a - b)
    .map(([, line]) => line.sort((a, b) => a.x - b.x).map(({ player: p }) => p))
  const rows = lineupFromRows(groups, goalkeeper)
  return { teamId: team.id, starters: rows ? groups.flat() : starters, bench, rows }
}

export function normalizeMatchLineup(value: unknown, match: Match): MatchLineup {
  const root = row(value)
  if (match.league === 'pl' ? !Array.isArray(value) : !root) throw new Error('官方阵容数据格式变更')
  const sources = (match.league === 'pl' ? list(value) : [root?.homeTeam, root?.awayTeam]).flatMap(
    (item) => {
      const source = row(item)
      return source ? [source] : []
    },
  )
  const result: MatchLineup = { matchId: match.id, home: null, away: null }
  for (const side of sources) {
    const id = officialId(match.league === 'pl' ? side.teamId : row(side.team)?.id)
    const key =
      id && id === providerTeamId(match.home, match.league)
        ? 'home'
        : id && id === providerTeamId(match.away, match.league)
          ? 'away'
          : null
    if (!key || result[key]) throw new Error('官方阵容球队身份不匹配')
    result[key] = match.league === 'pl' ? plSide(side, match[key]) : uefaSide(side, match[key])
  }
  if (!isMatchLineup(result, match)) throw new Error('官方阵容校验失败')
  return result
}

export function createMatchLineupService(fetcher: typeof fetch = fetch, clock = Date.now) {
  const cache = new Map<string, { data: MatchLineup; expires: number }>()
  const pending = new Map<string, Promise<MatchLineup>>()
  return {
    async getLineup(match: Match): Promise<MatchLineup> {
      const empty = { matchId: match.id, home: null, away: null }
      if (!canLoadMatchLineup(match, clock())) return empty
      const key = JSON.stringify([
        match.id,
        match.season,
        match.kickoff,
        match.status,
        match.home.id,
        match.away.id,
      ])
      const previous = cache.get(key)
      if (previous && previous.expires > clock()) return previous.data
      const current = pending.get(key)
      if (current) return current
      const request = (async () => {
        const response = await fetcher(lineupsUrl(match), {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        })
        let data: MatchLineup
        if (response.status === 404 || response.status === 204) data = empty
        else {
          if (!response.ok) throw new Error('官方阵容接口暂时不可用')
          data = normalizeMatchLineup(await response.json(), match)
        }
        const complete = [data.home, data.away].every((side) => side?.rows && side.bench !== null)
        const ttl = match.status === 'finished' && complete ? 86_400_000 : 60_000
        cache.delete(key)
        cache.set(key, { data, expires: clock() + ttl })
        if (cache.size > 64) cache.delete(cache.keys().next().value!)
        return data
      })()
      pending.set(key, request)
      try {
        return await request
      } finally {
        pending.delete(key)
      }
    },
  }
}
