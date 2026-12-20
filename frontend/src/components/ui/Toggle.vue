<script setup lang="ts">
import { useId } from 'vue'

const model = defineModel<boolean>({ default: false })
defineProps<{ label?: string; description?: string; disabled?: boolean }>()
const id = useId()
</script>

<template>
  <div class="flex items-start justify-between gap-4">
    <div v-if="label || description" class="min-w-0">
      <label :for="id" class="block text-sm font-medium text-slate-800">{{ label }}</label>
      <p v-if="description" class="mt-0.5 text-sm text-slate-500">{{ description }}</p>
    </div>
    <button
      :id="id"
      type="button"
      role="switch"
      :aria-checked="model"
      :disabled="disabled"
      :class="[
        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-50',
        model ? 'bg-brand-600' : 'bg-slate-300',
      ]"
      @click="model = !model"
    >
      <span :class="['inline-block size-5 rounded-full bg-white shadow transition-transform', model ? 'translate-x-5.5' : 'translate-x-0.5']" />
    </button>
  </div>
</template>
