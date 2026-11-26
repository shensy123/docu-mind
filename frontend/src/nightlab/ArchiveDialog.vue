<!-- F4 总结落档 + 5b-2 结构化落档:智能总结(原) / 结构化(想法→草案→正文三步),落档链路共用 -->
<script setup lang="ts">
// 头注副本:dm/require-file-header 只认 script 内注释(HTML 注释不计),新增文件不入豁免清单
// F4 聊天总结落档:AI 流式总结→编辑→落档;5b-2 结构化落档:结构想法→AI 草案+理由→按结构生成正文→落档
import { Promotion } from '@element-plus/icons-vue'
import type { SessionItem } from '@/types/chat'
import type { ChatMessage } from '@/types/chat'
import { chatQwenStream } from '@/api/chat'
import { resolveModelRouting } from '@/composables/useAiModel'
import { useProviderStore } from '@/store/provider'
import { buildArchiveDocument } from '@/nightlab/sanitize'
import { saveArchiveFile } from '@/nightlab/api'
import { toValue } from 'vue'
import { demoActive } from '@/api/demoStream'
import { demoBuildContent, demoBuildDraft, demoBuildSummary } from '@/api/demoArchive'

// 会话与模型由 CvPanel 传入(入口在标题行);对话框自治总结→编辑→落档全流程
const props = defineProps<{
  session: SessionItem
  modelKey: string
  modelLabel: string
  providerLabel?: string
}>()

const router = useRouter()
const visible = defineModel<boolean>('modelValue', { default: false })

const providerStore = useProviderStore()
const title = ref('')
const summary = ref('')
const generating = ref(false)
const saving = ref(false)
const savedPath = ref('')
let abortController: AbortController | null = null

// ---- 5b-2 结构化落档状态 ----
type StructStep = 'idea' | 'draft' | 'content'
const mode = ref<'smart' | 'structured'>('smart')
const structStep = ref<StructStep>('idea')
const structureIdea = ref('') // 用户结构想法(可空)
const draftRationale = ref('') // AI 结构理由(两三句,只读展示)
const draftOutline = ref('') // 结构草案大纲(可编辑)
const structuredContent = ref('') // 按结构生成的正文(流式,可编辑)
const generatingDraft = ref(false)
const generatingContent = ref(false)
let structAbort: AbortController | null = null

// 重置态在打开时执行(watch visible 而非 onMounted——组件常驻 CvPanel)
watch(visible, open => {
  if (!open) return
  title.value = props.session.title || '未命名会话'
  summary.value = ''
  savedPath.value = ''
  mode.value = 'smart'
  structStep.value = 'idea'
  structureIdea.value = ''
  draftRationale.value = ''
  draftOutline.value = ''
  structuredContent.value = ''
})

// 总结提示词:结构化 markdown;密钥不复述(前端+bff 双端脱敏兜底,见 sanitize)
const SUMMARY_SYSTEM: ChatMessage = {
  role: 'assistant',
  content:
    '你是对话总结助手。把用户提供的对话总结为一篇 markdown 文档,结构固定为「## 概要」(2-3 句)「## 要点」(bullet 列表,按话题归组)「## 待办与结论」(如无可写「无」)。只输出文档正文,不要 frontmatter、不要寒暄。绝不复述对话中可能出现的任何密钥、token、密码。',
}

// 结构草案提示词:理由前置(防无根据结构),大纲只到标题层级+每节一句说明
const DRAFT_SYSTEM: ChatMessage = {
  role: 'assistant',
  content:
    '你是文档结构规划助手。基于用户提供的对话记录与结构想法,规划一篇 markdown 总结文档的结构。输出严格分两段:第一段以「结构理由：」开头,用两三句话说明为什么建议这个结构;第二段以「结构草案：」开头,给出 markdown 大纲——只有标题层级(##/###)与每节一句括号说明要覆盖什么,不写正文内容。结构须贴合对话实际话题,不编造对话中不存在的主题。绝不复述对话中可能出现的任何密钥、token、密码。',
}

