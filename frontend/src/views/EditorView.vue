<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Check, LoaderCircle, Minus, PanelLeft, Plus, Save, Send, X } from 'lucide-vue-next'
import FieldBox from '@/components/editor/FieldBox.vue'
import FieldPalette from '@/components/editor/FieldPalette.vue'
import FieldProperties from '@/components/editor/FieldProperties.vue'
import RecipientsPanel from '@/components/editor/RecipientsPanel.vue'
import SendDialog from '@/components/editor/SendDialog.vue'
import { newLocalId, type EditorField } from '@/components/editor/types'
import PdfViewer from '@/components/pdf/PdfViewer.vue'
import Button from '@/components/ui/Button.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { documentsApi } from '@/api/documents'
import { ApiError, errorMessage } from '@/api/client'
import type { Document, Field, FieldInput, FieldType, Recipient } from '@/api/types'
import { colorMap, recipientColor } from '@/lib/colors'
import { defaultSize, fieldIcon } from '@/lib/fields'
import { fieldTypeLabel } from '@/lib/format'
import { clamp, clampBox, type Box } from '@/lib/geometry'
import { destroyPdf, loadPdf, type PDFDocumentProxy } from '@/lib/pdf'
import { useConfirm } from '@/stores/confirm'
import { useToasts } from '@/stores/toasts'

const route = useRoute()
const router = useRouter()
const toasts = useToasts()
const confirm = useConfirm()
const id = Number(route.params.id)

const doc = ref<Document | null>(null)
const recipients = ref<Recipient[]>([])
const fields = ref<EditorField[]>([])
const pdf = shallowRef<PDFDocumentProxy | null>(null)
const loadError = ref('')
const selectedId = ref<string | null>(null)
const activeRecipientId = ref<number | null>(null)
const dirty = ref(false)
const saving = ref(false)
const zoom = ref(1)
const leftOpen = ref(false) // mobile drawer
const title = ref('')
const recipientsPanel = ref<InstanceType<typeof RecipientsPanel> | null>(null)
const scroller = ref<HTMLElement | null>(null)

const colors = computed(() => colorMap(recipients.value))
const selected = computed(() => fields.value.find((f) => f.localId === selectedId.value) ?? null)
const activeColor = computed(() => (activeRecipientId.value ? colors.value.get(activeRecipientId.value) : undefined))
const fieldCounts = computed(() => {
  const m: Record<number, number> = {}
  for (const f of fields.value) m[f.recipient_id] = (m[f.recipient_id] ?? 0) + 1
  return m
})
const recipientName = (rid: number) => recipients.value.find((r) => r.id === rid)?.name
const fieldsOnPage = (page: number) => fields.value.filter((f) => f.page === page)

function toEditor(f: Field): EditorField {
  return { localId: newLocalId(), id: f.id, recipient_id: f.recipient_id, field_type: f.field_type, page: f.page, x: f.x, y: f.y, width: f.width, height: f.height, required: f.required, label: f.label }
}

async function load() {
  try {
    const d = await documentsApi.get(id)
    if (d.status !== 'draft') {
      router.replace(`/documents/${id}`)
      return
    }
    doc.value = d
    title.value = d.title
    recipients.value = d.recipients
    fields.value = d.fields.map(toEditor)
    activeRecipientId.value = d.recipients[0]?.id ?? null
    document.title = `${d.title} · PaperSign`
    pdf.value = await loadPdf(await documentsApi.file(id))
  } catch (e) {
    loadError.value = e instanceof ApiError && e.status === 404 ? 'This document doesn’t exist or you don’t have access to it.' : errorMessage(e)
  }
}
load()

