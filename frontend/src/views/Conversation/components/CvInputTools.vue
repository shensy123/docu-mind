<!-- 输入工具条:＋(前)/语音(后)扩展位 + 输入 + 模型选择(二级分组) + 发送/停止。扩展位挂预留空组件(v-show) -->
<!-- 夜循环试点①(2026-11-21):扩展位接线——＋=F2 图片上传(压缩+待发缩略条),语音=F1 录音转写(结果回填输入框);
     模型下拉加 F3 能力徽章(视觉/语音,启发式标注不硬拦)。U3 二级分组(批3.5)与 F3 徽章在下拉内共存(集成分支融合) -->
<!-- 5a-3(批5a):U3 二级分组的实现形态由 el-option-group 改 el-cascader(hover 级联/可搜索/仅叶子可选);F3 徽章与 desc 移入节点插槽 -->
<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { Plus, Microphone } from '@element-plus/icons-vue'
import type { AiModelItem } from '@/types/chat/aiModel'
import { CUSTOM_MODEL_PREFIX } from '@/composables/useAiModel'
import type { ChatImageData } from '@/types/chat'
import { DEMO_QUESTIONS, demoActive } from '@/api/demoStream'
import CvUploadEntry from './CvUploadEntry.vue'
import CvVoiceRecorder from './CvVoiceRecorder.vue'

interface Props {
  isStreaming?: boolean
  modelList?: AiModelItem[]
}
const props = withDefaults(defineProps<Props>(), {
  isStreaming: false,
  modelList: () => [],
})

// F2:send 携带待发图片(压缩后 dataUrl);空文案+有图也允许发送(视觉模型纯图提问)
// DM 演示模式第三轮:加 ask(示例问题点击即发送,经 CvPanel 走正常发送链路)
const emit = defineEmits<{
  send: [images: ChatImageData[]]
  'stop-streaming': []
  ask: [question: string]
}>()

const inputText = defineModel<string>('inputText', { default: '' })
const modelKey = defineModel<string>('modelKey', { default: '' })

// U3(批3.5):二级分组——内置出厂模型归「内置(试用)」组,访客自配模型按供应商分组(组名取 label 的供应商名前缀)
interface ModelGroup {
  label: string
  options: AiModelItem[]
}

const modelGroups = computed<ModelGroup[]>(() => {
  const builtin: ModelGroup = { label: '内置（试用）', options: [] }
  const custom = new Map<string, ModelGroup>()
  for (const item of props.modelList) {
    if (item.modelKey.startsWith(CUSTOM_MODEL_PREFIX)) {
      let group = custom.get(item.provider)
      if (!group) {
        group = { label: item.label.split('｜')[0] || item.label, options: [] }
        custom.set(item.provider, group)
      }
      group.options.push(item)
    } else {
      builtin.options.push(item)
    }
  }
  return builtin.options.length ? [builtin, ...custom.values()] : [...custom.values()]
})

// 组内短名:访客模型 label 带「供应商名｜」前缀,组头已示供应商名,去前缀防重复;内置模型无前缀原样展示
const optionLabel = (item: AiModelItem) =>
  item.modelKey.startsWith(CUSTOM_MODEL_PREFIX)
    ? item.label.split('｜').slice(1).join('｜') || item.label
    : item.label

// 5a-3(批5a):模型选择器改 el-cascader——数据源 modelList→级联树(来源→模型),叶子携带原条目供节点渲染
// emitPath:false 关键:v-model 只写叶子 value(modelKey 字符串);默认 true 会写整条路径数组污染 store(复测缺陷①)
const cascaderProps = { expandTrigger: 'hover', emitPath: false } as const
const cascaderOptions = computed(() =>
  modelGroups.value.map(group => ({
    value: group.label,
    label: group.label,
    children: group.options.map(item => ({
      value: item.modelKey,
      label: optionLabel(item),
      item,
    })),
  }))
)

// ---------- F1/F2 扩展位(原「待开发」toast 占位,夜循环试点①接真实交互) ----------
const uploadOpen = ref(false)
const recording = ref(false)
// 待发图片:由 CvUploadEntry 经 v-model 双向维护,send 时带走并清空
const pendingImages = ref<ChatImageData[]>([])

