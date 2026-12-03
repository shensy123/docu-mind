// 演示模式本地模拟流:后端不在线(线上静态部署/构建预览)时用预置问答顶替真实模型,
// 回调形态对齐 chat.ts 的 StreamCallbacks(text/reasoning/onComplete),复用现有流式渲染与中断交互。
// 溯源:DM 线上演示模式任务(2026-11-25);预置内容取自项目真实情况,思考过程显式标注为预置,不冒充真实模型
// 约束:不引入新依赖;demoActive 为模块级标记,页面刷新即复位(后端恢复后行为随之恢复)
// 验收修改(2026-11-25 第二批):示例回答按回执 A 事实核对替换(修正豆包/密钥/事件类型等 7 处说法);
// 预置会话标题加「示例」、modelKey 改非真实模型、会话 3 换中性内容(去内部待办与未立项方向)
// 复验补修(2026-11-26):E2 示例问题改回在当前会话直接发送;E3 重探不再先关演示标记;E6 会话 3 末句中性化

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

// 示例问题与预置回答(各 150~300 字,内容为项目真实情况;定位口径=会记事的 AI 聊天助手,不提文档问答/主题)
export const DEMO_QUESTIONS: DemoQA[] = [
  {
    question: '这个项目做了什么？',
    reasoning:
      '（演示模式的预置思考过程）先定位问题对应的板块：项目定位与结构，再提取 frontend 与 bff 的分工，最后用一句话收束。',
    answer:
      'docu-mind 是一个会记事的 AI 聊天助手：你可以在这里与通义千问、DeepSeek、Kimi、GLM、MiniMax 等 10 个内置模型对话交流，也可以自己配置其他供应商；会话记录统一管理、随时翻阅；聊出的内容和结论可以总结落档，沉淀为 markdown 文档长期留存，归档后的文件支持文件夹管理、查看、编辑与回收站删除。前端是 Vue 3 + TypeScript，后端 bff 负责代理各家模型，内置模型的密钥只放在后端、不进浏览器。',
  },
  {
    question: '流式输出是怎么实现的？',
    reasoning:
      '（演示模式的预置思考过程）这个问题要看两端：bff 如何包装 SSE 事件，前端如何解析与渲染，再补上中断机制。',
    answer:
      '后端把模型返回的增量内容包装成 SSE 事件（type 为 reasoning、text、finish、error，正常结束时以 [DONE] 收尾）逐块下发；前端用原生 fetch 读取 ReadableStream，按行解析 data: 前缀的 JSON 事件，把 text 增量拼进当前气泡形成打字机效果，reasoning 则单独折叠展示思考过程。中断基于 AbortController：停止时保留已输出部分并把消息标记为已中断。',
  },
  {
    question: '会话数据是怎么组织的？',
    reasoning:
      '（演示模式的预置思考过程）分层回答：前端 localStorage 持久化一套，后端 SQLite 预留一套，说清各自角色即可。',
    answer:
      '前端持久化以 localStorage 为主：会话列表存在 chat_session_list，每个会话的完整消息存在 chat_session_item_ 前缀的独立键里，由 useChatSession 统一做增删改查，Pinia 的 conversation store 负责运行时状态。后端另有一套 /sessions REST 接口把数据落到 SQLite，作为后续切换到服务端存储的预留方案。',
  },
  {
    question: '模型接入与切换是怎么做的？',
    reasoning:
      '（演示模式的预置思考过程）沿一条请求走：前端清单与选择 → bff 映射 → 供应商调用，最后补充访客自配能力。',
    answer:
      '前端有一份内置模型清单 AI_MODEL_LIST，由 useAiModel 把它和访客自配的供应商模型合并成下拉候选；当前选中的模型记在会话状态里，随消息发到 bff。内置模型由 bff 侧的 modelConfigs 映射渠道，统一经阿里百炼的 OpenAI 兼容端点、用 OpenAI SDK 调用；访客自配的供应商则由 bff 按请求头直连。自配的密钥存在访客自己的浏览器里，随请求发给 bff，bff 只在内存里使用、不落盘。',
  },
]

// 自由输入的兜底回复:说明演示模式只准备了示例问题的回答,并引导点输入区上方右侧的问题胶囊。
// 第三轮小修第2条:说法对「胶囊还在」与「四条问完胶囊已消失」两种情况都成立——括注说明问过的
// 不再显示、换会话/新建会话会重现,当前会话看不到时指引依然可执行
const FALLBACK_REPLY =
  '演示模式说明：这个线上演示站没有部署后端服务，只预置了几个示例问题的回答。点击输入框上方右侧的问题胶囊，可以看到完整的流式输出效果（问过的不再显示，换个会话或新建会话会重新出现）。想要真实对话，请在本地运行后端（bff）后刷新页面。'

// 演示模式标记:进页探测(probeBackend)或聊天请求 404/网络错误(api/chat.ts)时置 true
export const demoActive = ref(false)

export const activateDemoMode = () => {
  demoActive.value = true
}

// 进页探测:GET /api/sessions(经 vite proxy 转发到 bff GET /sessions)——
// 404/502/503 或网络失败 = 当前环境没有后端 → 提前激活演示模式,让界面进页即呈现演示标识与介绍弹窗。
// 后端在线则返回 200 无副作用;与 api/chat.ts 内的首发检测互为补充,失败不阻塞任何功能。
// App.vue 启动即调(全路由生效,/files 等非对话页也能激活);CvPanel 再调属幂等
let probePromise: Promise<void> | null = null

