<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AlertTriangle, Send } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import Modal from '@/components/ui/Modal.vue'
import Toggle from '@/components/ui/Toggle.vue'
import type { Document, Recipient } from '@/api/types'
import { colorMap } from '@/lib/colors'

const props = defineProps<{
  open: boolean
  doc: Document
  recipients: Recipient[]
  fieldCounts: Record<number, number>
  sending: boolean
  serverErrors: string[]
}>()
const emit = defineEmits<{ close: []; send: [opts: { message: string | null; sequential_signing: boolean }] }>()

const message = ref('')
const sequential = ref(false)
watch(
  () => props.open,
  (o) => {
    if (o) {
      message.value = props.doc.message ?? ''
      sequential.value = props.doc.sequential_signing
    }
  },
)
const colors = computed(() => colorMap(props.recipients))
const ordered = computed(() =>
  sequential.value ? [...props.recipients].sort((a, b) => a.signing_order - b.signing_order) : props.recipients,
)
const problems = computed(() => {
  const out: string[] = []
  if (!props.recipients.length) out.push('Add at least one recipient.')
  for (const r of props.recipients) if (!props.fieldCounts[r.id]) out.push(`${r.name} doesn’t have any fields yet.`)
  return out
})
</script>

<template>
  <Modal :open="open" title="Send for signature" description="Each recipient gets an email with a secure link to sign." @close="emit('close')">
    <div class="space-y-5">
      <div v-if="problems.length || serverErrors.length" class="rounded-lg bg-amber-50 p-4 ring-1 ring-amber-200" role="alert">
        <div class="flex gap-3">
          <AlertTriangle class="mt-0.5 size-5 shrink-0 text-amber-600" />
          <div>
            <p class="text-sm font-medium text-amber-900">Almost there</p>
            <ul class="mt-1 list-disc space-y-0.5 pl-4 text-sm text-amber-800">
              <li v-for="p in [...problems, ...serverErrors]" :key="p">{{ p }}</li>
            </ul>
          </div>
        </div>
      </div>

      <div>
        <p class="mb-2 text-sm font-medium text-slate-700">Recipients</p>
        <ul class="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
          <li v-for="r in ordered" :key="r.id" class="flex items-center gap-3 px-3 py-2.5">
            <span class="flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white" :style="{ backgroundColor: colors.get(r.id)?.solid }">
              {{ sequential ? r.signing_order : r.name.charAt(0).toUpperCase() }}
            </span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium text-slate-900">{{ r.name }}</p>
              <p class="truncate text-xs text-slate-500">{{ r.email }}</p>
            </div>
            <span :class="['text-xs', fieldCounts[r.id] ? 'text-slate-500' : 'font-medium text-amber-600']">
              {{ fieldCounts[r.id] ?? 0 }} field{{ fieldCounts[r.id] === 1 ? '' : 's' }}
            </span>
          </li>
        </ul>
      </div>

      <Toggle
        v-if="recipients.length > 1"
        v-model="sequential"
        label="Sign in order"
        description="Recipients receive the document one group at a time, by signing order. Edit a recipient to change their signing order."
      />
      <Input v-model="message" multiline :rows="4" :maxlength="2000" label="Message (optional)" placeholder="Hi, please review and sign this document. Thanks!" />
    </div>
    <template #footer>
      <Button variant="secondary" @click="emit('close')">Cancel</Button>
      <Button :loading="sending" :disabled="problems.length > 0" @click="emit('send', { message: message.trim() || null, sequential_signing: sequential })">
        <Send class="size-4" />Send document
      </Button>
    </template>
  </Modal>
</template>
