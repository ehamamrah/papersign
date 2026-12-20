<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDown, Ban, CheckCircle2, Clock, Download, FileX2, Hourglass, Lock, MoreVertical, PartyPopper, ShieldCheck, XCircle } from 'lucide-vue-next'
import PdfViewer from '@/components/pdf/PdfViewer.vue'
import FieldInputSheet from '@/components/signing/FieldInputSheet.vue'
import SignatureModal from '@/components/signing/SignatureModal.vue'
import SignField from '@/components/signing/SignField.vue'
import Button from '@/components/ui/Button.vue'
import Dropdown from '@/components/ui/Dropdown.vue'
import Logo from '@/components/ui/Logo.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import Spinner from '@/components/ui/Spinner.vue'
import { signingApi } from '@/api/signing'
import { ApiError, errorMessage } from '@/api/client'
import type { Field, SigningSession } from '@/api/types'
import { todayISO } from '@/lib/format'
import { destroyPdf, loadPdf, type PDFDocumentProxy } from '@/lib/pdf'
import { useConfirm } from '@/stores/confirm'
import { useToasts } from '@/stores/toasts'

type Phase = 'loading' | 'error' | 'blocked' | 'signing' | 'done' | 'declined'

const route = useRoute()
const toasts = useToasts()
const confirm = useConfirm()
const token = String(route.params.token)

const phase = ref<Phase>('loading')
const session = ref<SigningSession | null>(null)
const pdf = shallowRef<PDFDocumentProxy | null>(null)
const errorText = ref('')
const values = ref<Record<number, string>>({})
const fieldErrors = ref<Record<number, string>>({})
const formErrors = ref<string[]>([])
const consent = ref(false)
const submitting = ref(false)
const highlightId = ref<number | null>(null)
const currentId = ref<number | null>(null)
const adopted = ref<{ signature: string | null; initials: string | null }>({ signature: null, initials: null })
const sigField = ref<Field | null>(null)
const textField = ref<Field | null>(null)
const downloading = ref(false)
const finishEl = ref<HTMLElement | null>(null)
const coarse = ref(false)

// ------------------------------------------------------------------- fields & progress
const fields = computed(() =>
  [...(session.value?.fields ?? [])].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x),
)
const fieldsOn = (p: number) => fields.value.filter((f) => f.page === p)
const isFilled = (f: Field) => {
  const v = values.value[f.id] ?? ''
  return f.field_type === 'checkbox' ? v === 'true' : v.trim() !== ''
}
const required = computed(() => fields.value.filter((f) => f.required))
const doneCount = computed(() => required.value.filter(isFilled).length)
const allDone = computed(() => doneCount.value === required.value.length)
const progressPct = computed(() => (required.value.length ? (doneCount.value / required.value.length) * 100 : 100))

function prefill(s: SigningSession) {
  const v: Record<number, string> = {}
  for (const f of s.fields) {
    if (f.field_type === 'name') v[f.id] = s.recipient.name
    else if (f.field_type === 'email') v[f.id] = s.recipient.email
    else if (f.field_type === 'date') v[f.id] = todayISO()
    else if (f.field_type === 'checkbox') v[f.id] = 'false'
    else v[f.id] = ''
  }
  values.value = v
}

// ------------------------------------------------------------------- load
async function load() {
  phase.value = 'loading'
  try {
    const s = await signingApi.session(token)
    session.value = s
    document.title = `${s.document.title} · Sign · PaperSign`
    if (!s.can_sign) {
      phase.value = 'blocked'
      if (s.document.status === 'completed' && !s.document.has_signed_file) pollForFile()
      return
    }
    prefill(s)
    pdf.value = await loadPdf(await signingApi.file(token))
    phase.value = 'signing'
  } catch (e) {
    phase.value = 'error'
    errorText.value =
      e instanceof ApiError && e.status === 404
        ? 'This signing link is invalid or has expired. Please check the link in your email, or contact the sender.'
        : e instanceof ApiError && e.status === 429
          ? 'Too many attempts. Please wait a minute and try again.'
          : errorMessage(e)
  }
}
onMounted(() => {
  coarse.value = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 640
  load()
})
onBeforeUnmount(() => {
  clearTimeout(pollTimer)
  destroyPdf(pdf.value)
})

