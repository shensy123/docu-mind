<!-- 页面入口+编排:横向 BasicLayout,侧边栏固定、聊天区弹性 -->
<!-- 2026-11-05 起挂载为顶层路由 /conversation(默认落地页),height:100vh 撑满视口(同 MainLayout 惯例) -->
<!-- 复测⑤(批5a):侧栏收展状态提升至此——按钮在 CvPanel 标题行最左,CvSidebar 依此完全收起(0px,不再留 36px 图标栏) -->
<script setup lang="ts">
import BasicLayout from '@/components/common/BasicLayout.vue'
import CvSidebar from './components/CvSidebar.vue'
import CvPanel from './components/CvPanel.vue'

const sidebarCollapsed = ref(false)
</script>

<template>
  <basic-layout direction="horizontal" style="height: 100vh; background: white">
    <cv-sidebar v-model:collapsed="sidebarCollapsed" />
    <cv-panel
      :sidebar-collapsed="sidebarCollapsed"
      @toggle-sidebar="sidebarCollapsed = !sidebarCollapsed"
    />
  </basic-layout>
</template>
