// 前端应用入口:装配 Pinia/Router/虚拟滚动/v-focus 指令并挂载根组件。
// 溯源:任务 02(注释体系存量收敛一期,头注四要素补齐);主题恢复链 2026-09-12 自 L4 恢复接线
// 约束:主题只经 ThemeManager 单例初始化(localStorage app_theme,缺省浅色);mock 模块仅 DEV 动态 import 不进生产包

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { messageConfig } from 'element-plus'
import { focus } from './directives/focus'

import App from './App.vue'
import router from './router'
import '@/styles/index.scss'
import ThemeManager from './theme/index.ts'
import { THEME_STORAGE_KEY } from '@/store/setTheme'

import VueVirtualScroller from 'vue-virtual-scroller'

// 第三轮小修第9条:顶部提示信息(ElMessage)统一改到标题栏下方——默认贴页面最上沿会盖住标题栏,
// 标题栏高 65px,全局偏移取 72px 留呼吸;messageConfig 是 element-plus 的全局默认配置,
// 只覆盖未显式传 offset 的调用,所有页面/电脑端手机端一致,多条提示照常依次向下堆叠
messageConfig.offset = 72

if (import.meta.env.DEV) {
  import('../mock/chat.ts')
}
const app = createApp(App)

const theme = ThemeManager.getInstance()
// 恢复上次选择的主题，默认浅色
theme.init(localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light')

const pinia = createPinia()
app.use(pinia)
app.use(router)
app.use(VueVirtualScroller)
app.directive('focus', focus)

app.mount('#app')
