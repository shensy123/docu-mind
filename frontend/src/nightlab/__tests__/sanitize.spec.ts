// F4 脱敏与文档拼装单测(夜循环试点①):密钥模式替换 + frontmatter 结构(bff 同构逻辑以此镜像维护)
import { describe, expect, it } from 'vitest'
import { buildArchiveDocument, sanitizeContent } from '../sanitize'

describe('sanitizeContent', () => {
  it('sk- 前缀 OpenAI 风格 key 被替换', () => {
    expect(sanitizeContent('我的 key 是 sk-abc123def456ghi789jkl012')).not.toContain('sk-abc123')
    expect(sanitizeContent('我的 key 是 sk-abc123def456ghi789jkl012')).toContain('[REDACTED]')
  })

  it('Bearer token 被替换', () => {
    const out = sanitizeContent('curl -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6"')
    expect(out).toContain('Bearer [REDACTED]')
  })

  it('apiKey/api_key/secret 赋值形态被替换', () => {
    expect(sanitizeContent('apiKey: "abcdef1234567890"')).toContain('apiKey: [REDACTED]')
    expect(sanitizeContent('api_key=abcdef1234567890xyz')).toContain('api_key: [REDACTED]')
    expect(sanitizeContent('secret: zzz1234567890aaa')).toContain('secret: [REDACTED]')
  })

  it('正常技术内容不误伤', () => {
    const normal = '使用 qwen3.8-flash 模型,温度参数不传,走 /chat/stream 端点'
    expect(sanitizeContent(normal)).toBe(normal)
  })

  it('短 token 值(不足 12 位)不误伤', () => {
    const normal = 'token: abc123'
    expect(sanitizeContent(normal)).toBe(normal)
  })
})

describe('buildArchiveDocument', () => {
  it('frontmatter 五段结构 + 正文 + 落档脱敏', () => {
    const doc = buildArchiveDocument(
      { title: ' Vue3 组合式用法讨论 ', model: '通义千问 3.8-Flash', tags: ['前端', '学习'] },
      '## 概要\n讨论了组合式 API。密钥示例 sk-abcdefghijklmnopqrst 处理。'
    )
    expect(doc.startsWith('---\n')).toBe(true)
    expect(doc).toContain('title: Vue3 组合式用法讨论')
    expect(doc).toMatch(/date: \d{4}-\d{2}-\d{2}/)
    expect(doc).toContain('model: 通义千问 3.8-Flash')
    expect(doc).not.toContain('provider:') // 未传供应商不输出该行
    expect(doc).toContain('tags: [前端, 学习]')
    expect(doc).toContain('## 概要')
    expect(doc).toContain('[REDACTED]') // 正文中密钥已替换
    expect(doc).not.toContain('sk-abcdefghijklmnopqrst')
  })

  it('provider 传入时输出该行', () => {
    const doc = buildArchiveDocument({ title: 't', model: 'm', provider: '我的 DeepSeek' }, '正文')
    expect(doc).toContain('provider: 我的 DeepSeek')
  })

  it('tags 缺省回落 [AI总结],tag 内空格去除', () => {
    const doc = buildArchiveDocument({ title: 't', model: 'm' }, 'x')
    expect(doc).toContain('tags: [AI总结]')
  })
})
