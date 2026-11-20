// F3 模型能力标签(夜循环试点① 2026-11-21):模型名关键词规则+内置静态表推断「视觉/语音」能力。
// 溯源:任务书 _drafts/2026-11-21-夜循环试点-DM多功能批-任务书与提示词.md §一 F3;
// 调研结论=OpenAI /models 无能力字段;OpenRouter/DeepSeek/百炼扩展字段互异非通用 → 静态推断为主路(方案 §三 F3)。
// 约束:启发式仅供 UI 徽章与软提示,不作硬拦截(误拦比漏标伤体验);动态探测(OpenRouter input_modalities)列为后续增强。
import type { ModelCapabilities } from '@/types/chat/aiModel'

/** 视觉能力:词元命中(qwen-vl 的 vl / glm-4v 的 4v 等) */
const VISION_TOKENS = new Set(['vl', 'vlm', 'vision', 'omni', '4v'])
/** 视觉能力:子串命中(连写名,如 gpt-4o 全系多模态;4v 覆盖 glm-4v/glm4v 等写法) */
const VISION_SUBSTRINGS = ['gpt-4o', 'gpt-4.1', 'gpt-5', 'gemini', 'pixtral', '4v']
/** 语音能力:词元命中(omni 理解向 / realtime 实时线) */
const AUDIO_TOKENS = new Set(['omni', 'asr', 'tts', 'voice', 'audio', 'realtime'])

/**
 * 内置十条出厂模型的能力标注(优先于关键词规则)。
 * 按 AI_MODEL_LIST 的官方 desc 推断(「多模态」→vision),未在官方模型卡核实,【待核】——展示无害。
 */
export const BUILTIN_CAPABILITIES: Record<string, ModelCapabilities> = {
  'qwen3.8-flash': { vision: true, audio: false }, // desc「多模态+百万上下文」【待核】
  'qwen3.8-max': { vision: false, audio: false }, // desc 未提多模态【待核】
  'qwen3.7-plus': { vision: false, audio: false },
  'qwen3.7-flash': { vision: false, audio: false },
  'deepseek-v4-pro': { vision: false, audio: false },
  'deepseek-v4.1-flash': { vision: false, audio: false },
  'kimi-k3': { vision: false, audio: false },
  'kimi-k2.7-code': { vision: false, audio: false },
  'glm-5.3': { vision: false, audio: false },
  'MiniMax-M2.5': { vision: true, audio: false }, // desc「多模态与长文本」【待核】
}

/** 按模型 id 关键词规则推断能力(访客自配模型走此路;内置模型优先查 BUILTIN_CAPABILITIES) */
export const detectCapabilities = (modelId: string): ModelCapabilities => {
  const id = modelId.toLowerCase()
  // 按「非字母数字」切段取词元,兼容 qwen-vl / qwen_vl / qwen2.5-vl 等命名
  const tokens = id.split(/[^a-z0-9]+/).filter(Boolean)
  const vision =
    tokens.some(t => VISION_TOKENS.has(t)) || VISION_SUBSTRINGS.some(s => id.includes(s))
  const audio = tokens.some(t => AUDIO_TOKENS.has(t))
  return { vision, audio }
}

/** 统一入口:传内置 modelKey 查表优先(旧代兼容条目查不到则退关键词),访客模型直接传真实模型 id */
export const resolveCapabilities = (modelKeyOrId: string): ModelCapabilities =>
  BUILTIN_CAPABILITIES[modelKeyOrId] ?? detectCapabilities(modelKeyOrId)