// 正文生成提示词:严格按结构,忠于对话事实
const CONTENT_SYSTEM: ChatMessage = {
  role: 'assistant',
  content:
    '你是文档撰写助手。严格按照用户给定的 markdown 结构撰写完整正文:逐节展开,内容忠于对话记录的事实,对话中没有的信息不编造,数据与结论须能在对话中找到依据。直接输出文档正文,不要 frontmatter、不要寒暄。绝不复述对话中可能出现的任何密钥、token、密码。',
}

const flattenDialogue = (messages: ChatMessage[]): string =>
  messages
    .filter(m => !m.error)
    .map(m => `${m.role === 'user' ? '用户' : 'AI'}: ${m.content || '[图片]'}`)
    .join('\n\n')

// 复用同一模型通道(与智能总结一致);routing 解法与 main 版签名对齐
const makeRouting = () => resolveModelRouting(props.modelKey, toValue(providerStore.providers))

// ---- 智能总结(原 F4 逻辑不变) ----
const generate = async () => {
  if (generating.value || !props.session.messages?.length) return
  generating.value = true
  summary.value = ''
  abortController = new AbortController()
  // DM 演示模式:无后端,总结由本地拼装(不打模型),形状与真实总结一致可编辑可落档
  if (demoActive.value) {
    summary.value = demoBuildSummary(props.session.messages)
    generating.value = false
    return
  }
  // toValue 解 store 上的 providers ref;passthrough 依 main 版签名收窄为 undefined
  const routing = makeRouting()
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
      routing.passthrough ?? undefined,
      true // noDemoFallback(复验补修E4):落档生成失败照旧报错,不回落演示不写引导文案
    )
  } finally {
    generating.value = false
  }
}

// ---- 结构化:第一步出草案 ----
const generateDraft = async () => {
  if (generatingDraft.value || !props.session.messages?.length) return
  generatingDraft.value = true
  draftRationale.value = ''
  draftOutline.value = ''
  structAbort = new AbortController()
  // DM 演示模式:草案由本地拼装(不打模型),走同一 parseDraft 解析保持两段结构
  if (demoActive.value) {
    parseDraft(demoBuildDraft(props.session.messages || []))
    structStep.value = 'draft'
    generatingDraft.value = false
    return
  }
  const routing = makeRouting()
  const ideaPart = structureIdea.value.trim()
    ? `用户的结构想法(在此基础上微调补充,不必盲从):\n${structureIdea.value.trim()}`
    : '用户未提供结构想法,由你依据对话内容自行判断最合适的结构。'
  try {
    let raw = ''
    await chatQwenStream(
      [
        DRAFT_SYSTEM,
        {
          role: 'user',
          content: `${ideaPart}\n\n对话记录:\n${flattenDialogue(props.session.messages)}`,
        },
      ],
      {
        onToken: token => {
          raw += token
          parseDraft(raw)
        },
        onComplete: () => {
          if (draftOutline.value) structStep.value = 'draft'
        },
        onError: error => {
          ElMessage.error(`结构草案生成失败: ${error}`)
        },
      },
      routing.modelKey,
      structAbort.signal,
      routing.passthrough ?? undefined,
      true // noDemoFallback(复验补修E4):同智能总结,草案生成失败照旧报错
    )
  } finally {
    generatingDraft.value = false
  }
}

// 解析「结构理由：」「结构草案：」两段;标记缺失时全文当大纲(理由留空),不硬拆
const parseDraft = (raw: string) => {
  const rationaleMatch = raw.match(/结构理由[：:]\s*([\s\S]*?)(?=结构草案[：:]|$)/)
  const outlineMatch = raw.match(/结构草案[：:]\s*([\s\S]*)$/)
  draftRationale.value = rationaleMatch?.[1]?.trim() || ''
  draftOutline.value = outlineMatch?.[1]?.trim() || raw.trim()
}

