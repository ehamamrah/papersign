<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import Badge from '@/components/ui/Badge.vue'
import Button from '@/components/ui/Button.vue'
import Card from '@/components/ui/Card.vue'
import Input from '@/components/ui/Input.vue'
import PageHeader from '@/components/ui/PageHeader.vue'
import { authApi } from '@/api/auth'
import { ApiError, errorMessage } from '@/api/client'
import type { ProfileUpdate } from '@/api/types'
import { dateTime } from '@/lib/format'
import { useAuthStore } from '@/stores/auth'
import { useToasts } from '@/stores/toasts'

const auth = useAuthStore()
const toasts = useToasts()

const details = reactive({ name: auth.user?.name ?? '', email: auth.user?.email ?? '', current_password: '' })
const detailErrors = ref<Record<string, string>>({})
const savingDetails = ref(false)
const emailChanged = computed(() => details.email.trim() !== auth.user?.email)

const pw = reactive({ password: '', confirm: '', current_password: '' })
const pwErrors = ref<Record<string, string>>({})
const savingPw = ref(false)

function mapErrors(e: unknown, keys: string[]): Record<string, string> {
  const out: Record<string, string> = {}
  if (e instanceof ApiError) for (const k of keys) {
    const m = e.field(k)
    if (m) out[k] = m.charAt(0).toUpperCase() + m.slice(1)
  }
  return out
}

async function saveDetails() {
  detailErrors.value = {}
  const body: ProfileUpdate = { name: details.name.trim() }
  if (emailChanged.value) {
    body.email = details.email.trim()
    body.current_password = details.current_password
  }
  savingDetails.value = true
  try {
    auth.user = await authApi.updateProfile(body)
    details.current_password = ''
    toasts.success('Profile updated')
  } catch (e) {
    detailErrors.value = mapErrors(e, ['name', 'email', 'current_password'])
    if (!Object.keys(detailErrors.value).length) toasts.error('Couldn’t update profile', errorMessage(e))
  } finally {
    savingDetails.value = false
  }
}

async function savePassword() {
  pwErrors.value = {}
  if (pw.password.length < 8) return (pwErrors.value.password = 'Use at least 8 characters.')
  if (pw.password !== pw.confirm) return (pwErrors.value.confirm = 'Passwords don’t match.')
  savingPw.value = true
  try {
    auth.user = await authApi.updateProfile({ password: pw.password, current_password: pw.current_password })
    Object.assign(pw, { password: '', confirm: '', current_password: '' })
    toasts.success('Password changed')
  } catch (e) {
    pwErrors.value = mapErrors(e, ['password', 'current_password'])
    if (!Object.keys(pwErrors.value).length) toasts.error('Couldn’t change password', errorMessage(e))
  } finally {
    savingPw.value = false
  }
}
</script>

<template>
  <div class="max-w-2xl">
    <PageHeader title="Profile" description="Manage your account details and password." />
    <div class="space-y-6">
      <Card title="Account">
        <template #actions>
          <Badge :tone="auth.isAdmin ? 'brand' : 'slate'">{{ auth.isAdmin ? 'Admin' : 'Member' }}</Badge>
        </template>
        <form class="space-y-4" @submit.prevent="saveDetails">
          <div class="grid gap-4 sm:grid-cols-2">
            <Input v-model="details.name" label="Name" autocomplete="name" :error="detailErrors.name" />
            <Input v-model="details.email" label="Email" type="email" autocomplete="email" :error="detailErrors.email" />
          </div>
          <Input
            v-if="emailChanged"
            v-model="details.current_password"
            label="Current password"
            type="password"
            autocomplete="current-password"
            hint="Required to change your email."
            :error="detailErrors.current_password"
          />
          <div class="flex items-center justify-between gap-4 pt-1">
            <p class="text-xs text-slate-500">Member since {{ dateTime(auth.user?.created_at) }}</p>
            <Button type="submit" :loading="savingDetails" :disabled="!details.name.trim() || (emailChanged && !details.current_password)">Save changes</Button>
          </div>
        </form>
      </Card>

      <Card title="Password">
        <form class="space-y-4" @submit.prevent="savePassword">
          <Input v-model="pw.current_password" label="Current password" type="password" autocomplete="current-password" :error="pwErrors.current_password" />
          <div class="grid gap-4 sm:grid-cols-2">
            <Input v-model="pw.password" label="New password" type="password" autocomplete="new-password" :error="pwErrors.password" />
            <Input v-model="pw.confirm" label="Confirm new password" type="password" autocomplete="new-password" :error="pwErrors.confirm" />
          </div>
          <div class="flex justify-end pt-1">
            <Button type="submit" :loading="savingPw" :disabled="!pw.current_password || !pw.password">Change password</Button>
          </div>
        </form>
      </Card>
    </div>
  </div>
</template>
