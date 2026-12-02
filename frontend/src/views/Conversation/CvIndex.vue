<!-- 页面入口+编排:横向 BasicLayout,侧边栏固定、聊天区弹性 -->
<!-- 2026-11-05 起挂载为顶层路由 /conversation(默认落地页),height:100vh 撑满视口(同 MainLayout 惯例) -->
<!-- 复测⑤(批5a):侧栏收展状态提升至此——按钮在 CvPanel 标题行最左,CvSidebar 依此完全收起(0px,不再留 36px 图标栏) -->
<!-- 验收修改第4条(2026-11-25,两态生效):≤768px 窄屏侧栏默认收起、展开时以抽屉悬浮覆盖+遮罩,不再挤占聊天区 -->
<!-- 第五轮小修第4条(2026-11-27):演示介绍弹窗与进页探测自 CvPanel 上移至此——「演示模式」标签
     挪去了侧栏标题旁(CvSidebar),弹窗归页面根统一持有,侧栏标签点击经事件打开 -->
<script setup lang="ts">
import BasicLayout from '@/components/common/BasicLayout.vue'
import CvSidebar from './components/CvSidebar.vue'
import CvPanel from './components/CvPanel.vue'
import CvDemoDialog from './components/CvDemoDialog.vue'
import { demoActive, probeBackend } from '@/api/demoStream'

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

// 演示模式(2026-11-25 改版,第五轮小修第4条自 CvPanel 上移):进页探测后端,不在线则弹一次介绍;
// 此后常驻形态=侧栏「会话列表」旁的「演示模式」标签(点击回看介绍)。介绍弹窗同一浏览器只弹一次
// (验收修改第7条)——刷新/切页不再打扰;App.vue 启动已探测,此处再调属幂等(时序对齐挂载即探)
const DEMO_INTRO_SEEN_KEY = 'demo_intro_seen'
const demoIntroVisible = ref(false)
onMounted(async () => {
  await probeBackend()
  if (demoActive.value && !localStorage.getItem(DEMO_INTRO_SEEN_KEY)) {
    localStorage.setItem(DEMO_INTRO_SEEN_KEY, '1')
    demoIntroVisible.value = true
  }
})
const onShowDemoIntro = () => {
  demoIntroVisible.value = true
}
</script>

<template>
  <basic-layout direction="horizontal" style="height: 100vh; background: white">
    <cv-sidebar
      v-model:collapsed="sidebarCollapsed"
      :drawer="isNarrow"
      :class="{ 'is-narrow': isNarrow }"
      @session-open="onSessionOpen"
      @demo-intro="onShowDemoIntro"
    />
    <cv-panel
      :sidebar-collapsed="sidebarCollapsed"
      @toggle-sidebar="sidebarCollapsed = !sidebarCollapsed"
    />
  </basic-layout>
  <!-- 演示模式:介绍弹窗(同一浏览器首次进站自动弹一次,侧栏标签点击回看);示例问题胶囊在输入区上方右侧(CvInputTools) -->
  <cv-demo-dialog v-model="demoIntroVisible" />
  <!-- 窄屏抽屉遮罩:侧栏展开时点按收起;fixed 脱流不占 basic-layout 的 flex 槽(宽屏不渲染) -->
  <div
    v-if="isNarrow && !sidebarCollapsed"
    class="cv-index__mask"
    @click="sidebarCollapsed = true"
  />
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
</style>
