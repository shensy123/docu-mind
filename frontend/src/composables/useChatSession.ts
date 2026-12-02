import type { BasicSession, SessionItem } from '@/types/chat'
import { DEMO_SEED_SESSIONS, demoActive } from '@/api/demoStream'

// DM 演示模式第三轮(2026-11-25):demoActive 时会话读写整体切换 demo_chat_session_* 演示键——
// 真实 chat_session_* 零读写,访客的演示操作不污染本地真实数据;
// 演示列表首次读取时播种预置会话(侧栏即有演示数据),「全部删除」移除演示键后刷新可重新播种

// 演示键首次读取时播种预置会话(列表+各会话详情)
const seedDemoSessions = () => {
  const list: BasicSession[] = DEMO_SEED_SESSIONS.map(({ id, title, modelKey, updatedAt }) => ({
    id,
    title,
    modelKey,
    updatedTime: new Date(updatedAt),
    createdAt: new Date(updatedAt),
  }))
  localStorage.setItem('demo_chat_session_list', JSON.stringify(list))
  for (const seed of DEMO_SEED_SESSIONS) {
    localStorage.setItem(
      `demo_chat_session_item_${seed.id}`,
      JSON.stringify({
        id: seed.id,
        title: seed.title,
        modelKey: seed.modelKey,
        updatedTime: seed.updatedAt,
        createdAt: seed.updatedAt,
        messages: seed.messages.map(message => ({ ...message, time: seed.updatedAt })),
      })
    )
  }
  return list
}

const demoListKey = () => localStorage.getItem('demo_chat_session_list')

// 各函数内联 demo 分支(而非工厂级一次性判定):store 在 probe 完成前就会初始化,
// demoActive 是运行期翻转的,必须每次调用时判定才能接住切换瞬间

export function useChatSession() {
  const CHAT_SESSION_LIST = 'chat_session_list'
  const CHAT_SESSION_ITEM = 'chat_session_item'

  const getSessionList = (): BasicSession[] => {
    // 演示分支:读演示键,不存在则播种预置会话(侧栏即有演示数据)
    if (demoActive.value) {
      const raw = demoListKey()
      return raw ? JSON.parse(raw) : seedDemoSessions()
    }
    const data = localStorage.getItem(CHAT_SESSION_LIST) // 从本地存储中获取会话列表数据
    return data ? JSON.parse(data) : []
  }

  const saveSessionList = (sessions: BasicSession[]) => {
    localStorage.setItem(
      demoActive.value ? 'demo_chat_session_list' : CHAT_SESSION_LIST,
      JSON.stringify(sessions)
    )
  }

  const updateSessionList = (sessionId: string) => {
    let sessions = getSessionList()
    sessions = sessions.filter(s => s.id !== sessionId)
    saveSessionList(sessions)
  }

  const getSession = (sessionId: string): SessionItem | null => {
    const key = demoActive.value
      ? `demo_chat_session_item_${sessionId}`
      : `${CHAT_SESSION_ITEM}_${sessionId}`
    const data = localStorage.getItem(key)
    return data ? JSON.parse(data) : null
  }

  const saveSession = (sessionId: string, session: SessionItem) => {
    const key = demoActive.value
      ? `demo_chat_session_item_${sessionId}`
      : `${CHAT_SESSION_ITEM}_${sessionId}`
    localStorage.setItem(key, JSON.stringify(session))
  }

  // 移除会话
  const removeSession = (sessionId: string) => {
    const key = demoActive.value
      ? `demo_chat_session_item_${sessionId}`
      : `${CHAT_SESSION_ITEM}_${sessionId}`
    localStorage.removeItem(key)
  }

  return {
    getSessionList,
    saveSessionList,
    updateSessionList,
    getSession,
    saveSession,
    removeSession,
  }
}

export function useSessionList() {
  const CHAT_SESSION_LIST = 'chat_session_list'

  const getSessionList = (): BasicSession[] => {
    // 演示分支:读演示键,不存在则播种(同 useChatSession)
    if (demoActive.value) {
      const raw = demoListKey()
      return raw ? JSON.parse(raw) : seedDemoSessions()
    }
    const data = localStorage.getItem(CHAT_SESSION_LIST) // 从本地存储中获取会话列表数据
    return data ? JSON.parse(data) : []
  }

  const setSessionList = (sessions: BasicSession[]) => {
    localStorage.setItem(
      demoActive.value ? 'demo_chat_session_list' : CHAT_SESSION_LIST,
      JSON.stringify(sessions)
    )
  }

  const destroySessionList = () => {
    // 演示分支:移除演示列表键(下次读取/刷新时重新播种预置演示会话)
    localStorage.removeItem(demoActive.value ? 'demo_chat_session_list' : CHAT_SESSION_LIST)
  }

  return {
    getSessionList,
    setSessionList,
    destroySessionList,
  }
}

export function useSession() {
  const CHAT_SESSION_ITEM = 'chat_session_item'

  const getSession = (id: string): SessionItem | null => {
    const key = demoActive.value ? `demo_chat_session_item_${id}` : `${CHAT_SESSION_ITEM}_${id}`
    const data = localStorage.getItem(key)
    return data ? JSON.parse(data) : null
  }

  const setSession = (session: SessionItem) => {
    const key = demoActive.value
      ? `demo_chat_session_item_${session.id}`
      : `${CHAT_SESSION_ITEM}_${session.id}`
    localStorage.setItem(key, JSON.stringify(session))
  }

  const destroySession = (id: string) => {
    const key = demoActive.value ? `demo_chat_session_item_${id}` : `${CHAT_SESSION_ITEM}_${id}`
    localStorage.removeItem(key)
  }

  return {
    getSession,
    setSession,
    destroySession,
  }
}
