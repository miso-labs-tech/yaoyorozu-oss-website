import { XMLParser } from "fast-xml-parser";
import type { EpisodeMeta, Show } from "../../src/lib/types.ts";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  isArray: (name) => name === "item",
});

function text(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "object" && "#text" in value) {
    return String((value as Record<string, unknown>)["#text"]).trim();
  }
  return "";
}

export function parseEpisodeNumber(title: string): number | null {
  const m = title.match(/^\s*#(\d+)/);
  return m ? Number(m[1]) : null;
}

export function parseDuration(duration: string): number {
  if (!duration) return 0;
  return duration
    .split(":")
    .map(Number)
    .reduce((acc, n) => acc * 60 + (Number.isFinite(n) ? n : 0), 0);
}


export function parseFeed(xml: string): {
  show: Show;
  episodes: (Omit<EpisodeMeta, "links"> & { spotifyUrl: string })[];
} {
  const channel = parser.parse(xml)?.rss?.channel;
  if (!channel) throw new Error("Invalid RSS feed: missing channel");

  const show: Show = {
    title: text(channel.title),
    description: text(channel.description),
    imageUrl: channel["itunes:image"]?.["@_href"] ?? channel.image?.url ?? "",
    author: text(channel["itunes:author"]) || text(channel["itunes:owner"]?.["itunes:name"]),
  };

  const items: any[] = channel.item ?? [];
  const episodes = items.map((item) => {
    const title = text(item.title);
    const duration = text(item["itunes:duration"]);
    const guid = text(item.guid);
    if (!guid) throw new Error(`Episode without guid: ${title}`);
    return {
      guid,
      number: parseEpisodeNumber(title),
      title,
      description: text(item.description) || text(item["itunes:summary"]),
      pubDate: item.pubDate ? new Date(text(item.pubDate)).toISOString() : "",
      duration,
      durationSec: parseDuration(duration),
      audioUrl: item.enclosure?.["@_url"] ?? "",
      spotifyUrl: text(item.link),
    };
  });

  return { show, episodes };
}
