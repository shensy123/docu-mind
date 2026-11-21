// 语音 v2 通道抽象层(批5b-1):统一 transcribe(wav) 接口,通道在底下换;现有录音 UI(录完→整段转写)零改动。
// 溯源:任务书 §二.2;协议核证见 bff/src/api/voiceAsr.ts 头注。
// 实装:①百炼 paraformer-realtime-v2(BFF WS 流式聚合,官方计时长) ⑤legacy omni(现有 /chat/voice);
// 指引:②腾讯云 ③讯飞(Key 未配→给出配置指引,未实测);占位:④本地 WASM(模型未就位)。
// 流式边说边出字(前端实时推流 UI)列后续增强——本轮整段形态,晨报说明。

export interface TranscribeResult {
  text: string
  /** 官方计费时长(秒);无官方计时的通道为 undefined(前端按录音秒数本地累计) */
  durationSec?: number
}

export interface VoiceChannel {
  id: string
  name: string
  /** 通道介绍卡文案(设置页选择器渲染) */
  card: {
    latency: string // 实时性
    quota: string // 额度限制
    timingSource: 'official' | 'local' | 'none' // 已用时长数据来源
    status: 'ready' | 'unconfigured' | 'planned'
    note?: string
  }
  /** 整段转写;不可用通道抛带指引的 Error */
  transcribe(wav: Blob): Promise<TranscribeResult>
}

// ---------- 通道①:百炼 paraformer-realtime-v2(主推) ----------
const paraformerChannel: VoiceChannel = {
  id: 'paraformer',
  name: '百炼 Paraformer 实时',
  card: {
    latency: '流式(句子级实时返回,整段形态下按句聚合)',
    quota: '百炼按量计费(新用户通常有免费额度;详查百炼控制台)',
    timingSource: 'official',
    status: 'ready',
    note: '已用时长=百炼 usage.duration 计费时长累计(官方口径)',
  },
  async transcribe(wav: Blob) {
    const response = await fetch('/voice/asr', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wav,
    })
    const data = (await response.json().catch(() => ({}))) as {
      text?: string
      durationSec?: number
      error?: string
    }
    if (!response.ok) throw new Error(data.error || `语音识别失败(HTTP ${response.status})`)
    return { text: data.text || '', durationSec: data.durationSec }
  },
}

// ---------- 通道⑤:legacy omni(试点① F1 链路,保留) ----------
const legacyChannel: VoiceChannel = {
  id: 'legacy',
  name: '旧版整段识别(omni)',
  card: {
    latency: '整段(录完一次性识别,句子级无中间结果)',
    quota: '百炼按量计费(走 qwen omni input_audio)',
    timingSource: 'local',
    status: 'ready',
    note: '已用时长=本地按录音秒数累计(无官方计时接口)',
  },
  async transcribe(wav: Blob) {
    const response = await fetch('/chat/voice', {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: wav,
    })
    const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string }
    if (!response.ok) throw new Error(data.error || `语音识别失败(HTTP ${response.status})`)
    return { text: data.text || '' }
  },
}

// ---------- 通道②:腾讯云(未配置→指引) ----------
const tencentChannel: VoiceChannel = {
  id: 'tencent',
  name: '腾讯云实时识别',
  card: {
    latency: '流式(WebSocket,一句话级)',
    quota: '腾讯云语音识别按量/资源包(每月赠送额度,详查控制台)',
    timingSource: 'local',
    status: 'unconfigured',
    note: '需在 bff/.env 配 TENCENT_SECRET_ID / TENCENT_SECRET_KEY;未实测(配置指引已备)',
  },
  async transcribe() {
    throw new Error(
      '腾讯云通道未配置——请在 bff/.env 设置 TENCENT_SECRET_ID / TENCENT_SECRET_KEY 后重启 BFF'
    )
  },
}

