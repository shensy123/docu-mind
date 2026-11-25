// 演示模式归档库:无后端环境替身 bff /api/archive/*——预置演示档案,查看/编辑/落档/删除等
// 全部落在 localStorage 演示键(demo_archive_vault),与真实归档目录互不相干。
// 溯源:DM 演示模式第三轮(2026-11-25)——文件管理页 502 治理+落档完整演示(用户拍板"完整演示"档)
// 验收修改(2026-11-25 第二批,第6/14条):结构化正文按标题文字匹配问答对+固定节单独生成(修复错位),
// 括号说明行不进正文;预置档案内容中性化(去内部待办与未立项方向),日期对齐提交记录(2026-11-25)
// 约束:返回形状对齐 nightlab/api.ts 各接口消费方;删除=回收站语义(仅从演示树移除,提示语同 bff)

import type { ArchiveNode } from '@/nightlab/api'
import type { ChatMessage } from '@/types/chat'

// ---------- 落档演示生成器(第三轮):无后端时 ArchiveDialog 的总结/结构化本地拼装,不打模型 ----------

// 用户问题 → 紧随的助手回复(截断),拼演示要点对
const demoQAExcerpts = (messages: ChatMessage[]): { q: string; a: string }[] => {
  const pairs: { q: string; a: string }[] = []
  for (let i = 0; i < messages.length; i++) {
    const message = messages[i]!
    if (message.role !== 'user') continue
    const answer = messages.slice(i + 1).find(m => m.role === 'assistant')?.content || ''
    pairs.push({
      q: message.content.replace(/\s+/g, ' ').slice(0, 24),
      a: answer.replace(/\s+/g, ' ').slice(0, 60),
    })
  }
  return pairs
}

/** 智能总结演示版:形状对齐 ArchiveDialog SUMMARY_SYSTEM 约定(概要/要点/待办与结论) */
export const demoBuildSummary = (messages: ChatMessage[]): string => {
  const pairs = demoQAExcerpts(messages)
  const topics = pairs.map(p => p.q).join('、') || '自由交流'
  const bullets = pairs.map(p => `- **${p.q}**：${p.a}${p.a.length >= 60 ? '……' : ''}`).join('\n')
  return `## 概要

本会话共 ${messages.length} 条消息，围绕 ${topics} 展开。此为演示模式的本地拼装总结，未调用真实模型。

## 要点

${bullets || '- （会话内无问答对）'}

## 待办与结论

- 演示模式下可正常编辑并落档，档案会出现在文件管理的演示库中`
}

/** 结构化草案演示版:返回「结构理由：/结构草案：」原文,供 parseDraft 消费 */
export const demoBuildDraft = (messages: ChatMessage[]): string => {
  const pairs = demoQAExcerpts(messages)
  const sections = pairs.map(p => `## ${p.q}\n（该话题的讨论要点与结论）`).join('\n\n')
  return `结构理由：演示模式按对话话题逐题分节，每节对应一组问答，便于回溯原始讨论。

结构草案：## 会话概览
（对话背景与规模）
${sections}

## 结论与后续
（落档建议与待办）`
}

// 固定节标题(demoBuildDraft 生成;正文生成时单独填充,不占用问答对——验收修改第6条,修复标题与摘录错位)
const SECTION_OVERVIEW = '会话概览'
const SECTION_CONCLUSION = '结论与后续'

/** 结构化正文演示版:按标题文字匹配问答对(「会话概览」「结论与后续」两节单独生成),括号说明行不进正文 */
export const demoBuildContent = (outline: string, messages: ChatMessage[]): string => {
  const pairs = demoQAExcerpts(messages)
  const byQuestion = new Map(pairs.map(p => [p.q, p]))
  return (
    outline
      .split('\n')
      // 清掉草案里的整行括号说明(如「(该话题的讨论要点与结论)」)——大纲占位行不该出现在正文
      .filter(line => !/^\s*[（(][^）)]*[）)]\s*$/.test(line))
      .map(line => {
        if (!line.startsWith('## ')) return line
        const title = line.slice(3).trim()
        if (title === SECTION_OVERVIEW) {
          const topics = pairs.map(p => p.q).join('、') || '自由交流'
          return `${line}\n\n本会话共 ${messages.length} 条消息，围绕 ${topics} 展开。（演示生成）`
        }
        if (title === SECTION_CONCLUSION) {
          return `${line}\n\n- 本文档由演示模式按对话摘录拼装生成，可在上方编辑后落档`
        }
        const pair = byQuestion.get(title)
        if (!pair) return `${line}\n\n（演示生成：本节暂无对应对话内容）`
        return `${line}\n\n${pair.a}……（演示生成，摘自「${pair.q}」的讨论）`
      })
      .join('\n')
  )
}

