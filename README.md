# 八百万のOSS website

Podcast「八百万のOSS」の公式サイト <https://yaoyorozu-oss.henteko07.com/> のソースです。

RSS フィードから静的サイトをビルドし、Cloudflare Workers で配信します。

## 仕組み

```
RSS (anchor.fm) ──┐
Apple Podcasts ───┴─ npm run sync ─→ data/ ─→ npm run build ─→ dist/ ─→ wrangler deploy
```

- `npm run sync`（`scripts/sync-rss.ts`）は、RSS と Apple Podcasts の情報を `data/` に書き出します
  - `data/show.json`: 番組の情報
  - `data/episodes/{guid}/meta.json`: 各回の情報
  - 内容が変わらないファイルは書き換えません
- `npm run build` は `data/` だけを読んで静的サイトを `dist/` に出力します（Astro）
- 各回の URL は `/episode/{RSS の guid}` です。旧サイトと同じ URL を使い続けます

## GitHub Actions

| ワークフロー | いつ | 何をする |
|---|---|---|
| `sync.yml` | 30 分ごと・手動 | RSS を同期し、`data/` に差分があればコミットしてデプロイ |
| `deploy.yml` | `main` への push・手動 | テスト・ビルドして Cloudflare Workers にデプロイ |
| `ci.yml` | Pull Request | テスト・型チェック・ビルド |

必要な Secrets: `CLOUDFLARE_API_TOKEN`（Workers Scripts の編集権限）、`CLOUDFLARE_ACCOUNT_ID`

## 開発

```sh
npm ci
npm run sync      # data/ を最新の RSS に合わせる
npm run dev       # http://localhost:4321
npm run preview   # Workers と同じ配信方法で確認（wrangler dev）
npm test
npm run check
```

サイトの設定（リンク先など）は `site.config.json`、色やフォントは `src/styles/global.css` にあります。
