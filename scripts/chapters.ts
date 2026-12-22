/**
 * 文字起こしからチャプターを Gemini で作り、data/episodes/{guid}/chapters.json に書き出す。
 *
 *   GEMINI_API_KEY=... npm run chapters -- --guid <guid>       # 1回分（既存があっても作り直す）
 *   GEMINI_API_KEY=... npm run chapters -- --all --limit 5     # chapters.json が無い回を新しい順に
 *
 * GEMINI_MODEL でモデルを変えられる。
 */
import { existsSync } from "node:fs";
import type { Transcript } from "../src/lib/types.ts";
import { plainText } from "../src/lib/format.ts";
import { episodeFile, readJson, writeJsonIfChanged } from "./lib/files.ts";
import { loadEpisodesForScripts } from "./lib/episodes.ts";
import { DEFAULT_GEMINI_MODEL } from "./lib/gemini.ts";
import { generateChapters } from "./lib/chapters.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.log("GEMINI_API_KEY is not set; skipping chapters");
    return;
  }
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const guids = (arg("guid") ?? "").split(",").filter(Boolean);
  const all = process.argv.includes("--all");
  const limit = Number(arg("limit") ?? Infinity);
  if (guids.length === 0 && !all) throw new Error("Specify --guid <guid>[,<guid>...] or --all");

  const episodes = (await loadEpisodesForScripts()).filter((ep) =>
    guids.length ? guids.includes(ep.guid) : !existsSync(episodeFile(ep.guid, "chapters.json")),
  );
  let done = 0;
  let failed = 0;
  for (const ep of episodes) {
    if (done >= limit) break;
    const transcript = await readJson<Transcript>(episodeFile(ep.guid, "transcript.json"));
    if (!transcript) continue;
    console.log(`Generating chapters: ${ep.title}`);
    try {
      const s = await generateChapters(transcript.segments, { title: ep.title, description: plainText(ep.description) }, { apiKey, model });
      await writeJsonIfChanged(episodeFile(ep.guid, "chapters.json"), s);
      console.log(`  ${s.chapters.length} chapters`);
    } catch (err) {
      failed++;
      console.error(`  failed: ${err}`);
    }
    done++;
  }
  if (done === 0) console.log("No episodes to generate chapters for");
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
