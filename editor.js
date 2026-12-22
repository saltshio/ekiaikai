"use strict";
/* 編集ページ: フォームで路線ファイル・目次ファイルを作る。
   保存は File System Access API が使えれば上書き、使えなければダウンロード。
   編集中の内容はブラウザに自動保存される（閉じても残る）。 */

if (typeof EkimeihyoData === "undefined") {
  document.body.insertAdjacentHTML("afterbegin",
    "<p style=\"padding:1rem\">データ読み取り用ファイル（parser.js）を読み込めませんでした。" +
    "editor.html と同じ場所に parser.js があるか確認してください。</p>");
  throw new Error("parser.js (EkimeihyoData) is not loaded");
}
const D = EkimeihyoData;
const $ = id => document.getElementById(id);
function esc(s){
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}

/* ---------- ファイルを開く・保存する ---------- */
let routeHandle = null;  // 上書き保存用のハンドル
let indexHandle = null;
const canFS = "showOpenFilePicker" in window;

async function openTextFile(){
  if(canFS){
    const [handle] = await window.showOpenFilePicker({
      types: [{description: "テキストファイル", accept: {"text/plain": [".txt"]}}]
    });
    const file = await handle.getFile();
    return {handle, name: file.name, text: await file.text()};
  }
  return new Promise(resolve => {
    const picker = $("file-picker");
    picker.onchange = async () => {
      const file = picker.files[0];
      picker.value = "";
      if(file) resolve({handle: null, name: file.name, text: await file.text()});
      else resolve(null);
    };
    picker.click();
  });
}

async function saveText(handle, filename, text){
  if(handle){
    const writable = await handle.createWritable();
    await writable.write(text);
    await writable.close();
    return "上書き保存しました";
  }
  if(canFS && window.showSaveFilePicker){
    const h = await window.showSaveFilePicker({
      suggestedName: filename,
      types: [{description: "テキストファイル", accept: {"text/plain": [".txt"]}}]
    });
    const writable = await h.createWritable();
    await writable.write(text);
    await writable.close();
    return {message: "保存しました", handle: h};
  }
  downloadText(filename, text);
  return "ダウンロードしました（data/routes/ など所定の場所に置いてください）";
}
function downloadText(filename, text){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], {type: "text/plain;charset=utf-8"}));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function flashStatus(id, msg){
  const el = $(id);
  el.textContent = msg;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.textContent = "", 6000);
}

/* ============================================================
   路線編集
   ============================================================ */
let route = {title: "", description: "", stations: []};
let routeFile = "";
let editorLeaves = [];  // 目次に登録済みの路線 [{name, file, path}]（乗り換え候補・プレビュー解決用）

function transferOptionsHtml(){
  return `<option value="">目次から選んで追加…</option>` + editorLeaves.map(l =>
    `<option value="${esc(l.file)}">${esc(l.path.join(" › "))}（${esc(l.file)}）</option>`).join("");
}
function refreshTransferPickers(){
  document.querySelectorAll(".transfer-select").forEach(sel => { sel.innerHTML = transferOptionsHtml(); });
}

function routeText(){ return D.serializeRoute(route); }

function renderRouteForm(){
  $("f-file").value = routeFile;
  $("f-title").value = route.title;
  $("f-description").value = route.description;
  const box = $("stations");
  box.innerHTML = "";
  route.stations.forEach((st, i) => box.appendChild(stationCard(st, i)));
  $("station-count").textContent = route.stations.length ? `（${route.stations.length}駅）` : "";
  renderRoutePreview();
}

