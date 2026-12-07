<script setup lang="ts">
import { BookOpen, Bot, ChevronLeft, ChevronRight, CodeXml, Heart, ListChecks, MessageCircle, PenTool, PiggyBank, Plug, Search, Settings2, Shapes, Shield, Zap } from '@lucide/vue'
import { onMounted, onUnmounted, ref } from 'vue'
import { categoryIds, skillCategories, type CategoryFilter } from '../categories'

const category = defineModel<CategoryFilter>({ required: true })
const strip = ref<HTMLElement>()
const canGoBack = ref(false)
const canGoForward = ref(false)
const icons = {
  integrations: Plug, automation: Zap, research: Search, development: CodeXml,
  productivity: ListChecks, communication: MessageCircle, creative: PenTool, knowledge: BookOpen,
  agents: Bot, operations: Settings2, security: Shield, finance: PiggyBank, lifestyle: Heart, other: Shapes,
}

function measure() {
  if (!strip.value) return
  const { scrollLeft, clientWidth, scrollWidth } = strip.value
  canGoBack.value = scrollLeft > 1
  canGoForward.value = scrollLeft + clientWidth < scrollWidth - 1
}
function move(direction: number) {
  if (!strip.value) return
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  strip.value.scrollBy({ left: direction * Math.max(140, strip.value.clientWidth - 100), behavior: reducedMotion ? 'auto' : 'smooth' })
}
let observer: ResizeObserver | undefined
onMounted(() => {
  if (!strip.value) return
  observer = new ResizeObserver(measure)
  observer.observe(strip.value)
  measure()
})
onUnmounted(() => observer?.disconnect())
</script>

<template>
  <div class="category-bar">
    <button v-show="canGoBack" class="icon-btn category-scroll" type="button" aria-label="查看前面的分类" @click="move(-1)"><ChevronLeft :size="16" /></button>
    <div ref="strip" class="category-strip" role="group" aria-label="用途分类" @scroll.passive="measure">
      <button class="category-chip" type="button" :aria-pressed="category === 'all'" @click="category = 'all'">全部分类</button>
      <button v-for="id in categoryIds" :key="id" class="category-chip" type="button"
        :style="{ '--category-color': skillCategories[id].color }" :aria-pressed="category === id" @click="category = id">
        <component :is="icons[id]" :size="16" aria-hidden="true" />{{ skillCategories[id].label }}
      </button>
    </div>
    <button v-show="canGoForward" class="icon-btn category-scroll" type="button" aria-label="查看后面的分类" @click="move(1)"><ChevronRight :size="16" /></button>
  </div>
</template>
