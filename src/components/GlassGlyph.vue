<script setup lang="ts">
import { Braces, FileText, Layers3, Package, Palette, Plus, Wrench } from '@lucide/vue'
import { computed } from 'vue'
import type { Tone } from '../types'

const props = withDefaults(defineProps<{ icon?: string; tone?: Tone; size?: 'sm' | 'md' | 'lg' }>(), {
  icon: 'tools', tone: 'violet', size: 'md',
})
const icons = { design: Palette, document: FileText, tools: Wrench, code: Braces, plugin: Package, layers: Layers3, add: Plus }
const glyph = computed(() => icons[props.icon as keyof typeof icons] ?? Layers3)
</script>

<template>
  <span class="glass-glyph" :data-tone="tone" :data-size="size" aria-hidden="true">
    <span class="glass-glyph__plate"></span>
    <component :is="glyph" :stroke-width="1.7" />
  </span>
</template>
