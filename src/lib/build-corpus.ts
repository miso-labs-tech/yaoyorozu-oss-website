/** ビルド時に data/ から Corpus を作る（Node 専用） */
import config from "../../site.config.json";
import type { Corpus } from "./corpus.ts";
import { loadEpisodes, loadTranscript } from "./data.ts";
import { episodeBodyLines, parseEpisodeTitle } from "./format.ts";
import { searchFields } from "./search.ts";

export function buildCorpus(): Corpus {
  const base = config.site.url;
  return {
    show: { name: config.site.name, description: config.site.description, url: base },
    episodes: loadEpisodes().map((ep) => {
      const t = loadTranscript(ep.guid);
      return {
        guid: ep.guid,
        number: ep.number,
        title: ep.title,
        guest: parseEpisodeTitle(ep.title).guest,
        pubDate: ep.pubDate,
        duration: ep.duration,
        durationSec: ep.durationSec,
        url: `${base}/episode/${ep.guid}`,
        markdownUrl: `${base}/episode/${ep.guid}.md`,
        audioUrl: ep.audioUrl,
        links: ep.links,
        description: episodeBodyLines(ep.description).join("\n"),
        transcript: t && {
          engine: `${t.source.engine} ${t.source.model}`,
          refinedBy: t.refinedBy ? `${t.refinedBy.engine} ${t.refinedBy.model}` : null,
          segments: t.segments.map((s) => [s.start, s.end, s.text] as [number, number, string]),
          ...searchFields(t.segments.map((s) => s.text)),
        },
      };
    }),
  };
}
