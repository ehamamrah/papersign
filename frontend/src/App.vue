<script setup lang="ts">
import { RouterView } from 'vue-router'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import Toasts from '@/components/ui/Toasts.vue'
</script>

<template>
  <RouterView />
  <Toasts />
  <ConfirmDialog />
</template>
