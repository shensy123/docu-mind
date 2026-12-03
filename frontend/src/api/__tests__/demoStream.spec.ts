// api/demoStream.ts 后端探活回归单测：
// 覆盖 200 JSON（真实后端）、200 HTML（SPA 兜底穿透）、404、网络异常 4 种响应形态
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 避免 vi.resetModules() 在每个用例重载整套 element-plus 触发超时
vi.mock('element-plus', () => ({
  ElMessage: { info: vi.fn<() => void>() },
}))

const loadDemoStream = async () => {
  vi.resetModules()
  return import('@/api/demoStream')
}

describe('api/demoStream（后端探活）', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('200 + application/json 视为后端在线：demoActive=false 且 reprobeBackend=true', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const { demoActive, probeBackend, reprobeBackend } = await loadDemoStream()
    await probeBackend()
    expect(demoActive.value).toBe(false)
    expect(await reprobeBackend()).toBe(true)
  })

  it('200 + text/html（SPA 兜底穿透）视为无后端：demoActive=true 且 reprobeBackend=false', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('<!doctype html><html></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const { demoActive, probeBackend, reprobeBackend } = await loadDemoStream()
    await probeBackend()
    expect(demoActive.value).toBe(true)
    expect(await reprobeBackend()).toBe(false)
  })

  it('404 视为无后端：demoActive=true 且 reprobeBackend=false', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('Not Found', {
        status: 404,
        headers: { 'Content-Type': 'text/plain' },
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const { demoActive, probeBackend, reprobeBackend } = await loadDemoStream()
    await probeBackend()
    expect(demoActive.value).toBe(true)
    expect(await reprobeBackend()).toBe(false)
  })

  it('网络异常（fetch reject）视为无后端：demoActive=true 且 reprobeBackend=false', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    const { demoActive, probeBackend, reprobeBackend } = await loadDemoStream()
    await probeBackend()
    expect(demoActive.value).toBe(true)
    expect(await reprobeBackend()).toBe(false)
  })
})
