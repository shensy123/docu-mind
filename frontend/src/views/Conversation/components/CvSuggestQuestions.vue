<!-- 建议问题胶囊列(任务书七之二;第三轮小修第4/5条改版):只渲染竖排问题胶囊——通用组件,
     输入问题字符串数组,向外发 select(点了哪条);不依赖演示模式——预置示例问题与将来的 AI 推荐追问共用 -->
<!-- 定位/悬停淡化/收展小胶囊不在本组件(第三轮小修第4/5条上移):宿主(CvInputTools)浮层容器统一承载,
     展开态经 props 受控(状态提升在 CvPanel,与「回到底部」小胶囊同排控制行) -->
<script setup lang="ts">
interface Props {
  questions: string[]
  // 流式输出中置灰不可点(沿用原示例问题行的置灰口径)
  disabled?: boolean
  // 展开态受控:收展小胶囊挪到宿主浮层控制行后,状态不再由本组件自持
  expanded?: boolean
}
const props = withDefaults(defineProps<Props>(), { disabled: false, expanded: true })

const emit = defineEmits<{
  select: [question: string]
}>()
</script>

<template>
  <!-- 列表空整层不渲染;展开态由宿主控制(收起时整列隐藏,只留宿主控制行的「展开」小胶囊) -->
  <div v-if="props.questions.length" v-show="props.expanded" class="cv-suggest__list">
    <button
      v-for="question in props.questions"
      :key="question"
      class="cv-suggest__item"
      :disabled="props.disabled"
      @click="emit('select', question)"
    >
      {{ question }}
    </button>
  </div>
</template>

<style scoped lang="scss">
.cv-suggest__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
}

// 问题胶囊:一行一个竖排,样子同用户消息气泡(底色 light-8/深色字/圆角 10/高 34/14 号字),不带尾部箭头;
// 有鼠标设备移入单条=激活态(light-9 底+主色边框+主色字);触屏无悬停动作,不设激活态
.cv-suggest__item {
  font: inherit; // 第三轮小修第3条:原生按钮不吃浏览器默认字体(实测 Arial),显式继承页面字体(字号另行保留)
  height: 34px;
  max-width: 320px;
  padding: 0 14px;
  overflow: hidden;
  font-size: 14px;
  color: var(--el-text-color-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  background: var(--el-color-primary-light-8);
  border: 1px solid transparent; // 占位:激活态加边框不跳动
  border-radius: 10px;

  @media (hover: hover) {
    &:hover:not(:disabled) {
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
      border-color: var(--el-color-primary);
    }
  }

  // 流式输出中置灰(同原示例问题按钮的 disabled 口径)
  &:disabled {
    color: var(--el-text-color-placeholder);
    cursor: not-allowed;
    opacity: 0.7;
  }

  // 窄屏:不超屏宽(390 下 320px 定宽会顶到边)
  @media (width <= 768px) {
    max-width: calc(100vw - 48px);
  }
}
</style>
