// F3 模型能力标签单测(夜循环试点①):关键词规则边界 + 内置静态表优先级
import { describe, expect, it } from 'vitest'
import { BUILTIN_CAPABILITIES, detectCapabilities, resolveCapabilities } from '../modelCapabilities'

describe('detectCapabilities 关键词规则', () => {
  it('分隔符命中的视觉词元(qwen-vl / qwen2.5-vl / glm-4v)', () => {
    expect(detectCapabilities('qwen-vl-max').vision).toBe(true)
    expect(detectCapabilities('qwen2.5-vl-plus').vision).toBe(true)
    expect(detectCapabilities('glm-4v-flash').vision).toBe(true)
  })

  it('子串命中(gpt-4o / gemini / pixtral;连写 4v)', () => {
    expect(detectCapabilities('gpt-4o-mini').vision).toBe(true)
    expect(detectCapabilities('gemini-3.5-flash').vision).toBe(true)
    expect(detectCapabilities('pixtral-large').vision).toBe(true)
    expect(detectCapabilities('glm4v-plus').vision).toBe(true)
  })

  it('语音词元(omni / asr / realtime)', () => {
    expect(detectCapabilities('qwen3.8-omni-flash').audio).toBe(true)
    expect(detectCapabilities('paraformer-asr').audio).toBe(true)
    expect(detectCapabilities('glm-realtime-flash').audio).toBe(true)
  })

  it('纯文本模型不误标', () => {
    expect(detectCapabilities('deepseek-chat')).toEqual({ vision: false, audio: false })
    expect(detectCapabilities('qwen3.8-flash')).toEqual({ vision: false, audio: false })
    expect(detectCapabilities('kimi-k2')).toEqual({ vision: false, audio: false })
  })

  it('大小写不敏感', () => {
    expect(detectCapabilities('Qwen-VL-Max').vision).toBe(true)
    expect(detectCapabilities('GPT-4o').vision).toBe(true)
  })
})

describe('内置静态表优先', () => {
  it('内置 key 查表优先于关键词推断', () => {
    // qwen3.8-flash 若走关键词规则不命中 vl/omni,但静态表标注 vision=true(按官方 desc,待核)
    expect(BUILTIN_CAPABILITIES['qwen3.8-flash']?.vision).toBe(true)
    expect(resolveCapabilities('qwen3.8-flash').vision).toBe(true)
  })

  it('未登记的 key 退关键词推断', () => {
    expect(resolveCapabilities('qwen3-vl-plus').vision).toBe(true)
    expect(resolveCapabilities('unknown-model')).toEqual({ vision: false, audio: false })
  })
})
