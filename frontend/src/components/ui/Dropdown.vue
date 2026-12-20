<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
withDefaults(defineProps<{ align?: 'left' | 'right'; placement?: 'bottom' | 'top' }>(), { align: 'right', placement: 'bottom' })
const open = ref(false)
const root = ref<HTMLElement | null>(null)
function onDoc(e: MouseEvent) {
  if (root.value && !root.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false
}
onMounted(() => {
  document.addEventListener('mousedown', onDoc)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDoc)
  document.removeEventListener('keydown', onKey)
})
const close = () => (open.value = false)
</script>

<template>
  <div ref="root" class="relative">
    <slot name="trigger" :open="open" :toggle="() => (open = !open)" />
    <Transition enter-active-class="transition duration-100" enter-from-class="opacity-0 scale-95" leave-active-class="transition duration-75" leave-to-class="opacity-0 scale-95">
      <div
        v-if="open"
        role="menu"
        :class="[
          'absolute z-40 min-w-48 rounded-xl bg-white p-1 shadow-pop ring-1 ring-slate-200',
          align === 'right' ? 'right-0' : 'left-0',
          placement === 'top' ? 'bottom-full mb-2 origin-bottom' : 'top-full mt-2 origin-top',
        ]"
        @click="close"
      >
        <slot :close="close" />
      </div>
    </Transition>
  </div>
</template>
