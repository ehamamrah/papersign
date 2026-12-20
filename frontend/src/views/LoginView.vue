<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Lock, Mail } from 'lucide-vue-next'
import AuthLayout from '@/components/layout/AuthLayout.vue'
import Button from '@/components/ui/Button.vue'
import Input from '@/components/ui/Input.vue'
import { errorMessage } from '@/api/client'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const form = reactive({ email: '', password: '' })
const loading = ref(false)
const error = ref('')

async function submit() {
  error.value = ''
  loading.value = true
  try {
    await auth.login({ email: form.email.trim(), password: form.password })
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/') ? route.query.redirect : '/'
    router.replace(redirect)
  } catch (e) {
    error.value = errorMessage(e, 'Unable to sign in.')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <AuthLayout title="Welcome back" subtitle="Sign in to your PaperSign workspace.">
    <form class="space-y-5" novalidate @submit.prevent="submit">
      <div v-if="error" class="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">{{ error }}</div>
      <Input v-model="form.email" label="Email" type="email" autocomplete="email" inputmode="email" required autofocus>
        <template #icon><Mail class="size-4" /></template>
      </Input>
      <Input v-model="form.password" label="Password" type="password" autocomplete="current-password" required>
        <template #icon><Lock class="size-4" /></template>
      </Input>
      <Button type="submit" size="lg" block :loading="loading" :disabled="!form.email || !form.password">Sign in</Button>
      <p class="text-center text-xs text-slate-500">Forgot your password? Ask a workspace admin to reset it.</p>
    </form>
  </AuthLayout>
</template>
