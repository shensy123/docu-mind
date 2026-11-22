// 语音 v2 通道①(批5b-1):百炼 paraformer-realtime-v2 实时识别 WS 整段转写。
// 溯源:任务书 §二.2;协议已核证(help.aliyun.com paraformer-realtime 客户端/服务端事件文档,2026-11-22):
//   握手 wss://dashscope.aliyuncs.com/api-ws/v1/inference + Authorization: Bearer $DASHSCOPE_API_KEY;
//   run-task(header.action/streaming=duplex + payload.task_group=audio/task=asr/function=recognition)
//   → task-started → 二进制 PCM 帧(单声道) → finish-task → result-generated*(output.sentence.text/sentence_end)
//   → task-finished;失败=task-failed(header.error_code/error_message);计费时长=payload.usage.duration(秒,sentence_end 时返回)。
// 约束:浏览器不直连(key 不落前端),整段 WAV 进 BFF、BFF 内走 WS 流式聚合后整段返回——双跳转发的整段形态。
import { type Request, type Response } from "express";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import WebSocket from "ws";

const DASHSCOPE_WS = "wss://dashscope.aliyuncs.com/api-ws/v1/inference";

/** WAV(44 字节头 PCM16 单声道)→PCM 裸流;头异常时原样返回(服务端会报格式错,不静默) */
const wavToPcm = (wav: Buffer): Buffer => {
  if (
    wav.length > 44 &&
    wav.toString("ascii", 0, 4) === "RIFF" &&
    wav.toString("ascii", 8, 12) === "WAVE"
  ) {
    return wav.subarray(44);
  }
  return wav;
};

interface ParaformerResult {
  text: string;
  durationSec: number; // 官方计费时长累计(秒)——前端已用时长卡的数据源
}

/** 调百炼 paraformer-realtime-v2(默认模型可 env 覆盖);超时兜底防 WS 挂起 */
const paraformerTranscribe = (
  pcm: Buffer,
  sampleRate: number,
  timeoutMs = 30000,
): Promise<ParaformerResult> =>
  new Promise((resolve, reject) => {
    const apiKey = process.env.DASHSCOPE_API_KEY;
    if (!apiKey) {
      reject(new Error("服务端未配置 DASHSCOPE_API_KEY"));
      return;
    }
    const model = process.env.NIGHTLAB_ASR_MODEL || "paraformer-realtime-v2";
    const taskId = crypto.randomUUID();
    const socket = new WebSocket(DASHSCOPE_WS, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    let text = "";
    let durationSec = 0;
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // 已关
      }
      fn();
    };
    const timer = setTimeout(() => finish(() => reject(new Error("识别超时(30s)"))), timeoutMs);

    socket.on("open", () => {
      socket.send(
        JSON.stringify({
          header: { action: "run-task", task_id: taskId, streaming: "duplex" },
          payload: {
            task_group: "audio",
            task: "asr",
            function: "recognition",
            model,
            parameters: { format: "pcm", sample_rate: sampleRate },
            input: {},
          },
        }),
      );
    });

    socket.on("message", (data: WebSocket.RawData, isBinary: boolean) => {
      if (isBinary) return; // 该协议服务端只发文本事件
      let event: {
        header?: { event?: string; error_code?: string; error_message?: string };
        payload?: {
          output?: { sentence?: { text?: string; sentence_end?: boolean } };
          usage?: { duration?: number };
        };
      };
      try {
        event = JSON.parse(String(data));
      } catch {
        return;
      }
      const name = event.header?.event;
      if (name === "task-started") {
        // 分帧发送(100ms@16k=3200 字节),发送完毕 finish-task
        const CHUNK = (sampleRate * 2) / 10;
        for (let offset = 0; offset < pcm.length; offset += CHUNK) {
          socket.send(pcm.subarray(offset, Math.min(offset + CHUNK, pcm.length)));
        }
        socket.send(
          JSON.stringify({
            header: { action: "finish-task", task_id: taskId, streaming: "duplex" },
            payload: { input: {} },
          }),
        );
      } else if (name === "result-generated") {
        const sentence = event.payload?.output?.sentence;
        if (sentence?.sentence_end && sentence.text) {
          text += sentence.text;
        }
        const usage = event.payload?.usage?.duration;
        if (typeof usage === "number") durationSec += usage;
      } else if (name === "task-finished") {
        finish(() => resolve({ text, durationSec }));
      } else if (name === "task-failed") {
        const code = event.header?.error_code || "UNKNOWN";
        const msg = event.header?.error_message || "";
        finish(() => reject(new Error(`百炼识别失败(${code}): ${msg}`)));
      }
    });

    socket.on("error", (err) => {
      finish(() => reject(new Error(`百炼连接失败: ${err.message}`)));
    });
    socket.on("close", () => {
      finish(() => reject(new Error("百炼连接提前关闭(任务未完成)")));
    });
  });

/** 采样率探测:WAV 头 24-28 字节小端;缺头按 16k(前端 voiceRecorder 恒 16k) */
const detectSampleRate = (wav: Buffer): number => {
  if (wav.length > 44 && wav.toString("ascii", 0, 4) === "RIFF") {
    return wav.readUInt32LE(24);
  }
  return 16000;
};

export const voiceAsrHandler = async (req: Request, res: Response) => {
  const audio = req.body as Buffer;
  if (!Buffer.isBuffer(audio) || audio.length === 0) {
    res.status(400).json({ error: "音频数据为空" });
    return;
  }
  if (audio.length > 15 * 1024 * 1024) {
    res.status(413).json({ error: "音频过大(上限 15MB)" });
    return;
  }
  try {
    const sampleRate = detectSampleRate(audio);
    let result = await paraformerTranscribe(wavToPcm(audio), sampleRate);
    // 百炼侧偶发零输出(2026-11-22 实证:同一录音首发 text=""&&durationSec=0,重放即出字)——
    // 空结果自动重试一次;两次皆空如实返回,由前端提示用户重说
    if (!result.text && result.durationSec === 0) {
      console.warn("paraformer 空结果,自动重试一次");
      result = await paraformerTranscribe(wavToPcm(audio), sampleRate);
    }
    res.json({ text: result.text, durationSec: result.durationSec, channel: "paraformer" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("语音v2转写失败:", message);
    res.status(502).json({ error: message });
  }
};

// ---------- Edge-TTS 合成样本(O1 自测数据:无真人录音时生成合成近似,晨报如实标注) ----------
/** 用 edge-tts(若本机可用)生成中文测试语音;产物落系统临时目录,不进仓 */
export const synthesizeTestSample = async (text: string): Promise<string | null> => {
  const outFile = path.join(os.tmpdir(), `dm-voice-test-${Date.now()}.mp3`);
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        "edge-tts",
        ["--text", text, "--voice", "zh-CN-XiaoxiaoNeural", "--write-media", outFile],
        {
          shell: process.platform === "win32",
        },
      );
      child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
      child.on("error", reject);
    });
    return fs.existsSync(outFile) ? outFile : null;
  } catch {
    return null; // edge-tts 不可用——晨报标注「合成样本不可得,实测用真人待用户晨验」
  }
};
