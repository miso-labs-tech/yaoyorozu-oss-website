/**
 * 文字起こしから、3 行の要約とチャプター（時刻付きの目次）を Gemini で作る。
 * チャプターの開始位置は、文字起こしのセグメント番号で答えさせて、その開始時刻を使う（時刻のずれを防ぐ）。
 */
import { GoogleGenAI, Type } from "@google/genai";
import type { Chapter, EpisodeSummary, TranscriptSegment } from "../../src/lib/types.ts";
import { formatTimecode } from "../../src/lib/format.ts";
import { DEFAULT_GEMINI_MODEL, withRetry } from "./gemini.ts";

const SYSTEM = `あなたは技術系ポッドキャストの編集者です。
エピソードの文字起こしを読んで、リスナー向けの「3行の要約」と「チャプター」を作ってください。

要約:
- ちょうど3つの文。1つあたり60文字程度まで
- 何のOSS・技術について、どんな論点を話したかが分かるように書く。宣伝文句や誇張はしない
- 固有名詞は番組のタイトル・概要欄の表記に合わせる（文字起こしには誤認識があるため）

チャプター:
- 話題の切り替わりで区切り、全体で5〜12個
- 最初のチャプターは segment 0 から始める
- title は 25 文字程度までの短い見出し。「〜について」「〜の話」で終わらせない
- start には、そのチャプターが始まるセグメントの番号（行頭の #番号）を入れる。番号は昇順にする`;

export async function summarize(
  segments: TranscriptSegment[],
  ctx: { title: string; description: string },
  { apiKey, model = DEFAULT_GEMINI_MODEL }: { apiKey: string; model?: string },
): Promise<EpisodeSummary> {
  const ai = new GoogleGenAI({ apiKey });
  const lines = segments.map((s, i) => `#${i} [${formatTimecode(s.start)}] ${s.text}`).join("\n");

  const result = await withRetry(async () => {
    const res = await ai.models.generateContent({
      model,
      contents: `# 番組の情報\nタイトル: ${ctx.title}\n\n概要欄:\n${ctx.description}\n\n# 文字起こし\n${lines}`,
      config: {
        systemInstruction: SYSTEM,
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.ARRAY, items: { type: Type.STRING } },
            chapters: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: { start: { type: Type.INTEGER }, title: { type: Type.STRING } },
                required: ["start", "title"],
              },
            },
          },
          required: ["summary", "chapters"],
        },
      },
    });
    const json = JSON.parse(res.text ?? "{}") as { summary?: string[]; chapters?: { start: number; title: string }[] };
    const summary = (json.summary ?? []).map((s) => s.trim()).filter(Boolean);
    const chapters = normalizeChapters(json.chapters ?? [], segments);
    if (summary.length < 2 || summary.length > 4) throw new Error(`unexpected summary length: ${summary.length}`);
    if (chapters.length < 3) throw new Error(`too few chapters: ${chapters.length}`);
    return { summary: summary.slice(0, 3), chapters };
  });

  return { generatedBy: { engine: "gemini", model }, ...result };
}

/** セグメント番号を時刻に直し、範囲外・逆順・重複を取り除く。最初のチャプターは 0 秒にする */
export function normalizeChapters(raw: { start: number; title: string }[], segments: TranscriptSegment[]): Chapter[] {
  const chapters: Chapter[] = [];
  let last = -1;
  for (const c of raw) {
    const title = c.title?.trim();
    if (!title || !Number.isInteger(c.start) || c.start < 0 || c.start >= segments.length || c.start <= last) continue;
    chapters.push({ start: chapters.length === 0 ? 0 : segments[c.start].start, title });
    last = c.start;
  }
  return chapters;
}
