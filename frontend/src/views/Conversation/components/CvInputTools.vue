<!-- 输入工具条:＋(前)/语音(后)扩展位 + 输入 + 模型选择(二级分组) + 发送/停止。扩展位挂预留空组件(v-show) -->
<!-- 夜循环试点①(2026-11-21):扩展位接线——＋=F2 图片上传(压缩+待发缩略条),语音=F1 录音转写(结果回填输入框);
     模型下拉加 F3 能力徽章(视觉/语音,启发式标注不硬拦)。U3 二级分组(批3.5)与 F3 徽章在下拉内共存(集成分支融合) -->
<!-- 5a-3(批5a):U3 二级分组的实现形态由 el-option-group 改 el-cascader(hover 级联/可搜索/仅叶子可选);F3 徽章与 desc 移入节点插槽 -->
<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { ArrowDown, ArrowUp, Bottom, Microphone, Plus } from '@element-plus/icons-vue'
import type { AiModelItem } from '@/types/chat/aiModel'
import { CUSTOM_MODEL_PREFIX } from '@/composables/useAiModel'
import type { ChatImageData } from '@/types/chat'
import { demoActive } from '@/api/demoStream'
import CvUploadEntry from './CvUploadEntry.vue'
import CvVoiceRecorder from './CvVoiceRecorder.vue'
import CvSuggestQuestions from './CvSuggestQuestions.vue'

interface Props {
  isStreaming?: boolean
  modelList?: AiModelItem[]
  // 七之二:建议问题(已由父级滤除当前会话问过的);仅演示模式渲染,经 CvSuggestQuestions 胶囊层呈现
  suggestQuestions?: string[]
  // 第三轮小修第5条:控制行两枚小胶囊的状态都在父级——展开态(CvPanel 持有)与回底可见性(CvMessages 上报)
  expanded?: boolean
  showBack?: boolean
}
const props = withDefaults(defineProps<Props>(), {
  isStreaming: false,
  modelList: () => [],
  suggestQuestions: () => [],
  expanded: true,
  showBack: false,
})

// F2:send 携带待发图片(压缩后 dataUrl);空文案+有图也允许发送(视觉模型纯图提问)
// DM 演示模式第三轮:ask(示例问题点击即发送,经 CvPanel 走正常发送链路)
// 第三轮小修第5条:back/toggle-expand 上抛——回底动作与收展状态的处理都在 CvPanel
const emit = defineEmits<{
  send: [images: ChatImageData[]]
  'stop-streaming': []
  ask: [question: string]
  back: []
  'toggle-expand': []
}>()

const inputText = defineModel<string>('inputText', { default: '' })
const modelKey = defineModel<string>('modelKey', { default: '' })

