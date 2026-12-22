/**
 * Gemini で文字起こしを整形する。
 * セグメントの区切りと時刻はそのままにして、本文の誤認識・表記・句読点だけを直させる。
 */
import { GoogleGenAI, Type } from "@google/genai";
import type { TranscriptSegment } from "../../src/lib/types.ts";

export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

export interface RefineContext {
  title: string;
  /** 概要欄（プレーンテキスト）。固有名詞のヒントに使う */
  description: string;
  glossary: unknown;
}

const SYSTEM = `あなたはポッドキャストの文字起こしを整える編集者です。
音声認識の結果を、読みやすい日本語に整えてください。

守ること:
- 話された内容を変えない。要約・省略・言い換え・追記をしない
- 直すのは、音声認識の誤り（特に人名・OSS名・技術用語）、不要な空白、句読点だけ
- 固有名詞は、番組のタイトル・概要欄・用語集にある表記に合わせる（例: 「ph p」→「PHP」、「片辻さん」→「catatsuyさん」）
- 自信がない語は元のまま残す
- 「えー」「あの」などのフィラーはそのまま残してよい
- 入力と同じ id のセグメントを、同じ数・同じ順で返す。セグメントをまたいで文を移さない`;

const CHUNK = 80;
const PARALLEL = 4;
const RETRIES = 4;

/** 一時的なエラー（レート制限・タイムアウト・形式の崩れ）は待ってやり直す */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const wait = 2 ** attempt * 5000;
      console.warn(`  retrying in ${wait / 1000}s: ${String(err).slice(0, 200)}`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw lastErr;
}

export async function refineSegments(
  segments: TranscriptSegment[],
  ctx: RefineContext,
  { apiKey, model = DEFAULT_GEMINI_MODEL }: { apiKey: string; model?: string },
): Promise<{ segments: TranscriptSegment[]; refinedCount: number; failedChunks: number }> {
  const ai = new GoogleGenAI({ apiKey });
  const out = segments.map((s) => ({ ...s }));
  let refinedCount = 0;
  let failedChunks = 0;

  const refineChunk = async (i: number) => {
    const chunk = segments.slice(i, i + CHUNK).map((s, j) => ({ id: i + j, text: s.text }));
    try {
      const items = await withRetry(async () => {
        const res = await ai.models.generateContent({
          model,
          contents: [
            `# 番組の情報\nタイトル: ${ctx.title}\n\n概要欄:\n${ctx.description}\n\n用語集:\n${JSON.stringify(ctx.glossary)}`,
            `# 整形するセグメント\n${JSON.stringify(chunk)}`,
          ].join("\n\n"),
          config: {
            systemInstruction: SYSTEM,
            temperature: 0,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: { id: { type: Type.INTEGER }, text: { type: Type.STRING } },
                required: ["id", "text"],
              },
            },
          },
        });
        const items = JSON.parse(res.text ?? "[]") as { id: number; text: string }[];
        const ids = new Set(items.map((it) => it.id));
        // 数や id が合わないチャンクは、ずれを防ぐため採用しない（やり直す）
        if (items.length !== chunk.length || chunk.some((c) => !ids.has(c.id))) {
          throw new Error(`segment count mismatch: sent ${chunk.length}, got ${items.length}`);
        }
        return items;
      });
      const byId = new Map(items.map((it) => [it.id, it.text]));
      for (const c of chunk) {
        const text = byId.get(c.id)!.trim();
        // 極端に長さが変わったものは要約・脱落とみなして採用しない
        if (text && text.length > c.text.length * 0.5 && text.length < c.text.length * 1.8 + 10) {
          if (text !== out[c.id].text) refinedCount++;
          out[c.id].text = text;
        }
      }
    } catch (err) {
      failedChunks++;
      console.warn(`  Gemini refine failed for segments ${i}-${i + chunk.length - 1}: ${err}`);
    }
  };

  // チャンクを PARALLEL 個ずつ並行して送る
  const starts: number[] = [];
  for (let i = 0; i < segments.length; i += CHUNK) starts.push(i);
  for (let k = 0; k < starts.length; k += PARALLEL) {
    await Promise.all(starts.slice(k, k + PARALLEL).map(refineChunk));
  }
  return { segments: out, refinedCount, failedChunks };
}
