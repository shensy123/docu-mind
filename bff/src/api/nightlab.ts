// 夜循环试点①端点(2026-11-21):F1 语音转写(/chat/voice) + F4/F5 归档文件管理(/archive/*)。
// 溯源:任务书 research/_drafts/2026-11-21-夜循环试点-DM多功能批-任务书与提示词.md §一 F1/F4/F5。
// 约束:F1 复用既有 DASHSCOPE_API_KEY(env,零新 key),音频走 OpenAI 兼容 input_audio 段;
// 落档目录=ARCHIVE_DIR(默认 bff/data/archive,env NIGHTLAB_ARCHIVE_DIR 可覆盖),一切读写经白名单校验防路径穿越;
// 落盘内容二次脱敏(前端已扫一遍,双保险)——密钥类字符串一律替换 [REDACTED]。
import { type Request, type Response, Router } from "express";
import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";

// ---------- 通用 ----------
const DASHSCOPE_BASE = "https://dashscope.aliyuncs.com/compatible-mode/v1";
const ARCHIVE_DIR = path.resolve(
  process.env.NIGHTLAB_ARCHIVE_DIR || path.join(process.cwd(), "data", "archive"),
);

/** 脱敏:密钥类模式替换 [REDACTED](前端同构版=frontend/src/nightlab/sanitize.ts,双端一致维护) */
export const sanitizeContent = (content: string): string =>
  content
    .replace(/sk-[A-Za-z0-9]{20,}/g, "[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._-]{16,}/gi, "Bearer [REDACTED]")
    .replace(
      /(api[_-]?key|apikey|secret|token)\s*[:=]\s*["']?[A-Za-z0-9._-]{12,}["']?/gi,
      "$1: [REDACTED]",
    );

/** 文件名净化:非法字符→-,限长 50,空标题兜底 */
export const sanitizeFilename = (title: string): string => {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|\r\n\t]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return cleaned || "未命名";
};

/** 路径白名单:resolve 后必须仍在 ARCHIVE_DIR 内(防 ../ 穿越) */
const resolveWithinArchive = (relative: string): string | null => {
  const full = path.resolve(ARCHIVE_DIR, relative);
  if (full !== ARCHIVE_DIR && !full.startsWith(ARCHIVE_DIR + path.sep)) return null;
  return full;
};

// ---------- F1 语音转写(路由级挂 express.raw,body=Buffer) ----------
export const voiceTranscribe = async (req: Request, res: Response) => {
  const audio = req.body as Buffer;
  if (!Buffer.isBuffer(audio) || audio.length === 0) {
    return res.status(400).json({ error: "音频数据为空" });
  }
  if (audio.length > 15 * 1024 * 1024) {
    return res.status(413).json({ error: "音频过大(上限 15MB)" });
  }
  const apiKey = process.env.DASHSCOPE_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: "服务端未配置语音密钥,语音输入不可用" });
  }

  const model = process.env.NIGHTLAB_STT_MODEL || "qwen3.8-omni-flash";
  const client = new OpenAI({ apiKey, baseURL: DASHSCOPE_BASE });
  try {
    const completion = await client.chat.completions.create({
      model,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "input_audio",
              // 百炼实测(2026-11-21 端到端):纯 base64 报「URL does not appear to be valid」
              // (data 被当 URL 解析),须用 data URI 形态(R3)
              input_audio: {
                data: `data:audio/wav;base64,${audio.toString("base64")}`,
                format: "wav",
              },
            },
            {
              type: "text",
              text: "请把这段音频逐字转写为文字,保留原语言;只输出转写文本,不要任何解释或标点修饰。",
            },
          ],
        },
      ],
    });
    const text = completion.choices[0]?.message?.content || "";
    return res.json({ text });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("语音转写失败:", message);
    return res
      .status(502)
      .json({ error: "语音上游调用失败(模型或音频格式可能不兼容,详见服务端日志)" });
  }
};

// ---------- F4/F5 归档文件管理 ----------
interface ArchiveStatNode {
  name: string;
  path: string; // 相对 ARCHIVE_DIR 的 posix 风格路径
  type: "file" | "dir";
  children?: ArchiveStatNode[];
}

const toPosix = (p: string) => p.split(path.sep).join("/");

/** 递归扫描目录树(限深 6/限 500 节点,归档目录体量小;超限截断并标注) */
const scanTree = (dir: string, base: string, depth: number): ArchiveStatNode[] => {
  const out: ArchiveStatNode[] = [];
  if (depth > 6) return out;
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) =>
    a.isDirectory() === b.isDirectory() ? a.name.localeCompare(b.name) : a.isDirectory() ? -1 : 1,
  );
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = toPosix(path.relative(base, full));
    if (entry.isDirectory()) {
      out.push({
        name: entry.name,
        path: rel,
        type: "dir",
        children: scanTree(full, base, depth + 1),
      });
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      out.push({ name: entry.name, path: rel, type: "file" });
    }
  }
  return out.slice(0, 500);
};

export const archiveRouter = Router();

// 目录树(F5 左栏)
archiveRouter.get("/tree", (_req: Request, res: Response) => {
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  res.json({ tree: scanTree(ARCHIVE_DIR, ARCHIVE_DIR, 0) });
});

// 读单文件(F5 右栏)
archiveRouter.get("/file", (req: Request, res: Response) => {
  const full = resolveWithinArchive(String(req.query.path || ""));
  if (!full || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    return res.status(404).json({ error: "文件不存在" });
  }
  res.json({ content: fs.readFileSync(full, "utf-8") });
});

