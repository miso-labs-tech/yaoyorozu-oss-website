// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import site from "./site.config.json" with { type: "json" };

export default defineConfig({
  site: site.site.url,
  // /episode/{guid} を末尾スラッシュなしで配信するため、episode/{guid}.html として出力する
  build: { format: "file" },
  trailingSlash: "never",
  vite: { plugins: [tailwindcss()] },
});
