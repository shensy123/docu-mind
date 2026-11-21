export interface BasicSession {
  id: string
  title: string
  updatedTime?: Date
  pinned?: boolean // 六件套①:置顶标记(旧会话 JSON 无此键解析为 undefined,视为未置顶,免迁移)
  createdAt?: Date // 六件套⑥:详情对话框创建时间(旧数据无此键回退首条消息时间)
}

/** 聊天图片附件(F2,夜循环试点①):存压缩后 dataUrl(JPEG),随消息持久化于 localStorage */
export interface ChatImageData {
  id: string
  name: string
  dataUrl: string
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  time?: Date
  reasoning?: string | undefined
  error?: boolean // 是否是错误消息
  interrupted?: boolean // 是否被中断
  images?: ChatImageData[] // F2:用户消息可带图(可选字段,旧会话 JSON 无此键照常解析)
}

export interface SessionItem extends BasicSession {
  messages: ChatMessage[]
  modelKey: string
}
