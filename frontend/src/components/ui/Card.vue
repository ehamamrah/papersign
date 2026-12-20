<script setup lang="ts">
withDefaults(defineProps<{ padded?: boolean; title?: string; description?: string }>(), { padded: true })
</script>

<template>
  <section class="rounded-xl bg-white shadow-card ring-1 ring-slate-200/70">
    <header v-if="title || $slots.actions" class="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4">
      <div class="min-w-0">
        <h2 class="text-[15px] font-semibold text-slate-900">{{ title }}</h2>
        <p v-if="description" class="mt-0.5 text-sm text-slate-500">{{ description }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-2"><slot name="actions" /></div>
    </header>
    <div :class="padded && 'p-5'"><slot /></div>
  </section>
</template>
