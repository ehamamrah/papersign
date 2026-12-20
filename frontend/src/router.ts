import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    public?: boolean
    guestOnly?: boolean
    admin?: boolean
    fullBleed?: boolean
  }
}

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
  routes: [
    { path: '/setup', name: 'setup', component: () => import('@/views/SetupView.vue'), meta: { title: 'Set up', public: true } },
    { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue'), meta: { title: 'Sign in', public: true, guestOnly: true } },
    { path: '/sign/:token', name: 'sign', component: () => import('@/views/SignView.vue'), meta: { title: 'Sign document', public: true } },
    {
      path: '/',
      component: () => import('@/components/layout/AppShell.vue'),
      children: [
        { path: '', name: 'dashboard', component: () => import('@/views/DashboardView.vue'), meta: { title: 'Documents' } },
        { path: 'documents/new', name: 'upload', component: () => import('@/views/UploadView.vue'), meta: { title: 'New document' } },
        { path: 'documents/:id(\\d+)/edit', name: 'editor', component: () => import('@/views/EditorView.vue'), meta: { title: 'Edit document', fullBleed: true } },
        { path: 'documents/:id(\\d+)', name: 'document', component: () => import('@/views/DocumentView.vue'), meta: { title: 'Document' } },
        { path: 'team', name: 'team', component: () => import('@/views/TeamView.vue'), meta: { title: 'Team', admin: true } },
        { path: 'profile', name: 'profile', component: () => import('@/views/ProfileView.vue'), meta: { title: 'Profile' } },
        { path: ':pathMatch(.*)*', name: 'not-found-app', component: () => import('@/views/NotFoundView.vue'), meta: { title: 'Not found' } },
      ],
    },
  ],
})

router.beforeEach(async (to) => {
  if (to.name === 'sign') return true
  const auth = useAuthStore()
  const needsSetup = await auth.checkSetup()
  if (needsSetup) return to.name === 'setup' ? true : { name: 'setup' }
  if (to.name === 'setup') return auth.token ? { path: '/' } : { name: 'login' }

  const ok = await auth.restore()
  if (to.meta.guestOnly) return ok ? { path: (to.query.redirect as string) || '/' } : true
  if (to.meta.public) return true
  if (!ok) return { name: 'login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} }
  if (to.meta.admin && !auth.isAdmin) return { path: '/' }
  return true
})

router.afterEach((to) => {
  const t = to.meta.title
  document.title = t ? `${t} · PaperSign` : 'PaperSign'
})

export default router
