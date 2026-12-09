# 大濠倶楽部（ランニング記録アプリ）引継ぎ書

作成日: 2026-12-09 / 公開先: https://ooc-001.github.io/Ohori-Club/ （GitHub Pages、リポジトリ Ohori-Club、ファイル名 index.html）

## 1. 目的
- ランニング記録アプリ。Garmin Forerunner 965 の記録を、手間なくアプリへ取り込みたい。
- 友人も同じURLで使う。**互いの記録は見えないこと**。個人データの安全性は必須。
- 利用者は日本語。回答は、客観的・事実ベースで、推測を避ける。

## 2. 現在のファイル（同梱）
| ファイル | 内容 |
|---|---|
| index_current_garmin-direct.html | 現行版（単一HTML、約100KB）。Garminへ**直接**つなぐ作り。CORSで止まるため、接続は成功しない（診断メッセージは出る） |
| garmin-relay-worker.js | Cloudflare Workers用の中継。**テスト済み**（worker_test.mjs）。本物のGarmin・Cloudflareでは未確認 |
| worker_test.mjs | 中継の自動テスト（Garminは模擬） |
| app_test_reference.js | 現行版アプリの通しテスト（jsdom）。中継対応版に合わせて直す必要あり |

## 3. 確定した事実
- ブラウザからGarmin個人用APIを直接呼ぶと、CORSで止まる。コンソール: `blocked by CORS policy: Response to preflight request doesn't pass access control check: No 'Access-Control-Allow-Origin' header` （対象: personal.connectapi.garmin.com の token エンドポイント、origin: https://ooc-001.github.io）。ページの修正では解消できない。
- Intervals.icu経由は、利用者の環境で、Garminとの連携ができず、中止した。
- トークン取得: `POST https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token`、ヘッダー `Authorization: ApiKey <キー>`。公式FAQによると、トークンは24時間有効で、更新用トークンなし。キーは、Garmin Connectウェブの `https://connect.garmin.com/app/settings/personalApiToken` で作成し、有効期限は30/90/180/365日から選ぶ。
- 取得に使う道: 活動一覧 `/activitylist-service/activities/search/activities?start=&limit=`、ラップ `/activity-service/activity/{id}/splits`。**これらのパスと項目名は、公式の仕様書ではなく、他のツールの情報から推測**（実機で未確認）。

## 4. 次の作業（優先）: アプリを「中継対応」にする
中継（garmin-relay-worker.js）の仕様:
- 環境変数: `GARMIN_API_KEY`(Secret) / `APP_TOKEN`(Secret、合言葉) / `ALLOWED_ORIGIN`(Text、既定 https://ooc-001.github.io)
- `GET /health`、`GET /activities?start=0&limit=40`、`GET /activity/{数字}/splits` のみ。他は404。
- ヘッダー `X-App-Token` 必須。Originが不一致なら403。Garminのトークンは12時間、メモリにだけ保存。
アプリ側の変更:
1. 「中継のURL」欄と「合言葉」欄を追加。Garminキーはアプリに入れない（中継に預ける）。
2. 呼び出し先を、中継のURLに変更。ヘッダーは `X-App-Token` のみ。
3. CSPの `connect-src` を `https://*.workers.dev` に変更（現状は `https://*.garmin.com`）。
4. 合言葉は、既存のパスフレーズ暗号化（AES-GCM+PBKDF2）で保存できるようにする。「合言葉を作ってコピー」ボタン（24バイトの乱数）。
5. 「キー更新」は、Garminキーの期限の数え直しと、更新手順の表示（Cloudflareの GARMIN_API_KEY を更新）にする。
6. 保存済みの旧キー（Garmin直接用、`runlog3.gmeta` の kind が `garmin`）は、起動時に削除して知らせる。
7. 診断（`gDiag`）は、中継の `/health` へ、`mode:"no-cors"` で到達性を確認する形に変える。
8. 中継の応答は、状態を確認してから、JSONとして読む（エラーページ対策）。
9. 画面の説明は、実際の動作どおりに書く（キーの送り先を正確に）。

## 5. 守るべきルール（重要）
- **保存データの互換性を壊さない。** localStorage のキー名は変更禁止: `runlog3.runs` `runlog3.race` `runlog3.profile` `runlog3.gkey` `runlog3.gmeta` `runlog3.migrated`。旧版（`runlog.v1` など）は、読み取りだけで、初回に1回コピーする。項目の追加は、任意項目にする。互換に影響する変更は、実行前に、利用者へ警告する。
- 通信先は、CSPで制限する。外部の読み込み（フォント、広告、解析）を足さない。
- 画面の文章に、事実と違う安全性の説明を書かない。
- APIキー、合言葉、トークンを、チャットやログに出さない。
- 保存データの形: runs[] = {id, date:"YYYY-MM-DD", km, sec, hr|null, memo, src?, gid?, laps?[{k,sec,dist,hr}]} / race = {name,date,dist,goal,comment?,commentAt?} / profile = {rDist,rTime,days,hrmax,pain,intensity,risk,pb{},ai,dev,pal,pref,setup,gOk}
- 方言コメントは、ふるさと（profile.pref）で自動決定。福岡県は博多弁、37都道府県はご当地の言葉、10県は標準語。選択肢は設けない。

## 6. 検証方法
- `npm i jsdom parse5 eslint@9 globals` の上で、`node worker_test.mjs`（中継）。アプリは、`app_test_reference.js` をもとに、中継対応版のテストを作る。
- 変更のたびに、文法、HTML構造、ID重複、外部読み込みなし、保存データの再読み込み、暗号化の復元を確認する。
- 実機で確認すること: 中継の `/health`、`/activities`、`/splits` の実際の応答。
- ブラウザのコンソールで、中継だけを試す方法（アプリの更新前でも可）: アプリのページで F12 → Console（貼り付けには `allow pasting` の入力が必要）に、次を入れる。
  `fetch("https://（中継のURL）/health", { headers: { "X-App-Token": "（合言葉）" } }).then(r => r.json()).then(console.log)`
  成功すると `{ok:true}`。`/activities?start=0&limit=1` で、Garminの応答を確認できる。

## 7. 未確認・リスク
- Garminが、Cloudflare Workersからの接続を受け付けるか。
- 活動一覧・ラップのパスと項目名。
- Cloudflareの無料枠の上限と、利用条件。Garmin個人用APIは、個人利用向けと説明されており、1つの中継を複数人で共有してよいかは未確認。
- ファーウェイ連携は、廃止（Intervals.icu経由が前提だったため）。

## 8. 他のAIに依頼するときの文面（そのまま貼り付け）
「添付の HANDOFF.md と同梱ファイルを、最初に全部読んでください。守るべきルール（第5章）を、必ず守ってください。特に、localStorage のキー名と保存データの形は、変更しないでください。第4章の『アプリを中継対応にする』を、実施してください。変更後は、第6章の検証を行い、結果を、事実だけで報告してください。分からない点は、推測せず、質問してください。」
