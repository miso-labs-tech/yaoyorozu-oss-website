import type { APIRoute } from "astro";
import { buildCorpus } from "../lib/build-corpus.ts";
import { llmsTxt } from "../lib/markdown.ts";

export const GET: APIRoute = () =>
  new Response(llmsTxt(buildCorpus()), { headers: { "content-type": "text/plain; charset=utf-8" } });
