<!-- 设置页(批3 MVP 起家,第五轮小修第6条更名:标题「AI 供应商设置」→「设置」):预置模板只读 + 我的供应商增删改/启用 + 表单(获取模型列表)+ 语音通道(自独立页迁入)。 -->
<!-- 溯源:批3「AI 接入可配」MVP(任务书 2026-11-18);钥匙仅存访客浏览器 localStorage,bff 只随请求透传不落盘。 -->
<!-- 约束:顶层路由 /ai-provider(CvSetting 设置按钮入口);MVP 不做供应商 logo/多供应商切换 UI 精细化。 -->
<!-- 批3.5(2026-11-20):U2 两列表头/U4 模板 Key 链接/U5 居中+el-scrollbar/U6 同名同址查重/A1 Key 脱敏回显/A2 合并测试连接/A4 地址规范化。 -->
<!-- 第五轮小修(2026-11-27):第4条「重新检测后端」标签挪入页头与「演示模式」并排;第6条语音通道自独立页 /voice-channels 迁入为节(预置模板之后、数据管理之前),页头「语音通道设置」入口按钮随之删除。 -->
<script setup lang="ts">
import { Back, Plus, Delete, Refresh } from '@element-plus/icons-vue'
import { ElMessageBox } from 'element-plus' // ElMessageBox 不在 auto-import 生效集(同 CvSetting 显式引入)
import 'element-plus/es/components/message-box/style/css'
import {
  PRESET_PROVIDERS,
  type ProviderConfig,
  type ProviderModelItem,
} from '@/types/chat/aiProvider'
import { demoActive, reprobeBackend } from '@/api/demoStream'
import { useProviderStore } from '@/store/provider'
import { useConversationStore } from '@/store/conversation'
import { fetchProviderModels } from '@/api/provider'
import VoiceChannel from './VoiceChannel.vue'

const conversationStore = useConversationStore()

const router = useRouter()
const providerStore = useProviderStore()

// ---------- 表单态 ----------
const formVisible = ref(false)
const editingId = ref<string | null>(null) // null=新增;有值=编辑既有供应商
const form = reactive({
  name: '',
  baseURL: '',
  apiKey: '',
  models: [] as ProviderModelItem[],
})
// U4:模板创建时携带的官方 Key 获取页(编辑自有供应商无模板来源,置空不渲染链接)
const formKeyUrl = ref('')
// A1:编辑模式的 Key 脱敏回显——输入框只显示占位,未改动占位则探测/保存沿用原 key
const editingOriginalKey = ref('')
const maskedApiKey = ref('')
const probing = ref(false) // 获取模型列表在途标记(批3.5 A2 已合并原「测试连接」单路径)

// A1:前 3 后 4 打码;过短 key(<=8)只显示 *** 防拼合泄露全量
const maskKey = (key: string) => (key.length >= 8 ? `${key.slice(0, 3)}***${key.slice(-4)}` : '***')

// A1:用户未改动占位 → 实际用原 key;改动/新增 → 用输入值(探测与保存共用同一口径)
const effectiveApiKey = () =>
  editingId.value && form.apiKey.trim() === maskedApiKey.value
    ? editingOriginalKey.value
    : form.apiKey.trim()

const openCreate = (preset?: (typeof PRESET_PROVIDERS)[number]) => {
  editingId.value = null
  form.name = preset?.name || ''
  form.baseURL = preset?.baseURL || ''
  form.apiKey = ''
  // 5a-4(批5a):预置一行空值——U2 两列表头不再悬空成「孤儿」;「获取模型列表」整体覆盖(空行被替换)、
  // 「添加模型」可继续加行、保存校验拦空 id,三条既有路径均天然兼容
  form.models = [{ id: '', label: '' }]
  formKeyUrl.value = preset?.keyUrl || ''
  formVisible.value = true
}

