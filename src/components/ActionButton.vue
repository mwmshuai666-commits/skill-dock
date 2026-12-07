<script setup lang="ts">
import { inject, type Component } from 'vue'
import { defaultThemeColor, themeColorKey } from '../theme'
import SpecularButton from './vendor/SpecularButton.vue'

withDefaults(defineProps<{
  mode?: 'primary' | 'secondary' | 'quiet' | 'danger'
  icon?: Component
  disabled?: boolean
  busy?: boolean
  type?: 'button' | 'submit'
}>(), { mode: 'secondary', disabled: false, busy: false, type: 'button' })
const emit = defineEmits<{ click: [event: MouseEvent] }>()
const themeColor = inject(themeColorKey)
</script>

<template>
  <SpecularButton v-if="mode === 'primary'" class="action action--primary" :type="type" size="sm"
    :radius="24" :disabled="disabled || busy" :aria-busy="busy || undefined"
    line-color="#f8f8fb" :base-color="themeColor ?? defaultThemeColor" :glow=".7" :idle-intensity=".32" :proximity="150"
    text-color="#151226" @click="emit('click', $event)">
    <span v-if="busy" class="spinner" aria-hidden="true"></span>
    <component :is="icon" v-else-if="icon" :size="17" :stroke-width="1.9" aria-hidden="true" />
    <slot />
  </SpecularButton>
  <button v-else :type="type" class="action" :class="'action--' + mode" :disabled="disabled || busy" :aria-busy="busy || undefined" @click="emit('click', $event)">
    <span v-if="busy" class="spinner" aria-hidden="true"></span>
    <component :is="icon" v-else-if="icon" :size="17" :stroke-width="1.9" aria-hidden="true" />
    <slot />
  </button>
</template>