// ---- 结构化:第三步按结构生成正文 ----
const generateContent = async () => {
  if (generatingContent.value || !draftOutline.value.trim()) return
  generatingContent.value = true
  structuredContent.value = ''
  structStep.value = 'content'
  structAbort = new AbortController()
  // DM 演示模式:正文按大纲本地填充(不打模型)
  if (demoActive.value) {
    structuredContent.value = demoBuildContent(draftOutline.value, props.session.messages || [])
    generatingContent.value = false
    return
  }
  const routing = makeRouting()
  try {
    await chatQwenStream(
      [
        CONTENT_SYSTEM,
        {
          role: 'user',
          content: `文档结构(严格遵守;若节名带括号说明,按说明组织内容):\n${draftOutline.value.trim()}\n\n对话记录:\n${flattenDialogue(props.session.messages)}`,
        },
      ],
      {
        onToken: token => {
          structuredContent.value += token
        },
        onComplete: () => {},
        onError: error => {
          ElMessage.error(`正文生成失败: ${error}`)
        },
      },
      routing.modelKey,
      structAbort.signal,
      routing.passthrough ?? undefined,
      true // noDemoFallback(复验补修E4):同智能总结,正文生成失败照旧报错
    )
  } finally {
    generatingContent.value = false
  }
}

