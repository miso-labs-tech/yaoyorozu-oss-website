/** 検索 API（/api/*）。読み取り専用で、誰でも使える */
import { findEpisode, search, type SearchIndex } from "../src/lib/search.ts";
import type { CorpusEpisode } from "../src/lib/corpus.ts";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type",
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", ...CORS },
  });
}

export function episodeSummary(ep: CorpusEpisode) {
  const { transcript, description: _d, ...rest } = ep;
  return { ...rest, hasTranscript: !!transcript };
}

export async function handleApi(request: Request, url: URL, getIndex: () => Promise<SearchIndex>): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method not allowed" }, 405);

  const index = await getIndex();
  const path = url.pathname.replace(/\/+$/, "");

  if (path === "/api/search") {
    const q = url.searchParams.get("q") ?? "";
    if (!q.trim()) return json({ error: "q is required" }, 400);
    const limit = clamp(Number(url.searchParams.get("limit") ?? 20), 1, 100);
    const offset = clamp(Number(url.searchParams.get("offset") ?? 0), 0, 100000);
    return json(search(index, q, { episode: url.searchParams.get("episode") ?? undefined, limit, offset }));
  }

  if (path === "/api/episodes") {
    return json({ show: index.corpus.show, episodes: index.corpus.episodes.map(episodeSummary) });
  }

  const m = path.match(/^\/api\/episodes\/([^/]+)$/);
  if (m) {
    const ep = findEpisode(index.corpus, decodeURIComponent(m[1]));
    if (!ep) return json({ error: "episode not found" }, 404);
    return json({
      ...episodeSummary(ep),
      description: ep.description,
      transcript: ep.transcript && {
        engine: ep.transcript.engine,
        refinedBy: ep.transcript.refinedBy,
        segments: ep.transcript.segments.map(([start, end, text]) => ({ start, end, text })),
      },
    });
  }

  return json({ error: "not found" }, 404);
}

function clamp(n: number, min: number, max: number): number {
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : min;
}
