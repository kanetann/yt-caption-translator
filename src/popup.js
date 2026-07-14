// popup.js
// ツールバーアイコンのポップアップ。有効/無効の切替と翻訳先言語のクイック変更のみを行う。

const DEFAULTS = {
  targetLang: chrome.i18n.getUILanguage().split("-")[0] || "ja",
  resetStyle: true,
  forceOn: true,
  enabled: true,
};

const enabledEl = document.getElementById("enabled");
const targetLangEl = document.getElementById("targetLang");
const openOptionsEl = document.getElementById("openOptions");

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

function load() {
  chrome.storage.sync.get(DEFAULTS, (items) => {
    enabledEl.checked = !!items.enabled;
    populateLanguages(items.targetLang);
  });
}

function saveEnabled() {
  chrome.storage.sync.set({ enabled: enabledEl.checked });
}

function saveTargetLang() {
  chrome.storage.sync.set({ targetLang: targetLangEl.value });
}

enabledEl.addEventListener("change", saveEnabled);
targetLangEl.addEventListener("change", saveTargetLang);
openOptionsEl.addEventListener("click", () => chrome.runtime.openOptionsPage());

load();
