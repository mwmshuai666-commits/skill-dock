<script setup lang="ts">
import { ArrowLeft, ArrowRight, FileArchive, FileText, FolderOpen } from '@lucide/vue'
import { computed, reactive, ref } from 'vue'
import { request } from '../api'
import ActionButton from './ActionButton.vue'
import GlassGlyph from './GlassGlyph.vue'
import ModalFrame from './ModalFrame.vue'
import StepTrack from './StepTrack.vue'
import { errorMessage, formatBytes, type LibraryEntry, type PreparedImport } from '../types'

const emit = defineEmits<{ close: []; saved: [entries: LibraryEntry[]] }>()
const preview = ref<PreparedImport | null>(null)
const selected = reactive<Record<string, boolean>>({})
const mode = reactive<Record<string, 'copy' | 'update'>>({})
const error = ref('')
const busy = ref(false)
const dragging = ref(false)
const count = computed(() => preview.value?.prepared.filter(item => selected[item.token]).length ?? 0)

async function prepare(load: () => Promise<PreparedImport | null>) {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    const next = await load()
    if (!next) return
    for (const item of next.prepared) {
      selected[item.token] = true
      mode[item.token] = 'update'
    }
    preview.value = next
  } catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
function drop(event: DragEvent) {
  dragging.value = false
  const files = event.dataTransfer?.files
  if (!files?.length) return
  if (files.length > 1) { error.value = '一次请选择一个文件或文件夹。多个技能可以打包到同一 ZIP。'; return }
  void prepare(() => request('importDrop', files[0]))
}
async function save() {
  if (!preview.value || !count.value) return
  error.value = ''
  busy.value = true
  try {
    const selection = preview.value.prepared.filter(item => selected[item.token])
      .map(item => ({ token: item.token, mode: mode[item.token] }))
    const rows = await request('saveImports', selection)
    emit('saved', rows)
  } catch (cause) { error.value = errorMessage(cause) }
  finally { busy.value = false }
}
</script>

<template>
  <ModalFrame :title="preview ? '确认导入' : '导入技能'" :busy="busy" @close="emit('close')">
    <StepTrack :labels="['选择文件', '确认内容']" :current="preview ? 1 : 0" />
    <p v-if="error" role="alert" class="notice notice--error">{{ error }}</p>
    <div v-if="!preview" class="drop-zone" :data-drag="dragging" @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="drop">
      <div class="folder-illustration" aria-hidden="true"><i></i><i></i><span><FileArchive :size="27" :stroke-width="1.5" /></span></div>
      <h3>拖入技能文件</h3><p>SKILL.md、ZIP 或完整技能文件夹</p>
      <div class="actions">
        <ActionButton :icon="FileText" :busy="busy" @click="prepare(() => request('importChoose', 'file'))">选择文件</ActionButton>
        <ActionButton :icon="FolderOpen" :disabled="busy" @click="prepare(() => request('importChoose', 'folder'))">选择文件夹</ActionButton>
      </div>
    </div>
    <template v-else>
      <p class="muted import-filename">{{ preview.filename }}</p>
      <p v-for="message in preview.errors" :key="message" class="notice">{{ message }}</p>
      <article v-for="entry in preview.prepared" :key="entry.token" class="glass-panel import-candidate">
        <label class="candidate-check"><input v-model="selected[entry.token]" type="checkbox" :aria-label="'导入 ' + entry.name" />
          <GlassGlyph icon="document" size="sm" /><span class="record-copy"><strong>{{ entry.name }}</strong><small>{{ entry.description }}</small></span></label>
        <label v-if="entry.duplicate" class="duplicate-choice">
          <span>{{ entry.unchanged ? '同名且内容相同' : '本地已有同名技能' }}</span>
          <select v-model="mode[entry.token]" :aria-label="entry.name + ' 的同名处理'">
            <option value="update">{{ entry.unchanged ? '使用现有条目' : '保存为新版本' }}</option><option value="copy">另存为副本</option>
          </select>
        </label>
        <details><summary>{{ entry.manifest.length }} 个文件 · {{ formatBytes(entry.size) }}</summary>
          <ul class="file-list"><li v-for="file in entry.manifest" :key="file.path"><FileText :size="14" /><code>{{ file.path }}</code><small>{{ formatBytes(file.bytes) }}</small></li></ul>
          <pre class="readme import-readme" tabindex="0">{{ entry.readme }}</pre>
        </details>
      </article>
    </template>
    <template #footer>
      <ActionButton v-if="preview" :disabled="busy" :icon="ArrowLeft" @click="preview = null; error = ''">返回</ActionButton>
      <ActionButton v-else :disabled="busy" @click="emit('close')">取消</ActionButton>
      <ActionButton v-if="preview" mode="primary" :busy="busy" :disabled="!count" :icon="ArrowRight" @click="save">保存到我的技能<span v-if="count > 1">（{{ count }}）</span></ActionButton>
    </template>
  </ModalFrame>
</template>
