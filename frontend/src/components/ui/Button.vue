<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import Spinner from './Spinner.vue'

const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'
    size?: 'sm' | 'md' | 'lg'
    loading?: boolean
    disabled?: boolean
    type?: 'button' | 'submit'
    to?: RouteLocationRaw
    block?: boolean
    iconOnly?: boolean
  }>(),
  { variant: 'primary', size: 'md', type: 'button' },
)

const classes = computed(() => [
  'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap select-none transition-[background-color,box-shadow,color,opacity] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-50 disabled:pointer-events-none',
  props.block && 'w-full',
  {
    sm: props.iconOnly ? 'size-8 rounded-lg' : 'h-8 px-3 text-sm rounded-lg',
    md: props.iconOnly ? 'size-10 rounded-lg' : 'h-10 px-4 text-sm rounded-lg',
    lg: props.iconOnly ? 'size-12 rounded-xl' : 'h-12 px-5 text-base rounded-xl',
  }[props.size],
  {
    primary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-700 active:bg-brand-800',
    secondary: 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 shadow-sm hover:bg-slate-50 active:bg-slate-100',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200',
    danger: 'bg-rose-600 text-white shadow-sm hover:bg-rose-700 active:bg-rose-800',
    soft: 'bg-brand-50 text-brand-700 hover:bg-brand-100 active:bg-brand-200',
  }[props.variant],
])
</script>

<template>
  <RouterLink v-if="to && !disabled" :to="to" :class="classes"><slot /></RouterLink>
  <button v-else :type="type" :class="classes" :disabled="disabled || loading" :aria-busy="loading || undefined">
    <Spinner v-if="loading" class="size-4" />
    <slot />
  </button>
</template>
