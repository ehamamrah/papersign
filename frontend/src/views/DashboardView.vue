<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronLeft, ChevronRight, FilePlus2, Inbox, Search, SearchX } from 'lucide-vue-next'
import DocumentRow from '@/components/documents/DocumentRow.vue'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { documentsApi } from '@/api/documents'
import { errorMessage } from '@/api/client'
import { DOCUMENT_STATUSES, type DocumentStatus, type DocumentSummary, type ListMeta } from '@/api/types'
import { documentStatusShort } from '@/lib/format'
import { useAuthStore } from '@/stores/auth'
import { useToasts } from '@/stores/toasts'

const PER_PAGE = 20
const auth = useAuthStore()
const toasts = useToasts()
const route = useRoute()
const router = useRouter()

const status = ref<DocumentStatus | ''>((route.query.status as DocumentStatus) || '')
const scope = ref<'mine' | 'all'>(route.query.scope === 'all' && auth.isAdmin ? 'all' : 'mine')
const q = ref((route.query.q as string) || '')
const page = ref(Number(route.query.page) || 1)

const docs = ref<DocumentSummary[]>([])
const meta = ref<ListMeta | null>(null)
const loading = ref(true)
const error = ref('')
let ctrl: AbortController | null = null

const totalAll = computed(() => (meta.value ? Object.values(meta.value.counts).reduce((a, b) => a + b, 0) : 0))
const pages = computed(() => (meta.value ? Math.max(1, Math.ceil(meta.value.total / meta.value.per_page)) : 1))
const tabs = computed(() => [
  { value: '' as const, label: 'All', count: totalAll.value },
  ...DOCUMENT_STATUSES.map((s) => ({ value: s, label: documentStatusShort[s], count: meta.value?.counts[s] ?? 0 })),
])

async function load() {
  ctrl?.abort()
  ctrl = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const res = await documentsApi.list(
      { status: status.value || undefined, q: q.value.trim() || undefined, scope: scope.value, page: page.value, per_page: PER_PAGE },
      ctrl.signal,
    )
    docs.value = res.data
    meta.value = res.meta
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}

