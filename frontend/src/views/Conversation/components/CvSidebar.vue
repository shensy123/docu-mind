<!-- 侧边栏容器:BasicCollapse 包裹(展开 260px / 折叠 0px 完全收起),展开态=标题行+CvMenu(弹性滚动区)+CvSetting(固定底栏) -->
<!-- 复测⑤(批5a):收展按钮挪 CvPanel 标题行,折叠态不再留 36px 图标栏(rail 删除);collapsed 由 CvIndex 持有(v-model) -->
<script setup lang="ts">
import BasicCollapse from '@/components/common/BasicCollapse.vue'
import CvMenu from './CvMenu.vue'
import CvSetting from './CvSetting.vue'

const collapsed = defineModel<boolean>('collapsed', { default: false })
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
      </div>
      <cv-menu class="cv-sidebar__menu" />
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

.cv-sidebar__menu {
  // 显式 grow/basis,避免与 BasicLayout 的 > * 规则冲突导致不撑满
  flex-grow: 1;
  flex-basis: 0;
  min-height: 0;
}
</style>
