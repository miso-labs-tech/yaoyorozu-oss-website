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
