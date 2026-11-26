<!-- 聊天区容器(垂直):标题行 + 消息窗口(CvMessages) + 输入工具条(CvInputTools)。流式编排在 useConversationChat,状态在 store/conversation.ts -->
<script setup lang="ts">
import { ChatDotRound, Clock, Download, Expand, Fold, FolderOpened } from '@element-plus/icons-vue'
import BasicLayout from '@/components/common/BasicLayout.vue'
import CvMessages from './CvMessages.vue'
import CvInputTools from './CvInputTools.vue'
import CvDemoDialog from './CvDemoDialog.vue'
import ArchiveDialog from '@/nightlab/ArchiveDialog.vue'
import { DEMO_QUESTIONS, demoActive, probeBackend, reprobeBackend } from '@/api/demoStream'
import { useConversationStore } from '@/store/conversation'
import { useAiModel } from '@/composables/useAiModel'
import { useConversationChat } from '@/composables/useConversationChat'
import { useHoverNone } from '@/composables/useHoverNone'

// 复测⑤(批5a):侧栏收展——按钮在本组件标题行最左,CvSidebar 依 sidebarCollapsed 完全收起
interface Props {
  sidebarCollapsed?: boolean
}
const props = withDefaults(defineProps<Props>(), { sidebarCollapsed: false })
const emit = defineEmits<{ 'toggle-sidebar': [] }>()

const store = useConversationStore()
const { modelList } = useAiModel()
const router = useRouter()
// 移动端做全 A1(2026-11-26):触屏(无悬停能力)下关闭顶栏悬停提示气泡——触屏没有「移开」动作,
// 气泡弹出后盖在抽屉/内容上不消失。文字说明不丢:同步挪到图标 aria-label 供读屏
const isTouchOnly = useHoverNone()

