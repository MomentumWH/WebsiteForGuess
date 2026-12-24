import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMatchOddsService } from '../server/football/odds.ts'
import { isMatchOdds } from '../src/data/matchOdds.ts'
import { teams, type Match } from '../src/data/matches.ts'

const kickoff = '2026-12-30T19:30:00Z'
const now = Date.parse('2026-12-30T18:30:00Z')
const updated = '2026-12-30T18:28:00Z'
const fixture: Match = {
  id: 'pl-1',
  league: 'pl',
  round: '第 18 轮',
  venue: '',
  season: 2026,
  kickoff,
  status: 'upcoming',
  home: { id: 'pl-team-54', name: '富勒姆', short: 'FUL', color: '#fff' },
  away: teams.arsenal!,
}

const h2h = {
  key: 'h2h',
  last_update: updated,
  outcomes: [
    { name: 'Arsenal', price: 1.8 },
    { name: 'Fulham', price: 4.1 },
    { name: 'Draw', price: 3.8 },
  ],
}
const spreads = {
  key: 'spreads',
  last_update: updated,
  outcomes: [
    { name: 'Arsenal', price: 1.95, point: -0.75 },
    { name: 'Fulham', price: 1.91, point: 0.75 },
  ],
}
const totals = {
  key: 'totals',
  last_update: updated,
  outcomes: [
    { name: 'Under', price: 1.84, point: 2.5 },
    { name: 'Over', price: 2.04, point: 2.5 },
  ],
}
const event = {
  sport_key: 'soccer_epl',
  commence_time: kickoff,
  home_team: 'Fulham',
  away_team: 'Arsenal',
  bookmakers: [
    { title: 'Test Partial', markets: [h2h] },
    { title: 'Test Source', markets: [totals, spreads, h2h] },
  ],
}

test('odds use a single source, order the markets and outcomes, and share concurrent league requests', async () => {
  let requests = 0
  const service = createMatchOddsService({
    apiKey: 'fixture-key',
    clock: () => now,
    fetcher: async (input, init) => {
      requests++
      const url = new URL(String(input))
      assert.equal(url.origin, 'https://api.the-odds-api.com')
      assert.equal(url.pathname, '/v4/sports/soccer_epl/odds')
      assert.equal(url.searchParams.get('markets'), 'h2h,spreads,totals')
      assert.equal(url.searchParams.has('apiKey'), false)
      assert.equal(new Headers(init?.headers).get('x-api-key'), 'fixture-key')
      return Response.json([event, { ...event, home_team: 'Arsenal', away_team: 'Fulham' }])
    },
  })
  const [result, copy] = await Promise.all([service.getOdds(fixture), service.getOdds(fixture)])
  assert.equal(requests, 1)
  assert.equal(isMatchOdds(result), true)
  assert.deepEqual(copy, result)
  assert.equal(result.status, 'available')
  assert.equal(result.bookmaker, 'Test Source')
  assert.deepEqual(
    result.quotes.map(({ market, outcomes }) => [market, outcomes]),
    [
      ['h2h', [{ price: 4.1 }, { price: 3.8 }, { price: 1.8 }]],
      [
        'spreads',
        [
          { price: 1.91, line: 0.75 },
          { price: 1.95, line: -0.75 },
        ],
      ],
      [
        'totals',
        [
          { price: 2.04, line: 2.5 },
          { price: 1.84, line: 2.5 },
        ],
      ],
    ],
  )
})

test('odds omit mismatched, ambiguous, stale or incomplete markets', async () => {
  const service = (payload: unknown) =>
    createMatchOddsService({
      apiKey: 'fixture-key',
      clock: () => now,
      fetcher: async () => Response.json(payload),
    })
  assert.deepEqual(await service([event, event]).getOdds(fixture), { status: 'empty' })
  assert.deepEqual(
    await service([{ ...event, commence_time: '2026-12-30T20:00:00Z' }]).getOdds(fixture),
    { status: 'empty' },
  )
  assert.deepEqual(
    await service([{ ...event, sport_key: 'soccer_uefa_champs_league' }]).getOdds(fixture),
    { status: 'empty' },
  )
  const result = await service([
    {
      ...event,
      bookmakers: [
        {
          title: 'Test Source',
          markets: [
            h2h,
            { ...spreads, last_update: '2026-12-30T17:30:00Z' },
            { ...totals, outcomes: [{ name: 'Over', price: 2.04, point: 2.5 }] },
          ],
        },
      ],
    },
  ]).getOdds(fixture)
  assert.equal(result.status, 'available')
  assert.deepEqual(
    result.quotes.map((quote) => quote.market),
    ['h2h'],
  )
})

test('odds stay off without a key or after kickoff and back off on upstream errors', async () => {
  let time = now
  let requests = 0
  const fetcher = async () => {
    requests++
    return new Response(null, { status: 429 })
  }
  assert.deepEqual(await createMatchOddsService({ fetcher }).getOdds(fixture), {
    status: 'unconfigured',
  })
  const service = createMatchOddsService({ apiKey: 'fixture-key', clock: () => time, fetcher })
  assert.deepEqual(await service.getOdds({ ...fixture, status: 'postponed' }), { status: 'empty' })
  assert.equal(requests, 0)
  assert.deepEqual(await service.getOdds(fixture), { status: 'unavailable' })
  assert.deepEqual(await service.getOdds(fixture), { status: 'unavailable' })
  assert.equal(requests, 1)
  time += 60_001
  assert.deepEqual(await service.getOdds(fixture), { status: 'unavailable' })
  assert.equal(requests, 2)
  time = Date.parse(kickoff)
  assert.deepEqual(await service.getOdds(fixture), { status: 'empty' })
  assert.equal(requests, 2)
})
