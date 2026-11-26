<!-- 侧边栏容器:BasicCollapse 包裹(展开 260px / 折叠 0px 完全收起),展开态=标题行+CvMenu(弹性滚动区)+CvSetting(固定底栏) -->
<!-- 复测⑤(批5a):收展按钮挪 CvPanel 标题行,折叠态不再留 36px 图标栏(rail 删除);collapsed 由 CvIndex 持有(v-model) -->
<!-- 移动端做全 A4(2026-11-26):抽屉形态(drawer)标题行右侧加关闭按钮——用户不必非点遮罩收抽屉 -->
<script setup lang="ts">
import { Close } from '@element-plus/icons-vue'
import BasicCollapse from '@/components/common/BasicCollapse.vue'
import CvMenu from './CvMenu.vue'
import CvSetting from './CvSetting.vue'

const collapsed = defineModel<boolean>('collapsed', { default: false })

interface Props {
  // 抽屉形态(窄屏):显示标题行关闭按钮;宽屏侧栏不显示
  drawer?: boolean
}
const props = withDefaults(defineProps<Props>(), { drawer: false })
// A3:会话选中事件自 CvMenu 上报,CvIndex 依窄屏态收抽屉
const emit = defineEmits<{ 'session-open': [] }>()
</script>

<template>
  <!-- width 必须带单位:无单位非零字符串是非法 CSS 值,展开时浏览器会拒绝赋值、保留上次的 0,导致收起后展不开 -->
  <basic-collapse
    v-model:collapsed="collapsed"
    width="260px"
    collapsed-width="0px"
    side="left"
    class="cv-sidebar shadow"
  >
    <!-- 外缘切换图标弃用(收展在 CvPanel 标题行):插槽置空并隐藏其容器 -->
    <template #icon><span /></template>
    <div class="cv-sidebar__inner">
      <div class="cv-sidebar__header">
        <span class="cv-sidebar__title">会话列表</span>
        <!-- A4:仅抽屉形态显示;点击区 ≥44×44 与 CvPanel 触屏动作图标同口径 -->
        <button
          v-if="props.drawer"
          class="cv-sidebar__close"
          aria-label="收起会话列表"
          @click="collapsed = true"
        >
          <el-icon><Close /></el-icon>
        </button>
      </div>
      <cv-menu class="cv-sidebar__menu" @session-open="emit('session-open')" />
      <cv-setting />
    </div>
  </basic-collapse>
</template>

<style scoped lang="scss">
// 外缘切换图标已弃用,隐藏其容器(避免残留占位与不可见点击区)
.cv-sidebar :deep(.basic-collapse__icon) {
  display: none;
}

// 完全收起(0px)后阴影会留一条纵向影线,折叠态去阴影
.cv-sidebar.is-collapsed {
  box-shadow: none;
}

.cv-sidebar__inner {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px;
}

.cv-sidebar__header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 8px;
}

.cv-sidebar__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

// A4:抽屉关闭按钮——原生 button 保证键盘可达;右对齐(margin-left:auto),点击区 44×44
.cv-sidebar__close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin-left: auto;
  padding: 0;
  font-size: 18px;
  color: var(--el-text-color-regular);
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 6px;

  &:hover {
    color: var(--el-color-primary);
    background: var(--el-fill-color-light);
  }
}

.cv-sidebar__menu {
  // 显式 grow/basis,避免与 BasicLayout 的 > * 规则冲突导致不撑满
  flex-grow: 1;
  flex-basis: 0;
  min-height: 0;
}
</style>