// F4 总结落档(夜循环试点①):入口在标题行;模型展示名用于落档 frontmatter
// (computed 中转 store ref,同下方 messages/title 惯例)
const archiveVisible = ref(false)
const session = computed(() => store.currentSession)
const activeModelKey = computed(() => store.currentModelKey)
// 演示态显示「演示模式（预置内容）」(验收修改第10条):落档文档头的 model 字段经此传入,
// 预置内容不署真实模型名;真实态照旧显示下拉选中模型的展示名
const currentModel = computed(() =>
  demoActive.value
    ? '演示模式（预置内容）'
    : modelList.value.find(item => item.modelKey === activeModelKey.value)?.label ||
      activeModelKey.value
)
// 访客模型 label 形如「供应商名｜模型名」,取前段作 provider;内置模型无供应商;演示态不署供应商
const currentProvider = computed(() => {
  if (demoActive.value) return ''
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
// 复测⑥:新会话标题 fallback 去英文括号(无信息量)
const title = computed(() => store.currentSession.title || '新会话')
// 演示态返回空值让级联选择器显示占位文案「演示模式 · 预置回复」(验收修改第10条);真实态照旧
const modelKey = computed({
  get: () => (demoActive.value ? '' : store.currentModelKey),
  set: (key: string) => store.updateModelKey(key),
})

const deleteChatMessage = (idx: number) => store.deleteMessage(idx)
// 临时对话入口演示态隐藏(验收修改第8条):isTemporary 标记只写不读,入口留着会误导访客;真实场景不动
const onTemporaryChat = () => store.onTemporarySession()
const newSession = () => store.openEmptySession()
// 演示模式示例问题:走正常发送链路(inputText→sendMessage),流式渲染与中断复用现有逻辑;
// 在当前会话直接发送,不另开会话(复验补修E2 撤销验收修改第11条——用户看过效果后定的:
// 各示例各开一会话反而打散上下文;预置会话标题已带「示例：」前缀,无同名会话顾虑)
const askDemoQuestion = (question: string) => {
  if (isStreaming.value) return
  inputText.value = question
  sendMessage()
}

// 七之二(2026-11-26):建议问题胶囊层——当前会话问过的不再显示。判断依据=当前会话用户消息里
// 有同样内容(trim 后精确匹配),不另存状态:发出后消息落库即消失,刷新后消息仍在仍不显示,
// 换会话/开新会话全部重现;预置会话自带的问题同样被滤掉。将来的 AI 推荐追问沿用同一条规则
const askedSet = computed(() => {
  const set = new Set<string>()
  for (const message of messages.value) {
    if (message.role === 'user' && message.content) set.add(message.content.trim())
  }
  return set
})
const suggestQuestions = computed(() =>
  DEMO_QUESTIONS.map(item => item.question).filter(question => !askedSet.value.has(question))
)
// 胶囊列展开/收起(第三轮小修第5条状态提升):收展小胶囊挪到 CvInputTools 浮层控制行、
// 与「回到底部」同排,状态收拢到本组件统一持有;初值沿用原口径——窄屏(≤768)默认收起、宽屏默认展开,
// 只在初始化时按断点定,之后完全尊重手动切换
const NARROW_QUERY = '(max-width: 768px)'
const suggestExpanded = ref(
  typeof window !== 'undefined' && window.matchMedia
    ? !window.matchMedia(NARROW_QUERY).matches
    : true
)
// 回底按钮可见性:CvMessages 上报「用户上滚了」,控制行经 showBack 传入(第5条)
const messagesScrolledUp = ref(false)
const messagesRef = useTemplateRef<{ backToBottom: () => void; stickToBottom: () => void }>(
  'messagesRef'
)
const onBackToBottom = () => {
  messagesRef.value?.backToBottom()
}
// 防遮挡(七之二,第三轮小修第7条改位):聊天区有消息且胶囊层收起时,留 48px 防收起态小胶囊行
// 盖住最后一条消息——留位已从滚动容器外挪进滚动内容(最后一条消息下方);展开态临时盖在消息上不留位;
// 层不存在(问题问完)也不留
const needReserve = computed(
  () => messages.value.length > 0 && !suggestExpanded.value && suggestQuestions.value.length > 0
)
// 第7条配套:贴底状态下收起,留位入内容后要再贴一次底——否则视口停在原处,最后一条消息
// 仍贴着输入区上沿、照旧被小胶囊行压住;等布局更新完(下一帧)再即时贴底,上滚浏览时不插手
watch(needReserve, async (reserved, before) => {
  if (!reserved || before || messagesScrolledUp.value) return
  await nextTick()
  requestAnimationFrame(() => messagesRef.value?.stickToBottom())
})

// 演示模式(2026-11-25 改版):进页探测后端,不在线则弹一次介绍;此后常驻形态=标题旁「演示模式」
// 标签(点击回看介绍)。介绍弹窗同一浏览器只弹一次(验收修改第7条)——刷新/切页不再打扰,
// 后续靠常驻标签自行打开;演示数据记忆键与真实数据隔离(demo_ 前缀)
const DEMO_INTRO_SEEN_KEY = 'demo_intro_seen'
const demoIntroVisible = ref(false)
onMounted(async () => {
  await probeBackend()
  if (demoActive.value && !localStorage.getItem(DEMO_INTRO_SEEN_KEY)) {
    localStorage.setItem(DEMO_INTRO_SEEN_KEY, '1')
    demoIntroVisible.value = true
  }
})

// 重新检测后端(验收修改第16条):演示标记此前只进不出(唯一退出=整页刷新)——
// 后端恢复后可点此重探,在线则提示后自动刷新切回真实对话;仍不在线保持演示态
const reprobing = ref(false)
const onReprobe = async () => {
  if (reprobing.value) return
  // 输出中拦下(复验补修E5①):探测成功即整页刷新,在途回复会被打断;E3 后探测已不翻转演示标记,
  // 失败路径虽无数据副作用,仍统一等输出结束再检测(与示例按钮置灰、回车拦截同一口径)
  if (isStreaming.value) {
    ElMessage.info('当前回复还在输出，结束后再重新检测')
    return
  }
  reprobing.value = true
  try {
    const restored = await reprobeBackend()
    if (restored) {
      ElMessage.success('已检测到后端服务，正在刷新页面…')
      setTimeout(() => window.location.reload(), 800)
    } else {
      ElMessage.info('仍未检测到后端服务，继续演示模式')
    }
  } finally {
    reprobing.value = false
  }
}
</script>

<template>
  <basic-layout direction="vertical" class="cv-panel">
    <header class="cv-panel__header">
      <!-- 复测⑤:侧栏收展按钮(标题最左,二态图标);展开=Fold 收起 / 收起=Expand 展开 -->
      <!-- A1:触屏下禁用悬停气泡(isTouchOnly),说明文字挪 aria-label;A2:触屏下点击区放大到 44×44(样式) -->
      <el-tooltip
        :content="props.sidebarCollapsed ? '展开会话列表' : '收起会话列表'"
        :disabled="isTouchOnly"
      >
        <el-icon
          class="cv-panel__action"
          :aria-label="props.sidebarCollapsed ? '展开会话列表' : '收起会话列表'"
          @click="emit('toggle-sidebar')"
        >
          <Fold v-if="!props.sidebarCollapsed" />
          <Expand v-else />
        </el-icon>
      </el-tooltip>
      <h1 class="cv-panel__title">{{ title }}</h1>
      <!-- 演示模式常驻标识:标题旁小标签(点击回看介绍弹窗)+「重新检测后端」(后端恢复的手动退出口) -->
      <el-tag
        v-if="demoActive"
        class="cv-panel__demo-tag"
        type="warning"
        effect="plain"
        size="small"
        @click="demoIntroVisible = true"
      >
        演示模式
      </el-tag>
      <el-tag
        v-if="demoActive"
        class="cv-panel__demo-tag"
        type="info"
        effect="plain"
        size="small"
        @click="onReprobe"
      >
        {{ reprobing ? '检测中…' : '重新检测后端' }}
      </el-tag>
      <div class="cv-panel__actions">
        <el-tooltip content="总结落档" :disabled="isTouchOnly">
          <el-icon
            class="cv-panel__action"
            :class="{ 'is-disabled': !messages.length }"
            aria-label="总结落档"
            @click="messages.length && (archiveVisible = true)"
          >
            <Download />
          </el-icon>
        </el-tooltip>
        <el-tooltip content="文件管理" :disabled="isTouchOnly">
          <el-icon class="cv-panel__action" aria-label="文件管理" @click="router.push('/files')"
            ><FolderOpened
          /></el-icon>
        </el-tooltip>
        <!-- 临时对话:演示态隐藏(验收修改第8条,isTemporary 只写不读入口无意义);真实场景保留 -->
        <el-tooltip v-if="!demoActive" content="临时对话" :disabled="isTouchOnly">
          <el-icon class="cv-panel__action" aria-label="临时对话" @click="onTemporaryChat"
            ><Clock
          /></el-icon>
        </el-tooltip>
        <el-tooltip content="开启新对话" :disabled="isTouchOnly">
          <el-icon class="cv-panel__action" aria-label="开启新对话" @click="newSession"
            ><ChatDotRound
          /></el-icon>
        </el-tooltip>
      </div>
    </header>
    <!-- 第7条:needReserve=胶囊层收起+有消息时,滚动内容尾部(最后一条消息下方)留 48px 防小胶囊行遮挡 -->
    <cv-messages
      ref="messagesRef"
      class="cv-panel__messages"
      :messages="messages"
      :is-streaming="isStreaming"
      :stream-text="streamText"
      :stream-reasoning="streamReasoning"
      :error-msg="errorMsg"
      :bottom-reserve="needReserve"
      @retry="retryMessage"
      @delete-message="deleteChatMessage"
      @scrolled-up-change="messagesScrolledUp = $event"
    />
    <cv-input-tools
      v-model:input-text="inputText"
      v-model:model-key="modelKey"
      :is-streaming="isStreaming"
      :model-list="modelList"
      :suggest-questions="suggestQuestions"
      :expanded="suggestExpanded"
      :show-back="messagesScrolledUp"
      @send="sendMessage"
      @stop-streaming="stopStreaming"
      @ask="askDemoQuestion"
      @back="onBackToBottom"
      @toggle-expand="suggestExpanded = !suggestExpanded"
    />
    <!-- F4 总结落档(夜循环试点①):入口图标在标题行 -->
    <archive-dialog
      v-model:model-value="archiveVisible"
      :session="session"
      :model-key="activeModelKey"
      :model-label="currentModel"
      :provider-label="currentProvider"
    />
    <!-- 演示模式:介绍弹窗(同一浏览器首次进站自动弹一次,标签点击回看);示例问题胶囊在输入区上方右侧(CvInputTools) -->
    <cv-demo-dialog v-model="demoIntroVisible" />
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

  &__demo-tag {
    flex-shrink: 0;
    margin-left: 4px;
    cursor: pointer;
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

  // 手机窄屏(验收修改第4条,两态生效):标题可收缩省略,防一字一行;动作区收距
  @media (width <= 768px) {
    &__header {
      padding: 10px 12px;
    }

    &__title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      font-size: 17px;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    &__demo-tag {
      margin-left: 2px;
    }

    &__actions {
      gap: 8px;
    }
  }

  // 触屏点击区(移动端做全 A2,2026-11-26,仅触屏):图标可点区域放大到 ≥44×44(iOS HIG 触达标准),
  // 图标本身仍 18px 不变;电脑端鼠标精准,保持原尺寸不占空间
  @media (hover: none) {
    &__action {
      min-width: 44px;
      min-height: 44px;
      align-items: center;
      justify-content: center;
    }
  }
}
</style>
