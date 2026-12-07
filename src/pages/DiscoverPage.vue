<script setup lang="ts">
import { ArrowDown, ArrowRight, ArrowUpRight, Bookmark, Clock3, Compass, ListFilter, Search, SlidersHorizontal, TrendingUp } from '@lucide/vue'
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue'
import { request } from '../api'
import ActionButton from '../components/ActionButton.vue'
import CategoryBar from '../components/CategoryBar.vue'
import GlassGlyph from '../components/GlassGlyph.vue'
import SkillCard from '../components/SkillCard.vue'
import GlassSurface from '../components/vendor/GlassSurface.vue'
import { categoryFor, type CategoryFilter } from '../categories'
import { agentIds, agentNames, errorMessage, sourceIds, sources, type Agent, type Metric, type Skill, type Source, type SourceStatus } from '../types'

const props = defineProps<{ initialItems: Skill[]; favorites: Skill[]; recentlyViewed: Skill[]; savingFavorite: boolean;
  gitRevision: number; browseGit: number }>()
const emit = defineEmits<{ open: [skill: Skill]; import: []; statuses: [statuses: SourceStatus[]]; manageGit: [];
  favorite: [skill: Skill, enabled: boolean] }>()
const views = [
  { id: 'explore', label: '全部技能', icon: Compass },
  { id: 'trending', label: '热度榜', icon: TrendingUp },
  { id: 'favorites', label: '收藏', icon: Bookmark },
  { id: 'recent', label: '最近查看', icon: Clock3 },
] as const
const view = ref<(typeof views)[number]['id']>('explore')
const input = ref<HTMLInputElement>()
const draft = ref('')
const query = ref('')
const source = ref<Source | 'all'>('all')
const agent = ref<Agent | 'all'>('all')
const category = ref<CategoryFilter>('all')
const sort = ref<'recommended' | 'name'>('recommended')
const personalQuery = ref('')
const ranking = ref('clawhub:downloads')
const items = ref<Skill[]>([])
const statuses = ref<SourceStatus[]>([])
const error = ref('')
const loading = ref(false)
const direct = ref(false)
const limit = ref(9)
let sequence = 0
let active = false
let usedOnline = false
let observedGitRevision = props.gitRevision
let observedBrowseGit = 0

const ranks = [
  ['clawhub:downloads', 'ClawHub 下载量'],
  ['clawhub:installs', 'ClawHub 安装量'],
  ['clawhub:stars', 'ClawHub Star'],
  ['skills-sh:installs', 'skills.sh 安装量'],
  ['claude-market:installs', 'Claude 插件安装量'],
  ['github:stars', 'GitHub 仓库 Star'],
  ['git-connected:installs', 'Git 技能本机安装量'],
] as const
const sourceFilter = computed(() => view.value === 'trending' ? ranking.value.split(':')[0] as Source : source.value)
const personalView = computed(() => view.value === 'favorites' || view.value === 'recent')
const viewItems = computed(() => view.value === 'favorites' ? props.favorites : view.value === 'recent' ? props.recentlyViewed : items.value)
const favoriteIds = computed(() => new Set(props.favorites.map(skill => skill.id)))
const visibleLoading = computed(() => !personalView.value && loading.value)
const filtered = computed(() => {
  const terms = personalView.value ? personalQuery.value.trim().toLowerCase().split(/\s+/) : []
  return viewItems.value.map(skill => ({ skill, category: categoryFor(skill), metric: undefined })).filter(({ skill, category: id }) =>
    (category.value === 'all' || category.value === id)
    && (agent.value === 'all' || (skill.kind !== 'repository' && skill.agents.includes(agent.value)))
    && terms.every(term => (skill.title + ' ' + skill.description + ' ' + skill.publisher).toLowerCase().includes(term)))
})
const rows = computed(() => {
  if (view.value !== 'trending') return sort.value === 'name'
    ? [...filtered.value].sort((a, b) => a.skill.title.localeCompare(b.skill.title, 'zh-CN'))
    : filtered.value
  const rows: { skill: Skill; category: ReturnType<typeof categoryFor>; metric: Metric }[] = []
  const seenRepos = new Set<string>()
  const repoRows = [...filtered.value].sort((a, b) => Number(b.skill.kind === 'repository') - Number(a.skill.kind === 'repository'))
  for (const { skill, category } of repoRows) {
    const metric = skill.metrics.find(value => value.source + ':' + value.key === ranking.value)
    if (!metric) continue
    if (metric.scope === 'repository') {
      const repo = /^https:\/\/github\.com\/([^/]+\/[^/]+)/.exec(skill.url)?.[1]?.toLowerCase()
      if (repo && seenRepos.has(repo)) continue
      if (repo) seenRepos.add(repo)
    }
    rows.push({ skill, category, metric })
  }
  return rows.sort((a, b) => b.metric.value - a.metric.value)
})
const incomplete = computed(() => personalView.value ? [] : statuses.value.filter(status => status.state !== 'online'))
const gitView = computed(() => !personalView.value && sourceFilter.value === 'git-connected')

