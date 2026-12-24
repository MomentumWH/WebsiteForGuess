<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from 'vue'
import { isMatchOdds, oddsMarkets, type MatchOdds } from '@/data/matchOdds'
import { dateLabel, timeLabel } from '@/data/matches'
import { fetchFootball } from '@/utils/request'

const props = defineProps<{ matchId: string; kickoff: string }>()
const panel = useTemplateRef('panel')
const expanded = shallowRef(false)
const data = shallowRef<MatchOdds | null>(null)
const priceFormat = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 3,
})
const marketLabels = {
  h2h: { title: '胜平负', outcomes: ['主胜', '平局', '客胜'] },
  spreads: { title: '让球', outcomes: ['主队', '客队'] },
  totals: { title: '总进球大小', outcomes: ['大', '小'] },
}
const messages = {
  unconfigured: '尚未配置盘口数据源。',
  unavailable: '盘口数据暂时无法读取。',
  empty: '本场暂无可用的赛前盘口。',
}

// 创建时间：2026-12-23；调用记录：GPT-20261223-004
// 用途与逻辑：按胜平负、让球和大小球排列报价，保留供应商缺失的市场。
const markets = computed(() => {
  const value = data.value
  if (value?.status !== 'available') return []
  return oddsMarkets.map((market) => ({
    ...marketLabels[market],
    market,
    quote: value.quotes.find((quote) => quote.market === market),
  }))
})

// 创建时间：2026-12-23；调用记录：GPT-20261223-004
// 用途与逻辑：展开后读取当前编号的盘口，折叠、关窗或开球时间变化时取消旧请求。
watch([expanded, () => props.matchId, () => props.kickoff], async ([open, id], _, onCleanup) => {
  data.value = null
  if (!open) return
  if (!/^(pl|ucl)-\d+$/.test(id)) {
    data.value = { status: 'empty' }
    return
  }

  // 限时查询独立于预测表单，等待数据期间可以按原流程提交比分。
  const controller = new window.AbortController()
  const timeout = window.AbortSignal.timeout(8500)
  onCleanup(() => controller.abort())
  try {
    const response = await fetchFootball(`/api/football/matches/${encodeURIComponent(id)}/odds`, {
      cache: 'no-store',
      signal: window.AbortSignal.any([controller.signal, timeout]),
    })
    const value: unknown = await response.json()
    if (!controller.signal.aborted) {
      data.value =
        (response.ok || response.status === 404) && isMatchOdds(value)
          ? value
          : { status: response.status === 404 ? 'empty' : 'unavailable' }
    }
  } catch {
    if (!controller.signal.aborted) data.value = { status: 'unavailable' }
  }
})
</script>

<template>
  <details ref="panel" class="match-odds-panel" @toggle="expanded = panel?.open ?? false">
    <summary>赛前盘口参考</summary>
    <div v-if="data?.status === 'available'" class="odds-content">
      <p class="odds-caption">{{ data.bookmaker }} · The Odds API · 十进制赔率</p>
      <div v-for="market in markets" :key="market.market" class="odds-market">
        <div class="odds-heading">
          <strong>{{ market.title }}</strong>
          <time v-if="market.quote" :datetime="market.quote.updatedAt">
            {{ dateLabel(market.quote.updatedAt) }} {{ timeLabel(market.quote.updatedAt) }} 北京时间
          </time>
        </div>
        <dl v-if="market.quote" class="odds-values">
          <div v-for="(outcome, index) in market.quote.outcomes" :key="market.outcomes[index]">
            <dt>
              {{ market.outcomes[index] }}
              <template v-if="outcome.line !== undefined">
                {{ market.market === 'spreads' && outcome.line > 0 ? '+' : '' }}{{ outcome.line }}
              </template>
            </dt>
            <dd>{{ priceFormat.format(outcome.price) }}</dd>
          </div>
        </dl>
        <p v-else class="odds-caption">暂无报价</p>
      </div>
    </div>
    <p v-else-if="expanded" class="odds-status" role="status">
      {{ data ? messages[data.status] : '正在读取盘口…' }}
    </p>
  </details>
</template>

<style scoped>
.match-odds-panel {
  margin: 0 0 22px;
  border: 1px solid var(--md-border, #ded7d8);
  border-radius: 12px;
  background: var(--md-soft, #f7f1f2);
}
.match-odds-panel summary {
  padding: 12px 14px;
  min-height: 44px;
  border-radius: 12px;
  cursor: pointer;
  font-size: 14px;
  font-weight: 700;
}
.match-odds-panel summary:focus-visible {
  outline: 2px solid var(--md-accent, #a31b37);
  outline-offset: 2px;
}
.odds-content,
.odds-status {
  padding: 0 14px 14px;
}
.odds-caption,
.odds-status,
.odds-heading time {
  color: var(--md-secondary, #685158);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.odds-market {
  border-top: 1px solid var(--md-border, #ded7d8);
  margin-top: 10px;
  padding-top: 10px;
}
.odds-heading {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 10px;
  font-size: 13px;
}
.odds-values {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 6px;
  margin: 7px 0 0;
}
.odds-values > div {
  padding: 6px;
  text-align: center;
  border-radius: 7px;
  background: var(--md-surface, #fff);
}
.odds-values dt {
  color: var(--md-secondary, #685158);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.odds-values dd {
  margin: 2px 0 0;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
</style>