const openEdit = (provider: ProviderConfig) => {
  editingId.value = provider.id
  form.name = provider.name
  form.baseURL = provider.baseURL
  editingOriginalKey.value = provider.apiKey
  maskedApiKey.value = maskKey(provider.apiKey)
  form.apiKey = maskedApiKey.value
  form.models = provider.models.map(m => ({ ...m }))
  formKeyUrl.value = ''
  formVisible.value = true
}

const addModelRow = () => form.models.push({ id: '', label: '' })
const removeModelRow = (idx: number) => form.models.splice(idx, 1)

const validateForm = (): string | null => {
  if (!form.name.trim()) return '名称不能为空'
  if (!form.baseURL.trim()) return 'API 地址不能为空'
  if (!form.apiKey.trim()) return 'API Key 不能为空'
  if (!form.models.length || form.models.some(m => !m.id.trim()))
    return '至少填写一个模型,且模型 ID 不能为空'
  // U6 查重:同名或同 baseURL 视为重复配置(编辑模式排除自身),防止下拉出现重复供应商
  const name = form.name.trim()
  const dup = providerStore.providers.find(
    p => p.id !== editingId.value && (p.name === name || p.baseURL === form.baseURL)
  )
  if (dup) {
    return dup.name === name
      ? `已存在同名供应商「${dup.name}」,请换一个名称`
      : `该 API 地址已被供应商「${dup.name}」使用,请勿重复配置`
  }
  return null
}

const saveProvider = () => {
  // A4 规范化:trim + 去尾部斜杠(SDK 拼 {base}/models 会出双斜杠);查重比较也用规范化后的值
  form.baseURL = form.baseURL.trim().replace(/\/+$/, '')
  const invalid = validateForm()
  if (invalid) {
    ElMessage.warning(invalid)
    return
  }
  // U6:模型 id 去重(同 id 多行只留首行,label 随行保留)
  const seen = new Set<string>()
  const models = form.models
    .filter(m => {
      const id = m.id.trim()
      if (!id || seen.has(id)) return false
      seen.add(id)
      return true
    })
    .map(m => ({ id: m.id.trim(), label: m.label.trim() || m.id.trim() }))
  providerStore.upsertProvider({
    id: editingId.value || providerStore.generateProviderId(),
    name: form.name.trim(),
    baseURL: form.baseURL,
    apiKey: effectiveApiKey(),
    models,
    enabled: true,
  })
  formVisible.value = false
  ElMessage.success(editingId.value ? '供应商已更新' : '供应商已添加')
}

const removeProvider = (provider: ProviderConfig) => {
  ElMessageBox.confirm(`确定删除供应商「${provider.name}」吗?`, '删除供应商', { type: 'warning' })
    .then(() => {
      providerStore.removeProvider(provider.id)
      ElMessage.success('删除成功')
    })
    .catch(() => {})
}

// 复测⑤(批5a):「删除所有会话」自 CvSetting 底栏迁入——低频危险操作收进设置页,对话页不再外露
const deleteAllSessions = () => {
  ElMessageBox.confirm('确定要删除所有会话吗? 此操作不可恢复。', '删除所有会话', {
    type: 'warning',
  })
    .then(() => {
      conversationStore.deleteAllSessions()
      ElMessage.success('已删除所有会话')
    })
    .catch(() => {})
}

// ---------- 重新检测后端(第五轮小修第4条自 CvPanel 挪入;验收修改第16条溯源) ----------
// 演示标记此前只进不出(唯一退出=整页刷新)——后端恢复后可点此重探,在线则提示后自动刷新切回
// 真实对话;仍不在线保持演示态。会话页原有的「输出中拦下」守卫不随迁:进本页即已离开对话页,
// 没有输出在途;探测成功即整页刷新,无打断面
const reprobing = ref(false)
const onReprobe = async () => {
  if (reprobing.value) return
  reprobing.value = true
  try {
    const restored = await reprobeBackend()
    if (restored) {
      ElMessage.success('已检测到后端服务，正在刷新页面…')
      setTimeout(() => window.location.reload(), 800)
    } else {
      ElMessage.info('仍未检测到后端服务，继续演示模式')
    }
  } finally {
    reprobing.value = false
  }
}

