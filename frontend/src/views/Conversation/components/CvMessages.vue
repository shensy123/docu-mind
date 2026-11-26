<!-- 消息窗口:欢迎 + 历史 + 流式(均走 CvMessageItem)+ 错误条。滚动目标为 BasicScrollContainer 的 wrapRef -->
<!-- 5a-2(批5a):流式滚动控制——用户上滚暂停自动跟底(用户行为优先),滚回底部或点回底按钮恢复 -->
<!-- 第三轮小修第6条(2026-11-26):跟底状态机重做——a.流式/落库跟随改即时定位(平滑只留给回底按钮);
     b.「上滚了」只认用户手势(滚轮/触摸拖动/键盘),程序贴底不再误置; c.发消息即贴底打断在途回底动画;
     d.回复落库后等布局稳定(两帧)再贴一次底。回底按钮挪去 CvInputTools 浮层控制行,本组件上报状态+暴露动作 -->
<!-- 第三轮小修第7条:防遮挡留位从滚动容器外(padding)挪进滚动内容(最后一条消息下方 48px 空白块);
     第四轮小修第3/4条(2026-11-27):留位改收展一致(有消息且胶囊层在即留,本组件只吃开关);
     上翻手势在滚不动时(不足一屏/已在顶部)不算上滚,回底钮不再凭空出现 -->
<script setup lang="ts">
import { ChatDotRound, Clock, Download, FolderOpened } from '@element-plus/icons-vue'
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
  // 防遮挡留位(第三轮第7条入内容;第四轮第3条改收展一致):胶囊层还在且有消息时,末条消息下方留 48px
  bottomReserve?: boolean
}
const props = withDefaults(defineProps<Props>(), {
  isStreaming: false,
  streamText: '',
  streamReasoning: '',
  errorMsg: '',
  bottomReserve: false,
})

// 第三轮小修第5条:回底按钮挪到 CvInputTools 浮层控制行——离底状态向上报,动作由父级回调进来
const emit = defineEmits<{
  retry: [idx: number]
  'delete-message': [idx: number]
  'scrolled-up-change': [away: boolean]
}>()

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

// ---------- 5a-2 批5a + 第三轮小修第6条:跟底状态机 ----------
// 距底部 ≤ 阈值视为「在底部」:手势上滚暂停自动跟底,滚回底部/点回底按钮恢复
const NEAR_BOTTOM_PX = 60
const userScrolledUp = ref(false)

watch(userScrolledUp, away => emit('scrolled-up-change', away))

const wrapEl = () => scrollRef.value?.scrollbar?.wrapRef

// 贴底两档(第6条a):流式增量/落库跟随用即时定位(不给平滑动画留「在途」窗口);平滑只留给回底按钮。
// 即时贴底会产生一条 scroll 事件,记入 pendingStickEvents 让 onScroll 跳过(位置没变就没有事件,不用记)
const stickToBottom = () => {
  const wrap = wrapEl()
  if (!wrap) return
  if (wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight > 0) pendingStickEvents++
  wrap.scrollTo({ top: wrap.scrollHeight })
}
// 回底按钮:平滑动画滚到底(第6条a);状态立即复位,程序滚动不再被误判为上滚(第6条b)
const backToBottom = () => {
  const wrap = wrapEl()
  userScrolledUp.value = false
  if (wrap) wrap.scrollTo({ top: wrap.scrollHeight, behavior: 'smooth' })
}
// 暴露给 CvPanel:控制行回底按钮(第三轮第5条);stickToBottom 仅内部跟随用
// (第四轮第3条留位改收展一致后,原「收起补贴底」动作无外部调用方,不再暴露)
defineExpose({ backToBottom })

