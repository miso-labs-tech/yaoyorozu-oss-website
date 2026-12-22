/**
 * RSS の description（HTML）をサイト用に整形する。
 * 旧サイト（ブラウザで DOM を使って整形していた）と同じ結果になるよう、DOM を使わずに移植したもの。
 */

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** HTML をテキストの行に分ける。<br> と p/div/li の終わりで改行し、li には「- 」を付ける */
export function htmlToLines(html: string): string[] {
  const text = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/(p|div|li)\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeEntities(text)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function autolink(escaped: string): string {
  return escaped.replace(/https?:\/\/[^\s<>"']+/g, (url) => {
    const trail = url.match(/[)\].,;:!?'"]+$/)?.[0] ?? "";
    if (trail) url = url.slice(0, -trail.length);
    return `<a href="${url}" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline underline-offset-2 break-all">${url}</a>${trail}`;
  });
}

export function linesToHtml(lines: string[]): string {
  const out: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (list) out.push(`<ul>${list.map((t) => `<li>${autolink(escapeHtml(t))}</li>`).join("")}</ul>`);
    list = null;
  };
  for (const line of lines) {
    const bullet = line.match(/^[-*・•]\s+(.+)$/);
    if (bullet) (list ??= []).push(bullet[1]);
    else {
      flush();
      out.push(`<p>${autolink(escapeHtml(line))}</p>`);
    }
  }
  flush();
  return out.join("");
}

/** 番組説明などをそのまま整形する */
export function formatRichText(html: string): string {
  return html ? linesToHtml(htmlToLines(html.replace(/\r?\n/g, "<br>"))) : "";
}

/**
 * 概要欄の末尾にある区切り線（「─────」など）以降は、他のアプリ向けのフッター
 * （配信リンクなど）なので、サイトでは表示しない
 */
const FOOTER_SEPARATOR_RE = /^[\s\-—―─=*_·・•]{3,}$/;

/** 概要欄の本文（フッターを除いた行） */
export function episodeBodyLines(html: string): string[] {
  if (!html) return [];
  const lines = htmlToLines(html);
  const sep = lines.findIndex((l) => FOOTER_SEPARATOR_RE.test(l));
  return sep === -1 ? lines : lines.slice(0, sep);
}

export function formatEpisodeBody(html: string): string {
  return linesToHtml(episodeBodyLines(html));
}

/** 一覧や meta description 用のプレーンテキスト */
export function plainText(html: string): string {
  return htmlToLines(html).join(" ").replace(/\s+/g, " ").trim();
}

export function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + "…" : s;
}

export function extractYouTubeId(text: string): string | null {
  const m = text.match(
    /(?:youtube\.com\/(?:watch\?(?:[^"'\s<>]*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i,
  );
  return m ? m[1] : null;
}

/** 日付は日本時間で表示する（ビルドは UTC の CI で動くため、タイムゾーンを明示する） */
export function formatDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value;
  return `${get("year")}年${get("month")}月${get("day")}日`;
}

export function formatDuration(duration: string): string {
  const parts = duration.split(":").map((p) => parseInt(p, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return duration;
  const [h, m, s] = parts;
  return h > 0 ? `${h}時間${m}分` : `${m}分${s}秒`;
}

/** 秒を「12:34」「1:02:03」の形にする */
export function formatTimecode(sec: number): string {
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** 「#33 本題 | ゲスト」を分ける */
export function parseEpisodeTitle(title: string): { number: number | null; main: string; guest: string | null } {
  const m = title.match(/^\s*#(\d+)\s*(.*)$/);
  const number = m ? Number(m[1]) : null;
  const rest = m ? m[2] : title;
  const i = rest.lastIndexOf(" | ");
  return i === -1 ? { number, main: rest.trim(), guest: null } : { number, main: rest.slice(0, i).trim(), guest: rest.slice(i + 3).trim() };
}
