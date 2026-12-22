import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import type { EpisodeMeta, EpisodeChapters, Show, Transcript } from "./types.ts";

const DATA_DIR = path.resolve(process.cwd(), "data");

export function loadShow(): Show {
  return JSON.parse(readFileSync(path.join(DATA_DIR, "show.json"), "utf8"));
}

/** 新しい順 */
export function loadEpisodes(): EpisodeMeta[] {
  const dir = path.join(DATA_DIR, "episodes");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((guid) => existsSync(path.join(dir, guid, "meta.json")))
    .map((guid) => JSON.parse(readFileSync(path.join(dir, guid, "meta.json"), "utf8")) as EpisodeMeta)
    .sort((a, b) => b.pubDate.localeCompare(a.pubDate));
}

export function loadTranscript(guid: string): Transcript | null {
  const file = path.join(DATA_DIR, "episodes", guid, "transcript.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Transcript) : null;
}

export function loadChapters(guid: string): EpisodeChapters | null {
  const file = path.join(DATA_DIR, "episodes", guid, "chapters.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as EpisodeChapters) : null;
}
