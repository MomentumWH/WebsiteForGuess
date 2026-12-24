import {
  oddsMarkets,
  type MatchOdds,
  type OddsMarket,
  type OddsQuote,
} from '../../src/data/matchOdds.ts'
import { isMatchLocked, type Match, type Team } from '../../src/data/matches.ts'

const sportKeys = { pl: 'soccer_epl', ucl: 'soccer_uefa_champs_league' } as const
const kickoffTolerance = 15 * 60_000
const aliases = [
  ['arsenal', '阿森纳'],
  ['manchester city', 'man city', '曼城'],
  ['manchester united', 'man united', 'man utd', '曼联'],
  ['chelsea', '切尔西'],
  ['liverpool', '利物浦'],
  ['tottenham hotspur', 'tottenham', 'spurs', '热刺'],
  ['nottingham forest', 'nottm forest', '诺丁汉森林'],
  ['fulham', '富勒姆'],
  ['bournemouth', 'afc bournemouth', '伯恩茅斯'],
  ['aston villa', '阿斯顿维拉'],
  ['brighton and hove albion', 'brighton', 'brighton hove albion', '布莱顿'],
  ['burnley', '伯恩利'],
  ['brentford', '布伦特福德'],
  ['crystal palace', '水晶宫'],
  ['everton', '埃弗顿'],
  ['leeds united', 'leeds', '利兹联'],
  ['newcastle united', 'newcastle', '纽卡斯尔联'],
  ['sunderland', '桑德兰'],
  ['west ham united', 'west ham', '西汉姆联'],
  ['wolverhampton wanderers', 'wolverhampton', 'wolves', '狼队'],
  ['ipswich town', 'ipswich', '伊普斯维奇'],
  ['hull city', 'hull', '赫尔城'],
  ['coventry city', 'coventry', '考文垂'],
  ['southampton', '南安普顿'],
  ['leicester city', 'leicester', '莱斯特城'],
  ['real madrid', '皇家马德里'],
  ['atletico madrid', 'atletico de madrid', '马德里竞技'],
  ['bayern munich', 'bayern munchen', '拜仁慕尼黑', '拜仁'],
  ['porto', '波尔图'],
  ['paris saint germain', 'paris sg', 'psg', '巴黎圣日耳曼'],
  ['barcelona', '巴塞罗那'],
  ['internazionale', 'inter', 'inter milan', '国际米兰'],
  ['sporting cp', 'sporting lisbon', '葡萄牙体育'],
  ['borussia dortmund', 'dortmund', '多特蒙德'],
  ['bayer leverkusen', 'leverkusen', '勒沃库森'],
]

function teamKey(name: string) {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\b(?:fc|cf|afc)\b/g, '')
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\p{N}]+/gu, '')
}

const aliasKeys = new Map(
  aliases.flatMap(([name, ...variants]) =>
    [name!, ...variants].map((variant) => [teamKey(variant), teamKey(name!)] as const),
  ),
)

function canonicalTeam(name: string) {
  const key = teamKey(name)
  return aliasKeys.get(key) ?? key
}

function sameClub(name: unknown, team: Team) {
  if (typeof name !== 'string') return false
  const key = canonicalTeam(name)
  return !!key && [team.name, team.englishName ?? ''].some((value) => canonicalTeam(value) === key)
}

function objects(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    : []
}

function quoteFor(
  market: OddsMarket,
  bookmaker: Record<string, unknown>,
  names: string[],
  now: number,
): OddsQuote | undefined {
  const series = objects(bookmaker.markets).filter((entry) => entry.key === market)
  if (series.length !== 1) return
  const updatedAt = series[0]!.last_update ?? bookmaker.last_update
  const timestamp = typeof updatedAt === 'string' ? Date.parse(updatedAt) : NaN
  if (!Number.isFinite(timestamp) || timestamp > now || now - timestamp > 30 * 60_000) return
  const raw = objects(series[0]!.outcomes)
  if (raw.length !== names.length) return

  // 每项报价都来自同一市场，顺序由主客队或大小球标签确定。
  const outcomes: OddsQuote['outcomes'] = []
  for (const name of names) {
    const outcome = raw.find((entry) => entry.name === name)
    const price = outcome?.price
    const line = outcome?.point
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 1) return
    if (market === 'h2h') outcomes.push({ price })
    else {
      if (typeof line !== 'number' || !Number.isFinite(line)) return
      outcomes.push({ price, line })
    }
  }
  if (market === 'spreads' && outcomes[0]!.line !== -outcomes[1]!.line!) return
  if (market === 'totals' && (outcomes[0]!.line! < 0 || outcomes[0]!.line !== outcomes[1]!.line))
    return

  return { market, outcomes, updatedAt: new Date(timestamp).toISOString() }
}

