"use strict";
/* 駅名標を愛する会 - Service Worker（PWA用）
 *
 * キャッシュ方針:
 * - アプリ本体（HTML/CSS/JS/アイコン/manifest）:
 *     事前にキャッシュしてオフラインでも開けるようにする。
 *     HTMLはネットワーク優先（新しいコードへの参照をすぐ拾う）、
 *     CSS/JS等はキャッシュ優先＋裏で更新（stale-while-revalidate）。
 * - データ（data/index.txt、data/routes/*.txt）:
 *     ネットワーク優先。pushした最新データを必ず取りに行く。
 *     オフライン時のみ、最後に取得した内容をキャッシュから出す。
 *     （app.js/editor.js の cache:"no-cache" 方針と矛盾させないため、
 *       データをキャッシュ優先にはしない）
 * - 写真（photos/ 配下）:
 *     キャッシュ優先だが、容量対策として最大60枚まで。
 *     超えた分は古いものから削除する。
 *
 * 更新の扱い:
 * - コードを更新したら下の VERSION を上げること。
 *   新しい sw.js が検出されると即座に有効化（skipWaiting）し、
 *   古いバージョンのキャッシュは activate 時に全て削除される。
 *   反映は次にページを開いたとき（PWAなら閉じて開き直したとき）。
 */

const VERSION = "20261223-1";
const APP_CACHE = "ekiaikai-app-" + VERSION;
const DATA_CACHE = "ekiaikai-data-" + VERSION;
const PHOTO_CACHE = "ekiaikai-photos-" + VERSION;
const PHOTO_CACHE_LIMIT = 60;

/* 事前キャッシュするアプリ本体。すべて相対パスなので
   GitHub Pages のサブパス配信（/ekiaikai/ 等）でも壊れない。
   CSS/JS は HTML が参照する ?v= 付きURLと素のURLの両方を入れる。 */
const APP_SHELL = [
  "./",
  "index.html",
  "editor.html",
  "style.css",
  "style.css?v=20261223-4",
  "editor.css",
  "editor.css?v=20261223-4",
  "app.js",
  "app.js?v=20261223-4",
  "editor.js",
  "editor.js?v=20261223-4",
  "parser.js",
  "parser.js?v=20261223-4",
  "pwa.js",
  "manifest.webmanifest",
  "favicon.png",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const keep = [APP_CACHE, DATA_CACHE, PHOTO_CACHE];
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((name) => !keep.includes(name))
             .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

/* 写真キャッシュの上限管理: 古いもの（keys の先頭）から削除 */
async function trimPhotoCache(cache) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - PHOTO_CACHE_LIMIT; i++) {
    await cache.delete(keys[i]);
  }
}

/* ネットワーク優先（データ・HTML用）。失敗したらキャッシュ、それも無ければ失敗を返す */
async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}

/* キャッシュ優先＋裏で更新（CSS/JS/アイコン用） */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch: true });
  const fetching = fetch(request).then((response) => {
    if (response && response.ok) {
      cache.put(request, response.clone());
    }
    return response;
  }).catch(() => null);
  return cached || fetching;
}

/* 写真: キャッシュ優先、上限付き */
async function photoCacheFirst(request) {
  const cache = await caches.open(PHOTO_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    await cache.put(request, response.clone());
    await trimPhotoCache(cache);
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  /* 同一オリジン以外（外部埋め込み等）は素通し */
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;

  /* データファイル: ネットワーク優先で最新を取りに行く */
  if (/\/data\/.*\.txt$/.test(path)) {
    event.respondWith(networkFirst(request, DATA_CACHE));
    return;
  }

  /* 写真: 上限付きキャッシュ優先 */
  if (path.includes("/photos/")) {
    event.respondWith(photoCacheFirst(request));
    return;
  }

  /* ページ遷移（HTML）: ネットワーク優先、オフライン時はキャッシュした本体 */
  if (request.mode === "navigate") {
    event.respondWith(
      networkFirst(request, APP_CACHE).catch(async () => {
        const cache = await caches.open(APP_CACHE);
        return (await cache.match("index.html")) ||
               (await cache.match("./"));
      })
    );
    return;
  }

  /* その他（CSS/JS/アイコン/manifest等）: キャッシュ優先＋裏で更新 */
  event.respondWith(staleWhileRevalidate(request, APP_CACHE));
});
