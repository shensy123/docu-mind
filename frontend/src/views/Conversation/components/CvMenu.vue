<!-- 会话菜单:搜索+时间分组+折叠+三点菜单+详情入口(会话列表六件套,批5b-1)。状态读写 store/conversation.ts,折叠记忆 localStorage(cv_list_collapsed) -->
<script setup lang="ts">
import { CaretRight, MoreFilled, Search, Top } from '@element-plus/icons-vue'
import { ElMessageBox } from 'element-plus' // ElMessageBox 不在 auto-import 生效集(见 ChatList.vue 同款显式引入)
import 'element-plus/es/components/message-box/style/css' // 显式引入绕过 unplugin 解析,须手动补按需样式,否则弹窗 overlay 定位 CSS 缺失、弹窗渲染在页面底部
import type { BasicSession } from '@/types/chat'
import BasicLayout from '@/components/common/BasicLayout.vue'
import BasicScrollContainer from '@/components/common/BasicScrollContainer.vue'
import { useConversationStore } from '@/store/conversation'
import CvSessionDetail from './CvSessionDetail.vue'

const store = useConversationStore()

// 移动端做全 A3(2026-11-26):点选会话后通知外层——窄屏抽屉形态由 CvIndex 收起抽屉;宽屏侧栏消费方忽略即可
const emit = defineEmits<{ 'session-open': [] }>()

// ---- ④ 搜索:仅按标题模糊匹配(大小写不敏感);消息全文搜索明确不做 ----
const searchQuery = ref('')
const filteredList = computed(() => {
  const keyword = searchQuery.value.trim().toLowerCase()
  if (!keyword) return store.sessionList
  return store.sessionList.filter(session => session.title.toLowerCase().includes(keyword))
})

// ---- ② 时间分组:置顶/今天/昨天/7天内/30天内/更早按月(YYYY年M月);组内按活跃时间倒序 ----
interface SessionGroup {
  key: string
  label: string
  order: number
  sessions: BasicSession[]
}

const DAY_MS = 86_400_000
const timeOf = (session: BasicSession) =>
  session.updatedTime ? new Date(session.updatedTime).getTime() : 0

const sessionGroups = computed<SessionGroup[]>(() => {
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const yesterdayStart = todayStart - DAY_MS
  const weekStart = todayStart - 7 * DAY_MS
  const month30Start = todayStart - 30 * DAY_MS

  const buckets = new Map<string, SessionGroup>()
  const bucket = (key: string, label: string, order: number) => {
    let group = buckets.get(key)
    if (!group) {
      group = { key, label, order, sessions: [] }
      buckets.set(key, group)
    }
    return group
  }

  for (const session of filteredList.value) {
    if (session.pinned) {
      bucket('pinned', '置顶', 0).sessions.push(session)
      continue
    }
    const time = timeOf(session)
    if (time >= todayStart) bucket('today', '今天', 1).sessions.push(session)
    else if (time >= yesterdayStart) bucket('yesterday', '昨天', 2).sessions.push(session)
    else if (time >= weekStart) bucket('week', '7天内', 3).sessions.push(session)
    else if (time >= month30Start) bucket('month30', '30天内', 4).sessions.push(session)
    else {
      const date = session.updatedTime ? new Date(session.updatedTime) : null
      // 无时间戳的旧数据并入「更早」兜底组,不硬造月份
      const key = date ? `m:${date.getFullYear()}-${date.getMonth() + 1}` : 'm:unknown'
      const label = date ? `${date.getFullYear()}年${date.getMonth() + 1}月` : '更早'
      bucket(key, label, 5).sessions.push(session)
    }
  }

  return [...buckets.values()]
    .map(group => {
      group.sessions.sort((a, b) => timeOf(b) - timeOf(a))
      return group
    })
    .sort(
      (a, b) =>
        a.order - b.order ||
        Math.max(...b.sessions.map(timeOf), 0) - Math.max(...a.sessions.map(timeOf), 0)
    )
})

// ---- ③ 折叠:置顶/今天/昨天默认展开,其余默认折叠;用户切换记 localStorage;当前会话所在组强制展开 ----
const COLLAPSED_STORAGE_KEY = 'cv_list_collapsed'
const DEFAULT_EXPANDED_KEYS = new Set(['pinned', 'today', 'yesterday'])

