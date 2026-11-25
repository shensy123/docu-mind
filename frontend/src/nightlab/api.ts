// 夜循环试点① API 层(F1 语音转写 + F4/F5 归档文件管理),2026-11-21。
// 溯源:任务书 §一 F1/F4/F5;方案 §三。
// 约束:跟随仓内惯例用原生 fetch 相对路径——/chat/* 经 vite proxy 不剥前缀,/api/* 剥前缀到 bff /archive/*。
// DM 演示模式第三轮(2026-11-25):归档族接口加 demoActive 分流到 demoArchive(本地演示库),
// 无后端环境文件管理页不再 502;接口形状与 bff 完全一致,页面层零改动

import { demoActive, whenProbed } from '@/api/demoStream'
import {
  demoCreateArchiveDir,
  demoDeleteArchiveEntry,
  demoFetchArchiveFile,
  demoFetchArchiveTree,
  demoMoveArchiveEntry,
  demoRenameArchiveEntry,
  demoSaveArchiveFile,
  demoUpdateArchiveFile,
} from '@/api/demoArchive'

// 演示分流前置:先等 App 级探测出结论(仅首次探测期间有微开销)——
// 子组件首屏请求可能抢在探测完成前发出,直接判 demoActive 会误走真实请求吃 502
const demoMode = async () => {
  await whenProbed()
  return demoActive.value
}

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

/** 目录树(全量,归档目录体量小);演示模式走 demoArchive */
export const fetchArchiveTree = async () =>
  (await demoMode())
    ? demoFetchArchiveTree()
    : (archiveFetch('/tree') as Promise<{ tree: ArchiveNode[] }>)

/** 读单文件原文;演示模式走 demoArchive */
export const fetchArchiveFile = async (path: string) =>
  (await demoMode())
    ? demoFetchArchiveFile(path)
    : (archiveFetch(`/file?path=${encodeURIComponent(path)}`) as Promise<{ content: string }>)

/** 落档保存(F4:按日期+主题自动命名,重名自动加后缀);演示模式走 demoArchive */
export const saveArchiveFile = async (title: string, content: string) =>
  (await demoMode())
    ? demoSaveArchiveFile(title, content)
    : (archiveFetch('/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, content }),
      }) as Promise<{ path: string }>)

/** 编辑保存(F5:覆写既有文件,路径经 bff 白名单校验);演示模式走 demoArchive */
export const updateArchiveFile = async (path: string, content: string) =>
  (await demoMode())
    ? demoUpdateArchiveFile(path, content)
    : (archiveFetch('/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, content }),
      }) as Promise<{ ok: boolean }>)

// ---------- 5b-3 文件夹管理 + 移动/删除(回收站制);演示模式均走 demoArchive ----------
/** 新建文件夹(parent 空=归档根) */
export const createArchiveDir = async (parent: string, name: string) =>
  (await demoMode())
    ? demoCreateArchiveDir(parent, name)
    : (archiveFetch('/dir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parent, name }),
      }) as Promise<{ path: string }>)

/** 重命名(文件自动保 .md 后缀) */
export const renameArchiveEntry = async (path: string, name: string) =>
  (await demoMode())
    ? demoRenameArchiveEntry(path, name)
    : (archiveFetch('/rename', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, name }),
      }) as Promise<{ path: string }>)

/** 移动(文件/文件夹均可;禁移入自身或后代,bff 校验) */
export const moveArchiveEntry = async (path: string, targetDir: string) =>
  (await demoMode())
    ? demoMoveArchiveEntry(path, targetDir)
    : (archiveFetch('/move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path, targetDir }),
      }) as Promise<{ path: string }>)

/** 删除→BFF 平级 _trash/ 回收站(不真删);演示模式从演示库移除 */
export const deleteArchiveEntry = async (path: string) =>
  (await demoMode())
    ? demoDeleteArchiveEntry(path)
    : (archiveFetch(`/entry?path=${encodeURIComponent(path)}`, {
        method: 'DELETE',
      }) as Promise<{ ok: boolean; trashed: string }>)