// ---------------------------------------------------------------- page helpers
function pageEl(n: number): HTMLElement | null {
  return scroller.value?.querySelector<HTMLElement>(`[data-page="${n}"]`) ?? null
}
function aspectOf(n: number): number {
  const r = pageEl(n)?.getBoundingClientRect()
  return r ? r.height / r.width : 1.294
}
function pageAt(x: number, y: number): HTMLElement | null {
  for (const n of document.elementsFromPoint(x, y)) {
    const p = (n as HTMLElement).closest?.('[data-page]') as HTMLElement | null
    if (p) return p
  }
  return null
}
/** Page most visible in the scroll container. */
function visiblePage(): number {
  if (!scroller.value || !pdf.value) return 1
  const c = scroller.value.getBoundingClientRect()
  let best = 1
  let bestArea = -1
  scroller.value.querySelectorAll<HTMLElement>('[data-page]').forEach((el) => {
    const r = el.getBoundingClientRect()
    const area = Math.max(0, Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top))
    if (area > bestArea) {
      bestArea = area
      best = Number(el.dataset.page)
    }
  })
  return best
}

// ---------------------------------------------------------------- field ops
function ensureRecipient(): number | null {
  if (activeRecipientId.value && recipients.value.some((r) => r.id === activeRecipientId.value)) return activeRecipientId.value
  toasts.info('Add a recipient first', 'Fields are assigned to the person who fills them in.')
  leftOpen.value = true
  nextTick(() => recipientsPanel.value?.openAdd())
  return null
}

function addField(type: FieldType, page: number, center?: { x: number; y: number }) {
  const rid = ensureRecipient()
  if (!rid) return
  const size = defaultSize(type, aspectOf(page))
  const c = center ?? { x: 0.5, y: 0.4 }
  const box = clampBox({ x: c.x - size.width / 2, y: c.y - size.height / 2, ...size })
  const f: EditorField = { localId: newLocalId(), recipient_id: rid, field_type: type, page, ...box, required: type !== 'checkbox', label: null }
  fields.value.push(f)
  selectedId.value = f.localId
  dirty.value = true
}

function patchSelected(p: Partial<EditorField>) {
  const f = selected.value
  if (!f) return
  if (p.field_type && p.field_type !== f.field_type) {
    // Adopt the new type's default proportions, centred on the old box.
    const size = defaultSize(p.field_type, aspectOf(f.page))
    Object.assign(f, clampBox({ x: f.x + f.width / 2 - size.width / 2, y: f.y + f.height / 2 - size.height / 2, ...size }))
    if (p.field_type === 'checkbox') f.required = false
  }
  Object.assign(f, p)
  dirty.value = true
}

function updateBox(f: EditorField, box: Box, page?: number) {
  Object.assign(f, box)
  if (page) f.page = page
  dirty.value = true
}

function duplicateSelected() {
  const f = selected.value
  if (!f) return
  const copy: EditorField = { ...f, localId: newLocalId(), id: undefined, ...clampBox({ x: f.x + 0.02, y: f.y + f.height + 0.01, width: f.width, height: f.height }) }
  fields.value.push(copy)
  selectedId.value = copy.localId
  dirty.value = true
}

function removeSelected() {
  if (!selected.value) return
  fields.value = fields.value.filter((f) => f.localId !== selectedId.value)
  selectedId.value = null
  dirty.value = true
}

// ---------------------------------------------------------------- palette drag
const ghost = ref<{ type: FieldType; x: number; y: number; w: number; h: number; over: boolean } | null>(null)
let dragInfo: { type: FieldType; sx: number; sy: number; started: boolean; pointerType: string } | null = null

