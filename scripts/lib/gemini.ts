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

export async function refineSegments(
  segments: TranscriptSegment[],
  ctx: RefineContext,
  { apiKey, model = DEFAULT_GEMINI_MODEL }: { apiKey: string; model?: string },
): Promise<{ segments: TranscriptSegment[]; refinedCount: number; failedChunks: number }> {
  const ai = new GoogleGenAI({ apiKey });
  const out = segments.map((s) => ({ ...s }));
  let refinedCount = 0;
  let failedChunks = 0;

  for (let i = 0; i < segments.length; i += CHUNK) {
    const chunk = segments.slice(i, i + CHUNK).map((s, j) => ({ id: i + j, text: s.text }));
    try {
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
      const byId = new Map(items.map((it) => [it.id, it.text]));
      // 数や id が合わないチャンクは、ずれを防ぐため元のまま残す
      if (items.length !== chunk.length || chunk.some((c) => !byId.has(c.id))) {
        throw new Error(`segment count mismatch: sent ${chunk.length}, got ${items.length}`);
      }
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
  }
  return { segments: out, refinedCount, failedChunks };
}
