/**
 * 文字起こしが無い回を、Deepgram で文字起こしし、Gemini で整形して
 * data/episodes/{guid}/transcript.json に書き出す（GitHub Actions で新しい回に使う）。
 *
 * Deepgram の設定: nova-3・日本語・句読点あり。
 *
 *   DEEPGRAM_API_KEY=... GEMINI_API_KEY=... npm run transcribe
 *   npm run transcribe -- --limit 2         # 一度に処理する回数（既定 1）
 *   npm run transcribe -- --guid <guid>     # 特定の回だけ（既存があっても作り直す）
 *
 * GEMINI_API_KEY が無ければ整形せずに書き出す。GEMINI_MODEL でモデルを変えられる。
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Transcript } from "../src/lib/types.ts";
import { plainText } from "../src/lib/format.ts";
import { DATA_DIR, episodeFile, writeJsonIfChanged } from "./lib/files.ts";
import { loadEpisodesForScripts } from "./lib/episodes.ts";
import { tokensToSegments, type TimedToken } from "./lib/transcript.ts";
import { DEFAULT_GEMINI_MODEL, refineSegments } from "./lib/gemini.ts";

const DEEPGRAM_PARAMS = { model: "nova-3", language: "ja", punctuate: "true" };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

async function deepgram(audioUrl: string, apiKey: string): Promise<TimedToken[]> {
  const audio = await fetch(audioUrl);
  if (!audio.ok) throw new Error(`Failed to download audio: ${audio.status}`);
  const body = Buffer.from(await audio.arrayBuffer());
  console.log(`  downloaded ${(body.length / 1024 / 1024).toFixed(1)} MB`);

  const res = await fetch(`https://api.deepgram.com/v1/listen?${new URLSearchParams(DEEPGRAM_PARAMS)}`, {
    method: "POST",
    headers: {
      Authorization: `Token ${apiKey}`,
      "Content-Type": audio.headers.get("content-type") ?? "audio/mpeg",
    },
    body,
  });
  if (!res.ok) throw new Error(`Deepgram API error (${res.status}): ${await res.text()}`);
  const data = (await res.json()) as {
    results?: { channels?: { alternatives?: { words?: { word: string; punctuated_word?: string; start: number; end: number }[] }[] }[] };
  };
  const words = data.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
  return words.map((w) => ({ text: w.punctuated_word ?? w.word, start: w.start, end: w.end }));
}

/** キーが使えるかを、料金のかからない API で確かめる（無効なら失敗させて気づけるようにする） */
async function checkDeepgramKey(apiKey: string): Promise<void> {
  const res = await fetch("https://api.deepgram.com/v1/projects", { headers: { Authorization: `Token ${apiKey}` } });
  if (!res.ok) throw new Error(`DEEPGRAM_API_KEY is not valid (${res.status}): ${await res.text()}`);
  const { projects } = (await res.json()) as { projects?: unknown[] };
  console.log(`Deepgram API key OK (${projects?.length ?? 0} project(s))`);
}

async function main() {
  const deepgramKey = process.env.DEEPGRAM_API_KEY;
  if (!deepgramKey) {
    console.log("DEEPGRAM_API_KEY is not set; skipping transcription");
    return;
  }
  await checkDeepgramKey(deepgramKey);
  const geminiKey = process.env.GEMINI_API_KEY;
  const geminiModel = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const limit = Number(arg("limit") ?? 1);
  const guid = arg("guid");

  const episodes = await loadEpisodesForScripts();
  const targets = guid
    ? episodes.filter((e) => e.guid === guid)
    : episodes.filter((e) => !existsSync(episodeFile(e.guid, "transcript.json"))).slice(0, limit);
  if (targets.length === 0) {
    console.log("No episodes to transcribe");
    return;
  }
  const glossary = JSON.parse(await readFile(path.join(DATA_DIR, "glossary.json"), "utf8"));

  for (const ep of targets) {
    console.log(`Transcribing: ${ep.title}`);
    const tokens = await deepgram(ep.audioUrl, deepgramKey);
    if (tokens.length === 0) throw new Error("Deepgram returned no words");
    let segments = tokensToSegments(tokens);
    console.log(`  ${segments.length} segments`);

    const transcript: Transcript = {
      source: { engine: "deepgram", ...pick(DEEPGRAM_PARAMS, "model", "language") },
      segments,
    };
    if (geminiKey) {
      const r = await refineSegments(segments, { title: ep.title, description: plainText(ep.description), glossary }, {
        apiKey: geminiKey,
        model: geminiModel,
      });
      console.log(`  refined ${r.refinedCount} segments with ${geminiModel} (failed chunks: ${r.failedChunks})`);
      transcript.segments = r.segments;
      if (r.failedChunks === 0) transcript.refinedBy = { engine: "gemini", model: geminiModel };
    } else {
      console.log("  GEMINI_API_KEY is not set; skipping refinement");
    }
    await writeJsonIfChanged(episodeFile(ep.guid, "transcript.json"), transcript);
  }
}

function pick<T extends Record<string, string>, K extends keyof T>(o: T, ...keys: K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((k) => [k, o[k]])) as Pick<T, K>;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
