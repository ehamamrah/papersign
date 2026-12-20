<script setup lang="ts">
import { computed } from 'vue'
import type { EditorField } from './types'
import type { RecipientColor } from '@/lib/colors'
import { fieldIcon, fieldPlaceholder } from '@/lib/fields'
import { boxStyle, clampBox, type Box } from '@/lib/geometry'

const props = defineProps<{ field: EditorField; color: RecipientColor; recipientName?: string; selected: boolean }>()
const emit = defineEmits<{
  select: []
  change: [box: Box, page?: number]
  commit: []
}>()

const MIN_W = 0.02
const MIN_H = 0.01
const isCheckbox = computed(() => props.field.field_type === 'checkbox')
const text = computed(() => props.field.label || fieldPlaceholder[props.field.field_type])

type Mode = 'move' | 'resize'
let start: { mode: Mode; px: number; py: number; box: Box; rect: DOMRect; moved: boolean } | null = null

function pageRect(el: HTMLElement): DOMRect | null {
  return el.closest<HTMLElement>('[data-page]')?.getBoundingClientRect() ?? null
}

function onDown(e: PointerEvent, mode: Mode) {
  if (e.button !== 0) return
  e.stopPropagation()
  e.preventDefault()
  emit('select')
  const el = e.currentTarget as HTMLElement
  const rect = pageRect(el)
  if (!rect) return
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  const f = props.field
  start = { mode, px: e.clientX, py: e.clientY, box: { x: f.x, y: f.y, width: f.width, height: f.height }, rect, moved: false }
  ;(el.closest('[data-field]') as HTMLElement | null)?.focus({ preventScroll: true })
}

function onMove(e: PointerEvent) {
  if (!start) return
  const dx = (e.clientX - start.px) / start.rect.width
  const dy = (e.clientY - start.py) / start.rect.height
  if (!start.moved && Math.abs(e.clientX - start.px) + Math.abs(e.clientY - start.py) < 3) return
  start.moved = true
  const b = start.box
  if (start.mode === 'move') {
    emit('change', clampBox({ ...b, x: b.x + dx, y: b.y + dy }, MIN_W, MIN_H))
  } else if (isCheckbox.value) {
    // keep checkboxes square in screen space
    const d = Math.max(dx, dy * (start.rect.height / start.rect.width))
    const w = Math.max(MIN_W, Math.min(b.width + d, 1 - b.x))
    const h = Math.min((w * start.rect.width) / start.rect.height, 1 - b.y)
    emit('change', clampBox({ ...b, width: (h * start.rect.height) / start.rect.width, height: h }, MIN_W, MIN_H))
  } else {
    emit('change', clampBox({ ...b, width: Math.min(b.width + dx, 1 - b.x), height: Math.min(b.height + dy, 1 - b.y) }, MIN_W, MIN_H))
  }
}

function onUp(e: PointerEvent) {
  if (!start) return
  const s = start
  start = null
  if (!s.moved) return
  if (s.mode === 'move') {
    // Dropped over a different page? Move the field there.
    const target = document
      .elementsFromPoint(e.clientX, e.clientY)
      .map((n) => (n as HTMLElement).closest?.('[data-page]') as HTMLElement | null)
      .find((n) => n)
    const targetPage = target ? Number(target.dataset.page) : props.field.page
    if (target && targetPage !== props.field.page) {
      const r = target.getBoundingClientRect()
      const offX = (s.px - s.rect.left) / s.rect.width - s.box.x
      const offY = (s.py - s.rect.top) / s.rect.height - s.box.y
      const hScale = s.rect.height / r.height
      emit(
        'change',
        clampBox({ x: (e.clientX - r.left) / r.width - offX, y: (e.clientY - r.top) / r.height - offY * hScale, width: s.box.width, height: s.box.height * hScale }, MIN_W, MIN_H),
        targetPage,
      )
    }
  }
  emit('commit')
}
</script>

<template>
  <div
    data-field
    :tabindex="0"
    role="button"
    :aria-label="`${field.field_type} field${recipientName ? ` for ${recipientName}` : ''}`"
    :aria-pressed="selected"
    :class="[
      'group absolute touch-none rounded-[4px] outline-none',
      selected ? 'z-20' : 'z-10 hover:z-20',
    ]"
    :style="{
      ...boxStyle(field),
      backgroundColor: color.fill,
      boxShadow: selected ? `0 0 0 2px ${color.solid}, 0 6px 16px -6px ${color.solid}88` : `inset 0 0 0 1.5px ${color.solid}`,
    }"
    @pointerdown="onDown($event, 'move')"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
  >
    <div class="flex h-full w-full cursor-move items-center justify-center gap-1 overflow-hidden px-1" :style="{ color: color.text }">
      <component :is="fieldIcon[field.field_type]" :class="isCheckbox ? 'size-[70%] max-h-5 max-w-5' : 'size-3.5 shrink-0'" />
      <span v-if="!isCheckbox" class="truncate text-[11px] leading-none font-semibold">{{ text }}</span>
      <span v-if="field.required && !isCheckbox" class="text-[11px] leading-none font-bold" aria-hidden="true">*</span>
    </div>
    <span
      v-if="selected && recipientName"
      class="pointer-events-none absolute -top-6 left-0 max-w-[200px] truncate rounded-md px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white shadow"
      :style="{ backgroundColor: color.solid }"
      >{{ recipientName }}</span
    >
    <span
      :class="['absolute -right-1.5 -bottom-1.5 size-3.5 cursor-nwse-resize rounded-full border-2 border-white shadow transition-opacity', selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100']"
      :style="{ backgroundColor: color.solid }"
      aria-hidden="true"
      @pointerdown="onDown($event, 'resize')"
    >
      <span class="absolute -inset-3" />
    </span>
  </div>
</template>
