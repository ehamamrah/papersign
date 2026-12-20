<script setup lang="ts">
import { useId } from 'vue'

const model = defineModel<string>({ default: '' })
withDefaults(
  defineProps<{
    label?: string
    type?: string
    placeholder?: string
    error?: string
    hint?: string
    autocomplete?: string
    required?: boolean
    disabled?: boolean
    multiline?: boolean
    rows?: number
    maxlength?: number
    autofocus?: boolean
    inputmode?: 'text' | 'email' | 'numeric' | 'tel' | 'search' | 'url' | 'decimal' | 'none'
  }>(),
  { type: 'text', rows: 3 },
)
const id = useId()
const base =
  'block w-full rounded-lg bg-white text-[16px] text-slate-900 shadow-sm ring-1 ring-inset placeholder:text-slate-400 transition-shadow focus:outline-none focus:ring-2 disabled:bg-slate-50 disabled:text-slate-500 sm:text-sm'
</script>

<template>
  <div class="space-y-1.5">
    <label v-if="label" :for="id" class="block text-sm font-medium text-slate-700">
      {{ label }}<span v-if="required" class="text-rose-500" aria-hidden="true"> *</span>
    </label>
    <div class="relative">
      <span v-if="$slots.icon" class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
        <slot name="icon" />
      </span>
      <textarea
        v-if="multiline"
        :rows="rows"
        :id="id"
        v-model="model"
        :placeholder="placeholder"
        :autocomplete="autocomplete"
        :required="required"
        :disabled="disabled"
        :maxlength="maxlength"
        :inputmode="inputmode"
        :data-autofocus="autofocus || undefined"
        :aria-invalid="!!error || undefined"
        :aria-describedby="error || hint ? `${id}-desc` : undefined"
        :class="[base, 'px-3 py-2', $slots.icon && 'pl-9', error ? 'ring-rose-300 focus:ring-rose-500' : 'ring-slate-300 focus:ring-brand-500']"
      />
      <input
        v-else
        :type="type"
        :id="id"
        v-model="model"
        :placeholder="placeholder"
        :autocomplete="autocomplete"
        :required="required"
        :disabled="disabled"
        :maxlength="maxlength"
        :inputmode="inputmode"
        :data-autofocus="autofocus || undefined"
        :aria-invalid="!!error || undefined"
        :aria-describedby="error || hint ? `${id}-desc` : undefined"
        :class="[base, 'h-10 px-3', $slots.icon && 'pl-9', error ? 'ring-rose-300 focus:ring-rose-500' : 'ring-slate-300 focus:ring-brand-500']"
      />
    </div>
    <p v-if="error" :id="`${id}-desc`" class="text-sm text-rose-600">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-desc`" class="text-sm text-slate-500">{{ hint }}</p>
  </div>
</template>