function onPalettePointer(type: FieldType, e: PointerEvent) {
  if (e.button !== 0) return
  e.preventDefault()
  dragInfo = { type, sx: e.clientX, sy: e.clientY, started: false, pointerType: e.pointerType }
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragEnd)
  window.addEventListener('pointercancel', onDragCancel)
}
function onDragMove(e: PointerEvent) {
  if (!dragInfo) return
  if (!dragInfo.started) {
    if (Math.hypot(e.clientX - dragInfo.sx, e.clientY - dragInfo.sy) < 6) return
    dragInfo.started = true
    if (dragInfo.pointerType !== 'mouse') leftOpen.value = false
  }
  const p = pageAt(e.clientX, e.clientY)
  const ref = p ?? pageEl(visiblePage())
  const r = ref?.getBoundingClientRect()
  const size = defaultSize(dragInfo.type, r ? r.height / r.width : 1.294)
  const pw = r?.width ?? 600
  ghost.value = { type: dragInfo.type, x: e.clientX, y: e.clientY, w: size.width * pw, h: size.height * (r?.height ?? 776), over: !!p }
}
function onDragEnd(e: PointerEvent) {
  const info = dragInfo
  cleanupDrag()
  if (!info) return
  if (!info.started) {
    // A tap/click: drop onto the centre of the visible page.
    addField(info.type, visiblePage())
    leftOpen.value = false
    return
  }
  const p = pageAt(e.clientX, e.clientY)
  if (!p) return
  const r = p.getBoundingClientRect()
  addField(info.type, Number(p.dataset.page), { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1) })
}
function onDragCancel() {
  cleanupDrag()
}
function cleanupDrag() {
  dragInfo = null
  ghost.value = null
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
  window.removeEventListener('pointercancel', onDragCancel)
}

// ---------------------------------------------------------------- recipients
function onRecipientAdded(r: Recipient) {
  recipients.value.push(r)
}
function onRecipientUpdated(r: Recipient) {
  const i = recipients.value.findIndex((x) => x.id === r.id)
  if (i >= 0) recipients.value[i] = r
}
function onRecipientRemoved(rid: number) {
  recipients.value = recipients.value.filter((r) => r.id !== rid)
  fields.value = fields.value.filter((f) => f.recipient_id !== rid)
  if (selected.value === null) selectedId.value = null
  if (activeRecipientId.value === rid) activeRecipientId.value = recipients.value[0]?.id ?? null
}
async function setSequential(v: boolean) {
  if (!doc.value) return
  try {
    doc.value = { ...doc.value, ...(await documentsApi.update(id, { sequential_signing: v })), fields: doc.value.fields }
  } catch (e) {
    toasts.error('Couldn’t update signing order', errorMessage(e))
  }
}

// ---------------------------------------------------------------- title
async function saveTitle() {
  const t = title.value.trim()
  if (!doc.value) return
  if (!t) {
    title.value = doc.value.title
    return
  }
  if (t === doc.value.title) return
  try {
    const d = await documentsApi.update(id, { title: t })
    doc.value.title = d.title
    title.value = d.title
    document.title = `${d.title} · PaperSign`
  } catch (e) {
    title.value = doc.value.title
    toasts.error('Couldn’t rename document', errorMessage(e))
  }
}

