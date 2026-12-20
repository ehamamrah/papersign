<script setup lang="ts">
import type { Component } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
defineProps<{ icon?: Component; to?: RouteLocationRaw; danger?: boolean }>()
</script>

<template>
  <component
    :is="to ? RouterLink : 'button'"
    :to="to"
    :type="to ? undefined : 'button'"
    role="menuitem"
    :class="[
      'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm',
      danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-slate-100',
    ]"
  >
    <component :is="icon" v-if="icon" class="size-4 opacity-70" />
    <slot />
  </component>
</template>