// ---- 落档(两模式共用:智能=summary,结构化=structuredContent) ----
const save = async () => {
  const body = mode.value === 'structured' ? structuredContent.value : summary.value
  if (saving.value || !body.trim() || !title.value.trim()) return
  saving.value = true
  try {
    const content = buildArchiveDocument(
      {
        title: title.value.trim(),
        model: props.modelLabel,
        ...(props.providerLabel ? { provider: props.providerLabel } : {}), // exactOptional:空值不传键
      },
      body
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

// 落档后跳文件管理并定位该文件(FileManagerPage 读 route.query.path)
const viewInFiles = () => {
  if (!savedPath.value) return
  visible.value = false
  router.push({ path: '/files', query: { path: savedPath.value } })
}

const stepIndex = computed(() =>
  structStep.value === 'idea' ? 0 : structStep.value === 'draft' ? 1 : 2
)

onScopeDispose(() => {
  abortController?.abort()
  structAbort?.abort()
})
</script>

<template>
  <!-- 移动端做全 C(2026-11-26):宽度 min() 自适应——宽屏 640px 不变,窄屏两侧留 16px 边距; -->
  <!-- 类名 archive-dialog 供非 scoped 窄屏限高规则定位(.el-dialog 不带父 scope id,scoped :deep 够不着) -->
  <el-dialog
    v-model="visible"
    title="总结落档"
    width="min(640px, calc(100vw - 32px))"
    class="archive-dialog"
    destroy-on-close
  >
    <!-- 5b-2 模式切换:智能总结(原) / 结构化落档 -->
    <el-radio-group v-model="mode" size="small" class="archive-dialog__mode">
      <el-radio-button value="smart">智能总结</el-radio-button>
      <el-radio-button value="structured">结构化落档</el-radio-button>
    </el-radio-group>

    <el-form label-width="72px">
      <el-form-item label="主题">
        <el-input v-model="title" placeholder="落档文件名主题(YYYY-MM-DD-主题.md)" />
      </el-form-item>

      <!-- 智能总结(原 UI 原样) -->
      <template v-if="mode === 'smart'">
        <el-form-item label="总结">
          <div class="archive-dialog__summary-wrap">
            <el-input
              v-model="summary"
              type="textarea"
              :rows="12"
              :placeholder="
                generating ? '生成中…' : '点击下方「AI 生成总结」,生成后可自由编辑再落档'
              "
              :readonly="generating"
            />
            <div v-if="generating" class="archive-dialog__generating">
              AI 总结生成中,完成后可编辑…
            </div>
          </div>
        </el-form-item>
      </template>

      <!-- 结构化落档三步 -->
      <template v-else>
        <div class="archive-dialog__steps">
          <el-steps :active="stepIndex" simple>
            <el-step title="想法" />
            <el-step title="草案" />
            <el-step title="正文" />
          </el-steps>
        </div>

        <!-- 第一步:结构想法(可空) -->
        <el-form-item v-if="structStep === 'idea'" label="想法">
          <el-input
            v-model="structureIdea"
            type="textarea"
            :rows="6"
            placeholder="你的结构想法,可不填(如:按「结论 → 方案对比 → 选型建议」组织,对比部分用表格)。留空由 AI 依据对话自行判断"
          />
        </el-form-item>

        <!-- 第二步:结构理由 + 可编辑大纲 -->
        <template v-else-if="structStep === 'draft'">
          <el-form-item label="理由">
            <div v-if="draftRationale" class="archive-dialog__rationale">
              {{ draftRationale }}
            </div>
            <div v-else class="archive-dialog__rationale archive-dialog__rationale--empty">
              (AI 未给出结构理由——本结构直接由对话内容归纳)
            </div>
          </el-form-item>
          <el-form-item label="大纲">
            <el-input
              v-model="draftOutline"
              type="textarea"
              :rows="10"
              placeholder="结构草案(markdown 大纲,可直接编辑删改)"
            />
          </el-form-item>
        </template>

        <!-- 第三步:按结构生成正文(流式,可编辑) -->
        <el-form-item v-else label="正文">
          <div class="archive-dialog__summary-wrap">
            <el-input
              v-model="structuredContent"
              type="textarea"
              :rows="12"
              :placeholder="generatingContent ? '按结构生成中…' : '正文'"
              :readonly="generatingContent"
            />
            <div v-if="generatingContent" class="archive-dialog__generating">
              按结构生成正文中,完成后可编辑…
            </div>
          </div>
        </el-form-item>
      </template>
    </el-form>

    <template #footer>
      <span v-if="savedPath" class="archive-dialog__saved">
        已保存:{{ savedPath }}
        <el-button link type="primary" size="small" @click="viewInFiles"
          >在文件管理中查看</el-button
        >
      </span>

      <!-- 智能总结 footer(原) -->
      <template v-if="mode === 'smart'">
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

      <!-- 结构化 footer:按步给动作 -->
      <template v-else>
        <template v-if="structStep === 'idea'">
          <el-button
            type="primary"
            :loading="generatingDraft"
            :disabled="!session.messages?.length"
            @click="generateDraft"
          >
            AI 出结构草案 →
          </el-button>
        </template>
        <template v-else-if="structStep === 'draft'">
          <el-button @click="structStep = 'idea'">← 改想法</el-button>
          <el-button :loading="generatingDraft" @click="generateDraft">重新出草案</el-button>
          <el-button type="primary" :disabled="!draftOutline.trim()" @click="generateContent">
            按此结构生成正文 →
          </el-button>
        </template>
        <template v-else>
          <el-button @click="structStep = 'draft'">← 改结构</el-button>
          <el-button :loading="generatingContent" @click="generateContent">重新生成</el-button>
          <el-button
            type="primary"
            :loading="saving"
            :disabled="!structuredContent.trim() || !title.trim()"
            @click="save"
          >
            落档
          </el-button>
        </template>
      </template>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.archive-dialog {
  &__mode {
    margin-bottom: 16px;
  }

  &__steps {
    margin-bottom: 16px;

    // simple 步骤条在窄对话框内稍挤,收一点 padding
    :deep(.el-steps--simple) {
      padding: 8px 12px;
    }
  }

  &__rationale {
    width: 100%;
    padding: 8px 12px;
    font-size: 12px;
    line-height: 1.7;
    color: var(--el-text-color-regular);
    background: var(--el-fill-color-light);
    border-left: 3px solid var(--el-color-primary);
    border-radius: 0 4px 4px 0;

    &--empty {
      color: var(--el-text-color-secondary);
    }
  }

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
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-right: 12px;
    font-size: 12px;
    color: var(--el-color-success);
  }
}
</style>

<!-- 窄屏限高(移动端做全 C,2026-11-26,仅窄屏):640px 全开时正文 12 行超出视口,footer 按钮会被顶出屏外——
限高 88vh + 正文滚动 + footer 换行,「落档/AI 生成总结」始终可见可点。非 scoped:类名限定
.el-dialog.archive-dialog(仅本组件 dialog 持有),不影响其它弹窗;电脑端无此规则零变化 -->
<style lang="scss">
@media (width <= 768px) {
  .el-dialog.archive-dialog {
    display: flex;
    flex-direction: column;
    max-height: 88vh;
    margin-bottom: 6vh;

    .el-dialog__body {
      flex: 1;
      overflow-y: auto;
    }

    .el-dialog__footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      row-gap: 8px;
    }

    .archive-dialog__saved {
      flex-basis: 100%;
      margin-right: 0;
    }
  }
}
</style>
