# 八百万のOSS website

Podcast「八百万のOSS」の公式サイト <https://yaoyorozu-oss.henteko07.com/> のソースです。

RSS フィードから静的サイトをビルドし、Cloudflare Workers で配信します。各回のページには文字起こしを載せています。
全エピソードの文字起こしは、AI エージェントからリモート MCP や API で検索できます。

## AI エージェントから使う

リモート MCP サーバー（Streamable HTTP、認証なし、読み取り専用）:

```
https://yaoyorozu-oss.henteko07.com/mcp
```

使い方のページ: <https://yaoyorozu-oss.henteko07.com/ai>（ブラウザで `/mcp` を開いた場合もここに移ります）

例: Claude Code なら `claude mcp add --transport http yaoyorozu-oss https://yaoyorozu-oss.henteko07.com/mcp`

| ツール | 内容 |
|---|---|
| `search_transcripts` | 文字起こしをキーワードで検索。回・時刻・本文と、その時刻から再生できる URL を返す |
| `list_episodes` | 回の一覧 |
| `get_episode` | 1 回分の情報と概要欄 |
| `get_transcript` | 1 回分の文字起こし（`from` / `to` 秒で範囲を指定できる） |

ほかに、次の URL でも取れます。

- `/api/search?q=検索語`（`episode`=回番号、`limit`、`offset`）、`/api/episodes`、`/api/episodes/{回番号または guid}`: JSON
- `/llms.txt`: 番組の説明と全エピソードの一覧
- `/episode/{guid}.md`: 1 回分の概要欄と文字起こし（Markdown）

検索は、全角・半角、大文字・小文字、カタカナ・ひらがなの違いを無視します。空白で区切った語は、すべてが近く（前後数十秒）に出てくる箇所を探します。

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
- ビルドでは、検索用のデータ `dist/data/corpus.json` も作ります。`/api/*` と `/mcp` は Worker（`worker/`）が処理し、
  このデータを読んで答えます。それ以外は静的アセットをそのまま返します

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
- #1〜#33 は、同じく Deepgram（nova-3）で文字起こしした VTT を `npm run import:vtt` で取り込んだものです
- 誤りの修正は `transcript.json` を直接直す Pull Request で歓迎しています

## 開発

```sh
npm ci
npm run sync      # data/ を最新の RSS に合わせる
npm run dev       # http://localhost:4321
npm run preview   # Workers と同じ配信方法で確認（wrangler dev。/api と /mcp も動く）
npm test
npm run check
npm run transcribe -- --guid <guid>   # 1回分を文字起こし（DEEPGRAM_API_KEY, GEMINI_API_KEY が必要）
```

サイトの設定（リンク先など）は `site.config.json`、色やフォントは `src/styles/global.css` にあります。

## ライセンス

コードは [Apache License 2.0](LICENSE) です。番組の内容（`data/` の概要欄・文字起こしなど）の権利は番組に帰属します。
