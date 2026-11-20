// F2 图片上传(夜循环试点① 2026-11-21):图片压缩 + OpenAI vision 消息格式转换。
// 溯源:任务书 §一 F2;方案 §三 F2——转换在前端发送前完成,bff 侧零改动透传(SSE/透传头全链不动)。
// 约束:无图消息转换结果与原格式逐字节一致(零回归);压缩=canvas 长边 1024/JPEG q0.8(localStorage 容量与视觉模型计费双防线)。
import type { ChatImageData, ChatMessage } from '@/types/chat'

/** 单图压缩上限:长边像素(JPEG 重绘) */
const MAX_EDGE = 1024
/** JPEG 质量 */
const QUALITY = 0.8
/** 单次发送图片数上限(成本与气泡排版防线) */
export const MAX_IMAGES_PER_SEND = 3

/** File → 压缩 dataUrl(HTMLImageElement 解码 + canvas 重绘)。onerror 由调用方兜底提示。 */
export const compressImage = (file: File): Promise<ChatImageData> =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('canvas 不可用')
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        resolve({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          dataUrl: canvas.toDataURL('image/jpeg', QUALITY),
        })
      } catch (error) {
        reject(error instanceof Error ? error : new Error('图片压缩失败'))
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(`图片读取失败: ${file.name}`))
    }
    img.src = url
  })

/** OpenAI 兼容多模态消息段(content array 中的图片项) */
interface OpenAIContentPart {
  type: 'text' | 'image_url'
  text?: string
  image_url?: { url: string }
}

interface OpenAIMessage {
  role: 'user' | 'assistant' | 'system'
  content: string | OpenAIContentPart[]
}

/**
 * 会话消息 → OpenAI 发送格式:带图 user 消息转 content array(text 段 + image_url 段),
 * 其余消息原样透传——无图时输出与 {role, content} 逐字段一致(零回归,bff 无感知)。
 */
export const toOpenAIMessage = (message: ChatMessage): OpenAIMessage => {
  if (message.role === 'user' && message.images?.length) {
    const parts: OpenAIContentPart[] = [{ type: 'text', text: message.content }]
    for (const image of message.images) {
      parts.push({ type: 'image_url', image_url: { url: image.dataUrl } })
    }
    return { role: 'user', content: parts }
  }
  return { role: message.role, content: message.content }
}

/** 整组转换(requestReply 的 history map 用) */
export const toOpenAIMessages = (messages: ChatMessage[]): OpenAIMessage[] =>
  messages.map(toOpenAIMessage)
