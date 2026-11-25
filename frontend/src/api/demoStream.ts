// 演示模式本地模拟流:后端不在线(线上静态部署/构建预览)时用预置问答顶替真实模型,
// 回调形态对齐 chat.ts 的 StreamCallbacks(text/reasoning/onComplete),复用现有流式渲染与中断交互。
// 溯源:DM 线上演示模式任务(2026-11-25);预置内容取自项目真实情况,思考过程显式标注为预置,不冒充真实模型
// 约束:不引入新依赖;demoActive 为模块级标记,页面刷新即复位(后端恢复后行为随之恢复)

import type { StreamCallbacks } from '@/api/chat'

export interface DemoQA {
  question: string
  reasoning: string
  answer: string
}

// 最小结构消息:兼容 toOpenAIMessage 转换后的请求体(带图消息 content 为数组,取字符串)
interface DemoStreamMessage {
  role: string
  content: string | unknown[]
}

// 示例问题与预置回答(各 150~300 字,内容为项目真实情况)
export const DEMO_QUESTIONS: DemoQA[] = [
  {
    question: '这个项目做了什么？',
    reasoning:
      '（演示模式的预置思考过程，用于展示折叠交互）先定位问题对应的板块：项目定位与结构，再提取 frontend 与 bff 的分工，最后用一句话收束。',
    answer:
      'docu-mind 是一个 AI 文档问答助手 monorepo：frontend 是 Vue 3 + TypeScript 的单页应用，提供多模型聊天、会话管理、文档管理与主题切换；bff 是 Express 后端转发层，把聊天请求代理到通义千问、DeepSeek、豆包等模型，前端不持有任何密钥。整体用 npm workspaces 统一管理，并配有 husky、lint-staged、commitlint 等工程化门禁。',
  },
  {
    question: '流式输出是怎么实现的？',
    reasoning:
      '（演示模式的预置思考过程，用于展示折叠交互）这个问题要看两端：bff 如何包装 SSE 事件，前端如何解析与渲染，再补上中断机制。',
    answer:
      '后端把模型返回的增量内容包装成 SSE 事件（type 为 reasoning、text、finish，以 [DONE] 结束）逐块下发；前端用原生 fetch 读取 ReadableStream，按行解析 data: 前缀的 JSON 事件，把 text 增量拼进当前气泡形成打字机效果，reasoning 则单独折叠展示思考过程。中断基于 AbortController：停止时保留已输出部分并把消息标记为已中断。',
  },
  {
    question: '会话数据是怎么组织的？',
    reasoning:
      '（演示模式的预置思考过程，用于展示折叠交互）分层回答：前端 localStorage 持久化一套，后端 SQLite 预留一套，说清各自角色即可。',
    answer:
      '前端持久化以 localStorage 为主：会话列表存在 chat_session_list，每个会话的完整消息存在 chat_session_item_ 前缀的独立键里，由 useChatSession 统一做增删改查，Pinia 的 conversation store 负责运行时状态。后端另有一套 /sessions REST 接口把数据落到 SQLite，作为后续切换到服务端存储的预留方案。',
  },
  {
    question: '模型接入与切换是怎么做的？',
    reasoning:
      '（演示模式的预置思考过程，用于展示折叠交互）沿一条请求走：前端清单与选择 → bff 映射 → 供应商调用，最后补充访客自配能力。',
    answer:
      '前端维护一份单一模型清单 AI_MODEL_LIST，输入区的下拉选择由 useAiModel 组合式函数管理；选中的模型随消息发到 bff，由 bff 侧的 modelConfigs 映射到对应供应商（通义千问走 DashScope，DeepSeek 与豆包走 OpenAI 兼容模式），统一用 OpenAI SDK 调用。访客也可以自配供应商，密钥随请求透传、只在内存中过一遍。',
  },
]

// 自由输入的兜底回复:说明演示模式只准备了示例问题的回答,并引导点标题旁标签回看示例问题
const FALLBACK_REPLY =
  '演示模式说明：这个线上演示站没有部署后端服务，只预置了几个示例问题的回答。点击标题旁的「演示模式」标签即可查看并试用示例问题。想要真实对话，请在本地运行后端（bff）后再试。'

// 演示模式标记:进页探测(probeBackend)或聊天请求 404/网络错误(api/chat.ts)时置 true
export const demoActive = ref(false)

export const activateDemoMode = () => {
  demoActive.value = true
}

// 进页探测:GET /api/sessions(经 vite proxy 转发到 bff GET /sessions)——
// 404/502/503 或网络失败 = 当前环境没有后端 → 提前激活演示模式,让界面进页即呈现演示标识与介绍弹窗。
// 后端在线则返回 200 无副作用;与 api/chat.ts 内的首发检测互为补充,失败不阻塞任何功能
export async function probeBackend() {
  if (demoActive.value) return
  try {
    const response = await fetch('/api/sessions')
    if ([404, 502, 503].includes(response.status)) activateDemoMode()
  } catch {
    // 网络级失败(如 Failed to fetch)同样视为后端不在线
    activateDemoMode()
  }
}

const findDemoQA = (question: string) => DEMO_QUESTIONS.find(item => item.question === question)

// 可中断的等待:abort 时立即醒来,由调用方检查 signal.aborted 决定退出
const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>(resolve => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        resolve()
      },
      { once: true }
    )
  })

// 按块推送一段文本:块大小与间隔取打字机节奏(与真实流的增量观感接近)
const pushChunks = async (
  text: string,
  onChunk: (chunk: string) => void,
  chunkSize: number,
  interval: number,
  signal: AbortSignal
) => {
  for (let i = 0; i < text.length; i += chunkSize) {
    if (signal.aborted) return
    onChunk(text.slice(i, i + chunkSize))
    await sleep(interval, signal)
  }
}

// 本地模拟流:先推预置思考过程(展示折叠交互),停顿后再推正文;取最后一条字符串正文的用户消息匹配预置问答。
// 中断语义对齐 chat.ts 的 AbortError 分支:onComplete(''),由上层保留已输出内容并标记中断
export async function runDemoStream(
  messages: DemoStreamMessage[],
  callbacks: StreamCallbacks,
  signal: AbortSignal
) {
  const { onToken, onReasoning, onComplete } = callbacks
  const lastUser = [...messages].reverse().find(item => item.role === 'user')
  const question = typeof lastUser?.content === 'string' ? lastUser.content : ''
  const qa = findDemoQA(question)

  const reasoning = qa?.reasoning || ''
  const answer = qa ? qa.answer : FALLBACK_REPLY

  if (reasoning) await pushChunks(reasoning, s => onReasoning?.(s), 4, 30, signal)
  if (signal.aborted) {
    onComplete('')
    return
  }
  if (reasoning) await sleep(350, signal) // 思考结束到正文之间的小停顿
  await pushChunks(answer, onToken, 3, 35, signal)
  if (signal.aborted) {
    onComplete('')
    return
  }
  onComplete(answer)
}
