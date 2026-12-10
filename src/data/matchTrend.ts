import type { Match } from './matches.ts'
import type { MatchEvents } from './matchEvents.ts'
import type { MatchStatistics } from './matchStatistics.ts'

export function buildMatchTrend(
  match: Match,
  timeline?: MatchEvents,
  statistics?: MatchStatistics,
) {
  if (!timeline || timeline.source.state === 'error' || timeline.completeness !== 'complete')
    return null

  const goals = timeline.events.filter(
    (event) => event.type === 'goal' && !/EXTRA|OVERTIME|SHOOT_?OUT|^PENALTIES$/i.test(event.phase),
  )
  if (goals.some((goal) => goal.minute === null)) return null

  const periods = Array.from({ length: 18 }, (_, index) => ({
    label: `${index * 5 + 1}–${(index + 1) * 5}′`,
    goals: [0, 0] as [number, number],
    shots: [0, 0] as [number, number],
    onTarget: [0, 0] as [number, number],
    score: [0, 0] as [number, number],
  }))

  for (const goal of goals) {
    if (goal.minute === null || goal.minute > 90) continue
    const period = periods[Math.max(0, Math.ceil(goal.minute / 5) - 1)]!
    const side = goal.teamId === match.home.id ? 0 : 1
    period.goals[side]++
  }

  const totalGoals = periods.reduce(
    (total, period) => [total[0] + period.goals[0], total[1] + period.goals[1]] as [number, number],
    [0, 0] as [number, number],
  )
  if (!match.actual || totalGoals.some((value, side) => value !== match.actual?.[side])) return null

  for (const shot of timeline.shots ?? []) {
    const period = periods[Math.max(0, Math.ceil(shot.minute / 5) - 1)]!
    const side = shot.teamId === match.home.id ? 0 : 1
    period.shots[side]++
    if (shot.onTarget) period.onTarget[side]++
  }

  const shotTotals = periods.reduce(
    (total, period) => [total[0] + period.shots[0], total[1] + period.shots[1]] as [number, number],
    [...totalGoals] as [number, number],
  )
  const targetTotals = periods.reduce(
    (total, period) =>
      [total[0] + period.onTarget[0], total[1] + period.onTarget[1]] as [number, number],
    [...totalGoals] as [number, number],
  )
  const shotsVerified =
    timeline.shots !== undefined &&
    statistics?.source.state !== 'error' &&
    statistics?.metrics.shots.every(
      (value, side) => value !== null && value === shotTotals[side],
    ) &&
    statistics.metrics.shotsOnTarget.every(
      (value, side) => value !== null && value === targetTotals[side],
    )
  const mode = shotsVerified
    ? timeline.fiveMinuteMetrics
      ? '综合威胁分'
      : '事件威胁分'
    : '进球走势'

  for (const [index, period] of periods.entries()) {
    for (const side of [0, 1] as const) {
      const goalsForSide = period.goals[side]
      const metrics = timeline.fiveMinuteMetrics?.[index]
      period.score[side] = shotsVerified
        ? goalsForSide * 8 +
          (period.shots[side] + goalsForSide) +
          (period.onTarget[side] + goalsForSide) * 2 +
          (metrics ? metrics.possession[side] / 10 + metrics.dangerousAttacks[side] * 2 : 0)
        : goalsForSide
    }
  }

  return { periods, mode }
}