function stationCard(st, i){
  const card = document.createElement("div");
  card.className = "station-card";
  card.innerHTML = `
    <div class="cardhead">
      <span class="num">${i + 1}</span>
      <button class="iconbtn" data-act="up" title="上へ">↑</button>
      <button class="iconbtn" data-act="down" title="下へ">↓</button>
      <button class="iconbtn" data-act="dup" title="複製">⧉</button>
      <button class="iconbtn danger" data-act="del" title="削除">✕</button>
    </div>
    <label class="field">駅名
      <input data-k="name" type="text" value="${esc(st.name)}" placeholder="例: 東京">
    </label>
    <div class="field">写真（1枚ごとにファイル名と撮影者）
      <div class="photo-list"></div>
      <div class="photo-actions">
        <button class="btn small" data-act="addphoto">＋ 写真を追加</button>
        <button class="btn small" data-act="pickphoto" title="写真ファイルを選んで名前を入れる">写真を選ぶ</button>
      </div>
      <small>撮影者は写真ごとに書けます。空欄の写真は下の「駅共通の撮影者」が付きます。それも空欄ならクレジットは表示されません</small>
    </div>
    <label class="field">駅共通の撮影者（任意・空欄でもOK）
      <input data-k="photographer" type="text" value="${esc(st.photographer)}" placeholder="写真ごとに撮影者が無いときに表示されます">
    </label>
    <label class="field">駅番号（空白区切り・複数可）
      <input data-k="number" type="text" value="${esc(st.number)}" placeholder="例: JT01 JO19">
    </label>
    <div class="transferrow">
      <label class="field">乗り換え（空白区切り・複数可）
        <input data-k="transfers" type="text" value="${esc(st.transfers.join(" "))}" placeholder="例: yamanote keihin-tohoku">
        <small>路線ファイル名（データベース名）で書くのが推奨。表示名は目次から自動で引かれます。路線名で書いてもOK（例: 山手線）。表示名の明示は yamanote=山手線</small>
      </label>
      <select class="transfer-select" title="目次に登録済みの路線から選ぶ">${transferOptionsHtml()}</select>
      <button class="btn small" data-act="addtransfer" title="選んだ路線をデータベース名で追加">追加</button>
    </div>
    <label class="field">コメント
      <textarea data-k="comment" rows="4">${esc(st.comment)}</textarea>
    </label>`;

  /* 写真1枚ごとの行（ファイル名＋撮影者、並べ替え・削除可） */
  const photoList = card.querySelector(".photo-list");
  if(!st.photos.length) st.photos.push({file: "", photographer: ""});
  st.photos.forEach((photo, pi) => {
    const row = document.createElement("div");
    row.className = "photo-row";
    row.innerHTML = `
      <input class="pfile" type="text" value="${esc(photo.file)}" placeholder="ファイル名 例: tokyo1.jpg" title="写真ファイル名">
      <input class="pcredit" type="text" value="${esc(photo.photographer)}" placeholder="撮影者（任意）" title="この写真の撮影者。空欄なら駅共通の撮影者">
      <button class="iconbtn" data-pact="up" title="上へ">↑</button>
      <button class="iconbtn" data-pact="down" title="下へ">↓</button>
      <button class="iconbtn danger" data-pact="del" title="この写真を削除">✕</button>`;
    row.querySelector(".pfile").addEventListener("input", e => {
      photo.file = e.target.value.trim();
      renderRoutePreview(); autosave();
    });
    row.querySelector(".pcredit").addEventListener("input", e => {
      photo.photographer = e.target.value;
      renderRoutePreview(); autosave();
    });
    row.querySelectorAll("[data-pact]").forEach(btn => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.pact;
        if(act === "up" && pi > 0) [st.photos[pi-1], st.photos[pi]] = [st.photos[pi], st.photos[pi-1]];
        if(act === "down" && pi < st.photos.length - 1) [st.photos[pi+1], st.photos[pi]] = [st.photos[pi], st.photos[pi+1]];
        if(act === "del") st.photos.splice(pi, 1);
        renderRouteForm(); autosave();
      });
    });
    photoList.appendChild(row);
  });

  card.querySelectorAll("[data-k]").forEach(input => {
    input.addEventListener("input", () => {
      const k = input.dataset.k;
      if(k === "transfers") st[k] = D.splitList(input.value);
      else st[k] = input.value;
      renderRoutePreview();
      autosave();
    });
  });
  card.querySelectorAll("[data-act]").forEach(btn => {
    btn.addEventListener("click", () => {
      const act = btn.dataset.act;
      if(act === "up" && i > 0) [route.stations[i-1], route.stations[i]] = [route.stations[i], route.stations[i-1]];
      if(act === "down" && i < route.stations.length - 1) [route.stations[i+1], route.stations[i]] = [route.stations[i], route.stations[i+1]];
      if(act === "dup") route.stations.splice(i + 1, 0, JSON.parse(JSON.stringify(st)));
      if(act === "del"){
        if(st.name && !confirm(`「${st.name}」を削除しますか？`)) return;
        route.stations.splice(i, 1);
      }
      if(act === "addtransfer"){
        const sel = card.querySelector(".transfer-select");
        if(sel.value && !st.transfers.includes(sel.value)) st.transfers.push(sel.value);
        renderRouteForm(); autosave();
        return;
      }
      if(act === "addphoto"){
        st.photos.push({file: "", photographer: ""});
        renderRouteForm(); autosave();
        const rows = document.querySelectorAll(".station-card")[i].querySelectorAll(".photo-row .pfile");
        if(rows.length) rows[rows.length - 1].focus();
        return;
      }
      if(act === "pickphoto"){
        const picker = $("photo-picker");
        picker.onchange = () => {
          const names = [...picker.files].map(f => f.name);
          picker.value = "";
          if(names.length){
            st.photos = st.photos.filter(p => p.file)
              .concat(names.map(name => ({file: name, photographer: ""})));
            renderRouteForm(); autosave();
          }
        };
        picker.click();
        return;
      }
      renderRouteForm(); autosave();
    });
  });
  return card;
}

