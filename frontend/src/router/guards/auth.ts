import type { Router } from 'vue-router'
import { demoActive } from '@/api/demoStream'
import { useAuthStore } from '@/store/auth'

// 验收修改第12条:统一品牌标题(分享链接有像样的预览),替代原 per-route meta.title(「Conversation」等);
// 「（在线演示）」后缀仅演示态追加——探测结论在 App.vue watch 后补刷,守卫每次导航也按当下标记应用
export const APP_TITLE = 'DocuMind · 会记事的 AI 聊天助手'
export const applyDocumentTitle = () => {
  document.title = demoActive.value ? `${APP_TITLE}（在线演示）` : APP_TITLE
}

export function setupAuthGuard(router: Router) {
  // router.beforeEach((to, from, next) => {
  //   const isLoggedIn = !!localStorage.getItem('token')
  //   if (to.meta.requiresAuth && !isLoggedIn) {
  //     next('/login')
  //   } else {
  //     next()
  //   }
  // })

  // 路由前置守卫：鉴权 + 设置页面标题
  router.beforeEach(to => {
    const authStore = useAuthStore()
    // 初始化鉴权状态
    authStore.initAuthState()

    // 设置页面标题
    applyDocumentTitle()

    // 鉴权校验
    if (to.meta.requiresAuth && !authStore.isLogin) {
      ElMessage.warning('请先登录')
      return '/login'
    } else {
      return true
    }
  })
}
