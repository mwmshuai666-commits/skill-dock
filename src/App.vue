<script setup lang="ts">
import { Check, CircleAlert, Trash2 } from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, provide, readonly, ref, shallowRef, watch } from 'vue'
import { request } from './api'
import ActionButton from './components/ActionButton.vue'
import DetailSheet from './components/DetailSheet.vue'
import DockNav from './components/DockNav.vue'
import ImportDialog from './components/ImportDialog.vue'
import InstallDialog from './components/InstallDialog.vue'
import QuickInstallDialog from './components/QuickInstallDialog.vue'
import ModalFrame from './components/ModalFrame.vue'
import DiscoverPage from './pages/DiscoverPage.vue'
import InstalledPage from './pages/InstalledPage.vue'
import LibraryPage from './pages/LibraryPage.vue'
import SettingsPage from './pages/SettingsPage.vue'
import { defaultThemeColor, themeColorKey } from './theme'
import {
  errorMessage, installAgentLabel, usableInstallTarget, type BundleDetail, type Detail, type InstallRecord, type LibraryEntry,
  type Locations, type Page, type SettingsTab, type Skill, type SourceStatus, type Target,
} from './types'

const page = ref<Page>('discover')
const settingsTab = ref<SettingsTab>('agents')
const gitCatalogRevision = ref(0)
const browseGitRequests = ref(0)
const initialItems = shallowRef<Skill[]>([])
const favorites = shallowRef<Skill[]>([])
const recentlyViewed = shallowRef<Skill[]>([])
const savingFavorite = ref(false)
const statuses = shallowRef<SourceStatus[]>([])
const locations = shallowRef<Locations | null>(null)
const version = ref('')
const themeColor = ref(defaultThemeColor)
provide(themeColorKey, readonly(themeColor))
const themeBusy = ref(false)
const startup = ref('')
const checkingSources = ref(false)
const checkingLocations = ref(false)
const scroll = ref<HTMLElement>()

const library = shallowRef<LibraryEntry[]>([])
const libraryLoading = ref(false)
const libraryError = ref('')
const records = shallowRef<InstallRecord[]>([])
const recordsLoading = ref(false)
const recordsError = ref('')
const warnings = ref<string[]>([])

const panel = ref<'detail' | 'import' | 'install' | 'quick-install' | 'remove' | null>(null)
const quickInstalling = ref('')
const pendingQuick = shallowRef<Skill | null>(null)
const quickTargets = shallowRef<Target[]>([])
const quickError = ref('')
const quickTargetName = computed(() => locations.value?.targets.find(target => target.id === locations.value?.quickTarget)?.agentName ?? '')
const detail = shallowRef<Detail | null>(null)
const selected = shallowRef<Skill | null>(null)
const installing = computed(() => detail.value?.kind === 'bundle' ? detail.value : null)
const detailBusy = ref(false)
const detailError = ref('')
const exporting = ref(false)
const savingRemote = ref(false)
const saveError = ref('')
const savedCopy = shallowRef<{ hash: string; entry: LibraryEntry } | null>(null)
const pendingRemoval = shallowRef<InstallRecord | null>(null)
const removalBusy = ref(false)
const removalError = ref('')
let detailAttempt = 0
let viewAttempt = 0
let retryDetail: (() => Promise<Detail>) | undefined

const feedback = ref<{ text: string; error: boolean } | null>(null)
let feedbackTimeout: ReturnType<typeof setTimeout> | undefined
function announce(text: string, error = false) {
  feedback.value = { text, error }
  clearTimeout(feedbackTimeout)
  feedbackTimeout = setTimeout(() => { feedback.value = null }, error ? 6500 : 4000)
}

