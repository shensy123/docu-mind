// F4 落档脱敏与文档拼装(夜循环试点① 2026-11-21)。
// 溯源:任务书 §一 F4「落档内容自动脱敏(不得含 API key 等)」。
// 约束:前端扫一遍+bff 落盘前再扫一遍(双保险,bff 版=bff/src/api/nightlab.ts sanitizeContent,双端一致维护);
// frontmatter 取业界通行四字段 title/date/model + provider(自配供应商场景,调研回执 2026-11-21)。

/** 脱敏:密钥类模式替换 [REDACTED](与 bff 同构) */
export const sanitizeContent = (content: string): string =>
  content
    .replace(/sk-[A-Za-z0-9]{20,}/g, '[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{16,}/gi, 'Bearer [REDACTED]')
    .replace(
      /(api[_-]?key|apikey|secret|token)\s*[:=]\s*["']?[A-Za-z0-9._-]{12,}["']?/gi,
      '$1: [REDACTED]'
    )

/** 落档 frontmatter 元数据 */
export interface ArchiveMeta {
  title: string
  model: string // 当前模型展示名
  provider?: string // 访客供应商名(内置模型留空)
  tags?: string[]
}

/** 本地日期 YYYY-MM-DD(toISOString 是 UTC——东八区凌晨会早一天,落档须用本地日期) */
export const localDate = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** 拼装落档文档:frontmatter + 正文 */
export const buildArchiveDocument = (meta: ArchiveMeta, body: string): string => {
  const tags = (meta.tags?.length ? meta.tags : ['AI总结']).map(t => t.replace(/\s+/g, ''))
  const frontmatter = [
    '---',
    `title: ${meta.title.trim().replace(/\n/g, ' ')}`,
    `date: ${localDate()}`,
    `model: ${meta.model}`,
    meta.provider ? `provider: ${meta.provider}` : null,
    `tags: [${tags.join(', ')}]`,
    '---',
    '',
  ]
    .filter((line): line is string => line !== null)
    .join('\n')
  return sanitizeContent(`${frontmatter}\n${body.trim()}\n`)
}