function renderRoutePreview(){
  const toc = route.stations.map(st => `<li>${esc(st.name || "（駅名未入力）")}</li>`).join("");
  const stations = route.stations.map(st => {
    const realPhotos = st.photos.filter(p => p.file);
    const first = realPhotos[0];
    const photo = first
      ? `<img src="photos/${esc(first.file)}" alt="" onerror="this.outerHTML='<div class=placeholder>${esc(realPhotos.map(p => p.file).join(" "))}<br>写真未配置</div>'">`
      : `<div class="placeholder">写真未配置</div>`;
    const counter = realPhotos.length > 1 ? `<span class="counter">1 / ${realPhotos.length}</span>` : "";
    const credit = first ? D.photoPhotographer(st, first) : "";
    const creditList = realPhotos.length > 1
      ? `<p class="photographer">${realPhotos.map((p, pi) => {
          const c = D.photoPhotographer(st, p);
          return `${pi + 1}枚目: ${c ? "撮影 " + esc(c) : "クレジットなし"}`;
        }).join(" ／ ")}</p>`
      : "";
    return `<section class="station">
      <div><div class="carousel">${photo}${counter}</div>
      ${credit ? `<p class="photographer">撮影: ${esc(credit)}</p>` : ""}${creditList}</div>
      <div><h3>${esc(st.name || "（駅名未入力）")}</h3>
      <p class="comment">${esc(st.comment)}</p></div>
      <dl class="meta">
        ${st.number ? `<dt>駅番号</dt><dd>${esc(st.number)}</dd>` : ""}
        ${st.transfers.length ? `<dt>乗り換え</dt><dd>${st.transfers.map(t => {
          const r = D.resolveTransfer(t, editorLeaves);
          return r.registered ? esc(r.display)
            : `<span class="transfer-unregistered" title="目次に未登録の路線です">${esc(r.display)}</span>`;
        }).join("、")}</dd>` : ""}
      </dl>
    </section>`;
  }).join("");
  $("preview").innerHTML = `
    <h1 class="pivot-title">${esc(route.title || "（路線名未入力）")}</h1>
    ${route.description ? `<p class="lead">${esc(route.description).replace(/\n/g, "<br>")}</p>` : ""}
    ${route.stations.length ? `<nav class="toc"><h2>駅名目次</h2><ol>${toc}</ol></nav>` : ""}
    ${stations || '<p class="lead">駅を追加するとここに表示されます。</p>'}`;
  $("rawtext").textContent = routeText();
}

function autosave(){
  try{ localStorage.setItem("ekimeihyo-editor-route", JSON.stringify({route, routeFile})); }catch(e){}
}
function restoreAutosave(){
  try{
    const saved = JSON.parse(localStorage.getItem("ekimeihyo-editor-route") || "null");
    if(saved && saved.route && (saved.route.title || saved.route.stations.length)){
      route = D.normalizeRoute(saved.route); routeFile = saved.routeFile || "";
      return true;
    }
  }catch(e){}
  return false;
}