// 演示库结构:目录集合 + 文件路径→内容(扁平存,树按需构建)
interface DemoVault {
  dirs: string[] // posix 风格目录路径,根目录为空串
  files: Record<string, string> // 文件路径 → markdown 内容
}

const VAULT_KEY = 'demo_archive_vault'

// 预置演示档案(内容贴合项目真实情况;首次进入演示模式时播种)
// 验收修改(第14条):内容中性化——去掉内部待办与未立项方向,日期与提交记录对齐(2026-11-25)
const PRESET_VAULT: DemoVault = {
  dirs: ['会议记录'],
  files: {
    '流式输出实现笔记.md': `# 流式输出实现笔记

- 后端把模型增量内容包装成 SSE 事件（text / reasoning / finish / error），正常结束时以 [DONE] 收尾
- 前端用原生 fetch 读取 ReadableStream，按行解析 data: 前缀的 JSON
- text 增量拼进当前气泡形成打字机效果，reasoning 折叠展示思考过程
- 中断基于 AbortController，停止时保留已输出部分

> 这是一篇演示档案，用于展示落档文件的查看效果。`,
    '产品定位讨论.md': `# 产品定位讨论

## 结论
docu-mind 的定位是「会记事的 AI 聊天助手」：与多个大模型对话交流，
聊出的内容和结论可以总结落档，沉淀为 markdown 文档长期留存。

## 待办
- [x] 会话与归档数据在演示模式下的隔离
- [ ] 把这个演示站分享给需要 AI 聊天助手的朋友

> 这是一篇演示档案，用于展示 markdown 渲染与复选框效果。`,
    '演示周记-11月25日.md': `# 演示周记（11月25日）

本周完成了演示模式的整体搭建：

1. 无后端自动回落本地模拟流
2. 进页介绍弹窗与标题旁演示标签
3. 归档演示数据与存储隔离

> 这是一篇演示档案，可尝试编辑后保存，或删除后从回收站语义中体会操作反馈。`,
    '会议记录/2026-11-25-演示方案讨论.md': `# 演示方案讨论（2026-11-25）

- 线上站只部署前端，后端不上线
- 访客进页自动弹介绍，关闭后标题旁保留演示标签
- 示例问题放输入框上方，点击即发送

> 这是一篇放在文件夹里的演示档案，用于展示目录树。`,
  },
}

const loadVault = (): DemoVault => {
  const raw = localStorage.getItem(VAULT_KEY)
  if (raw) {
    try {
      return JSON.parse(raw) as DemoVault
    } catch {
      // 演示键损坏则重建(仅演示数据,无真实风险)
    }
  }
  const seeded: DemoVault = { dirs: [...PRESET_VAULT.dirs], files: { ...PRESET_VAULT.files } }
  localStorage.setItem(VAULT_KEY, JSON.stringify(seeded))
  return seeded
}

const saveVault = (vault: DemoVault) => localStorage.setItem(VAULT_KEY, JSON.stringify(vault))

// 由扁平结构构建目录树(对齐 bff /archive/tree 返回形状)
const buildTree = (vault: DemoVault): ArchiveNode[] => {
  const root: ArchiveNode = { name: '', path: '', type: 'dir', children: [] }
  const ensureDir = (path: string): ArchiveNode => {
    if (path === '') return root
    const existing = root.children?.find(node => node.path === path && node.type === 'dir')
    if (existing) return existing
    const parent = ensureDir(parentOf(path))
    const node: ArchiveNode = {
      name: path.slice(path.lastIndexOf('/') + 1),
      path,
      type: 'dir',
      children: [],
    }
    parent.children?.push(node)
    return node
  }
  for (const dir of vault.dirs) ensureDir(dir)
  for (const [path, content] of Object.entries(vault.files)) {
    void content
    const parent = ensureDir(parentOf(path))
    parent.children?.push({ name: path.slice(path.lastIndexOf('/') + 1), path, type: 'file' })
  }
  // 目录在前、文件在后,同组按名称排序(观感稳定)
  const sortNodes = (nodes: ArchiveNode[]): ArchiveNode[] => {
    nodes.sort((a, b) =>
      a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1
    )
    nodes.forEach(node => node.children && sortNodes(node.children))
    return nodes
  }
  return sortNodes(root.children || [])
}

// 父目录路径:无 / 时为根(空串)——lastIndexOf 为 -1 直接 slice 会截掉末字符,曾致文件名逐字符拆成嵌套目录
const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '')

// ---------- 对齐 bff /api/archive/* 的演示实现(nightlab/api.ts 演示分支调用) ----------

export const demoFetchArchiveTree = async (): Promise<{ tree: ArchiveNode[] }> => ({
  tree: buildTree(loadVault()),
})

