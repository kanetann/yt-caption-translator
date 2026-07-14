// options.js
// 設定画面のロジック。chrome.storage.syncを直接読み書きする（分離ワールドで実行される）。

const DEFAULTS = {
  targetLang: chrome.i18n.getUILanguage().split("-")[0] || "ja",
  resetStyle: true,
  forceOn: true,
  enabled: true,
  skipSameLanguage: true,
  excludedChannels: [],
};

const targetLangEl = document.getElementById("targetLang");
const forceOnEl = document.getElementById("forceOn");
const resetStyleEl = document.getElementById("resetStyle");
const skipSameLanguageEl = document.getElementById("skipSameLanguage");
const enabledEl = document.getElementById("enabled");
const excludedChannelsEl = document.getElementById("excludedChannels");
const statusEl = document.getElementById("status");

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
  // 一覧にない言語が保存されていた場合も選べるようにする
  if (!hasSelected && selected) {
    const opt = document.createElement("option");
    opt.value = selected;
    opt.textContent = selected;
    opt.selected = true;
    targetLangEl.appendChild(opt);
  }
}

// 除外中のチャンネル一覧を描画する（追加はポップアップから、ここでは削除のみ）
function renderExcludedChannels(list) {
  excludedChannelsEl.innerHTML = "";
  const channels = Array.isArray(list) ? list.filter((c) => c && c.id) : [];

  if (channels.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = chrome.i18n.getMessage("optionExcludedChannelsEmpty") || "（なし）";
    excludedChannelsEl.appendChild(li);
    return;
  }

  for (const channel of channels) {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = channel.name || channel.id;
    name.title = channel.name || channel.id;
    const removeBtn = document.createElement("button");
    removeBtn.textContent = chrome.i18n.getMessage("optionExcludedChannelRemove") || "削除";
    removeBtn.addEventListener("click", () => removeExcludedChannel(channel.id));
    li.appendChild(name);
    li.appendChild(removeBtn);
    excludedChannelsEl.appendChild(li);
  }
}

function removeExcludedChannel(channelId) {
  chrome.storage.sync.get(DEFAULTS, (items) => {
    const list = (Array.isArray(items.excludedChannels) ? items.excludedChannels : []).filter(
      (c) => c && c.id !== channelId
    );
    chrome.storage.sync.set({ excludedChannels: list }, () => {
      renderExcludedChannels(list);
      showSaved();
    });
  });
}

function showSaved() {
  const message = chrome.i18n.getMessage("optionsSaved");
  statusEl.textContent = message || "保存しました";
  setTimeout(() => {
    statusEl.textContent = "";
  }, 1200);
}

function save() {
  const config = {
    targetLang: targetLangEl.value,
    forceOn: forceOnEl.checked,
    resetStyle: resetStyleEl.checked,
    skipSameLanguage: skipSameLanguageEl.checked,
    enabled: enabledEl.checked,
  };
  chrome.storage.sync.set(config, showSaved);
}

function load() {
  chrome.storage.sync.get(DEFAULTS, (items) => {
    populateLanguages(items.targetLang);
    forceOnEl.checked = !!items.forceOn;
    resetStyleEl.checked = !!items.resetStyle;
    skipSameLanguageEl.checked = !!items.skipSameLanguage;
    enabledEl.checked = !!items.enabled;
    renderExcludedChannels(items.excludedChannels);
  });
}

targetLangEl.addEventListener("change", save);
forceOnEl.addEventListener("change", save);
resetStyleEl.addEventListener("change", save);
skipSameLanguageEl.addEventListener("change", save);
enabledEl.addEventListener("change", save);

// ポップアップ側で除外が追加/解除された場合に一覧へ反映する
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "sync" || !changes.excludedChannels) return;
  renderExcludedChannels(changes.excludedChannels.newValue);
});

load();
