<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Match } from '@/data/matches'
import type { MatchEvents } from '@/data/matchEvents'
import type { MatchStatistics } from '@/data/matchStatistics'
import { buildMatchTrend } from '@/data/matchTrend'

const props = defineProps<{
  match: Match
  timeline?: MatchEvents | null
  statistics?: MatchStatistics | null
  loading: boolean
}>()

const selected = ref(0)
// 创建时间：2026-12-10；调用记录：GPT-20261210-006
// 用途与逻辑：校验赛况与赛果并生成五分钟分段走势，数据不足时返回空值。
const trend = computed(() => buildMatchTrend(props.match, props.timeline, props.statistics))
// 创建时间：2026-12-10；调用记录：GPT-20261210-006
// 用途与逻辑：获取选中的比赛时段，缺少走势时不展示分段详情。
const period = computed(() => trend.value?.periods[selected.value])
// 创建时间：2026-12-10；调用记录：GPT-20261210-006
// 用途与逻辑：计算双方各时段共用的最大值，让所有柱形使用同一比例。
const maximum = computed(() =>
  Math.max(1, ...(trend.value?.periods.flatMap((item) => item.values) ?? [])),
)
// 创建时间：2026-12-10；调用记录：GPT-20261210-006
// 用途与逻辑：比赛切换时重置所选时段，避免沿用上一场的选择。
watch(
  () => props.match.id,
  () => {
    // 不同比赛的时段独立，从第一段开始查看。
    selected.value = 0
  },
)
</script>

<template>
  <section class="match-trend panel" :aria-busy="loading" aria-labelledby="match-trend-title">
    <div class="detail-section-heading">
      <div>
        <span class="detail-eyebrow">MATCH MOMENTUM</span>
        <h3 id="match-trend-title">比赛走势</h3>
      </div>
    </div>
    <p v-if="!trend" class="trend-notice" role="status">
      {{ loading ? '正在同步比赛事件…' : '赛事事件不完整或与赛果不一致，暂无可核实的分时走势。' }}
    </p>
    <template v-else>
      <p class="trend-intro">
        {{
          trend.mode === 'combined'
            ? '综合威胁分：控球率、威胁进攻、进球、射门与射正。'
            : trend.mode === 'events'
              ? '事件威胁分：按进球、射门与射正计算；暂无分时控球率和威胁进攻数据。'
              : '进球走势：射门数据不足或无法与全场统计核对，暂不计算威胁分。'
        }}
        {{ trend.stale ? '当前使用上次成功同步的数据。' : '' }}
      </p>
      <div class="trend-legend">
        <span>{{ match.home.name }}</span
        ><span>{{ match.away.name }}</span>
      </div>
      <div class="trend-scroll" role="region" aria-label="五分钟比赛走势" tabindex="0">
        <div class="trend-chart">
          <button
            v-for="(item, index) in trend.periods"
            :key="item.label"
            type="button"
            class="trend-column"
            :class="{ selected: selected === index }"
            :aria-pressed="selected === index"
            :aria-label="`${item.label}，${match.home.name} ${item.values[0]}，${match.away.name} ${item.values[1]}`"
            @click="selected = index"
          >
            <span class="trend-bar-area"
              ><i class="trend-home" :style="{ height: `${(item.values[0] / maximum) * 100}%` }"></i
            ></span>
            <span class="trend-axis"></span>
            <span class="trend-bar-area away"
              ><i class="trend-away" :style="{ height: `${(item.values[1] / maximum) * 100}%` }"></i
            ></span>
            <span class="trend-tick">{{ (index + 1) * 5 }}′</span>
          </button>
        </div>
      </div>
      <div v-if="period" class="trend-detail" aria-live="polite">
        <strong>{{ period.label }}</strong>
        <span>本时段进球 {{ period.goals[0] }} : {{ period.goals[1] }}</span>
        <span>累计比分 {{ period.score[0] }} : {{ period.score[1] }}</span>
        <span v-if="trend.mode !== 'goals'"
          >威胁分 {{ period.values[0].toFixed(1) }} : {{ period.values[1].toFixed(1) }}</span
        >
      </div>
      <p class="trend-footnote">
        常规时间按五分钟分段；上下半场补时计入各自最后一段，不含加时及点球大战。
      </p>
    </template>
  </section>
</template>

<style scoped>
.match-trend {
  padding: 25px;
}
.trend-intro,
.trend-notice,
.trend-footnote {
  color: var(--md-secondary, #758077);
  font-size: 13px;
  line-height: 1.7;
}
.trend-intro,
.trend-notice {
  margin: 12px 0;
}
.trend-legend {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--md-text, #273e31);
}
.trend-legend span:first-child::before,
.trend-legend span:last-child::before {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  background: var(--md-accent, #438762);
  content: '';
}
.trend-legend span:last-child::before {
  background: #bfa065;
}
.trend-scroll {
  overflow-x: auto;
  margin-top: 12px;
}
.trend-chart {
  display: grid;
  grid-template-columns: repeat(18, minmax(26px, 1fr));
  min-width: 540px;
}
.trend-column {
  display: grid;
  grid-template-rows: 70px 2px 70px auto;
  justify-items: stretch;
  padding: 0 3px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--md-secondary, #758077);
  cursor: pointer;
}
.trend-column:hover,
.trend-column.selected {
  background: var(--md-soft, #f4f7ef);
}
.trend-column:focus-visible {
  outline: 2px solid var(--md-accent, #438762);
  outline-offset: -2px;
}
.trend-bar-area {
  display: flex;
  align-items: end;
  justify-content: center;
}
.trend-bar-area.away {
  align-items: start;
}
.trend-bar-area i {
  display: block;
  width: 70%;
  min-width: 4px;
  border-radius: 3px;
}
.trend-home {
  background: var(--md-accent, #438762);
}
.trend-away {
  background: #bfa065;
}
.trend-axis {
  background: var(--md-border, #e1e8dc);
}
.trend-tick {
  padding: 6px 0;
  font-size: 10px;
}
.trend-detail {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  padding: 12px;
  margin-top: 12px;
  border-radius: 6px;
  background: var(--md-soft, #f4f7ef);
  color: var(--md-text, #273e31);
  font-size: 13px;
}
.trend-footnote {
  margin: 10px 0 0;
}
@media (max-width: 600px) {
  .match-trend {
    padding: 20px 16px;
  }
}
</style>
