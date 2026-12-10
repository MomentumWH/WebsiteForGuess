import { isMatchEvents, type MatchEvents } from './matchEvents.ts'
import { isMatchStatistics, type MatchStatistics } from './matchStatistics.ts'
import type { Match } from './matches.ts'

export interface TrendPeriod {
  label: string
  goals: [number, number]
  shots: [number, number]
  onTarget: [number, number]
  score: [number, number]
  values: [number, number]
}

export function buildMatchTrend(
  match: Match,
  timeline?: MatchEvents | null,
  statistics?: MatchStatistics | null,
): { periods: TrendPeriod[]; mode: 'goals' | 'events' | 'combined'; stale: boolean } | null {
  if (
    !match.actual ||
    !timeline ||
    !isMatchEvents(timeline, match) ||
    timeline.source.state === 'error' ||
    timeline.completeness !== 'complete'
  )
    return null

  const periods: TrendPeriod[] = Array.from({ length: 18 }, (_, index) => ({
    label: `${index * 5 + 1}–${index * 5 + 5}′`,
    goals: [0, 0],
    shots: [0, 0],
    onTarget: [0, 0],
    score: [0, 0],
    values: [0, 0],
  }))
  const goals = timeline.events.filter(
    (event) => event.type === 'goal' && !/EXTRA|OVERTIME|SHOOT_?OUT|^PENALTIES$/i.test(event.phase),
  )
  if (goals.some((event) => event.minute === null)) return null
  for (const goal of goals) {
    if (goal.minute! > 90) continue
    const index = Math.min(17, Math.floor(Math.max(0, goal.minute! - 1) / 5))
    const side = goal.teamId === match.home.id ? 0 : 1
    periods[index]!.goals[side]++
  }

  const totalGoals: [number, number] = [0, 0]
  for (const period of periods) {
    totalGoals[0] += period.goals[0]
    totalGoals[1] += period.goals[1]
    period.score = [...totalGoals]
  }
  if (totalGoals[0] !== match.actual[0] || totalGoals[1] !== match.actual[1]) return null

  let shotsVerified = false
  if (
    timeline.shots &&
    statistics &&
    isMatchStatistics(statistics, match) &&
    statistics.source.state !== 'error'
  ) {
    for (const shot of timeline.shots) {
      const index = Math.min(17, Math.floor(Math.max(0, shot.minute - 1) / 5))
      const side = shot.teamId === match.home.id ? 0 : 1
      periods[index]!.shots[side]++
      if (shot.onTarget) periods[index]!.onTarget[side]++
    }
    shotsVerified = ([0, 1] as const).every((side) => {
      const shots = periods.reduce((sum, period) => sum + period.shots[side], totalGoals[side])
      const onTarget = periods.reduce(
        (sum, period) => sum + period.onTarget[side],
        totalGoals[side],
      )
      return (
        statistics.metrics.shots[side] === shots &&
        statistics.metrics.shotsOnTarget[side] === onTarget
      )
    })
  }

  const mode = shotsVerified ? (timeline.fiveMinuteMetrics ? 'combined' : 'events') : 'goals'
  for (const [index, period] of periods.entries()) {
    for (const side of [0, 1] as const) {
      const goalsValue = period.goals[side]
      const metric = timeline.fiveMinuteMetrics?.[index]
      period.values[side] =
        mode === 'goals'
          ? goalsValue
          : goalsValue * 8 +
            (period.shots[side] + goalsValue) +
            (period.onTarget[side] + goalsValue) * 2 +
            (mode === 'combined' && metric
              ? metric.possession[side] / 10 + metric.dangerousAttacks[side] * 2
              : 0)
    }
  }
  return {
    periods,
    mode,
    stale:
      timeline.source.state === 'stale' || (shotsVerified && statistics?.source.state === 'stale'),
  }
}
