<script setup lang="ts">
import { RouterView } from 'vue-router'
import { probeBackend } from '@/api/demoStream'

// DM 演示模式(2026-11-25 第三轮):App 级进页探测——/files 等非对话路由也能激活演示模式
// (此前仅对话页 CvPanel 探测,直达文件管理页会因 demoActive=false 走真实请求吃 502)
onMounted(() => {
  probeBackend()
})
</script>

<template>
  <RouterView />
</template>
