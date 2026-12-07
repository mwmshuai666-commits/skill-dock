<script setup lang="ts">
import { ArrowLeft, ArrowRight, Check, CircleAlert, FolderOpen, RefreshCw } from '@lucide/vue'
import { computed, onMounted, reactive, ref, useId } from 'vue'
import { request } from '../api'
import ActionButton from './ActionButton.vue'
import DesktopSkillImport from './DesktopSkillImport.vue'
import GlassGlyph from './GlassGlyph.vue'
import ModalFrame from './ModalFrame.vue'
import StepTrack from './StepTrack.vue'
import { agentNames, agentTones, errorMessage, type Agent, type BundleDetail, type ChosenInstallFolder, type InstallResult, type Target } from '../types'

const props = defineProps<{ detail: BundleDetail }>()
const emit = defineEmits<{ close: []; back: []; installed: []; records: [] }>()
const directoryField = useId()
const customScope = 'custom-directory'
const availableTargets = ref<Target[]>([])
const checked = reactive<Partial<Record<Agent, boolean>>>({})
const scopes = reactive<Partial<Record<Agent, string>>>({})
const custom = reactive<Partial<Record<Agent, boolean>>>({})
const folders = reactive<Partial<Record<Agent, ChosenInstallFolder>>>({})
const drafts = reactive<Partial<Record<Agent, string>>>({})
const result = ref<InstallResult[] | null>(null)
const busy = ref(false)
const loading = ref(false)
const error = ref('')
const mode = ref<'local' | 'desktop'>('local')
const canImport = computed(() => !props.detail.update && props.detail.agents.includes('antigravity') && props.detail.agents.includes('codex'))
const agents = computed(() => props.detail.update ? [props.detail.update.target.agent] : props.detail.agents)
const failed = computed(() => result.value?.filter(row => row.status === 'error') ?? [])
const usable = (target: Target) => target.state === 'present' || target.state === 'creatable'
const cleanDirectory = (directory: string) => directory.trim().replace(/^"(.*)"$/, '$1')

function options(agent: Agent) {
  return availableTargets.value.filter(target => target.agent === agent)
}
function selectedTarget(agent: Agent) {
  const rows = options(agent)
  if (custom[agent]) return rows[0]
  return rows.find(row => row.id === scopes[agent]) || rows.find(usable) || rows[0]
}
const chosenTargets = computed(() => agents.value.filter(agent => checked[agent]).map(selectedTarget))
const canInstall = computed(() => chosenTargets.value.length > 0 && chosenTargets.value.every(target =>
  target && (custom[target.agent] ? !!cleanDirectory(drafts[target.agent] ?? '') : usable(target))))

function directoryValue(target: Target) {
  return custom[target.agent] ? drafts[target.agent] ?? '' : target.path ?? ''
}

