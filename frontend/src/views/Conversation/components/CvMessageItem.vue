<!-- 单条消息气泡:历史 + 流式(streaming)共用;assistant 出错/中断时显示 重新生成/删除 -->
<script setup lang="ts">
import MarkdownIt from 'markdown-it'
import type { ChatMessage } from '@/types/chat'

interface Props {
  message: ChatMessage
  streaming?: boolean
}
const props = withDefaults(defineProps<Props>(), { streaming: false })

const emit = defineEmits<{ retry: []; delete: [] }>()

// 5a-1(批5a):AI 输出 markdown 渲染——显示层用现成库(编辑层归自研,分界原则)。
// breaks:单换行也换行(聊天直觉);html 保持默认 false,AI 吐出的原生标签转义显示防注入
const md = new MarkdownIt({ breaks: true, linkify: true })

// 流式容错:按段落增量渲染——fence 感知分段(代码块内的空行不拆段),已定稿段落命中缓存,
// 仅尾段(可能是不完整 markdown)逐帧实时渲染;缓存随组件实例生命周期,历史消息不占额外内存
const mdCache = new Map<string, string>()
const splitParagraphs = (src: string): string[] => {
  const paras: string[] = []
  let current: string[] = []
  let inFence = false
  for (const line of src.split('\n')) {
    if (/^\s{0,3}(```|~~~)/.test(line)) inFence = !inFence
    if (!inFence && !line.trim()) {
      if (current.length) {
        paras.push(current.join('\n'))
        current = []
      }
    } else {
      current.push(line)
    }
  }
  if (current.length) paras.push(current.join('\n'))
  return paras
}
const renderMarkdown = (src: string): string =>
  splitParagraphs(src)
    .map(paragraph => {
      let html = mdCache.get(paragraph)
      if (html === undefined) {
        html = md.render(paragraph)
        mdCache.set(paragraph, html)
      }
      return html
    })
    .join('')

const showActions = computed(
  () =>
    props.message.role === 'assistant' &&
    !props.streaming &&
    (props.message.error || props.message.interrupted)
)
const displayText = computed(() => props.message.content || (props.streaming ? '思考中...' : ''))
// 仅 assistant 走 markdown 渲染;user 消息保持纯文本原样展示
const displayHtml = computed(() =>
  props.message.role === 'assistant' && displayText.value ? renderMarkdown(displayText.value) : ''
)
const authorLabel = computed(() => (props.message.role === 'user' ? '我' : 'AI'))
const reasoningSummary = computed(() => (props.streaming ? '🤔 思考中...' : '🤔 思考过程'))
</script>

<template>
  <div
    :class="['cv-message-item', `cv-message-item--${message.role}`, { 'is-streaming': streaming }]"
  >
    <div class="cv-message-item__author">{{ authorLabel }}</div>
    <div class="cv-message-item__bubble">
      <details v-if="message.reasoning" class="cv-message-item__reasoning" :open="streaming">
        <summary>{{ reasoningSummary }}</summary>
        <div class="cv-message-item__reasoning-content">{{ message.reasoning }}</div>
      </details>
      <!-- F2(夜循环试点①):user 消息图片缩略图,点击 el-image 内置放大预览 -->
      <div v-if="message.images?.length" class="cv-message-item__images">
        <el-image
          v-for="(img, idx) in message.images"
          :key="img.id"
          class="cv-message-item__image"
          :src="img.dataUrl"
          :alt="img.name"
          fit="cover"
          :preview-src-list="message.images.map(i => i.dataUrl)"
          :initial-index="idx"
          preview-teleported
        />
      </div>
      <!-- 5a-1(批5a):assistant 消息 v-html 渲染 markdown(库 html:false 输出已转义);user 消息纯文本 -->
      <div class="cv-message-item__text">
        <!-- eslint-disable-next-line vue/no-v-html -- markdown-it html:false,输出仅转义文本与库生成标签 -->
        <div v-if="displayHtml" class="cv-message-item__md" v-html="displayHtml"></div>
        <template v-else>{{ displayText }}</template>
        <span v-if="streaming" class="cv-message-item__cursor">|</span>
      </div>
      <div v-if="showActions" class="cv-message-item__actions">
        <button class="cv-message-item__retry" @click="emit('retry')">🔄 重新生成</button>
        <el-button size="small" @click="emit('delete')">删除</el-button>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.cv-message-item {
  display: flex;
  gap: 12px;

  &--user {
    flex-direction: row-reverse;

    .cv-message-item__bubble {
      background: var(--el-color-primary-light-8);
    }
  }

  &--assistant .cv-message-item__bubble {
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color-lighter);
  }

  &__author {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--el-color-primary);
    color: #fff;
    font-size: 13px;
  }

  &__bubble {
    max-width: 70%;
    padding: 10px 14px;
    border-radius: 8px;
    line-height: 1.6;
    color: var(--el-text-color-primary);
  }

  &__text {
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }

  // 5a-1(批5a):markdown 渲染基础排版(气泡内收敛标题/间距,不引入外部高亮主题)
  &__md {
    white-space: normal;

    :deep(p) {
      margin: 0 0 8px;

      &:last-child {
        margin-bottom: 0;
      }
    }

    :deep(ul),
    :deep(ol) {
      margin: 4px 0;
      padding-left: 20px;
    }

    :deep(li) {
      margin: 2px 0;
    }

    :deep(h1),
    :deep(h2),
    :deep(h3),
    :deep(h4) {
      margin: 10px 0 6px;
      font-size: 14px;
      font-weight: 600;

      &:first-child {
        margin-top: 0;
      }
    }

    :deep(code) {
      padding: 1px 5px;
      border-radius: 4px;
      font-size: 13px;
      font-family: monospace;
      background: var(--el-fill-color-darker);
    }

    :deep(pre) {
      margin: 8px 0;
      padding: 10px 12px;
      border-radius: 6px;
      overflow-x: auto;
      background: var(--el-fill-color-darker);

      code {
        padding: 0;
        background: none;
      }
    }

    :deep(blockquote) {
      margin: 8px 0;
      padding: 2px 12px;
      border-left: 3px solid var(--el-border-color);
      color: var(--el-text-color-secondary);
    }

    :deep(a) {
      color: var(--el-color-primary);
    }

    :deep(table) {
      margin: 8px 0;
      border-collapse: collapse;

      th,
      td {
        padding: 4px 10px;
        border: 1px solid var(--el-border-color-lighter);
      }
    }
  }

  // F2(夜循环试点①):图片缩略网格
  &__images {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 6px;
  }

  &__image {
    width: 96px;
    height: 96px;
    border-radius: 6px;
    cursor: zoom-in;
  }

  &__cursor {
    animation: cv-message-item-blink 0.8s infinite;
  }

  &__reasoning {
    margin-bottom: 8px;
    font-size: 12px;
    color: var(--el-text-color-secondary);

    &-content {
      margin-top: 6px;
      padding: 8px;
      border-radius: 6px;
      background: var(--el-fill-color);
      white-space: pre-wrap;
      overflow-wrap: break-word;
    }
  }

  &__actions {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }

  &__retry {
    padding: 2px 8px;
    border: none;
    background: transparent;
    font-size: 12px;
    color: var(--el-color-primary);
    cursor: pointer;
  }
}

@keyframes cv-message-item-blink {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0;
  }
}
</style>
