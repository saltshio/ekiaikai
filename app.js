"use strict";
/* 駅名標を愛する会 - 静的サイト本体
   データは data/index.txt（目次）と data/routes/*.txt（路線）を読むだけ。
   駅・路線の追加はテキストファイルの編集のみで完結する。 */

window.__ekimeihyoStarted = true; // index.html の見張り用（app.js自体は読み込めた印）
const app = document.getElementById("app");
const topnav = document.getElementById("topnav");
const drill = document.getElementById("drilldown");

let tree = [];           // 目次ツリー
let leaves = [];         // {name, file, path[]}
let routeCache = {};     // file -> parsed route or null
let drillStack = null;   // ドリルダウン中の階層パス（ノード配列）

function esc(s){
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

/* 目次・路線ファイルの読み方は parser.js（EkimeihyoData）にまとめている。
   parser.js が無い／古いとここで例外になって真っ白になるため、先に確認して案内を出す。 */
if (typeof EkimeihyoData === "undefined" || !EkimeihyoData.parseIndex || !EkimeihyoData.parseRoute) {
  app.innerHTML = `<h1 class="pivot-title">駅名標を愛する会</h1>
    <p class="lead">データ読み取り用ファイル（parser.js）を読み込めませんでした。</p>
    <p class="lead">index.html と同じ場所に parser.js があるか確認してください。
    zipを展開した中身を、フォルダで包まずにそのまま置くのが正しい配置です。
    ファイルを差し替えた直後の場合は、再読み込み（Ctrl+F5）も試してください。</p>`;
  throw new Error("parser.js (EkimeihyoData) is not loaded");
}
const parseIndex = EkimeihyoData.parseIndex;
const parseRoute = EkimeihyoData.parseRoute;
/* 乗り換えはデータベース名（ファイル名）でも路線名でも指定できる。
   解決は parser.js の resolveTransfer にまとめている。 */

async function loadRoute(file){
  if(file in routeCache) return routeCache[file];
  try{
    const res = await fetch("data/routes/" + encodeURIComponent(file) + ".txt", {cache: "no-cache"});
    if(!res.ok) throw new Error(res.status);
    routeCache[file] = parseRoute(await res.text());
  }catch(e){
    routeCache[file] = null;
  }
  return routeCache[file];
}

/* ---------- 上部ナビとドリルダウン ---------- */
function renderTopnav(){
  topnav.innerHTML = "";
  for(const node of tree){
    const b = document.createElement("button");
    b.textContent = node.name;
    b.dataset.name = node.name;
    b.addEventListener("click", () => {
      if(node.name === "ホーム"){ closeDrill(); location.hash = "#/"; return; }
      if(drillStack && drillStack[0] === node){ closeDrill(); return; }
      drillStack = [node];
      renderDrill();
    });
    topnav.appendChild(b);
  }
}
function closeDrill(){
  drillStack = null;
  drill.hidden = true;
  drill.innerHTML = "";
  markActiveNav();
}
function markActiveNav(){
  const current = drillStack ? drillStack[0].name : null;
  for(const b of topnav.children) b.classList.toggle("active", b.dataset.name === current);
}
function renderDrill(){
  if(!drillStack){ closeDrill(); return; }
  markActiveNav();
  const parent = drillStack[drillStack.length-1];
  const crumbs = drillStack.map(n=>n.name).join("  ›  ");
  let html = `<div class="crumbs">${esc(crumbs)}</div>`;
  html += `<button class="parent" id="drill-parent" title="1階層戻る">` +
          (drillStack.length > 1 ? `<span class="back">‹</span>` : "") +
          esc(parent.name) + `</button><ul>`;
  for(const child of parent.children){
    const isLeaf = !!child.file;
    html += `<li><button class="item${isLeaf ? " leaf" : ""}" data-name="${esc(child.name)}">` +
            esc(child.name) + (isLeaf ? "" : `<span class="arrow">›</span>`) + `</button></li>`;
  }
  if(!parent.children.length) html += `<li class="empty">まだ登録がありません</li>`;
  html += "</ul>";
  drill.innerHTML = html;
  drill.hidden = false;
  document.getElementById("drill-parent").addEventListener("click", () => {
    if(drillStack.length > 1){ drillStack.pop(); renderDrill(); }
    else closeDrill();
  });
  drill.querySelectorAll(".item").forEach(btn => {
    btn.addEventListener("click", () => {
      const child = parent.children.find(c => c.name === btn.dataset.name);
      if(!child) return;
      if(child.file){
        closeDrill();
        location.hash = "#/route/" + encodeURIComponent(child.file);
      }else{
        drillStack.push(child);
        renderDrill();
      }
    });
  });
}

/* ---------- ホーム ---------- */
function renderHome(){
  document.title = "駅名標を愛する会";
  const sections = tree.filter(n => n.name !== "ホーム");
  const colors = ["c1","c2","c3","c4","c5"];
  const tiles = sections.map((n,i) =>
    `<button class="tile ${colors[i%colors.length]}${i===0 ? " wide" : ""}" data-section="${esc(n.name)}">` +
    `<span>${esc(n.name)}<small>${countLeaves(n)} 路線</small></span></button>`).join("");
  app.innerHTML = `
    <h1 class="pivot-title">駅名標を愛する会</h1>
    <p class="notice">多くの画像を使用します。Wi-Fi環境での閲覧を強く推奨します。</p>
    <p class="lead">世界中すべての駅名標掲載を目標に、2025年から始まった写真掲載サイトです。
    駅名標のほか、バス停や駅の料金表なども収集しています。写真の提供も受け付けています（縦横比はそのまま表示されます）。</p>
    <p class="lead">現在 ${leaves.length} 路線を掲載中です。${leaves.length ? "" : "路線データはまだ登録されていません。"}</p>
    <div class="tiles">${tiles}</div>
    ${sections.length
      ? `<p class="lead">上のメニュー、またはタイルから各セクションへどうぞ。</p>`
      : `<p class="lead">目次（data/index.txt）から項目を読み取れませんでした。
         ファイルが空になっていないか、配置が data/index.txt になっているか確認してください。
         書き方の例はREADMEにあります。</p>`}`;
  app.querySelectorAll("[data-section]").forEach(b => {
    b.addEventListener("click", () => {
      const node = tree.find(n => n.name === b.dataset.section);
      if(node){ drillStack = [node]; renderDrill(); window.scrollTo({top:0}); }
    });
  });
}
function countLeaves(node){
  let c = node.file ? 1 : 0;
  for(const ch of node.children) c += countLeaves(ch);
  return c;
}

/* ---------- 路線ページ ---------- */
async function renderRoute(file){
  const leaf = leaves.find(l => l.file === file);
  const route = await loadRoute(file);
  if(!route){
    document.title = (leaf ? leaf.name : file) + " | 駅名標を愛する会";
    app.innerHTML = `
      <h1 class="pivot-title">${esc(leaf ? leaf.name : file)}</h1>
      <p class="lead">この路線のデータファイル（data/routes/${esc(file)}.txt）はまだありません。
      ファイルを作成すると、ここに駅名標が並びます。</p>`;
    return;
  }
  document.title = route.title + " | 駅名標を愛する会";
  const toc = route.stations.map((st,i) =>
    `<li><a href="#station-${i}">${esc(st.name)}</a></li>`).join("");
  const stations = route.stations.map((st,i) => stationHtml(st,i)).join("");
  app.innerHTML = `
    <h1 class="pivot-title">${esc(route.title)}</h1>
    ${route.description ? `<p class="lead">${esc(route.description).replace(/\n/g,"<br>")}</p>` : ""}
    <nav class="toc"><h2>駅名目次</h2><ol>${toc}</ol></nav>
    ${stations}`;
  app.querySelectorAll(".carousel").forEach(initCarousel);
}
function stationHtml(st, i){
  const photos = st.photos.length ? st.photos : [{file: "", photographer: ""}];
  /* 撮影者は写真ごとに切り替わる（写真ごとの指定 → 駅共通 → 非表示） */
  const credits = photos.map(p => EkimeihyoData.photoPhotographer(st, p));
  const slides = photos.map(p => p.file
    ? `<img src="photos/${esc(p.file)}" alt="${esc(st.name)}駅の駅名標" loading="lazy"
         onerror="this.outerHTML='<div class=placeholder>${esc(p.file)}<br>写真未配置</div>'">`
    : `<div class="placeholder">写真未配置</div>`).join("");
  const nav = photos.length > 1
    ? `<button class="navbtn prev" aria-label="前の写真">‹</button>
       <button class="navbtn next" aria-label="次の写真">›</button>
       <span class="counter">1 / ${photos.length}</span>` : "";
  const creditHtml = credits.some(Boolean)
    ? `<p class="photographer" data-credits="${esc(JSON.stringify(credits))}"${credits[0] ? "" : " hidden"}>撮影: ${esc(credits[0])}</p>`
    : "";
  const transfers = st.transfers.map(t => {
    const r = EkimeihyoData.resolveTransfer(t, leaves);
    return r.file
      ? `<a href="#/route/${encodeURIComponent(r.file)}">${esc(r.display)}</a>`
      : `<span class="transfer-unregistered" title="目次に未登録の路線です">${esc(r.display)}</span>`;
  }).join("、");
  return `
  <section class="station" id="station-${i}">
    <div>
      <div class="carousel" data-count="${photos.length}">${slides}${nav}</div>
      ${creditHtml}
    </div>
    <div>
      <h3>${esc(st.name)}</h3>
      <p class="comment">${esc(st.comment)}</p>
    </div>
    <dl class="meta">
      ${st.number ? `<dt>駅番号</dt><dd>${esc(st.number)}</dd>` : ""}
      ${transfers ? `<dt>乗り換え</dt><dd>${transfers}</dd>` : ""}
    </dl>
  </section>`;
}
function initCarousel(el){
  const slides = [...el.children].filter(c => c.tagName === "IMG" || c.classList.contains("placeholder"));
  /* 写真ごとの撮影者クレジット（カルーセルの直後にある要素） */
  const creditEl = el.parentElement ? el.parentElement.querySelector(".photographer") : null;
  let credits = [];
  if(creditEl){
    try{ credits = JSON.parse(creditEl.dataset.credits || "[]"); }catch(e){ credits = []; }
  }
  if(slides.length <= 1) return;
  let idx = 0;
  const counter = el.querySelector(".counter");
  function show(n){
    idx = (n + slides.length) % slides.length;
    slides.forEach((s,i) => s.style.display = i === idx ? "" : "none");
    if(counter) counter.textContent = (idx+1) + " / " + slides.length;
    if(creditEl){
      const credit = credits[idx] || "";
      creditEl.hidden = !credit;
      creditEl.textContent = credit ? "撮影: " + credit : "";
    }
  }
  el.querySelector(".prev").addEventListener("click", () => show(idx-1));
  el.querySelector(".next").addEventListener("click", () => show(idx+1));
  show(0);
}

/* ---------- ルーティング ---------- */
async function route(){
  const hash = location.hash || "#/";
  closeDrill();
  if(hash === "#/" || hash === "#"){
    renderHome();
  }else if(hash.startsWith("#/route/")){
    const rest = hash.slice("#/route/".length);
    const [filePart, query] = rest.split("?");
    await renderRoute(decodeURIComponent(filePart));
    const m = (query || "").match(/station=(\d+)/);
    if(m){
      const el = document.getElementById("station-" + m[1]);
      if(el) el.scrollIntoView();
    }else window.scrollTo({top:0});
  }else{
    renderHome();
  }
}
window.addEventListener("hashchange", () => {
  route().catch(showFatal);
});
function showFatal(e){
  app.innerHTML = `<h1 class="pivot-title">駅名標を愛する会</h1>
    <p class="lead">表示中にエラーが起きました。再読み込みしても直らない場合は、
    ファイル配置（index.html と同じ場所に app.js / parser.js / style.css、
    data/index.txt、data/routes/、photos/ があるか）を確認してください。</p>
    <p class="lead">エラー内容: ${esc(e && e.message ? e.message : String(e))}</p>`;
}

/* ---------- 起動 ---------- */
(async function init(){
  try{
    const res = await fetch("data/index.txt", {cache: "no-cache"});
    if(!res.ok) throw new Error(res.status);
    tree = parseIndex(await res.text());
  }catch(e){
    app.innerHTML = `<h1 class="pivot-title">駅名標を愛する会</h1>
      <p class="lead">目次ファイル（data/index.txt）を読み込めませんでした。</p>
      <p class="lead">確認してほしいこと:
      (1) index.html と同じ場所に data フォルダがあり、その中に index.txt があるか
      (2) ファイル名が index.txt になっているか（index.txt.txt になっていないか）
      (3) ローカルで開いている場合は、ファイル直接オープンではなく簡易サーバー経由か（README参照）</p>
      <p class="lead">エラー内容: ${esc(e && e.message ? e.message : String(e))}</p>`;
    return;
  }
  try{
    leaves = EkimeihyoData.collectLeaves(tree);
    renderTopnav();
    await route();
  }catch(e){
    showFatal(e);
  }
})();
