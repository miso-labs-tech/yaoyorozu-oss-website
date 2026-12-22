/** リモート MCP（/mcp）。読み取り専用のツールだけを出す */
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";
import { z } from "zod";
import { findEpisode, jstDate, search, timecode, transcriptText, type SearchIndex } from "../src/lib/search.ts";
import type { CorpusEpisode } from "../src/lib/corpus.ts";

const EpisodeId = z
  .union([z.number().int(), z.string()])
  .describe("回番号（例: 20）または guid");

const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });
const notFound = (id: unknown) => ({ ...text(`回が見つかりませんでした: ${id}。list_episodes で回番号を確認してください。`), isError: true });

function header(ep: CorpusEpisode): string {
  return [
    `# ${ep.title}`,
    `- 回番号: ${ep.number ?? "なし"} / guid: ${ep.guid}`,
    `- 公開日: ${jstDate(ep.pubDate)} / 長さ: ${ep.duration}`,
    ep.guest ? `- ゲスト: ${ep.guest}` : null,
    `- ページ: ${ep.url}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function createMcp(getIndex: () => Promise<SearchIndex>) {
  return createMcpHandler(async () => {
    const index = await getIndex();
    const { show } = index.corpus;
    const server = new McpServer(
      { name: "yaoyorozu-oss", title: show.name, version: "1.0.0" },
      {
        instructions:
          `${show.name}（${show.url}）は、毎回 OSS を取り上げて catatsuy と へんてこ が話す日本語の技術系ポッドキャストです。` +
          "全エピソードの文字起こしを検索・取得できます。文字起こしは自動のため誤りを含みます。" +
          "回を引用するときは、ページの URL（時刻付きの url があればそれ）を添えてください。",
      },
    );

    server.registerTool(
      "search_transcripts",
      {
        title: "文字起こしを検索",
        description:
          "全エピソードの文字起こしをキーワードで検索し、話している箇所（回・時刻・本文・その時刻から再生できる URL）を返す。" +
          "空白で区切った語はすべてが近くに出てくる箇所を探す。日本語の文字起こしなので、語は日本語の表記でも試すとよい（例: Rust / ラスト）。",
        inputSchema: z.object({
          query: z.string().min(1).describe("検索語。空白区切りで AND"),
          episode: EpisodeId.optional().describe("この回の中だけを検索する（回番号または guid）"),
          limit: z.number().int().min(1).max(50).default(20).describe("返す件数"),
          offset: z.number().int().min(0).default(0).describe("続きを取るときの開始位置"),
        }),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ query, episode, limit, offset }) => {
        const r = search(index, query, { episode, limit, offset });
        if (!r.total) return text(`「${query}」は見つかりませんでした。`);
        const lines = [
          `「${query}」: ${r.total} 件（${r.offset + 1}〜${r.offset + r.hits.length} 件目）`,
          `見つかった回: ${r.episodes.map((e) => `#${e.number ?? "?"}（${e.count}件）`).join(", ")}`,
          "",
          ...r.hits.map((h) => `## ${h.episode.title} [${h.timecode}]\n${h.text}\n${h.url}`),
        ];
        if (r.offset + r.hits.length < r.total) lines.push("", `続きは offset=${r.offset + r.hits.length} で取得できます。`);
        return text(lines.join("\n"));
      },
    );

    server.registerTool(
      "list_episodes",
      {
        title: "エピソードの一覧",
        description: "全エピソードの回番号・タイトル・ゲスト・公開日・長さ・URL を新しい順に返す。",
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () =>
        text(
          index.corpus.episodes
            .map((ep) => `- ${ep.title}（${jstDate(ep.pubDate)}, ${ep.duration}）${ep.url}`)
            .join("\n"),
        ),
    );

    server.registerTool(
      "get_episode",
      {
        title: "エピソードの詳細",
        description: "1 回分の情報と概要欄（話題・関連リンク）を返す。文字起こしは get_transcript で取る。",
        inputSchema: z.object({ episode: EpisodeId }),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ episode }) => {
        const ep = findEpisode(index.corpus, episode);
        if (!ep) return notFound(episode);
        return text(
          [
            header(ep),
            ep.links.apple ? `- Apple Podcasts: ${ep.links.apple}` : null,
            ep.links.spotify ? `- Spotify: ${ep.links.spotify}` : null,
            `- 文字起こし: ${ep.transcript ? `あり（${ep.transcript.segments.length} 段落）` : "なし"}`,
            "",
            "## 概要",
            ep.description,
          ]
            .filter((l) => l !== null)
            .join("\n"),
        );
      },
    );

    server.registerTool(
      "get_transcript",
      {
        title: "文字起こしを取得",
        description:
          "1 回分の文字起こしを「[時刻] 本文」の行で返す。長い回は途中で切れるので、返ってきた next_from で続きを取る。" +
          "from / to（秒）で範囲を指定できる（search_transcripts で見つけた箇所の前後を読むときなど）。",
        inputSchema: z.object({
          episode: EpisodeId,
          from: z.number().min(0).default(0).describe("開始（秒）"),
          to: z.number().min(0).optional().describe("終了（秒）。省略すると最後まで"),
          max_chars: z.number().int().min(1000).max(50000).default(20000).describe("返す最大文字数"),
        }),
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async ({ episode, from, to, max_chars }) => {
        const ep = findEpisode(index.corpus, episode);
        if (!ep) return notFound(episode);
        if (!ep.transcript) return text(`${header(ep)}\n\nこの回の文字起こしはまだありません。`);
        const r = transcriptText(ep, { from, to, maxChars: max_chars });
        const tail = r.nextFrom != null ? `\n\n（続きあり: next_from=${r.nextFrom}（${timecode(r.nextFrom)}）で取得）` : "";
        return text(`${header(ep)}\n\n${r.text || "（この範囲には発言がありません）"}${tail}`);
      },
    );

    return server;
  });
}
