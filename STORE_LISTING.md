# Chrome Web Store 掲載素材（下書き）

申請時にそのまま使える文言案。画像素材（スクリーンショット・プロモタイル）は
実際にChromeで動作させてキャプチャする必要があるため、ここでは仕様とチェックリストのみ記載する。

## 拡張機能名

- 日本語: yt-caption-translator
- 英語: yt-caption-translator

## 短い説明（132文字以内目安）

- 日本語: YouTube動画を開くたびに、字幕を自動で母国語へ翻訳表示。表示スタイルも標準にリセットします。
- 英語: Automatically translates YouTube captions into your language on every video, and resets the caption style to default.

## 詳しい説明（ストア掲載ページ本文）

### 日本語

```
YouTubeで動画を開くたびに「字幕→自動翻訳→母国語」を手動で選び直すのは面倒ではありませんか？
この拡張機能は、動画を開くだけで自動的に字幕を設定した言語へ翻訳して表示します。

■ 主な機能
・動画を開くたびに、字幕を指定した言語へ自動翻訳して表示
・すでに字幕が表示されている動画では、翻訳先の言語へ自動で切り替え（字幕がOFFの動画を勝手にONにはしません）
・母国語の正規字幕がある動画では、翻訳せずそのまま表示（品質優先・設定でOFFも可能）
・字幕の表示スタイル（フォント・色・背景など）をYouTube標準にリセット
・翻訳先の言語はいつでも設定画面から変更可能

■ プライバシー
本拡張機能は、視聴履歴や個人情報を外部へ送信・収集しません。
設定はChromeの同期ストレージにのみ保存されます。

■ 注意事項
・字幕の自動翻訳はYouTube純正の翻訳機能を利用しています（本拡張機能が翻訳エンジンを持つわけではありません）。
・動画に字幕トラックが存在しない場合や、対応していない言語ペアでは翻訳できません。
・YouTube内部の仕様変更により、一時的に動作しなくなる場合があります。
```

### 英語

```
Tired of manually switching captions to "Auto-translate → your language" every
time you open a YouTube video? This extension automatically translates and
displays captions in your chosen language as soon as a video loads.

Features
- Automatically translates captions into your chosen language on every video
- If captions are already on, switches them to your target language
  automatically (it won't turn captions on for videos where they're off)
- If a native caption track in your language already exists, it's shown as-is
  without translation (quality-first; can be turned off in settings)
- Resets caption display style (font, color, background) to YouTube's default
- Change your target language anytime from the settings page

Privacy
This extension does not send or collect your viewing history or personal
information. Settings are stored only in Chrome's sync storage.

Notes
- Auto-translation uses YouTube's own built-in translation feature (this
  extension does not run its own translation engine).
- Translation is unavailable for videos without any caption track, or for
  unsupported language pairs.
- Because this relies on YouTube's internal (undocumented) player behavior,
  it may temporarily stop working after YouTube changes its internals.
```

## 単一目的の説明（Single Purpose）

字幕の自動翻訳表示設定を、動画を開くたびに自動的に適用すること。

## 権限の正当化理由（Permission justification）

- `storage`: ユーザーの翻訳先言語・各種トグル設定をローカル（Chrome同期ストレージ）に保存するため。
- `host_permissions`（`www.youtube.com`）: YouTubeの動画再生ページ上でのみ動作し、
  プレーヤーの字幕設定を自動適用するため。他ドメインへのアクセスは行わない。

## プライバシーポリシーURL

`docs/privacy.html` をGitHub Pages等でホスティングし、そのURLをストア申請フォームに設定する。
（例: `https://<username>.github.io/yt-caption-translator/privacy.html`）

## カテゴリ

生産性（Productivity）またはアクセシビリティ（Accessibility）

## 必要な画像素材チェックリスト（未作成・手動取得が必要）

- [ ] アイコン 128×128（`icons/icon128.png` を使用可能）
- [ ] スクリーンショット 1280×800 または 640×400（1〜5枚）
      - 翻訳前後の字幕比較、設定画面のキャプチャなど
- [ ] プロモタイル（小） 440×280（任意だが推奨）
- [ ] プロモタイル（マーキー） 1400×560（任意）

## 申請前チェックリスト

- [ ] `manifest.json` の `version` を正式リリース用に確定
- [ ] プライバシーポリシーを実際にホスティングしURLを確定
- [ ] ストアの「開発者向け公開設定」で対象国・言語を確認
- [ ] テストアカウントで一通りの動作確認（本README/PRIVACY記載の検証手順）
