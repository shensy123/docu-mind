<!-- 消息窗口:欢迎 + 历史 + 流式(均走 CvMessageItem)+ 错误条。滚动目标为 BasicScrollContainer 的 wrapRef -->
<!-- 5a-2(批5a):流式滚动控制——用户上滚暂停自动跟底(用户行为优先),滚回底部或点回底按钮恢复;按钮悬于输入框上方正中央 -->
<script setup lang="ts">
import { ArrowDown, ChatDotRound, Clock, Download, FolderOpened } from '@element-plus/icons-vue'
import type { ChatMessage } from '@/types/chat'
import BasicScrollContainer from '@/components/common/BasicScrollContainer.vue'
import CvMessageItem from './CvMessageItem.vue'
import { demoActive } from '@/api/demoStream'
import logoImage from '@/assets/images/LOGO.png'

interface Props {
  messages: ChatMessage[]
  isStreaming?: boolean
  streamText?: string
  streamReasoning?: string
  errorMsg?: string
}
const props = withDefaults(defineProps<Props>(), {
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

const streamingMessage = computed<ChatMessage | null>(() =>
  props.isStreaming || props.streamText
    ? {
        role: 'assistant',
        content: props.streamText,
        reasoning: props.streamReasoning || undefined,
      }
    : null
)

// 欢迎屏(批5a 复测④):空会话居中引导,替代原 per-model 问候气泡(内置模型有问候、自配模型没有,不一致);
// 发出第一条消息或流式开始即消失;greeting 数据字段保留不动,仅 UI 不再消费
const showWelcome = computed(() => !props.messages.length && !streamingMessage.value)

// 功能导览条目(图标+名称+一句话),灰色小字提醒可善用的四个能力
// 手测反馈:临时会话与自由对话相邻(内容相关性),总结落档顺延第三
// 演示态改口(验收修改第8条):「不留痕,聊完即走」未实现(isTemporary 只写不读),演示站如实说「随时开一段新对话」;
// 真实态文案不动——两态措辞分叉是有意的,待集成分支第二波实现不留痕后统一
const welcomeFeatures = computed(() => [
  { icon: ChatDotRound, name: '自由对话', desc: '多模型接入，设置里可自配供应商' },
  {
    icon: Clock,
    name: '临时会话',
    desc: demoActive.value ? '随时开一段新对话' : '不留痕，聊完即走',
  },
  { icon: Download, name: '总结落档', desc: '聊完一键生成文档归档' },
  { icon: FolderOpened, name: '文件管理', desc: '归档文件随时查看与编辑' },
])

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
        <!-- 欢迎屏(批5a 复测④):居中 logo+引导语+功能导览,替代 per-model 问候气泡 -->
        <div v-if="showWelcome" class="cv-messages__welcome">
          <img class="cv-messages__welcome-logo" :src="logoImage" alt="DocuMind" />
          <h2 class="cv-messages__welcome-title">今天想聊些什么，留下点什么？</h2>
          <ul class="cv-messages__welcome-features">
            <li v-for="feature in welcomeFeatures" :key="feature.name">
              <el-icon><component :is="feature.icon" /></el-icon>
              <span>
                <b>{{ feature.name }}</b>
                {{ feature.desc }}
              </span>
            </li>
          </ul>
        </div>
        <!-- 验收修改第9条:监听名对齐子组件 emit 的 'delete'(原监听 'delete-message' 永远收不到,删除按钮点了没反应) -->
        <cv-message-item
          v-for="(item, idx) in messages"
          :key="idx"
          :message="item"
          @retry="emit('retry', idx)"
          @delete="emit('delete-message', idx)"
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
    min-height: 100%; // 空会话时撑满可视高,让欢迎屏垂直居中;有消息时正常撑开滚动
    padding: 16px;
  }

  // 欢迎屏(批5a 复测④):DeepSeek 式居中引导
  &__welcome {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 24px 16px;
    text-align: center;
  }

  &__welcome-logo {
    width: 64px;
    height: 64px;
  }

  &__welcome-title {
    margin: 0;
    font-size: 22px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__welcome-features {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 14px 0 0;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
      color: var(--el-text-color-secondary);

      .el-icon {
        flex-shrink: 0;
        font-size: 16px;
        color: var(--el-color-primary);
      }

      b {
        margin-right: 6px;
        font-weight: 600;
        color: var(--el-text-color-regular);
      }
    }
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
