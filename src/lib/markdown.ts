/** AI 向けの Markdown（/llms.txt と /episode/{guid}.md） */
import config from "../../site.config.json";
import type { Corpus, CorpusEpisode } from "./corpus.ts";
import { jstDate, timecode } from "./search.ts";

export function episodeMarkdown(ep: CorpusEpisode): string {
  const meta = [
    `- 回番号: ${ep.number ?? "なし"}`,
    `- 公開日: ${jstDate(ep.pubDate)}`,
    `- 長さ: ${ep.duration}`,
    ep.guest ? `- ゲスト: ${ep.guest}` : null,
    `- ページ: ${ep.url}`,
    ep.links.apple ? `- Apple Podcasts: ${ep.links.apple}` : null,
    ep.links.spotify ? `- Spotify: ${ep.links.spotify}` : null,
  ].filter(Boolean);
  const transcript = ep.transcript
    ? [
        `## 文字起こし`,
        ``,
        `自動の文字起こし（${ep.transcript.engine}${ep.transcript.refinedBy ? `、${ep.transcript.refinedBy} で整形` : ""}）のため、誤りを含みます。` +
          `[時刻] はその位置から再生できるページ（${ep.url}?t=秒）に対応します。`,
        ``,
        ...ep.transcript.segments.map(([start, , text]) => `[${timecode(start)}] ${text}`),
      ]
    : [`## 文字起こし`, ``, `まだありません。`];
  return [`# ${ep.title}`, ``, ...meta, ``, `## 概要`, ``, ep.description, ``, ...transcript, ``].join("\n");
}

export function llmsTxt(corpus: Corpus): string {
  const base = corpus.show.url;
  return [
    `# ${corpus.show.name}`,
    ``,
    `> ${corpus.show.description}`,
    ``,
    `日本語の技術系ポッドキャストです。全エピソードの文字起こし（自動のため誤りを含みます）を公開しており、AI エージェントから検索・取得できます。`,
    ``,
    `## AI エージェントから使う`,
    ``,
    `- リモート MCP サーバー: ${base}/mcp （Streamable HTTP、認証なし、読み取り専用）`,
    `  - search_transcripts: 文字起こしをキーワードで検索（回・時刻・本文・その時刻から再生できる URL）`,
    `  - list_episodes / get_episode: 回の一覧と詳細（概要欄・関連リンク）`,
    `  - get_transcript: 1 回分の文字起こし（時刻の範囲を指定できる）`,
    `- 検索 API: ${base}/api/search?q=検索語 （episode=回番号、limit、offset）`,
    `- 回の一覧 API: ${base}/api/episodes 、1 回分: ${base}/api/episodes/{回番号または guid}`,
    `- 使い方（人向け）: ${base}/ai`,
    `- データとコード: ${config.repository} （文字起こしの誤りの修正 PR を歓迎します）`,
    ``,
    `## エピソード（新しい順。リンク先は文字起こし付きの Markdown）`,
    ``,
    ...corpus.episodes.map((ep) => `- [${ep.title}](${ep.markdownUrl}): ${jstDate(ep.pubDate)}、${ep.duration}`),
    ``,
  ].join("\n");
}
