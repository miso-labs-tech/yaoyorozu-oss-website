/**
 * 文字起こしの全文検索（Worker とテストで使う。Node の API には依存しない）。
 *
 * - 全角・半角、大文字・小文字、カタカナ・ひらがなの違いは無視する
 * - 空白で区切った語は、すべてが近く（連続する WINDOW 個のセグメントの中）に出てくる箇所を探す。
 *   セグメントの境目で語が切れていても（例: "Node." | "js"）見つかる
 */
import type { Corpus, CorpusEpisode } from "./corpus.ts";

const WINDOW = 3;

export function normalize(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export function parseQuery(q: string): string[] {
  return [...new Set(normalize(q).split(/\s+/).filter(Boolean))];
}

/** ビルド時に作る検索用の文字列と、各セグメントの開始位置 */
export function searchFields(texts: string[]): { searchText: string; searchOffsets: number[] } {
  const searchOffsets: number[] = [];
  let searchText = "";
  for (const t of texts) {
    searchOffsets.push(searchText.length);
    searchText += normalize(t);
  }
  return { searchText, searchOffsets };
}

export interface SearchIndex {
  corpus: Corpus;
}

export function buildIndex(corpus: Corpus): SearchIndex {
  return { corpus };
}

/** 回番号（"20" / "#20" / 20）か guid で回を探す */
export function findEpisode(corpus: Corpus, id: string | number): CorpusEpisode | undefined {
  const s = String(id).trim().replace(/^#/, "");
  if (/^\d+$/.test(s)) return corpus.episodes.find((ep) => ep.number === Number(s));
  return corpus.episodes.find((ep) => ep.guid === s);
}

export interface SearchHit {
  episode: { guid: string; number: number | null; title: string; url: string };
  start: number;
  end: number;
  timecode: string;
  /** 見つかった箇所（WINDOW 個のセグメントをつないだもの） */
  text: string;
  /** その位置から再生できるページの URL */
  url: string;
}

export interface SearchResult {
  query: string;
  terms: string[];
  /** 見つかった箇所の総数 */
  total: number;
  offset: number;
  hits: SearchHit[];
  /** 見つかった回と、回ごとの件数（件数の多い順） */
  episodes: { guid: string; number: number | null; title: string; count: number }[];
}

export function search(
  index: SearchIndex,
  query: string,
  { episode, limit = 20, offset = 0 }: { episode?: string | number; limit?: number; offset?: number } = {},
): SearchResult {
  const terms = parseQuery(query);
  const empty: SearchResult = { query, terms, total: 0, offset, hits: [], episodes: [] };
  if (!terms.length) return empty;

  const target = episode != null && episode !== "" ? findEpisode(index.corpus, episode) : undefined;
  if (episode != null && episode !== "" && !target) return empty;

  const perEpisode: { ep: CorpusEpisode; hits: SearchHit[] }[] = [];
  for (const ep of index.corpus.episodes) {
    if (target && ep !== target) continue;
    const tr = ep.transcript;
    if (!tr) continue;
    // 語ごとに、その語が始まるセグメントの番号（昇順・重複なし）
    const starts = terms.map((t) => segmentsContaining(tr.searchText, tr.searchOffsets, t));
    if (starts.some((s) => !s.length)) continue;
    // どれかの語が始まるセグメントを先頭に、WINDOW 個の中にすべての語が始まっていれば見つかったとする
    const candidates = [...new Set(starts.flat())].sort((a, b) => a - b);
    const hits: SearchHit[] = [];
    let next = 0;
    for (const i of candidates) {
      if (i < next) continue; // 同じ箇所を重ねて返さない
      const last = Math.min(i + WINDOW, tr.segments.length);
      if (!starts.every((s) => hasInRange(s, i, last))) continue;
      const segs = tr.segments;
      hits.push({
        episode: { guid: ep.guid, number: ep.number, title: ep.title, url: ep.url },
        start: segs[i][0],
        end: segs[last - 1][1],
        timecode: timecode(segs[i][0]),
        text: segs.slice(i, last).map((s) => s[2]).join(""),
        url: `${ep.url}?t=${Math.floor(segs[i][0])}`,
      });
      next = last;
    }
    if (hits.length) perEpisode.push({ ep, hits });
  }

  // 件数の多い回から。同じ件数なら新しい回から（corpus は新しい順）
  perEpisode.sort((a, b) => b.hits.length - a.hits.length);
  const all = perEpisode.flatMap((p) => p.hits);
  return {
    query,
    terms,
    total: all.length,
    offset,
    hits: all.slice(offset, offset + limit),
    episodes: perEpisode.map((p) => ({ guid: p.ep.guid, number: p.ep.number, title: p.ep.title, count: p.hits.length })),
  };
}

/** text の中で term が始まる位置を、セグメントの番号にして返す */
function segmentsContaining(text: string, offsets: number[], term: string): number[] {
  const out: number[] = [];
  let seg = 0;
  for (let at = text.indexOf(term); at !== -1; at = text.indexOf(term, at + 1)) {
    while (seg + 1 < offsets.length && offsets[seg + 1] <= at) seg++;
    if (out[out.length - 1] !== seg) out.push(seg);
  }
  return out;
}

/** 昇順の配列 sorted に、from 以上 to 未満の値があるか */
function hasInRange(sorted: number[], from: number, to: number): boolean {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < from) lo = mid + 1;
    else hi = mid;
  }
  return lo < sorted.length && sorted[lo] < to;
}

/** 公開日を日本時間の YYYY-MM-DD にする（サイトの表示と合わせる） */
export function jstDate(iso: string): string {
  return new Date(Date.parse(iso) + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export function timecode(sec: number): string {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** 文字起こしを「[12:34] 本文」の行にする。from〜to 秒の範囲、maxChars まで */
export function transcriptText(
  ep: CorpusEpisode,
  { from = 0, to = Infinity, maxChars = 20000 }: { from?: number; to?: number; maxChars?: number } = {},
): { text: string; nextFrom: number | null } {
  const segs = ep.transcript?.segments ?? [];
  const lines: string[] = [];
  let size = 0;
  for (const [start, end, text] of segs) {
    if (end <= from) continue; // from をまたぐ段落は含める
    if (start >= to) break;
    const line = `[${timecode(start)}] ${text}`;
    if (size + line.length > maxChars && lines.length) return { text: lines.join("\n"), nextFrom: start };
    lines.push(line);
    size += line.length + 1;
  }
  return { text: lines.join("\n"), nextFrom: null };
}
