<!-- 5b-3 文件管理页升级:树增文件夹管理(新建/重命名/移动/删除→回收站)+行尾三点菜单(与会话列表同款交互语言) -->
<script setup lang="ts">
// 头注副本:dm/require-file-header 只认 script 内注释(HTML 注释不计),新增文件不入豁免清单
// F5 基座:左=归档目录树(el-tree) 右=markdown 查看/基础编辑/保存;5b-3 增文件夹 CRUD 与三点菜单
import { Back, FolderAdd, MoreFilled, Refresh, View, Edit } from '@element-plus/icons-vue'
import { ElMessageBox } from 'element-plus' // ElMessageBox 不在 auto-import 生效集(见 CvMenu.vue 同款显式引入)
import 'element-plus/es/components/message-box/style/css' // 显式引入绕过 unplugin 解析,须手动补按需样式,否则弹窗 overlay 定位 CSS 缺失、弹窗渲染在页面底部
import MarkdownIt from 'markdown-it'
import { demoActive } from '@/api/demoStream'
import { useHoverNone } from '@/composables/useHoverNone'
import {
  createArchiveDir,
  deleteArchiveEntry,
  fetchArchiveFile,
  fetchArchiveTree,
  moveArchiveEntry,
  renameArchiveEntry,
  updateArchiveFile,
  type ArchiveNode,
} from '@/nightlab/api'

// 顶层整页路由 /files(照 /ai-provider 惯例);只管理 bff ARCHIVE_DIR 白名单内 .md 文件(方案 §三 F5)
const router = useRouter()
// 移动端做全 A1(2026-11-26):触屏(无悬停能力)下关闭「刷新目录」悬停气泡,说明挪 aria-label
const isTouchOnly = useHoverNone()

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
    // 当前打开的文件被移动/重命名/删除后,树里已无原路径——清右侧避免幽灵内容
    if (currentNode.value && !findNode(data, currentNode.value.path)) {
      currentNode.value = null
      fileContent.value = ''
      editing.value = false
    }
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '目录读取失败')
  } finally {
    loadingTree.value = false
  }
}

const findNode = (nodes: ArchiveNode[], path: string): ArchiveNode | null => {
  for (const node of nodes) {
    if (node.path === path) return node
    if (node.children) {
      const hit = findNode(node.children, path)
      if (hit) return hit
    }
  }
  return null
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

// ---- 5b-3 文件夹管理与三点菜单 ----
const promptName = (title: string, tip: string, initial = '') =>
  ElMessageBox.prompt(tip, title, {
    inputValue: initial,
    inputPattern: /\S+/,
    inputErrorMessage: '名称不能为空',
  })
    .then(({ value }) => value.trim())
    .catch(() => null)

const createDir = async (parent: string) => {
  const name = await promptName('新建文件夹', parent ? '在当前文件夹内新建' : '在归档根目录新建')
  if (!name) return
  try {
    await createArchiveDir(parent, name)
    ElMessage.success('文件夹已创建')
    loadTree()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '创建失败')
  }
}

const renameEntry = async (node: ArchiveNode) => {
  const initial = node.type === 'file' ? node.name.replace(/\.md$/, '') : node.name
  const name = await promptName(
    '重命名',
    node.type === 'file' ? '文件名(自动保留 .md)' : '文件夹名',
    initial
  )
  if (!name || name === initial) return
  try {
    const { path } = await renameArchiveEntry(node.path, name)
    ElMessage.success('已重命名')
    if (currentNode.value?.path === node.path)
      currentNode.value = { ...node, path, name: path.split('/').pop() || node.name }
    loadTree()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '重命名失败')
  }
}

// 移动对话框:el-tree-select 仅列文件夹;v-model 是 node-key 标量(path 字符串),null=未选
// 归档根目录真实 path='' 会被 el-tree-select 当作未选而不渲染选中标签,故树内用哨兵 key 顶替,提交时映射回 ''
const ROOT_KEY = '__root__'
const moveVisible = ref(false)
const moveTargetPath = ref<string | null>(null)
const movingNode = ref<ArchiveNode | null>(null)

const dirOptions = computed(() => {
  // 递归滤出纯目录树(文件不可作为移动目标)
  const dirsOnly = (nodes: ArchiveNode[]): ArchiveNode[] =>
    nodes
      .filter(node => node.type === 'dir')
      .map(node => ({ ...node, children: node.children ? dirsOnly(node.children) : undefined }))
  const root: ArchiveNode = {
    name: '归档根目录',
    path: ROOT_KEY,
    type: 'dir',
    children: dirsOnly(tree.value),
  }
  return [root]
})

