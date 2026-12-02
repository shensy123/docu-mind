<!-- 语音收音态(F1+v2 通道系统):声波动效+计时+当前通道名+取消/完成;完成→通道转写(自动降级)→回填输入框 -->
<script setup lang="ts">
// v2 通道系统(批5b-1):transcribeWithFallback 统一转写入口,失败自动降级;挂载即开录,结果回填输入框
import { Close, Microphone } from '@element-plus/icons-vue'
import { createVoiceRecorder, type VoiceRecorderHandle } from '@/nightlab/voiceRecorder'
import {
  addChannelUsage,
  getSelectedChannel,
  transcribeWithFallback,
} from '@/nightlab/voiceChannels'

// 挂载/收起由 CvInputTools v-show 控制;转写结果回填输入框(不自动发送,主权留用户——方案 D2)
const emit = defineEmits<{ close: []; transcribed: [text: string] }>()

const recorder = ref<VoiceRecorderHandle | null>(null)
const seconds = ref(0)
const submitting = ref(false)
const startError = ref('')
const channel = getSelectedChannel()

const MAX_SECONDS = 60 // 防呆上限:超时自动完成
let timer: ReturnType<typeof setInterval> | null = null

const finish = async () => {
  if (!recorder.value || submitting.value) return
  submitting.value = true
  stopTimer()
  try {
    const wav = await recorder.value.stop()
    const result = await transcribeWithFallback(wav, (from, to) => {
      ElMessage.warning(`通道「${from.name}」识别失败，已自动切换到「${to.name}」重试`)
    })
    // 无官方计时的通道按录音秒本地累计(介绍卡标注「本地累计」)
    if (result.durationSec === undefined) addChannelUsage(result.channel.id, seconds.value)
    if (result.text) emit('transcribed', result.text)
    else ElMessage.warning('没有识别到语音内容')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '语音识别失败')
  } finally {
    submitting.value = false
    emit('close')
  }
}

const cancel = () => {
  stopTimer()
  recorder.value?.cancel()
  emit('close')
}

const stopTimer = () => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

onMounted(async () => {
  try {
    recorder.value = await createVoiceRecorder()
  } catch (error) {
    startError.value = error instanceof Error ? error.message : '麦克风不可用'
    ElMessage.error(`无法开始录音: ${startError.value}`)
    emit('close')
    return
  }
  timer = setInterval(() => {
    seconds.value++
    if (seconds.value >= MAX_SECONDS) finish()
  }, 1000)
})

onBeforeUnmount(() => {
  stopTimer()
  recorder.value?.cancel()
})
</script>

<template>
  <div class="cv-voice-recorder">
    <div class="cv-voice-recorder__wave" aria-hidden="true">
      <span v-for="i in 5" :key="i" :style="{ animationDelay: `${i * 0.12}s` }" />
    </div>
    <el-icon class="cv-voice-recorder__mic"><Microphone /></el-icon>
    <span class="cv-voice-recorder__time">
      {{
        submitting
          ? '识别中…'
          : recorder
            ? `录音中 ${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
            : '连接麦克风中…(请在浏览器授权)'
      }}
      <span class="cv-voice-recorder__channel">{{ channel.name }}</span>
    </span>
    <el-button size="small" :icon="Close" @click="cancel">取消</el-button>
    <el-button size="small" type="primary" :loading="submitting" @click="finish">完成</el-button>
  </div>
</template>

<style scoped lang="scss">
.cv-voice-recorder {
  display: flex;
  align-items: center;
  gap: 12px;

  &__wave {
    display: flex;
    gap: 3px;
    align-items: center;
    height: 20px;

    span {
      width: 3px;
      height: 6px;
      border-radius: 2px;
      background: var(--el-color-primary);
      animation: cv-voice-wave 0.9s ease-in-out infinite;
    }
  }

  &__mic {
    color: var(--el-color-danger);
  }

  &__time {
    min-width: 88px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
    font-variant-numeric: tabular-nums;
  }

  &__channel {
    display: block;
    font-size: 11px;
    color: var(--el-text-color-placeholder);
  }
}

@keyframes cv-voice-wave {
  0%,
  100% {
    height: 6px;
  }

  50% {
    height: 18px;
  }
}
</style>
