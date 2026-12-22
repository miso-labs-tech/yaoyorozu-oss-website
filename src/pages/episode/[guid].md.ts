import type { APIRoute, GetStaticPaths } from "astro";
import { buildCorpus } from "../../lib/build-corpus.ts";
import type { CorpusEpisode } from "../../lib/corpus.ts";
import { episodeMarkdown } from "../../lib/markdown.ts";

/** 文字起こし付きの Markdown（AI 向け） */
export const getStaticPaths = (() =>
  buildCorpus().episodes.map((ep) => ({ params: { guid: ep.guid }, props: { ep } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(episodeMarkdown((props as { ep: CorpusEpisode }).ep), {
    headers: { "content-type": "text/markdown; charset=utf-8" },
  });
