<script setup lang="ts">
import { ArrowDownToLine, ArrowUpRight, FolderOutput } from '@lucide/vue'
import { reactive, ref } from 'vue'
import { request } from '../api'
import { errorMessage } from '../types'
import ActionButton from './ActionButton.vue'
import GlassGlyph from './GlassGlyph.vue'

const props = defineProps<{ token: string }>()
const busy = defineModel<boolean>('busy', { required: true })
const targets = [
  {
    id: 'chatgpt', name: 'ChatGPT 桌面版', tone: 'mint', url: 'https://chatgpt.com/skills',
    steps: '支持上传技能的工作区可在「插件 → Skills → 添加」从电脑上传 ZIP。',
    desktop: '已有 Claude Code 或 Cowork 技能时，桌面版可通过「设置 → 导入」迁移。',
  },
  {
    id: 'claude', name: 'Claude 桌面版', tone: 'amber', url: 'https://claude.ai/customize/skills',
    steps: '启用「代码执行与文件创建」，在「Customize → Skills → ＋ → Create skill」上传 ZIP。',
    desktop: '',
  },
  {
    id: 'marvis', name: 'Marvis（马维斯）', tone: 'ice', url: '',
    steps: '在 Marvis 的「技能」页点击「导入文件夹」，选中导出的技能文件夹。',
    desktop: '',
  },
] as const
type Target = (typeof targets)[number]
const exported = reactive<Partial<Record<Target['id'], string>>>({})
const exporting = ref<Target['id']>()
const feedback = reactive<Partial<Record<Target['id'], string>>>({})

async function exportSkill(target: Target) {
  if (busy.value) return
  busy.value = true
  exporting.value = target.id
  feedback[target.id] = ''
  try {
    const saved = target.id === 'marvis' ? await request('exportFolder', props.token) : await request('exportBundle', props.token, true)
    if (saved) exported[target.id] = saved
  } catch (error) { feedback[target.id] = errorMessage(error) }
  finally {
    exporting.value = undefined
    busy.value = false
  }
}

async function openSkills(target: Target) {
  feedback[target.id] = ''
  try {
    if (target.id === 'marvis') await request('openMarvis')
    else await request('openExternal', target.url)
  }
  catch (error) { feedback[target.id] = errorMessage(error) }
}
</script>

<template>
  <div class="install-options desktop-import">
    <article v-for="target in targets" :key="target.id" class="glass-panel install-target desktop-import__card">
      <header class="location-title">
        <GlassGlyph icon="layers" :tone="target.tone" size="sm" />
        <h3>{{ target.name }}</h3>
      </header>
      <p>{{ target.steps }}</p>
      <p v-if="target.desktop" class="muted">{{ target.desktop }}</p>
      <div class="actions">
        <ActionButton :icon="target.id === 'marvis' ? FolderOutput : ArrowDownToLine" :busy="exporting === target.id" :disabled="busy"
          @click="exportSkill(target)">{{ target.id === 'marvis' ? '导出技能文件夹' : '导出上传用 ZIP' }}</ActionButton>
        <ActionButton :icon="ArrowUpRight" :disabled="busy" @click="openSkills(target)">{{ target.id === 'marvis' ? '打开 Marvis' : '打开技能页' }}</ActionButton>
      </div>
      <p v-if="exported[target.id]" class="path-text" role="status">
        <strong>{{ target.id === 'marvis' ? '已导出 · 待导入' : '已导出 · 待上传' }}</strong> {{ exported[target.id] }}
      </p>
      <p v-if="feedback[target.id]" class="notice notice--error" role="alert">{{ feedback[target.id] }}</p>
    </article>
  </div>
</template>