export function probeBackend(): Promise<void> {
  if (demoActive.value) return Promise.resolve()
  probePromise ??= doProbe()
  return probePromise
}

// 「没有后端」的状态码:404=线上静态部署常态,502/503=vite proxy 目标不在线(本地未起 bff)
const NO_BACKEND_STATUSES = [404, 502, 503]

// 裸探测:GET /api/sessions 的状态码,网络级失败返回 null。进页探测与重新检测共用一套判定
const fetchProbeStatus = async (): Promise<number | null> => {
  try {
    const response = await fetch('/api/sessions')
    // 真实 bff 的 GET /sessions 固定返回 res.json(...)；
    // 若静态托管误将 /api/* 回退到 index.html 会返 200 text/html，等价无后端(404)
    if (response.ok) {
      const contentType = response.headers.get('content-type') || ''
      if (!contentType.toLowerCase().includes('application/json')) {
        return 404
      }
    }
    return response.status
  } catch {
    return null
  }
}

const doProbe = async () => {
  const status = await fetchProbeStatus()
  if (status === null || NO_BACKEND_STATUSES.includes(status)) {
    // 502/503 加提示(验收修改第16条):多见于本地后端没开,静默切换会让开发者误以为后端还在线;
    // 404=线上静态部署常态,不打扰访客(介绍弹窗与演示标签会说明)
    if (status !== null && status !== 404) {
      ElMessage.info(`未检测到后端服务(HTTP ${status})，已切换到演示模式`)
    }
    activateDemoMode()
  }
}

// 重新检测后端(验收修改第16条;复验补修E3 收紧):裸探测后按结果返回,全程不翻转演示标记——
// 旧实现先把标记置回 false 再探测,窗口期里的会话写入会按真实键落盘(内存列表仍是演示列表,
// 最坏把真实 chat_session_list 覆盖成演示会话)。现在探测期间照旧按演示键读写;
// 后端在线由调用方刷新页面退出(模块级标记随刷新归零),仍不在线则演示态原样保持
export const reprobeBackend = async (): Promise<boolean> => {
  const status = await fetchProbeStatus()
  return status !== null && !NO_BACKEND_STATUSES.includes(status)
}

// 等探测出结论(用于 archive 系接口分流前消竞态:子组件请求可能先于探测完成发出)。
// 从未探测(如单测环境)则立即放行,不阻塞
export const whenProbed = () => probePromise ?? Promise.resolve()

// 演示会话预置数据(第三轮):侧栏会话列表的演示内容——useChatSession 演示分支首次读取时播种,
// 存 demo_chat_session_* 键,与真实 chat_session_* 完全隔离。
// 验收修改(第14条):标题加「示例」前缀;modelKey 用非真实模型的哨兵值(数据不挂真实模型名下);
// 会话 3 换中性问答(去掉"在聊天里让 AI 落档"的虚构能力演示与内部待办,但保留与演示档案的呼应)
export interface DemoSeedSession {
  id: string
  title: string
  modelKey: string
  updatedAt: string // ISO 时间(侧栏日期分组用:1 条今天,2 条昨天)
  messages: { role: 'user' | 'assistant'; content: string; reasoning?: string }[]
}

const qa = (idx: number) => DEMO_QUESTIONS[idx]!

// 预置会话的模型哨兵值:非真实模型 key(界面不显示模型名,仅数据层与 normalizeModelKey 兼容——非空字符串原样保留)
export const DEMO_MODEL_KEY = 'demo-preset'

export const DEMO_SEED_SESSIONS: DemoSeedSession[] = [
  {
    id: 'demo-intro-note',
    title: '示例：这个项目做了什么？',
    modelKey: DEMO_MODEL_KEY,
    updatedAt: new Date().toISOString(),
    messages: [
      { role: 'user', content: qa(0).question },
      { role: 'assistant', content: qa(0).answer, reasoning: qa(0).reasoning },
    ],
  },
  {
    id: 'demo-stream-note',
    title: '示例：流式输出是怎么实现的？',
    modelKey: DEMO_MODEL_KEY,
    updatedAt: new Date(Date.now() - 3600_000 * 25).toISOString(),
    messages: [
      { role: 'user', content: qa(1).question },
      { role: 'assistant', content: qa(1).answer, reasoning: qa(1).reasoning },
    ],
  },
  {
    id: 'demo-arch-note',
    title: '示例：把讨论整理成文档',
    modelKey: DEMO_MODEL_KEY,
    updatedAt: new Date(Date.now() - 3600_000 * 26).toISOString(),
    messages: [
      { role: 'user', content: '聊出来的内容怎么变成文档？' },
      {
        role: 'assistant',
        content:
          '用标题行的「总结落档」就能把当前对话整理成一份 markdown 文档：可以先生成智能总结，也可以按结构化大纲逐节整理，保存后归入文件管理页，随时查看和编辑。文件管理页的演示库里还有几份示例文档，可以去看看落档后的效果。（演示会话：内容为预置）',
      },
    ],
  },
]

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
