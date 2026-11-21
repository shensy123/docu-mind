<!-- 消息窗口:欢迎 + 历史 + 流式(均走 CvMessageItem)+ 错误条。滚动目标为 BasicScrollContainer 的 wrapRef -->
<!-- 5a-2(批5a):流式滚动控制——用户上滚暂停自动跟底(用户行为优先),滚回底部或点回底按钮恢复;按钮悬于输入框上方正中央 -->
<script setup lang="ts">
import { ArrowDown } from '@element-plus/icons-vue'
import type { ChatMessage } from '@/types/chat'
import BasicScrollContainer from '@/components/common/BasicScrollContainer.vue'
import CvMessageItem from './CvMessageItem.vue'

interface Props {
  messages: ChatMessage[]
  greeting?: string
  isStreaming?: boolean
  streamText?: string
  streamReasoning?: string
  errorMsg?: string
}
const props = withDefaults(defineProps<Props>(), {
  greeting: '',
  isStreaming: false,
  streamText: '',
  streamReasoning: '',
  errorMsg: '',
})

const emit = defineEmits<{ retry: [idx: number]; 'delete-message': [idx: number] }>()

interface ScrollContainerApi {
  scrollbar?: { wrapRef?: HTMLElement }
}
const scrollRef = useTemplateRef<ScrollContainerApi>('scrollRef')

const welcomeMessage = computed<ChatMessage>(() => ({
  role: 'assistant',
  content: props.greeting,
}))

const streamingMessage = computed<ChatMessage | null>(() =>
  props.isStreaming || props.streamText
    ? {
        role: 'assistant',
        content: props.streamText,
        reasoning: props.streamReasoning || undefined,
      }
    : null
)

const scrollToBottom = () => {
  const wrap = scrollRef.value?.scrollbar?.wrapRef
  if (wrap) wrap.scrollTo({ top: wrap.scrollHeight, behavior: 'smooth' })
}

// ---------- 5a-2(批5a):跟底状态机 ----------
// 距底部 ≤ 阈值视为「在底部」:上滚越线暂停自动跟底,滚回底部/点按钮恢复
const NEAR_BOTTOM_PX = 60
const userScrolledUp = ref(false)

const wrapEl = () => scrollRef.value?.scrollbar?.wrapRef
const onScroll = () => {
  const wrap = wrapEl()
  if (!wrap) return
  userScrolledUp.value = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight > NEAR_BOTTOM_PX
}
const backToBottom = () => {
  userScrolledUp.value = false
  scrollToBottom()
}

onMounted(() => wrapEl()?.addEventListener('scroll', onScroll, { passive: true }))
onBeforeUnmount(() => wrapEl()?.removeEventListener('scroll', onScroll))

// 会话切换(store 换 session 即换数组引用)→ 重置跟底状态,新会话从底部开始
watch(
  () => props.messages,
  () => {
    userScrolledUp.value = false
  }
)

// 流式/新消息跟随滚动:仅在用户没有上滚时执行
watch(
  [() => props.messages.length, () => props.streamText, () => props.streamReasoning],
  async () => {
    await nextTick()
    if (!userScrolledUp.value) scrollToBottom()
  }
)
</script>

<template>
  <div class="cv-messages">
    <basic-scroll-container ref="scrollRef" class="cv-messages__scroll">
      <div class="cv-messages__inner">
        <cv-message-item :message="welcomeMessage" />
        <cv-message-item
          v-for="(item, idx) in messages"
          :key="idx"
          :message="item"
          @retry="emit('retry', idx)"
          @delete-message="emit('delete-message', idx)"
        />
        <cv-message-item v-if="streamingMessage" :message="streamingMessage" streaming />
        <div v-if="errorMsg" class="cv-messages__error">❌ {{ errorMsg }}</div>
      </div>
    </basic-scroll-container>
    <transition name="cv-messages-back">
      <button v-show="userScrolledUp" class="cv-messages__back" @click="backToBottom">
        <el-icon><ArrowDown /></el-icon>
        回到底部
      </button>
    </transition>
  </div>
</template>

<style scoped lang="scss">
.cv-messages {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0; // 弹性高度由 BasicLayout nth-child(2) 提供

  &__scroll {
    flex: 1;
    min-height: 0;
  }

  &__inner {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 16px;
  }

  &__error {
    padding: 8px 12px;
    border-radius: 6px;
    font-size: 13px;
    color: var(--el-color-danger);
    background: var(--el-color-danger-light-9);
  }

  // 5a-2:回底按钮,悬于消息区底部中央(=输入框上方正中央)
  &__back {
    position: absolute;
    bottom: 8px;
    left: 50%;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 5px 14px;
    border: 1px solid var(--el-border-color-light);
    border-radius: 999px;
    font-size: 12px;
    color: var(--el-text-color-regular);
    background: var(--el-bg-color);
    box-shadow: var(--el-box-shadow-light);
    transform: translateX(-50%);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
      border-color: var(--el-color-primary);
    }
  }

  &-back-enter-active,
  &-back-leave-active {
    transition:
      opacity 0.2s,
      transform 0.2s;
  }

  &-back-enter-from,
  &-back-leave-to {
    opacity: 0;

    // transition 期间复合 translateX,避免覆盖居中偏移
    transform: translateX(-50%) translateY(6px);
  }
}
</style>
