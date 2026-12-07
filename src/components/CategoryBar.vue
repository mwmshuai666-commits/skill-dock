<script setup lang="ts">
import { ChartNoAxesCombined, CodeXml, GraduationCap, Monitor, PenTool, PiggyBank, Send, Shapes } from '@lucide/vue'
import { categoryIds, skillCategories, type CategoryFilter } from '../categories'

const category = defineModel<CategoryFilter>({ required: true })
const icons = { office: Send, desktop: Monitor, content: PenTool, finance: PiggyBank,
  career: GraduationCap, development: CodeXml, data: ChartNoAxesCombined, other: Shapes }
</script>

<template>
  <div class="category-bar" role="group" aria-label="用途分类">
    <button class="category-chip" type="button" :aria-pressed="category === 'all'" @click="category = 'all'">全部</button>
    <button v-for="id in categoryIds" :key="id" class="category-chip" type="button"
      :style="{ '--category-color': skillCategories[id].color }" :aria-pressed="category === id" @click="category = id">
      <component :is="icons[id]" :size="16" aria-hidden="true" />{{ skillCategories[id].label }}
    </button>
  </div>
</template>
