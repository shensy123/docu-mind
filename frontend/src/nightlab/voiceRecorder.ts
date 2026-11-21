// F1 语音输入(夜循环试点① 2026-11-21):浏览器录音采集 16kHz 16bit 单声道 PCM 并封装 WAV。
// 溯源:任务书 §一 F1;既定调研 ai-industry/2026-10-16 报告 §2.5 纪律「音频统一前端转 16k PCM(国产 API 兼容面最大)」。
// 约束:主路=MediaRecorder 之外的 Web Audio 方案(直接拿 PCM,免 webm 解码依赖);ScriptProcessorNode 虽标记
// deprecated 但兼容性全绿且实现最简(R8 已记方案,AudioWorklet 列后续增强);一次会话一个实例,stop/cancel 后不可复用。

/** 目标采样率(国产 STT/omni 兼容面最大) */
export const TARGET_SAMPLE_RATE = 16000

export interface VoiceRecorderHandle {
  /** 停止录音并返回 WAV Blob(异步:等最后一帧采集落地) */
  stop: () => Promise<Blob>
  /** 停止录音并丢弃(不产生数据) */
  cancel: () => void
}

/** PCM Int16 → WAV 文件(44 字节头 + 数据,单声道 16bit)——纯函数,单测覆盖 */
export const pcmToWav = (pcm: Int16Array, sampleRate: number): ArrayBuffer => {
  const buffer = new ArrayBuffer(44 + pcm.length * 2)
  const view = new DataView(buffer)
  const writeString = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }

  writeString(0, 'RIFF')
  view.setUint32(4, 36 + pcm.length * 2, true) // RIFF 块总长(文件长-8)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true) // fmt 块长
  view.setUint16(20, 1, true) // PCM 格式
  view.setUint16(22, 1, true) // 单声道
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // 字节率 = 采样率×声道×位深/8
  view.setUint16(32, 2, true) // 块对齐
  view.setUint16(34, 16, true) // 位深
  writeString(36, 'data')
  view.setUint32(40, pcm.length * 2, true)

  let offset = 44
  for (let i = 0; i < pcm.length; i++, offset += 2) {
    view.setInt16(offset, pcm[i] ?? 0, true)
  }
  return buffer
}

/** Float32(-1..1) → Int16(饱和裁剪) */
export const floatToInt16 = (input: Float32Array): Int16Array => {
  const output = new Int16Array(input.length)
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i] ?? 0))
    output[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return output
}

/** 最近邻降采样(源采样率非 16k 整数倍时的保险路径;Chrome 指定 sampleRate 通常直接命中无需转) */
export const resample = (pcm: Int16Array, from: number, to: number): Int16Array => {
  if (from === to || from <= 0) return pcm
  const ratio = from / to
  const length = Math.floor(pcm.length / ratio)
  const output = new Int16Array(length)
  for (let i = 0; i < length; i++) {
    output[i] = pcm[Math.floor(i * ratio)] ?? 0
  }
  return output
}

/** 开始录音:getUserMedia + AudioContext(优先指定 16k) + ScriptProcessor 采集 */
export const createVoiceRecorder = async (): Promise<VoiceRecorderHandle> => {
  // 安全上下文守卫:getUserMedia 仅在 https/localhost 可用,局域网 IP 明文访问时
  // navigator.mediaDevices 为 undefined(非权限问题),给可操作的指引而非裸报错
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      '当前页面无法使用麦克风——请用 localhost 或 https 访问（局域网 IP 的 http 访问不受浏览器信任）'
    )
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
  })
  const AudioCtx = window.AudioContext
  // 尝试直接建 16k 上下文(Chrome/Edge 支持);不支持则用默认采样率,stop 时降采样
  let ctx: AudioContext
  try {
    ctx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE })
  } catch {
    ctx = new AudioCtx()
  }
  const source = ctx.createMediaStreamSource(stream)
  // ScriptProcessor 已 deprecated 但兼容全绿;4096 缓冲约 0.25s@16k,延迟可接受
  const processor = ctx.createScriptProcessor(4096, 1, 1)
  const chunks: Int16Array[] = []

  processor.onaudioprocess = event => {
    chunks.push(floatToInt16(event.inputBuffer.getChannelData(0)))
  }
  source.connect(processor)
  // ScriptProcessor 需接 destination 才在部分浏览器触发回调(用零增益器防回声外放)
  const mute = ctx.createGain()
  mute.gain.value = 0
  processor.connect(mute)
  mute.connect(ctx.destination)

  let closed = false
  const teardown = () => {
    if (closed) return
    closed = true
    processor.onaudioprocess = null
    source.disconnect()
    processor.disconnect()
    mute.disconnect()
    stream.getTracks().forEach(track => track.stop())
    ctx.close().catch(() => {})
  }
  const collect = (): Int16Array => {
    const total = chunks.reduce((sum, c) => sum + c.length, 0)
    const merged = new Int16Array(total)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.length
    }
    return merged
  }

  return {
    stop: async () => {
      // 等待在途音频事件循环落地(最后一帧常见于 stop 前瞬间)
      await new Promise(resolve => setTimeout(resolve, 60))
      const pcm = resample(collect(), ctx.sampleRate, TARGET_SAMPLE_RATE)
      teardown()
      return new Blob([pcmToWav(pcm, TARGET_SAMPLE_RATE)], { type: 'audio/wav' })
    },
    cancel: () => {
      teardown()
    },
  }
}