// ------------------------------------------------------------------- navigation
function scrollToField(id: number) {
  const el = document.getElementById(`field-${id}`)
  if (!el) return
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  highlightId.value = null
  requestAnimationFrame(() => (highlightId.value = id))
  setTimeout(() => highlightId.value === id && (highlightId.value = null), 2600)
}
function next() {
  if (allDone.value) {
    finishEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }
  const pending = required.value.filter((f) => !isFilled(f))
  const idx = currentId.value ? fields.value.findIndex((f) => f.id === currentId.value) : -1
  const after = pending.find((f) => fields.value.indexOf(f) > idx) ?? pending[0]
  currentId.value = after.id
  scrollToField(after.id)
}

// ------------------------------------------------------------------- field interactions
function setValue(f: Field, v: string) {
  values.value[f.id] = v
  delete fieldErrors.value[f.id]
}
function activate(f: Field) {
  currentId.value = f.id
  if (f.field_type === 'signature' || f.field_type === 'initials') {
    const a = adopted.value[f.field_type]
    if (a && !isFilled(f)) {
      setValue(f, a)
      return
    }
    sigField.value = f
  } else {
    textField.value = f
  }
}
function onAdopt(dataUrl: string) {
  const f = sigField.value
  if (!f) return
  const kind = f.field_type as 'signature' | 'initials'
  adopted.value[kind] = dataUrl
  // Apply to this field and refresh any other fields of the same kind already using the old mark.
  for (const other of fields.value) {
    if (other.field_type === kind && (other.id === f.id || isFilled(other))) setValue(other, dataUrl)
  }
  sigField.value = null
}
function clearSig() {
  if (sigField.value) setValue(sigField.value, '')
  sigField.value = null
}
function onTextSave(v: string) {
  if (textField.value) setValue(textField.value, v)
  textField.value = null
}

// ------------------------------------------------------------------- submit / decline
async function finish() {
  formErrors.value = []
  if (!allDone.value) {
    next()
    return
  }
  if (!consent.value) {
    formErrors.value = ['Please agree to sign electronically to continue.']
    return
  }
  submitting.value = true
  try {
    const payload = fields.value
      .filter((f) => f.field_type === 'checkbox' || (values.value[f.id] ?? '').trim() !== '')
      .map((f) => ({ id: f.id, value: f.field_type === 'checkbox' ? (values.value[f.id] === 'true' ? 'true' : 'false') : values.value[f.id].trim() }))
    session.value = await signingApi.complete(token, { consent: true, fields: payload })
    phase.value = 'done'
    window.scrollTo({ top: 0 })
    if (session.value.document.status === 'completed' && !session.value.document.has_signed_file) pollForFile()
  } catch (e) {
    if (e instanceof ApiError && e.code === 'validation_failed') {
      const msgs: string[] = []
      // CR-002: per-field problems are keyed "fields.<field id>"; "consent" for missing consent.
      for (const [k, list] of Object.entries(e.details)) {
        const m = /^fields\.(\d+)$/.exec(k)
        const fid = m ? Number(m[1]) : 0
        if (fid && fields.value.some((f) => f.id === fid)) fieldErrors.value[fid] = list[0]
        else if (k === 'consent') msgs.push('Please agree to sign electronically to continue.')
        else msgs.push(...list.map((msg) => (k === 'base' || k.startsWith('fields') ? msg : `${k.replace(/_/g, ' ')} ${msg}`)))
      }
      formErrors.value = msgs.length ? msgs : Object.keys(fieldErrors.value).length ? ['Some fields need your attention.'] : [e.message]
      const first = Object.keys(fieldErrors.value)[0]
      if (first) scrollToField(Number(first))
    } else if (e instanceof ApiError && e.code === 'invalid_state') {
      toasts.error('This document can no longer be signed', e.message)
      load()
    } else {
      formErrors.value = [errorMessage(e)]
    }
  } finally {
    submitting.value = false
  }
}