// 第五轮小修第5条:演示态选择拦截必须在本组件做——defineModel 对点选有乐观本地值,只拦父级
// setter 拦不住 el-cascader 的内部选中回显。点选只弹提示不外抛;随后借一次「赋值变化」
// (空串→不存在的键→空串)触发级联内部清空选中态,选择框回到占位文案「演示模式 · 预置回复」;
// 真实态原样透传(写会话模型)
const DEMO_ECHO_RESET_KEY = '__demo_reset__'
const demoEcho = ref('')
const cascaderKey = computed<string>({
  get: () => (demoActive.value ? demoEcho.value : modelKey.value),
  set: key => {
    if (demoActive.value) {
      ElMessage.info('演示模式下切换模型不生效，回复都是预置的')
      demoEcho.value = DEMO_ECHO_RESET_KEY
      nextTick(() => {
        demoEcho.value = ''
      })
      return
    }
    modelKey.value = key
  },
})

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
    <!-- 第三轮小修第4/5条:浮层容器浮在本区上沿右下角——控制行(回到底部+收起/展开)在上、问题胶囊列在下,
         同列右对齐;整层接收指针事件(空隙与窄胶囊旁空白计入悬停淡化范围,不再穿透聊天区,清单已接受此代价);
         两个小胶囊都没有时整层不渲染不占位。状态都在 CvPanel:expanded 受控传入,back/toggle-expand 上抛 -->
    <div v-if="props.showBack || props.suggestQuestions.length" class="cv-input-tools__float">
      <div class="cv-input-tools__controls">
        <!-- 回到底部:只留细直箭头不带文字(第四轮小修第1条换 Bottom,与收展的尖角 ArrowDown 区分);
             仅离底时显示;触屏可点区≥44×44 且视觉不撑大(第2条,透明伪元素外扩) -->
        <button
          v-if="props.showBack"
          class="cv-input-tools__pill cv-input-tools__back"
          aria-label="回到底部"
          @click="emit('back')"
        >
          <el-icon><Bottom /></el-icon>
        </button>
        <!-- 收起/展开:仅有问题可显示时出现;展开态箭头向下/收起态箭头向上(沿用原小胶囊口径) -->
        <button
          v-if="props.suggestQuestions.length"
          class="cv-input-tools__pill"
          @click="emit('toggle-expand')"
        >
          {{ props.expanded ? '收起' : '展开' }}
          <el-icon>
            <ArrowDown v-if="props.expanded" />
            <ArrowUp v-else />
          </el-icon>
        </button>
      </div>
      <cv-suggest-questions
        v-if="demoActive"
        :questions="props.suggestQuestions"
        :disabled="isStreaming"
        :expanded="props.expanded"
        @select="question => emit('ask', question)"
      />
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
      <!-- 演示态占位文案(验收修改第10条)+第五轮小修第5条放开点选:可点开查看/搜索/点选,点选后
           由 CvPanel 的 modelKey setter 拦下(不落库、弹提示),v-model 维持空值,选择框回到占位文案;
           切换模型不改变预置回复,如实标注防访客误会真模型在答 -->
      <el-cascader
        v-model="cascaderKey"
        class="cv-input-tools__model"
        popper-class="cv-model-cascader"
        :options="cascaderOptions"
        :props="cascaderProps"
        :show-all-levels="false"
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
  position: relative; // 浮层容器(控制行+建议问题胶囊列)的定位基准(浮在本区上沿右下角)
  padding: 12px 16px;
  border-top: 1px solid var(--el-border-color-lighter);

  // 第三轮小修第4/5条:浮层容器——只包住胶囊列宽度并靠右(width:fit-content),整层接收指针事件
  // (旧实现 pointer-events:none 只有压在胶囊上才算移入,空隙仍是 62%;现在空隙计入悬停,
  // 代价=列范围内不再点穿聊天区,清单已接受);有鼠标未移入约 62% 不抢视线,移入整层 100%;触屏不淡化
  &__float {
    position: absolute;
    right: 16px;
    bottom: calc(100% + 4px);
    z-index: 5;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-end;
    width: fit-content;
    margin-left: auto;
    opacity: 0.62;

    &:hover {
      opacity: 1;
    }

    @media (hover: none) {
      opacity: 1;
    }
  }

  // 控制行:「回到底部」在左、「收起/展开」在右,同一行右对齐(第5条)
  &__controls {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  // 控制行小胶囊:样子沿用原收展小胶囊(白底/次要字/1px 边/全圆角/24px 高)
  &__pill {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    height: 24px;
    padding: 0 10px;
    font: inherit; // 第3条:原生按钮不吃浏览器默认字体(Arial),显式继承页面字体(字号另行保留)
    font-size: 12px;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background: var(--el-bg-color);
    border: 1px solid var(--el-border-color);
    border-radius: 999px;

    &:hover {
      color: var(--el-color-primary);
      border-color: var(--el-color-primary);
    }
  }

  // 回到底部:细直箭头的圆形小胶囊,两端视觉一致=24px 高(第四轮小修第2条,同「收起/展开」的
  // 边框/底色/圆角由 __pill 基础样式提供);触屏可点区用透明伪元素以中心定位——直接撑大按钮
  // 会带出边框底色成为突兀大圆,伪元素不参与绘制、只扩大命中范围。
  // 第五轮小修第3条:弃用 inset 外扩(起点是边框内侧 22px,24+外扩20 实得 42×42 不达标),
  // 改按中心定位 46×46(≥44 达标,且给 ±22 边界点留 1px 余量——44×44 时正好踩边的点击
  // 会落给下方的输入工具条/右侧相邻胶囊,实测踩线失败);z-index:1 压过右侧相邻小胶囊,
  // 保住右向命中区(代价=邻居胶囊左缘数像素归回底钮,取舍记此处)
  &__back {
    position: relative; // 触屏透明扩点区伪元素的定位基准
    z-index: 1;
    justify-content: center;
    width: 24px;
    padding: 0;

    @media (hover: none) {
      &::after {
        content: '';
        position: absolute;
        left: 50%;
        top: 50%;
        width: 46px;
        height: 46px;
        transform: translate(-50%, -50%); // 中心上下左右各 23px:46×46 命中区
      }
    }
  }

  &__extend {
    margin-bottom: 12px;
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

  // 手机窄屏(验收修改第4条,两态生效):输入行换行排列(390px 宽时级联与发送按钮折到第二行,输入框不再被挤没)
  @media (width <= 768px) {
    padding: 8px 10px;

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
