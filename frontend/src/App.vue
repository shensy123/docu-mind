<script setup lang="ts">
import { RouterView } from 'vue-router'
import { demoActive, probeBackend } from '@/api/demoStream'
import { applyDocumentTitle } from '@/router/guards/auth'

// DM 演示模式(2026-11-25 第三轮):App 级进页探测——/files 等非对话路由也能激活演示模式
// (此前仅对话页 CvPanel 探测,直达文件管理页会因 demoActive=false 走真实请求吃 502)
onMounted(() => {
  probeBackend()
})

// 验收修改第12条:探测结论落地后补刷页面标题(演示态追加「（在线演示）」后缀;
// 路由守卫在导航时设基础标题,这里覆盖首次进站探测晚于首航的时序)
watch(demoActive, applyDocumentTitle)
</script>

<template>
  <RouterView />
</template>