$("f-file").addEventListener("input", e => { routeFile = e.target.value.trim(); autosave(); });
$("f-title").addEventListener("input", e => { route.title = e.target.value; renderRoutePreview(); autosave(); });
$("f-description").addEventListener("input", e => { route.description = e.target.value; renderRoutePreview(); autosave(); });
$("station-add").addEventListener("click", () => {
  route.stations.push(D.newStation(""));
  renderRouteForm(); autosave();
  const cards = $("stations").children;
  const last = cards[cards.length - 1];
  if(last){ last.scrollIntoView({behavior: "smooth", block: "center"}); last.querySelector("[data-k=name]").focus(); }
});
$("route-new").addEventListener("click", () => {
  if((route.title || route.stations.length) && !confirm("編集中の内容を破棄して新規作成しますか？")) return;
  route = {title: "", description: "", stations: [D.newStation("")]};
  routeFile = ""; routeHandle = null;
  renderRouteForm(); autosave();
});
$("route-open").addEventListener("click", async () => {
  try{
    const opened = await openTextFile();
    if(!opened) return;
    route = D.parseRoute(opened.text);
    routeFile = opened.name.replace(/\.txt$/i, "");
    routeHandle = opened.handle;
    renderRouteForm(); autosave();
    flashStatus("route-status", opened.name + " を開きました");
  }catch(e){ if(e.name !== "AbortError") flashStatus("route-status", "開けませんでした: " + e.message); }
});
$("route-save").addEventListener("click", async () => {
  const filename = (routeFile || "route") + ".txt";
  try{
    const result = await saveText(routeHandle, filename, routeText());
    if(typeof result === "object"){ routeHandle = result.handle; flashStatus("route-status", result.message); }
    else flashStatus("route-status", result);
  }catch(e){ if(e.name !== "AbortError") flashStatus("route-status", "保存できませんでした: " + e.message); }
});
$("route-download").addEventListener("click", () => {
  downloadText((routeFile || "route") + ".txt", routeText());
  flashStatus("route-status", "ダウンロードしました（data/routes/ に置いてください）");
});
$("toggle-raw").addEventListener("click", () => {
  const raw = $("rawtext"), prev = $("preview");
  raw.hidden = !raw.hidden; prev.hidden = !raw.hidden;
  $("toggle-raw").textContent = raw.hidden ? "テキスト表示" : "プレビュー表示";
});

/* サイト上の路線一覧を読み込む */
async function loadRouteList(){
  try{
    const res = await fetch("data/index.txt", {cache: "no-cache"});
    if(!res.ok) return;
    const tree = D.parseIndex(await res.text());
    const leaves = D.collectLeaves(tree);
    editorLeaves = leaves;
    refreshTransferPickers();
    renderRoutePreview();
    const sel = $("route-list");
    for(const leaf of leaves){
      const opt = document.createElement("option");
      opt.value = leaf.file;
      opt.textContent = leaf.path.join(" › ");
      sel.appendChild(opt);
    }
    sel.addEventListener("change", async () => {
      if(!sel.value) return;
      try{
        const r = await fetch("data/routes/" + encodeURIComponent(sel.value) + ".txt", {cache: "no-cache"});
        if(!r.ok) throw new Error(r.status);
        route = D.parseRoute(await r.text());
        routeFile = sel.value; routeHandle = null;
        renderRouteForm(); autosave();
        flashStatus("route-status", sel.value + ".txt を読み込みました（保存はダウンロードになります）");
      }catch(e){
        flashStatus("route-status", "その路線のファイルはまだありません。新規作成で作れます");
      }
      sel.value = "";
    });
  }catch(e){ /* ローカルファイル表示時などは無効でよい */ }
}

/* ============================================================
   目次編集
   ============================================================ */
let indexRows = [];

function indexText(){ return D.serializeIndexRows(indexRows); }

function renderIndexForm(){
  const box = $("index-rows");
  box.innerHTML = "";
  indexRows.forEach((row, i) => {
    const div = document.createElement("div");
    div.className = "index-row";
    div.style.marginLeft = (row.depth * 1.6) + "rem";
    div.innerHTML = `
      <span class="depth">${row.depth}</span>
      <input class="rname" type="text" value="${esc(row.name)}" placeholder="名前">
      <input class="rfile" type="text" value="${esc(row.file)}" placeholder="ファイル名">
      <button class="iconbtn" data-act="out" title="階層を上げる">←</button>
      <button class="iconbtn" data-act="in" title="階層を下げる">→</button>
      <button class="iconbtn" data-act="up" title="上へ">↑</button>
      <button class="iconbtn" data-act="down" title="下へ">↓</button>
      <button class="iconbtn" data-act="add" title="下に行を追加">＋</button>
      <button class="iconbtn danger" data-act="del" title="削除">✕</button>`;
    div.querySelector(".rname").addEventListener("input", e => { row.name = e.target.value; renderIndexPreview(); autosaveIndex(); });
    div.querySelector(".rfile").addEventListener("input", e => { row.file = e.target.value.trim(); renderIndexPreview(); autosaveIndex(); });
    div.querySelectorAll("[data-act]").forEach(btn => {
      btn.addEventListener("click", () => {
        const act = btn.dataset.act;
        if(act === "out") row.depth = Math.max(0, row.depth - 1);
        if(act === "in") row.depth = Math.min(6, row.depth + 1);
        if(act === "up" && i > 0) [indexRows[i-1], indexRows[i]] = [indexRows[i], indexRows[i-1]];
        if(act === "down" && i < indexRows.length - 1) [indexRows[i+1], indexRows[i]] = [indexRows[i], indexRows[i+1]];
        if(act === "add") indexRows.splice(i + 1, 0, {depth: row.depth, name: "", file: ""});
        if(act === "del"){
          if(row.name && !confirm(`「${row.name}」を削除しますか？`)) return;
          indexRows.splice(i, 1);
        }
        renderIndexForm(); autosaveIndex();
      });
    });
    box.appendChild(div);
  });
  renderIndexPreview();
}

