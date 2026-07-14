// i18n.js
// options.html / popup.html 共通の簡易i18nヘルパー。
// data-i18n="key" を持つ要素のtextContentを、data-i18n-attr指定があれば
// その属性値を、chrome.i18n.getMessage(key)で置き換える。

(() => {
  function applyI18n(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      const message = chrome.i18n.getMessage(key);
      if (!message) return;
      const attr = el.getAttribute("data-i18n-attr");
      if (attr) {
        el.setAttribute(attr, message);
      } else {
        el.textContent = message;
      }
    });
    const titleKey = document.documentElement.getAttribute("data-i18n-title");
    if (titleKey) {
      const message = chrome.i18n.getMessage(titleKey);
      if (message) document.title = message;
    }
  }

  document.addEventListener("DOMContentLoaded", () => applyI18n());
})();