async function refresh(force = false) {
  const id = ++sequence
  observedGitRevision = props.gitRevision
  loading.value = true
  error.value = ''
  limit.value = 9
  try {
    const result = await request('search', { query: query.value, source: sourceFilter.value, force })
    if (id !== sequence) return
    usedOnline = true
    items.value = result.items
    statuses.value = result.statuses
    direct.value = !!result.direct
    if (direct.value && !personalView.value) { category.value = 'all'; agent.value = 'all' }
    emit('statuses', result.statuses)
  } catch (cause) {
    if (id !== sequence) return
    error.value = errorMessage(cause)
    if (query.value) items.value = []
  } finally {
    if (id === sequence) loading.value = false
  }
}

function submit() {
  query.value = draft.value.trim()
  if (view.value !== 'explore') { view.value = 'explore'; source.value = 'all' }
  void refresh()
}
function switchView(value: typeof view.value) {
  if (view.value === value) return
  view.value = value
  limit.value = 9
  if (personalView.value) { personalQuery.value = ''; return }
  if (value === 'trending') { query.value = ''; draft.value = '' }
  void refresh()
}
function switchSource(value: Source | 'all') {
  if (source.value === value && !direct.value) return
  source.value = value
  if (direct.value) { query.value = ''; draft.value = '' }
  void refresh()
}
function reset() {
  agent.value = 'all'; category.value = 'all'; limit.value = 9
  if (personalView.value) { personalQuery.value = ''; return }
  query.value = ''; draft.value = ''; source.value = 'all'
  void refresh()
}
function shortcut(event: KeyboardEvent) {
  if (active && !document.querySelector('dialog[open]') && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    input.value?.focus()
    input.value?.select()
  }
}

function syncGitView() {
  if (!active) return false
  if (observedBrowseGit !== props.browseGit) {
    observedBrowseGit = props.browseGit
    source.value = 'git-connected'
    view.value = 'explore'
    query.value = ''; draft.value = ''; agent.value = 'all'; category.value = 'all'
    void refresh()
    return true
  }
  if (!personalView.value && observedGitRevision !== props.gitRevision && ['all', 'git-connected'].includes(sourceFilter.value)) {
    void refresh()
    return true
  }
  return false
}

watch(() => props.initialItems, seed => {
  if (!usedOnline && view.value === 'explore' && !query.value && source.value === 'all') items.value = seed
}, { immediate: true })
watch(ranking, () => { void refresh() })
watch([category, agent, sort, personalQuery], () => { limit.value = 9 })
watch(() => [props.gitRevision, props.browseGit], syncGitView)
onMounted(() => {
  active = true
  window.addEventListener('keydown', shortcut)
  if (!syncGitView()) void refresh()
})
onActivated(() => { active = true; syncGitView() })
onDeactivated(() => { active = false })
onUnmounted(() => window.removeEventListener('keydown', shortcut))
</script>