const loadCollapseOverrides = (): Record<string, boolean> => {
  try {
    const raw = localStorage.getItem(COLLAPSED_STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, boolean>
      }
    }
  } catch {
    // 存储损坏走默认值
  }
  return {}
}

const collapseOverrides = ref<Record<string, boolean>>(loadCollapseOverrides())

const isGroupHidden = (group: SessionGroup) => {
  if (group.sessions.some(session => session.id === store.currentSession.id)) return false
  return collapseOverrides.value[group.key] ?? !DEFAULT_EXPANDED_KEYS.has(group.key)
}

const toggleGroup = (group: SessionGroup) => {
  collapseOverrides.value[group.key] = !isGroupHidden(group)
  localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapseOverrides.value))
}

// ---- 补:列表项时间戳简化——今天 HH:MM/昨天显「昨天」/更早 M月D日 ----
const pad = (n: number) => String(n).padStart(2, '0')
const formatItemTime = (time?: Date) => {
  if (!time) return ''
  const date = new Date(time)
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const timestamp = date.getTime()
  if (timestamp >= todayStart) return `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (timestamp >= todayStart - DAY_MS) return '昨天'
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

// ---- ⑤ 三点菜单:重命名/置顶切换/查看详情/删除(删除仍走确认框) ----
// A3:点选(含重复点当前会话)都上报——抽屉形态下用户点会话的意图就是回去看内容
const openSession = (id: string) => {
  store.openSession(id)
  emit('session-open')
}

const editSessionName = (session: BasicSession) => {
  ElMessageBox.prompt('请输入会话名称', '编辑会话', { inputValue: session.title })
    .then(({ value }) => {
      if (value) store.updateSessionName(session.id, value)
    })
    .catch(() => {})
}

const removeSession = (id: string) => {
  ElMessageBox.confirm('确定要删除该会话吗?', '删除会话', { type: 'warning' })
    .then(() => store.deleteSession(id))
    .catch(() => {})
}

type MenuCommand = 'rename' | 'pin' | 'detail' | 'delete'
const onMenuCommand = (command: MenuCommand, session: BasicSession) => {
  if (command === 'rename') editSessionName(session)
  else if (command === 'pin') store.togglePinned(session.id)
  else if (command === 'detail') openDetail(session.id)
  else removeSession(session.id)
}

// ---- ⑥ 详情对话框 ----
const detailVisible = ref(false)
const detailSessionId = ref<string | null>(null)
const openDetail = (id: string) => {
  detailSessionId.value = id
  detailVisible.value = true
}

// 详情内发起重命名:关详情再弹 prompt,避免两层弹窗叠放
const onDetailRename = (session: BasicSession) => {
  detailVisible.value = false
  editSessionName(session)
}
</script>

<template>
  <basic-layout direction="vertical">
    <!-- ④ 搜索框:仅标题匹配,空态单独提示 -->
    <el-input
      v-model="searchQuery"
      class="cv-menu__search"
      size="small"
      placeholder="搜索会话标题"
      clearable
    >
      <template #prefix
        ><el-icon><Search /></el-icon
      ></template>
    </el-input>

    <basic-scroll-container class="cv-menu__list">
      <!-- 空态:列表本身为空 vs 搜索无结果分开提示 -->
      <div v-if="store.sessionList.length === 0" class="cv-menu__empty">暂无会话内容</div>
      <div v-else-if="filteredList.length === 0" class="cv-menu__empty">
        未找到标题含「{{ searchQuery.trim() }}」的会话
      </div>

      <template v-for="group in sessionGroups" :key="group.key">
        <!-- ②③ 组头:组名+计数徽章,整行可点折叠/展开,箭头旋转指示 -->
        <div class="cv-menu__group-header" @click="toggleGroup(group)">
          <el-icon class="cv-menu__group-arrow" :class="{ 'is-collapsed': isGroupHidden(group) }">
            <CaretRight />
          </el-icon>
          <span class="cv-menu__group-label">{{ group.label }}</span>
          <span class="cv-menu__group-count">{{ group.sessions.length }}</span>
        </div>

        <!-- v-show 而非 v-if:折叠切换保留 DOM,当前会话所在组由 isGroupHidden 强制可见 -->
        <div v-show="!isGroupHidden(group)" class="cv-menu__group-body">
          <div
            v-for="session in group.sessions"
            :key="session.id"
            class="cv-menu__item"
            :class="{ 'is-active': session.id === store.currentSession.id }"
            @click="openSession(session.id)"
          >
            <div class="cv-menu__item-main">
              <span class="cv-menu__item-title">
                <el-icon v-if="session.pinned" class="cv-menu__item-pin" title="已置顶">
                  <Top />
                </el-icon>
                {{ session.title }}
              </span>
              <span class="cv-menu__item-time">{{ formatItemTime(session.updatedTime) }}</span>
            </div>
            <!-- ⑤ 三点菜单:hover 显示(当前项常驻),替换原常驻编辑/删除双图标;外层 span 拦冒泡防误开会话(el-dropdown 根挂 .stop 不可靠) -->
            <span class="cv-menu__item-ops" @click.stop>
              <el-dropdown
                trigger="click"
                @command="(command: MenuCommand) => onMenuCommand(command, session)"
              >
                <el-icon class="cv-menu__item-more"><MoreFilled /></el-icon>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="rename">重命名</el-dropdown-item>
                    <el-dropdown-item command="pin">
                      {{ session.pinned ? '取消置顶' : '置顶' }}
                    </el-dropdown-item>
                    <el-dropdown-item command="detail">查看详情</el-dropdown-item>
                    <el-dropdown-item command="delete" divided>删除</el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </span>
          </div>
        </div>
      </template>
    </basic-scroll-container>

    <!-- ⑥ 详情对话框 -->
    <cv-session-detail
      v-model="detailVisible"
      :session-id="detailSessionId"
      @rename="onDetailRename"
    />
  </basic-layout>
</template>

<style scoped lang="scss">
.cv-menu {
  &__search {
    flex-shrink: 0;
    margin-bottom: 8px;
  }

  &__empty {
    padding: 24px 0;
    font-size: 14px;
    color: var(--el-text-color-secondary);
    text-align: center;
  }

  &__group-header {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 8px 4px 4px;
    cursor: pointer;
    user-select: none;

    &:hover .cv-menu__group-label {
      color: var(--el-text-color-primary);
    }
  }

  &__group-arrow {
    flex-shrink: 0;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    transition: transform 0.2s;

    // 展开态箭头右旋 90°,折叠态回正
    &:not(.is-collapsed) {
      transform: rotate(90deg);
    }
  }

  &__group-label {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-text-color-secondary);
  }

  &__group-count {
    font-size: 11px;
    line-height: 16px;
    padding: 0 6px;
    color: var(--el-text-color-placeholder);
    background: var(--el-fill-color);
    border-radius: 8px;
  }

  &__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 4px;
    padding: 10px 12px;
    border-radius: 6px;
    cursor: pointer;

    &:hover {
      background: var(--el-fill-color-light);
    }

    &.is-active {
      background: var(--el-color-primary-light-8);
    }

    &-main {
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }

    &-title {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 14px;
      color: var(--el-text-color-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    &-pin {
      flex-shrink: 0;
      font-size: 12px;
      color: var(--el-color-primary);
    }

    &-time {
      margin-top: 4px;
      font-size: 12px;
      color: var(--el-text-color-secondary);
    }

    &-ops {
      // ⑤ 平时隐藏省噪,hover/当前项常驻显示
      display: flex;
      align-items: center;
      flex-shrink: 0;
      opacity: 0;
      transition: opacity 0.15s;
      outline: none;
    }
  }

  &__item:hover &__item-ops,
  &__item.is-active &__item-ops {
    opacity: 1;
  }

  &__item-more {
    color: var(--el-text-color-secondary);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
    }
  }
}

// 触屏豁免(移动端做全 A5,2026-11-26,仅触屏):三点菜单常显——iOS 对「悬停引起内容变化」的
// 目标会把第一次点按当作悬停消耗掉(点会话项第一下没反应的推测成因);触屏无悬停动作,
// 依赖悬停显隐的控件一律豁免。touch-action: manipulation 关双击缩放手势,点按立即派发 click
// (cursor: pointer 两态早已存在于 .cv-menu__item,无需补)
@media (hover: none) {
  .cv-menu__item {
    touch-action: manipulation;
  }

  .cv-menu__item-ops {
    opacity: 1;
    transition: none;
  }
}
</style>
