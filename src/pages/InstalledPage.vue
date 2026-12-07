<script setup lang="ts">
import { Boxes, Copy, FolderOpen, RefreshCw, Search, Trash2 } from '@lucide/vue'
import { computed, ref } from 'vue'
import ActionButton from '../components/ActionButton.vue'
import GlassGlyph from '../components/GlassGlyph.vue'
import { agentIds, agentNames, installAgentLabel, type Agent, type InstallRecord } from '../types'

const props = defineProps<{ records: InstallRecord[]; loading: boolean; error: string; warnings: string[] }>()
const emit = defineEmits<{ refresh: []; discover: []; update: [record: InstallRecord]; remove: [record: InstallRecord];
  folder: [record: InstallRecord]; copyPath: [record: InstallRecord] }>()
const query = ref('')
const agent = ref<Agent | 'all'>('all')
const managed = ref<'all' | 'managed' | 'external'>('all')
const status = ref<InstallRecord['status'] | 'all'>('all')
const sort = ref<'name' | 'recent'>('name')
const rows = computed(() => {
  const terms = query.value.trim().toLowerCase().split(/\s+/)
  const matches = props.records.filter(row => (agent.value === 'all' || row.agent === agent.value || row.sharedAgents?.includes(agent.value)) &&
    (managed.value === 'all' || (managed.value === 'managed') === row.managed) &&
    (status.value === 'all' || status.value === row.status) &&
    terms.every(term => [row.title, row.name, row.path, installAgentLabel(row), row.scope, row.version].join(' ').toLowerCase().includes(term)))
  return sort.value === 'recent' ? matches.sort((a, b) => (b.installedAt ?? 0) - (a.installedAt ?? 0)) : matches
})
const statusNames = { installed: '已安装', external: '外部安装', update: '可更新', missing: '目录缺失', modified: '本地已修改' }
const tone = { installed: 'mint', external: 'ice', update: 'violet', missing: 'amber', modified: 'amber' } as const
function clearFilters() {
  query.value = ''
  agent.value = 'all'
  managed.value = 'all'
  status.value = 'all'
}
</script>

<template>
  <section aria-labelledby="installed-heading">
    <header class="page-head">
      <div><h1 id="installed-heading">已安装<span class="headline-period">.</span></h1><p>查看每个智能体实际使用的目录和版本。</p></div>
      <ActionButton :icon="RefreshCw" :busy="loading" @click="emit('refresh')">重新扫描</ActionButton>
    </header>
    <div class="list-toolbar">
      <label class="inline-search"><Search :size="16" aria-hidden="true" />
        <input v-model="query" type="search" placeholder="搜索技能或路径" aria-label="搜索已安装技能或路径" />
      </label>
      <label class="field-select"><select v-model="agent" aria-label="按智能体筛选">
        <option value="all">全部智能体</option><option v-for="id in agentIds" :key="id" :value="id">{{ agentNames[id] }}</option>
      </select></label>
      <label class="field-select"><select v-model="managed" aria-label="按安装来源筛选">
        <option value="all">全部记录</option><option value="managed">技能坞管理</option><option value="external">外部安装</option>
      </select></label>
      <label class="field-select"><select v-model="status" aria-label="按安装状态筛选">
        <option value="all">全部状态</option>
        <option v-for="(label, key) in statusNames" :key="key" :value="key">{{ label }}</option>
      </select></label>
      <label class="field-select"><select v-model="sort" aria-label="安装记录排序">
        <option value="name">默认排序</option><option value="recent">最近安装</option>
      </select></label>
      <span class="toolbar-count" aria-live="polite">{{ rows.length }} 条记录</span>
    </div>
    <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
    <details v-if="warnings.length" class="notice"><summary>部分目录未能扫描</summary><p v-for="warning in warnings" :key="warning">{{ warning }}</p></details>
    <div v-if="rows.length" class="glass-panel install-grid" :aria-busy="loading">
      <div class="installed-row table-heading" aria-hidden="true"><span>技能</span><span>智能体 / 范围</span><span>版本</span><span>状态</span><span>操作</span></div>
      <div v-for="row in rows" :key="row.id" class="installed-row">
        <div class="record-skill"><GlassGlyph icon="layers" :tone="tone[row.status]" /><span class="record-copy"><strong>{{ row.title }}</strong><small :title="row.path">{{ row.path }}</small></span></div>
        <div class="record-target"><b>{{ installAgentLabel(row) }}</b><small>{{ row.sharedAgents ? '共享项目目录' : row.scope }}</small></div>
        <span class="record-version">{{ row.version || '—' }}</span>
        <span class="status-pill" :data-state="row.status">{{ statusNames[row.status] }}</span>
        <div class="record-actions">
          <button v-if="row.managed && row.status !== 'modified'" type="button" class="icon-btn" aria-label="检查更新"
            title="检查更新" @click="emit('update', row)"><RefreshCw :size="16" /></button>
          <button v-if="row.status !== 'missing'" type="button" class="icon-btn" aria-label="打开目录"
            title="打开目录" @click="emit('folder', row)"><FolderOpen :size="17" /></button>
          <button type="button" class="icon-btn" aria-label="复制安装路径" title="复制安装路径" @click="emit('copyPath', row)"><Copy :size="16" /></button>
          <button v-if="row.managed" type="button" class="icon-btn danger-icon" aria-label="卸载技能" title="卸载技能"
            @click="emit('remove', row)"><Trash2 :size="16" /></button>
        </div>
      </div>
    </div>
    <div v-else-if="!loading" class="empty glass-panel">
      <Boxes :size="29" :stroke-width="1.5" /><h2>{{ records.length ? '没有匹配的记录' : '这里会显示本机安装记录' }}</h2>
      <ActionButton v-if="records.length" @click="clearFilters">清除筛选</ActionButton>
      <template v-else><p>按智能体和安装位置查看技能。</p><ActionButton @click="emit('discover')">发现技能</ActionButton></template>
    </div>
    <p v-else class="status-line"><span class="spinner"></span>正在扫描技能目录</p>
  </section>
</template>
