<script setup lang="ts">
import Badge from '@/components/ui/Badge.vue'
import type { DocumentStatus, RecipientStatus } from '@/api/types'
import { documentStatusLabel, recipientStatusLabel } from '@/lib/format'

const props = defineProps<{ status: DocumentStatus | RecipientStatus; kind?: 'document' | 'recipient' }>()
const tones = {
  draft: 'slate', sent: 'amber', completed: 'green', declined: 'red', voided: 'slate',
  pending: 'slate', viewed: 'sky', signed: 'green',
} as const
const label = () =>
  props.kind === 'recipient'
    ? recipientStatusLabel[props.status as RecipientStatus]
    : documentStatusLabel[props.status as DocumentStatus]
</script>

<template>
  <Badge :tone="kind === 'recipient' && status === 'sent' ? 'brand' : tones[status]" dot>{{ label() }}</Badge>
</template>