function renderIndexPreview(){
  const tree = D.parseIndex(indexText());
  function list(nodes){
    if(!nodes.length) return "";
    return "<ul>" + nodes.map(n =>
      `<li>${esc(n.name)}${n.file ? `<span class="file">${esc(n.file)}.txt</span>` : ""}${list(n.children)}</li>`
    ).join("") + "</ul>";
  }
  $("index-preview").innerHTML = list(tree) || '<p class="lead">行を追加するとここに表示されます。</p>';
  $("index-rawtext").textContent = indexText();
}
function autosaveIndex(){
  try{ localStorage.setItem("ekimeihyo-editor-index", JSON.stringify(indexRows)); }catch(e){}
}
function restoreIndex(){
  try{
    const saved = JSON.parse(localStorage.getItem("ekimeihyo-editor-index") || "null");
    if(Array.isArray(saved) && saved.length){ indexRows = saved; return true; }
  }catch(e){}
  return false;
}

$("index-add").addEventListener("click", () => {
  indexRows.push({depth: 0, name: "", file: ""});
  renderIndexForm(); autosaveIndex();
});
$("index-open").addEventListener("click", async () => {
  try{
    const opened = await openTextFile();
    if(!opened) return;
    indexRows = D.flattenIndex(D.parseIndex(opened.text));
    indexHandle = opened.handle;
    renderIndexForm(); autosaveIndex();
    flashStatus("index-status", opened.name + " を開きました");
  }catch(e){ if(e.name !== "AbortError") flashStatus("index-status", "開けませんでした: " + e.message); }
});
$("index-load").addEventListener("click", async () => {
  try{
    const res = await fetch("data/index.txt", {cache: "no-cache"});
    if(!res.ok) throw new Error(res.status);
    indexRows = D.flattenIndex(D.parseIndex(await res.text()));
    indexHandle = null;
    renderIndexForm(); autosaveIndex();
    flashStatus("index-status", "サイトの目次を読み込みました（保存はダウンロードになります）");
  }catch(e){ flashStatus("index-status", "読み込めませんでした。簡易サーバー経由で開いてください"); }
});
$("index-save").addEventListener("click", async () => {
  try{
    const result = await saveText(indexHandle, "index.txt", indexText());
    if(typeof result === "object"){ indexHandle = result.handle; flashStatus("index-status", result.message); }
    else flashStatus("index-status", result);
  }catch(e){ if(e.name !== "AbortError") flashStatus("index-status", "保存できませんでした: " + e.message); }
});
$("index-download").addEventListener("click", () => {
  downloadText("index.txt", indexText());
  flashStatus("index-status", "ダウンロードしました（data/index.txt に置いてください）");
});
$("index-toggle-raw").addEventListener("click", () => {
  const raw = $("index-rawtext"), prev = $("index-preview");
  raw.hidden = !raw.hidden; prev.hidden = !raw.hidden;
  $("index-toggle-raw").textContent = raw.hidden ? "テキスト表示" : "プレビュー表示";
});

/* ---------- タブ ---------- */
function showPane(which){
  $("pane-route").hidden = which !== "route";
  $("pane-index").hidden = which !== "index";
  $("tab-route").classList.toggle("active", which === "route");
  $("tab-index").classList.toggle("active", which === "index");
}
$("tab-route").addEventListener("click", () => showPane("route"));
$("tab-index").addEventListener("click", () => showPane("index"));

/* ---------- 起動 ---------- */
if(!restoreAutosave()){
  route = {title: "", description: "", stations: [D.newStation("")]};
}
renderRouteForm();
loadRouteList();
if(!restoreIndex()){
  indexRows = [
    {depth: 0, name: "ホーム", file: ""},
    {depth: 0, name: "JR線", file: ""},
    {depth: 0, name: "私鉄", file: ""},
    {depth: 0, name: "世界", file: ""},
    {depth: 0, name: "おまけ", file: ""}
  ];
}
renderIndexForm();