// 「上滚了」只认用户手势(第6条b):scroll 事件只负责「贴近底部就恢复」,不再按距离置「上滚」——
// 旧实现按距离判定,回底平滑动画在途时被自己触发的滚动改回「上滚」,流式全程不再跟底
// 程序贴底的 scroll 事件要记账跳过:贴底瞬间可能已有一帧在途事件,若不跳过,流式中用户刚上滚
// (位移还没超过阈值)就会被这条在途事件清掉「上滚」,下一帧贴底把视图拽回(抖动根源)
let pendingStickEvents = 0
const onScroll = () => {
  const wrap = wrapEl()
  if (!wrap) return
  const dist = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight
  if (dist > NEAR_BOTTOM_PX) {
    pendingStickEvents = 0 // 离开底部:在途贴底计数作废(用户滚动接管)
    return
  }
  if (pendingStickEvents > 0) {
    pendingStickEvents-- // 程序贴底引起的 scroll,不参与「上滚」判定
    return
  }
  userScrolledUp.value = false
}
// 滚不动的上翻不算上滚(第四轮小修第4条):内容不足一屏或已在最顶上(scrollTop=0)时,
// 上翻手势不可能产生向上位移,置「上滚」会让回底钮凭空出现、还压住后续自动跟底——
// 三个手势统一先过 canScrollUp 这道闸
const canScrollUp = () => (wrapEl()?.scrollTop ?? 0) > 0
// 滚轮向上=离开底部
const onWheel = (event: WheelEvent) => {
  if (event.deltaY < 0 && canScrollUp()) userScrolledUp.value = true
}
// 触摸拖动:手指下移=内容上滚=离开底部
let lastTouchY = 0
const onTouchStart = (event: TouchEvent) => {
  lastTouchY = event.touches[0]?.clientY ?? 0
}
const onTouchMove = (event: TouchEvent) => {
  const y = event.touches[0]?.clientY
  // 触点可能取不到(类型上 number|undefined):取不到就不动基线,防 undefined 赋给数字变量(第四轮第5条)
  if (typeof y !== 'number') return
  if (y > lastTouchY && canScrollUp()) userScrolledUp.value = true
  lastTouchY = y
}
// 键盘滚动:仅上滚键算「上滚」;焦点在输入框等可编辑元素里打字不算
const UP_KEYS = ['ArrowUp', 'PageUp', 'Home']
const onKeyDown = (event: KeyboardEvent) => {
  const el = event.target
  if (
    el instanceof HTMLElement &&
    (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
  ) {
    return
  }
  if (UP_KEYS.includes(event.key) && canScrollUp()) userScrolledUp.value = true
}

let boundWrap: HTMLElement | null = null
onMounted(() => {
  const wrap = wrapEl()
  if (!wrap) return
  boundWrap = wrap
  wrap.addEventListener('scroll', onScroll, { passive: true })
  wrap.addEventListener('wheel', onWheel, { passive: true })
  wrap.addEventListener('touchstart', onTouchStart, { passive: true })
  wrap.addEventListener('touchmove', onTouchMove, { passive: true })
  window.addEventListener('keydown', onKeyDown)
})
onBeforeUnmount(() => {
  if (boundWrap) {
    boundWrap.removeEventListener('scroll', onScroll)
    boundWrap.removeEventListener('wheel', onWheel)
    boundWrap.removeEventListener('touchstart', onTouchStart)
    boundWrap.removeEventListener('touchmove', onTouchMove)
  }
  window.removeEventListener('keydown', onKeyDown)
})

// 会话切换(store 换 session 即换数组引用)→ 重置跟底状态,新会话从底部开始
watch(
  () => props.messages,
  () => {
    userScrolledUp.value = false
  }
)

// 流式增量跟随(第6条a):即时贴底,每帧位置都以当下内容高度为准
watch([() => props.streamText, () => props.streamReasoning], async () => {
  await nextTick()
  if (!userScrolledUp.value) stickToBottom()
})

// 新消息/落库跟随(第6条c/d):
// c.发出用户消息即即时贴底——若有回底平滑动画在途,即时定位直接打断它(清单第6条c);
// d.助手回复落库那一刻内容还会变(思考过程折叠、流式气泡换正式消息),等布局稳定(两帧)再贴,
//   防止按旧高度算出的滚动目标把视图停在中途(用户实测的「结束后跳回提问位置」)
watch(
  () => props.messages.length,
  async () => {
    await nextTick()
    if (userScrolledUp.value) return
    const last = props.messages[props.messages.length - 1]
    if (last?.role === 'user') {
      stickToBottom()
      return
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => stickToBottom())
    })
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
        <!-- 防遮挡留位(第三轮第7条入内容;第四轮第3条收展一致)=最后一条消息下方的 48px 空白块
             (随内容滚动,滚到底才可见;不能用容器 padding——inner 是 view(height:100%) 的 flex 子项
             会被压缩到视口高,padding 落在盒模型中部而非内容尾部,对溢出内容不生效) -->
        <div v-if="bottomReserve" class="cv-messages__reserve" aria-hidden="true" />
      </div>
    </basic-scroll-container>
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

  // 防遮挡留位块(第四轮第3条:收展一致,末条消息下方恒 48px)——随内容滚动,
  // 滚到底时是一段供小胶囊行落位的空白,往上浏览没有横跨底部的白带(旧实现留位在容器外)
  &__reserve {
    height: 48px;
    flex-shrink: 0;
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
}
</style>
