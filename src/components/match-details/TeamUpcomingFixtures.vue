<script setup lang="ts">
import { leagueName, timeLabel, type Match, type Team } from '@/data/matches'
import { historyDate } from '@/data/matchDetails'
import TeamBadge from '@/components/matchday/TeamBadge.vue'
import MatchDetailDisclosure from './MatchDetailDisclosure.vue'

defineProps<{ team: Team; matches: Match[] }>()
</script>

<template>
  <MatchDetailDisclosure class="detail-form panel" title="未来三场赛程" :eyebrow="team.name">
    <template #leading><TeamBadge :team="team" :size="32" aria-hidden="true" /></template>
    <template v-if="matches.length" #meta><span class="detail-count">北京时间</span></template>
    <ol v-if="matches.length" class="detail-history-list detail-upcoming-list">
      <li v-for="match in matches" :key="match.id">
        <div class="history-row-meta">
          <time :datetime="match.kickoff">
            {{ historyDate(match.kickoff) }} {{ timeLabel(match.kickoff) }}
          </time>
          <span>{{ leagueName(match.league) }}</span>
        </div>
        <div class="history-row-teams">
          <div>
            <TeamBadge :team="match.home" :size="24" aria-hidden="true" />
            <span>{{ match.home.name }}</span>
          </div>
          <span class="detail-upcoming-vs" aria-label="对阵">VS</span>
          <div>
            <TeamBadge :team="match.away" :size="24" aria-hidden="true" />
            <span>{{ match.away.name }}</span>
          </div>
        </div>
      </li>
    </ol>
    <p v-else class="detail-note">当前赛程中暂无已确认开球时间的后续比赛。</p>
  </MatchDetailDisclosure>
</template>
