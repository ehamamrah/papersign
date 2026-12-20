<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Check, MoreVertical, Pencil, Trash2, UserPlus } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import Dropdown from '@/components/ui/Dropdown.vue'
import Input from '@/components/ui/Input.vue'
import Toggle from '@/components/ui/Toggle.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import { documentsApi } from '@/api/documents'
import { ApiError, errorMessage } from '@/api/client'
import type { Recipient } from '@/api/types'
import { colorMap } from '@/lib/colors'
import { useConfirm } from '@/stores/confirm'
import { useToasts } from '@/stores/toasts'

const props = defineProps<{ docId: number; recipients: Recipient[]; activeId: number | null; fieldCounts: Record<number, number>; sequential: boolean }>()
const emit = defineEmits<{ added: [r: Recipient]; updated: [r: Recipient]; removed: [id: number]; activate: [id: number]; sequential: [v: boolean] }>()
const toasts = useToasts()
const confirm = useConfirm()
const colors = computed(() => colorMap(props.recipients))

const formOpen = ref(props.recipients.length === 0)
const editingId = ref<number | null>(null)
const form = reactive({ name: '', email: '', signing_order: '1' })
const errors = ref<Record<string, string>>({})
const saving = ref(false)

function openAdd() {
  editingId.value = null
  const maxOrder = Math.max(0, ...props.recipients.map((r) => r.signing_order))
  Object.assign(form, { name: '', email: '', signing_order: String(props.sequential ? maxOrder + 1 : Math.max(1, maxOrder)) })
  errors.value = {}
  formOpen.value = true
}
function openEdit(r: Recipient) {
  editingId.value = r.id
  Object.assign(form, { name: r.name, email: r.email, signing_order: String(r.signing_order) })
  errors.value = {}
  formOpen.value = true
}
defineExpose({ openAdd })

async function submit() {
  errors.value = {}
  const body = { name: form.name.trim(), email: form.email.trim(), signing_order: Math.max(1, Number(form.signing_order) || 1) }
  if (!body.name) errors.value.name = 'Name is required.'
  if (!/^\S+@\S+\.\S+$/.test(body.email)) errors.value.email = 'Enter a valid email address.'
  if (Object.keys(errors.value).length) return
  saving.value = true
  try {
    if (editingId.value) {
      emit('updated', await documentsApi.updateRecipient(props.docId, editingId.value, body))
    } else {
      const r = await documentsApi.addRecipient(props.docId, body)
      emit('added', r)
      emit('activate', r.id)
    }
    formOpen.value = false
  } catch (e) {
    if (e instanceof ApiError) {
      for (const k of ['name', 'email', 'signing_order']) {
        const m = e.field(k)
        if (m) errors.value[k] = m.charAt(0).toUpperCase() + m.slice(1)
      }
    }
    if (!Object.keys(errors.value).length) toasts.error('Couldn’t save recipient', errorMessage(e))
  } finally {
    saving.value = false
  }
}

async function remove(r: Recipient) {
  const n = props.fieldCounts[r.id] ?? 0
  const { confirmed } = await confirm.ask({
    title: `Remove ${r.name}?`,
    message: n ? `Their ${n} field${n === 1 ? '' : 's'} will be removed too.` : 'They haven’t been assigned any fields yet.',
    confirmText: 'Remove',
    danger: true,
  })
  if (!confirmed) return
  try {
    await documentsApi.removeRecipient(props.docId, r.id)
    emit('removed', r.id)
    toasts.success('Recipient removed')
  } catch (e) {
    toasts.error('Couldn’t remove recipient', errorMessage(e))
  }
}
</script>

<template>
  <div>
    <div class="mb-2 flex items-center justify-between">
      <h3 class="text-xs font-semibold tracking-wide text-slate-500 uppercase">Recipients</h3>
      <button v-if="!formOpen && recipients.length" type="button" class="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-brand-700 hover:bg-brand-50" @click="openAdd">
        <UserPlus class="size-3.5" />Add
      </button>
    </div>

    <ul class="space-y-1.5" role="radiogroup" aria-label="Active recipient">
      <li v-for="r in recipients" :key="r.id">
        <div
          role="radio"
          :aria-checked="activeId === r.id"
          tabindex="0"
          :class="[
            'group flex cursor-pointer items-center gap-2.5 rounded-lg p-2 ring-1 transition',
            activeId === r.id ? 'bg-white shadow-sm' : 'ring-transparent hover:bg-white/70',
          ]"
          :style="activeId === r.id ? { '--tw-ring-color': colors.get(r.id)?.solid } : undefined"
          @click="emit('activate', r.id)"
          @keydown.enter.prevent="emit('activate', r.id)"
          @keydown.space.prevent="emit('activate', r.id)"
        >
          <span class="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" :style="{ backgroundColor: colors.get(r.id)?.solid }">
            <Check v-if="activeId === r.id" class="size-4" :stroke-width="3" />
            <template v-else>{{ sequential ? r.signing_order : r.name.charAt(0).toUpperCase() }}</template>
          </span>
          <span class="min-w-0 flex-1">
            <span class="block truncate text-sm font-medium text-slate-900">{{ r.name }}</span>
            <span class="block truncate text-xs text-slate-500">{{ r.email }}</span>
          </span>
          <span class="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 tabular-nums" :title="`${fieldCounts[r.id] ?? 0} fields`">{{ fieldCounts[r.id] ?? 0 }}</span>
          <Dropdown @click.stop>
            <template #trigger="{ toggle }">
              <button type="button" class="inline-flex size-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700" :aria-label="`Options for ${r.name}`" @click.stop="toggle">
                <MoreVertical class="size-4" />
              </button>
            </template>
            <MenuItem :icon="Pencil" @click="openEdit(r)">Edit</MenuItem>
            <MenuItem :icon="Trash2" danger @click="remove(r)">Remove</MenuItem>
          </Dropdown>
        </div>
      </li>
    </ul>

    <div v-if="recipients.length > 1" class="mt-3 rounded-lg bg-white/60 p-2.5 ring-1 ring-slate-200">
      <Toggle :model-value="sequential" label="Sign in order" description="One signing group at a time." @update:model-value="emit('sequential', $event)" />
    </div>

    <form v-if="formOpen" class="mt-2 space-y-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200" @submit.prevent="submit">
      <p class="text-sm font-medium text-slate-800">{{ editingId ? 'Edit recipient' : recipients.length ? 'Add recipient' : 'Who needs to sign?' }}</p>
      <Input v-model="form.name" placeholder="Full name" aria-label="Full name" autocomplete="off" :error="errors.name" autofocus />
      <Input v-model="form.email" type="email" inputmode="email" placeholder="email@example.com" aria-label="Email" autocomplete="off" :error="errors.email" />
      <Input v-if="sequential" v-model="form.signing_order" type="number" inputmode="numeric" label="Signing order" hint="Lower numbers sign first. Same number = sign in parallel." :error="errors.signing_order" />
      <div class="flex gap-2">
        <Button v-if="recipients.length" variant="ghost" size="sm" class="flex-1" @click="formOpen = false">Cancel</Button>
        <Button type="submit" size="sm" class="flex-1" :loading="saving">{{ editingId ? 'Save' : 'Add recipient' }}</Button>
      </div>
    </form>
    <button
      v-else-if="!recipients.length"
      type="button"
      class="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 p-3 text-sm font-medium text-slate-600 hover:border-brand-400 hover:text-brand-700"
      @click="openAdd"
    >
      <UserPlus class="size-4" />Add a recipient
    </button>
  </div>
</template>
