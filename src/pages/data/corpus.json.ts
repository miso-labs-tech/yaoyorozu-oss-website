import type { APIRoute } from "astro";
import { buildCorpus } from "../../lib/build-corpus.ts";

/** 検索 API・MCP 用のデータ。Worker がここから読む */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(buildCorpus()), { headers: { "content-type": "application/json; charset=utf-8" } });
