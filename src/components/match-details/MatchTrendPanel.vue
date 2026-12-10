<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Match } from '@/data/matches'
import type { MatchEvents } from '@/data/matchEvents'
import type { MatchStatistics } from '@/data/matchStatistics'
import { buildMatchTrend } from '@/data/matchTrend'

const props = defineProps<{
  match: Match
  timeline?: MatchEvents
  statistics?: MatchStatistics
  loading: boolean
}>()

const selected = ref(0)
// 创建时间：2026-12-10；调用记录：GPT-20261210-005
// 用途与逻辑：根据比赛、事件和统计数据计算可核对的五分钟走势。
const trend = computed(() => buildMatchTrend(props.match, props.timeline, props.statistics))
// 创建时间：2026-12-10；调用记录：GPT-20261210-005
// 用途与逻辑：读取当前选中时段，没有可用走势时返回空值。
const period = computed(() => trend.value?.periods[selected.value])
// 创建时间：2026-12-10；调用记录：GPT-20261210-005
// 用途与逻辑：计算所有时段共用的最大值，避免不同柱形使用不同尺度。
const maximum = computed(() =>
  Math.max(1, ...(trend.value?.periods.flatMap((item) => item.score) ?? [])),
)
</script>

<template>
  <section class="trend-panel panel" :aria-busy="loading" aria-labelledby="trend-title">
    <div class="detail-section-heading">
      <div>
        <span class="detail-eyebrow">MATCH MOMENTUM</span>
        <h3 id="trend-title">比赛走势</h3>
      </div>
      <span v-if="trend" class="trend-mode">{{ trend.mode }}</span>
    </div>
    <p v-if="!trend" class="trend-note" role="status">
      {{ loading ? '正在同步比赛事件…' : '比赛事件不完整或与赛果不一致，暂无法展示走势。' }}
    </p>
    <template v-else>
      <p class="trend-note">每五分钟一段 · {{ match.home.name }} / {{ match.away.name }}</p>
      <div class="trend-scroll">
        <div class="trend-chart">
          <button
            v-for="(item, index) in trend.periods"
            :key="item.label"
            type="button"
            class="trend-column"
            :class="{ selected: selected === index }"
            :aria-pressed="selected === index"
            :aria-label="`${item.label}，${match.home.name} ${item.score[0]}，${match.away.name} ${item.score[1]}`"
            @click="selected = index"
          >
            <span
              class="trend-bar home"
              :style="{ height: `${(item.score[0] / maximum) * 48}px` }"
            ></span>
            <span class="trend-axis"></span>
            <span
              class="trend-bar away"
              :style="{ height: `${(item.score[1] / maximum) * 48}px` }"
            ></span>
            <small>{{ item.label }}</small>
          </button>
        </div>
      </div>
      <p v-if="period" class="trend-detail" aria-live="polite">
        {{ period.label }} · {{ match.home.name }}
        {{ period.score[0].toFixed(1).replace(/\.0$/, '') }} ：
        {{ period.score[1].toFixed(1).replace(/\.0$/, '') }} {{ match.away.name }} · 进球
        {{ period.goals[0] }} : {{ period.goals[1] }}
      </p>
      <p class="trend-note">
        {{
          trend.mode === '进球走势'
            ? '射门事件未能与全场统计核对，仅展示进球。'
            : '进球、射门与射正按事件计分；分时段控球率及威胁进攻缺失时不作推算。'
        }}
        补时归入对应半场末段，不含加时及点球大战。
      </p>
    </template>
  </section>
</template>

<style scoped>
.trend-panel {
  margin-top: 22px;
  padding: 26px;
}
.trend-mode {
  color: var(--md-secondary, #758077);
  font-size: 13px;
}
.trend-note {
  margin: 12px 0;
  color: var(--md-secondary, #758077);
  font-size: 13px;
  line-height: 1.6;
}
.trend-scroll {
  overflow-x: auto;
}
.trend-chart {
  display: grid;
  grid-template-columns: repeat(18, minmax(44px, 1fr));
  min-width: 792px;
}
.trend-column {
  display: grid;
  height: 140px;
  grid-template-rows: 48px 1px 48px 24px;
  align-content: end;
  justify-items: center;
  border: 0;
  background: transparent;
  color: var(--md-secondary, #758077);
  cursor: pointer;
}
.trend-column.selected {
  background: var(--md-soft, #f4f7ef);
}
.trend-column:focus-visible {
  outline: 2px solid #c53b42;
  outline-offset: -2px;
}
.trend-bar {
  display: block;
  width: 12px;
  flex-shrink: 0;
  border-radius: 3px;
}
.trend-bar.home {
  align-self: end;
  background: #c83b42;
}
.trend-bar.away {
  align-self: start;
  background: #738a9a;
}
.trend-axis {
  width: 100%;
  height: 1px;
  flex-shrink: 0;
  background: var(--md-border, #e1e8dc);
}
.trend-column small {
  margin-top: 6px;
  font-size: 10px;
  white-space: nowrap;
}
.trend-detail {
  color: var(--md-text, #315f49);
  font-size: 14px;
  font-weight: 600;
}
</style>
