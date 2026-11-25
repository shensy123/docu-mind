// F2 多模态消息转换单测(夜循环试点①):带图转 content array;无图逐字段一致(零回归)
import { describe, expect, it } from 'vitest'
import type { ChatImageData, ChatMessage } from '@/types/chat'
import { toOpenAIMessage, toOpenAIMessages } from '../multimodal'

const image = (id: string): ChatImageData => ({
  id,
  name: `${id}.jpg`,
  dataUrl: `data:image/jpeg;base64,${id}`,
})

describe('toOpenAIMessage', () => {
  it('带图 user 消息转 content array(text 段在前,图片段随后)', () => {
    const message: ChatMessage = {
      role: 'user',
      content: '这是什么',
      images: [image('a'), image('b')],
    }
    const result = toOpenAIMessage(message)
    expect(result.role).toBe('user')
    if (typeof result.content === 'string') throw new Error('应为数组')
    expect(result.content).toHaveLength(3)
    expect(result.content[0]).toEqual({ type: 'text', text: '这是什么' })
    expect(result.content[1]).toEqual({
      type: 'image_url',
      image_url: { url: 'data:image/jpeg;base64,a' },
    })
  })

  it('无图消息输出与 {role, content} 逐字段一致(零回归)', () => {
    const message: ChatMessage = { role: 'user', content: '你好' }
    expect(toOpenAIMessage(message)).toEqual({ role: 'user', content: '你好' })
  })

  it('assistant 消息即使误带 images 字段也不转(防御:仅 user 消息可带图)', () => {
    const message = {
      role: 'assistant',
      content: '回复',
      images: [image('x')],
    } as ChatMessage
    expect(toOpenAIMessage(message)).toEqual({ role: 'assistant', content: '回复' })
  })

  it('空文案纯图消息:text 段为空串仍保留(OpenAI 协议要求)', () => {
    const message: ChatMessage = { role: 'user', content: '', images: [image('a')] }
    const result = toOpenAIMessage(message)
    if (typeof result.content === 'string') throw new Error('应为数组')
    expect(result.content[0]).toEqual({ type: 'text', text: '' })
  })
})

describe('toOpenAIMessages 整组转换', () => {
  it('混合组保持顺序,带图/无图共存', () => {
    const messages: ChatMessage[] = [
      { role: 'user', content: '看图', images: [image('a')] },
      { role: 'assistant', content: '图里有猫' },
      { role: 'user', content: '谢谢' },
    ]
    const result = toOpenAIMessages(messages)
    expect(result).toHaveLength(3)
    expect(typeof result[0]?.content).toBe('object')
    expect(result[1]).toEqual({ role: 'assistant', content: '图里有猫' })
    expect(result[2]).toEqual({ role: 'user', content: '谢谢' })
  })
})
