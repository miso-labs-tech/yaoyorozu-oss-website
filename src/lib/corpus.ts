/**
 * 検索 API・MCP が使うデータ（/data/corpus.json）の形。
 * ビルド時に data/ から作って静的アセットとして配り、Worker が読み込む。
 */
export interface Corpus {
  show: { name: string; description: string; url: string };
  episodes: CorpusEpisode[];
}

export interface CorpusEpisode {
  guid: string;
  number: number | null;
  title: string;
  guest: string | null;
  /** ISO 8601 */
  pubDate: string;
  duration: string;
  durationSec: number;
  /** サイトのページ */
  url: string;
  /** 文字起こし付きの Markdown */
  markdownUrl: string;
  audioUrl: string;
  links: { spotify?: string; apple?: string };
  /** 概要欄の本文（プレーンテキスト） */
  description: string;
  transcript: {
    engine: string;
    refinedBy: string | null;
    /** [開始秒, 終了秒, 本文] */
    segments: [number, number, string][];
    /** 検索用。各セグメントを normalize してつないだもの（ビルド時に作り、Worker の CPU 時間を節約する） */
    searchText: string;
    /** searchText の中で、各セグメントが始まる位置 */
    searchOffsets: number[];
  } | null;
}
