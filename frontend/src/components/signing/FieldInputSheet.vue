<script setup lang="ts">
// Mobile-friendly editor for text-like fields: big 16px inputs avoid iOS zoom on tiny on-page boxes.
import { computed, nextTick, ref, watch } from 'vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Button from '@/components/ui/Button.vue'
import type { Field } from '@/api/types'
import { fieldTypeLabel } from '@/lib/format'

const props = defineProps<{ field: Field | null; value: string }>()
const emit = defineEmits<{ close: []; save: [value: string] }>()
const draft = ref('')
const input = ref<HTMLInputElement | null>(null)
watch(
  () => props.field,
  async (f) => {
    if (!f) return
    draft.value = props.value
    await nextTick()
    setTimeout(() => input.value?.focus(), 250)
  },
)
const inputType = computed(() => (props.field?.field_type === 'date' ? 'date' : props.field?.field_type === 'email' ? 'email' : 'text'))
const title = computed(() => (props.field ? props.field.label || fieldTypeLabel[props.field.field_type] : ''))
function save() {
  emit('save', draft.value.trim())
}
</script>

<template>
  <BottomSheet :open="!!field" :title="title" @close="emit('close')">
    <form class="space-y-4" @submit.prevent="save">
      <input
        ref="input"
        v-model="draft"
        :type="inputType"
        :inputmode="inputType === 'email' ? 'email' : undefined"
        :autocomplete="field?.field_type === 'name' ? 'name' : field?.field_type === 'email' ? 'email' : 'off'"
        maxlength="1000"
        :aria-label="title"
        class="h-12 w-full rounded-xl bg-white px-4 text-base shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-500 focus:outline-none"
      />
      <p v-if="field?.required" class="text-xs text-slate-500">This field is required.</p>
      <Button type="submit" size="lg" block>Done</Button>
    </form>
  </BottomSheet>
</template>
