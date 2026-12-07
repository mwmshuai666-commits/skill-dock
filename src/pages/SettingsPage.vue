<script setup lang="ts">
import { ArrowDownToLine, ArrowUpRight, Check, FolderOpen, Palette, RefreshCw } from '@lucide/vue'
import ActionButton from '../components/ActionButton.vue'
import GlassGlyph from '../components/GlassGlyph.vue'
import GitRepositories from '../components/GitRepositories.vue'
import SoftwareUpdate from '../components/SoftwareUpdate.vue'
import { defaultThemeColor } from '../theme'
import { agentIds, agentNames, agentTones, formatDate, sourceIds, sources, usableInstallTarget, type Locations, type SettingsTab, type SourceStatus } from '../types'

defineProps<{ locations: Locations | null; statuses: SourceStatus[]; loading: boolean; checkingSources: boolean; version: string; themeColor: string; themeBusy: boolean }>()
const emit = defineEmits<{ choose: [key: string]; reset: [key: string]; check: []; scan: []; external: [url: string]; gitChanged: []; browseGit: []; theme: [color: string]; quickTarget: [id: string | null] }>()
const tab = defineModel<SettingsTab>({ required: true })
const themePresets = [
  { name: '雾紫', color: defaultThemeColor }, { name: '冰蓝', color: '#6caeea' },
  { name: '薄荷', color: '#67d0ac' }, { name: '琥珀', color: '#eda95b' },
  { name: '玫瑰', color: '#eb91af' },
]
const publicSources = sourceIds.filter(source => source !== 'git-connected')
const targetStatus = { present: '目录可用', creatable: '安装时创建', unconfigured: '待配置', blocked: '路径不可用' }
</script>

<template>
  <section aria-labelledby="settings-heading">
    <header class="page-head">
      <div><h1 id="settings-heading">设置<span class="headline-period">.</span></h1><p>管理安装位置与数据来源。</p></div>
      <span v-if="version && tab !== 'about'" class="tiny-pill">v{{ version }}</span>
    </header>
    <div class="settings-tabs">
      <div class="segmented settings-segments" :data-active="tab" aria-label="设置视图">
        <span class="segment-glider" aria-hidden="true"></span>
        <button type="button" :aria-pressed="tab === 'agents'" @click="tab = 'agents'">智能体与工作区</button>
        <button type="button" :aria-pressed="tab === 'sources'" @click="tab = 'sources'">数据来源</button>
        <button type="button" :aria-pressed="tab === 'git'" @click="tab = 'git'">Git 仓库</button>
        <button type="button" :aria-pressed="tab === 'about'" @click="tab = 'about'">关于与更新</button>
      </div>
      <ActionButton v-if="tab === 'agents'" :icon="RefreshCw" :busy="loading" @click="emit('scan')">重新检测</ActionButton>
      <ActionButton v-else-if="tab === 'sources'" :icon="RefreshCw" :busy="checkingSources" @click="emit('check')">检查连接</ActionButton>
    </div>
    <template v-if="tab === 'agents'">
      <article class="glass-panel location-card theme-settings">
        <div class="location-title"><ArrowDownToLine :size="19" /><h2>默认下载安装应用</h2></div>
        <label class="field-select">
          <select aria-label="默认下载安装应用" :value="locations?.quickTarget ?? ''" :disabled="loading"
            @change="emit('quickTarget', ($event.target as HTMLSelectElement).value || null)">
            <option value="">每次选择应用</option>
            <option v-for="target in locations?.targets.filter(usableInstallTarget)" :key="target.id" :value="target.id">{{ target.agentName }} · {{ target.scope }}</option>
          </select>
        </label>
      </article>
      <article class="glass-panel location-card theme-settings">
        <div class="location-title"><Palette :size="19" /><h2>主题色</h2></div>
        <div class="theme-choices" aria-label="主题色预设">
          <button v-for="preset in themePresets" :key="preset.color" class="theme-choice" type="button"
            :style="{ '--swatch': preset.color }" :aria-pressed="themeColor === preset.color" :disabled="themeBusy"
            @click="emit('theme', preset.color)"><span aria-hidden="true"><Check v-if="themeColor === preset.color" :size="15" /></span>{{ preset.name }}</button>
          <label class="theme-custom"><input type="color" :value="themeColor" :disabled="themeBusy" aria-label="自定义主题色"
            @change="emit('theme', ($event.target as HTMLInputElement).value)" /><span>自定义</span></label>
        </div>
      </article>
      <div class="location-grid">
        <article class="glass-panel location-card" v-for="slot in (['project', 'workspace'] as const)" :key="slot">
          <div class="location-title"><FolderOpen :size="19" /><h2>{{ slot === 'project' ? '默认项目' : 'OpenClaw 工作区' }}</h2></div>
          <p class="path-text" :title="locations?.[slot] || undefined">{{ locations?.[slot] || '尚未选择目录' }}</p>
          <div class="actions"><ActionButton @click="emit('choose', slot)">选择目录</ActionButton>
            <button v-if="locations?.[slot]" class="text-action" type="button" @click="emit('reset', slot)">恢复默认</button></div>
        </article>
      </div>
      <article v-for="agent in agentIds" :key="agent" class="glass-panel agent-card">
        <header><GlassGlyph icon="layers" :tone="agentTones[agent]" />
          <h2>{{ agentNames[agent] }}</h2><span class="tiny-pill">{{ locations?.targets.some(target => target.agent === agent && target.detected) ? '发现本机配置' : '未检测到本机配置' }}</span></header>
        <div v-for="target in locations?.targets.filter(row => row.agent === agent)" :key="target.id" class="target-row">
          <span class="record-copy"><strong>{{ target.scope }}</strong><small :title="target.path || undefined">{{ target.path || '请先选择项目或工作区' }}</small></span>
          <span class="status-pill" :data-state="target.state">{{ targetStatus[target.state] }}</span>
          <button class="text-action" type="button" @click="emit('choose', target.id)">自定义</button>
          <button v-if="target.custom" class="text-action" type="button" @click="emit('reset', target.id)">重置</button>
        </div>
      </article>
    </template>
    <div v-else-if="tab === 'sources'" class="glass-panel data-list">
      <div v-for="source in publicSources" :key="source" class="source-row">
        <span class="source-dot" :data-source="source"></span>
        <span class="record-copy"><strong>{{ sources[source].label }}</strong><small>{{ statuses.find(status => status.source === source)?.saved ? '更新于 ' + formatDate(statuses.find(status => status.source === source)!.saved!) : '公开技能目录' }}</small></span>
        <span class="status-pill" :data-state="statuses.find(status => status.source === source)?.state">
          {{ ({ online: '可查询', cached: '已使用缓存', unavailable: '暂不可用', unchecked: '未查询' })[statuses.find(status => status.source === source)?.state ?? 'unchecked'] }}
        </span>
        <button class="icon-btn" type="button" :aria-label="'打开 ' + sources[source].label" @click="emit('external', sources[source].url)"><ArrowUpRight :size="16" /></button>
      </div>
    </div>
    <GitRepositories v-else-if="tab === 'git'" @changed="emit('gitChanged')" @browse="emit('browseGit')" />
    <SoftwareUpdate v-else />
  </section>
</template>
