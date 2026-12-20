<script setup lang="ts">
import type { Component } from 'vue'
import { Ban, Bell, CheckCircle2, Eye, FilePlus2, FileText, Mail, PenLine, Send, ShieldCheck, XCircle } from 'lucide-vue-next'
import type { AuditAction, AuditEvent } from '@/api/types'
import { auditActionLabel, dateTime } from '@/lib/format'

defineProps<{ events: AuditEvent[] }>()
const icons: Record<AuditAction, Component> = {
  document_created: FilePlus2,
  document_sent: Send,
  document_voided: Ban,
  document_completed: CheckCircle2,
  email_sent: Mail,
  reminder_sent: Bell,
  recipient_viewed: Eye,
  recipient_signed: PenLine,
  recipient_declined: XCircle,
  signed_file_generated: ShieldCheck,
}
const tone = (a: AuditAction) =>
  a === 'document_completed' || a === 'recipient_signed' || a === 'signed_file_generated'
    ? 'bg-emerald-50 text-emerald-600 ring-emerald-100'
    : a === 'recipient_declined' || a === 'document_voided'
      ? 'bg-rose-50 text-rose-600 ring-rose-100'
      : 'bg-slate-50 text-slate-500 ring-slate-200'
function meta(e: AuditEvent): string | null {
  const m = e.metadata ?? {}
  const parts: string[] = []
  for (const k of ['recipient_email', 'reason']) {
    const v = m[k]
    if (typeof v === 'string' && v) parts.push(k === 'reason' ? `“${v}”` : v)
  }
  return parts.length ? parts.join(' · ') : null
}
</script>

<template>
  <ol class="relative space-y-5">
    <li v-for="(e, i) in events" :key="e.id" class="relative flex gap-3">
      <span v-if="i < events.length - 1" class="absolute top-8 bottom-[-20px] left-[15px] w-px bg-slate-200" aria-hidden="true" />
      <span :class="['relative flex size-8 shrink-0 items-center justify-center rounded-full ring-1', tone(e.action)]">
        <component :is="icons[e.action] ?? FileText" class="size-4" />
      </span>
      <div class="min-w-0 flex-1 pt-0.5">
        <p class="text-sm font-medium text-slate-900">{{ auditActionLabel[e.action] ?? e.action }}</p>
        <p class="text-xs text-slate-500">
          <span v-if="e.actor_name || e.actor_email">{{ e.actor_name ?? e.actor_email }} · </span>{{ dateTime(e.created_at) }}
        </p>
        <p v-if="meta(e)" class="mt-0.5 truncate text-xs text-slate-500">{{ meta(e) }}</p>
        <p v-if="e.ip_address" class="mt-0.5 font-mono text-[11px] text-slate-400">IP {{ e.ip_address }}</p>
      </div>
    </li>
  </ol>
</template>
