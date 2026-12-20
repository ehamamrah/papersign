<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import SignaturePad from 'signature_pad'
import { Eraser, PenLine, Type, Undo2 } from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import Button from '@/components/ui/Button.vue'
import { initials as toInitials } from '@/lib/colors'
import { SIGNATURE_FONTS, trimCanvasToDataUrl, typedSignatureToDataUrl, type SignatureFontId } from '@/lib/signature'

const props = defineProps<{ open: boolean; kind: 'signature' | 'initials'; signerName: string; canClear?: boolean }>()
const emit = defineEmits<{ close: []; adopt: [dataUrl: string]; clear: [] }>()

const tab = ref<'draw' | 'type'>('draw')
const typed = ref('')
const font = ref<SignatureFontId>('caveat')
const canvas = ref<HTMLCanvasElement | null>(null)
const isEmpty = ref(true)
const busy = ref(false)
let pad: SignaturePad | null = null
let ro: ResizeObserver | null = null

const title = computed(() => (props.kind === 'initials' ? 'Add your initials' : 'Add your signature'))
const defaultTyped = computed(() => (props.kind === 'initials' ? toInitials(props.signerName) : props.signerName))
const canAdopt = computed(() => (tab.value === 'draw' ? !isEmpty.value : !!typed.value.trim()))

function sizeCanvas() {
  const c = canvas.value
  if (!c || !pad) return
  const ratio = Math.max(window.devicePixelRatio || 1, 1)
  const data = pad.toData()
  c.width = c.offsetWidth * ratio
  c.height = c.offsetHeight * ratio
  c.getContext('2d')!.scale(ratio, ratio)
  pad.clear()
  if (data.length) pad.fromData(data)
}

function setupPad() {
  if (!canvas.value) return
  pad?.off()
  pad = new SignaturePad(canvas.value, {
    penColor: '#0f172a',
    backgroundColor: 'rgba(0,0,0,0)',
    minWidth: 0.8,
    maxWidth: 2.6,
    velocityFilterWeight: 0.6,
  })
  pad.addEventListener('endStroke', () => (isEmpty.value = pad?.isEmpty() ?? true))
  isEmpty.value = true
  sizeCanvas()
  ro?.disconnect()
  ro = new ResizeObserver(() => sizeCanvas())
  ro.observe(canvas.value)
}

watch(
  () => props.open,
  async (o) => {
    if (o) {
      typed.value = defaultTyped.value
      await nextTick()
      if (tab.value === 'draw') setupPad()
    } else {
      ro?.disconnect()
      pad?.off()
      pad = null
    }
  },
)
watch(tab, async (t) => {
  if (t === 'draw' && props.open) {
    await nextTick()
    setupPad()
  }
})
onBeforeUnmount(() => {
  ro?.disconnect()
  pad?.off()
})

function undo() {
  if (!pad) return
  const d = pad.toData()
  d.pop()
  pad.fromData(d)
  isEmpty.value = pad.isEmpty()
}
function clearPad() {
  pad?.clear()
  isEmpty.value = true
}

async function adopt() {
  busy.value = true
  try {
    let url: string | null = null
    if (tab.value === 'draw' && canvas.value && pad && !pad.isEmpty()) url = trimCanvasToDataUrl(canvas.value, 6)
    else if (tab.value === 'type') url = await typedSignatureToDataUrl(typed.value, font.value)
    if (url) emit('adopt', url)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <BottomSheet :open="open" :title="title" @close="emit('close')">
    <div class="space-y-4">
      <div class="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
        <button
          v-for="t in (['draw', 'type'] as const)"
          :key="t"
          type="button"
          role="tab"
          :aria-selected="tab === t"
          :class="['inline-flex h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium transition', tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500']"
          @click="tab = t"
        >
          <PenLine v-if="t === 'draw'" class="size-4" /><Type v-else class="size-4" />{{ t === 'draw' ? 'Draw' : 'Type' }}
        </button>
      </div>

      <div v-if="tab === 'draw'">
        <div class="relative overflow-hidden rounded-xl bg-white ring-1 ring-slate-300">
          <canvas
            ref="canvas"
            :class="['block w-full touch-none', kind === 'initials' ? 'h-40' : 'h-48 sm:h-52']"
            :aria-label="kind === 'initials' ? 'Draw your initials' : 'Draw your signature'"
          />
          <div class="pointer-events-none absolute inset-x-6 bottom-10 border-b border-dashed border-slate-300" />
          <span class="pointer-events-none absolute bottom-11 left-6 text-lg text-slate-300">×</span>
          <p v-if="isEmpty" class="pointer-events-none absolute inset-x-0 top-4 text-center text-sm text-slate-400">
            {{ kind === 'initials' ? 'Draw your initials here' : 'Draw your signature here' }}
          </p>
        </div>
        <div class="mt-2 flex justify-end gap-1">
          <Button variant="ghost" size="sm" :disabled="isEmpty" @click="undo"><Undo2 class="size-4" />Undo</Button>
          <Button variant="ghost" size="sm" :disabled="isEmpty" @click="clearPad"><Eraser class="size-4" />Clear</Button>
        </div>
      </div>

      <div v-else class="space-y-3">
        <label class="block">
          <span class="sr-only">{{ kind === 'initials' ? 'Your initials' : 'Your full name' }}</span>
          <input
            v-model="typed"
            type="text"
            autocomplete="name"
            :maxlength="kind === 'initials' ? 6 : 60"
            class="h-12 w-full rounded-xl bg-white px-4 text-base shadow-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-brand-500 focus:outline-none"
            :placeholder="kind === 'initials' ? 'Initials' : 'Full name'"
          />
        </label>
        <div class="grid gap-2" role="radiogroup" aria-label="Signature style">
          <button
            v-for="f in SIGNATURE_FONTS"
            :key="f.id"
            type="button"
            role="radio"
            :aria-checked="font === f.id"
            :class="[
              'flex h-20 items-center overflow-hidden rounded-xl bg-white px-5 text-left ring-1 transition',
              font === f.id ? 'ring-2 ring-brand-500' : 'ring-slate-200 hover:ring-slate-300',
            ]"
            @click="font = f.id"
          >
            <span :class="['truncate text-4xl text-slate-900', f.id === 'dancing' ? 'font-script-alt' : 'font-script']">{{ typed || defaultTyped || 'Your name' }}</span>
          </button>
        </div>
      </div>

      <p class="text-xs leading-relaxed text-slate-500">
        By selecting <strong class="font-medium text-slate-700">Adopt and sign</strong>, I agree that this mark is the electronic representation of my
        {{ kind === 'initials' ? 'initials' : 'signature' }} for all purposes when I use it on documents.
      </p>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button v-if="canClear" variant="ghost" size="lg" class="sm:mr-auto" @click="emit('clear')">Remove from field</Button>
        <Button variant="secondary" size="lg" class="max-sm:hidden" @click="emit('close')">Cancel</Button>
        <Button size="lg" :disabled="!canAdopt" :loading="busy" @click="adopt">Adopt and sign</Button>
      </div>
    </div>
  </BottomSheet>
</template>
