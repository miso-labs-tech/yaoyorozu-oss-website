# 八百万のOSS website

Podcast「八百万のOSS」の公式サイト <https://yaoyorozu-oss.henteko07.com/> のソースです。

- RSS フィードから静的サイトをビルドし、Cloudflare Workers で配信します
- 新しい回は自動で文字起こし（Deepgram）・整形（Gemini）して、各回のページに載せます
- 全エピソードの文字起こしは、AI エージェントからリモート MCP や API で検索できます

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

| URL | 内容 |
|---|---|
| `/api/search?q=検索語` | 検索（JSON）。`episode`=回番号、`limit`、`offset` |
| `/api/episodes` | 回の一覧（JSON） |
| `/api/episodes/{回番号または guid}` | 1 回分の情報と文字起こし（JSON） |
| `/llms.txt` | 番組の説明と全エピソードの一覧 |
| `/episode/{guid}.md` | 1 回分の概要欄と文字起こし（Markdown） |

検索は、全角・半角、大文字・小文字、カタカナ・ひらがなの違いを無視します。空白で区切った語は、すべてが近く（前後数十秒）に出てくる箇所を探します。

## 仕組み

```
RSS (anchor.fm) ─┐
Apple Podcasts ──┴─ sync ─→ data/episodes/{guid}/meta.json
                                  │
             Deepgram + Gemini ─ transcribe ─→ data/episodes/{guid}/transcript.json
                                  │
                                build（Astro）─→ dist/（各回のページ・llms.txt・検索用データ）
                                  │
                                deploy ─→ Cloudflare Workers
                                            ├─ /api/*・/mcp … Worker（worker/）
                                            └─ それ以外 … 静的アセット（dist/）
```

- データの正本は git の `data/` です。サイトも検索も、ビルド時に `data/` だけを読みます
  - `data/show.json`: 番組の情報
  - `data/episodes/{guid}/meta.json`: 各回の情報（RSS と Apple Podcasts から）
  - `data/episodes/{guid}/transcript.json`: 各回の文字起こし（下の「文字起こし」）
  - `data/glossary.json`: 文字起こしを整形するときの固有名詞のヒント（話者名・OSS 名など）
- 各回の URL は `/episode/{RSS の guid}` です。旧サイトと同じ URL を使い続けます
- ビルドでは、検索用のデータ `dist/data/corpus.json` も作ります。検索用の文字列の正規化もここで済ませ、Worker の CPU 時間を抑えています
- Worker が処理するのは `/api/*` と `/mcp` だけです（`wrangler.jsonc` の `run_worker_first`）。デプロイごとに `corpus.json` を読み直します

### ディレクトリ

| 場所 | 中身 |
|---|---|
| `src/pages/` | サイトのページ（トップ・各回・`/ai`）と、`llms.txt`・各回の Markdown・`corpus.json` の出力 |
| `src/components/`, `src/layouts/`, `src/styles/` | 見た目 |
| `src/lib/` | データの読み込み・整形・検索（`search.ts` はサイトのビルドと Worker で共通） |
| `worker/` | Worker（`index.ts` が入口、`api.ts` が検索 API、`mcp.ts` がリモート MCP） |
| `scripts/` | RSS の同期・文字起こし・整形のスクリプト（GitHub Actions から使う） |
| `test/` | テスト（Vitest） |

## GitHub Actions

| ワークフロー | いつ | 何をする |
|---|---|---|
| `sync.yml` | 30 分ごと・手動 | RSS を同期し、`data/` に差分があればコミットしてデプロイ |
| `transcribe.yml` | 毎時・手動 | 文字起こしが無い回を Deepgram で文字起こしし、Gemini で整形してコミット・デプロイ。手動では guid を指定して作り直せる |
| `refine.yml` | 手動 | 既にある文字起こしを Gemini で整形し直す。`commit` を外すと結果を artifact に保存するだけ（お試し用） |
| `deploy.yml` | `main` への push・手動・ほかのワークフローから | テスト・ビルドして Cloudflare Workers にデプロイ |
| `ci.yml` | Pull Request | テスト・型チェック・ビルド |

- `data/` にコミットするワークフロー（sync・transcribe・refine）は、同じ concurrency グループで 1 つずつ動きます
- GitHub Actions のトークンでの push ではほかのワークフローが動かないので、デプロイは各ワークフローから `deploy.yml` を呼び出しています

必要な Secrets:

| 名前 | 用途 |
|---|---|
| `CLOUDFLARE_API_TOKEN` | デプロイ（Workers Scripts の編集権限） |
| `CLOUDFLARE_ACCOUNT_ID` | デプロイ |
| `DEEPGRAM_API_KEY` | 文字起こし（Member 権限のキーで足ります）。実行のたびに最初にキーが使えるかを確かめ、無効ならワークフローが失敗します |
| `GEMINI_API_KEY` | 文字起こしの整形 |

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
- Deepgram（nova-3・日本語・句読点あり）で文字起こしし、文単位のセグメントにまとめます
- その後 Gemini で、誤認識・表記・句読点を整えます。セグメントの区切りと時刻は変えません。
  固有名詞のヒントとして、概要欄と `data/glossary.json` を渡します
- #1〜#33 は、同じく Deepgram（nova-3）で文字起こしした VTT を `npm run import:vtt` で取り込み、Gemini で整形したものです
- 誤りの修正は `transcript.json` を直接直す Pull Request で歓迎しています。マージされるとデプロイされ、検索にも反映されます

## 開発

```sh
npm ci
npm run sync      # data/ を最新の RSS に合わせる
npm run dev       # http://localhost:4321（ページだけ）
npm run preview   # Workers と同じ配信方法で確認（wrangler dev。/api と /mcp も動く）
npm test
npm run check     # 型チェック（サイトと Worker）
npm run types     # wrangler.jsonc を変えたら、Worker の型（worker/worker-configuration.d.ts）を作り直す
```

文字起こし・整形（キーは環境変数で渡します）:

```sh
DEEPGRAM_API_KEY=... GEMINI_API_KEY=... npm run transcribe -- --guid <guid>   # 1 回分を文字起こし（あっても作り直す）
GEMINI_API_KEY=... npm run refine -- --guid <guid>                          # 1 回分を整形し直す
npm run import:vtt -- --guid <guid> <file.vtt>                              # VTT を取り込む
```

サイトの設定（リンク先など）は `site.config.json`、色やフォントは `src/styles/global.css` にあります。

## ライセンス

コードは [Apache License 2.0](LICENSE) です。番組の内容（`data/` の概要欄・文字起こしなど）の権利は番組に帰属します。
