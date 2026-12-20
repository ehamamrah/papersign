<script setup lang="ts">
import { computed } from 'vue'
import { Check, X } from 'lucide-vue-next'
import Avatar from '@/components/ui/Avatar.vue'
import type { Recipient } from '@/api/types'
import { recipientStatusLabel } from '@/lib/format'

const props = withDefaults(defineProps<{ recipients: Recipient[]; max?: number }>(), { max: 4 })
const shown = computed(() => props.recipients.slice(0, props.max))
const extra = computed(() => props.recipients.length - shown.value.length)
const signed = computed(() => props.recipients.filter((r) => r.status === 'signed').length)
</script>

<template>
  <div class="flex items-center gap-2.5">
    <div v-if="recipients.length" class="flex -space-x-2">
      <span v-for="r in shown" :key="r.id" class="relative" :title="`${r.name} · ${recipientStatusLabel[r.status]}`">
        <Avatar :name="r.name" :email="r.email" size="xs" />
        <span v-if="r.status === 'signed'" class="absolute -right-0.5 -bottom-0.5 flex size-3 items-center justify-center rounded-full bg-emerald-500 ring-2 ring-white">
          <Check class="size-2 text-white" :stroke-width="4" />
        </span>
        <span v-else-if="r.status === 'declined'" class="absolute -right-0.5 -bottom-0.5 flex size-3 items-center justify-center rounded-full bg-rose-500 ring-2 ring-white">
          <X class="size-2 text-white" :stroke-width="4" />
        </span>
      </span>
      <span v-if="extra > 0" class="z-10 inline-flex size-6 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600 ring-2 ring-white">+{{ extra }}</span>
    </div>
    <span class="text-xs whitespace-nowrap text-slate-500">
      <template v-if="!recipients.length">No recipients</template>
      <template v-else>{{ signed }}/{{ recipients.length }} signed</template>
    </span>
  </div>
</template>
