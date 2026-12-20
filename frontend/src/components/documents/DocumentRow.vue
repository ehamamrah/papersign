<script setup lang="ts">
import { useRouter } from 'vue-router'
import { Download, Eye, FileText, MoreHorizontal, PenSquare } from 'lucide-vue-next'
import Dropdown from '@/components/ui/Dropdown.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import RecipientStack from './RecipientStack.vue'
import StatusBadge from './StatusBadge.vue'
import type { DocumentSummary } from '@/api/types'
import { relativeTime } from '@/lib/format'

const props = defineProps<{ doc: DocumentSummary; showOwner?: boolean }>()
const emit = defineEmits<{ download: [doc: DocumentSummary] }>()
const router = useRouter()
const link = () => (props.doc.status === 'draft' ? `/documents/${props.doc.id}/edit` : `/documents/${props.doc.id}`)
</script>

<template>
  <li class="group relative flex items-center gap-4 px-4 py-4 transition-colors hover:bg-slate-50/80 sm:px-5">
    <div class="hidden size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500 ring-1 ring-slate-200/80 sm:flex">
      <FileText class="size-5" />
    </div>
    <div class="min-w-0 flex-1">
      <RouterLink :to="link()" class="block truncate font-medium text-slate-900 after:absolute after:inset-0 focus:outline-none focus-visible:underline">
        {{ doc.title }}
      </RouterLink>
      <div class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <StatusBadge :status="doc.status" class="sm:hidden" />
        <RecipientStack :recipients="doc.recipients" :max="3" />
        <span v-if="showOwner" class="hidden text-xs text-slate-400 sm:inline">· {{ doc.owner.name }}</span>
      </div>
    </div>
    <div class="hidden w-44 shrink-0 sm:block"><StatusBadge :status="doc.status" /></div>
    <div class="hidden w-28 shrink-0 text-right text-sm text-slate-500 md:block" :title="doc.updated_at">{{ relativeTime(doc.updated_at) }}</div>
    <div class="relative z-10 shrink-0">
      <Dropdown>
        <template #trigger="{ toggle, open }">
          <button
            type="button"
            class="inline-flex size-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
            :aria-expanded="open"
            aria-haspopup="menu"
            :aria-label="`Actions for ${doc.title}`"
            @click="toggle"
          >
            <MoreHorizontal class="size-5" />
          </button>
        </template>
        <MenuItem v-if="doc.status === 'draft'" :icon="PenSquare" @click="router.push(`/documents/${doc.id}/edit`)">Edit fields</MenuItem>
        <MenuItem :icon="Eye" @click="router.push(`/documents/${doc.id}`)">View details</MenuItem>
        <MenuItem v-if="doc.has_signed_file" :icon="Download" @click="emit('download', doc)">Download signed PDF</MenuItem>
      </Dropdown>
    </div>
  </li>
</template>