function updateStatuses(incoming: SourceStatus[]) {
  const map = new Map(statuses.value.map(status => [status.source, status]))
  incoming.forEach(status => map.set(status.source, status))
  statuses.value = [...map.values()]
}
async function testSources() {
  checkingSources.value = true
  try { updateStatuses((await request('search', { query: '', source: 'all', force: true })).statuses) }
  catch (cause) { announce(errorMessage(cause), true) }
  finally { checkingSources.value = false }
}
async function refreshLocations() {
  checkingLocations.value = true
  try { locations.value = await request('targets') }
  catch (cause) { announce(errorMessage(cause), true) }
  finally { checkingLocations.value = false }
}
async function changeLocation(key: string, reset = false) {
  try {
    const next = reset ? await request('resetLocation', key) : await request('chooseLocation', key)
    if (next) { locations.value = next; announce('安装位置已更新') }
  } catch (cause) { announce(errorMessage(cause), true) }
}
async function changeQuickTarget(id: string | null) {
  try { locations.value = await request('setQuickTarget', id) }
  catch (cause) { announce(errorMessage(cause), true) }
}
async function loadLibrary() {
  libraryLoading.value = true
  libraryError.value = ''
  try { library.value = await request('library') }
  catch (cause) { libraryError.value = errorMessage(cause) }
  finally { libraryLoading.value = false }
}
let scanAttempt = 0
async function scanRecords() {
  const attempt = ++scanAttempt
  recordsLoading.value = true
  recordsError.value = ''
  try {
    const scanned = await request('scanInstalled')
    if (attempt !== scanAttempt) return
    records.value = scanned.items
    warnings.value = scanned.warnings
  } catch (cause) {
    if (attempt === scanAttempt) recordsError.value = errorMessage(cause)
  } finally {
    if (attempt === scanAttempt) recordsLoading.value = false
  }
}
watch(page, next => {
  scroll.value?.scrollTo({ top: 0 })
  if (next === 'library') void loadLibrary()
  if (next === 'installed') void scanRecords()
  if (next === 'settings') void refreshLocations()
})
onMounted(async () => {
  try {
    const data = await request('bootstrap')
    initialItems.value = data.items
    favorites.value = data.favorites
    recentlyViewed.value = data.recentlyViewed
    version.value = data.version
    applyTheme(data.themeColor)
    if (data.repair.length) startup.value = data.repair.join('\n')
    locations.value = await request('targets')
  } catch (cause) { startup.value = errorMessage(cause) }
})
onBeforeUnmount(() => clearTimeout(feedbackTimeout))

function applyTheme(color: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return
  themeColor.value = color
  document.documentElement.style.setProperty('--theme', color)
}
async function changeTheme(color: string) {
  themeBusy.value = true
  try { applyTheme(await request('setThemeColor', color)) }
  catch (cause) { announce(errorMessage(cause), true) }
  finally { themeBusy.value = false }
}

function closePanel() {
  detailAttempt++
  panel.value = null
}
async function loadDetail(load: () => Promise<Detail>, item: Skill | null = null) {
  const attempt = ++detailAttempt
  panel.value = 'detail'
  selected.value = item
  detail.value = null
  detailBusy.value = true
  detailError.value = ''
  saveError.value = ''
  retryDetail = load
  try {
    const value = await load()
    if (attempt === detailAttempt) detail.value = value
  } catch (cause) {
    if (attempt === detailAttempt) detailError.value = errorMessage(cause)
  } finally {
    if (attempt === detailAttempt) detailBusy.value = false
  }
}
async function recordView(skill: Skill) {
  const attempt = ++viewAttempt
  try {
    const items = await request('recordView', skill.id)
    if (attempt === viewAttempt) recentlyViewed.value = items
  } catch (cause) { if (attempt === viewAttempt) announce(errorMessage(cause), true) }
}
function openRemote(skill: Skill) {
  void recordView(skill)
  void loadDetail(() => request('remoteDetail', skill.id), skill)
}
async function installDirectly(skill: Skill, target: string, remember = false) {
  const result = await request('quickInstall', skill.id, target, remember)
  if (result.status === 'error') throw new Error(result.message)
  if (remember && locations.value) locations.value = { ...locations.value, quickTarget: target }
  if (panel.value === 'quick-install') closePanel()
  if (skill.sources.includes('git-connected')) gitChanged()
  if (page.value === 'installed') void scanRecords()
  announce(result.status === 'unchanged' ? result.message : '已安装到 ' + result.label)
}

