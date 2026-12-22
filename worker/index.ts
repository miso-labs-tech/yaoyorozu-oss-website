/**
 * サイトの Worker。/api/* と /mcp だけをここで処理し、それ以外は静的アセット（Astro のビルド結果）を返す。
 */
import { handleApi, json } from "./api.ts";
import { loadIndex } from "./corpus.ts";
import { createMcp } from "./mcp.ts";

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    const getIndex = () => loadIndex(env, request);
    try {
      if (url.pathname === "/mcp" || url.pathname === "/mcp/") {
        mcp ??= createMcp(getIndex);
        return await mcp.fetch(request);
      }
      if (url.pathname.startsWith("/api/")) return await handleApi(request, url, getIndex);
    } catch (e) {
      console.error(e);
      return json({ error: "internal error" }, 500);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

let mcp: ReturnType<typeof createMcp> | undefined;
