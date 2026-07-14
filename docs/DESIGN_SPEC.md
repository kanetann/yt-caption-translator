# UIデザイン指示書 — popup.html / options.html

対象: `src/popup.html`(+`popup.js`) と `src/options.html`(+`options.js`)。
目的: 現在の素のHTMLを、Chrome拡張らしい定番のモダンなUIに刷新する。機能・ロジックは一切変えない。

## 0. 絶対に守る制約

- **既存のID・`data-i18n`属性・要素の種類（input/select/button）を変えない。** JSが `getElementById` で参照している:
  - popup: `enabled` `targetLang` `openOptions` `statusLine` `channelRow` `channelName` `excludeChannel`
  - options: `targetLang` `forceOn` `resetStyle` `skipSameLanguage` `enabled` `excludedChannels` `status`
- `hidden` 属性での表示制御（`channelRow` `channelName`）が引き続き機能すること。カスタムCSSで `display` を上書きする場合は `[hidden] { display: none !important; }` を必ず入れる。
- `options.js` の `renderExcludedChannels` が `<li>` に `span.name` と `button`、空のとき `li.empty` を動的生成する。このクラス構造を前提にスタイルすること（JS側の生成コードは変えない）。
- 外部リソース（Google Fonts、CDN、外部画像）は使わない。MV3のCSPで弾かれる。フォントはシステムフォントスタック、アイコンはインラインSVGか絵文字。
- ライブラリ・ビルドツール導入禁止。素のHTML/CSSのみ。CSSは各HTMLの `<style>` 内でよい（共通化したければ `src/ui.css` を作って両方から読むのも可）。
- 文言は変更しない（すべて i18n 経由）。CSSのみで見た目を作る。

### 許可する最小限のJS変更

- `popup.js` の `renderStatus` 内に **1行だけ** `statusLineEl.dataset.state = status ? status.state : "";` を追加してよい（ステータスバッジの色分け用）。それ以外のJS変更は不可。

## 1. デザイントークン

`:root` のCSSカスタムプロパティで定義し、両画面で共通にする。

```css
:root {
  --bg: #f9f9f9;            /* ページ背景 */
  --surface: #ffffff;       /* カード背景 */
  --border: #e0e0e0;
  --text: #0f0f0f;          /* YouTube風のほぼ黒 */
  --text-secondary: #606060;
  --accent: #cc0000;        /* YouTubeレッド。ヘッダーアクセントとトグルON色 */
  --accent-weak: #fce8e8;
  --success: #1e8e3e;
  --warning: #b06000;
  --danger: #c5221f;
  --radius: 8px;
  --shadow: 0 1px 2px rgba(0,0,0,.08);
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #1f1f1f;
    --surface: #282828;
    --border: #3f3f3f;
    --text: #f1f1f1;
    --text-secondary: #aaaaaa;
    --accent: #ff4e45;       /* ダークでは明度を上げる */
    --accent-weak: #3a2223;
    --shadow: none;
  }
}
```

- フォント: 現行の `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` を維持。ベース `font-size: 13px; line-height: 1.5;`
- YouTube連携拡張なので**アクセントはYouTubeレッド系**。ただし面積は小さく（トグルON・ヘッダーのアイコン・フォーカスリング程度）。全体は白/グレー基調で落ち着いたトーンに。

## 2. 共通コンポーネント

### 2.1 トグルスイッチ（最重要）

すべてのチェックボックス（popupの2つ、optionsの4つ）を、素の `<input type="checkbox">` から**iOS/Material風のスライドスイッチ**の見た目にする。定番の実装:

- `<input type="checkbox">` 自体を `appearance: none` にしてトラック（幅 36px × 高さ 20px、`border-radius: 10px`）として描き、`::before` でノブ（16px円）を描く。**HTML構造の追加は不要**でIDもそのまま生きる。
- OFF: トラック `#ccc`（dark: `#555`）、ON: `var(--accent)`。切替は `transition: .15s ease`。
- `:focus-visible` に `outline: 2px solid var(--accent); outline-offset: 2px;`
- ラベルとスイッチは `label` 左・スイッチ右の1行レイアウト（現行の `.toggle-row` を踏襲）。行全体をクリック可能に感じさせるため行に `padding: 10px 0` 程度の余白。

### 2.2 セレクトボックス

- `appearance: none` + 右端にインラインSVGのシェブロン（`background-image: url("data:image/svg+xml,...")`）。
- `padding: 8px 28px 8px 10px; border: 1px solid var(--border); border-radius: var(--radius); background-color: var(--surface); color: var(--text);`
- `:focus-visible` は 2.1 と同じフォーカスリング。

### 2.3 ボタン