// ---------------------------------------------------------------- save / send
async function save(silent = false): Promise<boolean> {
  if (saving.value) return false
  saving.value = true
  try {
    const payload: FieldInput[] = fields.value.map((f) => ({
      ...(f.id ? { id: f.id } : {}),
      recipient_id: f.recipient_id,
      field_type: f.field_type,
      page: f.page,
      ...clampBox(f),
      required: f.required,
      label: f.label,
    }))
    const saved = await documentsApi.saveFields(id, payload)
    const selIndex = fields.value.findIndex((f) => f.localId === selectedId.value)
    fields.value = saved.map(toEditor)
    selectedId.value = selIndex >= 0 ? (fields.value[selIndex]?.localId ?? null) : null
    dirty.value = false
    if (!silent) toasts.success('Changes saved')
    return true
  } catch (e) {
    // CR-002: per-field problems are keyed "fields[<index>].<attribute>" (index into the payload).
    let detail = errorMessage(e)
    if (e instanceof ApiError && Object.keys(e.details).length) {
      const msgs: string[] = []
      let firstIndex: number | null = null
      for (const [k, list] of Object.entries(e.details)) {
        const m = /^fields\[(\d+)\]\.?(\w*)$/.exec(k)
        if (m) {
          const f = fields.value[Number(m[1])]
          if (firstIndex === null && f) firstIndex = Number(m[1])
          const what = f ? `${fieldTypeLabel[f.field_type]} field on page ${f.page}` : 'A field'
          msgs.push(`${what}: ${m[2] ? `${m[2].replace(/_/g, ' ')} ` : ''}${list[0]}`)
        } else msgs.push(...list.map((msg) => `${k.replace(/_/g, ' ')} ${msg}`))
      }
      detail = msgs.join(' ')
      if (firstIndex !== null) {
        const f = fields.value[firstIndex]
        selectedId.value = f.localId
        pageEl(f.page)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }
    toasts.error('Couldn’t save fields', detail)
    return false
  } finally {
    saving.value = false
  }
}

const sendOpen = ref(false)
const sending = ref(false)
const sendErrors = ref<string[]>([])
async function openSend() {
  sendErrors.value = []
  if (dirty.value && !(await save(true))) return
  sendOpen.value = true
}
async function send(opts: { message: string | null; sequential_signing: boolean }) {
  sending.value = true
  sendErrors.value = []
  try {
    if (dirty.value && !(await save(true))) return
    await documentsApi.update(id, opts)
    await documentsApi.send(id)
    dirty.value = false
    sendOpen.value = false
    toasts.success('Document sent', 'Recipients will receive an email with their signing link.')
    router.push(`/documents/${id}`)
  } catch (e) {
    if (e instanceof ApiError && e.code === 'not_ready') sendErrors.value = e.detailMessages.length ? e.detailMessages : [e.message]
    else toasts.error('Couldn’t send document', errorMessage(e))
  } finally {
    sending.value = false
  }
}

// ---------------------------------------------------------------- keyboard & guards
function isTyping(t: EventTarget | null) {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}
function onKey(e: KeyboardEvent) {
  const mod = e.metaKey || e.ctrlKey
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault()
    save()
    return
  }
  if (isTyping(e.target) || sendOpen.value || confirm.current) return
  const f = selected.value
  if (!f) return
  if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    removeSelected()
  } else if (mod && e.key.toLowerCase() === 'd') {
    e.preventDefault()
    duplicateSelected()
  } else if (e.key === 'Escape') {
    selectedId.value = null
  } else if (e.key.startsWith('Arrow')) {
    e.preventDefault()
    const step = e.shiftKey ? 0.01 : 0.002
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
    updateBox(f, clampBox({ x: f.x + dx, y: f.y + dy, width: f.width, height: f.height }))
  }
}
function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) {
    e.preventDefault()
    e.returnValue = ''
  }
}
onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('beforeunload', onBeforeUnload)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('beforeunload', onBeforeUnload)
  cleanupDrag()
  destroyPdf(pdf.value)
})
onBeforeRouteLeave(async () => {
  if (!dirty.value) return true
  const { confirmed } = await confirm.ask({
    title: 'Discard unsaved changes?',
    message: 'You have field changes that haven’t been saved.',
    confirmText: 'Discard changes',
    cancelText: 'Keep editing',
    danger: true,
  })
  return confirmed
})

const zoomPct = computed(() => `${Math.round(zoom.value * 100)}%`)
const setZoom = (z: number) => (zoom.value = clamp(Math.round(z * 100) / 100, 0.5, 2))
</script>

