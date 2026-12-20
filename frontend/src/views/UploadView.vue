<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, FileText, UploadCloud, X } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Input from '@/components/ui/Input.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { documentsApi } from '@/api/documents'
import { ApiError, errorMessage } from '@/api/client'
import { fileSize } from '@/lib/format'
import { useToasts } from '@/stores/toasts'

const MAX = 20 * 1024 * 1024
const router = useRouter()
const toasts = useToasts()
const file = ref<File | null>(null)
const title = ref('')
const dragging = ref(false)
const error = ref('')
const progress = ref<number | null>(null)
const input = ref<HTMLInputElement | null>(null)
let dragDepth = 0

function pick(f: File | undefined | null) {
  error.value = ''
  if (!f) return
  const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
  if (!isPdf) return (error.value = 'Only PDF files are supported.')
  if (f.size > MAX) return (error.value = `That file is ${fileSize(f.size)}. The maximum is 20 MB.`)
  file.value = f
  title.value = f.name.replace(/\.pdf$/i, '')
}
function onDrop(e: DragEvent) {
  dragDepth = 0
  dragging.value = false
  pick(e.dataTransfer?.files?.[0])
}
function onEnter() {
  dragDepth++
  dragging.value = true
}
function onLeave() {
  if (--dragDepth <= 0) dragging.value = false
}
function reset() {
  file.value = null
  title.value = ''
  if (input.value) input.value.value = ''
}

async function upload() {
  if (!file.value) return
  progress.value = 0
  error.value = ''
  try {
    const doc = await documentsApi.upload(file.value, title.value.trim() || undefined, (f) => (progress.value = f))
    toasts.success('Document uploaded', 'Now add recipients and place fields.')
    router.replace(`/documents/${doc.id}/edit`)
  } catch (e) {
    progress.value = null
    error.value = e instanceof ApiError && e.detailMessages.length ? e.detailMessages.join(' ') : errorMessage(e, 'Upload failed.')
  }
}
</script>

<template>
  <div class="mx-auto max-w-2xl">
    <PageHeader title="New document" description="Upload the PDF you want signed. You’ll add recipients and fields next.">
      <template #eyebrow>
        <RouterLink to="/" class="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft class="size-4" />Documents</RouterLink>
      </template>
    </PageHeader>

    <Card>
      <div
        v-if="!file"
        :class="[
          'relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-14 text-center transition-colors',
          dragging ? 'border-brand-500 bg-brand-50/60' : 'border-slate-300 hover:border-slate-400',
        ]"
        @dragenter.prevent="onEnter"
        @dragleave.prevent="onLeave"
        @dragover.prevent
        @drop.prevent="onDrop"
      >
        <div class="mb-4 flex size-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
          <UploadCloud class="size-7" />
        </div>
        <p class="text-base font-medium text-slate-900">Drop your PDF here</p>
        <p class="mt-1 text-sm text-slate-500">or choose a file from your device · PDF up to 20 MB</p>
        <Button class="mt-6" @click="input?.click()">Choose file</Button>
        <input ref="input" type="file" accept="application/pdf,.pdf" class="sr-only" aria-label="Choose PDF file" @change="pick(($event.target as HTMLInputElement).files?.[0])" />
      </div>

      <form v-else class="space-y-5" @submit.prevent="upload">
        <div class="flex items-center gap-4 rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <div class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 ring-1 ring-rose-100"><FileText class="size-5" /></div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-slate-900">{{ file.name }}</p>
            <p class="text-xs text-slate-500">{{ fileSize(file.size) }}</p>
          </div>
          <Button v-if="progress === null" variant="ghost" icon-only aria-label="Remove file" @click="reset"><X class="size-4" /></Button>
        </div>
        <Input v-model="title" label="Document title" :maxlength="200" required :disabled="progress !== null" />
        <div v-if="progress !== null" class="space-y-2" aria-live="polite">
          <div class="h-2 overflow-hidden rounded-full bg-slate-100">
            <div class="h-full rounded-full bg-brand-600 transition-[width] duration-200" :style="{ width: `${Math.round(progress * 100)}%` }" />
          </div>
          <p class="text-xs text-slate-500">{{ progress < 1 ? `Uploading… ${Math.round(progress * 100)}%` : 'Processing…' }}</p>
        </div>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" :disabled="progress !== null" @click="reset">Cancel</Button>
          <Button type="submit" :loading="progress !== null" :disabled="!title.trim()">Upload and continue</Button>
        </div>
      </form>
      <p v-if="error" class="mt-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">{{ error }}</p>
    </Card>
  </div>
</template>
