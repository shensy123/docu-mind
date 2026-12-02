// 会话/消息状态收敛于此,useConversationChat 与 Conversation 组件消费。
// 溯源:任务 02(注释体系存量收敛一期,头注四要素核对补齐)
// 注:旧 store/chat.ts(SessionChat 体系的退役 store)已于 2026-09-08 归档至 _archive/L2-退役聊天实现/gen3-sessionChat/;
// 两者曾共用同一套 localStorage key(chat_session_*),归档后本 store 是唯一读写方。
import type { BasicSession, ChatMessage, SessionItem } from '@/types/chat'
import { useSessionList, useSession } from '@/composables/useChatSession'
import { useAiModel } from '@/composables/useAiModel'
import { demoActive } from '@/api/demoStream'

const { getSessionList, setSessionList, destroySessionList } = useSessionList()
const { getSession, setSession, destroySession } = useSession()

// 5a-3 防御(批5a 复测缺陷①):级联选择器首版未关 emitPath,曾把路径数组写入 modelKey 并随会话落盘;
// 三处外部赋值点统一归一取末段叶子,空值回落内置默认——脏数据被读取/覆盖时自动洗净
const normalizeModelKey = (key: string | string[] | undefined | null): string => {
  const leaf = Array.isArray(key) ? key[key.length - 1] : key
  return leaf || 'qwen3.8-flash'
}

