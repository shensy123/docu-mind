<!-- 聊天区容器(垂直):标题行 + 消息窗口(CvMessages) + 输入工具条(CvInputTools)。流式编排在 useConversationChat,状态在 store/conversation.ts -->
<script setup lang="ts">
import { Plus, Clock, DocumentChecked, FolderOpened } from '@element-plus/icons-vue'
import BasicLayout from '@/components/common/BasicLayout.vue'
import CvMessages from './CvMessages.vue'
import CvInputTools from './CvInputTools.vue'
import ArchiveDialog from '@/nightlab/ArchiveDialog.vue'
import { useConversationStore } from '@/store/conversation'
import { useAiModel } from '@/composables/useAiModel'
import { useConversationChat } from '@/composables/useConversationChat'

const store = useConversationStore()
const { modelList } = useAiModel()
const router = useRouter()

// F4 总结落档(夜循环试点①):入口在标题行;模型展示名用于落档 frontmatter
// (computed 中转 store ref,同下方 messages/title 惯例)
const archiveVisible = ref(false)
const session = computed(() => store.currentSession)
const activeModelKey = computed(() => store.currentModelKey)
const currentModel = computed(
  () =>
    modelList.value.find(item => item.modelKey === activeModelKey.value)?.label ||
    activeModelKey.value
)
// 访客模型 label 形如「供应商名｜模型名」,取前段作 provider;内置模型无供应商
const currentProvider = computed(() => {
  const item = modelList.value.find(i => i.modelKey === activeModelKey.value)
  return item?.label.includes('｜') ? item.label.split('｜')[0] : ''
})

const {
  inputText,
  isStreaming,
  streamText,
  streamReasoning,
  errorMsg,
  sendMessage,
  stopStreaming,
  retryMessage,
} = useConversationChat(store)

const messages = computed(() => store.currentSession.messages || [])
const title = computed(() => store.currentSession.title || '新会话（New Chat Session）')
// 问候语只在内置出厂模型上定义;访客自配模型无 greeting,回落空串(消息窗口按空处理)
const greeting = computed(
  () => modelList.value.find(item => item.modelKey === store.currentModelKey)?.greeting || ''
)
const modelKey = computed({
  get: () => store.currentModelKey,
  set: (key: string) => store.updateModelKey(key),
})

const deleteChatMessage = (idx: number) => store.deleteMessage(idx)
const onTemporaryChat = () => store.onTemporarySession()
const newSession = () => store.openEmptySession()
</script>

<template>
  <basic-layout direction="vertical" class="cv-panel">
    <header class="cv-panel__header">
      <h1 class="cv-panel__title">{{ title }}</h1>
      <div class="cv-panel__actions">
        <el-tooltip content="总结落档">
          <el-icon
            class="cv-panel__action"
            :class="{ 'is-disabled': !messages.length }"
            @click="messages.length && (archiveVisible = true)"
          >
            <DocumentChecked />
          </el-icon>
        </el-tooltip>
        <el-tooltip content="文件管理">
          <el-icon class="cv-panel__action" @click="router.push('/files')"
            ><FolderOpened
          /></el-icon>
        </el-tooltip>
        <el-tooltip content="临时对话">
          <el-icon class="cv-panel__action" @click="onTemporaryChat"><Clock /></el-icon>
        </el-tooltip>
        <el-tooltip content="开启新对话">
          <el-icon class="cv-panel__action" @click="newSession"><Plus /></el-icon>
        </el-tooltip>
      </div>
    </header>
    <cv-messages
      :messages="messages"
      :greeting="greeting"
      :is-streaming="isStreaming"
      :stream-text="streamText"
      :stream-reasoning="streamReasoning"
      :error-msg="errorMsg"
      @retry="retryMessage"
      @delete-message="deleteChatMessage"
    />
    <cv-input-tools
      v-model:input-text="inputText"
      v-model:model-key="modelKey"
      :is-streaming="isStreaming"
      :model-list="modelList"
      @send="sendMessage"
      @stop-streaming="stopStreaming"
    />
    <!-- F4 总结落档(夜循环试点①):入口图标在标题行 -->
    <archive-dialog
      v-model:model-value="archiveVisible"
      :session="session"
      :model-key="activeModelKey"
      :model-label="currentModel"
      :provider-label="currentProvider"
    />
  </basic-layout>
</template>

<style scoped lang="scss">
.cv-panel {
  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  &__title {
    margin: 0;
    font-size: 20px;
    color: var(--el-text-color-primary);
  }

  &__actions {
    display: flex;
    gap: 12px;
  }

  &__action {
    font-size: 18px;
    color: var(--el-text-color-regular);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
    }
  }
}
</style>
