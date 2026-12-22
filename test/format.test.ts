import { describe, expect, it } from "vitest";
import {
  decodeEntities,
  extractYouTubeId,
  formatDate,
  formatDuration,
  formatEpisodeBody,
  htmlToLines,
  plainText,
} from "../src/lib/format.ts";

describe("htmlToLines", () => {
  it("splits on <br> and block ends, and marks list items", () => {
    expect(htmlToLines("<p>a<br>b</p><ul><li>c</li><li>d</li></ul><p>&amp; e</p>")).toEqual([
      "a",
      "b",
      "- c",
      "- d",
      "& e",
    ]);
  });
});

describe("formatEpisodeBody", () => {
  it("drops the footer after a separator line and autolinks URLs", () => {
    const html = "<p>本文 https://example.com/x).</p><p>─────</p><p>フッター</p>";
    expect(formatEpisodeBody(html)).toBe(
      '<p>本文 <a href="https://example.com/x" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline underline-offset-2 break-all">https://example.com/x</a>).</p>',
    );
  });

  it("turns bullet lines into a list and escapes HTML", () => {
    expect(formatEpisodeBody("<p>- &lt;a&gt;</p><p>・b</p>")).toBe("<ul><li>&lt;a&gt;</li></ul><p>・b</p>");
  });
});

describe("plainText", () => {
  it("joins paragraphs with a space", () => {
    expect(plainText("<p>一つ目。</p><p>二つ目。</p>")).toBe("一つ目。 二つ目。");
  });
});

describe("decodeEntities", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeEntities("&lt;&#39;&#x41;&nbsp;&unknown;")).toBe("<'A &unknown;");
  });
});

describe("extractYouTubeId", () => {
  it("finds ids in several URL forms", () => {
    expect(extractYouTubeId("https://youtu.be/abcdefghijk")).toBe("abcdefghijk");
    expect(extractYouTubeId("https://www.youtube.com/watch?v=abcdefghijk&t=1")).toBe("abcdefghijk");
    expect(extractYouTubeId("no video")).toBeNull();
  });
});

describe("formatDate", () => {
  it("formats in Japan time regardless of the build machine's time zone", () => {
    expect(formatDate("2026-12-15T15:00:00.000Z")).toBe("2026年12月16日");
  });
});

describe("formatDuration", () => {
  it("formats hours and minutes", () => {
    expect(formatDuration("01:10:28")).toBe("1時間10分");
    expect(formatDuration("00:45:03")).toBe("45分3秒");
  });
});