// ---------- 探测(「获取模型列表」单路径,批3.5 A2 合并原「测试连接」;经 /chat/models 中转) ----------
const probeModels = async () => {
  // 演示模式(验收修改第13条):探测经 bff 中转,无后端必失败弹「连接失败」——换成如实提示
  if (demoActive.value) {
    ElMessage.info('演示模式暂不支持，本地运行后端后可用')
    return
  }
  if (!form.baseURL.trim() || !form.apiKey.trim()) {
    ElMessage.warning('请先填写 API 地址与 API Key')
    return
  }
  probing.value = true
  try {
    const models = await fetchProviderModels(form.baseURL.trim(), effectiveApiKey())
    if (!models.length) {
      ElMessage.warning('连接成功,但供应商未返回任何模型')
    } else {
      // 保留用户已填 label 的行,其余以返回 id 重填(label 默认=id)
      const kept = new Map(
        form.models.filter(m => m.id && m.label && m.id !== m.label).map(m => [m.id, m.label])
      )
      form.models = models.map(id => ({ id, label: kept.get(id) || id }))
      ElMessage.success(`已获取 ${models.length} 个模型`)
    }
  } catch (error) {
    // provider.ts 已按 D1 分级转人话(fallback 自带「连接失败:」前缀),此处直接展示
    ElMessage.error(error instanceof Error ? error.message : '连接失败')
  } finally {
    probing.value = false
  }
}
</script>

