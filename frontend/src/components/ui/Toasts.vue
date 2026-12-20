<script setup lang="ts">
import { CheckCircle2, Info, X, XCircle } from 'lucide-vue-next'
import { useToasts } from '@/stores/toasts'
const toasts = useToasts()
</script>

<template>
  <div
    class="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 p-3 sm:top-auto sm:bottom-0 sm:items-end sm:p-6"
    aria-live="polite"
    role="status"
  >
    <TransitionGroup
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="opacity-0 -translate-y-2 sm:translate-y-2"
      leave-active-class="transition duration-150 ease-in"
      leave-to-class="opacity-0"
    >
      <div
        v-for="t in toasts.items"
        :key="t.id"
        class="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl bg-white p-4 shadow-pop ring-1 ring-slate-200"
      >
        <CheckCircle2 v-if="t.kind === 'success'" class="mt-0.5 size-5 shrink-0 text-emerald-500" />
        <XCircle v-else-if="t.kind === 'error'" class="mt-0.5 size-5 shrink-0 text-rose-500" />
        <Info v-else class="mt-0.5 size-5 shrink-0 text-brand-500" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-slate-900">{{ t.title }}</p>
          <p v-if="t.body" class="mt-0.5 text-sm text-slate-500">{{ t.body }}</p>
        </div>
        <button type="button" class="-m-1 rounded-md p-1 text-slate-400 hover:text-slate-600" aria-label="Dismiss" @click="toasts.dismiss(t.id)">
          <X class="size-4" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