const onUpload = () => {
  // DM 演示模式(验收修改第15条,用户已定文案):功能已实现、演示态暂不支持——如实说明而非"待开发"
  if (demoActive.value) {
    ElMessage.info('演示模式暂不支持图片上传，本地运行后端后可用')
    return
  }
  uploadOpen.value = !uploadOpen.value
}
const onVoice = () => {
  if (props.isStreaming) return
  // DM 演示模式(验收修改第15条,用户已定文案):同上,功能已实现、演示态暂不支持
  if (demoActive.value) {
    ElMessage.info('演示模式暂不支持语音输入，本地运行后端后可用')
    return
  }
  recording.value = true
}
// F1 转写结果回填输入框(不自动发送——错字可改,主权留用户)
// 语音转写回填:光标处插入(替换选中区,前后衔接补空格);取不到光标信息时兜底追加末尾
// (此前为整体覆盖 inputText,已有内容被二次录音清空)
const inputRef = ref<{ input?: HTMLInputElement }>()
const onTranscribed = (text: string) => {
  const el = inputRef.value?.input
  const cur = inputText.value ?? ''
  if (el && typeof el.selectionStart === 'number') {
    const start = el.selectionStart
    const end = el.selectionEnd
    const needSpace = start > 0 && !/\s$/.test(cur.slice(0, start)) && !/^\s/.test(text)
    const insert = (needSpace ? ' ' : '') + text
    inputText.value = cur.slice(0, start) + insert + cur.slice(end)
    nextTick(() => {
      el.focus()
      el.setSelectionRange(start + insert.length, start + insert.length)
    })
  } else {
    inputText.value = cur ? cur + (/\s$/.test(cur) ? '' : ' ') + text : text
  }
}
const onSend = () => {
  // 演示态流式输出中回车:拦下并提示、不动输入内容(验收修改第5条)——
  // 演示态输入框流式中保持可用(访客可提前打字),真实态维持原行为(输入框流式中禁用)
  if (props.isStreaming && demoActive.value) {
    ElMessage.info('当前回复还在输出，结束后再发送')
    return
  }
  emit('send', pendingImages.value)
  pendingImages.value = []
  uploadOpen.value = false
}

// F3:能力徽章展示名(无能力或未知不渲染);参数可空防御=组节点(一级)无 item 条目
const capabilityTags = (item?: AiModelItem) => {
  const tags: string[] = []
  if (item?.capabilities?.vision) tags.push('视觉')
  if (item?.capabilities?.audio) tags.push('语音')
  return tags
}
</script>

