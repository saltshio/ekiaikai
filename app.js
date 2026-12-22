"use strict";
/* 駅名標を愛する会 - 静的サイト本体
   データは data/index.txt（目次）と data/routes/*.txt（路線）を読むだけ。
   駅・路線の追加はテキストファイルの編集のみで完結する。 */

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

/* ---------- 目次パース ---------- */
function parseIndex(text){
  const roots = [];
  const stack = [{indent:-1, children:roots}];
  for(const raw of text.split(/\r?\n/)){
    if(!raw.trim() || raw.trim().startsWith("!")) continue;
    const indent = raw.match(/^ */)[0].length;
    let body = raw.trim();
    let file = null;
    const m = body.match(/^(.*?)\s*\|\s*([A-Za-z0-9._-]+)\s*$/);
    if(m){ body = m[1].trim(); file = m[2]; }
    const node = {name:body, file, children:[]};
    while(stack.length && stack[stack.length-1].indent >= indent) stack.pop();
    stack[stack.length-1].children.push(node);
    stack.push({indent, children:node.children, node});
  }
  return roots;
}
function collectLeaves(nodes, path){
  for(const n of nodes){
    const p = path.concat(n.name);
    if(n.file) leaves.push({name:n.name, file:n.file, path:p});
    collectLeaves(n.children, p);
  }
}
function findLeafByName(name){
  return leaves.find(l => l.name === name) || null;
}

/* ---------- 路線ファイルパース ---------- */
function parseRoute(text){
  const route = {title:"", description:"", stations:[]};
  let cur = null;
  const descLines = [];
  for(const raw of text.split(/\r?\n/)){
    const line = raw.replace(/\s+$/,"");
    if(line.startsWith("## ")){
      cur = {name:line.slice(3).trim(), photos:[], photographer:"", number:"", transfers:[], commentLines:[]};
      route.stations.push(cur);
    }else if(line.startsWith("# ")){
      route.title = line.slice(2).trim();
    }else if(cur && line.startsWith("- ")){
      const m = line.slice(2).match(/^([^:：]+)[:：]\s*(.*)$/);
      if(m){
        const key = m[1].trim(), val = m[2].trim();
        if(key === "写真") cur.photos = val.split(",").map(s=>s.trim()).filter(Boolean);
        else if(key === "撮影者") cur.photographer = val;
        else if(key === "駅番号") cur.number = val;
        else if(key === "乗り換え") cur.transfers = val.split(",").map(s=>s.trim()).filter(Boolean);
        else cur.commentLines.push(line);
      }else cur.commentLines.push(line);
    }else if(cur){
      cur.commentLines.push(line);
    }else if(line.trim()){
      descLines.push(line.trim());
    }
  }
  route.description = descLines.join("\n");
  for(const st of route.stations){
    st.comment = st.commentLines.join("\n").trim();
    delete st.commentLines;
  }
  return route;
}
async function loadRoute(file){
  if(file in routeCache) return routeCache[file];
  try{
    const res = await fetch("data/routes/" + encodeURIComponent(file) + ".txt");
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
    駅名標のほか、バス停や駅の料金表なども収集しています。写真の提供も受け付けています（4:3比率を強く推奨）。</p>
    <div class="tiles">${tiles}</div>
    <p class="lead">上のメニュー、またはタイルから各セクションへどうぞ。駅名・路線名の検索も使えます。</p>`;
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
  const photos = st.photos.length ? st.photos : [""];
  const slides = photos.map(p => p
    ? `<img src="photos/${esc(p)}" alt="${esc(st.name)}駅の駅名標" loading="lazy"
         onerror="this.outerHTML='<div class=placeholder>${esc(p)}<br>写真未配置</div>'">`
    : `<div class="placeholder">写真未配置</div>`).join("");
  const nav = photos.length > 1
    ? `<button class="navbtn prev" aria-label="前の写真">‹</button>
       <button class="navbtn next" aria-label="次の写真">›</button>
       <span class="counter">1 / ${photos.length}</span>` : "";
  const transfers = st.transfers.map(t => {
    const leaf = findLeafByName(t);
    return leaf
      ? `<a href="#/route/${encodeURIComponent(leaf.file)}">${esc(t)}</a>`
      : esc(t);
  }).join("、");
  return `
  <section class="station" id="station-${i}">
    <div>
      <div class="carousel" data-count="${photos.length}">${slides}${nav}</div>
      ${st.photographer ? `<p class="photographer">撮影: ${esc(st.photographer)}</p>` : ""}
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
  if(slides.length <= 1) return;
  let idx = 0;
  const counter = el.querySelector(".counter");
  function show(n){
    idx = (n + slides.length) % slides.length;
    slides.forEach((s,i) => s.style.display = i === idx ? "" : "none");
    if(counter) counter.textContent = (idx+1) + " / " + slides.length;
  }
  el.querySelector(".prev").addEventListener("click", () => show(idx-1));
  el.querySelector(".next").addEventListener("click", () => show(idx+1));
  show(0);
}

/* ---------- 検索 ---------- */
async function renderSearch(q){
  document.title = "検索: " + q + " | 駅名標を愛する会";
  app.innerHTML = `<h1 class="pivot-title">検索</h1><p class="lead">「${esc(q)}」を検索中…</p>`;
  const results = [];
  for(const leaf of leaves){
    if(leaf.name.includes(q)){
      results.push({label:leaf.name, where:leaf.path.slice(0,-1).join(" › "), file:leaf.file, anchor:null});
    }
  }
  await Promise.all(leaves.map(l => loadRoute(l.file)));
  for(const leaf of leaves){
    const route = routeCache[leaf.file];
    if(!route) continue;
    route.stations.forEach((st,i) => {
      if(st.name.includes(q)){
        results.push({label:st.name + "駅", where:leaf.name, file:leaf.file, anchor:i});
      }
    });
  }
  const items = results.map(r =>
    `<li><a href="#/route/${encodeURIComponent(r.file)}${r.anchor !== null ? "?station=" + r.anchor : ""}">${esc(r.label)}</a>` +
    `<span class="where">${esc(r.where)}</span></li>`).join("");
  app.innerHTML = `
    <h1 class="pivot-title">検索</h1>
    <p class="lead">「${esc(q)}」の検索結果: ${results.length}件</p>
    <ul class="results">${items || "<li>見つかりませんでした。</li>"}</ul>`;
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
  }else if(hash.startsWith("#/search/")){
    await renderSearch(decodeURIComponent(hash.slice("#/search/".length)));
    window.scrollTo({top:0});
  }else{
    renderHome();
  }
}
document.getElementById("searchform").addEventListener("submit", e => {
  e.preventDefault();
  const q = document.getElementById("searchinput").value.trim();
  if(q) location.hash = "#/search/" + encodeURIComponent(q);
});
window.addEventListener("hashchange", route);

/* ---------- 起動 ---------- */
(async function init(){
  try{
    const res = await fetch("data/index.txt");
    tree = parseIndex(await res.text());
  }catch(e){
    app.innerHTML = `<h1 class="pivot-title">駅名標を愛する会</h1>
      <p class="lead">data/index.txt を読み込めませんでした。ローカルで開く場合は簡易サーバー経由で表示してください（README参照）。</p>`;
    return;
  }
  collectLeaves(tree, []);
  renderTopnav();
  route();
})();
