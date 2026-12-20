<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { RenderTask } from 'pdfjs-dist'
import { renderPage, type PDFPageProxy } from '@/lib/pdf'

const props = defineProps<{
  page: PDFPageProxy
  pageNumber: number
  /** CSS width in px; height is derived from the page aspect ratio. */
  width: number
  aspect: number
}>()
const emit = defineEmits<{ rendered: [pageNumber: number] }>()

const root = ref<HTMLElement | null>(null)
const host = ref<HTMLElement | null>(null)
const visible = ref(false)
const rendered = ref(false)
let renderedWidth = 0
let task: RenderTask | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let io: IntersectionObserver | null = null

async function draw() {
  if (!host.value || !visible.value || !props.width) return
  if (Math.abs(renderedWidth - props.width) < 1 && rendered.value) return
  task?.cancel()
  const canvas = document.createElement('canvas')
  canvas.className = 'absolute inset-0 h-full w-full'
  canvas.setAttribute('aria-hidden', 'true')
  const width = props.width
  const t = renderPage(props.page, canvas, width)
  task = t
  try {
    await t.promise
  } catch {
    return // cancelled
  }
  if (task !== t || !host.value) return
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  host.value.replaceChildren(canvas)
  renderedWidth = width
  rendered.value = true
  emit('rendered', props.pageNumber)
}

watch(
  () => props.width,
  () => {
    clearTimeout(timer)
    timer = setTimeout(draw, rendered.value ? 180 : 0)
  },
)

onMounted(() => {
  io = new IntersectionObserver(
    (entries) => {
      const v = entries.some((e) => e.isIntersecting)
      if (v && !visible.value) {
        visible.value = true
        draw()
      }
    },
    { rootMargin: '600px 0px' },
  )
  if (root.value) io.observe(root.value)
})
onBeforeUnmount(() => {
  io?.disconnect()
  task?.cancel()
  clearTimeout(timer)
})
</script>

<template>
  <div
    ref="root"
    class="relative mx-auto bg-white shadow-page ring-1 ring-slate-900/5 select-none"
    :style="{ width: `${width}px`, height: `${width * aspect}px` }"
    :data-page="pageNumber"
  >
    <div ref="host" class="absolute inset-0 overflow-hidden" />
    <div v-if="!rendered" class="absolute inset-0 flex flex-col gap-3 p-[8%]" aria-hidden="true">
      <div class="h-[3%] w-1/2 animate-pulse rounded bg-slate-100" />
      <div v-for="i in 8" :key="i" class="h-[1.6%] animate-pulse rounded bg-slate-100" :style="{ width: `${70 + ((i * 37) % 30)}%` }" />
    </div>
    <div class="absolute inset-0"><slot /></div>
  </div>
</template>