<template>
  <section class="discovery" aria-labelledby="discover-heading">
    <GlassSurface class-name="discovery-surface" width="100%" height="auto" :border-radius="30"
      :distortion-scale="-31" :saturation="1.15" :background-opacity=".12" :red-offset="1" :green-offset="4" :blue-offset="7">
      <div class="discovery-hero">
        <div class="hero-copy">
          <h1 id="discover-heading">发现技能<span class="headline-period">.</span></h1>
          <p>搜索各平台的技能，安装到你的智能体。</p>
          <form class="search-shell" role="search" @submit.prevent="submit">
            <Search :size="19" :stroke-width="1.8" class="search-icon" aria-hidden="true" />
            <input ref="input" v-model="draft" aria-label="搜索技能或粘贴来源链接" placeholder="搜索技能、作者，或粘贴链接" maxlength="200" />
            <kbd title="聚焦搜索">Ctrl K</kbd>
            <button type="submit" class="search-submit" aria-label="搜索"><ArrowRight :size="19" :stroke-width="2.1" /></button>
          </form>
        </div>
        <div class="hero-glass" aria-hidden="true">
          <div class="hero-halo"></div>
          <div class="hero-orbit"></div>
          <span class="hero-dot hero-dot--one"></span><span class="hero-dot hero-dot--two"></span>
          <div class="hero-tile hero-tile--back"></div>
          <div class="hero-tile hero-tile--middle"></div>
          <div class="hero-tile hero-tile--front">
            <svg viewBox="0 0 72 72" width="66" height="66" fill="none">
              <path d="m36 12 24 13.5L36 39 12 25.5 36 12Z" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
              <path d="m12 36.5 24 13.5 24-13.5M12 47.5 36 61l24-13.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </div>
        </div>
      </div>
    </GlassSurface>

    <div class="catalog-actions">
      <div class="segmented catalog-segments" :style="{ '--view-index': views.findIndex(row => row.id === view) }" role="group" aria-label="发现视图">
        <span class="segment-glider" aria-hidden="true"></span>
        <button v-for="entry in views" :key="entry.id" type="button" :aria-pressed="view === entry.id" @click="switchView(entry.id)">
          <component :is="entry.icon" :size="17" aria-hidden="true" />{{ entry.label }}
        </button>
      </div>
      <ActionButton mode="primary" @click="emit('import')"><GlassGlyph icon="add" size="sm" />导入技能</ActionButton>
    </div>

    <div class="category-toolbar">
      <CategoryBar v-model="category" />
      <label v-if="view !== 'trending'" class="field-select catalog-sort"><ListFilter :size="16" aria-hidden="true" />
        <select v-model="sort" aria-label="技能排序">
          <option value="recommended">{{ view === 'favorites' ? '最近收藏' : view === 'recent' ? '最近查看' : '推荐排序' }}</option>
          <option value="name">按名称</option>
        </select>
      </label>
    </div>

    <div class="catalog-filters">
      <div v-if="view === 'explore'" class="source-filters" aria-label="来源筛选">
        <button type="button" :aria-pressed="source === 'all'" @click="switchSource('all')">全部来源</button>
        <button v-for="id in sourceIds" :key="id" type="button" :aria-pressed="source === id" @click="switchSource(id)">
          <span class="source-dot" :data-source="id"></span>{{ sources[id].label }}
        </button>
      </div>
      <label v-else-if="view === 'trending'" class="field-select">
        <TrendingUp :size="15" aria-hidden="true" />
        <select v-model="ranking" aria-label="热度指标"><option v-for="[id, label] in ranks" :key="id" :value="id">{{ label }}</option></select>
      </label>
      <label v-else class="inline-search"><Search :size="16" aria-hidden="true" />
        <input v-model="personalQuery" type="search" :aria-label="view === 'favorites' ? '筛选收藏' : '筛选最近查看'"
          :placeholder="view === 'favorites' ? '筛选收藏' : '筛选最近查看'" />
      </label>
      <label class="field-select compat-filter">
        <SlidersHorizontal :size="15" aria-hidden="true" />
        <select v-model="agent" aria-label="兼容智能体">
          <option value="all">全部智能体</option><option v-for="id in agentIds" :key="id" :value="id">{{ agentNames[id] }}</option>
        </select>
      </label>
    </div>

    <div class="catalog-status">
      <span v-if="visibleLoading" class="status-line"><span class="spinner" aria-hidden="true"></span>正在查询{{ items.length ? ' · 已显示可用结果' : '' }}</span>
      <span v-else class="status-line" aria-live="polite">
        <span class="status-dot" :data-warn="Boolean(incomplete.length)"></span>
        {{ view === 'favorites' ? '我的收藏' : view === 'recent' ? '最近查看' : direct ? '链接结果'
          : view === 'trending' ? (gitView ? '按本机成功安装次数排名' : '当前结果排行') : (query ? '搜索结果' : '技能目录') }}
        <template v-if="rows.length"> · {{ rows.length }} 项</template>
      </span>
      <details v-if="incomplete.length" class="source-note">
        <summary>来源状态</summary>
        <p v-for="status in incomplete" :key="status.source" :title="status.error">
          {{ sources[status.source].label }} · {{ status.state === 'cached' ? '已使用缓存' : '暂不可用' }}
        </p>
        <button class="text-action" type="button" @click="refresh(true)">重新查询</button>
      </details>
      <button v-if="gitView" type="button" class="text-action" @click="emit('manageGit')">管理 Git 仓库</button>
    </div>

    <p v-if="error && !personalView" class="notice notice--error" role="alert">{{ error }}</p>
    <div v-if="rows.length" class="skill-grid" :aria-busy="visibleLoading" :key="view + sourceFilter + query">
      <SkillCard v-for="(row, index) in rows.slice(0, limit)" :key="row.skill.id" :skill="row.skill" :category="row.category"
        :metric="row.metric" :index="index" :rank="view === 'trending' ? index + 1 : undefined"
        :favorite="favoriteIds.has(row.skill.id)" :saving-favorite="savingFavorite"
        @open="emit('open', $event)" @favorite="emit('favorite', row.skill, $event)" />
    </div>
    <div v-else-if="visibleLoading" class="skill-grid" aria-hidden="true">
      <div v-for="index in 6" :key="index" class="placeholder-card glass-panel"><span></span><i></i><i></i></div>
    </div>
    <div v-else-if="personalView && !viewItems.length" class="empty glass-panel">
      <component :is="view === 'favorites' ? Bookmark : Clock3" :size="26" aria-hidden="true" />
      <h2>{{ view === 'favorites' ? '还没有收藏的技能' : '还没有查看过技能' }}</h2>
      <p>{{ view === 'favorites' ? '点击卡片右上角的书签，便可在这里找回技能。' : '打开过的技能详情会出现在这里。' }}</p>
      <ActionButton @click="switchView('explore')">浏览全部技能</ActionButton>
    </div>
    <div v-else class="empty glass-panel">
      <Search :size="26" :stroke-width="1.5" /><h2>没有匹配的技能</h2>
      <p v-if="gitView && !query && agent === 'all' && category === 'all'">连接仓库并拉取后，可以在这里查看技能和本机安装量。</p>
      <p v-else>{{ incomplete.length ? '可以重试来源，或调整目前的筛选。' : '试试其他关键词，或清除筛选条件。' }}</p>
      <ActionButton v-if="gitView && !query && agent === 'all' && category === 'all'" @click="emit('manageGit')">连接 Git 仓库</ActionButton>
      <ActionButton v-else @click="reset">清除筛选</ActionButton>
    </div>
    <div v-if="rows.length > limit" class="load-row"><ActionButton mode="quiet" :icon="ArrowDown" @click="limit += 9">加载更多</ActionButton></div>
    <div v-if="direct && !personalView && rows.length" class="load-row"><ActionButton mode="quiet" :icon="ArrowUpRight" @click="reset">返回技能目录</ActionButton></div>
  </section>
</template>
