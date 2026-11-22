<!-- 会话详情对话框(六件套⑥):标题(可发起重命名)/创建时间/最后活跃/消息统计/占用大小 -->
<script setup lang="ts">
// 会话详情(六件套⑥):由 CvMenu 三点菜单唤起,sessionId 变化即时重取完整 SessionItem
import { EditPen } from '@element-plus/icons-vue'
import type { BasicSession, SessionItem } from '@/types/chat'
import { useSession } from '@/composables/useChatSession'

const props = defineProps<{ sessionId: string | null }>()
const visible = defineModel<boolean>({ default: false })
const emit = defineEmits<{ rename: [session: BasicSession] }>()

const { getSession } = useSession()
const detail = ref<SessionItem | null>(null)

// sessionId 变化或对话框每次打开即重取(getSession 每次从 localStorage 解析出新副本非响应式,
// 同一会话被重命名后 id 不变,仅盯 id 会导致详情停留在旧快照)
watch(
  [() => props.sessionId, visible],
  ([id, vis]) => {
    if (vis) detail.value = id ? getSession(id) : null
  },
  { immediate: true }
)

const pad = (n: number) => String(n).padStart(2, '0')
const formatFull = (time?: Date) => {
  if (!time) return '—'
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 创建时间:新会话有 createdAt;旧数据回退首条消息时间,再无则 —
const createdTime = computed(() => detail.value?.createdAt || detail.value?.messages?.[0]?.time)

const messageCount = computed(() => detail.value?.messages?.length ?? 0)
const imageMessageCount = computed(
  () => detail.value?.messages?.filter(message => message.images?.length).length ?? 0
)

// 占用大小:整会话 JSON 的 UTF-8 真实字节数(图片 dataUrl 如实计入)
const sizeText = computed(() => {
  if (!detail.value) return '—'
  const bytes = new TextEncoder().encode(JSON.stringify(detail.value)).length
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${bytes} B`
})

const onRename = () => {
  if (detail.value) emit('rename', detail.value)
}
</script>

<template>
  <el-dialog v-model="visible" title="会话详情" width="380px" append-to-body>
    <div v-if="detail" class="cv-detail">
      <div class="cv-detail__row cv-detail__row--title">
        <span class="cv-detail__label">标题</span>
        <span class="cv-detail__value cv-detail__value--title">{{ detail.title }}</span>
        <el-icon class="cv-detail__edit" title="重命名" @click="onRename"><EditPen /></el-icon>
      </div>
      <div class="cv-detail__row">
        <span class="cv-detail__label">创建时间</span>
        <span class="cv-detail__value">{{ formatFull(createdTime) }}</span>
      </div>
      <div class="cv-detail__row">
        <span class="cv-detail__label">最后活跃</span>
        <span class="cv-detail__value">{{ formatFull(detail.updatedTime) }}</span>
      </div>
      <div class="cv-detail__row">
        <span class="cv-detail__label">消息数</span>
        <span class="cv-detail__value"
          >{{ messageCount }} 条（含图片消息 {{ imageMessageCount }} 条）</span
        >
      </div>
      <div class="cv-detail__row">
        <span class="cv-detail__label">占用大小</span>
        <span class="cv-detail__value">{{ sizeText }}</span>
      </div>
    </div>
  </el-dialog>
</template>

<style scoped lang="scss">
.cv-detail {
  &__row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 0;
    border-bottom: 1px dashed var(--el-border-color-lighter);

    &:last-child {
      border-bottom: none;
    }

    &--title {
      .cv-detail__value {
        font-weight: 600;
        color: var(--el-text-color-primary);
      }
    }
  }

  &__label {
    flex-shrink: 0;
    width: 64px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__value {
    flex-grow: 1;
    min-width: 0;
    font-size: 13px;
    color: var(--el-text-color-regular);
    word-break: break-all;

    &--title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  &__edit {
    flex-shrink: 0;
    color: var(--el-text-color-secondary);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
    }
  }
}
</style>
