import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import type { EpisodeMeta } from "../../src/lib/types.ts";
import { EPISODES_DIR, episodeFile, readJson } from "./files.ts";

/** data/ の全エピソード（新しい順） */
export async function loadEpisodesForScripts(): Promise<EpisodeMeta[]> {
  if (!existsSync(EPISODES_DIR)) return [];
  const metas = await Promise.all(
    (await readdir(EPISODES_DIR)).map((guid) => readJson<EpisodeMeta>(episodeFile(guid, "meta.json"))),
  );
  return metas.filter((m): m is EpisodeMeta => m !== null).sort((a, b) => b.pubDate.localeCompare(a.pubDate));
}
