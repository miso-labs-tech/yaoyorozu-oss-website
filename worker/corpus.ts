import type { Corpus } from "../src/lib/corpus.ts";
import { buildIndex, type SearchIndex } from "../src/lib/search.ts";

/** ビルドで作った /data/corpus.json を読み、同じ isolate の中では使い回す */
let cached: { version: string; index: Promise<SearchIndex> } | null = null;

export function loadIndex(env: Env, request: Request): Promise<SearchIndex> {
  // デプロイごとに読み直す（isolate が古いデータを持ち続けないように）
  const version = env.CF_VERSION_METADATA?.id ?? "dev";
  if (cached?.version === version) return cached.index;
  const index = env.ASSETS.fetch(new Request(new URL("/data/corpus.json", request.url)))
    .then((res) => {
      if (!res.ok) throw new Error(`corpus.json: ${res.status}`);
      return res.json() as Promise<Corpus>;
    })
    .then(buildIndex);
  index.catch(() => {
    if (cached?.index === index) cached = null;
  });
  cached = { version, index };
  return index;
}