async function beginQuickInstall(skill: Skill) {
  if (quickInstalling.value) return
  quickInstalling.value = skill.id
  quickError.value = ''
  try {
    const current = await request('targets')
    locations.value = current
    const candidates = current.targets.filter(target => usableInstallTarget(target) && skill.agents.includes(target.agent))
    const preferred = candidates.find(target => target.id === current.quickTarget)
    if (preferred) await installDirectly(skill, preferred.id)
    else if (candidates.length === 1 && candidates[0].detected) await installDirectly(skill, candidates[0].id)
    else {
      pendingQuick.value = skill
      quickTargets.value = candidates
      panel.value = 'quick-install'
    }
  } catch (cause) { announce(errorMessage(cause), true) }
  finally { quickInstalling.value = '' }
}

async function confirmQuickInstall(target: string, remember: boolean) {
  const skill = pendingQuick.value
  if (!skill || quickInstalling.value) return
  quickInstalling.value = skill.id
  quickError.value = ''
  try { await installDirectly(skill, target, remember) }
  catch (cause) { quickError.value = errorMessage(cause) }
  finally { quickInstalling.value = '' }
}
async function setFavorite(skill: Skill, enabled: boolean) {
  if (savingFavorite.value) return
  savingFavorite.value = true
  try { favorites.value = await request('setFavorite', skill.id, enabled) }
  catch (cause) { announce(errorMessage(cause), true) }
  finally { savingFavorite.value = false }
}
function openLibrary(entry: LibraryEntry) { void loadDetail(() => request('libraryDetail', entry.id)) }
function viewRevision(bundle: BundleDetail, hash: string) {
  if (bundle.libraryId) void loadDetail(() => request('libraryDetail', bundle.libraryId!, hash), bundle.item)
}
function showUpdate(row: InstallRecord) { void loadDetail(() => request('previewUpdate', row.id)) }
function showInstall(bundle: BundleDetail) { detail.value = bundle; panel.value = 'install' }
function manageGit() { settingsTab.value = 'git'; page.value = 'settings' }
function browseGit() { browseGitRequests.value++; page.value = 'discover' }
function gitChanged() { gitCatalogRevision.value++ }
function completedInstall() {
  if (installing.value?.item.sources.includes('git-connected')) gitChanged()
  if (page.value === 'installed') void scanRecords()
}
function showRecords() {
  closePanel()
  if (page.value === 'installed') void scanRecords()
  else page.value = 'installed'
}
function saved(entries: LibraryEntry[]) {
  closePanel()
  if (page.value === 'library') void loadLibrary()
  else page.value = 'library'
  announce('已保存 ' + entries.length + ' 个技能')
}
async function exportBundle(bundle: BundleDetail) {
  exporting.value = true
  try { if (await request('exportBundle', bundle.token)) announce('已导出技能 ZIP') }
  catch (cause) { announce(errorMessage(cause), true) }
  finally { exporting.value = false }
}
async function saveRemote(bundle: BundleDetail) {
  if (savingRemote.value) return
  savingRemote.value = true
  saveError.value = ''
  try {
    const entry = await request('saveRemote', bundle.token)
    savedCopy.value = { hash: bundle.hash, entry }
    if (page.value === 'library') void loadLibrary()
  } catch (cause) { saveError.value = errorMessage(cause) }
  finally { savingRemote.value = false }
}
async function openExternal(url: string) {
  try { await request('openExternal', url) } catch (cause) { announce(errorMessage(cause), true) }
}
async function openFolder(row: InstallRecord) {
  try { await request('openInstalled', row.id) } catch (cause) { announce(errorMessage(cause), true) }
}
async function copyPath(row: InstallRecord) {
  try { await request('copyInstalledPath', row.id); announce('已复制安装路径') }
  catch (cause) { announce(errorMessage(cause), true) }
}
async function copyPlugin(id: string) {
  try { await request('copyPlugin', id); announce('已复制安装命令') }
  catch (cause) { announce(errorMessage(cause), true) }
}
function askRemove(row: InstallRecord) {
  pendingRemoval.value = row
  removalError.value = ''
  panel.value = 'remove'
}
async function removeSkill() {
  if (!pendingRemoval.value || removalBusy.value) return
  removalBusy.value = true
  try {
    await request('removeInstall', pendingRemoval.value.id)
    closePanel()
    void scanRecords()
    announce('已移除此目标的安装')
  } catch (cause) { removalError.value = errorMessage(cause) }
  finally { removalBusy.value = false }
}
</script>

