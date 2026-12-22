# 駅名標を愛する会（移行先サイト）

Googleサイトから移行するためのサイトです。デザインはMetro UI風。
更新は編集ページ（editor.html）のフォームでやるのが一番簡単です。
テキストファイルをメモ帳で直接編集しても構いません。

zipを展開すると `index.html` などが直下に出てきます。
その中身をそのままリポジトリの直下に置いてください（フォルダで包まない）。

ホームのタイルと路線数は `data/index.txt`（目次）から自動で作られます。
路線を増やしたら目次にも1行足すと、ホームの路線数に反映されます。
データ取得はキャッシュを再確認する設定にしてあるので、push後に
再読み込みすれば新しい内容が表示されます。

## 普段の更新手順（編集ページを使う）

1. ブラウザで `editor.html` を開く
   （公開済みサイトなら `https://あなたのサイト/editor.html`、手元なら簡易サーバー経由。下記参照）
2. 「路線を編集」タブで、既存路線なら「サイト上の路線を読み込む」から選ぶ。
   新しい路線なら「新規作成」
3. フォームに駅名・写真ファイル名・コメントなどを書く。
   「＋ 駅を追加」で駅が増え、↑↓で並べ替え、✕で削除。右側にプレビューが出ます
4. 「保存」を押す
   - Chrome / Edge: 保存先を選んで上書き保存できます
   - Firefox / Floorp: ダウンロードされるので、`data/routes/` フォルダに移してください
5. 写真は `photos/` フォルダに入れる（ファイル名はフォームに書いたものと一致させる）
6. 変更したファイルをGitHubにpushすれば公開サイトに反映されます

新しい路線を増やしたときは、「目次を編集」タブで目次にも1行足してください
（名前とファイル名を書いて、→ボタンで階層を合わせる）。保存先は `data/index.txt` です。

編集中の内容はブラウザに自動保存されるので、ページを閉じても消えません。

## テキストファイルで直接編集する場合

路線データは `data/routes/` の中に1路線1ファイルです。中身はこんな形です。

```
title: 東海道本線
description: 東京から神戸までを結ぶ、日本の大動脈。

station: 東京
photos: tokyo1.jpg tokyo2.jpg
photographer: ○○
number: JT01 JO19
transfers: yamanote keihin-tohoku
comment:
自由に書けます。改行もそのまま表示されます。

station: 有楽町
photos: yurakucho.jpg
...
```

- 駅を増やすときは `station:` から始まるブロックを書き足すだけ
- 書かない項目があっても大丈夫（書いたものだけ表示されます）
- 撮影者（`photographer:`）は任意です。書かなければ（編集ページで空欄にすれば）
  クレジット自体が表示されません
- 項目の順序は自由。`photos`・`number`・`transfers` は空白区切りで複数書けます
- `transfers`（乗り換え）は路線ファイル名＝データベース名で書くのが推奨です
  （例: `transfers: yamanote keihin-tohoku`）。表示名は目次（`data/index.txt`）から
  自動で引かれ、その路線ページへのリンクになります。同名路線（東海道本線が複数ある等）でも
  間違えません。編集ページでは乗り換え欄の横の候補リストから選んで追加できます
  （選ぶとデータベース名で保存されます）
- 路線名で書いても構いません（例: `transfers: 山手線 京浜東北線`）。
  目次にあればリンクになりますが、同名路線がある場合は先に見つかった方にリンクします
- 表示名を明示したいときは `transfers: yamanote=山手線` のように書けます
- 目次に無い名前は、書かれたままリンクなしで表示されます（点線の下線付き）。
  目次に路線を追加すれば自動でリンクに変わります
- 旧形式（`# 路線名` / `## 駅名` / `- 写真: …`）や日本語キー（`駅名:` など）でも読めます

目次は `data/index.txt` です。字下げ（スペース2つ）で階層を表し、
路線ファイルがある行には `| ファイル名`（拡張子なし）を付けます。

```
JR線
  JR東日本
    東海道本線 | tokaido
    山手線 | yamanote
```

目次に書いた路線のファイルがまだ無くても大丈夫です。
そのページを開くと「まだありません」と表示されます。

## ファイル構成

```
index.html      … サイト本体（触らない）
editor.html     … 編集ページ（普段使うのはこれ）
style.css       … デザイン（色は冒頭の --accent などで変更）
editor.css      … 編集ページのデザイン
app.js          … サイトの表示ロジック（触らない）
editor.js       … 編集ページのロジック（触らない）
parser.js       … データの読み書き（触らない）
data/index.txt  … 目次
data/routes/    … 路線データ（1路線1ファイル）
photos/         … 写真（4:3推奨）
```

## 手元で確認する方法

ファイルを直接ダブルクリックで開くと、ブラウザの制限でデータを読み込めません。
簡易サーバー経由で開いてください。

```
cd （zipを展開したフォルダ）
python3 -m http.server 8000
```

ブラウザで http://localhost:8000 （サイト）と
http://localhost:8000/editor.html （編集ページ）を開きます。

## 公開方法

### GitHub Pages（Publicリポジトリ）

1. GitHubにリポジトリを作り、zipの中身（index.html等）をリポジトリ直下にpush
2. Settings → Pages → Branch を `main` / `(root)` に設定
3. 数分後 `https://ユーザー名.github.io/リポジトリ名/` で公開

### Cloudflare Pages（Privateリポジトリのまま無料公開）

GitHub Pagesは無料プランだとPublicリポジトリでしか公開できません。
PrivateのままならCloudflare Pagesが使えます。

1. Cloudflareダッシュボード → Workers & Pages → Create application
   → Pages → Import an existing Git repository → GitHub
2. GitHub連携は「Only select repositories」でこのリポジトリだけ選ぶ
3. 設定: Production branch `main` / Framework preset `None` /
   Build command 空欄 / Build output directory は `/`（index.htmlが直下）
4. Save and Deploy。`https://プロジェクト名.pages.dev/` で公開

注意（Cloudflare無料プラン）: 1ファイル最大25MiB、全体20,000ファイルまで。
原本写真が大きい場合は公開用に縮小したものを置いてください。
