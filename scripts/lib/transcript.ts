/**
 * 文字起こしの結果（単語＋時刻）を、文単位のセグメントにまとめる。
 * Deepgram の日本語の結果は「今 回 は です ね」のように単語が空白区切りになっているので、詰めてから区切り直す。
 */
import type { TranscriptSegment } from "../../src/lib/types.ts";

export interface TimedToken {
  text: string;
  start: number;
  end: number;
}

const ASCII_WORD = /[A-Za-z0-9]/;
const SENTENCE_END = /[。？！?!]/;

/** 単語の間の空白は、両側が英数字のときだけ残す */
export function joinTokens(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return ASCII_WORD.test(a.at(-1)!) && ASCII_WORD.test(b[0]) ? `${a} ${b}` : a + b;
}

interface TimedChar {
  ch: string;
  t: number;
}

/** 各トークンの時間を文字数で割り振って、1文字ずつ時刻を持たせる */
function toChars(tokens: TimedToken[]): TimedChar[] {
  const chars: TimedChar[] = [];
  let prev = "";
  for (const tok of tokens) {
    const text = tok.text.trim();
    if (!text) continue;
    if (prev && ASCII_WORD.test(prev.at(-1)!) && ASCII_WORD.test(text[0])) {
      chars.push({ ch: " ", t: tok.start });
    }
    const span = Math.max(tok.end - tok.start, 0);
    const n = [...text].length;
    [...text].forEach((ch, i) => chars.push({ ch, t: tok.start + (span * i) / n }));
    prev = text;
  }
  return chars;
}

export interface SegmentOptions {
  /** これ以上の無音があれば区切る（秒） */
  pause?: number;
  /** この文字数を超えたら、次の読点で区切る */
  softMax?: number;
  /** この文字数で必ず区切る */
  hardMax?: number;
}

export function tokensToSegments(tokens: TimedToken[], opts: SegmentOptions = {}): TranscriptSegment[] {
  const { pause = 2, softMax = 100, hardMax = 200 } = opts;
  const chars = toChars(tokens);
  const lastEnd = tokens.length ? tokens[tokens.length - 1].end : 0;
  const segments: TranscriptSegment[] = [];
  let buf: TimedChar[] = [];

  const flush = (endTime: number) => {
    // 先頭に残った句読点や空白は前の文のものなので落とす
    while (buf.length && /[\s。、，,.？！?!]/.test(buf[0].ch)) buf.shift();
    const text = buf.map((c) => c.ch).join("").trim();
    if (text) {
      segments.push({
        start: round(buf[0].t),
        end: round(Math.max(endTime, buf[0].t)),
        text,
      });
    }
    buf = [];
  };

  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1];
    if (buf.length && c.t - buf[buf.length - 1].t > pause) flush(buf[buf.length - 1].t);
    buf.push(c);
    const len = buf.length;
    const nextIsPunct = next && /[。、？！?!]/.test(next.ch);
    if (
      (SENTENCE_END.test(c.ch) && !nextIsPunct) ||
      (len >= softMax && c.ch === "、") ||
      len >= hardMax
    ) {
      flush(next ? next.t : lastEnd);
    }
  }
  flush(lastEnd);
  return segments;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseTimestamp(ts: string): number {
  const parts = ts.trim().split(":").map(Number);
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** WebVTT を時刻付きトークンにする。キュー内の単語には、キューの時間を文字数で割り振る */
export function parseVtt(vtt: string): TimedToken[] {
  const tokens: TimedToken[] = [];
  const blocks = vtt.replace(/\r\n/g, "\n").split(/\n\n+/);
  for (const block of blocks) {
    const lines = block.split("\n");
    const timing = lines.findIndex((l) => l.includes("-->"));
    if (timing === -1) continue;
    const [s, e] = lines[timing].split("-->").map((x) => parseTimestamp(x.split(/\s+/).filter(Boolean)[0]));
    const text = lines
      .slice(timing + 1)
      .join(" ")
      .replace(/<[^>]*>/g, "")
      .trim();
    const words = text.split(/\s+/).filter(Boolean);
    const total = words.reduce((n, w) => n + [...w].length, 0);
    let t = s;
    for (const w of words) {
      const d = total ? ((e - s) * [...w].length) / total : 0;
      tokens.push({ text: w, start: t, end: t + d });
      t += d;
    }
  }
  return tokens;
}
