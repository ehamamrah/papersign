import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { authApi } from '@/api/auth'
import { getToken, setToken } from '@/api/client'
import type { LoginRequest, SetupRequest, User } from '@/api/types'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(getToken())
  const user = ref<User | null>(null)
  const needsSetup = ref<boolean | null>(null)

  const isAuthenticated = computed(() => !!token.value && !!user.value)
  const isAdmin = computed(() => user.value?.role === 'admin')

  function applyAuth(t: string, u: User) {
    token.value = t
    user.value = u
    setToken(t)
  }

  async function checkSetup(force = false): Promise<boolean> {
    if (needsSetup.value !== null && !force) return needsSetup.value
    try {
      needsSetup.value = (await authApi.setupStatus()).needs_setup
    } catch {
      needsSetup.value = false
    }
    return needsSetup.value
  }

  async function setup(body: SetupRequest) {
    const res = await authApi.setup(body)
    needsSetup.value = false
    applyAuth(res.token, res.user)
  }

  async function login(body: LoginRequest) {
    const res = await authApi.login(body)
    applyAuth(res.token, res.user)
  }

  /** Loads the current user if a token is stored. Returns whether the session is valid. */
  async function restore(): Promise<boolean> {
    if (!token.value) return false
    if (user.value) return true
    try {
      user.value = await authApi.me()
      return true
    } catch {
      clear()
      return false
    }
  }

  function clear() {
    token.value = null
    user.value = null
    setToken(null)
  }

  async function logout() {
    try {
      if (token.value) await authApi.logout()
    } catch {
      /* token might already be invalid */
    }
    clear()
  }

  return { token, user, needsSetup, isAuthenticated, isAdmin, checkSetup, setup, login, restore, clear, logout }
})
