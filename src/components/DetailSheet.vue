<script setup lang="ts">
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Copy, FileCode2, FolderOpen, GitBranch, LibraryBig } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import ActionButton from './ActionButton.vue'
import GlassGlyph from './GlassGlyph.vue'
import ModalFrame from './ModalFrame.vue'
import { agentNames, formatBytes, formatDate, metricName, sources, type BundleDetail, type Detail, type Skill } from '../types'

const props = defineProps<{ detail: Detail | null; pending: Skill | null; loading: boolean; error: string; exporting: boolean;
  saving: boolean; saved: boolean; saveError: string }>()
const emit = defineEmits<{
  close: []; retry: []; open: [skill: Skill]; install: [detail: BundleDetail]; external: [url: string]
  export: [detail: BundleDetail]; revision: [detail: BundleDetail, hash: string]; copy: [id: string]
  save: [detail: BundleDetail]; openSaved: []
}>()
const tab = ref<'readme' | 'files' | 'versions'>('readme')
const item = computed(() => props.detail?.item || props.pending)
const bundle = computed(() => props.detail?.kind === 'bundle' ? props.detail : null)
watch(() => item.value?.id, () => { tab.value = 'readme' })
</script>

<template>
  <ModalFrame :title="item?.title || '技能详情'" :busy="saving" drawer @close="emit('close')">
    <template v-if="item" #subtitle><p class="modal-subtitle">{{ item.publisher }}<span v-if="bundle"> · {{ bundle.displayVersion }}</span></p></template>
    <div v-if="loading" class="reading-state"><span class="spinner"></span>正在读取技能与文件清单</div>
    <div v-else-if="error" class="notice notice--error" role="alert">{{ error }}<ActionButton @click="emit('retry')">重试</ActionButton></div>
    <template v-else-if="detail && item">
      <div class="detail-intro">
        <GlassGlyph :icon="item.kind === 'plugin' ? 'plugin' : item.icon" :tone="item.tone" size="lg" />
        <div><h3>{{ bundle?.name || item.name }}</h3><p>{{ bundle?.description || item.description }}</p></div>
      </div>
      <div v-if="item.sources.length || item.url" class="detail-sources">
        <span v-for="source in item.sources" :key="source" class="source-badge" :data-source="source">{{ sources[source].label }}</span>
        <button v-if="item.url" class="text-action" type="button" @click="emit('external', item.url)">查看来源 <ArrowUpRight :size="14" /></button>
      </div>
      <div v-if="item.metrics.length" class="detail-metrics">
        <div v-for="point in item.metrics" :key="point.source + point.key">
          <b>{{ point.value.toLocaleString('zh-CN') }}</b><span>{{ sources[point.source].label }} · {{ metricName(point) }}</span>
        </div>
      </div>

      <template v-if="detail.kind === 'repository'">
        <h3 class="detail-section-title"><GitBranch :size="17" />仓库中的技能</h3>
        <div class="glass-panel data-list">
          <button v-for="child in detail.children" :key="child.id" type="button" class="repo-row" @click="emit('open', child)">
            <FileCode2 :size="16" /><span>{{ child.title }}</span><ArrowUpRight :size="15" />
          </button>
        </div>
      </template>
      <template v-else-if="detail.kind === 'plugin'">
        <h3 class="detail-section-title"><FolderOpen :size="17" />Claude Code 插件</h3>
        <p class="muted">在 Claude Code 中使用官方市场安装，可保留插件所属的技能与集成。</p>
        <div v-if="item.pluginCommand" class="command-box"><code>{{ item.pluginCommand }}</code>
          <button class="icon-btn" type="button" aria-label="复制安装命令" @click="emit('copy', item.id)"><Copy :size="16" /></button></div>
        <ul v-if="item.includedSkills?.length" class="file-list"><li v-for="skill in item.includedSkills" :key="skill"><FileCode2 :size="15" /><code>{{ skill }}</code></li></ul>
      </template>
      <template v-else-if="bundle">
        <p v-if="saveError" class="notice notice--error" role="alert">{{ saveError }}</p>
        <p v-if="bundle.update" class="notice" role="status">
          {{ bundle.update.unchanged ? '当前目录已是此版本。' : '已安装 ' + bundle.update.current + ' → ' + bundle.displayVersion }}
          <code class="block-path">{{ bundle.update.path }}</code>
        </p>
        <div v-if="bundle.agents.length" class="detail-sources">
          <span v-for="agent in bundle.agents" :key="agent" class="tiny-pill">{{ agentNames[agent] }}</span>
        </div>
        <p v-else class="notice">此包需要按原平台的方式安装。</p>
        <p v-if="bundle.compatibility" class="notice">{{ bundle.compatibility }}</p>
        <div class="detail-tabs" aria-label="技能内容">
          <button type="button" :aria-pressed="tab === 'readme'" @click="tab = 'readme'">SKILL.md</button>
          <button type="button" :aria-pressed="tab === 'files'" @click="tab = 'files'">文件 <span>{{ bundle.manifest.length }}</span></button>
          <button v-if="bundle.history?.length" type="button" :aria-pressed="tab === 'versions'" @click="tab = 'versions'">版本</button>
        </div>
        <pre v-if="tab === 'readme'" class="readme" tabindex="0">{{ bundle.readme }}</pre>
        <ul v-else-if="tab === 'files'" class="file-list">
          <li v-for="file in bundle.manifest" :key="file.path"><FileCode2 :size="15" /><code>{{ file.path }}</code><small>{{ formatBytes(file.bytes) }}</small></li>
        </ul>
        <ul v-else class="file-list">
          <li v-for="history in bundle.history" :key="history.hash"><GitBranch :size="15" /><b>{{ history.version }}</b><small>{{ formatDate(history.date) }}</small>
            <button v-if="history.hash !== bundle.hash" class="text-action" type="button" @click="emit('revision', bundle, history.hash)">查看</button>
          </li>
        </ul>
      </template>
    </template>
    <template v-if="bundle || item?.kind === 'plugin' || (error && item?.url)" #footer>
      <template v-if="bundle">
        <template v-if="!bundle.libraryId && !bundle.update">
          <ActionButton v-if="saved" :icon="LibraryBig" @click="emit('openSaved')">打开本地副本</ActionButton>
          <ActionButton v-else :icon="LibraryBig" :busy="saving" @click="emit('save', bundle)">保存到我的技能</ActionButton>
        </template>
        <ActionButton :icon="ArrowDownToLine" :busy="exporting" @click="emit('export', bundle)">导出 ZIP</ActionButton>
        <ActionButton v-if="!bundle.update?.unchanged" mode="primary" :icon="ArrowRight" :disabled="saving || !bundle.agents.length" @click="emit('install', bundle)">
          {{ bundle.update ? '确认更新' : '选择安装目标' }}
        </ActionButton>
      </template>
      <ActionButton v-else-if="item?.url" :icon="ArrowUpRight" mode="primary" @click="emit('external', item.url)">{{ item.kind === 'plugin' ? '打开 Claude Marketplace' : '查看原站' }}</ActionButton>
    </template>
  </ModalFrame>
</template>
