<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { ChevronsUpDown, FileText, LogOut, Menu, Plus, UserRound, Users, X } from 'lucide-vue-next'
import Avatar from '@/components/ui/Avatar.vue'
import Button from '@/components/ui/Button.vue'
import Dropdown from '@/components/ui/Dropdown.vue'
import Logo from '@/components/ui/Logo.vue'
import MenuItem from '@/components/ui/MenuItem.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const drawer = ref(false)
watch(() => route.fullPath, () => (drawer.value = false))

const nav = computed(() => [
  { to: '/', label: 'Documents', icon: FileText, active: route.path === '/' || (route.path.startsWith('/documents/') && route.path !== '/documents/new') },
  ...(auth.isAdmin ? [{ to: '/team', label: 'Team', icon: Users, active: route.path.startsWith('/team') }] : []),
  { to: '/profile', label: 'Profile', icon: UserRound, active: route.path.startsWith('/profile') },
])

/** Full-bleed routes (the editor) get the whole viewport without the sidebar. */
const fullBleed = computed(() => !!route.meta.fullBleed)

async function logout() {
  await auth.logout()
  router.push('/login')
}
</script>

<template>
  <div v-if="fullBleed" class="h-dvh"><RouterView /></div>
  <div v-else class="min-h-dvh lg:pl-64">
    <!-- Desktop sidebar -->
    <aside class="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
      <div class="flex h-16 items-center px-5"><RouterLink to="/" aria-label="PaperSign home"><Logo /></RouterLink></div>
      <div class="px-4 pb-2">
        <Button to="/documents/new" block><Plus class="size-4" />New document</Button>
      </div>
      <nav class="flex-1 space-y-0.5 px-3 py-3" aria-label="Main">
        <RouterLink
          v-for="item in nav"
          :key="item.to"
          :to="item.to"
          :class="[
            'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
            item.active ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
          ]"
          :aria-current="item.active ? 'page' : undefined"
        >
          <component :is="item.icon" class="size-[18px]" />{{ item.label }}
        </RouterLink>
      </nav>
      <div class="border-t border-slate-200 p-3">
        <Dropdown align="left" placement="top">
          <template #trigger="{ toggle, open }">
            <button
              type="button"
              class="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-slate-100"
              :aria-expanded="open"
              aria-haspopup="menu"
              @click="toggle"
            >
              <Avatar :name="auth.user?.name ?? ''" :email="auth.user?.email" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium text-slate-900">{{ auth.user?.name }}</span>
                <span class="block truncate text-xs text-slate-500">{{ auth.user?.email }}</span>
              </span>
              <ChevronsUpDown class="size-4 text-slate-400" />
            </button>
          </template>
          <MenuItem :icon="UserRound" to="/profile">Profile</MenuItem>
          <MenuItem :icon="LogOut" @click="logout">Sign out</MenuItem>
        </Dropdown>
      </div>
    </aside>

    <!-- Mobile top bar -->
    <header class="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/90 px-3 backdrop-blur lg:hidden">
      <button type="button" class="inline-flex size-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Open menu" @click="drawer = true">
        <Menu class="size-5" />
      </button>
      <RouterLink to="/" aria-label="PaperSign home"><Logo /></RouterLink>
      <Button to="/documents/new" size="md" icon-only variant="soft" aria-label="New document"><Plus class="size-5" /></Button>
    </header>

    <!-- Mobile drawer -->
    <Teleport to="body">
      <Transition enter-active-class="transition duration-200" enter-from-class="opacity-0" leave-active-class="transition duration-150" leave-to-class="opacity-0">
        <div v-if="drawer" class="fixed inset-0 z-50 lg:hidden">
          <div class="absolute inset-0 bg-slate-900/40" @click="drawer = false" />
          <div class="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-white shadow-pop">
            <div class="flex h-14 items-center justify-between px-4">
              <Logo />
              <button type="button" class="inline-flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Close menu" @click="drawer = false">
                <X class="size-5" />
              </button>
            </div>
            <nav class="flex-1 space-y-1 px-3 py-2" aria-label="Main">
              <RouterLink
                v-for="item in nav"
                :key="item.to"
                :to="item.to"
                :class="['flex items-center gap-3 rounded-lg px-3 py-3 text-[15px] font-medium', item.active ? 'bg-brand-50 text-brand-700' : 'text-slate-700 hover:bg-slate-100']"
              >
                <component :is="item.icon" class="size-5" />{{ item.label }}
              </RouterLink>
            </nav>
            <div class="border-t border-slate-200 p-4">
              <div class="mb-3 flex items-center gap-3">
                <Avatar :name="auth.user?.name ?? ''" :email="auth.user?.email" size="md" />
                <div class="min-w-0">
                  <p class="truncate text-sm font-medium">{{ auth.user?.name }}</p>
                  <p class="truncate text-xs text-slate-500">{{ auth.user?.email }}</p>
                </div>
              </div>
              <Button variant="secondary" block @click="logout"><LogOut class="size-4" />Sign out</Button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>

    <main class="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
      <RouterView />
    </main>
  </div>
</template>
