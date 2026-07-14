// content-bridge.js
// 分離ワールド(ISOLATED)で動作。chrome.storageを読み取り、
// window.postMessageでメインワールド側(content-main.js)へ設定を橋渡しする。
// chrome.storage.sync / chrome.i18n はメインワールドから直接呼べないため、この橋渡しが必要。
// あわせて、メインワールドからの状態通知をバックグラウンドへ中継する。

(() => {
  const MSG_SOURCE = "yt-subtitle-ext";

  const DEFAULTS = {
    targetLang: chrome.i18n.getUILanguage().split("-")[0] || "ja",
    resetStyle: true,
    forceOn: true,
    enabled: true,
    skipSameLanguage: true,
    excludedChannels: [],
  };

  function getConfig() {
    return new Promise((resolve) => {
      chrome.storage.sync.get(DEFAULTS, (items) => resolve(items));
    });
  }

  function postConfig(config) {
    window.postMessage({ source: MSG_SOURCE, type: "config", config }, "*");
  }

  async function broadcastConfig() {
    const config = await getConfig();
    postConfig(config);
  }

  // 初回配信
  broadcastConfig();

  // 設定変更を即時反映
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    broadcastConfig();
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || data.source !== MSG_SOURCE) return;

    // メインワールド側からの再取得リクエストに応答
    // （content-main.jsがbridgeより先に読み込まれた場合の取りこぼし対策）
    if (data.type === "request-config") {
      broadcastConfig();
    }

    // メインワールドからの状態通知をバックグラウンドへ中継
    // （バッジ表示・ポップアップでの状態表示に使う）
    if (data.type === "status" && data.status) {
      try {
        chrome.runtime.sendMessage({ type: "status", status: data.status });
      } catch {
        /* 拡張機能の再読み込み直後などは失敗しうるが致命的ではない */
      }
    }
  });
})();
