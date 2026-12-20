<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AlertTriangle } from 'lucide-vue-next'
import { useConfirm } from '@/stores/confirm'
import Button from './Button.vue'
import Input from './Input.vue'
import Modal from './Modal.vue'

const confirm = useConfirm()
const c = computed(() => confirm.current)
const value = ref('')
watch(c, () => (value.value = ''))
</script>

<template>
  <Modal :open="!!c" size="sm" :dismissible="true" @close="confirm.settle(false)">
    <div v-if="c" class="flex gap-4">
      <div
        :class="['flex size-10 shrink-0 items-center justify-center rounded-full', c.danger ? 'bg-rose-50 text-rose-600' : 'bg-brand-50 text-brand-600']"
      >
        <AlertTriangle class="size-5" />
      </div>
      <div class="min-w-0 flex-1 space-y-4">
        <div>
          <h2 class="text-base font-semibold text-slate-900">{{ c.title }}</h2>
          <p v-if="c.message" class="mt-1 text-sm text-slate-500">{{ c.message }}</p>
        </div>
        <Input v-if="c.input" v-model="value" multiline :rows="3" :label="c.input.label" :placeholder="c.input.placeholder" :maxlength="c.input.maxLength" />
      </div>
    </div>
    <template #footer>
      <Button variant="secondary" @click="confirm.settle(false)">{{ c?.cancelText ?? 'Cancel' }}</Button>
      <Button :variant="c?.danger ? 'danger' : 'primary'" data-autofocus @click="confirm.settle(true, value)">{{ c?.confirmText ?? 'Confirm' }}</Button>
    </template>
  </Modal>
</template>
