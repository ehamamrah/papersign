<script setup lang="ts">
import { FileQuestion } from 'lucide-vue-next'
import Button from '@/components/ui/Button.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
</script>

<template>
  <EmptyState :icon="FileQuestion" title="Page not found" description="The page you’re looking for doesn’t exist or may have been moved.">
    <Button to="/">Back to documents</Button>
  </EmptyState>
</template>
