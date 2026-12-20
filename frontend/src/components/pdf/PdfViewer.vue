<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import PdfPage from './PdfPage.vue'
import { pageSize, type PDFDocumentProxy, type PDFPageProxy } from '@/lib/pdf'

const props = withDefaults(
  defineProps<{
    pdf: PDFDocumentProxy
    /** 1 = fit to container width (capped by maxWidth). */
    zoom?: number
    maxWidth?: number
    /** horizontal padding inside the scroll container, px */
    padding?: number
    showPageNumbers?: boolean
  }>(),
  { zoom: 1, maxWidth: 880, padding: 16, showPageNumbers: true },
)
const emit = defineEmits<{ ready: [pages: number] }>()
defineSlots<{ overlay(props: { page: number; width: number; height: number }): unknown }>()

const container = ref<HTMLElement | null>(null)
const pages = shallowRef<{ proxy: PDFPageProxy; aspect: number }[]>([])
const fitWidth = ref(0)
const width = ref(0)
let ro: ResizeObserver | null = null

async function loadPages() {
  const list = await Promise.all(
    Array.from({ length: props.pdf.numPages }, (_, i) => props.pdf.getPage(i + 1)),
  )
  pages.value = list.map((proxy) => {
    const s = pageSize(proxy)
    return { proxy, aspect: s.height / s.width }
  })
  emit('ready', list.length)
}

function measure() {
  if (!container.value) return
  const avail = container.value.clientWidth - props.padding * 2
  fitWidth.value = Math.max(200, Math.min(avail, props.maxWidth))
}
watch([fitWidth, () => props.zoom], () => (width.value = Math.round(fitWidth.value * props.zoom)), { immediate: true })
watch(() => props.pdf, loadPages)

onMounted(() => {
  measure()
  loadPages()
  ro = new ResizeObserver(() => measure())
  if (container.value) ro.observe(container.value)
})
onBeforeUnmount(() => ro?.disconnect())

defineExpose({
  /** Scroll a page into view. */
  scrollToPage(n: number) {
    container.value?.querySelector(`[data-page="${n}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  },
})
</script>

<template>
  <div ref="container" class="w-full" :style="{ paddingInline: `${padding}px` }">
    <div v-if="width" class="flex flex-col items-center gap-6 py-2" :style="{ minWidth: `${width}px` }">
      <div v-for="(p, i) in pages" :key="i" class="flex flex-col items-center gap-2">
        <PdfPage :page="p.proxy" :page-number="i + 1" :width="width" :aspect="p.aspect">
          <slot name="overlay" :page="i + 1" :width="width" :height="width * p.aspect" />
        </PdfPage>
        <p v-if="showPageNumbers" class="text-xs text-slate-400 tabular-nums">Page {{ i + 1 }} of {{ pages.length }}</p>
      </div>
    </div>
  </div>
</template>