const disabledDirs = (node: ArchiveNode | null): string[] => {
  // 自身与其后代路径集合(文件夹移动时的禁选项;bff 兜底校验,前端仅视觉置灰+提交拦截)
  const paths: string[] = []
  const walk = (n: ArchiveNode) => {
    paths.push(n.path)
    n.children?.forEach(walk)
  }
  if (node?.type === 'dir') walk(node)
  return paths
}

const openMoveDialog = (node: ArchiveNode) => {
  movingNode.value = node
  moveTargetPath.value = null
  moveVisible.value = true
}

const confirmMove = async () => {
  if (!movingNode.value || moveTargetPath.value === null) return
  // 哨兵 key 还原为真实路径(归档根='')
  const targetPath = moveTargetPath.value === ROOT_KEY ? '' : moveTargetPath.value
  if (targetPath === movingNode.value.path) {
    ElMessage.warning('目标与当前位置相同')
    return
  }
  if (disabledDirs(movingNode.value).includes(targetPath)) {
    ElMessage.warning('不能移动到自身或自己的子文件夹内')
    return
  }
  try {
    await moveArchiveEntry(movingNode.value.path, targetPath)
    ElMessage.success('已移动')
    moveVisible.value = false
    loadTree()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '移动失败')
  }
}

const removeEntry = async (node: ArchiveNode) => {
  // 演示库无回收站(demoArchive 直接移除),提示语不能沿用真实环境口径(验收修改第13条):
  // 真实态=bff 移入 _trash 可找回;演示态如实说「删除后不可恢复」
  const trashTip = demoActive.value
    ? '演示库中删除后不可恢复'
    : '移入回收站,可在 bff/data/_trash 找回'
  const tip =
    node.type === 'dir'
      ? `将删除文件夹「${node.name}」及其全部内容(${trashTip})`
      : `将删除文件「${node.name}」(${trashTip})`
  try {
    await ElMessageBox.confirm(tip, '删除', { type: 'warning' })
  } catch {
    return
  }
  try {
    await deleteArchiveEntry(node.path)
    ElMessage.success(demoActive.value ? '已从演示库删除' : '已移入回收站')
    loadTree()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '删除失败')
  }
}

type EntryCommand = 'open' | 'new-sub' | 'rename' | 'move' | 'delete'
const onEntryCommand = (command: EntryCommand, node: ArchiveNode) => {
  if (command === 'open') onNodeClick(node)
  else if (command === 'new-sub') createDir(node.path)
  else if (command === 'rename') renameEntry(node)
  else if (command === 'move') openMoveDialog(node)
  else removeEntry(node)
}

const renderedHtml = computed(() => markdown.render(fileContent.value || ''))

// 5b-2 联动:落档后「在文件管理中查看」带 ?path= 直达定位该文件
const route = useRoute()
onMounted(async () => {
  await loadTree()
  const target = String(route.query.path || '')
  if (target) {
    const node = findNode(tree.value, target)
    if (node?.type === 'file') onNodeClick(node)
  }
})
</script>

