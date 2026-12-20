<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Ban, CheckCircle2, Clock, Download, FileDown, FileText, MoreHorizontal, PenSquare, ShieldCheck, Trash2, XCircle } from 'lucide-vue-next'
import AuditTrail from '@/components/documents/AuditTrail.vue'
import FieldValue from '@/components/documents/FieldValue.vue'
import RecipientList from '@/components/documents/RecipientList.vue'
import StatusBadge from '@/components/documents/StatusBadge.vue'
import PdfViewer from '@/components/pdf/PdfViewer.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Dropdown from '@/components/ui/Dropdown.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { documentsApi } from '@/api/documents'
import { ApiError, errorMessage } from '@/api/client'
import type { AuditEvent, Document, Recipient } from '@/api/types'
import { colorMap, recipientColor } from '@/lib/colors'
import { dateTime, fileSize, relativeTime } from '@/lib/format'
import { destroyPdf, loadPdf, type PDFDocumentProxy } from '@/lib/pdf'
import { useAuthStore } from '@/stores/auth'
import { useConfirm } from '@/stores/confirm'
import { useToasts } from '@/stores/toasts'

const route = useRoute()
const router = useRouter()
const toasts = useToasts()
const confirm = useConfirm()
const auth = useAuthStore()
const id = Number(route.params.id)

const doc = ref<Document | null>(null)
const events = ref<AuditEvent[]>([])
const pdf = shallowRef<PDFDocumentProxy | null>(null)
const notFound = ref(false)
const error = ref('')
const reminding = ref<number | null>(null)
const busy = ref<'void' | 'delete' | 'download' | null>(null)

const colors = computed(() => colorMap(doc.value?.recipients ?? []))
const signedCount = computed(() => doc.value?.recipients.filter((r) => r.status === 'signed').length ?? 0)
const progress = computed(() => (doc.value?.recipients.length ? signedCount.value / doc.value.recipients.length : 0))
const canDelete = computed(() => doc.value && ['draft', 'voided', 'declined'].includes(doc.value.status))
const fieldsOn = (p: number) => doc.value?.fields.filter((f) => f.page === p) ?? []

async function fetchDoc() {
  const [d, ev] = await Promise.all([documentsApi.get(id), documentsApi.auditEvents(id).catch(() => events.value)])
  doc.value = d
  events.value = ev
  document.title = `${d.title} · PaperSign`
}

async function load() {
  try {
    await fetchDoc()
    pdf.value = await loadPdf(await documentsApi.file(id))
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound.value = true
    else error.value = errorMessage(e)
  }
}
load()

// Light polling while something is still expected to change.
let timer: ReturnType<typeof setTimeout> | undefined
const pollDelay = computed(() => {
  const d = doc.value
  if (!d) return 0
  if (d.status === 'completed' && !d.has_signed_file) return 3000
  if (d.status === 'sent') return 15000
  return 0
})
function schedule() {
  clearTimeout(timer)
  if (!pollDelay.value) return
  timer = setTimeout(async () => {
    if (document.visibilityState === 'visible') {
      try {
        await fetchDoc()
      } catch {
        /* transient */
      }
    }
    schedule()
  }, pollDelay.value)
}
watch(pollDelay, schedule)
onBeforeUnmount(() => {
  clearTimeout(timer)
  destroyPdf(pdf.value)
})

async function remind(r: Recipient) {
  reminding.value = r.id
  try {
    await documentsApi.remind(id, r.id)
    toasts.success('Reminder sent', `We emailed ${r.name} again.`)
    events.value = await documentsApi.auditEvents(id)
  } catch (e) {
    toasts.error('Couldn’t send reminder', errorMessage(e))
  } finally {
    reminding.value = null
  }
}

async function voidDoc() {
  const { confirmed, value } = await confirm.ask({
    title: 'Void this document?',
    message: 'Signing links will stop working immediately. This can’t be undone.',
    confirmText: 'Void document',
    danger: true,
    input: { label: 'Reason (optional)', placeholder: 'Let recipients know why', maxLength: 500 },
  })
  if (!confirmed) return
  busy.value = 'void'
  try {
    doc.value = await documentsApi.void(id, value.trim() || undefined)
    events.value = await documentsApi.auditEvents(id)
    toasts.success('Document voided')
  } catch (e) {
    toasts.error('Couldn’t void document', errorMessage(e))
  } finally {
    busy.value = null
  }
}

