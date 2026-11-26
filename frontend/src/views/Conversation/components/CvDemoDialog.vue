<!-- 演示模式介绍弹窗:同一浏览器首次进站自动弹一次(验收修改第7条,此后靠标题旁标签回看),文案缩为三句。
     只做介绍,示例问题在输入区上方右侧胶囊层(第三轮小修第2条:与新样式对齐;弹窗不放示例问题) -->
<script setup lang="ts">
// 演示模式任务(2026-11-25 第三轮);验收修改(第二批第3/7条):
// "没有服务器密钥"改"没有部署后端"(原因说准,与引导回复口径一致),补"刷新页面"一句(演示标记刷新才复位)
import { WarningFilled } from '@element-plus/icons-vue'
import { demoActive } from '@/api/demoStream'

const visible = defineModel<boolean>('modelValue', { default: false })
</script>

<template>
  <el-dialog
    v-if="demoActive"
    v-model="visible"
    :show-close="true"
    width="480px"
    align-center
    class="cv-demo-dialog"
  >
    <template #header>
      <div class="cv-demo-dialog__title">
        <el-icon color="var(--el-color-warning)"><WarningFilled /></el-icon>
        <span>演示模式</span>
      </div>
    </template>
    <div class="cv-demo-dialog__body">
      <p>
        这里没有部署后端服务。为了照样能展示完整效果，回复都是预置内容，通过本地模拟流式输出呈现。
      </p>
      <p class="cv-demo-dialog__hint">
        输入框上方右侧列有示例问题胶囊，点击即可发送；自由输入会得到一段演示说明。
      </p>
      <p class="cv-demo-dialog__hint">想要真实对话，请在本地运行后端（bff）后刷新页面。</p>
    </div>
    <template #footer>
      <el-button type="primary" @click="visible = false">知道了</el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.cv-demo-dialog {
  &__title {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 17px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 14px;
    line-height: 1.7;
    color: var(--el-text-color-regular);
  }

  &__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
