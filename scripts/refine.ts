/**
 * 既にある文字起こし（data/episodes/{guid}/transcript.json）を Gemini で整形する。
 * 区切りと時刻は変えず、本文の誤認識・表記・句読点だけを直す。
 *
 *   GEMINI_API_KEY=... npm run refine -- --guid <guid>     # 1回分（整形済みでもやり直す）
 *   GEMINI_API_KEY=... npm run refine -- --all --limit 5   # 未整形の回を新しい順に
 *
 * GEMINI_MODEL でモデルを変えられる。
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Transcript } from "../src/lib/types.ts";
import { plainText } from "../src/lib/format.ts";
import { DATA_DIR, episodeFile, readJson, writeJsonIfChanged } from "./lib/files.ts";
import { loadEpisodesForScripts } from "./lib/episodes.ts";
import { DEFAULT_GEMINI_MODEL, refineSegments } from "./lib/gemini.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const guid = arg("guid");
  const all = process.argv.includes("--all");
  const limit = Number(arg("limit") ?? Infinity);
  if (!guid && !all) throw new Error("Specify --guid <guid> or --all");

  const glossary = JSON.parse(await readFile(path.join(DATA_DIR, "glossary.json"), "utf8"));
  const episodes = await loadEpisodesForScripts();
  const targets: { ep: (typeof episodes)[number]; transcript: Transcript }[] = [];
  for (const ep of episodes) {
    if (guid && ep.guid !== guid) continue;
    const transcript = await readJson<Transcript>(episodeFile(ep.guid, "transcript.json"));
    if (!transcript) continue;
    if (!guid && transcript.refinedBy) continue;
    targets.push({ ep, transcript });
    if (targets.length >= limit) break;
  }
  if (targets.length === 0) {
    console.log("No transcripts to refine");
    return;
  }

  let failed = 0;
  for (const { ep, transcript } of targets) {
    console.log(`Refining: ${ep.title} (${transcript.segments.length} segments, ${model})`);
    const r = await refineSegments(
      transcript.segments,
      { title: ep.title, description: plainText(ep.description), glossary },
      { apiKey, model },
    );
    console.log(`  changed ${r.refinedCount} segments (failed chunks: ${r.failedChunks})`);
    if (r.failedChunks > 0) {
      // 一部でも失敗したら書き出さない（次回やり直す）
      failed++;
      continue;
    }
    await writeJsonIfChanged(episodeFile(ep.guid, "transcript.json"), {
      source: transcript.source,
      refinedBy: { engine: "gemini", model },
      segments: r.segments,
    } satisfies Transcript);
  }
  if (failed > 0) {
    console.error(`${failed} episode(s) failed`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
