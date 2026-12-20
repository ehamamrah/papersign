<script setup lang="ts">
import { GripVertical } from 'lucide-vue-next'
import { FIELD_TYPES, type FieldType } from '@/api/types'
import { fieldIcon } from '@/lib/fields'
import { fieldTypeLabel } from '@/lib/format'
import type { RecipientColor } from '@/lib/colors'

defineProps<{ color?: RecipientColor; disabled?: boolean }>()
const emit = defineEmits<{ pointerStart: [type: FieldType, e: PointerEvent]; add: [type: FieldType] }>()
</script>

<template>
  <div>
    <div class="mb-2 flex items-center justify-between">
      <h3 class="text-xs font-semibold tracking-wide text-slate-500 uppercase">Fields</h3>
      <span class="text-[11px] text-slate-400">Drag onto the page</span>
    </div>
    <div class="grid grid-cols-2 gap-2 lg:grid-cols-1">
      <button
        v-for="t in FIELD_TYPES"
        :key="t"
        type="button"
        :disabled="disabled"
        class="group flex h-11 touch-none items-center gap-2.5 rounded-lg bg-white px-2.5 text-left text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:ring-slate-300 hover:shadow active:cursor-grabbing disabled:opacity-50 lg:cursor-grab"
        :aria-label="`Add ${fieldTypeLabel[t]} field`"
        @pointerdown="emit('pointerStart', t, $event)"
        @keydown.enter.prevent="emit('add', t)"
        @keydown.space.prevent="emit('add', t)"
      >
        <span class="flex size-7 items-center justify-center rounded-md" :style="{ backgroundColor: color?.soft ?? '#f1f5f9', color: color?.text ?? '#475569' }">
          <component :is="fieldIcon[t]" class="size-4" />
        </span>
        <span class="flex-1 truncate">{{ fieldTypeLabel[t] }}</span>
        <GripVertical class="hidden size-4 text-slate-300 group-hover:text-slate-400 lg:block" />
      </button>
    </div>
  </div>
</template>