function destination(target: Target) {
  if (props.detail.update) return props.detail.update.path
  const directory = cleanDirectory(directoryValue(target))
  if (!directory) return ''
  const separator = directory.includes('/') && !directory.includes('\\') ? '/' : '\\'
  return directory.replace(/[\\/]+$/, '') + separator + props.detail.name
}
function setDraft(agent: Agent, event: Event) {
  custom[agent] = true
  drafts[agent] = (event.target as HTMLInputElement).value
  delete folders[agent]
  error.value = ''
}
function restoreDefault(agent: Agent) {
  custom[agent] = false
  error.value = ''
}
function changeScope(agent: Agent, event: Event) {
  const selected = (event.target as HTMLSelectElement).value
  custom[agent] = selected === customScope
  if (selected !== customScope) scopes[agent] = selected
  error.value = ''
}
async function load() {
  loading.value = true
  try {
    const update = props.detail.update
    if (update) {
      availableTargets.value = [update.target]
      checked[update.target.agent] = true
    } else availableTargets.value = (await request('targets')).targets
  } catch (cause) { error.value = errorMessage(cause) }
  finally { loading.value = false }
}
async function configure(target: Target) {
  const { agent } = target
  const directoryTarget = options(agent)[0]
  if (!directoryTarget || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const next = await request('chooseInstallFolder', props.detail.token, directoryTarget.id, directoryValue(target))
    if (next) {
      custom[agent] = true
      folders[agent] = next
      drafts[agent] = next.path
    }
  } catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
async function run(retry = false) {
  if (!retry && !canInstall.value) return
  const ids = retry ? failed.value.map(row => row.targetId) : chosenTargets.value.flatMap(target => target ? [target.id] : [])
  if (!ids.length || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const selections: Record<string, string> = {}
    if (!props.detail.update) {
      for (const id of ids) {
        const target = availableTargets.value.find(row => row.id === id)
        if (!target || !custom[target.agent]) continue
        const { agent } = target
        try {
          const folder = folders[agent] ?? await request('setInstallFolder', props.detail.token, id, drafts[agent] ?? '')
          folders[agent] = folder
          drafts[agent] = folder.path
          selections[id] = folder.id
        } catch (cause) {
          error.value = target.agentName + ' · ' + errorMessage(cause)
          return
        }
      }
    }
    const statuses = await request('install', { token: props.detail.token, targets: ids, updateId: props.detail.update?.id, selections })
    result.value = retry ? [...(result.value || []).filter(row => !ids.includes(row.targetId)), ...statuses] : statuses
    if (statuses.some(row => row.status !== 'error')) emit('installed')
  } catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
onMounted(load)
</script>

<template>
  <ModalFrame :title="(detail.update ? '更新 ' : '安装或导入 ') + detail.name" :busy="busy" @close="emit('close')">
    <div v-if="canImport && !result" class="segmented install-modes" :data-active="mode" aria-label="技能安装方式">
      <span class="segment-glider" aria-hidden="true"></span>
      <button type="button" :aria-pressed="mode === 'local'" :disabled="busy" @click="mode = 'local'">本地安装</button>
      <button type="button" :aria-pressed="mode === 'desktop'" :disabled="busy" @click="mode = 'desktop'">桌面应用导入</button>
    </div>
    <StepTrack v-else :labels="['智能体与目录', '安装结果']" :current="result ? 1 : 0" />
    <p v-if="error && mode === 'local'" class="notice notice--error" role="alert">{{ error }}</p>
    <div v-if="loading && mode === 'local'" class="reading-state"><span class="spinner"></span>正在检测安装目录</div>
    <div v-else-if="result" class="install-options" aria-live="polite">
      <div v-for="row in result" :key="row.targetId" class="glass-panel install-result">
        <span class="result-icon" :data-result="row.status"><CircleAlert v-if="row.status === 'error'" :size="20" /><Check v-else :size="20" /></span>
        <div class="record-copy"><strong>{{ row.label }}</strong><small v-if="row.path" :title="row.path">{{ row.path }}</small></div>
        <span class="status-pill" :data-state="row.status === 'error' ? 'blocked' : 'installed'">{{ row.message }}</span>
      </div>
    </div>
    <template v-else>
    <DesktopSkillImport v-if="canImport" v-show="mode === 'desktop'" v-model:busy="busy" :token="detail.token" />
    <div v-show="mode === 'local'" class="install-options">
      <p v-if="!detail.update" class="muted install-guide">勾选智能体，可使用预设目录或选择「自定义目录」。新目录会在安装时创建。</p>
      <div v-for="agent in agents" :key="agent" class="glass-panel install-target" :data-checked="!!checked[agent]">
        <div class="install-target__row">
          <label class="install-check">
            <input v-model="checked[agent]" type="checkbox" :aria-label="'安装到 ' + agentNames[agent]" :disabled="busy || !!detail.update || !options(agent).length" />
            <GlassGlyph icon="layers" :tone="agentTones[agent]" size="sm" />
            <b>{{ agentNames[agent] }}</b>
          </label>
          <div v-if="selectedTarget(agent)" class="install-directory-actions">
            <label class="field-select install-select" :data-custom="!!custom[agent]">
              <select :aria-label="agentNames[agent] + ' 安装范围'" :value="custom[agent] ? customScope : selectedTarget(agent)?.id" :disabled="busy || !!detail.update" @change="changeScope(agent, $event)">
                <option v-for="target in options(agent)" :key="target.id" :value="target.id">{{ target.scope }}{{ usable(target) ? '' : ' · 待选目录' }}</option>
                <option v-if="!detail.update" :value="customScope">自定义目录</option>
              </select>
            </label>
          </div>
        </div>
        <template v-for="target in [selectedTarget(agent)].filter((item): item is Target => !!item)" :key="agent">
          <label v-if="!detail.update" class="install-path-label" :for="directoryField + '-' + agent">安装目录</label>
          <div v-if="!detail.update" class="install-path-editor">
            <input :id="directoryField + '-' + agent" class="install-path-input" type="text" :aria-label="agentNames[agent] + ' 安装目录'"
              :aria-describedby="directoryField + '-' + agent + '-destination'"
              :value="directoryValue(target)" placeholder="输入完整路径或选择目录"
              autocomplete="off" spellcheck="false" maxlength="1024" :disabled="busy" @input="setDraft(agent, $event)" />
            <button class="text-action install-browse" type="button" :disabled="busy" :aria-label="agentNames[agent] + ' 选择目录'"
              @click="configure(target)"><FolderOpen :size="16" />浏览目录</button>
          </div>
          <p :id="directoryField + '-' + agent + '-destination'" class="path-text">
            <span v-if="destination(target)" class="install-path-caption">{{ detail.update ? '原安装目录' : '将安装到' }}</span>
            {{ destination(target) || '请选择技能安装目录' }}
          </p>
          <button v-if="custom[agent]" type="button" class="text-action reset-install-location"
            :disabled="busy" @click="restoreDefault(agent)">使用预设目录</button>
        </template>
      </div>
      <p v-if="detail.update" class="notice">{{ detail.update.current }} → {{ detail.displayVersion }}</p>
    </div>
    </template>
    <template #footer>
      <template v-if="result">
        <ActionButton v-if="failed.length && !detail.update" :icon="ArrowLeft" :disabled="busy" @click="result = null">调整目录</ActionButton>
        <ActionButton v-if="failed.length" :icon="RefreshCw" :disabled="busy" @click="run(true)">重试 {{ failed.length }} 个失败目标</ActionButton>
        <ActionButton mode="primary" :disabled="busy" :icon="ArrowRight" @click="emit('records')">查看安装记录</ActionButton>
      </template>
      <template v-else>
        <ActionButton :icon="ArrowLeft" :disabled="busy" @click="emit('back')">返回详情</ActionButton>
        <ActionButton v-if="mode === 'local'" mode="primary" :icon="ArrowRight" :busy="busy" :disabled="loading || !canInstall" @click="run()">
          {{ detail.update ? '更新技能' : (chosenTargets.length ? '安装到 ' + chosenTargets.length + ' 个目标' : '安装技能') }}
        </ActionButton>
      </template>
    </template>
  </ModalFrame>
</template>
