<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import type { Match } from '@/data/matches'
import type { MatchEvents } from '@/data/matchEvents'
import type { MatchStatistics } from '@/data/matchStatistics'
import { buildMatchTrend, trendPeriodMinutes } from '@/data/matchTrend'
import TeamBadge from '@/components/matchday/TeamBadge.vue'

const props = defineProps<{
  match: Match
  timeline?: MatchEvents
  statistics?: MatchStatistics
  loading: boolean
}>()
const selected = shallowRef(0)
// 创建时间：2026-12-10；修改时间：2026-12-10；调用记录：GPT-20261210-004
// 用途与逻辑：按比赛时间线和全场技术统计的对账结果生成五分钟威胁或进球走势。
const trend = computed(() => buildMatchTrend(props.match, props.timeline, props.statistics))
// 创建时间：2026-12-10；调用记录：GPT-20261210-003
// 用途与逻辑：读取用户选择的时段及该段结束时的累计比分。
const period = computed(() => trend.value?.periods[selected.value])
const modes = { full: '综合威胁值', events: '事件威胁分', goals: '进球' } as const
const periodsPerHalf = 45 / trendPeriodMinutes
const halves = ['上半场', '下半场']
const metrics = [
  { key: 'possession', label: '控球率', unit: '%' },
  { key: 'attacks', label: '威胁进攻', unit: '' },
  { key: 'goals', label: '进球', unit: '' },
  { key: 'shots', label: '射门', unit: '' },
  { key: 'targets', label: '射正', unit: '' },
] as const
// 创建时间：2026-12-10；调用记录：GPT-20261210-005
// 用途与逻辑：根据所选时段显示所在半场的九段走势，双方和两个半场共用同一柱高比例。
const half = computed(() => Math.floor(selected.value / periodsPerHalf))
// 创建时间：2026-12-10；调用记录：GPT-20261210-005
// 用途与逻辑：取出当前半场内的时段供图表渲染，切换半场后读取对应的五分钟数据。
const visiblePeriods = computed(() => {
  const start = half.value * periodsPerHalf
  return trend.value?.periods.slice(start, start + periodsPerHalf) ?? []
})
</script>

