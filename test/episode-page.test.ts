import { describe, expect, it } from "vitest";
import { parseEpisodeTitle, splitShowNotes } from "../src/lib/format.ts";
import { normalizeChapters } from "../scripts/lib/chapters.ts";

describe("parseEpisodeTitle", () => {
  it("splits number, main title and guest", () => {
    expect(parseEpisodeTitle("#33 OpenTelemetryの仕様 | ymotongpoo")).toEqual({
      number: 33,
      main: "OpenTelemetryの仕様",
      guest: "ymotongpoo",
    });
    expect(parseEpisodeTitle("#3 ファイル改ざんに張る「kekkai」")).toEqual({
      number: 3,
      main: "ファイル改ざんに張る「kekkai」",
      guest: null,
    });
  });
});

describe("splitShowNotes", () => {
  it("separates link bullets from the body and drops link headings and the footer", () => {
    const html =
      "<p>本文です。</p><p>## 関連リンク</p><p>- Hono: https://hono.dev/</p><p>- https://example.com/x</p><p>─────</p><p>X: https://x.com/a</p>";
    const { bodyHtml, links } = splitShowNotes(html);
    expect(bodyHtml).toBe("<p>本文です。</p>");
    expect(links).toEqual([
      { label: "Hono", url: "https://hono.dev/" },
      { label: "https://example.com/x", url: "https://example.com/x" },
    ]);
  });

  it("uses a markdown heading as the label of bare URL bullets under it", () => {
    const html = "<p>本文</p><p>## Takumi Guard</p><p>* https://flatt.tech/takumi</p>";
    expect(splitShowNotes(html).links).toEqual([{ label: "Takumi Guard", url: "https://flatt.tech/takumi" }]);
  });
});

describe("normalizeChapters", () => {
  const segs = [0, 10, 20, 30].map((start) => ({ start, end: start + 5, text: "" }));
  it("maps segment ids to times and drops invalid or out-of-order entries", () => {
    expect(
      normalizeChapters(
        [
          { start: 1, title: "最初" },
          { start: 2, title: "二つ目" },
          { start: 2, title: "重複" },
          { start: 9, title: "範囲外" },
          { start: 3, title: "" },
        ],
        segs,
      ),
    ).toEqual([
      { start: 0, title: "最初" },
      { start: 20, title: "二つ目" },
    ]);
  });
});