async function deleteDoc() {
  const { confirmed } = await confirm.ask({
    title: 'Delete this document?',
    message: 'The document and its history will be permanently deleted.',
    confirmText: 'Delete',
    danger: true,
  })
  if (!confirmed) return
  busy.value = 'delete'
  try {
    await documentsApi.remove(id)
    toasts.success('Document deleted')
    router.replace('/')
  } catch (e) {
    toasts.error('Couldn’t delete document', errorMessage(e))
    busy.value = null
  }
}

async function download(kind: 'signed' | 'original') {
  if (!doc.value) return
  busy.value = 'download'
  try {
    if (kind === 'signed') await documentsApi.downloadSigned(doc.value)
    else await documentsApi.downloadOriginal(doc.value)
  } catch (e) {
    toasts.error('Download failed', errorMessage(e))
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <div>
    <RouterLink to="/" class="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft class="size-4" />Documents</RouterLink>

    <EmptyState v-if="notFound" :icon="FileText" title="Document not found" description="It may have been deleted, or you don’t have access to it.">
      <Button to="/">Back to documents</Button>
    </EmptyState>

    <div v-else-if="error" class="rounded-xl bg-white p-8 text-center shadow-card ring-1 ring-slate-200">
      <p class="text-sm text-rose-600">{{ error }}</p>
      <Button variant="secondary" class="mt-4" @click="(error = ''), load()">Try again</Button>
    </div>

    <template v-else-if="doc">
      <!-- Header -->
      <div class="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-3">
            <h1 class="text-2xl font-semibold tracking-tight break-words text-slate-900">{{ doc.title }}</h1>
            <StatusBadge :status="doc.status" />
          </div>
          <p class="mt-1.5 text-sm text-slate-500">
            <span v-if="auth.user?.id !== doc.owner.id">{{ doc.owner.name }} · </span>
            <template v-if="doc.sent_at">Sent {{ relativeTime(doc.sent_at) }}</template>
            <template v-else>Created {{ relativeTime(doc.created_at) }}</template>
            · {{ doc.page_count }} page{{ doc.page_count === 1 ? '' : 's' }} · {{ fileSize(doc.file_size) }}
          </p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button v-if="doc.status === 'draft'" :to="`/documents/${doc.id}/edit`"><PenSquare class="size-4" />Continue editing</Button>
          <Button v-if="doc.has_signed_file" :loading="busy === 'download'" @click="download('signed')"><Download class="size-4" />Download signed PDF</Button>
          <Button v-if="doc.status === 'sent'" variant="secondary" :loading="busy === 'void'" @click="voidDoc"><Ban class="size-4" />Void</Button>
          <Dropdown>
            <template #trigger="{ toggle, open }">
              <Button variant="secondary" icon-only aria-label="More actions" :aria-expanded="open" @click="toggle"><MoreHorizontal class="size-5" /></Button>
            </template>
            <MenuItem :icon="FileDown" @click="download('original')">Download original</MenuItem>
            <MenuItem v-if="canDelete" :icon="Trash2" danger @click="deleteDoc">Delete document</MenuItem>
          </Dropdown>
        </div>
      </div>

      <!-- Status banner -->
      <div v-if="doc.status === 'completed'" class="mb-6 flex items-start gap-3 rounded-xl bg-emerald-50 p-4 ring-1 ring-emerald-200">
        <CheckCircle2 class="mt-0.5 size-5 shrink-0 text-emerald-600" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-emerald-900">All parties signed {{ doc.completed_at ? relativeTime(doc.completed_at) : '' }}</p>
          <p v-if="doc.has_signed_file && doc.signed_file_sha256" class="mt-1 flex items-center gap-1.5 text-xs break-all text-emerald-800">
            <ShieldCheck class="size-3.5 shrink-0" /><span>SHA-256 <span class="font-mono">{{ doc.signed_file_sha256 }}</span></span>
          </p>
          <p v-else class="mt-1 flex items-center gap-1.5 text-xs text-emerald-800"><Clock class="size-3.5 animate-pulse" />Preparing the signed PDF…</p>
        </div>
      </div>
      <div v-else-if="doc.status === 'declined'" class="mb-6 flex items-start gap-3 rounded-xl bg-rose-50 p-4 ring-1 ring-rose-200">
        <XCircle class="mt-0.5 size-5 shrink-0 text-rose-600" />
        <p class="text-sm text-rose-900">
          <span class="font-medium">{{ doc.recipients.find((r) => r.status === 'declined')?.name ?? 'A recipient' }} declined to sign.</span>
          Signing has stopped for everyone.
        </p>
      </div>
      <div v-else-if="doc.status === 'voided'" class="mb-6 flex items-start gap-3 rounded-xl bg-slate-100 p-4 ring-1 ring-slate-200">
        <Ban class="mt-0.5 size-5 shrink-0 text-slate-500" />
        <p class="text-sm text-slate-700">This document was voided. Signing links no longer work.</p>
      </div>
      <div v-else-if="doc.status === 'sent'" class="mb-6 rounded-xl bg-white p-4 shadow-card ring-1 ring-slate-200/70">
        <div class="mb-2 flex items-center justify-between text-sm">
          <span class="font-medium text-slate-900">Signing progress</span>
          <span class="text-slate-500 tabular-nums">{{ signedCount }} of {{ doc.recipients.length }} signed</span>
        </div>
        <div class="h-2 overflow-hidden rounded-full bg-slate-100">
          <div class="h-full rounded-full bg-gradient-to-r from-brand-500 to-violet-500 transition-[width] duration-500" :style="{ width: `${Math.max(progress * 100, 3)}%` }" />
        </div>
      </div>

      <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card title="Document" :padded="false" class="order-2 lg:order-1">
          <template #actions>
            <span class="text-xs text-slate-500">{{ doc.has_signed_file ? 'Values as submitted' : 'Field placement' }}</span>
          </template>
          <div class="max-h-[78vh] overflow-auto rounded-b-xl bg-slate-100 py-5 scrollbar-thin">
            <PdfViewer v-if="pdf" :pdf="pdf" :max-width="760" :padding="12">
              <template #overlay="{ page, height }">
                <FieldValue v-for="f in fieldsOn(page)" :key="f.id" :field="f" :color="colors.get(f.recipient_id) ?? recipientColor(0)" :page-height="height" />
              </template>
            </PdfViewer>
            <div v-else class="mx-auto w-[calc(100%-24px)] max-w-[760px]"><div class="aspect-[1/1.294] w-full animate-pulse rounded bg-white" /></div>
          </div>
        </Card>

        <div class="order-1 space-y-6 lg:order-2">
          <Card title="Recipients" :padded="false">
            <template #actions><span v-if="doc.sequential_signing" class="text-xs text-slate-500">Signing in order</span></template>
            <RecipientList v-if="doc.recipients.length" :doc="doc" :reminding="reminding" @remind="remind" />
            <p v-else class="p-5 text-sm text-slate-500">No recipients yet.</p>
          </Card>
          <Card title="Activity" class="hidden lg:block">
            <AuditTrail v-if="events.length" :events="events" />
            <p v-else class="text-sm text-slate-500">No activity yet.</p>
          </Card>
        </div>

        <Card title="Activity" class="order-3 lg:hidden">
          <AuditTrail v-if="events.length" :events="events" />
          <p v-else class="text-sm text-slate-500">No activity yet.</p>
        </Card>
      </div>
      <p class="mt-6 text-xs text-slate-400">Created {{ dateTime(doc.created_at) }} · {{ doc.file_name }}</p>
    </template>

    <div v-else class="space-y-6" aria-busy="true">
      <Skeleton class="h-8 w-72" />
      <Skeleton class="h-4 w-56" />
      <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Skeleton class="h-[60vh] rounded-xl" />
        <Skeleton class="h-64 rounded-xl" />
      </div>
    </div>
  </div>
</template>