function syncQuery() {
  router.replace({
    query: {
      ...(status.value ? { status: status.value } : {}),
      ...(q.value.trim() ? { q: q.value.trim() } : {}),
      ...(scope.value === 'all' ? { scope: 'all' } : {}),
      ...(page.value > 1 ? { page: String(page.value) } : {}),
    },
  })
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(q, () => {
  clearTimeout(debounce)
  debounce = setTimeout(() => {
    page.value = 1
    syncQuery()
    load()
  }, 300)
})
watch([status, scope], () => {
  page.value = 1
  syncQuery()
  load()
})
function goto(p: number) {
  page.value = p
  syncQuery()
  load()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
onBeforeUnmount(() => {
  ctrl?.abort()
  clearTimeout(debounce)
})
load()

async function download(doc: DocumentSummary) {
  try {
    await documentsApi.downloadSigned(doc)
  } catch (e) {
    toasts.error('Download failed', errorMessage(e))
  }
}
const isFiltered = computed(() => !!q.value.trim() || !!status.value)
</script>

<template>
  <div>
    <PageHeader title="Documents" :description="`Welcome back, ${auth.user?.name?.split(' ')[0] ?? ''}. Here’s what’s happening with your documents.`">
      <template #actions>
        <Button to="/documents/new" class="max-lg:hidden"><FilePlus2 class="size-4" />New document</Button>
      </template>
    </PageHeader>

    <!-- Tabs -->
    <div class="-mx-4 mb-4 overflow-x-auto px-4 scrollbar-thin sm:mx-0 sm:px-0">
      <div class="inline-flex min-w-full gap-1 border-b border-slate-200 sm:min-w-0" role="tablist" aria-label="Filter by status">
        <button
          v-for="t in tabs"
          :key="t.value"
          type="button"
          role="tab"
          :aria-selected="status === t.value"
          :class="[
            '-mb-px inline-flex h-11 items-center gap-2 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors',
            status === t.value ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700',
          ]"
          @click="status = t.value"
        >
          {{ t.label }}
          <span
            v-if="meta"
            :class="['rounded-full px-1.5 py-px text-xs tabular-nums', status === t.value ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500']"
            >{{ t.count }}</span
          >
        </button>
      </div>
    </div>

    <!-- Toolbar -->
    <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div class="relative flex-1">
        <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
        <input
          v-model="q"
          type="search"
          placeholder="Search by title, recipient name or email"
          aria-label="Search documents"
          class="h-10 w-full rounded-lg bg-white pr-3 pl-9 text-base shadow-sm ring-1 ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-brand-500 focus:outline-none sm:text-sm"
        />
      </div>
      <div v-if="auth.isAdmin" class="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="Scope">
        <button
          v-for="s in (['mine', 'all'] as const)"
          :key="s"
          type="button"
          :aria-pressed="scope === s"
          :class="['h-8 flex-1 rounded-md px-3 text-sm font-medium transition sm:flex-none', scope === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700']"
          @click="scope = s"
        >
          {{ s === 'mine' ? 'My documents' : 'All documents' }}
        </button>
      </div>
    </div>

    <!-- List -->
    <div class="overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-200/70">
      <div class="hidden items-center gap-4 border-b border-slate-100 bg-slate-50/60 px-5 py-2.5 text-xs font-medium tracking-wide text-slate-500 uppercase sm:flex">
        <div class="w-10" />
        <div class="flex-1">Document</div>
        <div class="w-44">Status</div>
        <div class="hidden w-28 text-right md:block">Updated</div>
        <div class="w-10" />
      </div>

      <ul v-if="loading && !docs.length" class="divide-y divide-slate-100" aria-busy="true">
        <li v-for="i in 5" :key="i" class="flex items-center gap-4 px-5 py-4">
          <Skeleton class="hidden size-10 rounded-lg sm:block" />
          <div class="flex-1 space-y-2"><Skeleton class="h-4 w-1/2" /><Skeleton class="h-3 w-1/3" /></div>
          <Skeleton class="hidden h-5 w-28 rounded-full sm:block" />
        </li>
      </ul>

      <div v-else-if="error" class="p-8 text-center">
        <p class="text-sm text-rose-600">{{ error }}</p>
        <Button variant="secondary" class="mt-4" @click="load">Try again</Button>
      </div>

      <template v-else-if="!docs.length">
        <EmptyState v-if="isFiltered" :icon="SearchX" title="No matching documents" description="Try a different search or status filter.">
          <Button variant="secondary" @click="(q = ''), (status = '')">Clear filters</Button>
        </EmptyState>
        <EmptyState v-else :icon="Inbox" title="No documents yet" description="Upload a PDF, place signature fields, and send it to anyone for signing in minutes.">
          <Button to="/documents/new"><FilePlus2 class="size-4" />Upload your first document</Button>
        </EmptyState>
      </template>

      <ul v-else :class="['divide-y divide-slate-100 transition-opacity', loading && 'opacity-60']">
        <DocumentRow v-for="d in docs" :key="d.id" :doc="d" :show-owner="scope === 'all'" @download="download" />
      </ul>

      <div v-if="meta && pages > 1" class="flex items-center justify-between border-t border-slate-100 px-4 py-3 sm:px-5">
        <p class="text-sm text-slate-500">
          <span class="hidden sm:inline">Showing </span>{{ (meta.page - 1) * meta.per_page + 1 }}–{{ Math.min(meta.page * meta.per_page, meta.total) }} of {{ meta.total }}
        </p>
        <div class="flex gap-2">
          <Button variant="secondary" size="sm" :disabled="page <= 1" aria-label="Previous page" @click="goto(page - 1)"><ChevronLeft class="size-4" />Prev</Button>
          <Button variant="secondary" size="sm" :disabled="page >= pages" aria-label="Next page" @click="goto(page + 1)">Next<ChevronRight class="size-4" /></Button>
        </div>
      </div>
    </div>
  </div>
</template>
