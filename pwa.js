"use strict";
/* PWA: Service Worker の登録。
   index.html / editor.html の両方から読み込む。
   sw.js はこのファイルと同じ場所（サイト直下）に置く前提で、
   GitHub Pages のサブパス配信（/ekiaikai/ 等）でも相対パスで解決される。 */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("sw.js").then(function (reg) {
      /* 新しい sw.js が来たら、次回起動時に確実に切り替わるよう
         更新チェックを明示的に走らせる（古いコードを残さないため）。 */
      reg.update().catch(function () {});
    }).catch(function (err) {
      /* 登録に失敗してもサイト自体は通常通り使えるので、表示は止めない */
      console.warn("Service Worker の登録に失敗しました:", err);
    });
  });
}
