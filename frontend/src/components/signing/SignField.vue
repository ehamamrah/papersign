<script setup lang="ts">
import { computed } from 'vue'
import { Check, PenLine } from 'lucide-vue-next'
import type { Field } from '@/api/types'
import { fieldIcon, fieldPlaceholder } from '@/lib/fields'
import { boxStyle } from '@/lib/geometry'

const props = defineProps<{
  field: Field
  value: string
  pageHeight: number
  pageWidth: number
  highlighted: boolean
  error?: string
  /** inline inputs (fine pointer, enough room) vs. tap-to-open sheet */
  inline: boolean
}>()
const emit = defineEmits<{ activate: []; input: [value: string]; focusField: [] }>()

const t = computed(() => props.field.field_type)
const filled = computed(() => (t.value === 'checkbox' ? props.value === 'true' : !!props.value))
const isSig = computed(() => t.value === 'signature' || t.value === 'initials')
const heightPx = computed(() => props.field.height * props.pageHeight)
const compact = computed(() => props.field.width * props.pageWidth < 64)
const fontSize = computed(() => `${Math.max(9, Math.min(heightPx.value * 0.6, 20))}px`)
const label = computed(() => props.field.label || fieldPlaceholder[t.value])
const displayDate = computed(() => {
  if (t.value !== 'date' || !props.value) return props.value
  const [y, m, d] = props.value.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
})
const ring = computed(() =>
  props.error ? 'ring-2 ring-rose-500' : filled.value ? 'ring-1 ring-emerald-500/60' : props.field.required ? 'ring-2 ring-brand-500' : 'ring-1 ring-slate-400',
)
const a11yLabel = computed(() => `${label.value || t.value}${props.field.required ? ' (required)' : ' (optional)'}${filled.value ? ', completed' : ''}`)
</script>

<template>
  <div
    :id="`field-${field.id}`"
    :class="['absolute rounded-[3px] transition-shadow', highlighted && 'z-10 animate-pulse-ring']"
    :style="boxStyle(field)"
  >
    <!-- Checkbox -->
    <button
      v-if="t === 'checkbox'"
      type="button"
      role="checkbox"
      :aria-checked="value === 'true'"
      :aria-label="a11yLabel"
      :class="[
        'relative flex h-full w-full items-center justify-center rounded-[3px] bg-white/90',
        ring,
        'after:absolute after:top-1/2 after:left-1/2 after:size-11 after:-translate-x-1/2 after:-translate-y-1/2',
      ]"
      @click="emit('input', value === 'true' ? 'false' : 'true'), emit('focusField')"
    >
      <Check v-if="value === 'true'" class="h-[85%] w-[85%] text-slate-900" :stroke-width="3.5" />
    </button>

    <!-- Signature / initials -->
    <button
      v-else-if="isSig"
      type="button"
      :aria-label="a11yLabel"
      :class="[
        'relative flex h-full w-full items-center justify-center overflow-hidden rounded-[3px]',
        filled ? 'bg-transparent hover:bg-brand-50/40' : 'bg-brand-50/90 hover:bg-brand-100/90',
        ring,
        'after:absolute after:inset-x-0 after:top-1/2 after:min-h-11 after:-translate-y-1/2',
      ]"
      @click="emit('activate')"
    >
      <img v-if="filled" :src="value" alt="" class="h-full w-full object-contain" />
      <span v-else class="flex items-center gap-1 px-1 font-semibold text-brand-700" :style="{ fontSize }">
        <PenLine class="size-[1.1em] shrink-0" />
        <span v-if="!compact" class="truncate">{{ field.label || (t === 'initials' ? 'Initial' : 'Sign') }}</span>
      </span>
    </button>

    <!-- Text-like: inline input on desktop -->
    <input
      v-else-if="inline"
      :type="t === 'date' ? 'date' : t === 'email' ? 'email' : 'text'"
      :value="value"
      :placeholder="label"
      :aria-label="a11yLabel"
      :required="field.required"
      maxlength="1000"
      :class="['h-full w-full rounded-[3px] bg-white/90 px-1 text-slate-900 placeholder:text-brand-400 focus:bg-white focus:ring-2 focus:ring-brand-500 focus:outline-none', ring]"
      :style="{ fontSize }"
      @input="emit('input', ($event.target as HTMLInputElement).value)"
      @focus="emit('focusField')"
    />

    <!-- Text-like: tap to edit in a sheet on touch devices -->
    <button
      v-else
      type="button"
      :aria-label="a11yLabel"
      :class="[
        'relative flex h-full w-full items-center gap-1 overflow-hidden rounded-[3px] px-1 text-left',
        filled ? 'bg-white/80' : 'bg-brand-50/90',
        ring,
        'after:absolute after:inset-x-0 after:top-1/2 after:min-h-11 after:-translate-y-1/2',
      ]"
      :style="{ fontSize }"
      @click="emit('activate')"
    >
      <template v-if="filled"><span class="truncate text-slate-900">{{ displayDate }}</span></template>
      <template v-else>
        <component :is="fieldIcon[t]" class="size-[1em] shrink-0 text-brand-500" />
        <span class="truncate font-medium text-brand-600">{{ label }}</span>
      </template>
    </button>

    <span v-if="field.required && !filled" class="pointer-events-none absolute -top-1.5 -right-1.5 flex size-3.5 items-center justify-center rounded-full bg-brand-600 text-[9px] leading-none font-bold text-white" aria-hidden="true">*</span>
  </div>
</template>
