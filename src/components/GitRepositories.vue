<script setup lang="ts">
import { ArrowDownToLine, FolderOpen, GitBranch, Link2, Pencil, Plus, Unplug } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { request } from '../api'
import { errorMessage, formatDate, type GitRepo, type GitRepoForm } from '../types'
import ActionButton from './ActionButton.vue'
import ModalFrame from './ModalFrame.vue'

const emit = defineEmits<{ changed: []; browse: [] }>()
const repos = ref<GitRepo[]>([])
const form = ref<GitRepoForm | null>(null)
const removing = ref<GitRepo | null>(null)
const working = ref('')
const loading = ref(false)
const error = ref('')
const dialogError = ref('')
const showingToken = computed(() => form.value?.kind === 'remote' && /^\s*https:\/\//i.test(form.value.url))
const previous = computed(() => repos.value.find(repo => repo.id === form.value?.id))
const ranked = computed(() => [...repos.value].sort((a, b) => b.installs - a.installs || a.label.localeCompare(b.label)))

async function load() {
  loading.value = true
  try { repos.value = await request('gitRepos') }
  catch (cause) { error.value = errorMessage(cause) }
  finally { loading.value = false }
}
onMounted(load)

function edit(repo?: GitRepo) {
  error.value = ''
  dialogError.value = ''
  form.value = repo ? { id: repo.id, kind: repo.kind, label: repo.label, url: repo.url, ref: repo.ref,
    folder: repo.folder, username: repo.username, token: '' }
    : { kind: 'remote', label: '', url: '', ref: '', folder: '', username: '', token: '' }
}
function chooseKind(kind: GitRepoForm['kind']) {
  if (form.value && !form.value.id && form.value.kind !== kind) {
    Object.assign(form.value, { kind, url: '', username: '', token: '' })
    dialogError.value = ''
  }
}
async function pickLocal() {
  if (!form.value) return
  dialogError.value = ''
  try {
    const chosen = await request('gitChooseFolder')
    if (chosen && form.value) form.value.url = chosen
  } catch (cause) { dialogError.value = errorMessage(cause) }
}
async function save() {
  if (!form.value?.url.trim() || working.value) return
  working.value = 'save'
  dialogError.value = ''
  try {
    await request('gitSave', { ...form.value, token: form.value.token.trim() })
    form.value = null
    await load()
    emit('changed')
  } catch (cause) { dialogError.value = errorMessage(cause) }
  finally { working.value = '' }
}
async function synchronize(repo: GitRepo) {
  working.value = repo.id
  error.value = ''
  try {
    await request('gitRefresh', repo.id)
    await load()
    emit('changed')
  } catch (cause) { error.value = repo.label + ' · ' + errorMessage(cause) }
  finally { working.value = '' }
}
async function disconnect() {
  if (!removing.value) return
  working.value = 'remove'
  dialogError.value = ''
  try {
    await request('gitRemove', removing.value.id)
    removing.value = null
    await load()
    emit('changed')
  } catch (cause) { dialogError.value = errorMessage(cause) }
  finally { working.value = '' }
}
</script>

<template>
  <div class="git-section">
    <div class="git-toolbar">
      <p class="muted">连接 GitLab、GitHub 或其他 Git 仓库，将其中的技能同步到发现页。</p>
      <ActionButton mode="primary" :icon="Plus" :disabled="!!working" @click="edit()">连接 Git 仓库</ActionButton>
    </div>
    <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
    <p v-if="loading && !repos.length" class="status-line"><span class="spinner"></span>正在读取 Git 仓库</p>
    <div v-else-if="!repos.length" class="empty glass-panel">
      <GitBranch :size="32" :stroke-width="1.5" />
      <h2>连接你的技能仓库</h2>
      <p>支持 HTTPS 令牌、SSH 密钥和本机 Git 仓库。</p>
    </div>
    <template v-else>
      <div v-for="repo in ranked" :key="repo.id" class="glass-panel git-repo">
        <div class="git-repo-title">
          <div class="git-mark" aria-hidden="true"><GitBranch :size="20" /></div>
          <div class="record-copy"><strong>{{ repo.label }}</strong><small :title="repo.url">{{ repo.url }}</small></div>
          <span class="status-pill" data-state="installed">{{ repo.skillCount }} 个技能</span>
        </div>
        <div class="git-repo-meta">
          <code>{{ repo.ref || '默认分支' }}</code><code v-if="repo.folder">{{ repo.folder }}</code>
          <span>提交 {{ repo.revision.slice(0, 8) }}</span>
          <span>同步于 {{ formatDate(repo.syncedAt) }}</span>
          <span>{{ repo.installs }} 次本机安装</span>
          <span v-if="repo.skipped">{{ repo.skipped }} 个技能说明格式不完整</span>
        </div>
        <div class="actions">
          <ActionButton :icon="ArrowDownToLine" :busy="working === repo.id" :disabled="!!working" @click="synchronize(repo)">拉取更新</ActionButton>
          <button class="text-action" type="button" :disabled="!!working" @click="edit(repo)"><Pencil :size="14" />编辑</button>
          <button class="text-action" type="button" :disabled="!!working" @click="removing = repo; dialogError = ''"><Unplug :size="14" />断开</button>
        </div>
      </div>
      <div class="load-row"><ActionButton mode="quiet" :icon="Link2" @click="emit('browse')">浏览已连接的 Git 技能</ActionButton></div>
    </template>
  </div>
  <ModalFrame v-if="form" :title="form.id ? '编辑 Git 仓库' : '连接 Git 仓库'" :busy="!!working" @close="form = null">
    <form id="git-connection-form" class="git-form" @submit.prevent="save">
      <p v-if="dialogError" class="notice notice--error" role="alert">{{ dialogError }}</p>
      <div v-if="!form.id" class="detail-tabs" aria-label="Git 连接类型">
        <button type="button" :aria-pressed="form.kind === 'remote'" @click="chooseKind('remote')">远程仓库</button>
        <button type="button" :aria-pressed="form.kind === 'local'" @click="chooseKind('local')">本机仓库</button>
      </div>
      <label class="git-field">
        <span>{{ form.kind === 'local' ? 'Git 仓库目录' : '克隆地址' }}</span>
        <span v-if="form.kind === 'local'" class="git-pick-local">
          <input v-model="form.url" placeholder="选择已克隆的 Git 仓库" readonly />
          <ActionButton v-if="!form.id" :icon="FolderOpen" :disabled="!!working" @click="pickLocal">浏览</ActionButton>
        </span>
        <input v-else v-model="form.url" type="text" maxlength="600" placeholder="https://gitlab.example.com/team/skills.git"
          autocomplete="off" spellcheck="false" :readonly="!!form.id" :disabled="!!working" required />
      </label>
      <div class="git-field-grid">
        <label class="git-field"><span>显示名称</span><input v-model="form.label" placeholder="使用仓库名" maxlength="80" :disabled="!!working" /></label>
        <label class="git-field"><span>分支或标签</span><input v-model="form.ref" placeholder="使用仓库默认分支" maxlength="200" :disabled="!!working" spellcheck="false" /></label>
      </div>
      <label class="git-field"><span>技能子目录</span><input v-model="form.folder" placeholder="留空扫描仓库，例如 skills/team" maxlength="230" :disabled="!!working" spellcheck="false" /></label>
      <template v-if="showingToken">
        <label class="git-field"><span>访问令牌</span><input v-model="form.token" type="password" maxlength="2048" autocomplete="new-password"
          :placeholder="previous?.hasToken ? '已加密保存，留空继续使用' : '私有 HTTPS 仓库的读取令牌'" :disabled="!!working || form.clearToken" /></label>
        <label v-if="previous?.hasToken" class="inline-check"><input v-model="form.clearToken" type="checkbox" :disabled="!!working" />移除已保存令牌</label>
        <details class="git-cert-help">
          <summary>用户名和令牌权限</summary>
          <label class="git-field"><span>Git 用户名</span><input v-model="form.username" placeholder="使用托管服务的默认用户名" maxlength="100" :disabled="!!working" autocomplete="off" /></label>
          <p>GitLab 令牌需要 read_repository 权限。GitHub 细粒度令牌需要目标仓库的 Contents 读取权限。</p>
        </details>
      </template>
      <p v-if="working === 'save'" class="status-line" role="status"><span class="spinner"></span>正在拉取和检查技能目录</p>
    </form>
    <template #footer>
      <ActionButton :disabled="!!working" @click="form = null">取消</ActionButton>
      <ActionButton mode="primary" :icon="ArrowDownToLine" type="submit" form="git-connection-form"
        :busy="working === 'save'" :disabled="!form.url.trim()">保存并拉取</ActionButton>
    </template>
  </ModalFrame>
  <ModalFrame v-if="removing" :title="'断开 ' + removing.label" :busy="!!working" @close="removing = null">
    <p class="muted">将移除此仓库的连接、令牌和同步副本。</p>
    <p v-if="dialogError" class="notice notice--error" role="alert">{{ dialogError }}</p>
    <template #footer>
      <ActionButton :disabled="!!working" @click="removing = null">取消</ActionButton>
      <ActionButton mode="danger" :busy="working === 'remove'" @click="disconnect">确认断开</ActionButton>
    </template>
  </ModalFrame>
</template>