<template>
  <el-scrollbar class="ai-provider-scroll" height="100vh">
    <div class="ai-provider">
      <header class="ai-provider__header">
        <el-button :icon="Back" text @click="router.push('/conversation')">返回对话</el-button>
        <h1 class="ai-provider__title">设置</h1>
        <!-- 演示标识(验收修改第13条):演示态下「获取模型列表」等经后端的操作不可用,如实标注 -->
        <el-tag
          v-if="demoActive"
          class="ai-provider__demo-tag"
          type="warning"
          effect="plain"
          size="small"
        >
          演示模式
        </el-tag>
        <!-- 重新检测后端(第五轮小修第4条):后端恢复的手动退出口,与「演示模式」并排,样子沿用会话页原样 -->
        <el-tag
          v-if="demoActive"
          class="ai-provider__demo-tag ai-provider__demo-tag--action"
          type="info"
          effect="plain"
          size="small"
          @click="onReprobe"
        >
          {{ reprobing ? '检测中…' : '重新检测后端' }}
        </el-tag>
        <span class="ai-provider__spacer" />
        <!-- 「语音通道设置」入口按钮已随第五轮小修第6条删除:语音通道节就地并入本页 -->
      </header>

      <el-alert
        class="ai-provider__tip"
        type="info"
        :closable="false"
        title="钥匙只保存在你的浏览器(localStorage),服务器不存储;启用后聊天请求将按你的配置直连所选供应商。"
      />

      <section class="ai-provider__section">
        <div class="ai-provider__section-head">
          <h2 class="ai-provider__section-title">我的供应商</h2>
          <el-button type="primary" :icon="Plus" @click="openCreate()">自定义供应商</el-button>
        </div>
        <p v-if="!providerStore.providers.length" class="ai-provider__empty">
          还没有自配供应商——可从下方预置模板一键创建,或点右上角「自定义供应商」手填。
        </p>
        <div
          v-for="provider in providerStore.providers"
          :key="provider.id"
          class="ai-provider__item"
        >
          <div class="ai-provider__item-main">
            <span class="ai-provider__item-name">{{ provider.name }}</span>
            <span class="ai-provider__item-url">{{ provider.baseURL }}</span>
            <span class="ai-provider__item-models">{{ provider.models.length }} 个模型</span>
          </div>
          <div class="ai-provider__item-actions">
            <el-switch
              :model-value="provider.enabled"
              aria-label="启用开关"
              @change="
                (val: string | number | boolean) =>
                  providerStore.toggleProvider(provider.id, Boolean(val))
              "
            />
            <el-button text @click="openEdit(provider)">编辑</el-button>
            <el-button text type="danger" :icon="Delete" @click="removeProvider(provider)"
              >删除</el-button
            >
          </div>
        </div>
      </section>

      <section class="ai-provider__section">
        <div class="ai-provider__section-head">
          <h2 class="ai-provider__section-title">预置模板(只读)</h2>
        </div>
        <p class="ai-provider__preset-note">选模板后只需补 API Key 与模型,模板本身不可修改。</p>
        <div v-for="preset in PRESET_PROVIDERS" :key="preset.id" class="ai-provider__item">
          <div class="ai-provider__item-main">
            <span class="ai-provider__item-name">{{ preset.name }}</span>
            <span class="ai-provider__item-url">{{ preset.baseURL }}</span>
            <span class="ai-provider__item-note">{{ preset.note }}</span>
          </div>
          <el-button text type="primary" @click="openCreate(preset)">使用模板</el-button>
        </div>
      </section>

      <!-- 语音通道节(第五轮小修第6条):原 /voice-channels 独立页内容原样迁入,组件就地复用
           (VoiceChannel.vue 已转为嵌入件,原卡片外框弃用,套本页节样式);
           演示态不显示——通道转写请求走 bff,演示站无后端,这一节只会误导 -->
      <section v-if="!demoActive" class="ai-provider__section">
        <div class="ai-provider__section-head">
          <h2 class="ai-provider__section-title">语音识别通道</h2>
        </div>
        <voice-channel />
      </section>

      <!-- 复测⑤(批5a):数据管理区——删除所有会话自对话页底栏迁入 -->
      <section class="ai-provider__section">
        <div class="ai-provider__section-head">
          <h2 class="ai-provider__section-title">数据管理</h2>
        </div>
        <div class="ai-provider__item">
          <div class="ai-provider__item-main">
            <span class="ai-provider__item-name">删除所有会话</span>
            <span class="ai-provider__item-note">清空本地保存的全部对话记录，不可恢复</span>
          </div>
          <el-button text type="danger" :icon="Delete" @click="deleteAllSessions">删除</el-button>
        </div>
      </section>
    </div>
  </el-scrollbar>

  <el-dialog
    v-model="formVisible"
    :title="editingId ? '编辑供应商' : '添加供应商'"
    width="560px"
    destroy-on-close
  >
    <el-form label-width="90px">
      <el-form-item label="名称" required>
        <el-input v-model="form.name" placeholder="如:我的 DeepSeek" />
      </el-form-item>
      <el-form-item label="API 地址" required>
        <el-input
          v-model="form.baseURL"
          placeholder="OpenAI 兼容 baseURL,如 https://api.deepseek.com/v1"
        />
      </el-form-item>
      <el-form-item label="API Key" required>
        <div class="ai-provider__key-wrap">
          <el-input
            v-model="form.apiKey"
            type="password"
            show-password
            :placeholder="editingId ? '不改动则沿用原 Key' : '仅存本浏览器,不上服务器'"
          />
          <!-- U4:模板创建时附官方 Key 获取页外链(Ollama 等本地无 Key 服务不渲染) -->
          <a
            v-if="formKeyUrl"
            class="ai-provider__key-link"
            :href="formKeyUrl"
            target="_blank"
            rel="noopener noreferrer"
            >去获取 API Key ↗</a
          >
        </div>
      </el-form-item>
      <el-form-item label="模型列表" required>
        <div class="ai-provider__models">
          <!-- U2:两列表头——意图不再只靠 placeholder 传达,填值后仍可懂 -->
          <div class="ai-provider__model-head">
            <span>模型 ID(透传给供应商)</span>
            <span>展示名(下拉显示,留空同 ID)</span>
          </div>
          <div v-for="(m, idx) in form.models" :key="idx" class="ai-provider__model-row">
            <el-input v-model="m.id" placeholder="模型 ID(透传给供应商)" />
            <el-input v-model="m.label" placeholder="展示名(留空同 ID)" />
            <el-button text type="danger" :icon="Delete" @click="removeModelRow(idx)" />
          </div>
          <el-button text type="primary" :icon="Plus" @click="addModelRow">添加模型</el-button>
        </div>
      </el-form-item>
      <el-form-item label-width="0">
        <div class="ai-provider__probe">
          <!-- A2(批3.5):「测试连接」并入本按钮——同端点探测,成功即回填模型列表 -->
          <el-button :icon="Refresh" :loading="probing" @click="probeModels"
            >获取模型列表</el-button
          >
        </div>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="formVisible = false">取消</el-button>
      <el-button type="primary" @click="saveProvider">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
