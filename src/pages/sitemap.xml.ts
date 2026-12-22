import type { APIRoute } from "astro";
import config from "../../site.config.json";
import { loadEpisodes } from "../lib/data.ts";

export const GET: APIRoute = () => {
  const episodes = loadEpisodes();
  const urls = [
    { loc: config.site.url + "/", lastmod: episodes[0]?.pubDate },
    ...episodes.map((ep) => ({ loc: `${config.site.url}/episode/${ep.guid}`, lastmod: ep.pubDate })),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod.slice(0, 10)}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
  return new Response(body, { headers: { "content-type": "application/xml" } });
};