async function decline() {
  const { confirmed, value } = await confirm.ask({
    title: 'Decline to sign?',
    message: `${session.value?.document.owner_name ?? 'The sender'} will be notified and signing will stop for everyone.`,
    confirmText: 'Decline',
    danger: true,
    input: { label: 'Reason (optional)', placeholder: 'Let the sender know why', maxLength: 500 },
  })
  if (!confirmed) return
  try {
    session.value = await signingApi.decline(token, value.trim() || undefined)
    phase.value = 'declined'
    window.scrollTo({ top: 0 })
  } catch (e) {
    toasts.error('Couldn’t decline', errorMessage(e))
  }
}

// ------------------------------------------------------------------- signed file
let pollTimer: ReturnType<typeof setTimeout> | undefined
let polls = 0
function pollForFile() {
  clearTimeout(pollTimer)
  if (polls++ > 20) return
  pollTimer = setTimeout(async () => {
    try {
      const s = await signingApi.session(token)
      if (session.value) session.value = { ...session.value, document: s.document }
      if (!s.document.has_signed_file) pollForFile()
    } catch {
      pollForFile()
    }
  }, 2500)
}
async function download() {
  if (!session.value) return
  downloading.value = true
  try {
    await signingApi.downloadSigned(token, session.value.document.title)
  } catch (e) {
    toasts.error('Download failed', errorMessage(e))
  } finally {
    downloading.value = false
  }
}

const blocked = computed(() => {
  const s = session.value
  const r = s?.reason
  const name = s?.document.owner_name ?? 'The sender'
  if (r === 'already_signed') return { icon: CheckCircle2, tone: 'green', title: 'You’ve already signed', body: 'Thanks! We’re waiting for the other signers. Once everyone has signed, the completed document will be available from this link.' }
  if (r === 'document_completed') return { icon: CheckCircle2, tone: 'green', title: 'This document is complete', body: 'Everyone has signed. You can download the final copy below.' }
  if (r === 'declined') return { icon: XCircle, tone: 'red', title: 'This document was declined', body: 'Signing has stopped. Contact the sender if you have questions.' }
  if (r === 'voided') return { icon: Ban, tone: 'slate', title: 'This document was cancelled', body: `${name} voided this document, so it can no longer be signed.` }
  if (r === 'not_your_turn') return { icon: Hourglass, tone: 'brand', title: 'It’s not your turn yet', body: 'Other people need to sign before you. You’ll get an email as soon as it’s your turn.' }
  return { icon: Lock, tone: 'slate', title: 'This document can’t be signed right now', body: 'Contact the sender if you think this is a mistake.' }
})
const toneClass: Record<string, string> = {
  green: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
  red: 'bg-rose-50 text-rose-600 ring-rose-100',
  slate: 'bg-slate-100 text-slate-500 ring-slate-200',
  brand: 'bg-brand-50 text-brand-600 ring-brand-100',
}
const canDownload = computed(() => session.value?.document.status === 'completed')

</script>

