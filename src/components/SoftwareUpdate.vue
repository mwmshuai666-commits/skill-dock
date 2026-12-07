<script setup lang="ts">
import { ArrowUpRight, Download, RefreshCw } from '@lucide/vue'
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { request } from '../api'
import { errorMessage, type AppUpdateState } from '../types'
import ActionButton from './ActionButton.vue'

const releasePage = 'https://github.com/mwmshuai666-commits/skill-dock/releases/latest'
const state = shallowRef<AppUpdateState>()
const error = ref('')
let unsubscribe: (() => void) | undefined

const messages: Record<AppUpdateState['status'], string> = {
  idle: '获取 GitHub 上的最新正式版。',
  unavailable: '安装 Windows 正式版后即可在线更新。',
  checking: '正在检查最新版本…',
  current: '已是最新版本。',
  available: '发现新版本。',
  downloading: '正在下载并校验安装包…',
  downloaded: '安装包已就绪。',
  installing: '正在准备重启安装…',
  failed: '未能检查更新。',
}

async function run(operation: 'appUpdateState' | 'checkAppUpdate' | 'downloadAppUpdate' | 'installAppUpdate') {
  error.value = ''
  try { state.value = await request(operation) }
  catch (cause) { error.value = errorMessage(cause) }
}

async function openRelease() {
  try { await request('openExternal', releasePage) }
  catch (cause) { error.value = errorMessage(cause) }
}

onMounted(() => {
  unsubscribe = window.skillDock?.onAppUpdate(value => { state.value = value })
  void run('appUpdateState')
})
onBeforeUnmount(() => unsubscribe?.())
</script>

<template>
  <article class="glass-panel location-card software-update">
    <header class="software-update__head">
      <div class="location-title"><RefreshCw :size="19" /><h2>软件更新</h2></div>
      <span v-if="state?.version" class="tiny-pill">当前版本 v{{ state.version }}</span>
    </header>
    <p class="muted" role="status">
      {{ state ? messages[state.status] : '正在读取软件版本…' }}
      <strong v-if="state?.release"> v{{ state.release.version }}</strong>
    </p>
    <div v-if="state?.status === 'downloading'" class="software-update__progress">
      <progress :value="state.progress" max="100" aria-label="软件更新下载进度"></progress>
      <span aria-hidden="true">{{ Math.floor(state.progress) }}%</span>
    </div>
    <details v-if="state?.release?.notes" class="software-update__notes">
      <summary>更新说明</summary>
      <p>{{ state.release.notes }}</p>
    </details>
    <p v-if="error || state?.error" class="notice notice--error" role="alert">{{ error || state?.error }}</p>
    <div class="actions">
      <ActionButton v-if="state && ['idle', 'current', 'failed', 'checking'].includes(state.status)" mode="primary"
        :icon="RefreshCw" :busy="state.status === 'checking'" @click="run('checkAppUpdate')">检查更新</ActionButton>
      <ActionButton v-else-if="state?.status === 'available'" mode="primary" :icon="Download" @click="run('downloadAppUpdate')">下载更新</ActionButton>
      <ActionButton v-else-if="state?.status === 'downloaded' || state?.status === 'installing'" mode="primary"
        :icon="RefreshCw" :busy="state.status === 'installing'" @click="run('installAppUpdate')">重启并安装</ActionButton>
      <ActionButton :icon="ArrowUpRight" @click="openRelease">打开发布页</ActionButton>
    </div>
  </article>
</template>
