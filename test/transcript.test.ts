import { describe, expect, it } from "vitest";
import { joinTokens, parseVtt, tokensToSegments } from "../scripts/lib/transcript.ts";

describe("joinTokens", () => {
  it("keeps spaces only between ASCII words", () => {
    expect(joinTokens("今 回", "は")).toBe("今 回は");
    expect(joinTokens("Go", "Rust")).toBe("Go Rust");
    expect(joinTokens("Go", "は")).toBe("Goは");
  });
});

describe("tokensToSegments", () => {
  it("joins Japanese tokens and splits on sentence endings", () => {
    const tokens = [
      { text: "今", start: 0, end: 0.2 },
      { text: "回", start: 0.2, end: 0.4 },
      { text: "は", start: 0.4, end: 0.6 },
      { text: "OSS", start: 0.6, end: 1.0 },
      { text: "です。", start: 1.0, end: 1.4 },
      { text: "はい。", start: 1.6, end: 2.0 },
    ];
    expect(tokensToSegments(tokens)).toEqual([
      { start: 0, end: 1.6, text: "今回はOSSです。" },
      { start: 1.6, end: 2, text: "はい。" },
    ]);
  });

  it("splits on long pauses", () => {
    const segs = tokensToSegments([
      { text: "あ", start: 0, end: 0.5 },
      { text: "い", start: 5, end: 5.5 },
    ]);
    expect(segs.map((s) => s.text)).toEqual(["あ", "い"]);
  });

  it("drops punctuation carried over to the start of a segment", () => {
    const segs = tokensToSegments([
      { text: "そう", start: 0, end: 0.5 },
      { text: "。まあ", start: 0.5, end: 1 },
    ]);
    expect(segs.map((s) => s.text)).toEqual(["そう。", "まあ"]);
  });
});

describe("parseVtt", () => {
  it("spreads cue time over words by character count", () => {
    const vtt = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<v x>あい う</v>\n";
    expect(parseVtt(vtt)).toEqual([
      { text: "あい", start: 1, end: 3 },
      { text: "う", start: 3, end: 4 },
    ]);
  });
});
