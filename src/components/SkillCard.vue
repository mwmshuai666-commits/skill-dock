<script setup lang="ts">
import { Bookmark, Download, Flame, Star } from '@lucide/vue'
import { computed } from 'vue'
import GlassGlyph from './GlassGlyph.vue'
import { skillCategories, type SkillCategory } from '../categories'
import { formatCount, metricName, sources, type Metric, type Skill } from '../types'

const props = defineProps<{ skill: Skill; category: SkillCategory; metric?: Metric; index: number; rank?: number;
  favorite: boolean; savingFavorite: boolean; quickInstalling: boolean; quickTargetName: string }>()
const emit = defineEmits<{ open: [skill: Skill]; favorite: [enabled: boolean]; quickInstall: [] }>()
const point = computed(() => props.metric ?? props.skill.metrics[0])
const metricIcon = computed(() => point.value?.key === 'stars' ? Star : point.value?.key === 'downloads' ? Download : Flame)
const source = computed(() => props.skill.sources[0])
function light(event: PointerEvent) {
  const element = event.currentTarget as HTMLElement
  const rect = element.getBoundingClientRect()
  element.style.setProperty('--mouse-x', (event.clientX - rect.left) + 'px')
  element.style.setProperty('--mouse-y', (event.clientY - rect.top) + 'px')
}
</script>

<template>
  <article class="skill-card-slot">
    <button type="button" class="skill-card glass-panel"
      :style="{ '--enter': Math.min(index, 8) * 26 + 'ms' }" @pointermove="light" @click="emit('open', skill)">
      <span class="skill-card__head">
        <GlassGlyph :icon="skill.kind === 'plugin' ? 'plugin' : skill.icon" :tone="skill.tone" />
        <span class="skill-card__identity">
          <strong :title="skill.title">{{ skill.title }}</strong>
          <span>{{ skill.publisher }}</span>
        </span>
      </span>
      <span class="skill-card__description">{{ skill.description || (skill.kind === 'repository' ? '打开仓库查看包含的技能。' : '打开详情查看技能说明与文件。') }}</span>
      <span class="skill-card__foot">
        <span v-if="source" class="source-badge" :data-source="source">{{ sources[source].label }}</span>
        <span v-if="rank" class="card-rank" :aria-label="'第 ' + rank + ' 名'">#{{ rank }}</span>
        <span v-if="category !== 'other'" class="category-label" :style="{ '--category-color': skillCategories[category].color }">
          {{ skillCategories[category].label }}
        </span>
        <span v-if="skill.kind !== 'skill'" class="card-kind">{{ skill.kind === 'plugin' ? '插件' : '仓库' }}</span>
        <span v-if="point" class="skill-card__metric" :title="sources[point.source].label + ' · ' + point.value.toLocaleString('zh-CN') + ' ' + metricName(point)">
          <component :is="metricIcon" :size="14" :stroke-width="1.7" />
          <b>{{ formatCount(point.value) }}</b> {{ metricName(point) }}
        </span>
        <span v-else-if="skill.version" class="skill-card__metric">{{ skill.version }}</span>
      </span>
    </button>
    <button v-if="skill.kind === 'skill' && skill.agents.length" class="icon-btn quick-install-skill" type="button"
      :aria-label="'下载并安装 ' + skill.title" :title="quickTargetName ? '下载并安装 · 默认 ' + quickTargetName : '下载并安装'"
      :disabled="quickInstalling" @click="emit('quickInstall')">
      <span v-if="quickInstalling" class="spinner" aria-hidden="true"></span><Download v-else :size="16" aria-hidden="true" />
    </button>
    <button class="icon-btn favorite-skill" type="button" :aria-label="'收藏 ' + skill.title"
      :title="favorite ? '取消收藏' : '收藏技能'" :aria-pressed="favorite" :disabled="savingFavorite"
      @click="emit('favorite', !favorite)"><Bookmark :size="16" aria-hidden="true" /></button>
  </article>
</template>
