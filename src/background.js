// background.js
// サービスワーカー。コンテンツスクリプト(bridge)から中継された状態通知を受け取り、
// タブごとのバッジ表示と chrome.storage.session への保存を行う。
// ポップアップは storage.session から現在タブの状態を読み取って表示する。

const BADGES = {
  translated: { text: "✓", color: "#2e7d32" },
  native: { text: "–", color: "#9e9e9e" },
  "no-captions": { text: "–", color: "#9e9e9e" },
  unavailable: { text: "–", color: "#9e9e9e" },
  failed: { text: "!", color: "#c62828" },
  excluded: { text: "", color: "#9e9e9e" },
  disabled: { text: "", color: "#9e9e9e" },
  off: { text: "", color: "#9e9e9e" },
  none: { text: "", color: "#9e9e9e" },
};

chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== "status") return;
  const tabId = sender.tab && sender.tab.id;
  if (tabId == null || tabId < 0) return;

  const status = message.status || {};
  chrome.storage.session.set({ ["status:" + tabId]: status });

  const badge = BADGES[status.state] || BADGES.none;
  chrome.action.setBadgeText({ tabId, text: badge.text });
  if (badge.text) {
    chrome.action.setBadgeBackgroundColor({ tabId, color: badge.color });
  }
});

// タブが閉じられたら保存していた状態を破棄する
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove("status:" + tabId);
});