<template>
  <div class="min-h-dvh bg-slate-100">
    <!-- ============ Signing ============ -->
    <template v-if="phase === 'signing' && session">
      <header class="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div class="mx-auto flex h-14 max-w-4xl items-center gap-2 px-3 sm:h-16 sm:px-4">
          <Logo :with-text="false" class="shrink-0" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-slate-900">{{ session.document.title }}</p>
            <p class="text-xs text-slate-500 tabular-nums" aria-live="polite">
              <template v-if="required.length">{{ doneCount }} of {{ required.length }} required field{{ required.length === 1 ? '' : 's' }}</template>
              <template v-else>Review and finish</template>
            </p>
          </div>
          <Button class="h-11 shrink-0 px-4" @click="next">
            <template v-if="allDone">Finish</template>
            <template v-else>{{ doneCount === 0 ? 'Start' : 'Next' }}<ArrowDown class="size-4" /></template>
          </Button>
          <Dropdown>
            <template #trigger="{ toggle, open }">
              <button type="button" class="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="More options" :aria-expanded="open" @click="toggle">
                <MoreVertical class="size-5" />
              </button>
            </template>
            <MenuItem :icon="XCircle" danger @click="decline">Decline to sign</MenuItem>
          </Dropdown>
        </div>
        <div class="h-1 bg-slate-100">
          <div class="h-full bg-gradient-to-r from-brand-500 to-violet-500 transition-[width] duration-300" :style="{ width: `${progressPct}%` }" />
        </div>
      </header>

      <main class="mx-auto max-w-4xl pb-10">
        <div class="mx-2 mt-3 rounded-xl bg-white p-4 shadow-card ring-1 ring-slate-200/70 sm:mx-4 sm:mt-5 sm:p-5">
          <p class="text-sm text-slate-600">
            <strong class="font-semibold text-slate-900">{{ session.document.owner_name }}</strong> sent you this document to sign.
          </p>
          <p v-if="session.document.message" class="mt-2 border-l-2 border-brand-200 pl-3 text-sm whitespace-pre-line text-slate-700">{{ session.document.message }}</p>
          <p class="mt-3 text-xs text-slate-500">
            Tap <strong class="font-medium text-slate-700">{{ doneCount === 0 ? 'Start' : 'Next' }}</strong> to jump to each field. Fields marked
            <span class="inline-flex size-3.5 items-center justify-center rounded-full bg-brand-600 align-middle text-[9px] font-bold text-white">*</span> are required.
          </p>
        </div>

        <div class="mt-4">
          <PdfViewer v-if="pdf" :pdf="pdf" :max-width="900" :padding="coarse ? 8 : 16">
            <template #overlay="{ page, width, height }">
              <SignField
                v-for="f in fieldsOn(page)"
                :key="f.id"
                :field="f"
                :value="values[f.id] ?? ''"
                :page-height="height"
                :page-width="width"
                :highlighted="highlightId === f.id"
                :error="fieldErrors[f.id]"
                :inline="!coarse"
                @activate="activate(f)"
                @input="(v) => setValue(f, v)"
                @focus-field="currentId = f.id"
              />
            </template>
          </PdfViewer>
        </div>

        <section ref="finishEl" class="mx-2 mt-6 rounded-xl bg-white p-4 shadow-card ring-1 ring-slate-200/70 sm:mx-4 sm:p-6" aria-labelledby="finish-title">
          <h2 id="finish-title" class="text-base font-semibold text-slate-900">Finish signing</h2>
          <p v-if="!allDone" class="mt-1 text-sm text-slate-500">
            {{ required.length - doneCount }} required field{{ required.length - doneCount === 1 ? '' : 's' }} left.
            <button type="button" class="font-medium text-brand-700 underline-offset-2 hover:underline" @click="next">Go to next field</button>
          </p>
          <label class="mt-4 flex cursor-pointer items-start gap-3 rounded-lg p-1">
            <input v-model="consent" type="checkbox" class="mt-0.5 size-5 shrink-0 cursor-pointer rounded accent-brand-600" />
            <span class="text-sm leading-relaxed text-slate-700">
              I agree to use electronic records and signatures, and I intend my electronic signature to be legally binding, just like a handwritten signature.
            </span>
          </label>
          <div v-if="formErrors.length" class="mt-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">
            <p v-for="m in formErrors" :key="m">{{ m }}</p>
          </div>
          <Button size="lg" block class="mt-5" :loading="submitting" :disabled="!allDone || !consent" @click="finish">Finish and submit</Button>
          <div class="mt-4 flex flex-col items-center gap-2 text-xs text-slate-500 sm:flex-row sm:justify-between">
            <span class="inline-flex items-center gap-1.5"><ShieldCheck class="size-4 text-emerald-600" />Secured by PaperSign · audit trail recorded</span>
            <button type="button" class="inline-flex min-h-11 items-center px-2 font-medium text-slate-500 underline-offset-2 hover:text-rose-600 hover:underline" @click="decline">Decline to sign</button>
          </div>
        </section>
      </main>

      <SignatureModal
        :open="!!sigField"
        :kind="sigField?.field_type === 'initials' ? 'initials' : 'signature'"
        :signer-name="session.recipient.name"
        :can-clear="!!sigField && isFilled(sigField)"
        @close="sigField = null"
        @adopt="onAdopt"
        @clear="clearSig"
      />
      <FieldInputSheet :field="textField" :value="textField ? (values[textField.id] ?? '') : ''" @close="textField = null" @save="onTextSave" />
    </template>

    <!-- ============ Status screens ============ -->
    <div v-else class="flex min-h-dvh flex-col">
      <header class="flex h-16 items-center justify-center"><Logo /></header>
      <main class="flex flex-1 items-start justify-center px-4 pt-6 pb-16 sm:items-center sm:pt-0">
        <div v-if="phase === 'loading'" class="flex flex-col items-center gap-3 py-24 text-slate-500" aria-live="polite">
          <Spinner class="size-8 text-brand-600" />
          <p class="text-sm">Loading your document…</p>
        </div>

        <div v-else class="w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-card ring-1 ring-slate-200/70 sm:p-8">
          <template v-if="phase === 'error'">
            <div class="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 ring-1 ring-slate-200"><FileX2 class="size-7" /></div>
            <h1 class="text-xl font-semibold text-slate-900">We couldn’t open this document</h1>
            <p class="mt-2 text-sm text-slate-500">{{ errorText }}</p>
            <Button variant="secondary" size="lg" class="mt-6" @click="load">Try again</Button>
          </template>

          <template v-else-if="phase === 'done' && session">
            <div class="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/50"><PartyPopper class="size-8" /></div>
            <h1 class="text-xl font-semibold text-slate-900">You’re all set!</h1>
            <p class="mt-2 text-sm text-slate-500">
              Your signature on <strong class="font-medium text-slate-700">{{ session.document.title }}</strong> has been recorded.
              <template v-if="session.document.status === 'completed'"> Everyone has signed.</template>
              <template v-else> Once everyone has signed, the completed document will be available from this same link.</template>
            </p>
          </template>

          <template v-else-if="phase === 'declined' && session">
            <div class="mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 ring-1 ring-rose-100"><XCircle class="size-7" /></div>
            <h1 class="text-xl font-semibold text-slate-900">You declined to sign</h1>
            <p class="mt-2 text-sm text-slate-500">{{ session.document.owner_name }} has been notified. You can close this page.</p>
          </template>

          <template v-else-if="phase === 'blocked' && session">
            <div :class="['mx-auto mb-4 flex size-14 items-center justify-center rounded-2xl ring-1', toneClass[blocked.tone]]"><component :is="blocked.icon" class="size-7" /></div>
            <p class="mb-1 text-xs font-medium tracking-wide text-slate-400 uppercase">{{ session.document.title }}</p>
            <h1 class="text-xl font-semibold text-slate-900">{{ blocked.title }}</h1>
            <p class="mt-2 text-sm text-slate-500">{{ blocked.body }}</p>
          </template>

          <div v-if="(phase === 'done' || phase === 'blocked') && canDownload" class="mt-6">
            <Button v-if="session?.document.has_signed_file" size="lg" block :loading="downloading" @click="download"><Download class="size-5" />Download signed PDF</Button>
            <p v-else class="inline-flex items-center gap-2 text-sm text-slate-500"><Clock class="size-4 animate-pulse" />Preparing the signed PDF…</p>
          </div>
        </div>
      </main>
      <footer class="pb-6 text-center text-xs text-slate-400">Powered by PaperSign</footer>
    </div>
  </div>
</template>
