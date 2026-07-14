# YouTube字幕 自動翻訳

YouTube動画を開くたびに、字幕を自動で指定した言語（既定はブラウザのUI言語）へ翻訳表示するChrome拡張機能です。
あわせて字幕の表示スタイルをYouTube標準にリセットし、字幕(CC)を毎回自動でONにします。

## 特徴

- 動画を開くだけで、字幕が自動翻訳されて表示されます（SPA遷移にも対応）。
- 翻訳先の言語は設定画面（オプション / ポップアップ）からいつでも変更できます。
- 字幕の見た目（フォント・サイズ・色・背景など）をYouTube標準にリセットするオプション。
- 字幕なし動画では何もせず静かにスキップします。
- 収集するユーザーデータはありません。設定はChromeの同期ストレージ（`chrome.storage.sync`）にのみ保存されます。

## 開発者向け：ローカルでの読み込み方

1. Chromeで `chrome://extensions` を開く。
2. 右上の「デベロッパーモード」をONにする。
3. 「パッケージ化されていない拡張機能を読み込む」を選び、このディレクトリ（`youtube_subtitle_set`）を指定する。
4. YouTubeの動画ページを開き、字幕アイコンが有効化されるか確認する。

## 動作の仕組み

YouTubeのHTML5プレーヤー要素（`#movie_player`）が持つ内部API（`getOption`/`setOption`）を利用し、
字幕トラックに `translationLanguage` を指定することで自動翻訳を有効化しています。
これは非公式・未文書のAPIのため、YouTube側の仕様変更により動作しなくなる可能性があります。

## ディレクトリ構成

```
manifest.json           拡張機能の定義（Manifest V3）
src/content-bridge.js    分離ワールド: chrome.storageの読み取り・監視、設定の橋渡し
src/content-main.js      メインワールド: movie_playerを直接操作する本体ロジック
src/options.html/js      詳細設定画面
src/popup.html/js        ツールバーポップアップ（クイック切替）
src/languages.js         翻訳先言語の選択肢一覧
_locales/                拡張機能名・説明のi18n
icons/                   拡張機能アイコン
```

## ライセンス

未定（個人利用・Chrome Web Store公開を想定）。
