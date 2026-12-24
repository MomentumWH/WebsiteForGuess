import type { Competition } from '../../src/data/football.ts'
import type { Match } from '../../src/data/matches.ts'
import { normalizePremierLeague, normalizeUefa } from './adapters.ts'

const PAGE_SIZE = 100
const MAX_PAGES = 12
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504])

export interface FetchRetryOptions {
  retries?: number
  retryDelayMs?: number
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms)
    function done(): void {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
  })
}

function failureReason(error: unknown, signal: AbortSignal): Error {
  if (
    signal.aborted ||
    (error instanceof Error && ['TimeoutError', 'AbortError'].includes(error.name))
  )
    return new Error('官网接口请求超时')
  if (error instanceof Error) return new Error(`官网接口请求失败：${error.message}`)
  return new Error('官网接口请求失败')
}

function requestInit(league: Competition, signal: AbortSignal): RequestInit {
  return {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'MATCHDAY/1.0',
      Origin: league === 'pl' ? 'https://www.premierleague.com' : 'https://www.uefa.com',
    },
    signal,
  }
}

async function fetchPageJson(
  league: Competition,
  url: string,
  fetcher: typeof fetch,
  timeoutMs: number,
  retries: number,
  retryDelayMs: number,
  totalSignal: AbortSignal,
): Promise<unknown> {
  const attemptTimeout = Math.max(1, Math.floor(timeoutMs / (retries + 1)))
  for (let attempt = 0; attempt <= retries; attempt++) {
    const signal = AbortSignal.any([totalSignal, AbortSignal.timeout(attemptTimeout)])
    try {
      const response = await fetcher(url, requestInit(league, signal))
      if (response.ok) return await response.json()
      const message = `官网接口返回 HTTP ${response.status}`
      if (!RETRYABLE_STATUS.has(response.status) || attempt === retries) throw new Error(message)
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('官网接口返回 HTTP ')) throw error
      if (attempt === retries || totalSignal.aborted) throw failureReason(error, totalSignal)
    }
    if (attempt < retries) await wait(retryDelayMs * (attempt + 1), totalSignal)
  }
  throw new Error('官网接口请求失败')
}

export async function fetchCompetitionMatches(
  league: Competition,
  sourceUrl: string,
  season: number,
  fetcher: typeof fetch,
  timeoutMs: number,
  options: FetchRetryOptions = {},
): Promise<Match[]> {
  const url = new URL(sourceUrl)
  const retries = Math.max(0, Math.trunc(options.retries ?? 2))
  const retryDelayMs = Math.max(0, Math.trunc(options.retryDelayMs ?? 200))
  const totalSignal = AbortSignal.timeout(timeoutMs)
  const matches = new Map<string, Match>()
  const cursors = new Set<string>()
  for (let index = 0; index < MAX_PAGES; index++) {
    const raw = await fetchPageJson(
      league,
      url.href,
      fetcher,
      timeoutMs,
      retries,
      retryDelayMs,
      totalSignal,
    )
    let page: Match[]
    let next: string | null = null
    if (league === 'pl') {
      const payload = raw as { data?: unknown[]; pagination?: { _next?: unknown } } | null
      if (
        !payload ||
        !Array.isArray(payload.data) ||
        !payload.pagination ||
        !(payload.pagination._next === null || typeof payload.pagination._next === 'string')
      )
        throw new Error('英超分页字段缺失，暂不替换已有赛程')
      next = payload.pagination._next || null
      page = normalizePremierLeague({ data: payload.data }, season)
    } else {
      page = normalizeUefa(raw, season)
    }
    if (page.length > PAGE_SIZE) throw new Error('官网分页大小超出预期')
    const previousSize = matches.size
    for (const match of page) matches.set(match.id, match)
    if (page.length && matches.size === previousSize)
      throw new Error('官网分页重复，暂不替换已有赛程')
    if (league === 'pl') {
      if (!next) return [...matches.values()]
      if (!page.length || cursors.has(next)) throw new Error('英超分页游标异常')
      cursors.add(next)
      url.searchParams.set('_next', next)
    } else {
      if (page.length < PAGE_SIZE) return [...matches.values()]
      url.searchParams.set('offset', String((index + 1) * PAGE_SIZE))
    }
  }
  throw new Error('官网分页超出读取上限，暂不替换已有赛程')
}
