<!-- 页面入口+编排:横向 BasicLayout,侧边栏固定、聊天区弹性 -->
<!-- 2026-11-05 起挂载为顶层路由 /conversation(默认落地页),height:100vh 撑满视口(同 MainLayout 惯例) -->
<!-- 复测⑤(批5a):侧栏收展状态提升至此——按钮在 CvPanel 标题行最左,CvSidebar 依此完全收起(0px,不再留 36px 图标栏) -->
<!-- 验收修改第4条(2026-11-25,两态生效):≤768px 窄屏侧栏默认收起、展开时以抽屉悬浮覆盖+遮罩,不再挤占聊天区 -->
<script setup lang="ts">
import BasicLayout from '@/components/common/BasicLayout.vue'
import CvSidebar from './components/CvSidebar.vue'
import CvPanel from './components/CvPanel.vue'

// 手机窄屏:断点 768px 与回执 B 实测一致(390px 坏/768px 正常);
// 进窄屏自动收起、回宽屏自动展开(期间用户手动切换不受干扰,由 media 事件驱动)
const NARROW_QUERY = '(max-width: 768px)'
const isNarrow = ref(false)
const sidebarCollapsed = ref(false)

const applyNarrow = (narrow: boolean) => {
  isNarrow.value = narrow
  sidebarCollapsed.value = narrow
}
if (typeof window !== 'undefined' && window.matchMedia) {
  const mql = window.matchMedia(NARROW_QUERY)
  const onChange = (event: MediaQueryListEvent) => applyNarrow(event.matches)
  applyNarrow(mql.matches)
  mql.addEventListener('change', onChange)
  onScopeDispose(() => mql.removeEventListener('change', onChange))
}

// 移动端做全 A3(2026-11-26,仅窄屏):抽屉形态下点选会话自动收抽屉——用户点会话的意图就是
// 回去看内容,不用再点一次遮罩;宽屏侧栏点会话照旧不动(isNarrow 为 false 不收)
const onSessionOpen = () => {
  if (isNarrow.value) sidebarCollapsed.value = true
}

// ---- A5 第二步:触屏事件记录浮层(临时调试件,问题确认修复后删除) ----
// 激活:URL 带 ?touch_log=1(手机没有控制台,URL 开关对真机最顺手;写入 localStorage 后刷新也保持)
// 或 localStorage 已有 cv_touch_log=1。逐条记录抽屉内收到的
// touchstart/touchend/mouseover/mouseenter/mousedown/mouseup/click(毫秒偏移+目标元素),
// 真机复现「点会话项第一下没反应」时按顺序核对是哪一步被吃掉;默认关闭,零渲染零监听
const TOUCH_LOG_TYPES = [
  'touchstart',
  'touchend',
  'mouseover',
  'mouseenter',
  'mousedown',
  'mouseup',
  'click',
]
const urlHasTouchLog =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('touch_log') === '1'
const touchLogEnabled =
  urlHasTouchLog ||
  (typeof localStorage !== 'undefined' && localStorage.getItem('cv_touch_log') === '1')
if (urlHasTouchLog && typeof localStorage !== 'undefined') {
  localStorage.setItem('cv_touch_log', '1')
}
const touchLogLines = ref<string[]>([])
const touchLogCollapsed = ref(false)
let touchLogT0 = 0

const describeTarget = (target: EventTarget | null) => {
  const el = target instanceof Element ? target : null
  if (!el) return String(target)
  const cls = el.classList?.[0] || ''
  return `${el.tagName?.toLowerCase()}${cls ? `.${cls}` : ''}`
}

if (touchLogEnabled && typeof window !== 'undefined') {
  touchLogT0 = Date.now()
  const onEvent = (type: string) => (event: Event) => {
    const { target } = event
    if (!(target instanceof Element) || !target.closest('.cv-sidebar')) return
    const offset = String(Date.now() - touchLogT0).padStart(5)
    touchLogLines.value.push(`+${offset}ms ${type.padEnd(11)} ${describeTarget(target)}`)
    if (touchLogLines.value.length > 80) {
      touchLogLines.value.splice(0, touchLogLines.value.length - 80)
    }
  }
  TOUCH_LOG_TYPES.forEach(type => {
    const handler = onEvent(type)
    window.addEventListener(type, handler, { passive: true })
    onScopeDispose(() => window.removeEventListener(type, handler))
  })
}
</script>

<template>
  <basic-layout direction="horizontal" style="height: 100vh; background: white">
    <cv-sidebar
      v-model:collapsed="sidebarCollapsed"
      :drawer="isNarrow"
      :class="{ 'is-narrow': isNarrow }"
      @session-open="onSessionOpen"
    />
    <cv-panel
      :sidebar-collapsed="sidebarCollapsed"
      @toggle-sidebar="sidebarCollapsed = !sidebarCollapsed"
    />
  </basic-layout>
  <!-- 窄屏抽屉遮罩:侧栏展开时点按收起;fixed 脱流不占 basic-layout 的 flex 槽(宽屏不渲染) -->
  <div
    v-if="isNarrow && !sidebarCollapsed"
    class="cv-index__mask"
    @click="sidebarCollapsed = true"
  />
  <!-- A5 调试浮层(临时):localStorage 开关激活才渲染;记录文本可长按全选复制,点标题条可收起 -->
  <div
    v-if="touchLogEnabled"
    class="cv-index__touch-log"
    :class="{ 'is-collapsed': touchLogCollapsed }"
  >
    <div class="cv-index__touch-log-head" @click="touchLogCollapsed = !touchLogCollapsed">
      <span>触屏事件记录 {{ touchLogCollapsed ? '▸ 展开' : '▾ 收起' }}</span>
      <button class="cv-index__touch-log-clear" @click.stop="touchLogLines = []">清空</button>
    </div>
    <pre v-if="!touchLogCollapsed" class="cv-index__touch-log-body">{{
      touchLogLines.join('\n')
    }}</pre>
  </div>
</template>

<style scoped lang="scss">
// 窄屏抽屉:侧栏悬浮于聊天区之上(会话栏不再把聊天区挤到约 210px)
.cv-sidebar.is-narrow {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 30;
  height: 100vh;

  // 抽屉不透明底色(复验补修E1):面板原本透明,下方聊天/顶栏文字透出与会话列表叠印;
  // 用 EP 背景色(浅色=页面同款白,暗色随主题)。遮罩(z-20)本就盖过 static 顶栏,无需调层
  background: var(--el-bg-color);
}

.cv-index__mask {
  position: fixed;
  inset: 0;
  z-index: 20;
  background: rgb(0 0 0 / 40%);
}

// A5 调试浮层(临时,仅 touch_log 开关激活时渲染):黑底等宽,可长按复制;收起后只留标题条不挡操作
.cv-index__touch-log {
  position: fixed;
  inset: auto 0 0;
  z-index: 9999;
  max-height: 45vh;
  overflow: auto;
  font-size: 10px;
  color: #eee;
  background: rgb(0 0 0 / 85%);
  user-select: text;

  &.is-collapsed {
    max-height: none;
  }
}

.cv-index__touch-log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px;
  font-size: 11px;
  color: #fff;
  background: rgb(0 0 0 / 95%);
}

.cv-index__touch-log-clear {
  padding: 0 8px;
  font-size: 11px;
  color: #eee;
  cursor: pointer;
  background: transparent;
  border: 1px solid #666;
  border-radius: 4px;
}

.cv-index__touch-log-body {
  margin: 0;
  padding: 4px 8px 8px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
