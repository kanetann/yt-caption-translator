// popup.js
// ツールバーアイコンのポップアップ。有効/無効の切替と翻訳先言語のクイック変更、
// 現在の動画への適用状態の表示、チャンネル単位の除外切替を行う。

const DEFAULTS = {
  targetLang: chrome.i18n.getUILanguage().split("-")[0] || "ja",
  resetStyle: true,
  forceOn: true,
  enabled: true,
  skipSameLanguage: true,
  excludedChannels: [],
};

const enabledEl = document.getElementById("enabled");
const targetLangEl = document.getElementById("targetLang");
const openOptionsEl = document.getElementById("openOptions");
const statusLineEl = document.getElementById("statusLine");
const channelRowEl = document.getElementById("channelRow");
const channelNameEl = document.getElementById("channelName");
const excludeChannelEl = document.getElementById("excludeChannel");

// 状態(state)→ 表示文言のi18nキー。ここに無い状態は表示しない。
const STATUS_MESSAGE_KEYS = {
  translated: "statusTranslated",
  native: "statusNative",
  "no-captions": "statusNoCaptions",
  unavailable: "statusUnavailable",
  failed: "statusFailed",
  disabled: "statusDisabled",
  excluded: "statusExcluded",
  off: "statusOff",
};

let currentTabId = null;
let currentStatus = null;

function populateLanguages(selected) {
  targetLangEl.innerHTML = "";
  let hasSelected = false;
  for (const lang of YT_SUBTITLE_EXT_LANGUAGES) {
    const opt = document.createElement("option");
    opt.value = lang.code;
    opt.textContent = `${lang.label} (${lang.code})`;
    if (lang.code === selected) {
      opt.selected = true;
      hasSelected = true;
    }
    targetLangEl.appendChild(opt);
  }
  if (!hasSelected && selected) {
    const opt = document.createElement("option");
    opt.value = selected;
    opt.textContent = selected;
    opt.selected = true;
    targetLangEl.appendChild(opt);
  }
}

function renderStatus(status) {
  currentStatus = status;

  const key = status && STATUS_MESSAGE_KEYS[status.state];
  statusLineEl.textContent = key ? chrome.i18n.getMessage(key) || "" : "";
  statusLineEl.dataset.state = status ? status.state : "";

  // 動画のチャンネルが分かっている場合のみ、チャンネル除外トグルを出す
  const hasChannel = !!(status && status.channelId);
  channelRowEl.hidden = !hasChannel;
  channelNameEl.hidden = !hasChannel;
  if (hasChannel) {
    channelNameEl.textContent = status.channelName || status.channelId;
    chrome.storage.sync.get(DEFAULTS, (items) => {
      const list = Array.isArray(items.excludedChannels) ? items.excludedChannels : [];
      excludeChannelEl.checked = list.some((c) => c && c.id === status.channelId);
    });
  }
}

function loadStatus() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || tab.id == null) {
      renderStatus(null);
      return;
    }
    currentTabId = tab.id;
    const key = "status:" + tab.id;
    chrome.storage.session.get(key, (items) => {
      renderStatus(items[key] || null);
    });
  });
}

function load() {
  chrome.storage.sync.get(DEFAULTS, (items) => {
    enabledEl.checked = !!items.enabled;
    populateLanguages(items.targetLang);
  });
  loadStatus();
}

function saveEnabled() {
  chrome.storage.sync.set({ enabled: enabledEl.checked });
}

function saveTargetLang() {
  chrome.storage.sync.set({ targetLang: targetLangEl.value });
}

function saveExcludeChannel() {
  if (!currentStatus || !currentStatus.channelId) return;
  const channelId = currentStatus.channelId;
  const channelName = currentStatus.channelName || channelId;
  chrome.storage.sync.get(DEFAULTS, (items) => {
    const list = (Array.isArray(items.excludedChannels) ? items.excludedChannels : []).filter(
      (c) => c && c.id !== channelId
    );
    if (excludeChannelEl.checked) {
      list.push({ id: channelId, name: channelName });
    }
    chrome.storage.sync.set({ excludedChannels: list });
  });
}

enabledEl.addEventListener("change", saveEnabled);
targetLangEl.addEventListener("change", saveTargetLang);
excludeChannelEl.addEventListener("change", saveExcludeChannel);
openOptionsEl.addEventListener("click", () => chrome.runtime.openOptionsPage());

// ポップアップを開いたまま状態が更新された場合（除外切替の反映など）に追従する
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "session" || currentTabId == null) return;
  const change = changes["status:" + currentTabId];
  if (change) {
    renderStatus(change.newValue || null);
  }
});

load();
