<!-- 演示模式介绍弹窗:进页探测确认无后端后自动弹出一次;标题旁「演示模式」标签可再次打开。
     内容=演示模式说明+项目简介+示例问题按钮(点击即关闭并发送);仅 demoActive 时可开 -->
<script setup lang="ts">
// 演示模式任务(2026-11-25 改版):底部提示条改弹窗+标题标签,弹窗承载示例问题入口,不再挡回底箭头
import { WarningFilled } from '@element-plus/icons-vue'
import { DEMO_QUESTIONS, demoActive } from '@/api/demoStream'

const visible = defineModel<boolean>('modelValue', { default: false })

const emit = defineEmits<{ ask: [question: string] }>()

// 点示例问题:交给父组件走正常发送链路,同时关弹窗
const askAndClose = (question: string) => {
  visible.value = false
  emit('ask', question)
}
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
        这个项目是 docu-mind——一个 AI 文档问答助手：Vue 3 + TypeScript
        前端负责多模型聊天、会话管理、文档管理与主题切换；Express
        后端（bff）把请求代理到通义千问、DeepSeek、豆包等模型，前端不持有任何密钥。
      </p>
      <p>点击下面的示例问题，即可看到一次完整的流式对话演示：</p>
      <div class="cv-demo-dialog__questions">
        <el-button
          v-for="item in DEMO_QUESTIONS"
          :key="item.question"
          size="small"
          round
          plain
          @click="askAndClose(item.question)"
        >
          {{ item.question }}
        </el-button>
      </div>
      <p class="cv-demo-dialog__hint">
        自由输入会得到一段演示说明；真实对话需要在本地运行后端（bff）。
      </p>
    </div>
    <template #footer>
      <el-button @click="visible = false">知道了</el-button>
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

  &__questions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 4px 0;
  }

  &__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
