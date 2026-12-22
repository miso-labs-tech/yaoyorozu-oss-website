/** data/show.json */
export interface Show {
  title: string;
  /** RSS の channel/description（HTML を含むことがある） */
  description: string;
  imageUrl: string;
  author: string;
}

/** data/episodes/{guid}/meta.json */
export interface EpisodeMeta {
  /** RSS の guid。サイトの URL（/episode/{guid}）とデータのキーに使う */
  guid: string;
  /** タイトル先頭の「#33」から取った回番号。無ければ null */
  number: number | null;
  title: string;
  /** RSS の description（HTML） */
  description: string;
  /** ISO 8601 */
  pubDate: string;
  /** RSS の itunes:duration（例: "01:10:28"） */
  duration: string;
  durationSec: number;
  audioUrl: string;
  links: {
    spotify?: string;
    apple?: string;
  };
}

/** data/episodes/{guid}/transcript.json */
export interface Transcript {
  source: {
    /** 文字起こしに使ったもの（例: "deepgram"） */
    engine: string;
    model: string;
    language: string;
  };
  /** 文字起こしの後に LLM で整形した場合、その情報 */
  refinedBy?: {
    engine: string;
    model: string;
  };
  segments: TranscriptSegment[];
}

export interface TranscriptSegment {
  /** 公開音声の先頭からの秒 */
  start: number;
  end: number;
  text: string;
}

/** data/episodes/{guid}/summary.json（文字起こしから LLM で生成） */
export interface EpisodeSummary {
  generatedBy: { engine: string; model: string };
  /** 3 行の要約 */
  summary: string[];
  chapters: Chapter[];
}

export interface Chapter {
  /** 公開音声の先頭からの秒（文字起こしのセグメントの開始時刻に合わせる） */
  start: number;
  title: string;
}
