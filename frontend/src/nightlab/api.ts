// 夜循环试点① API 层(F1 语音转写 + F4/F5 归档文件管理),2026-11-21。
// 溯源:任务书 §一 F1/F4/F5;方案 §三。
// 约束:跟随仓内惯例用原生 fetch 相对路径——/chat/* 经 vite proxy 不剥前缀,/api/* 剥前缀到 bff /archive/*。

// ---------- F1 语音转写 ----------
/** 录音 WAV Blob → 文本(bff /chat/voice → 百炼 omni-flash input_audio) */
export async function transcribeVoice(audio: Blob): Promise<string> {
  const response = await fetch('/chat/voice', {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: audio,
  })
  const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string }
  if (!response.ok) throw new Error(data.error || `语音识别失败(HTTP ${response.status})`)
  return data.text || ''
}

// ---------- F4/F5 归档文件管理 ----------
/** 目录树节点(bff /archive/tree 返回) */
export interface ArchiveNode {
  name: string
  path: string // 相对 ARCHIVE_DIR 的 posix 风格路径(树节点标识与后续读取键)
  type: 'file' | 'dir'
  children?: ArchiveNode[]
}

async function archiveFetch(path: string, init?: RequestInit) {
  const response = await fetch(`/api/archive${path}`, init)
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown> & {
    error?: string
  }
  if (!response.ok) throw new Error((data.error as string) || `HTTP ${response.status}`)
  return data
}

/** 目录树(全量,归档目录体量小) */
export const fetchArchiveTree = () => archiveFetch('/tree') as Promise<{ tree: ArchiveNode[] }>

/** 读单文件原文 */
export const fetchArchiveFile = (path: string) =>
  archiveFetch(`/file?path=${encodeURIComponent(path)}`) as Promise<{ content: string }>

/** 落档保存(F4:按日期+主题自动命名,重名自动加后缀) */
export const saveArchiveFile = (title: string, content: string) =>
  archiveFetch('/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, content }),
  }) as Promise<{ path: string }>

/** 编辑保存(F5:覆写既有文件,路径经 bff 白名单校验) */
export const updateArchiveFile = (path: string, content: string) =>
  archiveFetch('/file', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, content }),
  }) as Promise<{ ok: boolean }>