// ---------- 通道③:讯飞(未配置→指引) ----------
const xfyunChannel: VoiceChannel = {
  id: 'xfyun',
  name: '讯飞 WebAPI',
  card: {
    latency: '流式(WebSocket,动态修正)',
    quota: '讯飞开放平台每日免费量(详查控制台)',
    timingSource: 'local',
    status: 'unconfigured',
    note: '需在 bff/.env 配 XFYUN_APP_ID / XFYUN_API_KEY / XFYUN_API_SECRET;未实测(配置指引已备)',
  },
  async transcribe() {
    throw new Error(
      '讯飞通道未配置——请在 bff/.env 设置 XFYUN_APP_ID / XFYUN_API_KEY / XFYUN_API_SECRET 后重启 BFF'
    )
  },
}

// ---------- 通道④:本地 WASM(占位) ----------
const wasmChannel: VoiceChannel = {
  id: 'wasm',
  name: '本地 WASM(sherpa-onnx)',
  card: {
    latency: '流式(本地推理,离线可用)',
    quota: '无额度限制(本地模型)',
    timingSource: 'local',
    status: 'planned',
    note: '无网兜底通道;sherpa-onnx 模型文件(约几十 MB)未就位,本轮未实装——晨报说明',
  },
  async transcribe() {
    throw new Error('本地 WASM 通道规划中(模型未就位)——请先用其他通道')
  },
}

export const VOICE_CHANNELS: VoiceChannel[] = [
  paraformerChannel,
  tencentChannel,
  xfyunChannel,
  wasmChannel,
  legacyChannel,
]

// ---------- 选择与降级 ----------
const CHANNEL_KEY = 'cv_voice_channel'
const USAGE_KEY = 'cv_voice_usage' // { [channelId]: 秒 }

export const getSelectedChannelId = (): string => localStorage.getItem(CHANNEL_KEY) || 'paraformer'

export const setSelectedChannelId = (id: string) => {
  if (VOICE_CHANNELS.some(channel => channel.id === id)) localStorage.setItem(CHANNEL_KEY, id)
}

export const getSelectedChannel = (): VoiceChannel =>
  VOICE_CHANNELS.find(channel => channel.id === getSelectedChannelId()) || paraformerChannel

/** 已用时长读写(秒);官方计时的通道在 transcribe 后用 durationSec 累计,其余由调用方按录音秒累计 */
export const getChannelUsage = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

export const addChannelUsage = (channelId: string, seconds: number) => {
  const usage = getChannelUsage()
  usage[channelId] = Math.round(((usage[channelId] || 0) + seconds) * 10) / 10
  localStorage.setItem(USAGE_KEY, JSON.stringify(usage))
}

/**
 * 带自动降级的转写:当前通道失败即依次尝试后续可用通道(ready 优先,顺序=通道列表),
 * 全败抛最后一个错误;降级发生时经 onFallback 告知(toast 由调用方出)。
 * 「失败 N 秒降级」实现为:请求自身超时(各通道 HTTP/WS 层)或即刻失败触发,不做额外等待。
 */
export const transcribeWithFallback = async (
  wav: Blob,
  onFallback?: (from: VoiceChannel, to: VoiceChannel) => void
): Promise<TranscribeResult & { channel: VoiceChannel }> => {
  const ordered = [
    getSelectedChannel(),
    ...VOICE_CHANNELS.filter(
      channel => channel !== getSelectedChannel() && channel.card.status === 'ready'
    ),
  ]
  let lastError: unknown
  for (const channel of ordered) {
    try {
      const result = await channel.transcribe(wav)
      // 计时:官方口径优先,否则由调用方按录音秒补——这里只在有官方值时累计
      if (result.durationSec !== undefined) addChannelUsage(channel.id, result.durationSec)
      return { ...result, channel }
    } catch (error) {
      lastError = error
      if (channel.card.status !== 'ready') continue // 指引/占位通道失败直接跳下一个
      const next = ordered
        .slice(ordered.indexOf(channel) + 1)
        .find(item => item.card.status === 'ready')
      if (next) onFallback?.(channel, next)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('语音识别失败(所有通道)')
}
