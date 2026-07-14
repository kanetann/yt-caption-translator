// content-main.js
// メインワールド(MAIN world)で動作。YouTubeのページ内部プレーヤー(movie_player)を
// 直接操作して、字幕の自動翻訳・表示スタイルのリセットを行う。
// chrome.* APIはここでは使えないため、設定はcontent-bridge.jsからpostMessageで受け取る。

(() => {
  const MSG_SOURCE = "yt-subtitle-ext";
  const CAPTION_STYLE_KEY = "yt-player-caption-display-settings";
  const POLL_INTERVAL_MS = 300;
  const POLL_TIMEOUT_MS = 15000;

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

      if (config.forceOn) {
        const targetTrack = {
          ...baseTrack,
          translationLanguage: { languageCode: config.targetLang },
        };
        player.setOption("captions", "track", targetTrack);
      }

      if (config.resetStyle) {
        try {
          window.localStorage.removeItem(CAPTION_STYLE_KEY);
        } catch {
          /* localStorageアクセス不可でも致命的ではないので無視 */
        }
        player.setOption("captions", "reload", true);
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
})();
