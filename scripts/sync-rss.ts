/**
 * RSS と Apple Podcasts の情報を data/ に書き出す。
 *   data/show.json
 *   data/episodes/{guid}/meta.json
 * 内容が変わらなければファイルは書き換えない（cron で差分があるときだけコミットするため）。
 */
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import config from "../site.config.json" with { type: "json" };
import type { EpisodeMeta } from "../src/lib/types.ts";
import { parseFeed } from "./lib/rss.ts";
import { fetchAppleEpisodes, matchApple } from "./lib/apple.ts";

const DATA_DIR = path.resolve(import.meta.dirname, "../data");
const EPISODES_DIR = path.join(DATA_DIR, "episodes");

async function readJson<T>(file: string): Promise<T | null> {
  if (!existsSync(file)) return null;
  return JSON.parse(await readFile(file, "utf8")) as T;
}

/** 変わったときだけ書く。書いたら true */
async function writeJsonIfChanged(file: string, value: unknown): Promise<boolean> {
  const next = JSON.stringify(value, null, 2) + "\n";
  if (existsSync(file) && (await readFile(file, "utf8")) === next) return false;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, next);
  return true;
}

async function main() {
  const res = await fetch(config.feed.rss);
  if (!res.ok) throw new Error(`Failed to fetch RSS: ${res.status}`);
  const { show, episodes } = parseFeed(await res.text());
  if (episodes.length === 0) throw new Error("RSS has no episodes; refusing to sync");

  let appleMatches = new Map<string, { trackViewUrl: string }>();
  try {
    appleMatches = matchApple(episodes, await fetchAppleEpisodes(config.feed.appleId));
  } catch (err) {
    // Apple が落ちていても同期は続ける（既存のリンクは残す）
    console.warn(`Apple lookup failed, keeping existing links: ${err}`);
  }

  const changed: string[] = [];
  if (await writeJsonIfChanged(path.join(DATA_DIR, "show.json"), show)) changed.push("show.json");

  for (const { spotifyUrl, ...ep } of episodes) {
    const file = path.join(EPISODES_DIR, ep.guid, "meta.json");
    const prev = await readJson<EpisodeMeta>(file);
    const apple = appleMatches.get(ep.guid)?.trackViewUrl ?? prev?.links.apple;
    const meta: EpisodeMeta = {
      ...ep,
      links: {
        ...(spotifyUrl ? { spotify: spotifyUrl } : {}),
        ...(apple ? { apple } : {}),
      },
    };
    if (await writeJsonIfChanged(file, meta)) {
      changed.push(`${prev ? "updated" : "added"}: ${ep.title}`);
    }
  }

  // RSS から消えた回はデータを消さずに警告だけ出す（文字起こしなどを失わないため）
  const inFeed = new Set(episodes.map((e) => e.guid));
  const stored = existsSync(EPISODES_DIR) ? await readdir(EPISODES_DIR) : [];
  for (const guid of stored.filter((g) => !inFeed.has(g))) {
    console.warn(`Episode ${guid} is no longer in the RSS feed`);
  }

  const withApple = episodes.filter((e) => appleMatches.has(e.guid)).length;
  console.log(`Synced ${episodes.length} episodes (Apple links matched: ${withApple})`);
  console.log(changed.length ? changed.map((c) => `  ${c}`).join("\n") : "  no changes");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
