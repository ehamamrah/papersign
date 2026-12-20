<script setup lang="ts">
withDefaults(defineProps<{ withText?: boolean; light?: boolean }>(), { withText: true })
</script>

<template>
  <span class="inline-flex items-center gap-2.5">
    <svg viewBox="0 0 32 32" class="size-8 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="ps-logo-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#6366f1" />
          <stop offset="1" stop-color="#7c3aed" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="url(#ps-logo-g)" />
      <path d="M10 7.5h8.5L23 12v12.5a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1v-16a1 1 0 0 1 1-1z" fill="#fff" opacity=".95" />
      <path d="M11.5 21.5c1.6-2.6 2.8-3.4 3.4-2.3.5 1-.6 2.4.4 2.5 1 .1 1.7-1.9 2.6-1.8.7.1.5 1.4 1.6 1.4" fill="none" stroke="#4f46e5" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    <span v-if="withText" :class="['text-[17px] font-semibold tracking-tight', light ? 'text-white' : 'text-slate-900']">PaperSign</span>
  </span>
</template>