<template>
  <section class="match-trend panel" aria-labelledby="match-trend-title" :aria-busy="loading">
    <header class="trend-heading">
      <div>
        <h3 id="match-trend-title">比赛走势</h3>
        <p class="trend-caption">
          每 5 分钟对比一次。选中时段查看指标和当时比分，补时归入各半场末段。
        </p>
      </div>
      <span v-if="trend" class="trend-mode">{{ modes[trend.mode] }}</span>
    </header>

    <template v-if="trend && period">
      <div class="trend-toolbar">
        <div class="trend-legend">
          <span
            ><TeamBadge :team="match.home" :size="20" /><i class="home"></i>{{ match.home.name }} ·
            主</span
          >
          <span
            ><TeamBadge :team="match.away" :size="20" /><i class="away"></i>{{ match.away.name }} ·
            客</span
          >
        </div>
        <div class="trend-halves" role="group" aria-label="切换比赛半场">
          <button
            v-for="(label, index) in halves"
            :key="label"
            type="button"
            :aria-pressed="half === index"
            @click="half !== index && (selected = index * periodsPerHalf)"
          >
            {{ label }}
          </button>
        </div>
      </div>
      <div class="trend-scroll">
        <div
          class="trend-chart"
          role="group"
          :aria-label="`常规时间各时段${modes[trend.mode]}对比`"
        >
          <button
            v-for="segment in visiblePeriods"
            :key="segment.end"
            type="button"
            class="trend-period"
            :aria-pressed="period.end === segment.end"
            :aria-label="`${segment.label} ${modes[trend.mode]}，主队 ${segment.homeMetrics.value}，客队 ${segment.awayMetrics.value}，累计比分 ${segment.homeScore} 比 ${segment.awayScore}`"
            @click="selected = segment.end / trendPeriodMinutes - 1"
          >
            <span class="trend-side upper" aria-hidden="true">
              <span
                v-if="segment.homeMetrics.value"
                class="trend-bar home"
                :style="{ '--height': `${(segment.homeMetrics.value / trend.maxValue) * 100}%` }"
                ><span>{{ segment.homeMetrics.value }}</span></span
              >
            </span>
            <span class="trend-side lower" aria-hidden="true">
              <span
                v-if="segment.awayMetrics.value"
                class="trend-bar away"
                :style="{ '--height': `${(segment.awayMetrics.value / trend.maxValue) * 100}%` }"
                ><span>{{ segment.awayMetrics.value }}</span></span
              >
            </span>
            <span class="trend-axis">{{ segment.label }}</span>
            <span
              class="trend-score"
              :class="{
                'home-leads': segment.homeScore > segment.awayScore,
                'away-leads': segment.awayScore > segment.homeScore,
              }"
              aria-hidden="true"
              >{{ segment.homeScore }}:{{ segment.awayScore }}</span
            >
          </button>
        </div>
      </div>
      <div class="trend-readout">
        <div class="trend-result" aria-live="polite">
          <div>
            <span class="trend-interval">{{ period.label }}</span
            ><span class="trend-caption">时段结束比分</span>
          </div>
          <strong>{{ period.homeScore }} <i>:</i> {{ period.awayScore }}</strong>
          <span class="trend-lead">{{
            period.homeScore === period.awayScore
              ? '双方战平'
              : `${period.homeScore > period.awayScore ? match.home.name : match.away.name}领先`
          }}</span>
        </div>
        <div class="trend-details">
          <table v-if="trend.mode !== 'goals'" class="trend-breakdown">
            <caption class="sr-only">
              {{
                period.label
              }}
              双方指标
            </caption>
            <thead>
              <tr>
                <th scope="col" class="home-ink">{{ match.home.name }}</th>
                <th scope="col">本段指标</th>
                <th scope="col" class="away-ink">{{ match.away.name }}</th>
              </tr>
            </thead>
            <tbody>
              <tr class="trend-total">
                <td>{{ period.homeMetrics.value }}</td>
                <th scope="row">{{ modes[trend.mode] }}</th>
                <td>{{ period.awayMetrics.value }}</td>
              </tr>
              <tr v-for="metric in metrics" :key="metric.key">
                <td>
                  {{
                    period.homeMetrics[metric.key] === null
                      ? '—'
                      : period.homeMetrics[metric.key] + metric.unit
                  }}
                </td>
                <th scope="row">{{ metric.label }}</th>
                <td>
                  {{
                    period.awayMetrics[metric.key] === null
                      ? '—'
                      : period.awayMetrics[metric.key] + metric.unit
                  }}
                </td>
              </tr>
            </tbody>
          </table>
          <div class="trend-goals">
            <span
              ><b class="home-ink">{{ match.home.name }}</b
              >{{ period.home.join('、') || '无进球' }}</span
            >
            <span
              ><b class="away-ink">{{ match.away.name }}</b
              >{{ period.away.join('、') || '无进球' }}</span
            >
          </div>
        </div>
      </div>
      <p v-if="trend.mode !== 'full'" class="trend-caption trend-note">
        {{
          trend.mode === 'events'
            ? '分段控球率与威胁进攻暂无官方数据。'
            : '分段数据不足，当前展示进球走势。'
        }}
        <template v-if="trend.mode === 'events' && !trend.shotsVerified">
          射门明细未能与全场统计对账，分数仅涵盖已记录事件。
        </template>
      </p>
      <p class="trend-caption trend-source">
        {{ timeline?.source.label }}{{ timeline?.source.state === 'stale' ? ' · 使用缓存' : ''
        }}<template v-if="trend.mode !== 'goals' && statistics?.source.state === 'stale'">
          · 射门对账使用缓存</template
        >。
        <template v-if="trend.mode === 'full'"
          >计分：控球率 ÷ 10＋威胁进攻 × 2＋进球 × 8＋射门＋射正 × 2。</template
        >
        <template v-else-if="trend.mode === 'events'">计分：进球 × 8＋射门＋射正 × 2。</template>
      </p>
    </template>
    <p v-else class="trend-empty" role="status">
      {{ loading ? '正在核对官方进球时间…' : '暂无可与常规时间赛果核对的进球时间，无法绘制走势。' }}
    </p>
  </section>
