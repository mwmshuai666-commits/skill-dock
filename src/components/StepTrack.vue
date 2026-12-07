<script setup lang="ts">
import { Check } from '@lucide/vue'
defineProps<{ labels: string[]; current: number }>()
</script>

<template>
  <ol class="step-track" aria-label="进度">
    <li v-for="(label, index) in labels" :key="label" :aria-current="index === current ? 'step' : undefined">
      <span aria-hidden="true"><Check v-if="index < current" :size="12" :stroke-width="2.6" /><template v-else>{{ index + 1 }}</template></span>{{ label }}
    </li>
  </ol>
</template>
