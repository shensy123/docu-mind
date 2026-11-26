<!-- 语音 v2 通道选择器(批5b-1):每通道介绍卡(实时性/额度限制/已用时长)+单选;时长来源官方/本地如实标注 -->
<script setup lang="ts">
// 语音通道选择:状态读写 voiceChannels(localStorage cv_voice_channel);用量读 cv_voice_usage
import { demoActive } from '@/api/demoStream'
import {
  VOICE_CHANNELS,
  getChannelUsage,
  getSelectedChannelId,
  setSelectedChannelId,
} from '@/nightlab/voiceChannels'

const channels = VOICE_CHANNELS
const selectedId = ref(getSelectedChannelId())
const usage = ref(getChannelUsage())

const select = (channel: (typeof VOICE_CHANNELS)[number]) => {
  if (channel.card.status !== 'ready') {
    ElMessage.info(
      channel.card.status === 'unconfigured'
        ? '该通道未配置 Key，暂不可选'
        : '该通道规划中，暂不可选'
    )
    return
  }
  setSelectedChannelId(channel.id)
  selectedId.value = channel.id
}

// 演示态如实标注(验收修改第13条):转写请求走 bff,无后端时通道实际不可用——ready 通道标「需本地后端」,
// 不与对话页「演示模式暂不支持语音输入」的提示打架;真实态照旧
const statusText = (status: string) => {
  if (demoActive.value && status === 'ready') return '需本地后端'
  return status === 'ready' ? '可用' : status === 'unconfigured' ? '未配置' : '规划中'
}

const statusTagType = (status: string) => {
  if (demoActive.value && status === 'ready') return 'warning'
  return status === 'ready' ? 'success' : status === 'unconfigured' ? 'warning' : 'info'
}

const timingLabel = (source: string) =>
  source === 'official' ? '官方计时' : source === 'local' ? '本地累计' : '无计时'

const formatUsage = (channelId: string) => {
  const seconds = usage.value[channelId] || 0
  if (seconds < 60) return `${seconds} 秒`
  return `${Math.floor(seconds / 60)} 分 ${Math.round(seconds % 60)} 秒`
}
</script>

<template>
  <div class="voice-setting">
    <el-card class="voice-setting__card" shadow="never">
      <template #header>语音识别通道</template>
      <div class="voice-setting__list">
        <div
          v-for="item in channels"
          :key="item.id"
          class="voice-setting__channel"
          :class="{
            'is-selected': item.id === selectedId,
            'is-unconfigured': item.card.status === 'unconfigured',
            'is-planned': item.card.status === 'planned',
          }"
          @click="select(item)"
        >
          <div class="voice-setting__channel-head">
            <el-radio :model-value="selectedId" :value="item.id">{{ '' }}</el-radio>
            <span class="voice-setting__channel-name">{{ item.name }}</span>
            <el-tag size="small" :type="statusTagType(item.card.status)">
              {{ statusText(item.card.status) }}
            </el-tag>
          </div>
          <div class="voice-setting__channel-meta">
            <span>实时性：{{ item.card.latency }}</span>
            <span>额度：{{ item.card.quota }}</span>
            <span>
              已用时长：{{ formatUsage(item.id) }}
              <em class="voice-setting__timing">{{ timingLabel(item.card.timingSource) }}</em>
            </span>
          </div>
          <p v-if="item.card.note" class="voice-setting__note">{{ item.card.note }}</p>
        </div>
      </div>
      <p class="voice-setting__tip">
        当前通道识别失败时自动降级到可用通道重试；「已用时长」官方口径=服务端计费时长累计，本地口径=录音秒数累计。
      </p>
    </el-card>
  </div>
</template>

<style scoped lang="scss">
.voice-setting {
  &__channel {
    padding: 12px 14px;
    margin-bottom: 10px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    cursor: pointer;
    transition: border-color 0.15s;

    &:hover {
      border-color: var(--el-color-primary-light-5);
    }

    &.is-selected {
      border-color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
    }

    &.is-unconfigured,
    &.is-planned {
      opacity: 0.75;
    }
  }

  &__channel-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__channel-name {
    font-size: 14px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__channel-meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 6px 0 0 24px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__timing {
    font-style: normal;
    color: var(--el-text-color-placeholder);
  }

  &__note {
    margin: 4px 0 0 24px;
    font-size: 12px;
    color: var(--el-text-color-placeholder);
  }

  &__tip {
    margin-top: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
