<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import type { Match } from '@/data/matches'
import { canLoadMatchLineup, isMatchLineup, type MatchLineup } from '@/data/matchLineup'
import { fetchFootball } from '@/utils/request'
import MatchTeamLineup from './MatchTeamLineup.vue'
import MatchDetailDisclosure from './MatchDetailDisclosure.vue'

const props = defineProps<{ match: Match; now: number }>()
const data = shallowRef<MatchLineup | null>(null)
const loading = shallowRef(false)
const failed = shallowRef(false)
const revision = shallowRef(0)

// 创建时间：2026-12-24；调用记录：GPT-20261224-001
// 用途与逻辑：临近开球、正在比赛或已完赛时，允许加载当场官方阵容。
const eligible = computed(() => canLoadMatchLineup(props.match, props.now))

// 创建时间：2026-12-24；调用记录：GPT-20261224-001
// 用途与逻辑：独立请求所选比赛阵容，切换比赛或状态时取消旧请求并校验响应身份。
watch(
  [eligible, () => props.match.kickoff, () => props.match.status, revision],
  async ([ready, kickoff], [, previousKickoff], onCleanup) => {
    failed.value = false
    loading.value = ready
    if (!ready || kickoff !== previousKickoff) data.value = null
    if (!ready) return

    // 详情部分独立加载，阵容源异常不影响比分、赛况与技术统计。
    const match = props.match
    const controller = new window.AbortController()
    const timer = window.setTimeout(() => controller.abort('timeout'), 14_000)
    let active = true
    onCleanup(() => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
    })
    try {
      const response = await fetchFootball(
        `/api/football/matches/${encodeURIComponent(match.id)}/lineups`,
        {
          cache: 'no-store',
          signal: controller.signal,
        },
      )
      if (!response.ok) throw new Error('官方阵容暂时无法同步')
      const value: unknown = await response.json()
      if (!isMatchLineup(value, match)) throw new Error('阵容与比赛不匹配')
      if (active) data.value = value
    } catch {
      if (active) failed.value = true
    } finally {
      window.clearTimeout(timer)
      if (active) loading.value = false
    }
  },
  { immediate: true },
)
</script>

<template>
  <MatchDetailDisclosure class="detail-facts panel" title="当场阵容" :aria-busy="loading">
    <template
      v-if="eligible && (failed || !data?.home || !data?.away || match.status !== 'finished')"
      #actions
    >
      <button type="button" class="detail-secondary-button" :disabled="loading" @click="revision++">
        {{ loading ? '同步中…' : '更新阵容' }}
      </button>
    </template>
    <p v-if="failed" class="detail-note" role="status">官方阵容暂时无法同步，请稍后重试。</p>
    <div v-if="data?.home || data?.away" class="match-lineup-grid">
      <MatchTeamLineup :team="match.home" :lineup="data?.home" />
      <MatchTeamLineup :team="match.away" :lineup="data?.away" />
    </div>
    <p v-else-if="!failed" class="detail-note" role="status">
      {{
        loading
          ? '正在同步官方首发和替补…'
          : eligible
            ? '本场暂无已公布的官方阵容。'
            : '临近开球时可查看官方发布的首发和替补。'
      }}
    </p>
  </MatchDetailDisclosure>
</template>

<style scoped>
.match-lineup-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  margin-top: 18px;
}
@media (max-width: 890px) {
  .match-lineup-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
