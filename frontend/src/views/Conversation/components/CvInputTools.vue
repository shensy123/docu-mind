<!-- 输入工具条:＋(前)/语音(后)扩展位 + 输入 + 模型选择 + 发送/停止。扩展位挂预留空组件(v-show) -->
<!-- 夜循环试点①(2026-11-21):扩展位接线——＋=F2 图片上传(压缩+待发缩略条),语音=F1 录音转写(结果回填输入框);
     模型下拉加 F3 能力徽章(视觉/语音,启发式标注不硬拦)。改动集中于扩展位区与 option 内容,模型选择结构未动(与批3.5 U3 兼容) -->
<script setup lang="ts">
import { Plus, Microphone } from '@element-plus/icons-vue'
import type { AiModelItem } from '@/types/chat/aiModel'
import type { ChatImageData } from '@/types/chat'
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
const emit = defineEmits<{ send: [images: ChatImageData[]]; 'stop-streaming': [] }>()

const inputText = defineModel<string>('inputText', { default: '' })
const modelKey = defineModel<string>('modelKey', { default: '' })

// ---------- F1/F2 扩展位(原「待开发」toast 占位,本批接真实交互) ----------
const uploadOpen = ref(false)
const recording = ref(false)
// 待发图片:由 CvUploadEntry 经 v-model 双向维护,send 时带走并清空
const pendingImages = ref<ChatImageData[]>([])

const onUpload = () => {
  uploadOpen.value = !uploadOpen.value
}
const onVoice = () => {
  if (props.isStreaming) return
  recording.value = true
}
// F1 转写结果回填输入框(不自动发送——错字可改,主权留用户)
const onTranscribed = (text: string) => {
  inputText.value = text
}
const onSend = () => {
  emit('send', pendingImages.value)
  pendingImages.value = []
  uploadOpen.value = false
}

// F3:能力徽章展示名(无能力或未知不渲染)
const capabilityTags = (item: AiModelItem) => {
  const tags: string[] = []
  if (item.capabilities?.vision) tags.push('视觉')
  if (item.capabilities?.audio) tags.push('语音')
  return tags
}
</script>

<template>
  <footer class="cv-input-tools">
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
        v-model="inputText"
        type="text"
        spellcheck="false"
        autocomplete="off"
        placeholder="输入消息，按 Enter 发送..."
        :disabled="isStreaming"
        @keyup.enter="onSend"
      />
      <el-select
        v-model="modelKey"
        class="cv-input-tools__model"
        placeholder="选择AI模型"
        filterable
      >
        <el-option
          v-for="item in modelList"
          :key="item.modelKey"
          :label="item.label"
          :value="item.modelKey"
        >
          <span>{{ item.label }}</span>
          <!-- F3(夜循环试点①):能力徽章,启发式标注仅供提示 -->
          <el-tag
            v-for="tag in capabilityTags(item)"
            :key="tag"
            class="cv-input-tools__cap"
            size="small"
            :type="tag === '语音' ? 'warning' : 'success'"
            effect="plain"
          >
            {{ tag }}
          </el-tag>
          <span class="cv-input-tools__model-desc">{{ item.desc }}</span>
        </el-option>
      </el-select>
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
    width: 160px;
  }

  // F3:下拉内徽章
  &__cap {
    margin-left: 6px;
  }

  &__model-desc {
    margin-left: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
