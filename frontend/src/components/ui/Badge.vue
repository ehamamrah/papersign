<script setup lang="ts">
withDefaults(defineProps<{ tone?: 'slate' | 'brand' | 'green' | 'amber' | 'red' | 'sky'; dot?: boolean }>(), { tone: 'slate' })
</script>

<template>
  <span
    :class="[
      'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset',
      {
        slate: 'bg-slate-50 text-slate-600 ring-slate-200',
        brand: 'bg-brand-50 text-brand-700 ring-brand-200',
        green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
        amber: 'bg-amber-50 text-amber-700 ring-amber-200',
        red: 'bg-rose-50 text-rose-700 ring-rose-200',
        sky: 'bg-sky-50 text-sky-700 ring-sky-200',
      }[tone],
    ]"
  >
    <span
      v-if="dot"
      :class="[
        'size-1.5 rounded-full',
        { slate: 'bg-slate-400', brand: 'bg-brand-500', green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-rose-500', sky: 'bg-sky-500' }[tone],
      ]"
    />
    <slot />
  </span>
</template>