<template>
  <footer class="cv-input-tools">
    <!-- DM 演示模式:示例问题行(仅演示模式渲染)——靠左排列,右侧留白避开悬在消息区底部中央的「回到底部」箭头;
         流式输出中置灰(验收修改第18条):此前点击被静默忽略,现按钮态如实告知「等当前回复结束」 -->
    <div v-if="demoActive" class="cv-input-tools__demo-questions">
      <el-button
        v-for="item in DEMO_QUESTIONS"
        :key="item.question"
        size="small"
        round
        plain
        :disabled="isStreaming"
        @click="emit('ask', item.question)"
      >
        {{ item.question }}
      </el-button>
    </div>
    <!-- v-if(非 main 版占位期的 v-show):挂载=开始会话(语音开麦/上传选图),关闭=销毁停麦——
         v-show 会让 CvVoiceRecorder 在页面加载时就 onMounted 请求麦克风权限(夜循环自测发现的设计缺陷) -->
    <cv-upload-entry
      v-if="uploadOpen"
      v-model:images="pendingImages"
      class="cv-input-tools__extend"
    />
    <cv-voice-recorder
      v-if="recording"
      class="cv-input-tools__extend"
      @close="recording = false"
      @transcribed="onTranscribed"
    />
    <div class="cv-input-tools__row">
      <el-icon class="cv-input-tools__tool" @click="onUpload"><Plus /></el-icon>
      <el-icon
        class="cv-input-tools__tool"
        :class="{ 'is-disabled': isStreaming }"
        @click="onVoice"
      >
        <Microphone />
      </el-icon>
      <el-input
        ref="inputRef"
        v-model="inputText"
        type="text"
        spellcheck="false"
        autocomplete="off"
        placeholder="输入消息，按 Enter 发送..."
        :disabled="isStreaming && !demoActive"
        @keyup.enter="onSend"
      />
      <!-- 5a-3(批5a):el-select 二级分组改 el-cascader——hover 级联+可搜索+仅叶子可选+不显示全路径;F3 徽章在叶子节点渲染 -->
      <!-- 复测②:desc 介绍语移除(拼接文本是二级面板宽度跳动主因)+popper 定宽(见全局样式 cv-model-cascader) -->
      <!-- 演示态置灰+占位文案(验收修改第10条):切换模型不会改变预置回复,如实标注防访客误会真模型在答 -->
      <el-cascader
        v-model="modelKey"
        class="cv-input-tools__model"
        popper-class="cv-model-cascader"
        :options="cascaderOptions"
        :props="cascaderProps"
        :show-all-levels="false"
        :disabled="demoActive"
        :placeholder="demoActive ? '演示模式 · 预置回复' : '选择AI模型'"
        filterable
      >
        <template #default="{ data }">
          <span class="cv-model-cascader__name">{{ data.label }}</span>
          <!-- F3(夜循环试点①):能力徽章,启发式标注仅供提示;守卫=组节点(一级)无 item,勿删(复测③白屏教训) -->
          <template v-if="data.item">
            <el-tag
              v-for="tag in capabilityTags(data.item as AiModelItem)"
              :key="tag"
              size="small"
              :type="tag === '语音' ? 'warning' : 'success'"
              effect="plain"
            >
              {{ tag }}
            </el-tag>
          </template>
        </template>
      </el-cascader>
      <el-button v-show="!isStreaming" type="primary" @click="onSend">发送</el-button>
      <el-button v-show="isStreaming" type="danger" plain @click="emit('stop-streaming')">
        停止
      </el-button>
    </div>
  </footer>
</template>

<style scoped lang="scss">
.cv-input-tools {
  padding: 12px 16px;
  border-top: 1px solid var(--el-border-color-lighter);

  &__extend {
    margin-bottom: 12px;
  }

  // 演示模式示例问题行:置于输入行上方,靠左留白(避让悬在消息区底部中央的回底箭头)
  &__demo-questions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 8px;
    margin-bottom: 8px;
    padding-right: 120px; // 中央留白:回底箭头悬于消息区底部正中央,避免重叠
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 8px;

    .el-input {
      flex: 1;
    }
  }

  &__tool {
    flex-shrink: 0;
    font-size: 18px;
    color: var(--el-text-color-regular);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
    }

    // F1:流式中麦克风禁用态
    &.is-disabled {
      color: var(--el-text-color-placeholder);
      cursor: not-allowed;
    }
  }

  &__model {
    width: 180px; // 5a-3:级联后显示叶子短名+徽章,较原 select 稍宽
  }

  // 手机窄屏(验收修改第4条,两态生效):示例问题行改横向滑动(不再叠到会话栏/换行堆高);
  // 输入行换行排列(390px 宽时级联与发送按钮折到第二行,输入框不再被挤没)
  @media (max-width: 768px) {
    padding: 8px 10px;

    &__demo-questions {
      flex-wrap: nowrap;
      overflow-x: auto;
      padding-right: 40px; // 窄屏适度避让回底箭头(横滑优先保按钮可达)
      -webkit-overflow-scrolling: touch;
    }

    &__row {
      flex-wrap: wrap;

      .el-input {
        min-width: 140px; // 低于此宽逼输入框/级联换行,而不是全部挤一行
      }
    }

    &__model {
      width: 150px;
    }
  }
}
</style>

<style lang="scss">
// 5a-3 复测②(批5a):级联面板定宽——面板 teleport 到 body,scoped 样式不命中,须走全局样式(popper-class 挂钩)。
// 每列恒宽消除「移入不同供应商二级面板宽度跳动」;超长模型名省略兜底
.cv-model-cascader {
  .el-cascader-menu {
    width: 220px;
    min-width: 220px;
    max-width: 220px;
  }

  .el-cascader-node__label {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  &__name {
    flex-shrink: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .el-tag {
    flex-shrink: 0;
  }
}
</style>
