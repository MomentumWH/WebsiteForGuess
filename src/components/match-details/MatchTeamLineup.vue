<script setup lang="ts">
import { computed } from 'vue'
import type { Team } from '@/data/matches'
import type { TeamMatchLineup } from '@/data/matchLineup'
import TeamBadge from '@/components/matchday/TeamBadge.vue'

const props = defineProps<{ team: Team; lineup?: TeamMatchLineup | null }>()

// 创建时间：2026-12-24；调用记录：GPT-20261224-001
// 用途与逻辑：按官方每排人数切分首发，从前锋到门将绘制阵型，并生成后卫到前锋的阵型名称。
const formation = computed(() => {
  const lineup = props.lineup
  if (!lineup?.rows) return null
  let start = 0
  const rows = lineup.rows.map((count) => {
    const players = lineup.starters.slice(start, start + count)
    start += count
    return players
  })
  return { label: lineup.rows.slice(1).join('-'), rows: rows.reverse() }
})
</script>

<template>
  <section class="team-lineup" :aria-label="`${team.name}阵容`">
    <div class="team-lineup-heading">
      <TeamBadge :team="team" :size="32" aria-hidden="true" />
      <h3>{{ team.name }}</h3>
      <span v-if="formation" class="detail-count">{{ formation.label }}</span>
    </div>
    <template v-if="lineup">
      <div
        v-if="formation"
        class="lineup-pitch"
        role="group"
        :aria-label="`首发阵型 ${formation.label}，前锋在上、门将在下`"
      >
        <div class="pitch-markings" aria-hidden="true"><span></span></div>
        <ul v-for="players in formation.rows" :key="players[0]?.id" class="pitch-line">
          <li v-for="p in players" :key="p.id" :title="p.name">
            <span class="pitch-number"
              ><span class="sr-only">球衣号码 </span>{{ p.number ?? '—' }}</span
            >
            <span class="pitch-name">
              <span aria-hidden="true">{{ p.shortName }}</span
              ><span class="sr-only">{{ p.name }}</span>
            </span>
            <span v-if="p.captain" class="pitch-captain" aria-label="队长">C</span>
          </li>
        </ul>
      </div>
      <template v-else>
        <h4>首发名单</h4>
        <p class="detail-note">
          {{ lineup.starters.length ? '官方暂未提供完整站位。' : '官方暂未提供首发名单。' }}
        </p>
        <ul v-if="lineup.starters.length" class="lineup-roster">
          <li v-for="p in lineup.starters" :key="p.id">
            <b>{{ p.number ?? '—' }}</b
            ><span>{{ p.name }}</span>
          </li>
        </ul>
      </template>
      <h4>
        替补席 <span v-if="lineup.bench?.length">{{ lineup.bench.length }} 人</span>
      </h4>
      <ul v-if="lineup.bench?.length" class="lineup-roster">
        <li v-for="p in lineup.bench" :key="p.id">
          <b>{{ p.number ?? '—' }}</b
          ><span>{{ p.name }}</span>
        </li>
      </ul>
      <p v-else class="detail-note">官方暂未列出替补球员。</p>
    </template>
    <p v-else class="detail-note">暂无该队的官方阵容。</p>
  </section>
</template>

<style scoped>
.team-lineup {
  min-width: 0;
}
.team-lineup-heading {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.team-lineup-heading h3 {
  font-size: 17px;
  overflow-wrap: anywhere;
}
.team-lineup-heading .detail-count {
  margin-inline-start: auto;
  font-variant-numeric: tabular-nums;
}
.lineup-pitch {
  isolation: isolate;
  position: relative;
  display: grid;
  align-content: space-evenly;
  min-height: 330px;
  padding: 16px 10px;
  gap: 10px;
  border: 1px solid #bcd7c254;
  border-radius: 14px;
  background: repeating-linear-gradient(0deg, #ffffff06 0 12.5%, transparent 12.5% 25%), #184535;
  color: #fff;
}
.pitch-markings {
  position: absolute;
  inset: 9px;
  z-index: -1;
  border: 1px solid #e4f1e85c;
  border-radius: 6px;
  pointer-events: none;
}
.pitch-markings::before,
.pitch-markings::after {
  content: '';
  position: absolute;
  inset-inline: 30%;
  height: 11%;
  border: 1px solid #e4f1e85c;
}
.pitch-markings::before {
  top: -1px;
}
.pitch-markings::after {
  bottom: -1px;
}
.pitch-markings span {
  position: absolute;
  top: 50%;
  width: 100%;
  border-top: 1px solid #e4f1e85c;
}
.pitch-markings span::before {
  content: '';
  position: absolute;
  width: 16%;
  aspect-ratio: 1;
  border: 1px solid #e4f1e85c;
  border-radius: 50%;
  left: 50%;
  translate: -50% -50%;
}
.pitch-line {
  display: flex;
  justify-content: space-evenly;
  gap: 4px;
  list-style: none;
  padding: 0;
  margin: 0;
}
.pitch-line li {
  display: grid;
  justify-items: center;
  align-content: start;
  position: relative;
  width: min(100%, 108px);
  min-width: 0;
  text-align: center;
}
.pitch-number {
  display: grid;
  place-items: center;
  min-width: 30px;
  height: 30px;
  padding: 0 5px;
  border-radius: 50%;
  background: #f5faf5;
  color: #16382a;
  font-size: 13px;
  font-weight: 800;
}
.pitch-name {
  margin-top: 3px;
  padding: 2px 4px;
  max-width: 100%;
  border-radius: 4px;
  background: #0e3629;
  font-size: 13px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.pitch-captain {
  position: absolute;
  top: 0;
  margin-left: 34px;
  border-radius: 50%;
  padding: 1px 4px;
  background: #f8df90;
  color: #40330c;
  font-size: 10px;
  font-weight: 800;
}
h4 {
  margin: 14px 0 8px;
  font-size: 15px;
}
h4 span {
  margin-left: 6px;
  color: var(--md-secondary, #67555b);
  font-size: 12px;
  font-weight: 500;
}
.lineup-roster {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 10px;
  padding: 0;
  margin: 0;
  list-style: none;
}
.lineup-roster li {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 5px 6px;
  background: var(--md-soft, #f4eeef);
  border-radius: 6px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.lineup-roster b {
  min-width: 2ch;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}
</style>
