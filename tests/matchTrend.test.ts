import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeMatchShots } from '../server/football/eventAdapters.ts'
import type { MatchEvents } from '../src/data/matchEvents.ts'
import { emptyStatistics, type MatchStatistics } from '../src/data/matchStatistics.ts'
import { buildMatchTrend } from '../src/data/matchTrend.ts'
import { teams, type Match } from '../src/data/matches.ts'

const match: Match = {
  id: 'ucl-123',
  league: 'ucl',
  round: '1',
  home: teams.arsenal!,
  away: teams.madrid!,
  kickoff: '2026-12-10T04:00:00+08:00',
  venue: '',
  status: 'finished',
  actual: [1, 0],
  halfTimeScore: [1, 0],
  season: 2026,
}
const source = {
  league: 'ucl',
  state: 'success',
  label: 'UEFA',
  url: '',
  message: '',
  updatedAt: null,
} as const
const timeline: MatchEvents = {
  matchId: match.id,
  season: 2026,
  homeTeamId: match.home.id,
  awayTeamId: match.away.id,
  checkedAt: match.kickoff,
  source,
  completeness: 'complete',
  events: [
    {
      id: '1',
      teamId: match.home.id,
      type: 'goal',
      minute: 45,
      addedMinute: 3,
      phase: 'FIRST_HALF',
      timestamp: null,
      second: null,
      player: null,
      assist: null,
    },
  ],
  shots: [{ teamId: match.away.id, minute: 46, onTarget: true }],
}
const statistics: MatchStatistics = {
  matchId: match.id,
  season: 2026,
  homeTeamId: match.home.id,
  awayTeamId: match.away.id,
  period: 'full-match',
  checkedAt: match.kickoff,
  source,
  metrics: {
    ...emptyStatistics(),
    possession: [55, 45],
    dangerousAttacks: [20, 15],
    shots: [1, 1],
    shotsOnTarget: [1, 1],
  },
}

test('buckets first-half stoppage time separately from the next half and scores verified shots', () => {
  const trend = buildMatchTrend(match, timeline, statistics)!
  assert.equal(trend.mode, 'events')
  assert.equal(trend.shotsVerified, true)
  assert.equal(trend.periods.length, 18)
  assert.deepEqual(trend.periods[8]!.home, ['45+3′'])
  assert.equal(trend.periods[8]!.homeMetrics.value, 11)
  assert.equal(trend.periods[9]!.awayMetrics.value, 3)
  assert.equal(trend.periods[8]!.homeMetrics.possession, null)
})

test('uses all five metrics when available and rejects unmatched shot coverage', () => {
  const complete: MatchEvents = {
    ...timeline,
    fiveMinuteMetrics: Array.from({ length: 18 }, () => ({
      possession: [60, 40],
      dangerousAttacks: [2, 0],
    })),
  }
  const trend = buildMatchTrend(match, complete, statistics)!
  assert.equal(trend.mode, 'full')
  assert.equal(trend.periods[8]!.homeMetrics.value, 21)
  assert.equal(buildMatchTrend(match, { ...complete, shots: [] }, statistics)!.mode, 'goals')
  const mismatch = buildMatchTrend(match, complete, {
    ...statistics,
    metrics: { ...statistics.metrics, shots: [3, 2] },
  })!
  assert.equal(mismatch.mode, 'events')
  assert.equal(mismatch.shotsVerified, false)
  assert.equal(buildMatchTrend(match, { ...timeline, shots: undefined }, statistics)!.mode, 'goals')
  assert.equal(buildMatchTrend(match, { ...timeline, events: [] }, statistics), null)
})

test('recognizes extra quote in the Premier League stoppage-time shot clock', () => {
  const pl: Match = {
    ...match,
    league: 'pl',
    home: { ...match.home, officialId: '3' },
    away: { ...match.away, officialId: '2' },
  }
  const saved = { type: 'attempt saved', time: "90'+5'", team1: '3', player1: '22' }
  assert.deepEqual(normalizeMatchShots([saved, saved, { ...saved, type: 'goal' }], pl), [
    { teamId: match.home.id, minute: 90, onTarget: true },
  ])
})