</template>

<style scoped>
.match-trend {
  --trend-home: #a91030;
  --trend-away: #344c8a;
  --trend-home-light: #df4565;
  --trend-away-light: #617fc9;
  --trend-surface: color-mix(in srgb, var(--md-text) 4%, var(--lg-dialog));
  --trend-line: color-mix(in srgb, var(--md-text) 16%, transparent);
  min-width: 0;
  padding: clamp(15px, 3vw, 28px);
}
:global(html[data-matchday-theme='dark'] .match-trend) {
  --trend-home: #ff9fb4;
  --trend-away: #b8caff;
  --trend-home-light: #ec6386;
  --trend-away-light: #779df7;
}
.trend-heading,
.trend-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}
.trend-heading h3 {
  margin: 0 0 5px;
  font-size: clamp(19px, 3vw, 25px);
  letter-spacing: -0.025em;
}
.trend-caption {
  color: var(--md-muted);
  font-size: 13px;
  line-height: 1.65;
}
.trend-mode,
.trend-interval {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--trend-line);
  border-radius: 999px;
  background: var(--lg-inset);
  color: var(--trend-home);
  padding: 4px 10px;
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}
.trend-toolbar {
  margin: 18px 0 10px;
}
.trend-legend,
.trend-legend span {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.trend-legend {
  gap: 7px 16px;
  font-size: 13px;
  font-weight: 600;
}
.trend-legend i {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
.home,
.home-ink {
  --team-ink: var(--trend-home);
  --team-light: var(--trend-home-light);
}
.away,
.away-ink {
  --team-ink: var(--trend-away);
  --team-light: var(--trend-away-light);
}
.trend-legend i {
  background: var(--team-ink);
}
.home-ink,
.away-ink {
  color: var(--team-ink);
}
.trend-halves {
  display: inline-flex;
  padding: 3px;
  gap: 3px;
  border: 1px solid var(--trend-line);
  border-radius: 11px;
  background: var(--trend-surface);
}
.match-trend .trend-halves button {
  padding: 6px 11px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--md-secondary);
  font-size: 13px;
}
.match-trend .trend-halves button[aria-pressed='true'] {
  color: var(--trend-home);
  background: var(--lg-dialog);
  box-shadow: 0 2px 6px var(--lg-shadow);
  font-weight: 750;
}
.trend-scroll {
  overflow-x: auto;
  border: 1px solid var(--trend-line);
  border-radius: 14px;
  background: var(--trend-surface);
}
.trend-chart {
  display: grid;
  grid-template-columns: repeat(9, minmax(40px, 1fr));
  min-width: 372px;
  padding: 6px;
}
.match-trend .trend-period {
  min-width: 0;
  padding: 17px 0 7px;
  border: 1px solid transparent;
  border-radius: 8px;
  color: var(--md-secondary);
  background: transparent;
  transition:
    background-color 150ms ease,
    border-color 150ms ease;
}
.match-trend .trend-period:hover {
  background: var(--lg-inset);
}
.match-trend .trend-period[aria-pressed='true'] {
  border-color: color-mix(in srgb, var(--trend-home) 40%, transparent);
  background: color-mix(in srgb, var(--trend-home) 10%, transparent);
  color: var(--md-text);
}
.match-trend .trend-period:focus-visible,
.match-trend .trend-halves button:focus-visible {
  outline-offset: -2px;
}
.trend-side {
  display: flex;
  justify-content: center;
  height: clamp(45px, 7vw, 74px);
  background: linear-gradient(
    to bottom,
    transparent calc(50% - 1px),
    var(--trend-line) 50%,
    transparent calc(50% + 1px)
  );
}
.trend-side.upper {
  align-items: flex-end;
  border-bottom: 1px solid var(--md-muted);
}
.trend-bar {
  position: relative;
  width: min(46%, 36px);
  height: var(--height);
  background: linear-gradient(var(--team-light), var(--team-ink));
}
.trend-bar span {
  position: absolute;
  left: 50%;
  translate: -50% 0;
  color: var(--team-ink);
  font-size: 11px;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}
.upper .trend-bar {
  border-radius: 5px 5px 1px 1px;
}
.upper .trend-bar span {
  bottom: calc(100% + 2px);
}
.lower .trend-bar {
  border-radius: 1px 1px 5px 5px;
}
.lower .trend-bar span {
  top: calc(100% + 2px);
}
.trend-axis,
.trend-score {
  display: block;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.trend-axis {
  margin-top: 16px;
  font-size: clamp(10px, 1.1vw, 13px);
}
.trend-score {
  margin-top: 3px;
  color: var(--md-text);
  font-size: 13px;
  font-weight: 700;
}
.trend-score.home-leads {
  color: var(--trend-home);
}
.trend-score.away-leads {
  color: var(--trend-away);
}
.trend-readout {
  display: grid;
  grid-template-columns: minmax(145px, 1fr) minmax(0, 3fr);
  margin-top: 12px;
  border: 1px solid var(--trend-line);
  border-radius: 14px;
  background: var(--trend-surface);
  font-size: 13px;
}
.trend-result {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 8px;
  padding: 14px;
  border-inline-end: 1px solid var(--trend-line);
  text-align: center;
  background: radial-gradient(
    ellipse at top,
    color-mix(in srgb, var(--trend-home) 9%, transparent),
    transparent 75%
  );
}
.trend-result > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 5px 8px;
}
.trend-result strong {
  color: var(--md-text);
  font-size: clamp(25px, 4vw, 39px);
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}
.trend-result strong i {
  color: var(--md-muted);
  font-style: normal;
}
.trend-lead {
  color: var(--md-secondary);
  font-size: 12px;
}
.trend-details {
  min-width: 0;
  padding: 8px 12px;
}
.trend-breakdown {
  width: 100%;
  table-layout: fixed;
  border-collapse: collapse;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.trend-breakdown th,
.trend-breakdown td {
  padding: 6px 4px;
  border-bottom: 1px solid var(--trend-line);
  overflow-wrap: anywhere;
}
.trend-breakdown th:not([scope='col']) {
  color: var(--md-secondary);
  font-weight: 500;
}
.trend-total td {
  font-size: 17px;
  font-weight: 800;
}
.trend-total td:first-child {
  color: var(--trend-home);
}
.trend-total td:last-child {
  color: var(--trend-away);
}
.trend-goals {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 5px 12px;
  padding-block: 8px 3px;
  color: var(--md-secondary);
}
.trend-goals span {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px 7px;
}
.trend-note,
.trend-empty {
  margin-top: 10px;
  padding: 8px 10px;
  border-inline-start: 2px solid var(--trend-line);
  border-radius: 5px;
  background: var(--lg-inset);
  color: var(--md-secondary);
}
.trend-source {
  margin-top: 7px;
}
@media (max-width: 600px) {
  .trend-readout {
    grid-template-columns: minmax(0, 1fr);
  }
  .trend-result {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    padding: 10px;
    border-inline-end: 0;
    border-bottom: 1px solid var(--trend-line);
    text-align: start;
  }
}
@media (prefers-reduced-motion: reduce) {
  .match-trend .trend-period {
    transition: none;
  }
}
@media (forced-colors: active) {
  .trend-period[aria-pressed='true'],
  .trend-halves button[aria-pressed='true'] {
    outline: 2px solid Highlight;
    outline-offset: -2px;
  }
  .trend-bar,
  .trend-legend i {
    border: 1px solid CanvasText;
  }
}
</style>