<template>
  <div class="flex h-dvh flex-col bg-slate-100">
    <!-- Top bar -->
    <header class="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-2 sm:px-3">
      <Button variant="ghost" icon-only to="/" aria-label="Back to documents"><ArrowLeft class="size-5" /></Button>
      <Button variant="ghost" icon-only class="lg:hidden" aria-label="Recipients and fields" @click="leftOpen = true"><PanelLeft class="size-5" /></Button>
      <div class="min-w-0 flex-1">
        <input
          v-if="doc"
          v-model="title"
          aria-label="Document title"
          maxlength="200"
          class="w-full max-w-md truncate rounded-md bg-transparent px-2 py-1 text-[15px] font-semibold text-slate-900 hover:bg-slate-100 focus:bg-white focus:ring-2 focus:ring-brand-500 focus:outline-none"
          @blur="saveTitle"
          @keydown.enter="($event.target as HTMLInputElement).blur()"
        />
        <Skeleton v-else class="h-5 w-48" />
        <p class="hidden px-2 text-xs text-slate-500 sm:block" aria-live="polite">
          <span v-if="saving" class="inline-flex items-center gap-1"><LoaderCircle class="size-3 animate-spin" />Saving…</span>
          <span v-else-if="dirty" class="text-amber-600">Unsaved changes</span>
          <span v-else-if="doc" class="inline-flex items-center gap-1"><Check class="size-3" />All changes saved</span>
        </p>
      </div>
      <div class="hidden items-center rounded-lg ring-1 ring-slate-200 md:flex">
        <button type="button" class="inline-flex size-9 items-center justify-center text-slate-500 hover:text-slate-900 disabled:opacity-40" aria-label="Zoom out" :disabled="zoom <= 0.5" @click="setZoom(zoom - 0.1)"><Minus class="size-4" /></button>
        <button type="button" class="h-9 w-14 text-xs font-medium text-slate-600 tabular-nums hover:text-slate-900" title="Fit to width" @click="zoom = 1">{{ zoomPct }}</button>
        <button type="button" class="inline-flex size-9 items-center justify-center text-slate-500 hover:text-slate-900 disabled:opacity-40" aria-label="Zoom in" :disabled="zoom >= 2" @click="setZoom(zoom + 0.1)"><Plus class="size-4" /></button>
      </div>
      <Button variant="secondary" :loading="saving" :disabled="!dirty || !doc" class="max-sm:hidden" @click="save()"><Save class="size-4" />Save</Button>
      <Button :disabled="!doc" @click="openSend"><Send class="size-4" /><span class="hidden sm:inline">Send</span></Button>
    </header>

    <div v-if="loadError" class="flex flex-1 items-center justify-center p-6 text-center">
      <div>
        <p class="text-sm text-rose-600">{{ loadError }}</p>
        <Button variant="secondary" class="mt-4" to="/">Back to documents</Button>
      </div>
    </div>

    <div v-else class="relative flex min-h-0 flex-1">
      <!-- Left: recipients + palette -->
      <div v-if="leftOpen" class="fixed inset-0 z-40 bg-slate-900/30 lg:hidden" @click="leftOpen = false" />
      <aside
        :class="[
          'z-50 flex w-72 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-slate-50 scrollbar-thin transition-transform',
          'fixed inset-y-0 left-0 max-w-[88vw] lg:static lg:translate-x-0',
          leftOpen ? 'translate-x-0 shadow-pop' : '-translate-x-full',
        ]"
        aria-label="Recipients and fields"
      >
        <div class="flex items-center justify-between px-4 pt-3 lg:hidden">
          <span class="text-sm font-semibold">Build your document</span>
          <Button variant="ghost" icon-only aria-label="Close panel" @click="leftOpen = false"><X class="size-5" /></Button>
        </div>
        <div v-if="doc" class="space-y-6 p-4">
          <RecipientsPanel
            ref="recipientsPanel"
            :doc-id="id"
            :recipients="recipients"
            :active-id="activeRecipientId"
            :field-counts="fieldCounts"
            :sequential="doc.sequential_signing"
            @added="onRecipientAdded"
            @updated="onRecipientUpdated"
            @removed="onRecipientRemoved"
            @activate="activeRecipientId = $event"
            @sequential="setSequential"
          />
          <div>
            <p v-if="activeRecipientId" class="mb-2 flex items-center gap-1.5 text-xs text-slate-500">
              <span class="size-2 rounded-full" :style="{ backgroundColor: activeColor?.solid }" />New fields for <strong class="font-medium text-slate-700">{{ recipientName(activeRecipientId) }}</strong>
            </p>
            <FieldPalette :color="activeColor" :disabled="!pdf" @pointer-start="onPalettePointer" @add="(t) => addField(t, visiblePage())" />
          </div>
        </div>
        <div v-else class="space-y-3 p-4">
          <Skeleton v-for="i in 6" :key="i" class="h-11" />
        </div>
      </aside>

      <!-- Center: pages -->
      <div ref="scroller" class="min-w-0 flex-1 overflow-auto py-6" @pointerdown.self="selectedId = null">
        <PdfViewer v-if="pdf" :pdf="pdf" :zoom="zoom" :max-width="860" :padding="16" @click.self="selectedId = null">
          <template #overlay="{ page }">
            <div class="absolute inset-0" @pointerdown.self="selectedId = null">
              <FieldBox
                v-for="f in fieldsOnPage(page)"
                :key="f.localId"
                :field="f"
                :color="colors.get(f.recipient_id) ?? recipientColor(0)"
                :recipient-name="recipientName(f.recipient_id)"
                :selected="selectedId === f.localId"
                @select="selectedId = f.localId"
                @change="(box, p) => updateBox(f, box, p)"
              />
            </div>
          </template>
        </PdfViewer>
        <div v-else class="mx-auto w-full max-w-[860px] px-4">
          <div class="aspect-[1/1.294] w-full animate-pulse rounded bg-white shadow-page" />
        </div>
      </div>

      <!-- Right: properties (desktop) -->
      <aside class="hidden w-72 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4 scrollbar-thin xl:block" aria-label="Field properties">
        <FieldProperties :field="selected" :recipients="recipients" @patch="patchSelected" @duplicate="duplicateSelected" @remove="removeSelected" />
      </aside>

      <!-- Properties (smaller screens): floating panel -->
      <Transition enter-active-class="transition duration-200" enter-from-class="translate-y-4 opacity-0" leave-active-class="transition duration-150" leave-to-class="translate-y-4 opacity-0">
        <div v-if="selected" class="fixed inset-x-2 bottom-2 z-30 max-h-[55dvh] overflow-y-auto rounded-2xl bg-white p-4 shadow-pop ring-1 ring-slate-200 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-80 xl:hidden">
          <button type="button" class="absolute top-2 right-2 inline-flex size-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100" aria-label="Close properties" @click="selectedId = null"><X class="size-4" /></button>
          <FieldProperties :field="selected" :recipients="recipients" @patch="patchSelected" @duplicate="duplicateSelected" @remove="removeSelected" />
        </div>
      </Transition>
    </div>

    <!-- Drag ghost -->
    <div
      v-if="ghost"
      class="pointer-events-none fixed z-[70] flex items-center justify-center gap-1 rounded-[4px] text-[11px] font-semibold shadow-lg"
      :style="{
        left: `${ghost.x - ghost.w / 2}px`,
        top: `${ghost.y - ghost.h / 2}px`,
        width: `${ghost.w}px`,
        height: `${ghost.h}px`,
        backgroundColor: activeColor?.fill ?? 'rgba(99,102,241,.15)',
        boxShadow: `inset 0 0 0 1.5px ${activeColor?.solid ?? '#6366f1'}`,
        color: activeColor?.text ?? '#4338ca',
        opacity: ghost.over ? 1 : 0.6,
      }"
    >
      <component :is="fieldIcon[ghost.type]" class="size-3.5 shrink-0" />
      <span v-if="ghost.type !== 'checkbox'" class="truncate">{{ fieldTypeLabel[ghost.type] }}</span>
    </div>

    <SendDialog
      v-if="doc"
      :open="sendOpen"
      :doc="doc"
      :recipients="recipients"
      :field-counts="fieldCounts"
      :sending="sending"
      :server-errors="sendErrors"
      @close="sendOpen = false"
      @send="send"
    />
  </div>
</template>