<template>
  <div class="app-shell">
    <div class="window-drag-zone" aria-hidden="true"></div>
    <DockNav v-model="page" />
    <main ref="scroll" class="workspace" tabindex="-1">
      <div class="workspace-inner">
        <p v-if="startup" role="alert" class="notice notice--error startup">{{ startup }}</p>
        <KeepAlive>
          <DiscoverPage v-if="page === 'discover'" :initial-items="initialItems" :favorites="favorites" :recently-viewed="recentlyViewed"
            :saving-favorite="savingFavorite" :git-revision="gitCatalogRevision" :browse-git="browseGitRequests"
            :quick-installing="quickInstalling" :quick-target-name="quickTargetName" @quick-install="beginQuickInstall"
            @open="openRemote" @favorite="setFavorite" @import="panel = 'import'" @statuses="updateStatuses" @manage-git="manageGit" />
          <LibraryPage v-else-if="page === 'library'" :entries="library" :loading="libraryLoading" :error="libraryError" @open="openLibrary" @retry="loadLibrary" @import="panel = 'import'" />
          <InstalledPage v-else-if="page === 'installed'" :records="records" :loading="recordsLoading" :error="recordsError" :warnings="warnings"
            @refresh="scanRecords" @discover="page = 'discover'" @update="showUpdate" @remove="askRemove" @folder="openFolder" @copy-path="copyPath" />
          <SettingsPage v-else v-model="settingsTab" :locations="locations" :statuses="statuses" :loading="checkingLocations" :checking-sources="checkingSources" :version="version" :theme-color="themeColor" :theme-busy="themeBusy"
            @choose="changeLocation" @reset="changeLocation($event, true)" @check="testSources" @scan="refreshLocations" @external="openExternal"
            @git-changed="gitChanged" @browse-git="browseGit" @theme="changeTheme" @quick-target="changeQuickTarget" />
        </KeepAlive>
      </div>
    </main>
  </div>
  <DetailSheet v-if="panel === 'detail'" :detail="detail" :pending="selected" :loading="detailBusy" :error="detailError" :exporting="exporting"
    :saving="savingRemote" :saved="!!savedCopy && installing?.hash === savedCopy.hash" :save-error="saveError"
    @close="closePanel" @retry="retryDetail && loadDetail(retryDetail, selected)" @open="openRemote" @install="showInstall" @external="openExternal"
    @save="saveRemote" @open-saved="savedCopy && openLibrary(savedCopy.entry)" @export="exportBundle" @revision="viewRevision" @copy="copyPlugin" />
  <ImportDialog v-if="panel === 'import'" @close="closePanel" @saved="saved" />
  <InstallDialog v-if="panel === 'install' && installing" :detail="installing" @close="closePanel" @back="panel = 'detail'" @records="showRecords"
    @installed="completedInstall" />
  <QuickInstallDialog v-if="panel === 'quick-install' && pendingQuick" :skill="pendingQuick" :targets="quickTargets"
    :busy="!!quickInstalling" :error="quickError" @close="closePanel" @install="confirmQuickInstall" />
  <ModalFrame v-if="panel === 'remove' && pendingRemoval" :title="'卸载 ' + pendingRemoval.title" :busy="removalBusy" @close="closePanel">
    <p>{{ installAgentLabel(pendingRemoval) }} · {{ pendingRemoval.sharedAgents ? '共享项目目录' : pendingRemoval.scope }}</p>
    <code class="block-path">{{ pendingRemoval.path }}</code>
    <p v-if="removalError" role="alert" class="notice notice--error">{{ removalError }}</p>
    <template #footer><ActionButton :disabled="removalBusy" @click="closePanel">取消</ActionButton>
      <ActionButton mode="danger" :busy="removalBusy" :icon="Trash2" @click="removeSkill">确认卸载</ActionButton></template>
  </ModalFrame>
  <Transition name="feedback">
    <div v-if="feedback" class="toast glass-panel" :data-error="feedback.error" role="status">
      <CircleAlert v-if="feedback.error" :size="18" /><Check v-else :size="18" /><span>{{ feedback.text }}</span>
    </div>
  </Transition>
</template>
