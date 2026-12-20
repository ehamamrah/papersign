<script setup lang="ts">
// Mobile: slides up from the bottom, full width. ≥ sm: centered dialog.
import { ref, toRef } from 'vue'
import { X } from 'lucide-vue-next'
import { useFocusTrap } from '@/lib/useFocusTrap'

const props = defineProps<{ open: boolean; title?: string }>()
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
useFocusTrap(panel, toRef(props, 'open'), () => emit('close'))
</script>

<template>
  <Teleport to="body">
    <Transition enter-active-class="transition duration-200" enter-from-class="opacity-0" leave-active-class="transition duration-150" leave-to-class="opacity-0">
      <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
        <div class="absolute inset-0 bg-slate-900/50" aria-hidden="true" @click="emit('close')" />
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          class="relative flex max-h-[94dvh] w-full flex-col rounded-t-3xl bg-white shadow-pop outline-none animate-slide-up sm:max-w-lg sm:animate-pop-in sm:rounded-2xl"
        >
          <div class="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" aria-hidden="true" />
          <div class="flex items-center justify-between px-5 pt-3 pb-2 sm:pt-5">
            <h2 class="text-lg font-semibold text-slate-900">{{ title }}</h2>
            <button type="button" class="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100" aria-label="Close" @click="emit('close')">
              <X class="size-5" />
            </button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pb-safe"><slot /></div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
