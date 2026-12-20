<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { MoreHorizontal, Pencil, Trash2, UserPlus, Users } from 'lucide-vue-next'
import Avatar from '@/components/ui/Avatar.vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Dropdown from '@/components/ui/Dropdown.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Input from '@/components/ui/Input.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import Modal from '@/components/ui/Modal.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import Select from '@/components/ui/Select.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import Toggle from '@/components/ui/Toggle.vue'
import { usersApi } from '@/api/users'
import { ApiError, errorMessage } from '@/api/client'
import type { User, UserRole, UserUpdate } from '@/api/types'
import { relativeTime } from '@/lib/format'
import { useAuthStore } from '@/stores/auth'
import { useConfirm } from '@/stores/confirm'
import { useToasts } from '@/stores/toasts'

const auth = useAuthStore()
const toasts = useToasts()
const confirm = useConfirm()

const users = ref<User[]>([])
const loading = ref(true)
const loadError = ref('')

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    users.value = await usersApi.list()
  } catch (e) {
    loadError.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
load()

const sorted = computed(() => [...users.value].sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'admin' ? -1 : 1)))

// ----- add / edit dialog
const dialog = ref<{ mode: 'add' | 'edit'; user?: User } | null>(null)
const form = reactive({ name: '', email: '', password: '', role: 'member' as UserRole, send_welcome_email: true })
const errors = ref<Record<string, string>>({})
const saving = ref(false)
const roleOptions = [
  { value: 'member' as UserRole, label: 'Member: manages their own documents' },
  { value: 'admin' as UserRole, label: 'Admin: manages team and all documents' },
]

function openAdd() {
  Object.assign(form, { name: '', email: '', password: '', role: 'member', send_welcome_email: true })
  errors.value = {}
  dialog.value = { mode: 'add' }
}
function openEdit(u: User) {
  Object.assign(form, { name: u.name, email: u.email, password: '', role: u.role, send_welcome_email: false })
  errors.value = {}
  dialog.value = { mode: 'edit', user: u }
}
const isSelf = computed(() => dialog.value?.user?.id === auth.user?.id)

async function submit() {
  errors.value = {}
  if (!form.name.trim()) errors.value.name = 'Name is required.'
  if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errors.value.email = 'Enter a valid email address.'
  if ((dialog.value?.mode === 'add' || form.password) && form.password.length < 8) errors.value.password = 'Use at least 8 characters.'
  if (Object.keys(errors.value).length) return
  saving.value = true
  try {
    if (dialog.value?.mode === 'add') {
      const u = await usersApi.create({ name: form.name.trim(), email: form.email.trim(), password: form.password, role: form.role, send_welcome_email: form.send_welcome_email })
      users.value.push(u)
      toasts.success('Team member added', form.send_welcome_email ? `We sent ${u.name} a welcome email.` : undefined)
    } else if (dialog.value?.user) {
      const body: UserUpdate = { name: form.name.trim(), email: form.email.trim() }
      if (!isSelf.value) body.role = form.role
      if (form.password) body.password = form.password
      const u = await usersApi.update(dialog.value.user.id, body)
      users.value = users.value.map((x) => (x.id === u.id ? u : x))
      if (u.id === auth.user?.id) auth.user = u
      toasts.success('Changes saved')
    }
    dialog.value = null
  } catch (e) {
    if (e instanceof ApiError) {
      for (const k of ['name', 'email', 'password', 'role']) {
        const m = e.field(k)
        if (m) errors.value[k] = m.charAt(0).toUpperCase() + m.slice(1)
      }
    }
    if (!Object.keys(errors.value).length) toasts.error('Couldn’t save', errorMessage(e))
  } finally {
    saving.value = false
  }
}

async function remove(u: User) {
  const { confirmed } = await confirm.ask({
    title: `Remove ${u.name}?`,
    message: 'They will lose access immediately. Their documents are kept and transferred to you.',
    confirmText: 'Remove member',
    danger: true,
  })
  if (!confirmed) return
  try {
    await usersApi.remove(u.id)
    users.value = users.value.filter((x) => x.id !== u.id)
    toasts.success(`${u.name} was removed`)
  } catch (e) {
    toasts.error('Couldn’t remove member', errorMessage(e))
  }
}
</script>

