<script setup lang="ts">
import { Boxes, FolderClosed, Search, Settings2 } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { pageNames, type Page } from '../types'

const page = defineModel<Page>({ required: true })
const entries = [
  { page: 'discover', icon: Search }, { page: 'library', icon: FolderClosed },
  { page: 'installed', icon: Boxes }, { page: 'settings', icon: Settings2 },
] as const
const dock = ref<HTMLElement>()
const goo = ref<HTMLElement>()
const index = computed(() => entries.findIndex(entry => entry.page === page.value))
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let observer: ResizeObserver | undefined
const position = ref(0)
function centerOf(i: number) {
  const button = dock.value?.querySelectorAll('button')[i]
  if (!button || !dock.value) return 0
  const rect = button.getBoundingClientRect()
  return rect.top + rect.height / 2 - dock.value.getBoundingClientRect().top - dock.value.clientTop
}
function realign() { position.value = centerOf(index.value) }

watch(index, async (to, from) => {
  await nextTick()
  const next = centerOf(to)
  const previous = centerOf(from)
  position.value = next
  if (!goo.value || !previous || reduced.matches) return
  const width = dock.value?.clientWidth ?? 60
  for (let i = 0; i < 6; i++) {
    const particle = document.createElement('span')
    particle.className = 'nav-particle'
    goo.value.append(particle)
    const x = width / 2
    const midY = (previous + next) / 2 + (i - 2.5) * 10
    const motion = particle.animate([
      { transform: 'translate(' + x + 'px,' + previous + 'px) scale(.5)', opacity: .9 },
      { transform: 'translate(' + (x + (i % 2 ? 1 : -1) * (10 + i * 2)) + 'px,' + midY + 'px) scale(1.1)', opacity: .85, offset: .52 },
      { transform: 'translate(' + x + 'px,' + next + 'px) scale(.2)', opacity: 0 },
    ], { duration: 345 + i * 19, easing: 'cubic-bezier(.2,.8,.3,1)' })
    motion.onfinish = () => particle.remove()
  }
})
onMounted(() => {
  realign()
  observer = new ResizeObserver(realign)
  if (dock.value) observer.observe(dock.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <nav aria-label="主导航" class="dock-zone">
    <svg width="0" height="0" class="dock-filter" focusable="false" aria-hidden="true">
      <defs>
        <filter id="skill-dock-goo" x="-70%" y="-20%" width="240%" height="140%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
          <feColorMatrix in="blur" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 17 -7" />
        </filter>
      </defs>
    </svg>
    <div ref="dock" class="dock" :style="{ '--nav-y': position + 'px' }">
      <div ref="goo" class="nav-goo" aria-hidden="true"><span class="nav-goo-core"></span></div>
      <span class="nav-ring" aria-hidden="true"></span>
      <div v-for="entry in entries" :key="entry.page" class="dock-option">
        <button type="button" :aria-label="pageNames[entry.page]" :aria-current="page === entry.page ? 'page' : undefined" @click="page = entry.page">
          <component :is="entry.icon" :size="19" :stroke-width="1.8" />
        </button>
        <span class="dock-tooltip" aria-hidden="true">{{ pageNames[entry.page] }}</span>
      </div>
    </div>
  </nav>
</template>
