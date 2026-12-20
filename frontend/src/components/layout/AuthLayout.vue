<script setup lang="ts">
import { CheckCircle2 } from 'lucide-vue-next'
import Logo from '@/components/ui/Logo.vue'
defineProps<{ title: string; subtitle?: string }>()
</script>

<template>
  <div class="grid min-h-dvh lg:grid-cols-[1fr_minmax(0,560px)]">
    <div class="relative hidden overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-violet-800 lg:block">
      <div class="absolute inset-0 opacity-[0.15]" style="background-image: radial-gradient(circle at 1px 1px, white 1px, transparent 0); background-size: 24px 24px" />
      <div class="relative flex h-full flex-col justify-between p-12 text-white">
        <Logo light />
        <div class="max-w-md">
          <h2 class="text-3xl leading-tight font-semibold tracking-tight">Send, sign and track documents on your own server.</h2>
          <ul class="mt-8 space-y-3 text-brand-100">
            <li class="flex items-center gap-3"><CheckCircle2 class="size-5 text-white" />Drag-and-drop field editor</li>
            <li class="flex items-center gap-3"><CheckCircle2 class="size-5 text-white" />Mobile-friendly signing for your recipients</li>
            <li class="flex items-center gap-3"><CheckCircle2 class="size-5 text-white" />Tamper-evident audit trail on every document</li>
          </ul>
        </div>
        <p class="text-sm text-brand-200">Open source · Self-hosted · Your data stays yours</p>
      </div>
    </div>
    <div class="flex flex-col justify-center px-5 py-10 sm:px-12">
      <div class="mx-auto w-full max-w-sm">
        <Logo class="mb-10 lg:hidden" />
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900">{{ title }}</h1>
        <p v-if="subtitle" class="mt-2 text-sm text-slate-500">{{ subtitle }}</p>
        <div class="mt-8"><slot /></div>
      </div>
    </div>
  </div>
</template>
