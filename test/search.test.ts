import { describe, expect, it } from "vitest";
import type { Corpus, CorpusEpisode } from "../src/lib/corpus.ts";
import { buildIndex, findEpisode, jstDate, normalize, search, searchFields, transcriptText } from "../src/lib/search.ts";

function ep(number: number, texts: string[]): CorpusEpisode {
  const guid = `guid-${number}`;
  return {
    guid,
    number,
    title: `#${number} テスト`,
    guest: null,
    pubDate: `2026-01-${String(number).padStart(2, "0")}T00:00:00Z`,
    duration: "00:10:00",
    durationSec: 600,
    url: `https://example.com/episode/${guid}`,
    markdownUrl: `https://example.com/episode/${guid}.md`,
    audioUrl: "",
    links: {},
    description: "",
    transcript: {
      engine: "test",
      refinedBy: null,
      segments: texts.map((t, i) => [i * 10, i * 10 + 10, t]),
      ...searchFields(texts),
    },
  };
}

const corpus: Corpus = {
  show: { name: "test", description: "", url: "https://example.com" },
  episodes: [
    ep(2, ["今日はＲｕｓｔの話です。", "Node.", "jsも使います。", "おわり。"]),
    ep(1, ["ラストの話。", "rust と go を比べる。", "関係ない話。", "さらに関係ない。", "Goも好き。"]),
  ],
};
const index = buildIndex(corpus);

describe("normalize", () => {
  it("folds width, case and katakana", () => {
    expect(normalize("ＲｕｓｔとラストとＧＯ")).toBe("rustとらすととgo");
  });
});

describe("search", () => {
  it("ignores width and case, and ranks episodes by hit count", () => {
    const r = search(index, "rust");
    expect(r.total).toBe(2);
    expect(r.hits.map((h) => [h.episode.number, h.start])).toEqual([
      [2, 0],
      [1, 10],
    ]);
    expect(r.hits[0].url).toBe("https://example.com/episode/guid-2?t=0");
  });

  it("finds words split across segment boundaries", () => {
    const r = search(index, "node.js");
    expect(r.total).toBe(1);
    expect(r.hits[0].start).toBe(10);
  });

  it("requires all terms to be near each other", () => {
    expect(search(index, "らすと go").hits.map((h) => h.start)).toEqual([0]);
    expect(search(index, "らすと 好き").total).toBe(0);
  });

  it("filters by episode number", () => {
    expect(search(index, "rust", { episode: "#1" }).hits.map((h) => h.episode.number)).toEqual([1]);
    expect(search(index, "rust", { episode: 99 }).total).toBe(0);
  });
});

describe("findEpisode", () => {
  it("accepts numbers, #numbers and guids", () => {
    expect(findEpisode(corpus, 1)?.guid).toBe("guid-1");
    expect(findEpisode(corpus, "#2")?.guid).toBe("guid-2");
    expect(findEpisode(corpus, "guid-1")?.number).toBe(1);
  });
});

describe("transcriptText", () => {
  it("returns a time range and paginates by size", () => {
    const e = corpus.episodes[1];
    expect(transcriptText(e, { from: 15, to: 30 }).text).toBe("[0:10] rust と go を比べる。\n[0:20] 関係ない話。");
    const r = transcriptText(e, { maxChars: 20 });
    expect(r.text).toBe("[0:00] ラストの話。");
    expect(r.nextFrom).toBe(10);
  });
});

describe("jstDate", () => {
  it("uses Japan time", () => {
    expect(jstDate("2026-12-15T20:00:00.000Z")).toBe("2026-12-16");
  });
});