// U5(批3.5):滚动交给外层 el-scrollbar(统一滚动条风格),本容器只负责内容布局
.ai-provider-scroll {
  background: var(--el-bg-color);
}

.ai-provider {
  max-width: 860px;
  padding: 16px 24px 32px;
  margin: 0 auto;

  &__header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-bottom: 8px;
  }

  &__title {
    margin: 0;
    font-size: 20px;
    color: var(--el-text-color-primary);
  }

  &__demo-tag {
    flex-shrink: 0;
  }

  // 「重新检测后端」标签可点(第五轮小修第4条);演示标识标签仅指示不可点
  &__demo-tag--action {
    cursor: pointer;
  }

  &__spacer {
    flex: 1;
  }

  &__tip {
    margin-bottom: 16px;
  }

  &__section {
    margin-bottom: 24px;
  }

  &__section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  &__section-title {
    margin: 0 0 8px;
    font-size: 16px;
    color: var(--el-text-color-primary);
  }

  &__preset-note,
  &__empty {
    margin: 0 0 8px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
  }

  &__item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 6px;

    & + & {
      margin-top: 8px;
    }
  }

  &__item-main {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  &__item-name {
    font-weight: 600;
    color: var(--el-text-color-primary);
  }

  &__item-url {
    font-size: 12px;
    word-break: break-all;
    color: var(--el-text-color-secondary);
  }

  &__item-models,
  &__item-note {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  &__item-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 4px;
  }

  &__key-wrap {
    width: 100%;
  }

  &__key-link {
    display: block;
    margin-top: 4px;
    font-size: 12px;
    color: var(--el-color-primary);
  }

  &__models {
    width: 100%;
  }

  // U2:两列表头与下方输入框行对齐(两列 flex:1 对应 el-input,尾部占位对齐删除按钮)
  &__model-head {
    display: flex;
    gap: 8px;
    width: 100%;
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--el-text-color-secondary);

    span {
      flex: 1;
    }

    &::after {
      content: '';
      flex-shrink: 0;
      width: 42px; // 近似行尾删除按钮宽,保持列对齐
    }
  }

  &__model-row {
    display: flex;
    gap: 8px;
    width: 100%;
    margin-bottom: 8px;
  }

  &__probe {
    display: flex;
    gap: 8px;
  }

  // 窄屏头部(移动端做全 D,2026-11-26,仅窄屏):标题单行省略不竖排(竖排成因=flex 挤压+中文逐字换行,
  // nowrap 治本);两枚演示标签放不下时自然换行,spacer 弹性把它们推到第二行(第五轮小修第6条起
  // 页头已无「语音通道设置」按钮,标题改「设置」后整行更宽裕,390px 实测一行放得下)
  @media (width <= 768px) {
    &__header {
      flex-wrap: wrap;
      row-gap: 2px;
    }

    &__title {
      min-width: 0;
      overflow: hidden;
      font-size: 17px;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }
}
</style>