- プライマリ（popupの「詳細設定を開く」）: `var(--surface)` 背景・`1px solid var(--border)`・`border-radius: var(--radius)`・`padding: 8px 0`。hoverで背景を `--bg` に、activeでわずかに沈む（`transform: translateY(1px)` は不要、背景変化だけでよい）。歯車のインラインSVGアイコンを文言の左に添えてもよい（`data-i18n` のテキストは触らない → アイコンはCSSの `::before` かボタン内に `<span aria-hidden="true">` を追加で）。
- 削除ボタン（options の除外チャンネル行、JSが生成）: 小型のゴーストボタン。`font-size: 11px; padding: 2px 10px; border-radius: 6px; border: 1px solid var(--border); background: transparent; color: var(--text-secondary);` hoverで `color: var(--danger); border-color: var(--danger);`

### 2.4 カード

設定グループを白いカードで包む: `background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); box-shadow: var(--shadow);` カード内の行の区切りは `border-top: 1px solid var(--border)`（最初の行は無し）。**Chromeの設定画面やuBlock等の定番拡張と同じ「カード積み」レイアウト**にする。

## 3. ポップアップ（popup.html）

幅は `280px` に拡大。`body { background: var(--bg); padding: 0; }`

構成（上から）:

1. **ヘッダー**: 高さ約44px、`--surface` 背景、下ボーダー。左に拡張アイコン（`../icons/` にある既存アイコン16or32pxを `<img>` で。パスは実在を確認して使う）、続けて `h1`（13px, 600）。右端にメインの `enabled` トグルを置く。「有効にする」ラベルはスイッチで自明なので `visually-hidden` クラスで視覚的に隠してよい（**要素は削除しない**。`aria` 的にも残す）。
2. **ステータスバッジ** (`#statusLine`): カード内の先頭に、ピル型バッジで表示。`data-state` 属性（許可済みのJS 1行で付与）で色分け:
   - `translated` → success系（緑背景薄め＋緑文字）
   - `native` / `off` / `disabled` / `excluded` → ニュートラル（グレー）
   - `no-captions` / `unavailable` → warning系
   - `failed` → danger系
   - 空文字のとき（textContentが空）はバッジ自体を消す: `#statusLine:empty { display: none; }`
3. **設定カード**: 言語セレクト（上に小さなラベルテキストが無いので、セレクトの前に i18n 済みラベルは追加しない。セレクト単体でよい）、区切り線、チャンネル除外トグル行（`#channelRow`）＋その下に `#channelName`（11px, secondary, 省略記号）。
4. **フッター**: `openOptions` ボタンをカード外の下部に全幅で。

## 4. オプション画面（options.html）

`body { background: var(--bg); }` 中央寄せコンテナ `max-width: 480px; margin: 0 auto; padding: 24px 16px;`（現行の `width: 340px` は廃止。オプションページはタブで開くので中央寄せが定番）。

構成:

1. **ページヘッダー**: 拡張アイコン + `h1`（16px, 600）。
2. **カード1「翻訳」**: 言語セレクト行（ラベル上・セレクト下・hint最下）、`forceOn` トグル行＋hint、`skipSameLanguage` トグル行＋hint。
3. **カード2「表示」**: `resetStyle` トグル行。
4. **カード3「除外チャンネル」**: ラベル、`#excludedChannels` リスト、hint。リストの各行は `padding: 8px 0` + 区切り線、`li.empty` はグレーの平文。
5. **カード4**: `enabled` トグル行（「拡張機能を有効にする」）。
6. **保存トースト** (`#status`): 現行は最下部の固定行だが、**画面下中央にフロートするトースト**にする。`position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);` ダーク背景（`#323232`）＋白文字、`border-radius: 8px; padding: 8px 16px;`。`#status:empty { display: none; }` で出し分け（JSは textContent を入れて1.2秒後に空にするだけなので、これで機能する）。フェードは `transition: opacity` だと `:empty` 切替と噛み合わないので**アニメーション無しでよい**。

※カードの見出し（「翻訳」「表示」など）は新規文言になるため**付けない**。カードの区切りだけでグルーピングを表現する。

- hintテキスト: `font-size: 11.5px; color: var(--text-secondary);` トグル行のhintはラベルの直下（スイッチの右端に回り込まない）に置く。必要ならHTML構造を「`.setting-row` の中に `.setting-text`（label+hint縦積み）と input を横並び」に組み替えてよい（**ID・data-i18n・for属性は維持**）。

## 5. 品質チェックリスト（実装後に確認）

- [ ] ライト/ダーク両方で全要素のコントラストが確保されている（`prefers-color-scheme` をDevToolsでエミュレートして確認）
- [ ] popupで `channelRow`/`channelName` が `hidden` のとき表示されない
- [ ] optionsで除外チャンネル0件時に「（なし）」がスタイル崩れなく出る／削除ボタンで行が消える
- [ ] トグル・セレクト・ボタンすべてキーボード操作可能で `:focus-visible` リングが見える
- [ ] 設定変更→「保存しました」トーストが表示され1.2秒で消える
- [ ] 長いチャンネル名が省略記号で切れる（popup・options両方）
- [ ] `chrome://extensions` から再読み込みして両画面がエラーなく開く
