<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { ApiError, errorMessage } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { useToasts } from '@/stores/toasts'

const auth = useAuthStore()
const router = useRouter()
const toasts = useToasts()
const form = reactive({ name: '', email: '', password: '' })
const errors = ref<Record<string, string>>({})
const error = ref('')
const loading = ref(false)

async function submit() {
  errors.value = {}
  error.value = ''
  if (form.password.length < 8) {
    errors.value.password = 'Use at least 8 characters.'
    return
  }
  loading.value = true
  try {
    await auth.setup({ name: form.name.trim(), email: form.email.trim(), password: form.password })
    toasts.success('Workspace ready', 'Your admin account has been created.')
    router.replace('/')
  } catch (e) {
    if (e instanceof ApiError && e.code === 'forbidden') {
      await auth.checkSetup(true)
      router.replace('/login')
      return
    }
    if (e instanceof ApiError) {
      for (const k of ['name', 'email', 'password']) {
        const m = e.field(k)
        if (m) errors.value[k] = m.charAt(0).toUpperCase() + m.slice(1)
      }
    }
    if (!Object.keys(errors.value).length) error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthLayout title="Set up PaperSign" subtitle="Create the first admin account for this instance. You can invite your team afterwards.">
    <form class="space-y-5" novalidate @submit.prevent="submit">
      <div v-if="error" class="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">{{ error }}</div>
      <Input v-model="form.name" label="Your name" autocomplete="name" required autofocus :error="errors.name" />
      <Input v-model="form.email" label="Work email" type="email" inputmode="email" autocomplete="email" required :error="errors.email" />
      <Input v-model="form.password" label="Password" type="password" autocomplete="new-password" required hint="At least 8 characters." :error="errors.password" />
      <Button type="submit" size="lg" block :loading="loading" :disabled="!form.name || !form.email || !form.password">Create admin account</Button>
    </form>
  </AuthLayout>
</template>