export const demoFetchArchiveFile = async (path: string): Promise<{ content: string }> => {
  const vault = loadVault()
  const content = vault.files[path]
  if (content === undefined) throw new Error('演示档案不存在')
  return { content }
}

export const demoSaveArchiveFile = async (
  title: string,
  content: string
): Promise<{ path: string }> => {
  const vault = loadVault()
  let path = `${title}.md`
  if (vault.files[path] !== undefined) {
    // 重名自动加后缀(对齐 bff 行为)
    for (let i = 1; ; i++) {
      path = `${title}-${i}.md`
      if (vault.files[path] === undefined) break
    }
  }
  vault.files[path] = content
  saveVault(vault)
  return { path }
}

export const demoUpdateArchiveFile = async (
  path: string,
  content: string
): Promise<{ ok: boolean }> => {
  const vault = loadVault()
  if (vault.files[path] === undefined) throw new Error('演示档案不存在')
  vault.files[path] = content
  saveVault(vault)
  return { ok: true }
}

export const demoCreateArchiveDir = async (
  parent: string,
  name: string
): Promise<{ path: string }> => {
  const vault = loadVault()
  const path = parent ? `${parent}/${name}` : name
  if (vault.dirs.includes(path)) throw new Error('同名文件夹已存在')
  vault.dirs.push(path)
  saveVault(vault)
  return { path }
}

export const demoRenameArchiveEntry = async (
  path: string,
  name: string
): Promise<{ path: string }> => {
  const vault = loadVault()
  if (vault.files[path] !== undefined) {
    const next = `${parentOf(path) ? `${parentOf(path)}/` : ''}${name}.md`
    if (vault.files[next] !== undefined) throw new Error('同名文件已存在')
    vault.files[next] = vault.files[path]!
    delete vault.files[path]
    saveVault(vault)
    return { path: next }
  }
  if (vault.dirs.includes(path)) {
    const next = `${parentOf(path) ? `${parentOf(path)}/` : ''}${name}`
    vault.dirs = vault.dirs.map(dir =>
      dir === path || dir.startsWith(`${path}/`) ? next + dir.slice(path.length) : dir
    )
    for (const file of Object.keys(vault.files)) {
      if (file === path || file.startsWith(`${path}/`)) {
        const nextFile = next + file.slice(path.length)
        vault.files[nextFile] = vault.files[file]!
        delete vault.files[file]
      }
    }
    saveVault(vault)
    return { path: next }
  }
  throw new Error('演示条目不存在')
}

export const demoMoveArchiveEntry = async (
  path: string,
  targetDir: string
): Promise<{ path: string }> => {
  const vault = loadVault()
  if (path === targetDir || targetDir.startsWith(`${path}/`))
    throw new Error('不能移动到自身或后代目录')
  const move = (p: string): string => {
    const name = p.slice(p.lastIndexOf('/') + 1)
    return targetDir ? `${targetDir}/${name}` : name
  }
  if (vault.files[path] !== undefined) {
    const next = move(path)
    if (vault.files[next] !== undefined) throw new Error('目标位置存在同名文件')
    vault.files[next] = vault.files[path]!
    delete vault.files[path]
    saveVault(vault)
    return { path: next }
  }
  if (vault.dirs.includes(path)) {
    const next = move(path)
    if (vault.dirs.includes(next)) throw new Error('目标位置存在同名文件夹')
    vault.dirs = vault.dirs.map(dir =>
      dir === path || dir.startsWith(`${path}/`) ? next + dir.slice(path.length) : dir
    )
    for (const file of Object.keys(vault.files)) {
      if (file === path || file.startsWith(`${path}/`)) {
        const nextFile = next + file.slice(path.length)
        vault.files[nextFile] = vault.files[file]!
        delete vault.files[file]
      }
    }
    saveVault(vault)
    return { path: next }
  }
  throw new Error('演示条目不存在')
}

export const demoDeleteArchiveEntry = async (
  path: string
): Promise<{ ok: boolean; trashed: string }> => {
  const vault = loadVault()
  if (vault.files[path] !== undefined) {
    delete vault.files[path]
  } else if (vault.dirs.includes(path)) {
    vault.dirs = vault.dirs.filter(dir => dir !== path && !dir.startsWith(`${path}/`))
    for (const file of Object.keys(vault.files)) {
      if (file === path || file.startsWith(`${path}/`)) delete vault.files[file]
    }
  } else {
    throw new Error('演示条目不存在')
  }
  saveVault(vault)
  // 回收站语义对齐 bff(移入 _trash/;演示库直接移除,trashed 值仅供提示文案)
  return { ok: true, trashed: `_trash/${path}` }
}
