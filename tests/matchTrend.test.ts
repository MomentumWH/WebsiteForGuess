import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMatchTrend } from '../src/data/matchTrend.ts'
import { emptyStatistics, type MatchStatistics } from '../src/data/matchStatistics.ts'
import type { MatchEvents, MatchEvent } from '../src/data/matchEvents.ts'
import { teams, type Match } from '../src/data/matches.ts'

const match: Match = {
  id: 'pl-42',
  league: 'pl',
  season: 2026,
  status: 'finished',
  round: '',
  kickoff: '2026-10-10T11:30:00Z',
  venue: '',
  actual: [1, 1],
  home: teams.arsenal!,
  away: teams.city!,
}
const source = {
  league: 'pl' as const,
  label: '',
  url: '',
  state: 'success' as const,
  updatedAt: null,
  message: '',
}
const goal = (id: string, teamId: string, minute: number | null, phase = ''): MatchEvent => ({
  id,
  teamId,
  minute,
  addedMinute: minute === null ? null : 2,
  second: null,
  timestamp: null,
  phase,
  type: 'goal',
  player: null,
  assist: null,
})
const timeline: MatchEvents = {
  matchId: match.id,
  season: 2026,
  homeTeamId: match.home.id,
  awayTeamId: match.away.id,
  checkedAt: '2026-10-10T14:00:00Z',
  source,
  completeness: 'complete',
  events: [goal('home', match.home.id, 45), goal('away', match.away.id, 90)],
}
const metrics = emptyStatistics()
metrics.shots = [2, 1]
metrics.shotsOnTarget = [2, 1]
const statistics: MatchStatistics = {
  matchId: match.id,
  season: 2026,
  homeTeamId: match.home.id,
  awayTeamId: match.away.id,
  period: 'full-match',
  checkedAt: '2026-10-10T14:00:00Z',
  source,
  metrics,
}

test('goals and stoppage time are grouped into regulation periods and checked against the score', () => {
  const result = buildMatchTrend(match, timeline)
  assert.equal(result?.mode, 'goals')
  assert.equal(result?.periods.length, 18)
  assert.deepEqual(result?.periods[8]?.goals, [1, 0])
  assert.deepEqual(result?.periods[17]?.score, [1, 1])
  assert.equal(buildMatchTrend({ ...match, actual: [2, 1] }, timeline), null)
  assert.equal(
    buildMatchTrend(match, { ...timeline, events: [goal('missing', match.home.id, null)] }),
    null,
  )
  assert.equal(buildMatchTrend(match, { ...timeline, completeness: 'partial' }), null)
})

test('shooting events are used only after reconciling with full-match statistics', () => {
  const withShots: MatchEvents = {
    ...timeline,
    shots: [{ teamId: match.home.id, minute: 66, onTarget: true }],
  }
  const events = buildMatchTrend(match, withShots, statistics)
  assert.equal(events?.mode, 'events')
  assert.deepEqual(events?.periods[13]?.values, [3, 0])
  assert.equal(buildMatchTrend(match, { ...withShots, shots: [] }, statistics)?.mode, 'goals')
  const combined = buildMatchTrend(
    match,
    {
      ...withShots,
      fiveMinuteMetrics: Array.from({ length: 18 }, () => ({
        possession: [60, 40],
        dangerousAttacks: [1, 2],
      })),
    },
    statistics,
  )
  assert.equal(combined?.mode, 'combined')
  assert.deepEqual(combined?.periods[13]?.values, [11, 8])
})

test('extra-time goals are excluded, and complete scoreless games remain valid', () => {
  const extended = {
    ...timeline,
    events: [...timeline.events, goal('extra', match.home.id, 100, 'EXTRA_TIME')],
  }
  assert.equal(buildMatchTrend(match, extended)?.periods[17]?.score[0], 1)
  assert.equal(
    buildMatchTrend({ ...match, actual: [0, 0] }, { ...timeline, events: [] })?.mode,
    'goals',
  )
})
