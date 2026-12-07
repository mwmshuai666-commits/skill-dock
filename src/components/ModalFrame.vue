<script setup lang="ts">
import { X } from '@lucide/vue'
import { onBeforeUnmount, onMounted, useId, useTemplateRef } from 'vue'

withDefaults(defineProps<{ title: string; drawer?: boolean; busy?: boolean }>(), { drawer: false, busy: false })
const emit = defineEmits<{ close: [] }>()
const label = useId()
const refDialog = useTemplateRef<HTMLDialogElement>('dialog')
let previouslyFocused: HTMLElement | null
onMounted(() => {
  previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
  refDialog.value?.showModal()
})
onBeforeUnmount(() => {
  refDialog.value?.close()
  if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true })
})
</script>

<template>
  <dialog ref="dialog" class="modal glass-panel" :class="{ drawer }" :aria-labelledby="label"
    @cancel.prevent="!busy && emit('close')" @click.self="!busy && emit('close')">
    <div class="modal-inner">
      <header class="modal-head">
        <div>
          <h2 :id="label">{{ title }}</h2>
          <slot name="subtitle" />
        </div>
        <button type="button" class="icon-btn" :disabled="busy" aria-label="关闭" @click="emit('close')"><X :size="19" /></button>
      </header>
      <div class="modal-body"><slot /></div>
      <footer v-if="$slots.footer" class="modal-foot"><slot name="footer" /></footer>
    </div>
  </dialog>
</template>
