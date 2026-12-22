export interface AppleEpisode {
  trackName: string;
  trackViewUrl: string;
  releaseDate: string;
}

export async function fetchAppleEpisodes(appleId: string): Promise<AppleEpisode[]> {
  const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(appleId)}&media=podcast&entity=podcastEpisode&limit=200`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Apple lookup failed: ${res.status}`);
  const data = (await res.json()) as { results: any[] };
  return data.results
    .filter((r) => r.wrapperType === "podcastEpisode")
    .map((r) => ({
      trackName: String(r.trackName),
      trackViewUrl: cleanAppleUrl(String(r.trackViewUrl)),
      releaseDate: String(r.releaseDate),
    }));
}

function cleanAppleUrl(url: string): string {
  try {
    const u = new URL(url);
    u.searchParams.delete("uo");
    return u.toString();
  } catch {
    return url;
  }
}

export function normalizeTitle(title: string): string {
  return title.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "");
}

/** RSS のエピソードと Apple のエピソードを、タイトル完全一致 → 部分一致 → 同じ配信日 の順で対応づける */
export function matchApple(
  episodes: { guid: string; title: string; pubDate: string }[],
  apple: AppleEpisode[],
): Map<string, AppleEpisode> {
  const matches = new Map<string, AppleEpisode>();
  const rest = new Set(apple);
  const pass = (pred: (ep: (typeof episodes)[number], a: AppleEpisode) => boolean) => {
    for (const ep of episodes) {
      if (matches.has(ep.guid)) continue;
      const hits = [...rest].filter((a) => pred(ep, a));
      if (hits.length >= 1) {
        matches.set(ep.guid, hits[0]);
        rest.delete(hits[0]);
      }
    }
  };
  pass((ep, a) => normalizeTitle(ep.title) === normalizeTitle(a.trackName));
  pass((ep, a) => {
    const x = normalizeTitle(ep.title);
    const y = normalizeTitle(a.trackName);
    return x.length > 0 && y.length > 0 && (x.includes(y) || y.includes(x));
  });
  // 同じ日に1本だけのときに限り、日付で対応づける
  for (const ep of episodes) {
    if (matches.has(ep.guid) || !ep.pubDate) continue;
    const day = ep.pubDate.slice(0, 10);
    const hits = [...rest].filter((a) => new Date(a.releaseDate).toISOString().slice(0, 10) === day);
    if (hits.length === 1) {
      matches.set(ep.guid, hits[0]);
      rest.delete(hits[0]);
    }
  }
  return matches;
}
