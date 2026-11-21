<!-- F5 文件管理页(夜循环试点①):左=归档目录树(el-tree) 右=markdown 查看/基础编辑/保存;与 F4 落档目录联动 -->
<script setup lang="ts">
// 头注副本:dm/require-file-header 只认 script 内注释(HTML 注释不计),新增文件不入豁免清单
// F5 文件管理页:左=归档目录树(el-tree) 右=markdown 查看/基础编辑/保存;与 F4 落档目录联动
import { Back, Refresh, View, Edit } from '@element-plus/icons-vue'
import MarkdownIt from 'markdown-it'
import {
  fetchArchiveFile,
  fetchArchiveTree,
  updateArchiveFile,
  type ArchiveNode,
} from '@/nightlab/api'

// 顶层整页路由 /files(照 /ai-provider 惯例);只管理 bff ARCHIVE_DIR 白名单内 .md 文件(方案 §三 F5)
const router = useRouter()

const markdown = new MarkdownIt({ html: false, linkify: true, breaks: true })

const tree = ref<ArchiveNode[]>([])
const loadingTree = ref(false)
const currentNode = ref<ArchiveNode | null>(null)
const fileContent = ref('')
const editing = ref(false)
const draft = ref('')
const saving = ref(false)
const loadingFile = ref(false)

const treeProps = { label: 'name', children: 'children' }

const loadTree = async () => {
  loadingTree.value = true
  try {
    const { tree: data } = await fetchArchiveTree()
    tree.value = data
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '目录读取失败')
  } finally {
    loadingTree.value = false
  }
}

const onNodeClick = async (node: ArchiveNode) => {
  if (node.type !== 'file') return
  currentNode.value = node
  editing.value = false
  loadingFile.value = true
  try {
    const { content } = await fetchArchiveFile(node.path)
    fileContent.value = content
    draft.value = content
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '文件读取失败')
  } finally {
    loadingFile.value = false
  }
}

const save = async () => {
  if (!currentNode.value || saving.value) return
  saving.value = true
  try {
    await updateArchiveFile(currentNode.value.path, draft.value)
    fileContent.value = draft.value
    editing.value = false
    ElMessage.success('已保存')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    saving.value = false
  }
}

const renderedHtml = computed(() => markdown.render(fileContent.value || ''))

onMounted(loadTree)
</script>

<template>
  <div class="file-manager">
    <header class="file-manager__header">
      <el-button :icon="Back" text @click="router.push('/conversation')">返回对话</el-button>
      <h1 class="file-manager__title">文件管理</h1>
      <span class="file-manager__spacer" />
      <el-tooltip content="刷新目录">
        <el-icon
          class="file-manager__refresh"
          :class="{ 'is-loading': loadingTree }"
          @click="loadTree"
        >
          <Refresh />
        </el-icon>
      </el-tooltip>
    </header>

    <main class="file-manager__body">
      <aside class="file-manager__tree">
        <el-tree
          :data="tree"
          :props="treeProps"
          node-key="path"
          default-expand-all
          :expand-on-click-node="false"
          @node-click="onNodeClick"
        >
          <template #default="{ data }">
            <span
              class="file-manager__node"
              :class="{ 'is-active': data.path === currentNode?.path }"
            >
              {{ data.type === 'dir' ? '📁' : '📄' }} {{ data.name }}
            </span>
          </template>
        </el-tree>
        <p v-if="!tree.length && !loadingTree" class="file-manager__empty">
          暂无归档文件——在对话页点「总结落档」生成
        </p>
      </aside>

      <section class="file-manager__content">
        <div v-if="!currentNode" class="file-manager__placeholder">左侧选择文件查看</div>
        <template v-else>
          <div class="file-manager__toolbar">
            <span class="file-manager__filename">{{ currentNode.path }}</span>
            <div class="file-manager__actions">
              <el-button
                size="small"
                :type="editing ? 'default' : 'primary'"
                plain
                :icon="View"
                :disabled="!editing"
                @click="editing = false"
              >
                查看
              </el-button>
              <el-button
                size="small"
                :type="editing ? 'primary' : 'default'"
                plain
                :icon="Edit"
                :disabled="editing"
                @click="editing = true"
              >
                编辑
              </el-button>
              <el-button v-if="editing" size="small" type="primary" :loading="saving" @click="save">
                保存
              </el-button>
            </div>
          </div>
          <div v-loading="loadingFile" class="file-manager__viewer">
            <!-- 查看态:markdown 渲染(内容为自家落档文件,经双端脱敏;html:false 禁内嵌标签) -->
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div v-if="!editing" class="file-manager__md markdown-body" v-html="renderedHtml" />
            <el-input
              v-else
              v-model="draft"
              type="textarea"
              class="file-manager__editor"
              :autosize="false"
              resize="none"
            />
          </div>
        </template>
      </section>
    </main>
  </div>
</template>

<style scoped lang="scss">
.file-manager {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--el-bg-color);

  &__header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 24px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  &__title {
    margin: 0;
    font-size: 20px;
    color: var(--el-text-color-primary);
  }

  &__spacer {
    flex: 1;
  }

  &__refresh {
    color: var(--el-text-color-regular);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
    }
  }

  &__body {
    display: flex;
    flex: 1;
    min-height: 0;
  }

  &__tree {
    width: 280px;
    flex-shrink: 0;
    padding: 12px;
    border-right: 1px solid var(--el-border-color-lighter);
    overflow: auto;
  }

  &__empty {
    margin-top: 24px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__node {
    font-size: 13px;

    &.is-active {
      color: var(--el-color-primary);
      font-weight: 600;
    }
  }

  &__content {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  &__placeholder {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1;
    color: var(--el-text-color-secondary);
  }

  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--el-border-color-lighter);
  }

  &__filename {
    font-size: 13px;
    color: var(--el-text-color-secondary);
    word-break: break-all;
  }

  &__actions {
    display: flex;
    flex-shrink: 0;
    gap: 8px;
  }

  &__viewer {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 16px 24px;
  }

  &__md {
    max-width: 820px;
    margin: 0 auto;
    line-height: 1.7;
    color: var(--el-text-color-primary);

    // markdown-it 基础排版(无外部主题依赖,最小可用)
    :deep(h1),
    :deep(h2),
    :deep(h3) {
      margin: 1em 0 0.4em;
      color: var(--el-text-color-primary);
    }

    :deep(h2) {
      padding-bottom: 4px;
      border-bottom: 1px solid var(--el-border-color-lighter);
    }

    :deep(p) {
      margin: 0.5em 0;
    }

    :deep(ul),
    :deep(ol) {
      padding-left: 1.4em;
    }

    :deep(code) {
      padding: 2px 5px;
      font-size: 0.9em;
      background: var(--el-fill-color-light);
      border-radius: 4px;
    }

    :deep(pre) {
      padding: 10px;
      overflow: auto;
      background: var(--el-fill-color-light);
      border-radius: 6px;
    }

    :deep(blockquote) {
      margin: 0.6em 0;
      padding: 4px 12px;
      border-left: 3px solid var(--el-border-color);
      color: var(--el-text-color-secondary);
    }
  }

  &__editor {
    height: 100%;

    :deep(textarea) {
      height: 100%;
      font-family: inherit;
      line-height: 1.7;
    }
  }
}
</style>
