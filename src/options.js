// options.js
// 設定画面のロジック。chrome.storage.syncを直接読み書きする（分離ワールドで実行される）。

const DEFAULTS = {
  targetLang: chrome.i18n.getUILanguage().split("-")[0] || "ja",
  resetStyle: true,
  forceOn: true,
  enabled: true,
};

const targetLangEl = document.getElementById("targetLang");
const forceOnEl = document.getElementById("forceOn");
const resetStyleEl = document.getElementById("resetStyle");
const enabledEl = document.getElementById("enabled");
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

function showSaved() {
  statusEl.textContent = "保存しました";
  setTimeout(() => {
    statusEl.textContent = "";
  }, 1200);
}

function save() {
  const config = {
    targetLang: targetLangEl.value,
    forceOn: forceOnEl.checked,
    resetStyle: resetStyleEl.checked,
    enabled: enabledEl.checked,
  };
  chrome.storage.sync.set(config, showSaved);
}

function load() {
  chrome.storage.sync.get(DEFAULTS, (items) => {
    populateLanguages(items.targetLang);
    forceOnEl.checked = !!items.forceOn;
    resetStyleEl.checked = !!items.resetStyle;
    enabledEl.checked = !!items.enabled;
  });
}

targetLangEl.addEventListener("change", save);
forceOnEl.addEventListener("change", save);
resetStyleEl.addEventListener("change", save);
enabledEl.addEventListener("change", save);

load();
