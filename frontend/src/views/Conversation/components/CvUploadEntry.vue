<!-- ＋展开的上传入口区(F2 夜循环试点①):添加图片 + 待发缩略条(可移除);展开/收起由 CvInputTools v-show 控制 -->
<script setup lang="ts">
import { Close, Plus } from '@element-plus/icons-vue'
import type { ChatImageData } from '@/types/chat'
import { compressImage, MAX_IMAGES_PER_SEND } from '@/nightlab/multimodal'

// 待发图片由父级(CvInputTools)持有,send 时随消息带走;本组件负责选择/压缩/移除交互
const images = defineModel<ChatImageData[]>('images', { default: () => [] })

const fileInput = ref<HTMLInputElement>()

const onPick = () => fileInput.value?.click()

const onFileChange = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = '' // 允许连续选择同一文件
  if (!files.length) return

  const room = MAX_IMAGES_PER_SEND - images.value.length
  if (room <= 0) {
    ElMessage.warning(`单次最多携带 ${MAX_IMAGES_PER_SEND} 张图片`)
    return
  }
  if (files.length > room) ElMessage.warning(`单次最多携带 ${MAX_IMAGES_PER_SEND} 张图片，已截断`)

  try {
    const compressed = await Promise.all(files.slice(0, room).map(compressImage))
    images.value = [...images.value, ...compressed]
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '图片处理失败')
  }
}

const removeImage = (id: string) => {
  images.value = images.value.filter(img => img.id !== id)
}
</script>

<template>
  <div class="cv-upload-entry">
    <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onFileChange" />
    <div v-if="images.length" class="cv-upload-entry__thumbs">
      <div v-for="img in images" :key="img.id" class="cv-upload-entry__thumb">
        <img :src="img.dataUrl" :alt="img.name" />
        <el-icon class="cv-upload-entry__remove" @click="removeImage(img.id)"><Close /></el-icon>
      </div>
    </div>
    <el-button size="small" :icon="Plus" @click="onPick">添加图片</el-button>
    <span class="cv-upload-entry__hint">最多 {{ MAX_IMAGES_PER_SEND }} 张，发送前自动压缩</span>
  </div>
</template>

<style scoped lang="scss">
.cv-upload-entry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;

  &__thumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    width: 100%;
    margin-bottom: 4px;
  }

  &__thumb {
    position: relative;
    width: 56px;
    height: 56px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;
    overflow: hidden;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  &__remove {
    position: absolute;
    top: 2px;
    right: 2px;
    padding: 2px;
    font-size: 12px;
    color: #fff;
    cursor: pointer;
    background: rgb(0 0 0 / 45%);
    border-radius: 50%;
  }

  &__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
}
</style>
