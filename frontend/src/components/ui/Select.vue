<script setup lang="ts" generic="T extends string | number">
import { useId } from 'vue'
import { ChevronDown } from 'lucide-vue-next'

const model = defineModel<T>({ required: true })
defineProps<{
  label?: string
  options: { value: T; label: string }[]
  error?: string
  disabled?: boolean
  size?: 'sm' | 'md'
}>()
const id = useId()
</script>

<template>
  <div class="space-y-1.5">
    <label v-if="label" :for="id" class="block text-sm font-medium text-slate-700">{{ label }}</label>
    <div class="relative">
      <select
        :id="id"
        v-model="model"
        :disabled="disabled"
        :class="[
          'block w-full appearance-none rounded-lg bg-white pr-9 pl-3 text-base text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 focus:ring-2 focus:ring-brand-500 focus:outline-none disabled:bg-slate-50 sm:text-sm',
          size === 'sm' ? 'h-8' : 'h-10',
        ]"
      >
        <option v-for="o in options" :key="String(o.value)" :value="o.value">{{ o.label }}</option>
      </select>
      <ChevronDown class="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400" />
    </div>
    <p v-if="error" class="text-sm text-rose-600">{{ error }}</p>
  </div>
</template>
