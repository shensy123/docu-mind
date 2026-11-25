<!-- 演示模式面板:明示条(预置内容/需本地后端) + 示例问题按钮(点击即发送)。仅 demoActive 时渲染,本地联调不受影响 -->
<script setup lang="ts">
// 演示模式任务(2026-11-25):示例问题点击经 ask 事件走 CvPanel 正常发送链路,流式渲染与中断复用现有逻辑
import { DEMO_QUESTIONS, demoActive } from '@/api/demoStream'

const emit = defineEmits<{ ask: [question: string] }>()
</script>

<template>
  <section v-if="demoActive" class="cv-demo">
    <el-alert
      class="cv-demo__notice"
      type="warning"
      :closable="false"
      show-icon
      title="演示模式"
      description="当前环境没有后端服务，回复为预置内容，仅用于展示流式交互效果。真实对话请在本地运行后端（bff）。"
    />
    <div class="cv-demo__questions">
      <el-button
        v-for="item in DEMO_QUESTIONS"
        :key="item.question"
        size="small"
        round
        plain
        @click="emit('ask', item.question)"
      >
        {{ item.question }}
      </el-button>
    </div>
  </section>
</template>

<style scoped lang="scss">
.cv-demo {
  padding: 0 16px;

  &__notice {
    --el-alert-padding: 6px 12px;
  }

  &__questions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }
}
</style>
