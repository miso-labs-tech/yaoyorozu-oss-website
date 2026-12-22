/**
 * WebVTT の文字起こしを取り込み、data/episodes/{guid}/transcript.json に書き出す。
 * 文単位のセグメントにまとめ直す（Deepgram の日本語の結果のような、単語ごとの空白も詰める）。
 *
 *   npm run import:vtt -- --guid <guid> <file.vtt>
 *   npm run import:vtt -- --guid <guid> <file.vtt> --engine deepgram --model nova-3
 */
import { readFile } from "node:fs/promises";
import type { EpisodeMeta, Transcript } from "../src/lib/types.ts";
import { episodeFile, readJson, writeJsonIfChanged } from "./lib/files.ts";
import { parseVtt, tokensToSegments } from "./lib/transcript.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}

async function main() {
  const guid = arg("guid");
  const file = process.argv.slice(2).find((a) => a.endsWith(".vtt"));
  if (!guid || !file) throw new Error("Usage: npm run import:vtt -- --guid <guid> <file.vtt>");
  const meta = await readJson<EpisodeMeta>(episodeFile(guid, "meta.json"));
  if (!meta) throw new Error(`Episode not found in data/: ${guid}`);

  const segments = tokensToSegments(parseVtt(await readFile(file, "utf8")));
  const transcript: Transcript = {
    source: {
      engine: arg("engine") ?? "deepgram",
      model: arg("model") ?? "nova-3",
      language: arg("language") ?? "ja",
    },
    segments,
  };
  await writeJsonIfChanged(episodeFile(guid, "transcript.json"), transcript);
  console.log(`imported: ${meta.title} (${segments.length} segments)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
