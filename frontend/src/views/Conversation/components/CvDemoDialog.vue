<!-- 演示模式介绍弹窗:进页探测确认无后端后自动弹出一次;标题旁「演示模式」标签可再次打开。
     只做介绍(演示说明+项目简介),示例问题在输入框上方按钮行(第三轮拍板:弹窗不放示例问题) -->
<script setup lang="ts">
// 演示模式任务(2026-11-25 第三轮):文案换「会记事的 AI 聊天助手」定位(不提文档问答/主题切换);
// 示例问题按钮搬回输入框上方(CvInputTools 内),弹窗只留介绍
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
        你正在访问的是线上演示站。为了在没有服务器密钥的环境下也能展示完整效果，这里的回复都是预置内容，通过本地模拟流式输出呈现。
      </p>
      <p class="cv-demo-dialog__project">
        这个项目是 docu-mind——一个会记事的 AI
        聊天助手。你可以在这里与多个大模型对话交流；聊出的内容和结论可以一键总结落档，沉淀为
        markdown 文档长期留存，归档后的文件支持文件夹管理、查看、编辑与回收站删除。
      </p>
      <p class="cv-demo-dialog__hint">
        输入框上方列有示例问题，点击即可发送；自由输入会得到一段演示说明。真实对话需要在本地运行后端（bff）。
      </p>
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

  &__project {
    padding: 10px 12px;
    border-radius: 6px;
    background: var(--el-fill-color-light);
  }

  &__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
