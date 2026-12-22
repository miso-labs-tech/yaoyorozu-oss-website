import { describe, expect, it } from "vitest";
import { parseDuration, parseEpisodeNumber, parseFeed } from "../scripts/lib/rss.ts";
import { matchApple } from "../scripts/lib/apple.ts";

const FEED = `<?xml version="1.0"?>
<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" version="2.0"><channel>
  <title><![CDATA[番組]]></title>
  <description><![CDATA[説明]]></description>
  <itunes:author>作者</itunes:author>
  <itunes:image href="https://example.com/art.jpg"/>
  <item>
    <title><![CDATA[#2 二回目]]></title>
    <description><![CDATA[<p>本文</p>]]></description>
    <link>https://spotify.example/2</link>
    <guid isPermaLink="false">guid-2</guid>
    <pubDate>Tue, 15 Dec 2026 15:00:00 GMT</pubDate>
    <enclosure url="https://example.com/2.mp3" length="1" type="audio/mpeg"/>
    <itunes:duration>01:02:03</itunes:duration>
  </item>
</channel></rss>`;

describe("parseFeed", () => {
  it("parses show and episodes", () => {
    const { show, episodes } = parseFeed(FEED);
    expect(show).toEqual({ title: "番組", description: "説明", imageUrl: "https://example.com/art.jpg", author: "作者" });
    expect(episodes).toEqual([
      {
        guid: "guid-2",
        number: 2,
        title: "#2 二回目",
        description: "<p>本文</p>",
        pubDate: "2026-12-15T15:00:00.000Z",
        duration: "01:02:03",
        durationSec: 3723,
        audioUrl: "https://example.com/2.mp3",
        spotifyUrl: "https://spotify.example/2",
      },
    ]);
  });
});

describe("helpers", () => {
  it("parses episode numbers and durations", () => {
    expect(parseEpisodeNumber("#33 OpenTelemetry")).toBe(33);
    expect(parseEpisodeNumber("特別回")).toBeNull();
    expect(parseDuration("45:30")).toBe(2730);
  });
});

describe("matchApple", () => {
  it("matches by exact title, then partial title, then unique date", () => {
    const eps = [
      { guid: "a", title: "#1 Purl", pubDate: "2026-05-05T15:00:00.000Z" },
      { guid: "b", title: "#2 nginx-build の世界", pubDate: "2026-05-12T15:00:00.000Z" },
      { guid: "c", title: "#3 kekkai", pubDate: "2026-05-19T15:00:00.000Z" },
    ];
    const apple = [
      { trackName: "#2 nginx-build の世界 | guest", trackViewUrl: "B", releaseDate: "2026-05-12T15:00:00Z" },
      { trackName: "#1 Purl", trackViewUrl: "A", releaseDate: "2026-05-05T15:00:00Z" },
      { trackName: "renamed", trackViewUrl: "C", releaseDate: "2026-05-19T15:00:00Z" },
    ];
    const m = matchApple(eps, apple);
    expect([...m.entries()].map(([g, a]) => [g, a.trackViewUrl]).sort()).toEqual([
      ["a", "A"],
      ["b", "B"],
      ["c", "C"],
    ]);
  });
});
