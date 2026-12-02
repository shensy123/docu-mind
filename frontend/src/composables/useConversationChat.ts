// 现役聊天编排层:发送/停止/重试/流式状态管理(自 ChatPanel 抽出),会话读写走 store/conversation.ts。
// 溯源:任务 02(注释体系存量收敛一期,头注四要素核对补齐);演示模式任务(2026-11-25)加 demoActive 本地模拟分支
// 拍板:流式中途切会话为合法操作——旧请求跑完,回复由 activeSessionId 守卫丢弃(不中断新会话)
// 约束:abortController 生命周期封闭于本层,onScopeDispose 自动中止在途请求;组件只消费返回的 api
import type { ChatImageData, ChatMessage, SessionItem } from '@/types/chat'
import { chatQwenStream } from '@/api/chat'
import { demoActive, DEMO_MODEL_KEY, runDemoStream } from '@/api/demoStream'
import { resolveModelRouting, useAiModel } from '@/composables/useAiModel'
import { toOpenAIMessage } from '@/nightlab/multimodal'
import { useConversationStore } from '@/store/conversation'
import { useProviderStore } from '@/store/provider'

const systemMessage: ChatMessage = { role: 'assistant', content: '你是一位乐于助人的助手。' }

export function useConversationChat(store: ReturnType<typeof useConversationStore>) {
  // 访客自配供应商(批3):当前模型为访客模型时随请求透传,内置模型 passthrough=null 走 env 默认(零回归)
  const providerStore = useProviderStore()
  // F3(夜循环试点①):当前模型能力标签(软提示用,store 未暴露 modelList 故此处自取)
  const { modelList } = useAiModel()

  const inputText = ref('')
  const isStreaming = ref(false)
  const streamText = ref('')
  const streamReasoning = ref('')
  const errorMsg = ref('')
  const firstMessage = ref(true)

  let abortController: AbortController | null = null
  // 本次流式请求所属会话 id,用于把回复追加回正确的会话(防止流式中途切换会话导致串台)
  let activeSessionId = ''

  const resetStreamData = () => {
    isStreaming.value = false
    streamText.value = ''
    streamReasoning.value = ''
    abortController = null
    // 注意:不在此清 activeSessionId。commitReply 在 onComplete/onError 之后检查
    // canCommitReply(currentSession.id === activeSessionId),若提前清空会导致回复永远被丢弃。
    // 串台守卫由「切会话后 currentSession.id 变化」天然保证,activeSessionId 在下一次 requestReply 时覆盖。
  }

  // 复测⑥(批5a):会话标题=截断派优化版(业界主流,ChatGPT/DeepSeek 同派)——
  // 首句优先(首换行前)+去 markdown 行首标记与行内代码/强调符+20 字截断(原 10 字过短致「用 markdown...」类残句)
  const buildTitle = (msg: string) => {
    const firstLine = msg.split('\n').find(line => line.trim()) || ''
    const clean = firstLine
      .replace(/^\s*(#{1,6}\s+|>\s*|[-*+]\s+|\d+[.)]\s+)/, '') // 行首块级标记(标题/引用/列表)
      .replace(/[`*]/g, '') // 行内代码/强调符
      .trim()
    return clean.length > 20 ? `${clean.slice(0, 20)}...` : clean
  }

  const genarateSessionId = () => Math.random().toString(36).slice(2, 9)

  // 流式传输中切会话是合法操作:让旧请求跑完,但回复丢弃到新会话外(activeSessionId 守卫)
  const canCommitReply = () => store.currentSession.id === activeSessionId

  const requestReply = async () => {
    const messages = store.currentSession.messages || []
    // F2(夜循环试点①):带图 user 消息经 toOpenAIMessage 转 content array,无图消息输出与 {role, content} 一致(零回归)
    const historyMessages = messages
      .filter(({ error, interrupted }) => !error && !interrupted)
      .map(toOpenAIMessage)
    const requestMessages = [systemMessage, ...historyMessages]

    isStreaming.value = true
    activeSessionId = store.currentSession.id

    const replayMessage: ChatMessage = { role: 'assistant', content: '', reasoning: undefined }
    const callbacks = {
      onToken: (token: string) => {
        streamText.value += token
      },
      onReasoning: (reasoning: string) => {
        streamReasoning.value += reasoning
      },
      onComplete: (fullText: string) => {
        replayMessage.content = fullText || streamText.value
        replayMessage.reasoning = streamReasoning.value || undefined
        resetStreamData()
      },
      onError: (error: string) => {
        errorMsg.value = error
        if (streamText.value) {
          replayMessage.content = `${streamText.value}\n\n[回复中断]`
          replayMessage.reasoning = streamReasoning.value || undefined
          replayMessage.interrupted = true
        } else {
          replayMessage.content = `❌ 请求失败: ${error}`
          replayMessage.error = true
        }
        resetStreamData()
      },
    }

    abortController = new AbortController()
    // 演示模式已激活时跳过网络请求,直接本地模拟流(避免每次发送都先撞一次 404);
    // 首次激活由 chatQwenStream 内的 404/网络错误检测完成,本地后端正常时本分支不触发
    if (demoActive.value) {
      await runDemoStream(requestMessages, callbacks, abortController.signal)
    } else {
      // 复合 key 解析:访客模型→真实模型 id + 透传三元组;内置模型原样(请求形态与改造前一致)
      const routing = resolveModelRouting(store.currentModelKey, providerStore.providers)
      await chatQwenStream(
        requestMessages,
        callbacks,
        routing.modelKey,
        abortController.signal,
        routing.passthrough
      )
    }
    replayMessage.time = new Date()
    return replayMessage
  }

  const commitReply = (replayMessage: ChatMessage) => {
    // 空回复(如停止/中断后)与串台回复都不落库
    if (replayMessage.content && canCommitReply()) {
      store.addMessage(replayMessage)
    }
  }

  // F2(夜循环试点①):sendMessage 可携带压缩后图片;有图无文也允许发送(视觉模型纯图提问)
  const sendMessage = async (images?: ChatImageData[]) => {
    const sendText = inputText.value.trim()
    const sendImages = images?.length ? images : undefined
    if ((!sendText && !sendImages) || isStreaming.value) return

    // F3 软提示:当前模型无视觉标签时提醒(启发式不硬拦,误拦比漏发伤体验)
    if (sendImages) {
      const model = modelList.value.find(item => item.modelKey === store.currentModelKey)
      if (model?.capabilities && !model.capabilities.vision) {
        ElMessage.warning('当前模型可能不支持图片，或无法解析图片内容')
      }
    }

    inputText.value = ''
    errorMsg.value = ''

    const userMsg: ChatMessage = {
      role: 'user',
      content: sendText,
      time: new Date(),
      images: sendImages,
    }

    // 发送前演示标记快照:发完后由 false 变 true = 本次请求中途才切进演示模式
    // (chat 404/网络错误触发激活,store 的 watch 清空了当前会话,回复按串台守卫会被丢弃)
    const wasDemo = demoActive.value

    if (firstMessage.value) {
      const newSessionData: SessionItem = {
        id: genarateSessionId(),
        title: buildTitle(sendText),
        // 演示态会话不挂真实模型名(验收修改第10条:回复是预置内容,与所选模型无关)
        modelKey: demoActive.value ? DEMO_MODEL_KEY : store.currentModelKey,
        updatedTime: new Date(),
        messages: [userMsg],
      }
      store.createSession(newSessionData)
      firstMessage.value = false
    } else {
      store.addMessage(userMsg)
    }

    const replayMessage = await requestReply()

    // 中途激活(验收修改第17条):watch 已把会话清空、回复无处落——在演示键重建会话补全这次问答,
    // 界面不再跳回欢迎页丢消息;激活前旧会话里的那条用户消息保留(如实记录,不回删真实数据)。
    // 空回复不落(复验补修E5③):中途激活后立刻点停止会产出一条助手空消息,与 commitReply 判空对齐
    if (!wasDemo && demoActive.value) {
      const newSessionData: SessionItem = {
        id: genarateSessionId(),
        title: buildTitle(sendText),
        modelKey: DEMO_MODEL_KEY,
        updatedTime: new Date(),
        messages: replayMessage.content ? [userMsg, replayMessage] : [userMsg],
      }
      store.createSession(newSessionData)
      return
    }
    commitReply(replayMessage)
  }

  const stopStreaming = () => {
    abortController?.abort()

    if (streamText.value && canCommitReply()) {
      const interruptedMessage: ChatMessage = {
        role: 'assistant',
        content: `${streamText.value}\n\n[已停止生成]`,
        reasoning: streamReasoning.value || undefined,
        interrupted: true,
      }
      store.addMessage(interruptedMessage)
    }
    resetStreamData()
  }

  const retryMessage = async (idx: number) => {
    // 发送前演示标记快照(复验补修E5②:重试路径补验收修改第17条的处理——原实现只盖 sendMessage,
    // 重试时中途切进演示,回复同样被串台守卫丢弃、界面跳回欢迎页)
    const wasDemo = demoActive.value
    store.deleteMessage(idx)
    // 快照删除失败消息后的会话:中途激活时 watch 会清空当前会话,补答块按快照在演示键重建
    // (激活前的删除已如实落真实键,不回改)。toValue 取 store ref 的值——本文件 Ref 在 .ts
    // 不自动解包是已知存量,快照只引用不深拷:watch 的清空是换对象引用,不会改到旧对象
    const snapshot = toValue(store.currentSession)
    const replayMessage = await requestReply()
    if (!wasDemo && demoActive.value) {
      const newSessionData: SessionItem = {
        id: genarateSessionId(),
        title: snapshot.title,
        modelKey: DEMO_MODEL_KEY,
        updatedTime: new Date(),
        messages: [...(snapshot.messages || []), ...(replayMessage.content ? [replayMessage] : [])],
      }
      store.createSession(newSessionData)
      return
    }
    commitReply(replayMessage)
  }

  // 切换会话/新建空会话时重置输入与流式态;流式进行中的 id 变更(首条建会话)不打断,由请求方自守卫
  watch(
    () => store.currentSession.id,
    () => {
      if (isStreaming.value) return
      inputText.value = ''
      errorMsg.value = ''
      resetStreamData()
      firstMessage.value = !store.currentSession.messages?.length
    }
  )

  // 卸载时中止在途流式请求(composable 作用域内自动注册,调用方无需处理)
  onScopeDispose(() => abortController?.abort())

  return {
    inputText,
    isStreaming,
    streamText,
    streamReasoning,
    errorMsg,
    firstMessage,
    sendMessage,
    stopStreaming,
    retryMessage,
  }
}
