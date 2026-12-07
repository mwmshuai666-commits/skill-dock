<script setup lang="ts">
import { ArrowDownToLine } from '@lucide/vue'
import { computed, ref } from 'vue'
import { agentTones, type Skill, type Target } from '../types'
import ActionButton from './ActionButton.vue'
import GlassGlyph from './GlassGlyph.vue'
import ModalFrame from './ModalFrame.vue'

const props = defineProps<{ skill: Skill; targets: Target[]; busy: boolean; error: string }>()
const emit = defineEmits<{ close: []; install: [id: string, remember: boolean] }>()
const targetId = ref(props.targets.find(target => target.detected)?.id ?? props.targets[0]?.id ?? '')
const remember = ref(true)
const selected = computed(() => props.targets.find(target => target.id === targetId.value))
</script>

<template>
  <ModalFrame :title="'下载安装 ' + skill.title" :busy="busy" @close="emit('close')">
    <fieldset class="quick-targets" :disabled="busy">
      <legend>选择用于安装的应用</legend>
      <label v-for="target in targets" :key="target.id" class="glass-panel quick-target" :data-checked="target.id === targetId">
        <input v-model="targetId" type="radio" name="quick-install-target" :value="target.id" />
        <GlassGlyph icon="layers" :tone="agentTones[target.agent]" size="sm" />
        <span class="record-copy"><strong>{{ target.agentName }} · {{ target.scope }}</strong><small :title="target.path || ''">{{ target.path }}</small></span>
      </label>
    </fieldset>
    <label v-if="selected" class="install-check quick-remember"><input v-model="remember" type="checkbox" :disabled="busy" />设为默认下载安装应用</label>
    <p v-if="!targets.length" class="muted">在「设置 → 智能体与工作区」检测或配置该应用的技能目录。</p>
    <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
    <template #footer>
      <ActionButton :disabled="busy" @click="emit('close')">取消</ActionButton>
      <ActionButton mode="primary" :icon="ArrowDownToLine" :disabled="!selected" :busy="busy" @click="emit('install', targetId, remember)">下载并安装</ActionButton>
    </template>
  </ModalFrame>
</template>
