<script setup lang="ts">
import { ArrowUpRight, Clock3, FolderOpen, ListFilter, Search } from '@lucide/vue'
import { computed, ref } from 'vue'
import ActionButton from '../components/ActionButton.vue'
import CategoryBar from '../components/CategoryBar.vue'
import GlassGlyph from '../components/GlassGlyph.vue'
import { categoryFor, matchesCategory, skillCategories, type CategoryFilter } from '../categories'
import { formatDate, type LibraryEntry } from '../types'

const props = defineProps<{ entries: LibraryEntry[]; loading: boolean; error: string }>()
const emit = defineEmits<{ import: []; open: [entry: LibraryEntry]; retry: [] }>()
const query = ref('')
const category = ref<CategoryFilter>('all')
const sort = ref<'recent' | 'name'>('recent')
const rows = computed(() => {
  const terms = query.value.trim().toLowerCase().split(/\s+/)
  const matches = props.entries.filter(entry => matchesCategory(entry, category.value) &&
    terms.every(term => (entry.title + ' ' + entry.description).toLowerCase().includes(term)))
    .map(entry => ({ entry, category: category.value === 'all' ? categoryFor(entry) : category.value }))
  return matches.sort((a, b) => sort.value === 'name' ? a.entry.title.localeCompare(b.entry.title, 'zh-CN') : b.entry.updatedAt - a.entry.updatedAt)
})
</script>

<template>
  <section aria-labelledby="library-heading">
    <header class="page-head">
      <div><h1 id="library-heading">我的技能<span class="headline-period">.</span></h1><p>保存在本机的技能与历史版本。</p></div>
      <ActionButton mode="primary" @click="emit('import')"><GlassGlyph icon="add" size="sm" />导入技能</ActionButton>
    </header>
    <div v-if="error" class="notice notice--error" role="alert">{{ error }} <button type="button" class="text-action" @click="emit('retry')">重试</button></div>
    <p v-else-if="loading" class="status-line"><span class="spinner"></span>正在读取技能库</p>
    <div v-else-if="!entries.length" class="empty glass-panel library-empty">
      <div class="folder-illustration" aria-hidden="true"><i></i><i></i><span><FolderOpen :size="27" :stroke-width="1.5" /></span></div>
      <h2>导入你的第一个技能</h2><p>支持 SKILL.md、技能文件夹或 ZIP。</p>
      <ActionButton mode="primary" @click="emit('import')">选择文件或文件夹</ActionButton>
    </div>
    <template v-else>
      <div class="category-toolbar"><CategoryBar v-model="category" /></div>
      <div class="list-toolbar">
        <label class="inline-search"><Search :size="16" aria-hidden="true" /><input v-model="query" type="search" placeholder="筛选本地技能" aria-label="筛选本地技能" /></label>
        <label class="field-select"><ListFilter :size="16" aria-hidden="true" />
          <select v-model="sort" aria-label="本地技能排序"><option value="recent">最近保存</option><option value="name">按名称</option></select>
        </label>
        <span class="toolbar-count" aria-live="polite">{{ rows.length }} 个技能</span>
      </div>
      <div class="glass-panel data-list">
        <button v-for="{ entry, category: id } in rows" :key="entry.id" class="library-row" type="button" @click="emit('open', entry)">
          <GlassGlyph icon="tools" tone="violet" />
          <span class="record-copy"><strong>{{ entry.title }}</strong>
            <small><span v-if="id !== 'other'" class="category-label" :style="{ '--category-color': skillCategories[id].color }">{{ skillCategories[id].label }}</span>
              {{ entry.description }}</small></span>
          <span class="tiny-pill">{{ entry.version }}</span>
          <span class="record-date"><Clock3 :size="14" />{{ formatDate(entry.updatedAt) }}</span>
          <ArrowUpRight :size="17" class="row-arrow" />
        </button>
        <p v-if="!rows.length" class="list-empty">没有匹配的本地技能。</p>
      </div>
    </template>
  </section>
</template>
