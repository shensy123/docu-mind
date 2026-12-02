<!-- 消息窗口:欢迎 + 历史 + 流式(均走 CvMessageItem)+ 错误条。滚动目标为 BasicScrollContainer 的 wrapRef -->
<!-- 5a-2(批5a):流式滚动控制——用户上滚暂停自动跟底(用户行为优先),滚回底部或点回底按钮恢复 -->
<!-- 第三轮小修第6条(2026-11-26):跟底状态机重做——a.流式/落库跟随改即时定位(平滑只留给回底按钮);
     b.「上滚了」只认用户手势(滚轮/触摸拖动/键盘),程序贴底不再误置; c.发消息即贴底打断在途回底动画;
     d.回复落库后等布局稳定(两帧)再贴一次底。回底按钮挪去 CvInputTools 浮层控制行,本组件上报状态+暴露动作 -->
<!-- 第三轮小修第7条:防遮挡留位从滚动容器外(padding)挪进滚动内容(最后一条消息下方 48px 空白块);
     第四轮小修第3/4条(2026-11-27):留位改收展一致(有消息且胶囊层在即留,本组件只吃开关);
     上翻手势在滚不动时(不足一屏/已在顶部)不算上滚,回底钮不再凭空出现 -->
<!-- 第五轮小修第1/2条(2026-11-27):上翻判定改「手势事件记窗口 + scroll 事件按位移确认」——
     电脑上浏览器先把滚动做完再把滚轮事件交给页面,事件到手时 scrollTop 已是滚完的值(一下到顶读到 0
     被判「滚不动」);键盘滚动是平滑动画(按下即置位会被首帧「贴底恢复」清掉),焦点不在消息区时按键
     不产生滚动却也置过位。凡窗口内有上翻手势且 scrollTop 比上次变小,即认定用户上滚 -->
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
// 第五轮小修第1/2条:上翻确认窗口——键盘平滑滚动全程可达数百毫秒,窗口须盖过整段动画;
// 程序滚动(贴底/回底)不产生手势,窗口过期自动作废,防删消息/切会话的收缩夹持位移被旧手势误判
const UP_GESTURE_WINDOW_MS = 600
const userScrolledUp = ref(false)
let upGestureAt = 0
let lastScrollTop = 0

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
// 第五轮小修第1/2条:onScroll 兼任上翻确认——scrollTop 比上次变小即「发生了向上位移」。
// 程序侧的变小只有「收缩夹持」(落库换气泡时内容变矮,实测会先把 scrollTop 瞬时打到 0 再被
// 贴底拉回):它从贴底区出发,故「原位在贴底区」的变小必须窗口内有手势才认(键盘动画中途帧
// 离底<60px 靠手势确认存活,第2条②);「原位已离底」的变小(用户滚在中途)凭落点远离底部
// 直接确认。确认后直接返回,不参与贴底恢复
let pendingStickEvents = 0
let prevNearBottom = true // 上一次事件落点是否在贴底区(确认分支用它区分「从贴底出发」与「从中途出发」)
const onScroll = () => {
  const wrap = wrapEl()
  if (!wrap) return
  const dist = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight
  const nearBottom = dist <= NEAR_BOTTOM_PX
  if (wrap.scrollTop < lastScrollTop && (recentUpGesture() || (!prevNearBottom && !nearBottom))) {
    pendingStickEvents = 0 // 用户滚动接管:在途贴底计数作废
    userScrolledUp.value = true
    lastScrollTop = wrap.scrollTop
    prevNearBottom = nearBottom
    return
  }
  lastScrollTop = wrap.scrollTop
  prevNearBottom = nearBottom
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
// 滚不动的上翻不算上滚(第四轮小修第4条,第五轮改为两段判定):内容不足一屏(scrollHeight
// 没超出可视高)不可能有向上位移,直接不认;够滚但事件到手时已读不到 scrollTop(复合线程
// 先滚完再交事件,一下到顶读 0)的部分记一笔手势,交给 scroll 事件按位移确认
const isScrollable = () => {
  const wrap = wrapEl()
  return !!wrap && wrap.scrollHeight - wrap.clientHeight > 0
}
// 键盘事件在滚动发生前派发,scrollTop 读的是滚前值,canScrollUp 判「已在顶」依然准确(仅键盘用)
const canScrollUp = () => (wrapEl()?.scrollTop ?? 0) > 0
const markUpGesture = () => {
  upGestureAt = performance.now()
}
const recentUpGesture = () => performance.now() - upGestureAt < UP_GESTURE_WINDOW_MS
// 滚轮向上=离开底部:已经滚起来的(事件到手 scrollTop>0)立即置位;一下到顶的(读作 0)
// 只记手势等位移确认(第五轮第1条)
const onWheel = (event: WheelEvent) => {
  if (event.deltaY < 0 && isScrollable()) {
    if (canScrollUp()) userScrolledUp.value = true
    markUpGesture()
  }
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
  if (y > lastTouchY && isScrollable()) {
    if (canScrollUp()) userScrolledUp.value = true
    markUpGesture()
  }
  lastTouchY = y
}
// 键盘滚动:仅上滚键记手势(第五轮第2条不再按下即置位——①焦点不在消息区时按键根本不滚,
// 置位会让回底钮凭空出现;②平滑动画首帧离底<60px,置位会被「贴底恢复」清掉);焦点在输入框
// 等可编辑元素里打字不算;已在最顶上(scrollTop=0,滚前值)不记
const UP_KEYS = ['ArrowUp', 'PageUp', 'Home']
const onKeyDown = (event: KeyboardEvent) => {
  const el = event.target
  if (
    el instanceof HTMLElement &&
    (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
  ) {
    return
  }
  if (UP_KEYS.includes(event.key) && canScrollUp()) markUpGesture()
}

let boundWrap: HTMLElement | null = null
onMounted(() => {
  const wrap = wrapEl()
  if (!wrap) return
  boundWrap = wrap
  lastScrollTop = wrap.scrollTop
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

// 会话切换(store 换 session 即换数组引用)→ 重置跟底状态,新会话从底部开始;
// 手势窗口一并作废;等新内容布局稳定(强制一次布局)后重划位移基线——新内容的收缩夹持位移
// 不再被误判成用户上滚(第五轮第1/2条)
watch(
  () => props.messages,
  async () => {
    userScrolledUp.value = false
    upGestureAt = 0
    await nextTick()
    lastScrollTop = wrapEl()?.scrollTop ?? 0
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
