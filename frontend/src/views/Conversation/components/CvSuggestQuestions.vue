<!-- 建议问题胶囊层(任务书七之二,2026-11-26):浮于输入区上沿右下角,竖排问题胶囊+顶部展开/收起小胶囊 -->
<!-- 通用组件:输入问题字符串数组,向外发 select(点了哪条);不依赖演示模式——预置示例问题与将来的 AI 推荐追问共用 -->
<!-- 行为契约:列表空整层不渲染(连小胶囊也不显示);默认展开、窄屏(≤768)默认收起(仅初始化判定);
     手动收/展保持到再点(本次浏览期间,刷新恢复默认);层体空隙不拦截聊天区滚动与点击(pointer-events 穿透) -->
<script setup lang="ts">
// 建议问题胶囊层(任务书七之二,2026-11-26):浮于输入区上沿右下角,竖排问题胶囊+顶部展开/收起小胶囊。
// 通用组件:输入问题字符串数组,向外发 select(点了哪条);不依赖演示模式——预置示例问题与将来的 AI 推荐追问共用。
// 行为契约:列表空整层不渲染(连小胶囊也不显示);默认展开、窄屏(≤768)默认收起(仅初始化判定);
// 手动收/展保持到再点(本次浏览期间,刷新恢复默认);层体空隙不拦截聊天区滚动与点击(pointer-events 穿透)
import { ArrowDown, ArrowUp } from '@element-plus/icons-vue'

interface Props {
  questions: string[]
  // 流式输出中置灰不可点(沿用原示例问题行的置灰口径)
  disabled?: boolean
}
const props = withDefaults(defineProps<Props>(), { disabled: false })

const emit = defineEmits<{
  select: [question: string]
  // 展开/收起变化上报:父级依此决定聊天区是否留防遮挡位(收起且有消息时底部留 48px)
  'expanded-change': [expanded: boolean]
}>()

// 默认展开;窄屏默认收起。只在初始化时按断点定初值,之后完全尊重用户手动操作
const NARROW_QUERY = '(max-width: 768px)'
const expanded = ref(
  typeof window !== 'undefined' && window.matchMedia
    ? !window.matchMedia(NARROW_QUERY).matches
    : true
)

const toggle = () => {
  expanded.value = !expanded.value
  emit('expanded-change', expanded.value)
}

// 初值上报一次:窄屏默认收起父级初值(展开)需被修正,防遮挡判定才能对上
onMounted(() => {
  emit('expanded-change', expanded.value)
})
</script>

<template>
  <!-- 有内容才显示;整层 pointer-events:none,只有胶囊/按钮 auto——空隙不挡聊天区滚动与点击 -->
  <div v-if="questions.length" class="cv-suggest">
    <div class="cv-suggest__panel">
      <button v-show="expanded" class="cv-suggest__toggle" @click="toggle">
        收起
        <el-icon><ArrowDown /></el-icon>
      </button>
      <div v-show="expanded" class="cv-suggest__list">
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
      <button v-show="!expanded" class="cv-suggest__toggle" @click="toggle">
        展开
        <el-icon><ArrowUp /></el-icon>
      </button>
    </div>
  </div>
</template>

<style scoped lang="scss">
// 定位:宿主(输入工具条 footer)relative,本层浮在其上沿右下角、右对齐,盖在聊天区上(DOM 后置+定位层)
.cv-suggest {
  position: absolute;
  right: 16px;
  bottom: calc(100% + 4px);
  z-index: 5;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  pointer-events: none;

  // 有鼠标:未移入约 62% 不抢视线,移入整层 100%;触屏(hover:none)不淡化始终 100%
  opacity: 0.62;

  &:hover {
    opacity: 1;
  }

  @media (hover: none) {
    opacity: 1;
  }
}

.cv-suggest__panel {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

// 顶部小胶囊:白底/次要字/1px 边/全圆角/24px 高;展开=「收起」向下箭头,收起=「展开」向上箭头
.cv-suggest__toggle {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  height: 24px;
  padding: 0 10px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  pointer-events: auto;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color);
  border-radius: 999px;

  &:hover {
    color: var(--el-color-primary);
    border-color: var(--el-color-primary);
  }
}

.cv-suggest__list {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

// 问题胶囊:一行一个竖排,样子同用户消息气泡(底色 light-8/深色字/圆角 10/高 34/14 号字),不带尾部箭头;
// 有鼠标设备移入单条=激活态(light-9 底+主色边框+主色字);触屏无悬停动作,不设激活态
.cv-suggest__item {
  height: 34px;
  max-width: 320px;
  padding: 0 14px;
  overflow: hidden;
  font-size: 14px;
  color: var(--el-text-color-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
  pointer-events: auto;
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