<template>
  <div class="file-manager">
    <header class="file-manager__header">
      <el-button :icon="Back" text @click="router.push('/conversation')">返回对话</el-button>
      <h1 class="file-manager__title">文件管理</h1>
      <!-- 演示标识(验收修改第13条):此页演示态走本地演示库(demo_archive_vault),与真实归档目录隔离 -->
      <el-tag
        v-if="demoActive"
        class="file-manager__demo-tag"
        type="warning"
        effect="plain"
        size="small"
      >
        演示模式 · 预置演示库
      </el-tag>
      <span class="file-manager__spacer" />
      <el-button size="small" :icon="FolderAdd" @click="createDir('')">新建文件夹</el-button>
      <el-tooltip content="刷新目录" :disabled="isTouchOnly">
        <el-icon
          class="file-manager__refresh"
          :class="{ 'is-loading': loadingTree }"
          aria-label="刷新目录"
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
              <span class="file-manager__node-label">
                {{ data.type === 'dir' ? '📁' : '📄' }} {{ data.name }}
              </span>
              <!-- 三点菜单:与会话列表同款交互语言(hover 显示+dropdown);外层 span 拦 click 冒泡,防误触发 el-tree node-click -->
              <span class="file-manager__node-ops" @click.stop>
                <el-dropdown
                  trigger="click"
                  @command="(command: EntryCommand) => onEntryCommand(command, data)"
                >
                  <el-icon class="file-manager__node-more"><MoreFilled /></el-icon>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item v-if="data.type === 'file'" command="open"
                        >打开</el-dropdown-item
                      >
                      <el-dropdown-item v-if="data.type === 'dir'" command="new-sub"
                        >新建子文件夹</el-dropdown-item
                      >
                      <el-dropdown-item command="rename">重命名</el-dropdown-item>
                      <el-dropdown-item command="move">移动到…</el-dropdown-item>
                      <el-dropdown-item command="delete" divided>删除</el-dropdown-item>
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </span>
            </span>
          </template>
        </el-tree>
        <p v-if="!tree.length && !loadingTree" class="file-manager__empty">
          暂无归档文件——在对话页点「总结落档」生成
        </p>
      </aside>

      <section class="file-manager__content">
        <div v-if="!currentNode" class="file-manager__placeholder">
          选择文件查看
          <!-- 窄屏(B)后树在上方,占位文案去掉方位词(2026-11-26),两态通用 -->
        </div>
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

    <!-- 移动对话框:仅列文件夹,自身与后代禁选;宽度 min() 自适应——宽屏 420px 不变,窄屏不超 92vw(B) -->
    <el-dialog v-model="moveVisible" title="移动到…" width="min(420px, 92vw)" append-to-body>
      <el-tree-select
        v-model="moveTargetPath"
        :data="dirOptions"
        :props="treeProps"
        node-key="path"
        check-strictly
        default-expand-all
        placeholder="选择目标文件夹"
        class="file-manager__move-select"
      >
        <template #default="{ data }">
          <span :class="{ 'is-disabled-line': disabledDirs(movingNode).includes(data.path) }">
            📁 {{ data.name }}
          </span>
        </template>
      </el-tree-select>
      <template #footer>
        <el-button @click="moveVisible = false">取消</el-button>
        <el-button type="primary" :disabled="moveTargetPath === null" @click="confirmMove">
          移动
        </el-button>
      </template>
    </el-dialog>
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

  &__demo-tag {
    flex-shrink: 0;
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
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    flex: 1;
    min-width: 0;
    font-size: 13px;

    &.is-active {
      color: var(--el-color-primary);
      font-weight: 600;
    }
  }

  &__node-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__node-ops {
    display: flex;
    align-items: center;
    flex-shrink: 0;
    opacity: 0; // 平时隐藏省噪,hover 节点时显示(与会话列表同款)
    transition: opacity 0.15s;
  }

  &__node:hover &__node-ops {
    opacity: 1;
  }

  &__node-more {
    color: var(--el-text-color-secondary);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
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

  &__move-select {
    width: 100%;
  }

  // 窄屏上下排列(移动端做全 B,2026-11-26,仅窄屏):头部两行、树在上限高滚动、内容区占满余高。
  // 电脑端左右结构不变(规则全部收在本查询内)
  @media (width <= 768px) {
    &__header {
      flex-wrap: wrap;
      row-gap: 2px;
      padding: 10px 12px;
    }

    // 标题不换行:窄行内省略,不竖排不截断
    &__title {
      min-width: 0;
      overflow: hidden;
      font-size: 17px;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    // 换行锚点:占满一行,把「新建文件夹/刷新」推到标题行下方单独一行
    &__spacer {
      flex-basis: 100%;
    }

    &__body {
      flex-direction: column;
    }

    // 树在上:限高约四成屏高,内部滚动(overflow 原已存在);分隔线随方向改底边
    &__tree {
      width: 100%;
      max-height: 38vh;
      padding: 8px 12px;
      border-right: none;
      border-bottom: 1px solid var(--el-border-color-lighter);
    }

    &__content {
      min-height: 0;
    }

    // 工具栏:文件名过长省略(替换宽屏的 break-all 逐字换行),操作按钮 flex-shrink:0 不被挤出
    &__filename {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    &__viewer {
      padding: 12px 16px;
    }
  }

  // 触屏豁免(A5 同思路延伸,2026-11-26,仅触屏):树节点三点菜单常显——触屏无悬停动作,
  // 依赖 hover 显隐既点不到,iOS 还会把首次点按当悬停消耗(与会话列表同款问题同款处理)
  @media (hover: none) {
    .file-manager__node-ops {
      opacity: 1;
      transition: none;
    }
  }
}

.is-disabled-line {
  color: var(--el-text-color-placeholder);
}
</style>
