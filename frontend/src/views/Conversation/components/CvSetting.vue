<!-- 用户信息 + 设置入口(预留:后续挂头像/用户名等扩展位) -->
<!-- 复测⑤(批5a):「删除所有会话」移出对话页——低频危险操作改挂设置页(AiProvider 底部数据管理区) -->
<script setup lang="ts">
import { Setting } from '@element-plus/icons-vue'

const router = useRouter()

// 批3(2026-11-18):设置入口接 AI 供应商设置页(顶层路由,不依赖 /setting 的 SettingLayout)
const openSetting = () => router.push('/ai-provider')
</script>

<template>
  <footer class="cv-setting">
    <el-button :icon="Setting" class="cv-setting__button" text @click="openSetting">设置</el-button>
  </footer>
</template>

<style scoped lang="scss">
.cv-setting {
  margin-top: 12px;

  &__button {
    width: 100%;
  }
}
</style>