<template>
  <div>
    <PageHeader title="Team" description="Invite colleagues and manage who can send documents.">
      <template #actions><Button @click="openAdd"><UserPlus class="size-4" />Add member</Button></template>
    </PageHeader>

    <div class="overflow-hidden rounded-xl bg-white shadow-card ring-1 ring-slate-200/70">
      <ul v-if="loading" class="divide-y divide-slate-100" aria-busy="true">
        <li v-for="i in 3" :key="i" class="flex items-center gap-4 px-5 py-4">
          <Skeleton class="size-10 rounded-full" />
          <div class="flex-1 space-y-2"><Skeleton class="h-4 w-40" /><Skeleton class="h-3 w-56" /></div>
        </li>
      </ul>
      <div v-else-if="loadError" class="p-8 text-center">
        <p class="text-sm text-rose-600">{{ loadError }}</p>
        <Button variant="secondary" class="mt-4" @click="load">Try again</Button>
      </div>
      <EmptyState v-else-if="!users.length" :icon="Users" title="No team members" description="Add your colleagues so they can send documents too.">
        <Button @click="openAdd"><UserPlus class="size-4" />Add member</Button>
      </EmptyState>
      <ul v-else class="divide-y divide-slate-100">
        <li v-for="u in sorted" :key="u.id" class="flex items-center gap-4 px-4 py-4 sm:px-5">
          <Avatar :name="u.name" :email="u.email" size="md" />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="truncate font-medium text-slate-900">{{ u.name }}</p>
              <span v-if="u.id === auth.user?.id" class="text-xs text-slate-400">(you)</span>
            </div>
            <p class="truncate text-sm text-slate-500">{{ u.email }}</p>
          </div>
          <Badge :tone="u.role === 'admin' ? 'brand' : 'slate'">{{ u.role === 'admin' ? 'Admin' : 'Member' }}</Badge>
          <span class="hidden w-32 text-right text-sm text-slate-500 md:block">Joined {{ relativeTime(u.created_at) }}</span>
          <Dropdown>
            <template #trigger="{ toggle, open }">
              <button type="button" class="inline-flex size-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700" :aria-expanded="open" :aria-label="`Actions for ${u.name}`" @click="toggle">
                <MoreHorizontal class="size-5" />
              </button>
            </template>
            <MenuItem :icon="Pencil" @click="openEdit(u)">Edit</MenuItem>
            <MenuItem v-if="u.id !== auth.user?.id" :icon="Trash2" danger @click="remove(u)">Remove</MenuItem>
          </Dropdown>
        </li>
      </ul>
    </div>

    <Modal :open="!!dialog" :title="dialog?.mode === 'add' ? 'Add team member' : 'Edit team member'" @close="dialog = null">
      <form id="member-form" class="space-y-4" novalidate @submit.prevent="submit">
        <Input v-model="form.name" label="Name" autocomplete="off" required autofocus :error="errors.name" />
        <Input v-model="form.email" label="Email" type="email" inputmode="email" autocomplete="off" required :error="errors.email" />
        <Input
          v-model="form.password"
          :label="dialog?.mode === 'add' ? 'Temporary password' : 'New password'"
          type="password"
          autocomplete="new-password"
          :required="dialog?.mode === 'add'"
          :hint="dialog?.mode === 'add' ? 'At least 8 characters. They can change it from their profile.' : 'Leave blank to keep the current password.'"
          :error="errors.password"
        />
        <Select v-model="form.role" label="Role" :options="roleOptions" :disabled="isSelf" :error="errors.role" />
        <p v-if="isSelf" class="-mt-2 text-xs text-slate-500">You can’t change your own role.</p>
        <Toggle v-if="dialog?.mode === 'add'" v-model="form.send_welcome_email" label="Send welcome email" description="Let them know their account is ready." />
      </form>
      <template #footer>
        <Button variant="secondary" @click="dialog = null">Cancel</Button>
        <Button type="submit" form="member-form" :loading="saving">{{ dialog?.mode === 'add' ? 'Add member' : 'Save changes' }}</Button>
      </template>
    </Modal>
  </div>
</template>
