import type { APIRoute } from "astro";
import config from "../../site.config.json";

export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${config.site.url}/sitemap.xml\n`, {
    headers: { "content-type": "text/plain" },
  });
