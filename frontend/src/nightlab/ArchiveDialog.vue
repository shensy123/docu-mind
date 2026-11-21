<!-- F4 聊天总结落档对话框(夜循环试点①):AI 流式总结当前会话→可编辑→落档 ARCHIVE_DIR(自动脱敏) -->
<script setup lang="ts">
// 头注副本:dm/require-file-header 只认 script 内注释(HTML 注释不计),新增文件不入豁免清单
// F4 聊天总结落档:AI 流式总结当前会话→可编辑→落档 ARCHIVE_DIR(自动脱敏)
import { Promotion } from '@element-plus/icons-vue'
import type { SessionItem } from '@/types/chat'
import type { ChatMessage } from '@/types/chat'
import { chatQwenStream } from '@/api/chat'
import { resolveModelRouting } from '@/composables/useAiModel'
import { useProviderStore } from '@/store/provider'
import { buildArchiveDocument } from '@/nightlab/sanitize'
import { saveArchiveFile } from '@/nightlab/api'
import { toValue } from 'vue'

// 会话与模型由 CvPanel 传入(入口在标题行);对话框自治总结→编辑→落档全流程
const props = defineProps<{
  session: SessionItem
  modelKey: string
  modelLabel: string
  providerLabel?: string
}>()

const visible = defineModel<boolean>('modelValue', { default: false })

const providerStore = useProviderStore()
const title = ref('')
const summary = ref('')
const generating = ref(false)
const saving = ref(false)
const savedPath = ref('')
let abortController: AbortController | null = null

// 重置态在打开时执行(watch visible 而非 onMounted——组件常驻 CvPanel)
watch(visible, open => {
  if (!open) return
  title.value = props.session.title || '未命名会话'
  summary.value = ''
  savedPath.value = ''
})

// 总结提示词:结构化 markdown;密钥不复述(前端+bff 双端脱敏兜底,见 sanitize)
const SUMMARY_SYSTEM: ChatMessage = {
  role: 'assistant',
  content:
    '你是对话总结助手。把用户提供的对话总结为一篇 markdown 文档,结构固定为「## 概要」(2-3 句)「## 要点」(bullet 列表,按话题归组)「## 待办与结论」(如无可写「无」)。只输出文档正文,不要 frontmatter、不要寒暄。绝不复述对话中可能出现的任何密钥、token、密码。',
}

const flattenDialogue = (messages: ChatMessage[]): string =>
  messages
    .filter(m => !m.error)
    .map(m => `${m.role === 'user' ? '用户' : 'AI'}: ${m.content || '[图片]'}`)
    .join('\n\n')

const generate = async () => {
  if (generating.value || !props.session.messages?.length) return
  generating.value = true
  summary.value = ''
  abortController = new AbortController()
  // toValue 解 store 上的 providers ref;passthrough 依 main 版签名收窄为 undefined
  const routing = resolveModelRouting(props.modelKey, toValue(providerStore.providers))
  try {
    await chatQwenStream(
      [SUMMARY_SYSTEM, { role: 'user', content: flattenDialogue(props.session.messages) }],
      {
        onToken: token => {
          summary.value += token
        },
        onComplete: () => {},
        onError: error => {
          ElMessage.error(`总结生成失败: ${error}`)
        },
      },
      routing.modelKey,
      abortController.signal,
      routing.passthrough ?? undefined
    )
  } finally {
    generating.value = false
  }
}

const save = async () => {
  if (saving.value || !summary.value.trim() || !title.value.trim()) return
  saving.value = true
  try {
    const content = buildArchiveDocument(
      {
        title: title.value.trim(),
        model: props.modelLabel,
        ...(props.providerLabel ? { provider: props.providerLabel } : {}), // exactOptional:空值不传键
      },
      summary.value
    )
    const { path } = await saveArchiveFile(title.value.trim(), content)
    savedPath.value = path
    ElMessage.success(`已落档: ${path}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '落档失败')
  } finally {
    saving.value = false
  }
}

onScopeDispose(() => abortController?.abort())
</script>

<template>
  <el-dialog v-model="visible" title="总结落档" width="640px" destroy-on-close>
    <el-form label-width="72px">
      <el-form-item label="主题">
        <el-input v-model="title" placeholder="落档文件名主题(YYYY-MM-DD-主题.md)" />
      </el-form-item>
      <el-form-item label="总结">
        <div class="archive-dialog__summary-wrap">
          <el-input
            v-model="summary"
            type="textarea"
            :rows="12"
            :placeholder="generating ? '生成中…' : '点击下方「AI 生成总结」,生成后可自由编辑再落档'"
            :readonly="generating"
          />
          <div v-if="generating" class="archive-dialog__generating">
            AI 总结生成中,完成后可编辑…
          </div>
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <span v-if="savedPath" class="archive-dialog__saved">已保存:{{ savedPath }}</span>
      <el-button
        type="primary"
        plain
        :icon="Promotion"
        :loading="generating"
        :disabled="!session.messages?.length"
        @click="generate"
      >
        {{ summary ? '重新生成' : 'AI 生成总结' }}
      </el-button>
      <el-button
        type="primary"
        :loading="saving"
        :disabled="!summary.trim() || !title.trim()"
        @click="save"
      >
        落档
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.archive-dialog {
  &__summary-wrap {
    position: relative;
    width: 100%;
  }

  &__generating {
    position: absolute;
    bottom: 8px;
    left: 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
    pointer-events: none;
  }

  &__saved {
    margin-right: 12px;
    font-size: 12px;
    color: var(--el-color-success);
  }
}
</style>
