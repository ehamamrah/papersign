<script setup lang="ts">
// Read-only rendering of a field (filled value or tinted placeholder) on a page overlay.
import { computed } from 'vue'
import { Check } from 'lucide-vue-next'
import type { Field } from '@/api/types'
import type { RecipientColor } from '@/lib/colors'
import { fieldIcon, fieldPlaceholder } from '@/lib/fields'
import { boxStyle } from '@/lib/geometry'

const props = defineProps<{ field: Field; color: RecipientColor; pageHeight: number }>()
const filled = computed(() => props.field.value !== null && props.field.value !== '' && props.field.value !== 'false')
const isImage = computed(() => props.field.value?.startsWith('data:image/'))
const fontSize = computed(() => `${Math.max(8, Math.min(props.field.height * props.pageHeight * 0.62, 18))}px`)
</script>

<template>
  <div class="absolute flex items-center overflow-hidden" :style="boxStyle(field)">
    <template v-if="filled">
      <img v-if="isImage" :src="field.value!" alt="Signature" class="h-full w-full object-contain object-left" />
      <Check v-else-if="field.field_type === 'checkbox'" class="h-full w-full text-slate-900" :stroke-width="3" />
      <span v-else class="truncate leading-none text-slate-900" :style="{ fontSize }">{{ field.value }}</span>
    </template>
    <div
      v-else
      class="flex h-full w-full items-center justify-center gap-1 rounded-[3px] px-1"
      :style="{ backgroundColor: color.fill, boxShadow: `inset 0 0 0 1px ${color.solid}66`, color: color.text }"
    >
      <component :is="fieldIcon[field.field_type]" class="size-3 shrink-0 opacity-80" />
      <span v-if="field.field_type !== 'checkbox'" class="truncate text-[10px] font-medium">{{ field.label || fieldPlaceholder[field.field_type] }}</span>
    </div>
  </div>
</template>
