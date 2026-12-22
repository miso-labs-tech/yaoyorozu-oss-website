/**
 * podcast-db（https://github.com/henteko/podcast-db）で作った文字起こし（VTT）を取り込み、
 * data/episodes/{guid}/transcript.json に書き出す。
 *
 *   npm run import:podcast-db             # transcript.json が無い回だけ
 *   npm run import:podcast-db -- --force  # すべて作り直す
 *
 * podcast-db のデータの場所は PODCAST_DB_DIR（既定: ~/.podcast-db）。
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import config from "../site.config.json" with { type: "json" };
import type { EpisodeMeta, Transcript } from "../src/lib/types.ts";
import { episodeFile, readJson, writeJsonIfChanged } from "./lib/files.ts";
import { parseVtt, tokensToSegments } from "./lib/transcript.ts";

interface PodcastDb {
  podcasts: {
    rssUrl: string;
    episodes: { guid: string; title: string; transcriptPath?: string }[];
  }[];
}

/** podcast-db の文字起こしは deepgram-cli（nova-3・日本語・句読点あり）で作られている */
export const DEEPGRAM_SOURCE: Transcript["source"] = { engine: "deepgram", model: "nova-3", language: "ja" };

async function main() {
  const force = process.argv.includes("--force");
  const dir = process.env.PODCAST_DB_DIR ?? path.join(os.homedir(), ".podcast-db");
  const db = JSON.parse(await readFile(path.join(dir, "db.json"), "utf8")) as PodcastDb;
  const podcast = db.podcasts.find((p) => p.rssUrl === config.feed.rss);
  if (!podcast) throw new Error(`podcast-db に ${config.feed.rss} が登録されていません`);

  let imported = 0;
  for (const ep of podcast.episodes) {
    if (!ep.transcriptPath || !existsSync(ep.transcriptPath)) continue;
    if (!(await readJson<EpisodeMeta>(episodeFile(ep.guid, "meta.json")))) {
      console.warn(`skip (not in data/): ${ep.title}`);
      continue;
    }
    const out = episodeFile(ep.guid, "transcript.json");
    if (!force && existsSync(out)) continue;

    const segments = tokensToSegments(parseVtt(await readFile(ep.transcriptPath, "utf8")));
    const transcript: Transcript = { source: DEEPGRAM_SOURCE, segments };
    if (await writeJsonIfChanged(out, transcript)) {
      imported++;
      console.log(`imported: ${ep.title} (${segments.length} segments)`);
    }
  }
  console.log(`Imported ${imported} transcripts`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
