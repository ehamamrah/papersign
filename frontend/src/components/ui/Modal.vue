<script setup lang="ts">
import { ref, toRef } from 'vue'
import { X } from 'lucide-vue-next'
import { useFocusTrap } from '@/lib/useFocusTrap'

const props = withDefaults(
  defineProps<{ open: boolean; title?: string; description?: string; size?: 'sm' | 'md' | 'lg'; dismissible?: boolean }>(),
  { size: 'md', dismissible: true },
)
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLElement | null>(null)
function close() {
  if (props.dismissible) emit('close')
}
useFocusTrap(panel, toRef(props, 'open'), close)
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0"
      leave-active-class="transition duration-150 ease-in"
      leave-to-class="opacity-0"
    >
      <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
        <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" aria-hidden="true" @click="close" />
        <div
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          :class="[
            'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-pop outline-none animate-slide-up sm:animate-pop-in sm:rounded-2xl',
            { sm: 'sm:max-w-md', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl' }[size],
          ]"
        >
          <div v-if="title || dismissible" class="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
            <div class="min-w-0">
              <h2 v-if="title" class="text-lg font-semibold text-slate-900">{{ title }}</h2>
              <p v-if="description" class="mt-1 text-sm text-slate-500">{{ description }}</p>
            </div>
            <button
              v-if="dismissible"
              type="button"
              class="-mt-1 -mr-2 inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close"
              @click="close"
            >
              <X class="size-5" />
            </button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6"><slot /></div>
          <div v-if="$slots.footer" class="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4 pb-safe sm:flex-row sm:justify-end sm:px-6">
            <slot name="footer" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
