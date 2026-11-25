import type { RouteRecordRaw } from 'vue-router'

const settingRoutes: RouteRecordRaw[] = [
  {
    name: 'ThemeSetting',
    path: '/setting/theme',
    component: () => import('@/views/DocuSetting/Theme.vue'),
    meta: {
      title: '主题设置',
    },
  },
  {
    name: 'DcuSetting',
    path: '/docuSetting',
    component: () => import('@/views/DocuSetting/Document.vue'),
    meta: { title: '文档设置' },
  },
]
// 注:语音通道设置不挂本表——/setting 父组件 SettingLayout 无 router-view(存量疑点,见批3回执),
// 照 /ai-provider 惯例走顶层整页路由(router/index.ts constantRoutes)。
export default settingRoutes
