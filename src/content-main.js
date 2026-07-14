// content-main.js
// メインワールド(MAIN world)で動作。YouTubeのページ内部プレーヤー(movie_player)を
// 直接操作して、字幕の自動翻訳・表示スタイルのリセットを行う。
// chrome.* APIはここでは使えないため、設定はcontent-bridge.jsからpostMessageで受け取る。

(() => {
  const MSG_SOURCE = "yt-subtitle-ext";
  const CAPTION_STYLE_KEY = "yt-player-caption-display-settings";
  const POLL_INTERVAL_MS = 300;
  const POLL_TIMEOUT_MS = 20000;

  let config = null;
  let lastAppliedVideoId = null;
  let applyInFlight = false;

  // --- 設定の受信 -----------------------------------------------------

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== MSG_SOURCE) return;
    if (data.type === "config") {
      const prevTargetLang = config && config.targetLang;
      config = data.config;
      // 翻訳先言語やON/OFFが変わったら、現在の動画に再適用する
      if (config && config.enabled && prevTargetLang !== config.targetLang) {
        lastAppliedVideoId = null;
        scheduleApply();
      }
    }
  });

  // 起動直後、bridgeより先に走った場合に備えて設定の再送を要求
  window.postMessage({ source: MSG_SOURCE, type: "request-config" }, "*");

  // --- プレーヤー取得 ---------------------------------------------------

  function getPlayer() {
    const el = document.getElementById("movie_player");
    if (el && typeof el.getOption === "function" && typeof el.setOption === "function") {
      return el;
    }
    return null;
  }

  function getCurrentVideoId() {
    try {
      const url = new URL(location.href);
      return url.searchParams.get("v") || location.pathname;
    } catch {
      return location.href;
    }
  }

  // --- 字幕の適用処理 ----------------------------------------------------

  function pickBaseTrack(tracklist) {
    if (!Array.isArray(tracklist) || tracklist.length === 0) return null;
    // is_default / isDefault のようなフラグを優先。無ければ先頭。
    const withFlag = tracklist.find((t) => t && (t.is_default || t.isDefault));
    return withFlag || tracklist[0];
  }

  // YouTubeの内部メニューはtranslationLanguageの languageName (simpleText等) を
  // 使ってラベルを描画するため、languageCodeだけを渡すと "undefined" と表示されてしまう。
  // getOption('captions','translationLanguages') が返す一覧から該当言語のオブジェクトを
  // そのまま使うことで、正しいラベル付きの翻訳言語オブジェクトを渡す。
  function resolveTranslationLanguage(player, targetLangCode) {
    let list = null;
    try {
      list = player.getOption("captions", "translationLanguages");
    } catch {
      list = null;
    }
    if (Array.isArray(list)) {
      const exact = list.find((l) => l && l.languageCode === targetLangCode);
      if (exact) return exact;
      // "en" 指定に対して "en-US" しか無い場合など、前方一致でも拾う
      const prefixMatch = list.find(
        (l) => l && typeof l.languageCode === "string" && l.languageCode.startsWith(targetLangCode)
      );
      if (prefixMatch) return prefixMatch;
    }
    // 一覧が取得できない場合のフォールバック（ラベルはコード表示になる）
    return { languageCode: targetLangCode, languageName: { simpleText: targetLangCode } };
  }

  function applyCaptions() {
    if (!config || !config.enabled) return false;
    const player = getPlayer();
    if (!player) return false;

    const videoId = getCurrentVideoId();
    if (videoId === lastAppliedVideoId) return true; // 既に適用済み

    try {
      if (typeof player.loadModule === "function") {
        player.loadModule("captions");
      }

      const tracklist = player.getOption("captions", "tracklist", { includeAsr: true });
      if (!tracklist || tracklist.length === 0) {
        // 字幕トラックが存在しない動画。何もしない。
        return false;
      }

      const baseTrack = pickBaseTrack(tracklist);
      if (!baseTrack) return false;

      // スタイルのリセットは、翻訳トラック設定より先に行う。
      // 「reload」は内部的にキャプション表示を再構築する操作であり、
      // これを翻訳トラック設定の後に呼ぶと反映が上書き・不安定化する
      // おそれがあるため、先に済ませてから最後に翻訳トラックを確定させる。
      if (config.resetStyle) {
        let hadCustomStyle = false;
        try {
          hadCustomStyle = window.localStorage.getItem(CAPTION_STYLE_KEY) !== null;
          if (hadCustomStyle) window.localStorage.removeItem(CAPTION_STYLE_KEY);
        } catch {
          /* localStorageアクセス不可でも致命的ではないので無視 */
        }
        // 変更が無い場合にreloadを呼ぶと、無用にキャプション状態へ
        // 干渉するリスクがあるため、実際にキーが存在した時だけ呼ぶ。
        if (hadCustomStyle) {
          player.setOption("captions", "reload", true);
        }
      }

      if (config.forceOn) {
        // 既に狙った翻訳言語が設定済み（YouTube側が前回の状態を復元済み等）の
        // 場合、同じ内容で再度setOptionを呼ぶと選択トグルとして働き、
        // 字幕がOFFになってしまうことがある。既に正しければ何もしない。
        const before = player.getOption("captions", "track");
        const beforeLang = before && before.translationLanguage && before.translationLanguage.languageCode;
        const alreadyCorrect = !!beforeLang && beforeLang.startsWith(config.targetLang);

        if (!alreadyCorrect) {
          const translationLanguage = resolveTranslationLanguage(player, config.targetLang);
          const targetTrack = {
            ...baseTrack,
            translationLanguage,
          };
          player.setOption("captions", "track", targetTrack);

          // コールドロード直後はキャプションモジュールの初期化が終わっておらず、
          // setOptionが黙って無視されることがある。読み戻して実際に反映されたか
          // 検証し、反映できていなければ「未完了」として次のポーリングに委ねる。
          const current = player.getOption("captions", "track");
          const appliedLang =
            current && current.translationLanguage && current.translationLanguage.languageCode;
          if (!appliedLang || !appliedLang.startsWith(config.targetLang)) {
            return false;
          }
        }
      }

      lastAppliedVideoId = videoId;
      return true;
    } catch (err) {
      // 非公式APIのため、YouTube側の仕様変更等で失敗しても静かに諦める
      console.debug("[yt-subtitle-ext] applyCaptions failed", err);
      return false;
    }
  }

  // --- 適用のスケジューリング（プレーヤー準備待ち＋SPA遷移対応） -------------

  function scheduleApply() {
    if (applyInFlight) return;
    applyInFlight = true;
    const startedAt = Date.now();

    const tick = () => {
      const done = applyCaptions();
      if (done || Date.now() - startedAt > POLL_TIMEOUT_MS) {
        applyInFlight = false;
        return;
      }
      setTimeout(tick, POLL_INTERVAL_MS);
    };
    tick();
  }

  // 初回
  scheduleApply();

  // YouTubeはSPAのため、動画切替時にページ遷移イベントを購読する
  document.addEventListener("yt-navigate-finish", () => {
    lastAppliedVideoId = null;
    scheduleApply();
  });
  document.addEventListener("yt-page-data-updated", () => {
    scheduleApply();
  });

  // URLを直接開いた場合（SPA遷移ではないコールドロード）は、上記イベントが
  // 発火しない、または初回scheduleApply()より前後にプレーヤー準備が完了する
  // タイミングになりやすい。<video>要素の読み込み進行イベントを拾って
  // 追加の再試行機会を作る（captureフェーズで拾う: videoはイベントバブリングしないため）。
  document.addEventListener(
    "loadeddata",
    (event) => {
      if (event.target && event.target.tagName === "VIDEO") {
        scheduleApply();
      }
    },
    true
  );
  document.addEventListener(
    "playing",
    (event) => {
      if (event.target && event.target.tagName === "VIDEO") {
        scheduleApply();
      }
    },
    true
  );
})();
