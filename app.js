"use strict";
/* 駅名標を愛する会 - 静的サイト本体
   データは data/index.txt（目次）と data/routes/*.txt（路線）を読むだけ。
   駅・路線の追加はテキストファイルの編集のみで完結する。
   達成率ページは任意の data/progress.txt も読む（無くても動く）。 */

window.__ekimeihyoStarted = true; // index.html の見張り用（app.js自体は読み込めた印）
const app = document.getElementById("app");
const topnav = document.getElementById("topnav");
const drill = document.getElementById("drilldown");
const startMenu = document.getElementById("startmenu");

let tree = [];           // 目次ツリー
let leaves = [];         // {name, file, path[]}
let routeCache = {};     // file -> parsed route or null
let drillStack = null;   // ドリルダウン中の階層パス（ノード配列）
let startStack = [];     // スタートメニューで辿っている階層パス（ノード配列）
let progressRows = null; // 達成率ページの計算済み行（並び替え用に保持）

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

/* スワイプ判定。横方向の動きが十分大きく、縦より優勢なときだけ切り替える。
   touch-action: pan-y（CSS）と組み合わせて、縦スクロールは邪魔しない。 */
function initSwipe(el, onPrev, onNext){
  if(!el) return;
  let startX = null, startY = null, pointerId = null;
  el.addEventListener("pointerdown", e => {
    if(e.pointerType === "mouse" && e.button !== 0) return;
    startX = e.clientX; startY = e.clientY; pointerId = e.pointerId;
  });
  el.addEventListener("pointerup", e => {
    if(startX === null || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    startX = startY = pointerId = null;
    if(Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if(dx < 0) onNext(); else onPrev();
  });
  el.addEventListener("pointercancel", () => { startX = startY = pointerId = null; });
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
  /* 達成率ページへの導線（目次には書かなくてよい固定項目） */
  const p = document.createElement("button");
  p.textContent = "達成率";
  p.dataset.name = "達成率";
  p.addEventListener("click", () => { closeDrill(); location.hash = "#/progress"; });
  topnav.appendChild(p);
  markActiveNav();
}
function closeDrill(){
  drillStack = null;
  drill.hidden = true;
  drill.innerHTML = "";
  markActiveNav();
}
function markActiveNav(){
  const current = drillStack ? drillStack[0].name
    : (location.hash.startsWith("#/progress") ? "達成率" : null);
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
            esc(child.name) +
            (isLeaf ? "" : `<span class="arrow">›</span>`) + `</button></li>`;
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

/* ---------- スタートメニュー（Windows 8.1風タイル） ----------
   上部バーの右端のボタンから全画面で開く。目次（data/index.txt）を
   読み込んでタイルを生成する。既存のドリルダウンとは独立に動く。 */
const TILE_COLORS = ["c1","c2","c3","c4","c5","c6"];
function startTileHtml(node, index, sub){
  const wide = node.name.length >= 9 || countLeaves(node) >= 12;
  return `<button class="start-tile ${TILE_COLORS[index % TILE_COLORS.length]}${wide ? " wide" : ""}" data-tile="${index}">` +
    `<span class="start-tile-name">${esc(node.name)}</span>` +
    (sub ? `<small>${esc(sub)}</small>` : "") + `</button>`;
}
function tileSub(node){
  if(node.file && !node.children.length) return node.file;
  const n = countLeaves(node);
  return n ? n + " 路線" : "";
}
function renderStartMenu(){
  const tileNodes = [];  // data-tile の番号 -> ノード（null は特別項目）
  let html = `<div class="start-head">
      <span class="start-title">スタート</span>
      <button class="start-close" id="start-close" aria-label="閉じる">✕</button>
    </div>`;
  if(!startStack.length){
    /* トップ: セクションごとにグループ分けしてタイルを並べる */
    html += `<div class="start-groups">`;
    html += `<section class="start-group"><h2>メニュー</h2><div class="start-tiles">`;
    html += `<button class="start-tile c2 wide" data-special="home"><span class="start-tile-name">ホーム</span></button>`;
    html += `<button class="start-tile c3 wide" data-special="progress"><span class="start-tile-name">達成率</span><small>路線ごとの収集状況</small></button>`;
    html += `</div></section>`;
    for(const section of tree){
      if(section.name === "ホーム") continue;
      const items = section.children.length ? section.children : [section];
      html += `<section class="start-group"><h2>${esc(section.name)}</h2><div class="start-tiles">`;
      for(const node of items){
        html += startTileHtml(node, tileNodes.length, tileSub(node));
        tileNodes.push({node, path: [section, node].filter((v,i,a) => a.indexOf(v) === i)});
      }
      html += `</div></section>`;
    }
    html += `</div>`;
  }else{
    /* ドリルダウン中: 親名を大きく出し、クリックで1階層戻る（既存メニューと同じ流儀） */
    const parent = startStack[startStack.length - 1];
    const crumbs = startStack.map(n => n.name).join("  ›  ");
    html += `<div class="start-crumbs">${esc(crumbs)}</div>
      <button class="start-parent" id="start-parent" title="1階層戻る"><span class="back">‹</span>${esc(parent.name)}</button>
      <div class="start-groups"><section class="start-group"><div class="start-tiles">`;
    if(parent.file){
      html += `<button class="start-tile c2 wide" data-special="route" data-file="${esc(parent.file)}">` +
        `<span class="start-tile-name">${esc(parent.name)}</span><small>路線ページへ</small></button>`;
    }
    for(const node of parent.children){
      html += startTileHtml(node, tileNodes.length, tileSub(node));
      tileNodes.push({node, path: startStack.concat(node)});
    }
    if(!parent.children.length && !parent.file) html += `<p class="start-empty">まだ登録がありません</p>`;
    html += `</div></section></div>`;
  }
  startMenu.innerHTML = html;
  startMenu.hidden = false;
  document.body.classList.add("start-open");

  document.getElementById("start-close").addEventListener("click", closeStartMenu);
  const parentBtn = document.getElementById("start-parent");
  if(parentBtn) parentBtn.addEventListener("click", () => {
    startStack.pop();
    renderStartMenu();
  });
  startMenu.querySelectorAll("[data-special]").forEach(btn => {
    btn.addEventListener("click", () => {
      closeStartMenu();
      closeDrill();
      if(btn.dataset.special === "home") location.hash = "#/";
      else if(btn.dataset.special === "progress") location.hash = "#/progress";
      else if(btn.dataset.special === "route") location.hash = "#/route/" + encodeURIComponent(btn.dataset.file);
    });
  });
  startMenu.querySelectorAll("[data-tile]").forEach(btn => {
    btn.addEventListener("click", () => {
      const entry = tileNodes[Number(btn.dataset.tile)];
      if(!entry) return;
      const {node, path} = entry;
      if(node.file && !node.children.length){
        closeStartMenu();
        closeDrill();
        location.hash = "#/route/" + encodeURIComponent(node.file);
      }else{
        startStack = path;
        renderStartMenu();
        startMenu.scrollTop = 0;
      }
    });
  });
}
function openStartMenu(){
  startStack = [];
  renderStartMenu();
}
function closeStartMenu(){
  startMenu.hidden = true;
  startMenu.innerHTML = "";
  startStack = [];
  document.body.classList.remove("start-open");
}
document.getElementById("start-open").addEventListener("click", openStartMenu);
startMenu.addEventListener("click", e => { if(e.target === startMenu) closeStartMenu(); });
document.addEventListener("keydown", e => {
  if(e.key === "Escape" && !startMenu.hidden) closeStartMenu();
});

/* ---------- ホーム ---------- */
function renderHome(){
  document.title = "駅名標を愛する会";
  const sections = tree.filter(n => n.name !== "ホーム");
  const colors = ["c1","c2","c3","c4","c5"];
  const tiles = sections.map((n,i) =>
    `<button class="tile ${colors[i%colors.length]}${i===0 ? " wide" : ""}" data-section="${esc(n.name)}">` +
    `<span>${esc(n.name)}<small>${countLeaves(n)} 路線</small></span></button>`).join("") +
    `<button class="tile c3" id="home-progress"><span>達成率<small>路線ごとの収集状況</small></span></button>`;
  app.innerHTML = `
    <h1 class="pivot-title">駅名標を愛する会</h1>
    <p class="notice">多くの画像を使用します。Wi-Fi環境での閲覧を強く推奨します。</p>
    <p class="lead">世界中すべての駅名標掲載を目標に、2025年から始まった写真掲載サイトです。
    駅名標のほか、バス停や駅の料金表なども収集しています。写真の提供も受け付けています（縦横比はそのまま表示されます）。</p>
    <p class="lead">現在 ${leaves.length} 路線を掲載中です。${leaves.length ? "" : "路線データはまだ登録されていません。"}</p>
    <div class="tiles">${tiles}</div>
    ${sections.length
      ? `<p class="lead">上のメニュー、右上のスタートボタン、またはタイルから各セクションへどうぞ。</p>`
      : `<p class="lead">目次（data/index.txt）から項目を読み取れませんでした。
         ファイルが空になっていないか、配置が data/index.txt になっているか確認してください。
         書き方の例はREADMEにあります。</p>`}`;
  app.querySelectorAll("[data-section]").forEach(b => {
    b.addEventListener("click", () => {
      const node = tree.find(n => n.name === b.dataset.section);
      if(node){ drillStack = [node]; renderDrill(); window.scrollTo({top:0}); }
    });
  });
  document.getElementById("home-progress").addEventListener("click", () => {
    location.hash = "#/progress";
  });
}
function countLeaves(node){
  let c = node.file ? 1 : 0;
  for(const ch of node.children) c += countLeaves(ch);
  return c;
}

/* ---------- 路線ページ ---------- */
function coverHeroHtml(route){
  const covers = route.covers || [];
  if(!covers.length) return "";
  const slides = covers.map((c, i) => {
    const caption = [
      c.spot ? `<span class="cover-spot">${esc(c.spot)}</span>` : "",
      c.place ? `<span class="cover-place">${esc(c.place)}</span>` : "",
      c.provider ? `<span class="cover-provider">提供: ${esc(c.provider)}</span>` : ""
    ].filter(Boolean).join("");
    return `<figure class="cover-slide${i === 0 ? " active" : ""}">
      <img src="${esc(EkimeihyoData.coverPhotoPath(c.file))}" alt="${esc(c.spot || route.title)}"
        onerror="this.outerHTML='<div class=placeholder>${esc(EkimeihyoData.coverPhotoPath(c.file))}<br>写真未配置</div>'">
      ${caption ? `<figcaption class="cover-caption">${caption}</figcaption>` : ""}
    </figure>`;
  }).join("");
  const controls = covers.length > 1
    ? `<div class="carousel-controls cover-controls">
         <button class="navbtn prev" aria-label="前の扉絵">‹</button>
         <span class="counter">1 / ${covers.length}</span>
         <button class="navbtn next" aria-label="次の扉絵">›</button>
       </div>` : "";
  return `<div class="cover-wrap">
    <div class="cover-hero" data-count="${covers.length}">
      ${slides}
      <h1 class="cover-title"><span>${esc(route.title)}</span></h1>
    </div>
    ${controls}
  </div>`;
}
function initCover(wrap){
  const hero = wrap.querySelector(".cover-hero");
  const slides = [...wrap.querySelectorAll(".cover-slide")];
  if(slides.length <= 1) return;
  const counter = wrap.querySelector(".counter");
  let idx = 0;
  function show(n){
    idx = (n + slides.length) % slides.length;
    slides.forEach((s,i) => s.classList.toggle("active", i === idx));
    if(counter) counter.textContent = (idx+1) + " / " + slides.length;
  }
  wrap.querySelector(".prev").addEventListener("click", () => show(idx-1));
  wrap.querySelector(".next").addEventListener("click", () => show(idx+1));
  initSwipe(hero, () => show(idx-1), () => show(idx+1));
  show(0);
}
function progressBarHtml(collected, total, percent){
  const width = percent === null ? 0 : Math.min(100, Math.max(0, percent));
  const cls = percent === null ? "none" : percent >= 100 ? "done" : percent >= 50 ? "half" : percent > 0 ? "some" : "zero";
  return `<span class="progress-bar ${cls}"><i style="width:${width}%"></i></span>`;
}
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
  const prog = EkimeihyoData.routeProgress(route);
  const progHtml = prog.total !== null
    ? `<div class="route-progress">${progressBarHtml(prog.collected, prog.total, prog.percent)}
         <span>収集 ${prog.collected} / ${prog.total} 駅（${prog.percent}%）</span>
         <a href="#/progress">達成率一覧</a></div>`
    : "";
  app.innerHTML = `
    ${route.covers && route.covers.length
      ? coverHeroHtml(route)
      : `<h1 class="pivot-title">${esc(route.title)}</h1>`}
    ${route.description ? `<p class="lead">${esc(route.description).replace(/\n/g,"<br>")}</p>` : ""}
    ${progHtml}
    <nav class="toc"><h2>駅名目次</h2><ol>${toc}</ol></nav>
    ${stations}`;
  app.querySelectorAll(".carousel").forEach(initCarousel);
  app.querySelectorAll(".cover-wrap").forEach(initCover);
}
function stationHtml(st, i){
  const photos = st.photos.length ? st.photos : [{file: "", photographer: ""}];
  /* 撮影者は写真ごとに切り替わる（写真ごとの指定 → 駅共通 → 非表示） */
  const credits = photos.map(p => EkimeihyoData.photoPhotographer(st, p));
  const slides = photos.map(p => p.file
    ? `<img src="photos/${esc(p.file)}" alt="${esc(st.name)}駅の駅名標" loading="lazy" draggable="false"
         onerror="this.outerHTML='<div class=placeholder>${esc(p.file)}<br>写真未配置</div>'">`
    : `<div class="placeholder">写真未配置</div>`).join("");
  /* 切替ボタンと枚数表示は画像に重ねず、画像の真下に置く */
  const controls = photos.length > 1
    ? `<div class="carousel-controls">
         <button class="navbtn prev" aria-label="前の写真">‹</button>
         <span class="counter">1 / ${photos.length}</span>
         <button class="navbtn next" aria-label="次の写真">›</button>
       </div>` : "";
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
      <div class="carousel" data-count="${photos.length}">${slides}</div>
      ${controls}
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
  const wrap = el.parentElement;
  /* 撮影者クレジットと切替コントロールはカルーセルの下にある */
  const creditEl = wrap ? wrap.querySelector(".photographer") : null;
  const controls = wrap ? wrap.querySelector(".carousel-controls") : null;
  let credits = [];
  if(creditEl){
    try{ credits = JSON.parse(creditEl.dataset.credits || "[]"); }catch(e){ credits = []; }
  }
  if(slides.length <= 1) return;
  let idx = 0;
  const counter = controls ? controls.querySelector(".counter") : null;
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
  if(controls){
    controls.querySelector(".prev").addEventListener("click", () => show(idx-1));
    controls.querySelector(".next").addEventListener("click", () => show(idx+1));
  }
  initSwipe(el, () => show(idx-1), () => show(idx+1));
  show(0);
}

/* ---------- 達成率ページ ----------
   目次の全路線について、路線ファイルの total: / collected:（任意）と
   写真のある駅数の自動集計、任意の data/progress.txt を合わせて表示する。
   ファイル未作成・総数未入力の路線も一覧に出す（達成率は「未設定」）。 */
async function loadProgressOverrides(){
  try{
    const res = await fetch("data/progress.txt", {cache: "no-cache"});
    if(!res.ok) return {};
    return EkimeihyoData.parseProgress(await res.text());
  }catch(e){
    return {};
  }
}
async function renderProgress(){
  document.title = "達成率 | 駅名標を愛する会";
  markActiveNav();
  app.innerHTML = `
    <h1 class="pivot-title">達成率</h1>
    <p class="lead" id="progress-loading">路線データを読み込んでいます…（0 / ${leaves.length}）</p>`;
  const overrides = await loadProgressOverrides();
  const rows = new Array(leaves.length);
  let done = 0;
  const CONCURRENCY = 8;
  async function worker(start){
    for(let i = start; i < leaves.length; i += CONCURRENCY){
      const leaf = leaves[i];
      const route = await loadRoute(leaf.file);
      const base = route
        ? EkimeihyoData.routeProgress(route)
        : {collected: 0, total: null, percent: null, auto: 0, manual: false};
      const ov = overrides[leaf.file];
      const collected = ov && ov.collected !== null ? ov.collected : base.collected;
      const total = ov && ov.total !== null ? ov.total : base.total;
      const percent = total !== null && total > 0
        ? Math.round(collected / total * 1000) / 10 : null;
      rows[i] = {leaf, routeExists: !!route, collected, total, percent, order: i};
      done++;
      const loading = document.getElementById("progress-loading");
      if(loading) loading.textContent = `路線データを読み込んでいます…（${done} / ${leaves.length}）`;
    }
  }
  await Promise.all(Array.from({length: Math.min(CONCURRENCY, leaves.length)}, (_, i) => worker(i)));
  /* ページを離れていたら描画しない */
  if(!location.hash.startsWith("#/progress")) return;
  progressRows = rows;

  const known = rows.filter(r => r.total !== null);
  const sumCollected = known.reduce((a, r) => a + r.collected, 0);
  const sumTotal = known.reduce((a, r) => a + r.total, 0);
  const overall = sumTotal > 0 ? Math.round(sumCollected / sumTotal * 1000) / 10 : null;
  const completed = rows.filter(r => r.percent !== null && r.percent >= 100).length;

  app.innerHTML = `
    <h1 class="pivot-title">達成率</h1>
    <p class="lead">全 ${rows.length} 路線中、駅総数が入力済みなのは ${known.length} 路線。
    ${overall !== null ? `入力済み分では ${sumCollected} / ${sumTotal} 駅（${overall}%）収集済み、100%達成は ${completed} 路線です。` : "路線ファイルに total: を書くか data/progress.txt を置くと、ここに達成率が出ます。"}</p>
    <div class="progress-tools">
      <label>並び替え
        <select id="progress-sort">
          <option value="index">目次順</option>
          <option value="rate-desc">達成率が高い順</option>
          <option value="rate-asc">達成率が低い順</option>
          <option value="collected-desc">収集数が多い順</option>
          <option value="name">路線名順</option>
        </select>
      </label>
    </div>
    <div id="progress-list"></div>
    <p class="lead progress-note">収集済みは、路線ファイルの collected: か data/progress.txt に数値があればそれを、
    無ければ写真のある駅の数を自動で数えています。駅総数は路線ファイルの total: か
    data/progress.txt で入力します（書き方はREADME参照）。</p>`;
  const sortSel = document.getElementById("progress-sort");
  sortSel.addEventListener("change", () => renderProgressList(sortSel.value));
  renderProgressList("index");
}
function renderProgressList(sortMode){
  const list = document.getElementById("progress-list");
  if(!list || !progressRows) return;
  const rows = progressRows.slice();
  const rate = r => r.percent === null ? -1 : r.percent;
  if(sortMode === "rate-desc") rows.sort((a,b) => rate(b) - rate(a) || a.order - b.order);
  else if(sortMode === "rate-asc") rows.sort((a,b) => rate(a) - rate(b) || a.order - b.order);
  else if(sortMode === "collected-desc") rows.sort((a,b) => b.collected - a.collected || a.order - b.order);
  else if(sortMode === "name") rows.sort((a,b) => a.leaf.name.localeCompare(b.leaf.name, "ja"));
  list.innerHTML = rows.map(r => `
    <div class="progress-row">
      <div class="progress-head">
        <a class="progress-name" href="#/route/${encodeURIComponent(r.leaf.file)}">${esc(r.leaf.name)}</a>
        <span class="progress-path">${esc(r.leaf.path.slice(0, -1).join(" › "))}${r.routeExists ? "" : "（ファイル未作成）"}</span>
        <span class="progress-num">${r.percent === null
          ? `${r.collected} 駅収集 ／ 総数未設定`
          : `${r.collected} / ${r.total} 駅　${r.percent}%`}</span>
      </div>
      ${progressBarHtml(r.collected, r.total, r.percent)}
    </div>`).join("") || `<p class="lead">目次に路線がまだ登録されていません。</p>`;
}

/* ---------- ルーティング ---------- */
async function route(){
  const hash = location.hash || "#/";
  closeDrill();
  if(hash === "#/" || hash === "#"){
    renderHome();
  }else if(hash.startsWith("#/progress")){
    await renderProgress();
    window.scrollTo({top:0});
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
  markActiveNav();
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
