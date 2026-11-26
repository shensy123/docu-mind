// 前端唯一聊天通道:原生 fetch 解析 bff 的 SSE 流(text/reasoning/error/finish 事件 + [DONE] 终止标记)。
// 溯源:任务 02(注释体系存量收敛一期,补头注);三代聊天实现 2026-09-10 收敛为单套 fetch 方案(归档决策);
// 批3「AI 接入可配」MVP(2026-11-18)加可选 passthrough(访客自配供应商,bff 按透传头直连,无则 env 默认);
// DM 线上演示模式任务(2026-11-25)加无后端兜底:404/网络错误自动切本地模拟流(见 demoStream.ts)
// 验收修改(2026-11-25 第二批):异常回落收紧——只在「一个字都没收到」时才进演示模式,
// 真实对话流到一半断网/后端重启照旧走报错(保留半截回复+[回复中断]),不再误切演示
// 约束:走相对路径 /chat 经 vite proxy 转发(生产同域免配置);AbortError 视为用户主动停止,转 onComplete('');
// 路径 /chat/stream(批3.5 U1 由 /chat/qwen/stream 改名);error 事件经 toUserFacingError 转人话(批3.5 D1)

import type { ChatMessage } from '@/types/chat'
import type { AiPassthrough } from '@/composables/useAiModel'
import { activateDemoMode, runDemoStream } from '@/api/demoStream'
import { toUserFacingError, type UpstreamErrorPayload } from './upstreamError'

export interface StreamCallbacks {
  onToken: (token: string) => void
  onReasoning?: (reasoning: string) => void
  onComplete: (fullText: string) => void
  onError: (error: string) => void
}

export async function chatQwenStream(
  messages: ChatMessage[],
  callbacks: StreamCallbacks,
  model = 'qwen3.8-flash',
  signal: AbortSignal,
  passthrough?: AiPassthrough | null,
  // 复验补修E4:调用方声明「不许回落演示」——落档三处生成请求(总结/草案/正文)置 true,
  // 失败照旧报错。聊天与落档共用本函数,不声明时无后端回落会把演示引导文案写进落档文本框
  noDemoFallback = false
) {
  const { onToken, onReasoning, onComplete, onError } = callbacks

  // 是否收到过任何流内容(text/reasoning)——异常回落演示的判定依据:
  // 只有「一个字都没收到」才说明后端从没接上(该进演示);收到一半再断属真实对话中断,走报错。
  // 声明在 try 外:catch 分支要读
  let receivedContent = false

  try {
    // 访客透传头:有 passthrough 才携带(钥匙随请求发 bff、仅过内存);无则请求与改造前逐字节一致
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (passthrough) {
      headers['x-ai-baseURL'] = passthrough.baseURL
      headers['x-ai-key'] = passthrough.apiKey
      headers['x-ai-model'] = passthrough.model
    }
    // 相对路径经 vite proxy('/chat') 转发到 bff（开发），生产同域部署免配置
    const response = await fetch('/chat/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify({ messages, model }),
      signal,
    })

    if (!response.ok) {
      // 404 = 线上静态部署没有后端;502/503 = vite proxy 目标不在线(本地未起 bff 的预览)。
      // 两者都是"当前环境没有后端"的信号 → 自动切入本地演示模式,不弹错误
      // 502/503 加提示(验收修改第16条):可能是后端在线但网关暂时不通,静默切换会让本地开发者困惑
      // 复验补修E4:noDemoFallback 时(落档生成)不回落,落到下方统一报错
      if ([404, 502, 503].includes(response.status) && !noDemoFallback) {
        if (response.status !== 404) {
          ElMessage.info(`未检测到后端服务(HTTP ${response.status})，已切换到演示模式`)
        }
        activateDemoMode()
        return runDemoStream(messages, callbacks, signal)
      }
      const err = (await response.json().catch(() => ({
        error: `HTTP ${response.status}`,
      }))) as UpstreamErrorPayload
      throw new Error(toUserFacingError(err))
    }

    const reader = response.body?.getReader()
    if (!reader) throw new Error('浏览器不支持流式读取')

    const decoder = new TextDecoder()
    let buffer = ''
    let fullText = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data: ')) continue

        const dataStr = trimmed.slice(6).trim()
        if (dataStr === '[DONE]') {
          onComplete(fullText)
          return
        }

        try {
          const event = JSON.parse(dataStr)

          if (event.type === 'text') {
            fullText += event.content
            receivedContent = true
            onToken(event.content)
          } else if (event.type === 'reasoning') {
            receivedContent = true
            onReasoning?.(event.content)
          } else if (event.type === 'error') {
            // D1(批3.5):error 事件带 {error, kind, hint},转人话后再上报
            onError(toUserFacingError(event as UpstreamErrorPayload))
            return
          }
        } catch {
          // 忽略解析失败的行
        }
      }
    }

    onComplete(fullText)
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      onComplete('') // 用户主动停止
      return
    }
    // 网络级失败(如 Failed to fetch/连接被拒)同样视为后端不在线 → 切入本地演示模式;
    // 仅限「一个字都没收到」(验收修改第2条):流读到一半的 TypeError 属真实对话中断,照旧报错保半截回复
    // 复验补修E4:noDemoFallback 时(落档生成)同样不回落
    if (error instanceof TypeError && !receivedContent && !noDemoFallback) {
      activateDemoMode()
      return runDemoStream(messages, callbacks, signal)
    }
    onError(error instanceof Error ? error.message : '流式请求失败')
  }
}
