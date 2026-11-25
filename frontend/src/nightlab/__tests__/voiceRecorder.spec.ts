// F1 录音纯函数单测(夜循环试点①):WAV 头字段/采样转换/降采样(浏览器 API 部分由端到端手测覆盖)
import { describe, expect, it } from 'vitest'
import { floatToInt16, pcmToWav, resample } from '../voiceRecorder'

describe('floatToInt16', () => {
  it('常规值映射与饱和裁剪', () => {
    const input = new Float32Array([0, 0.5, -0.5, 1, -1, 2, -2])
    const output = floatToInt16(input)
    expect(output[0]).toBe(0)
    // Int16Array 赋值对浮点做 ToInt32 截断(非四舍五入):0.5*32767=16383.5→16383
    expect(output[1]).toBe(16383)
    expect(output[2]).toBe(Math.trunc(-0.5 * 0x8000))
    expect(output[3]).toBe(0x7fff)
    expect(output[4]).toBe(-0x8000)
    expect(output[5]).toBe(0x7fff) // 超界饱和
    expect(output[6]).toBe(-0x8000)
  })
})

describe('pcmToWav', () => {
  it('44 字节头字段逐项校验(单声道 16bit @16k)', () => {
    const pcm = new Int16Array([1000, -1000, 32767, -32768])
    const buffer = pcmToWav(pcm, 16000)
    const view = new DataView(buffer)
    expect(buffer.byteLength).toBe(44 + pcm.length * 2)
    // RIFF/WAVE/fmt /data 四标记
    expect(
      String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3))
    ).toBe('RIFF')
    expect(
      String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11))
    ).toBe('WAVE')
    expect(view.getUint32(4, true)).toBe(36 + pcm.length * 2)
    expect(view.getUint16(20, true)).toBe(1) // PCM
    expect(view.getUint16(22, true)).toBe(1) // 单声道
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint32(28, true)).toBe(32000) // 字节率
    expect(view.getUint16(34, true)).toBe(16) // 位深
    expect(view.getUint32(40, true)).toBe(pcm.length * 2)
    // 数据区小端序写入
    expect(view.getInt16(44, true)).toBe(1000)
    expect(view.getInt16(46, true)).toBe(-1000)
  })

  it('空 PCM 产出合法 44 字节头', () => {
    const buffer = pcmToWav(new Int16Array(0), 16000)
    expect(buffer.byteLength).toBe(44)
  })
})

describe('resample', () => {
  it('整数倍抽取(48k→16k 取 1/3)', () => {
    const pcm = new Int16Array([1, 2, 3, 4, 5, 6])
    const out = resample(pcm, 48000, 16000)
    expect(Array.from(out)).toEqual([1, 4])
  })

  it('同采样率原样返回', () => {
    const pcm = new Int16Array([1, 2, 3])
    expect(resample(pcm, 16000, 16000)).toBe(pcm)
  })
})