function selectMatchOdds(match: Match, payload: unknown, now: number): MatchOdds {
  const kickoff = Date.parse(match.kickoff)
  // 同时校验赛事、主客方向和开球时间，无法唯一匹配时不借用其他比赛报价。
  const matches = objects(payload).filter((event) => {
    const start = typeof event.commence_time === 'string' ? Date.parse(event.commence_time) : NaN
    return (
      event.sport_key === sportKeys[match.league] &&
      start > now &&
      Math.abs(start - kickoff) <= kickoffTolerance &&
      sameClub(event.home_team, match.home) &&
      sameClub(event.away_team, match.away)
    )
  })
  if (matches.length !== 1) return { status: 'empty' }

  const event = matches[0]!
  const sides = [String(event.home_team), String(event.away_team)]
  const candidates = objects(event.bookmakers).flatMap((bookmaker) => {
    if (typeof bookmaker.title !== 'string' || !bookmaker.title.trim()) return []
    const quotes = oddsMarkets.flatMap((market) => {
      const labels =
        market === 'h2h'
          ? [sides[0]!, 'Draw', sides[1]!]
          : market === 'totals'
            ? ['Over', 'Under']
            : sides
      const quote = quoteFor(market, bookmaker, labels, now)
      return quote ? [quote] : []
    })
    return quotes.length ? [{ bookmaker: bookmaker.title, quotes }] : []
  })
  // 优先选择覆盖更多市场的同一报价方，同等覆盖时采用较新的完整报价。
  const oldest = (quotes: OddsQuote[]) =>
    Math.min(...quotes.map((quote) => Date.parse(quote.updatedAt)))
  const best = candidates.sort(
    (a, b) => b.quotes.length - a.quotes.length || oldest(b.quotes) - oldest(a.quotes),
  )[0]
  return best ? { status: 'available', ...best } : { status: 'empty' }
}

export function createMatchOddsService({
  apiKey,
  fetcher = fetch,
  clock = Date.now,
}: {
  apiKey?: string
  fetcher?: typeof fetch
  clock?: () => number
} = {}) {
  const key = apiKey?.trim()
  const cache = new Map<Match['league'], { until: number; data: unknown }>()
  const pending = new Map<Match['league'], Promise<unknown>>()

  async function loadLeague(league: Match['league']) {
    const current = cache.get(league)
    if (current && current.until > clock()) return current.data
    const request = pending.get(league)
    if (request) return request

    const url = new URL(`https://api.the-odds-api.com/v4/sports/${sportKeys[league]}/odds`)
    url.search = new URLSearchParams({
      regions: 'eu',
      markets: oddsMarkets.join(','),
      oddsFormat: 'decimal',
    }).toString()
    const load = (async () => {
      try {
        const response = await fetcher(url, {
          headers: { 'x-api-key': key!, Accept: 'application/json' },
          redirect: 'error',
          signal: AbortSignal.timeout(6000),
        })
        if (!response.ok) throw new Error('盘口来源暂不可用')
        const data: unknown = await response.json()
        if (!Array.isArray(data)) throw new Error('盘口来源返回格式无效')
        cache.set(league, { until: clock() + 10 * 60_000, data })
        return data
      } catch {
        cache.set(league, { until: clock() + 60_000, data: null })
        return null
      }
    })()
    pending.set(league, load)
    try {
      return await load
    } finally {
      pending.delete(league)
    }
  }

  return {
    configured: !!key,
    async getOdds(match: Match): Promise<MatchOdds> {
      if (!key) return { status: 'unconfigured' }
      if (match.status !== 'upcoming' || isMatchLocked(match, clock())) return { status: 'empty' }
      const data = await loadLeague(match.league)
      if (isMatchLocked(match, clock())) return { status: 'empty' }
      return data === null ? { status: 'unavailable' } : selectMatchOdds(match, data, clock())
    },
  }
}

export type MatchOddsService = ReturnType<typeof createMatchOddsService>
