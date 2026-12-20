<script setup lang="ts">
import { computed } from 'vue'
import { avatarColor, initials } from '@/lib/colors'
const props = withDefaults(defineProps<{ name: string; email?: string; size?: 'xs' | 'sm' | 'md'; color?: string }>(), { size: 'sm' })
const bg = computed(() => props.color ?? avatarColor(props.email ?? props.name))
</script>

<template>
  <span
    :class="[
      'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-white',
      { xs: 'size-6 text-[10px]', sm: 'size-8 text-xs', md: 'size-10 text-sm' }[size],
    ]"
    :style="{ backgroundColor: bg }"
    :title="email ? `${name} <${email}>` : name"
    >{{ initials(name) }}</span
  >
</template>
