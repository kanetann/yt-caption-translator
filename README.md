# yt-caption-translator

YouTube動画を開くたびに、字幕を自動で指定した言語（既定はブラウザのUI言語）へ翻訳表示するChrome拡張機能です。
あわせて字幕の表示スタイルをYouTube標準にリセットし、既に字幕が表示されている動画では翻訳先の言語に自動で切り替えます（字幕がOFFの動画を勝手にONにはしません）。

## 特徴

- 動画を開くだけで、字幕が自動翻訳されて表示されます（SPA遷移にも対応）。
- 母国語の正規字幕が既にある動画や、元言語が既に母国語の動画では、翻訳せずそのまま表示します
  （品質優先。設定でOFFにして常に翻訳を試みることも可能）。
- 翻訳先の言語は設定画面（オプション / ポップアップ）からいつでも変更できます。
- ツールバーアイコンのバッジとポップアップで、現在の動画への適用状態（翻訳中 / そのまま表示 / 字幕なし / 失敗など）を確認できます。
- ポップアップから「このチャンネルでは無効」を切り替えられます（除外一覧はオプション画面で管理）。
- ミッドロール広告などでYouTube側が字幕状態をリセットした場合も、自動で再適用します。
- 字幕の見た目（フォント・サイズ・色・背景など）をYouTube標準にリセットするオプション。
- 字幕なし動画・対応していない言語ペアでは、偽の翻訳情報を作らず静かにスキップします。
- 収集するユーザーデータはありません。設定はChromeの同期ストレージ（`chrome.storage.sync`）にのみ保存されます。

## 開発者向け：ローカルでの読み込み方

1. Chromeで `chrome://extensions` を開く。
2. 右上の「デベロッパーモード」をONにする。
3. 「パッケージ化されていない拡張機能を読み込む」を選び、このディレクトリ（`yt-caption-translator`）を指定する。
4. YouTubeの動画ページを開き、字幕アイコンが有効化されるか確認する。

## 動作の仕組み

YouTubeのHTML5プレーヤー要素（`#movie_player`）が持つ内部API（`getOption`/`setOption`）を利用し、
字幕トラックに `translationLanguage` を指定することで自動翻訳を有効化しています。
これは非公式・未文書のAPIのため、YouTube側の仕様変更により動作しなくなる可能性があります。
`setOption('captions','track',...)` の呼び出し頻度が高いとYouTube側のレート制限（429）に
達することがあるため、実際の呼び出しには間隔とバックオフを設けています。

## ディレクトリ構成

```
manifest.json           拡張機能の定義（Manifest V3）
src/content-bridge.js    分離ワールド: chrome.storageの読み取り・監視、設定・状態の橋渡し
src/content-main.js      メインワールド: movie_playerを直接操作する本体ロジック
src/background.js        サービスワーカー: タブごとのバッジ表示・状態の保存
src/options.html/js      詳細設定画面
src/popup.html/js        ツールバーポップアップ（クイック切替）
src/languages.js         翻訳先言語の選択肢一覧
src/i18n.js              options/popup用の簡易i18nヘルパー
_locales/                拡張機能名・説明・UI文言のi18n
icons/                   拡張機能アイコン
docs/privacy.html        プライバシーポリシー（GitHub Pages等でホスティング想定）
STORE_LISTING.md         Chrome Web Store掲載用の説明文・チェックリスト下書き
```

## Chrome Web Store 公開準備

`STORE_LISTING.md` に掲載文言・権限説明・必要素材のチェックリストをまとめています。
`docs/privacy.html` を実際にホスティングし、そのURLをストア申請フォームに設定してください。

## ライセンス

MIT License（`LICENSE` を参照）。
