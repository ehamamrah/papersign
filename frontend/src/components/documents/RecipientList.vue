<script setup lang="ts">
import { computed, ref } from 'vue'
import { Bell, Check, Copy, Eye, Mail, PenLine, X } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import StatusBadge from './StatusBadge.vue'
import type { Document, Recipient } from '@/api/types'
import { colorMap } from '@/lib/colors'
import { dateTime, relativeTime } from '@/lib/format'

const props = defineProps<{ doc: Document; reminding: number | null }>()
const emit = defineEmits<{ remind: [r: Recipient] }>()
const colors = computed(() => colorMap(props.doc.recipients))
const copied = ref<number | null>(null)
const ordered = computed(() =>
  props.doc.sequential_signing ? [...props.doc.recipients].sort((a, b) => a.signing_order - b.signing_order) : props.doc.recipients,
)

async function copy(r: Recipient) {
  if (!r.signing_url) return
  try {
    await navigator.clipboard.writeText(r.signing_url)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = r.signing_url
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
  copied.value = r.id
  setTimeout(() => copied.value === r.id && (copied.value = null), 2000)
}

function steps(r: Recipient) {
  return [
    { key: 'sent', label: 'Sent', at: r.sent_at, icon: Mail },
    { key: 'viewed', label: 'Viewed', at: r.viewed_at, icon: Eye },
    r.declined_at
      ? { key: 'declined', label: 'Declined', at: r.declined_at, icon: X }
      : { key: 'signed', label: 'Signed', at: r.signed_at, icon: PenLine },
  ]
}
const canRemind = (r: Recipient) => props.doc.status === 'sent' && (r.status === 'sent' || r.status === 'viewed')
</script>

<template>
  <ul class="divide-y divide-slate-100">
    <li v-for="r in ordered" :key="r.id" class="px-5 py-4">
      <div class="flex items-start gap-3">
        <span class="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white" :style="{ backgroundColor: colors.get(r.id)?.solid }">
          {{ doc.sequential_signing ? r.signing_order : r.name.charAt(0).toUpperCase() }}
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p class="truncate font-medium text-slate-900">{{ r.name }}</p>
            <StatusBadge :status="r.status" kind="recipient" />
          </div>
          <p class="truncate text-sm text-slate-500">{{ r.email }}</p>

          <ol class="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
            <template v-for="s in steps(r)" :key="s.key">
              <li
                :class="[
                  'inline-flex items-center gap-1 rounded-full px-2 py-1',
                  s.at ? (s.key === 'declined' ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700') : 'bg-slate-50 text-slate-400',
                ]"
                :title="s.at ? dateTime(s.at) : undefined"
              >
                <component :is="s.icon" class="size-3" />{{ s.label }}<span v-if="s.at" class="text-current/70">· {{ relativeTime(s.at) }}</span>
              </li>
            </template>
          </ol>
          <p v-if="r.decline_reason" class="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">“{{ r.decline_reason }}”</p>
          <p v-if="r.status === 'pending' && doc.status === 'sent'" class="mt-2 text-xs text-slate-500">Waiting for earlier signers to finish.</p>
        </div>
      </div>
      <div v-if="r.signing_url && (canRemind(r) || r.status !== 'signed')" class="mt-3 flex flex-wrap gap-2 pl-12">
        <Button v-if="doc.status === 'sent' && r.status !== 'signed' && r.status !== 'declined'" size="sm" variant="secondary" @click="copy(r)">
          <Check v-if="copied === r.id" class="size-4 text-emerald-600" /><Copy v-else class="size-4" />{{ copied === r.id ? 'Copied' : 'Copy signing link' }}
        </Button>
        <Button v-if="canRemind(r)" size="sm" variant="ghost" :loading="reminding === r.id" @click="emit('remind', r)"><Bell class="size-4" />Send reminder</Button>
      </div>
    </li>
  </ul>
</template>
