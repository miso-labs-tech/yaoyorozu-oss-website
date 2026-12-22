# 八百万のOSS website

Podcast「八百万のOSS」の公式サイト <https://yaoyorozu-oss.henteko07.com/> のソースです。

RSS フィードから静的サイトをビルドし、Cloudflare Workers で配信します。各回のページには文字起こしを載せています。

## 仕組み

```
RSS (anchor.fm) ──┐
Apple Podcasts ───┴─ npm run sync ─→ data/ ─→ npm run build ─→ dist/ ─→ wrangler deploy
```

- `npm run sync`（`scripts/sync-rss.ts`）は、RSS と Apple Podcasts の情報を `data/` に書き出します
  - `data/show.json`: 番組の情報
  - `data/episodes/{guid}/meta.json`: 各回の情報
  - 内容が変わらないファイルは書き換えません
- 各回の文字起こしは `data/episodes/{guid}/transcript.json` にあります（下の「文字起こし」）
- `npm run build` は `data/` だけを読んで静的サイトを `dist/` に出力します（Astro）
- 各回の URL は `/episode/{RSS の guid}` です。旧サイトと同じ URL を使い続けます

## GitHub Actions

| ワークフロー | いつ | 何をする |
|---|---|---|
| `sync.yml` | 30 分ごと・手動 | RSS を同期し、`data/` に差分があればコミットしてデプロイ |
| `transcribe.yml` | 毎時・手動 | 文字起こしが無い回を文字起こししてコミットし、デプロイ |
| `deploy.yml` | `main` への push・手動 | テスト・ビルドして Cloudflare Workers にデプロイ |
| `ci.yml` | Pull Request | テスト・型チェック・ビルド |

必要な Secrets:

- `CLOUDFLARE_API_TOKEN`（Workers Scripts の編集権限）、`CLOUDFLARE_ACCOUNT_ID`
- `DEEPGRAM_API_KEY`（文字起こし）、`GEMINI_API_KEY`（文字起こしの整形）

Gemini のモデルは Variables の `GEMINI_MODEL` で変えられます（未設定なら `scripts/lib/gemini.ts` の既定値）。

## 文字起こし

```json
{
  "source": { "engine": "deepgram", "model": "nova-3", "language": "ja" },
  "refinedBy": { "engine": "gemini", "model": "..." },
  "segments": [{ "start": 12.3, "end": 15.8, "text": "..." }]
}
```

- `start` / `end` は公開している音声の先頭からの秒です
- 新しい回は `transcribe.yml` が Deepgram（nova-3）で文字起こしし、Gemini で誤認識・表記・句読点を整えます。
  整形ではセグメントの区切りと時刻は変えません。固有名詞のヒントとして、概要欄と `data/glossary.json` を渡します
- #1〜#33 は [podcast-db](https://github.com/henteko/podcast-db)（同じく Deepgram nova-3）で作ったものを
  `npm run import:podcast-db` で取り込みました（Gemini での整形はしていません）
- 誤りの修正は `transcript.json` を直接直す Pull Request で歓迎しています

## 開発

```sh
npm ci
npm run sync      # data/ を最新の RSS に合わせる
npm run dev       # http://localhost:4321
npm run preview   # Workers と同じ配信方法で確認（wrangler dev）
npm test
npm run check
npm run transcribe -- --guid <guid>   # 1回分を文字起こし（DEEPGRAM_API_KEY, GEMINI_API_KEY が必要）
```

サイトの設定（リンク先など）は `site.config.json`、色やフォントは `src/styles/global.css` にあります。

## ライセンス

コードは [Apache License 2.0](LICENSE) です。番組の内容（`data/` の概要欄・文字起こしなど）の権利は番組に帰属します。