// 编辑保存(F5)
archiveRouter.put("/file", (req: Request, res: Response) => {
  const { path: relative, content } = req.body as { path?: string; content?: string };
  const full = relative ? resolveWithinArchive(relative) : null;
  if (!full || !fs.existsSync(full) || !fs.statSync(full).isFile()) {
    return res.status(404).json({ error: "文件不存在" });
  }
  if (typeof content !== "string") {
    return res.status(400).json({ error: "content 必须是字符串" });
  }
  fs.writeFileSync(full, sanitizeContent(content), "utf-8");
  res.json({ ok: true });
});

// 落档保存(F4:按日期+主题命名,重名加序号后缀)
archiveRouter.post("/save", (req: Request, res: Response) => {
  const { title, content } = req.body as { title?: string; content?: string };
  if (typeof content !== "string" || !content.trim()) {
    return res.status(400).json({ error: "content 不能为空" });
  }
  fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
  // 本地日期(toISOString 是 UTC——东八区凌晨会早一天,与前端 sanitize.ts localDate 同口径)
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
  const base = `${date}-${sanitizeFilename(String(title || "未命名"))}`;
  let target = path.join(ARCHIVE_DIR, `${base}.md`);
  for (let i = 2; fs.existsSync(target); i++) {
    target = path.join(ARCHIVE_DIR, `${base}-${i}.md`);
  }
  fs.writeFileSync(target, sanitizeContent(content), "utf-8");
  res.json({ path: toPosix(path.relative(ARCHIVE_DIR, target)) });
});

// ---------- 5b-3 文件夹管理 + 文件/夹移动与删除(回收站制) ----------
// 回收站=ARCHIVE_DIR 平级 _trash/(白名单区外,树扫描天然不显示;与 reading-compass 同哲学)
const TRASH_DIR = path.resolve(path.dirname(ARCHIVE_DIR), "_trash");

/** 已存在则 409(新建/重命名/移动共用) */
const conflict = (res: Response, what: string) =>
  res.status(409).json({ error: `目标${what}已存在` });

// 新建文件夹 POST /dir { parent: 父目录相对路径(空=根), name }
archiveRouter.post("/dir", (req: Request, res: Response) => {
  const { parent, name } = req.body as { parent?: string; name?: string };
  const parentFull = resolveWithinArchive(String(parent || ""));
  if (!parentFull || !fs.existsSync(parentFull) || !fs.statSync(parentFull).isDirectory()) {
    return res.status(404).json({ error: "父目录不存在" });
  }
  const clean = sanitizeFilename(String(name || ""));
  if (!name || !name.trim() || clean === "未命名") {
    return res.status(400).json({ error: "文件夹名无效" });
  }
  const target = path.join(parentFull, clean);
  if (fs.existsSync(target)) return conflict(res, "文件夹");
  fs.mkdirSync(target);
  res.json({ path: toPosix(path.relative(ARCHIVE_DIR, target)) });
});

// 重命名 PUT /rename { path, name }(文件自动保 .md 后缀,文件夹防与 _trash 重名被误扫——白名单区外实际不可达,仅挡空名)
archiveRouter.put("/rename", (req: Request, res: Response) => {
  const { path: relative, name } = req.body as { path?: string; name?: string };
  const full = relative ? resolveWithinArchive(relative) : null;
  if (!full || full === ARCHIVE_DIR || !fs.existsSync(full)) {
    return res.status(404).json({ error: "目标不存在" });
  }
  const isFile = fs.statSync(full).isFile();
  const clean = sanitizeFilename(String(name || ""));
  if (!name || !name.trim() || clean === "未命名") {
    return res.status(400).json({ error: "名称无效" });
  }
  const finalName = isFile && !clean.endsWith(".md") ? `${clean}.md` : clean;
  const target = path.join(path.dirname(full), finalName);
  if (target !== full && fs.existsSync(target)) return conflict(res, "名称");
  fs.renameSync(full, target);
  res.json({ path: toPosix(path.relative(ARCHIVE_DIR, target)) });
});

// 移动 POST /move { path, targetDir }——文件/文件夹均可;禁移入自身或自身后代
archiveRouter.post("/move", (req: Request, res: Response) => {
  const { path: relative, targetDir } = req.body as { path?: string; targetDir?: string };
  const src = relative ? resolveWithinArchive(relative) : null;
  const dstDir = resolveWithinArchive(String(targetDir || ""));
  if (!src || src === ARCHIVE_DIR || !fs.existsSync(src)) {
    return res.status(404).json({ error: "目标不存在" });
  }
  if (!dstDir || !fs.existsSync(dstDir) || !fs.statSync(dstDir).isDirectory()) {
    return res.status(404).json({ error: "目标文件夹不存在" });
  }
  if (dstDir === src || dstDir.startsWith(src + path.sep)) {
    return res.status(400).json({ error: "不能移动到自身或自己的子文件夹内" });
  }
  const target = path.join(dstDir, path.basename(src));
  if (fs.existsSync(target)) return conflict(res, "路径");
  fs.renameSync(src, target);
  res.json({ path: toPosix(path.relative(ARCHIVE_DIR, target)) });
});

// 删除 DELETE /entry?path= → 移入回收站(原名+时间戳防重;跨盘 rename 失败回退复制后删)
archiveRouter.delete("/entry", (req: Request, res: Response) => {
  const src = resolveWithinArchive(String(req.query.path || ""));
  if (!src || src === ARCHIVE_DIR || !fs.existsSync(src)) {
    return res.status(404).json({ error: "目标不存在" });
  }
  fs.mkdirSync(TRASH_DIR, { recursive: true });
  const target = path.join(TRASH_DIR, `${path.basename(src)}_${Date.now()}`);
  try {
    fs.renameSync(src, target);
  } catch {
    fs.cpSync(src, target, { recursive: true });
    fs.rmSync(src, { recursive: true });
  }
  res.json({
    ok: true,
    trashed: toPosix(path.relative(TRASH_DIR, target)),
  });
});