export const useConversationStore = defineStore('conversation', () => {
  // U8(批3.5):toast 展示人类可读 label(「供应商名｜模型展示名」),内部复合键 custom:xxx:yyy 不再出现在文案
  const { modelList } = useAiModel()
  const sessionList = ref<BasicSession[]>(getSessionList() || [])
  const currentSession = ref<SessionItem>({} as SessionItem)
  const currentModelKey = ref<string>('qwen3.8-flash')
  const isTemporary = ref<boolean>(false)

  // 无会话 id(空/临时态)时不写 localStorage,避免 chat_session_item_undefined 键
  // R1 防御(夜循环试点① F2):base64 图片可能超 localStorage 配额——逐条剥离最早带图消息的图片重试,
  // 仍失败则提示(当次会话内存中图片仍可见,刷新后丢失;发送给 AI 不受影响)
  const persistCurrent = () => {
    if (!currentSession.value.id) return
    try {
      setSession(currentSession.value)
    } catch {
      let stripped = false
      for (const message of currentSession.value.messages || []) {
        if (!message.images?.length) continue
        // exactOptionalPropertyTypes 下用 delete 移除可选属性(而非 = undefined 赋值)
        delete message.images
        stripped = true
        try {
          setSession(currentSession.value)
          break
        } catch {
          continue // 剥一组仍超配额,继续剥下一组
        }
      }
      if (stripped) {
        ElMessage.warning('本地存储空间不足，最早的图片未能持久保存（刷新后不可见）')
      } else {
        ElMessage.warning('本地存储空间不足，本会话未能完整保存')
      }
    }
  }

  const openEmptySession = () => {
    if (!currentSession.value.id) return
    currentSession.value = {} as SessionItem
    currentModelKey.value = 'qwen3.8-flash'
    isTemporary.value = false // 2026-11-05 修复：临时标记无重置点，开新会话后残留 true 导致新会话被误标
  }

  // DM 演示模式第三轮:probe 在组件挂载后异步翻转 demoActive——翻转瞬间用演示键重载列表
  // (store 初始化早于 probe 完成时,初次读的是真实键;切换后视图立即换成演示会话,真实键零写入)
  watch(demoActive, active => {
    if (!active) return
    sessionList.value = getSessionList()
    if (currentSession.value.id) openEmptySession()
  })

  const openSession = (id: string) => {
    const session = getSession(id)
    currentSession.value = session || ({} as SessionItem)
    currentModelKey.value = normalizeModelKey(session?.modelKey)
    isTemporary.value = false // 打开既有会话即离开临时态（2026-11-05）
  }

  // 六件套①:置顶切换——列表项与当前会话(若同一条)同步落盘,置顶组渲染由 CvMenu 分组逻辑处理
  const togglePinned = (id: string) => {
    const session = sessionList.value.find(item => item.id === id)
    if (!session) return
    session.pinned = !session.pinned
    setSessionList(sessionList.value)

    if (currentSession.value.id === id) {
      currentSession.value.pinned = session.pinned
      persistCurrent()
    }

    ElMessage({ type: 'success', message: session.pinned ? '已置顶' : '已取消置顶' })
  }

  const updateSessionName = (id: string, name: string) => {
    const session = sessionList.value.find(item => item.id === id)
    if (!session) return
    session.title = name
    setSessionList(sessionList.value)

    // 目标会话的 item 存储同步更新(详情对话框等从 chat_session_item_ID 读取;
    // 此前只写列表与当前会话,目标 item 停留旧名——"详情不同步"根因)
    const target = getSession(id)
    if (target) {
      target.title = name
      setSession(target)
    }

    // 仅当改名对象就是当前打开的会话才同步当前视图(同 togglePinned 守卫写法;
    // 此前无条件覆盖 currentSession,空白新会话窗口标题被误改——"影响新会话标题"根因)
    if (currentSession.value.id === id) {
      currentSession.value.title = name
      persistCurrent()
    }

    ElMessage({ type: 'success', message: '更改成功' })
  }

  const deleteSession = (id: string) => {
    sessionList.value = sessionList.value.filter(item => item.id !== id)

    setSessionList(sessionList.value)
    destroySession(id)

    if (currentSession.value.id === id) {
      openEmptySession()
    }

    ElMessage({ type: 'success', message: '删除成功' })
  }

  const deleteAllSessions = () => {
    sessionList.value.forEach(({ id }) => {
      destroySession(id)
    })
    destroySessionList()

    sessionList.value = []
    currentSession.value = {} as SessionItem
    currentModelKey.value = 'qwen3.8-flash'

    ElMessage({ type: 'success', message: '全部删除成功' })
  }

  const onTemporarySession = () => {
    isTemporary.value = true
    openEmptySession()
  }

  const createSession = (session: SessionItem) => {
    session.createdAt ||= new Date() // 六件套⑥:创建时间落盘(旧数据无字段,详情回退首条消息时间)
    const { messages: _messages, ...rest } = session
    sessionList.value.unshift(rest)
    currentSession.value = session
    currentModelKey.value = normalizeModelKey(session.modelKey)

    setSessionList(sessionList.value)
    persistCurrent()
  }

  const updateModelKey = (modelKey: string) => {
    currentModelKey.value = normalizeModelKey(modelKey)
    currentSession.value.modelKey = normalizeModelKey(modelKey)

    persistCurrent()
    const label = modelList.value.find(item => item.modelKey === modelKey)?.label
    ElMessage({ type: 'success', message: `已切换模型：${label || modelKey}` })
  }

  const addMessage = (message: ChatMessage) => {
    const lastTime = message.time || new Date()

    const session = sessionList.value.find(item => item.id === currentSession.value.id)
    if (session) {
      session.updatedTime = lastTime
    }

    currentSession.value.messages ||= []
    currentSession.value.messages.push(message)
    currentSession.value.updatedTime = lastTime

    setSessionList(sessionList.value)
    persistCurrent()
  }

  const deleteMessage = (idx: number) => {
    currentSession.value.messages ||= []
    const length = currentSession.value.messages.length || -1
    if (length < 0) return
    currentSession.value.messages.splice(idx, 1)

    if (idx === length - 1) {
      const lastMsg = currentSession.value.messages.at(-1)
      const lastTime = lastMsg?.time || new Date()
      const session = sessionList.value.find(item => item.id === currentSession.value.id)
      currentSession.value.updatedTime = lastTime
      if (session) {
        session.updatedTime = lastTime
        setSessionList(sessionList.value)
      }
    }

    persistCurrent()
    ElMessage({ type: 'success', message: '删除成功' })
  }

  return {
    sessionList,
    currentSession,
    currentModelKey,
    isTemporary,
    openEmptySession,
    openSession,
    togglePinned,
    updateSessionName,
    deleteSession,
    deleteAllSessions,
    onTemporarySession,
    createSession,
    updateModelKey,
    addMessage,
    deleteMessage,
  }
})
