<script setup lang="ts">
import { computed } from 'vue'
import { Copy, MousePointerClick, Trash2 } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Select from '@/components/ui/Select.vue'
import Toggle from '@/components/ui/Toggle.vue'
import type { EditorField } from './types'
import { FIELD_TYPES, type FieldType, type Recipient } from '@/api/types'
import { fieldIcon } from '@/lib/fields'
import { fieldTypeLabel } from '@/lib/format'

const props = defineProps<{ field: EditorField | null; recipients: Recipient[] }>()
const emit = defineEmits<{ patch: [p: Partial<EditorField>]; duplicate: []; remove: [] }>()

const type = computed({
  get: () => props.field?.field_type ?? 'signature',
  set: (v: FieldType) => emit('patch', { field_type: v }),
})
const recipient = computed({
  get: () => props.field?.recipient_id ?? 0,
  set: (v: number) => emit('patch', { recipient_id: v }),
})
const required = computed({
  get: () => props.field?.required ?? true,
  set: (v: boolean) => emit('patch', { required: v }),
})
const label = computed({
  get: () => props.field?.label ?? '',
  set: (v: string) => emit('patch', { label: v.trim() ? v.slice(0, 120) : null }),
})
const typeOptions = FIELD_TYPES.map((t) => ({ value: t, label: fieldTypeLabel[t] }))
const recipientOptions = computed(() => props.recipients.map((r) => ({ value: r.id, label: r.name })))
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
</script>

<template>
  <div v-if="field" class="space-y-5">
    <div class="flex items-center gap-3">
      <span class="flex size-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><component :is="fieldIcon[field.field_type]" class="size-5" /></span>
      <div>
        <h3 class="text-sm font-semibold text-slate-900">{{ fieldTypeLabel[field.field_type] }} field</h3>
        <p class="text-xs text-slate-500">Page {{ field.page }}</p>
      </div>
    </div>
    <Select v-model="type" label="Type" :options="typeOptions" />
    <Select v-model="recipient" label="Assigned to" :options="recipientOptions" />
    <Input v-model="label" label="Label" :maxlength="120" placeholder="Optional hint for the signer" hint="Shown inside the field while signing." />
    <Toggle v-model="required" label="Required" description="Signer must fill this field to finish." />
    <div class="flex gap-2 border-t border-slate-200 pt-4">
      <Button variant="secondary" size="sm" class="flex-1" @click="emit('duplicate')"><Copy class="size-4" />Duplicate</Button>
      <Button variant="secondary" size="sm" class="flex-1 !text-rose-600" @click="emit('remove')"><Trash2 class="size-4" />Delete</Button>
    </div>
    <p class="hidden text-xs leading-relaxed text-slate-400 lg:block">
      Tip: arrow keys nudge (hold Shift for more), <kbd class="font-sans">Del</kbd> deletes, <kbd class="font-sans">{{ isMac ? '⌘' : 'Ctrl' }}+D</kbd> duplicates.
    </p>
  </div>
  <div v-else class="flex flex-col items-center px-2 py-10 text-center">
    <div class="mb-3 flex size-11 items-center justify-center rounded-xl bg-slate-100 text-slate-400"><MousePointerClick class="size-5" /></div>
    <p class="text-sm font-medium text-slate-700">No field selected</p>
    <p class="mt-1 text-xs text-slate-500">Click a field on the page to edit its settings.</p>
  </div>
</template>
