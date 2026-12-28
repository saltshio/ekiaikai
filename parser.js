"use strict";
/* ============================================================
   データの読み書き（サイト本体 app.js と編集ページ editor.js で共用）

   路線ファイルの書き方（メモ帳でそのまま読める形）:

     title: 東海道本線
     description: 東京から神戸までを結ぶ、日本の大動脈。
     total: 67
       （路線の駅総数。達成率ページで使う。任意）
     collected: 12
       （収集済みの駅数を手入力したいときだけ書く。任意。
         書かなければ「写真のある駅の数」から自動集計される）
     cover: hondoji.jpg | 本土寺 | 千葉県松戸市 | 提供者名
     cover: river.jpg | ○○川 | ○○県○○市
       （扉絵。複数行書けて、スワイプで切り替わる。
         「写真ファイル名 | スポット名 | 所在地 | 提供者（任意）」。
         スポット名以降は省略可。扉絵写真は photos/cover/ に置く）

     station: 東京
     photos: tokyo1.jpg@撮影者A tokyo2.jpg@撮影者B tokyo3.jpg
       （写真ごとに「ファイル名@撮影者」と書ける。@撮影者を付けなければ
         下の photographer: がその写真にも付く。それも無ければクレジット非表示）
     photographer: ○○   ← 駅共通の撮影者（任意）
     number: JT01 JO19
     transfers: yamanote keihin-tohoku
       （乗り換えは路線ファイル名＝データベース名で書くのが推奨。
         表示名は目次から自動で引かれてリンクになる。
         路線名で書いてもよい: transfers: 山手線 京浜東北線
         表示名を明示したいとき: transfers: yamanote=山手線）
     comment:
     自由に書けます。改行もそのまま表示されます。

     station: 有楽町
     ...

   書き間違いに寛容に作ってあります:
   - コロンは半角「:」でも全角「：」でもよい。無くてもよい（「station 東京」）
   - キーは英語でも日本語（駅名・写真など）でも読める。書き出しは英語キー
   - ラベルの順序は自由。書かない項目があってもよい（撮影者は任意。空ならクレジット非表示）
   - 写真・駅番号・乗り換えは、空白・読点・カンマのどれで区切ってもよい
   - 「コメント：」の行が無くても、ラベル以外の行はコメントとして扱う
   - 旧形式（# 路線名 / ## 駅名 / - 写真: …）も読める
   ============================================================ */

const EkimeihyoData = (() => {

  /* 空白・読点・カンマ区切りのリストを配列にする */
  function splitList(value) {
    return String(value || "")
      .split(/[\s、,，・/]+/)
      .map(s => s.trim())
      .filter(Boolean);
  }

  /* 写真1枚分の指定を読む: 「ファイル名@撮影者」または「ファイル名」。
     ファイル名自体に @ が入っている場合（例: a@2x.jpg、file@name.jpg@撮影者）に
     誤って割らないよう、最後の @ で割り、@ の前が画像拡張子で終わる場合だけ
     撮影者付きとして扱う。拡張子の無いファイル名では最後の @ で割る。 */
  const PHOTO_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|svg|heic|heif)$/i;
  function parsePhotoToken(token) {
    const t = String(token || "").trim();
    const at = t.lastIndexOf("@");
    if (at > 0 && at < t.length - 1) {
      const file = t.slice(0, at);
      const photographer = t.slice(at + 1).trim();
      if (photographer && (PHOTO_EXT.test(file) || !PHOTO_EXT.test(t))) {
        return { file, photographer };
      }
    }
    return { file: t, photographer: "" };
  }
  /* 写真リストの文字列（空白・読点・カンマ区切り）を [{file, photographer}] にする */
  function parsePhotos(value) {
    return splitList(value).map(parsePhotoToken).filter(p => p.file);
  }
  /* 写真1枚分を書き出す形にする。撮影者名の空白は区切りと紛れるので取り除く */
  function formatPhoto(photo) {
    if (!photo) return "";
    if (typeof photo === "string") return photo;
    const credit = String(photo.photographer || "").replace(/\s+/g, "");
    return credit ? photo.file + "@" + credit : photo.file;
  }
  /* その写真に表示する撮影者: 写真ごとの指定 → 駅共通 → 空（非表示） */
  function photoPhotographer(station, photo) {
    const own = photo && typeof photo === "object" ? String(photo.photographer || "").trim() : "";
    if (own) return own;
    return String((station && station.photographer) || "").trim();
  }
  /* 旧形式（photos が文字列配列）の駅データを現在の形にそろえる。
     編集ページの自動保存データなど、古い形が残っていても読めるようにする */
  function normalizeStation(st) {
    if (!st) return st;
    st.photos = (st.photos || []).map(p =>
      typeof p === "string" ? parsePhotoToken(p)
        : { file: String(p.file || ""), photographer: String(p.photographer || "") }
    ).filter(p => p.file);
    st.photographer = st.photographer || "";
    st.transfers = st.transfers || [];
    st.number = st.number || "";
    st.comment = st.comment || "";
    return st;
  }
  function normalizeRoute(route) {
    if (!route) return route;
    if (Array.isArray(route.stations)) route.stations.forEach(normalizeStation);
    else route.stations = [];
    route.covers = (route.covers || []).map(c =>
      typeof c === "string" ? parseCover(c)
        : { file: normalizeCoverFile(c.file), spot: String(c.spot || ""),
            place: String(c.place || ""), provider: String(c.provider || "") }
    ).filter(c => c.file);
    route.totalStations = toCount(route.totalStations);
    route.collectedStations = toCount(route.collectedStations);
    /* 旧自動保存に残った路線記号の項目は捨てる（機能廃止） */
    delete route.symbol;
    delete route.symbols;
    return route;
  }

  /* 数値入力を読む: 全角数字・「駅」付き・カンマ入りでも受ける。読めなければ null */
  function toCount(value) {
    if (value === null || value === undefined || value === "") return null;
    const s = String(value).replace(/[０-９]/g, c => "０１２３４５６７８９".indexOf(c))
      .replace(/[,，\s]/g, "").replace(/駅$/, "");
    if (!/^\d+$/.test(s)) return null;
    return parseInt(s, 10);
  }

  /* 扉絵写真は photos/cover/ フォルダ内だけを参照する。
     データにはファイル名だけを書くのが基本だが、cover/hondoji.jpg や
     photos/cover/hondoji.jpg、photos/hondoji.jpg、他フォルダを指す書き方でも、
     最後のファイル名部分だけを取り出して photos/cover/ 配下として扱う。
     これにより参照先が二重になったり、cover フォルダの外を指したりしない。 */
  function normalizeCoverFile(value) {
    let file = String(value || "").trim()
      .replace(/^["'「『]|["'」』]$/g, "")
      .replace(/\\/g, "/")
      .replace(/[?#].*$/, "");
    file = file.split("/").filter(Boolean).pop() || "";
    return file.trim();
  }
  function coverPhotoPath(value) {
    const file = normalizeCoverFile(value);
    return file ? "photos/cover/" + file : "";
  }

  /* 扉絵1行を読む: 「ファイル名 | スポット名 | 所在地 | 提供者」。
     区切りは | ・ ｜ ・タブ。スポット名以降は省略可。
     ファイル名だけの行や、提供者を @名前 で付けた形（file.jpg@提供者）も受ける。 */
  function parseCover(value) {
    const parts = String(value || "").split(/[|｜\t]/).map(s => s.trim());
    let file = parts[0] || "";
    let provider = parts[3] || "";
    const token = parsePhotoToken(file);
    if (token.photographer) { file = token.file; if (!provider) provider = token.photographer; }
    return { file: normalizeCoverFile(file), spot: parts[1] || "", place: parts[2] || "", provider };
  }
  function formatCover(cover) {
    if (!cover || !normalizeCoverFile(cover.file)) return "";
    const parts = [normalizeCoverFile(cover.file), cover.spot || "", cover.place || "", cover.provider || ""];
    while (parts.length > 1 && !parts[parts.length - 1]) parts.pop();
    return parts.join(" | ");
  }

  /* 路線の達成率を計算する。
     collected: 手入力（collectedStations）があればそれ、無ければ写真のある駅数。
     total: 駅総数。未入力なら null（達成率は出せない）。
     percent: total があるときだけ数値。100を超えたら入力ミスの目安としてそのまま返す。 */
  function routeProgress(route) {
    const r = route || {};
    const stations = Array.isArray(r.stations) ? r.stations : [];
    const auto = stations.filter(st => (st.photos || []).some(p =>
      (typeof p === "string" ? p : p && p.file))).length;
    const manual = toCount(r.collectedStations);
    const collected = manual !== null ? manual : auto;
    const total = toCount(r.totalStations);
    const percent = total !== null && total > 0 ? Math.round(collected / total * 1000) / 10 : null;
    return { collected, total, percent, auto, manual: manual !== null };
  }

  /* 達成率の専用ファイル（data/progress.txt）を読む。
     路線ファイルがまだ無い路線でも総数を入れておけるよう、別ファイルでも書ける。
     1行1路線。次のどれでも読める:
       tokaido 12 67
       tokaido | 12 | 67
       tokaido: 12/67
       tokaido 67        （数値1つだけなら駅総数として扱う）
     空行と # // ! で始まるコメント行は読み飛ばす。
     戻り値: { データベース名: {collected, total} }（読めない側は null） */
  function parseProgress(text) {
    const map = {};
    for (const raw of String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
      const line = raw.trim();
      if (!line || line.startsWith("#") || line.startsWith("//") || line.startsWith("!")) continue;
      const m = line.match(/^([A-Za-z0-9._-]+)\s*(?:[:：|｜\t ]\s*)?(.*)$/);
      if (!m) continue;
      const nums = (m[2].match(/[0-9０-９]+/g) || []).map(toCount).filter(n => n !== null);
      if (!nums.length) continue;
      map[m[1]] = nums.length >= 2
        ? { collected: nums[0], total: nums[1] }
        : { collected: null, total: nums[0] };
    }
    return map;
  }

  /* ラベル行かどうか判定する。戻り値 {label, value} か null */
  const KEY_ALIASES = {
    title: "路線名", route: "路線名", "路線名": "路線名",
    /* 廃止した路線記号の旧ラベルは、説明文やコメントに混ざらないよう読み飛ばす */
    symbol: "読み飛ばし", mark: "読み飛ばし", sign: "読み飛ばし",
    "路線記号": "読み飛ばし", "記号": "読み飛ばし",
    symbolcolor: "読み飛ばし", symbol_color: "読み飛ばし", color: "読み飛ばし",
    "路線記号色": "読み飛ばし", "記号色": "読み飛ばし", "路線カラー": "読み飛ばし",
    description: "説明", desc: "説明", "説明": "説明",
    total: "駅総数", totalstations: "駅総数", stations_total: "駅総数",
    "駅総数": "駅総数", "総駅数": "駅総数", "全駅数": "駅総数",
    collected: "収集済み", collectedstations: "収集済み",
    "収集済み": "収集済み", "収集数": "収集済み", "掲載数": "収集済み",
    cover: "扉絵", covers: "扉絵", hero: "扉絵", "扉絵": "扉絵", "背景": "扉絵",
    station: "駅名", name: "駅名", "駅名": "駅名",
    photos: "写真", photo: "写真", images: "写真", "写真": "写真",
    photographer: "撮影者", credit: "撮影者", "撮影者": "撮影者",
    number: "駅番号", numbers: "駅番号", "駅番号": "駅番号",
    transfers: "乗り換え", transfer: "乗り換え", "乗り換え": "乗り換え", "乗換": "乗り換え",
    comment: "コメント", "コメント": "コメント"
  };
  function matchLabel(line) {
    const m = line.match(/^\s*[-・]?\s*(title|route|symbolcolor|symbol_color|symbol|mark|sign|color|description|desc|totalstations|stations_total|total|collectedstations|collected|covers?|hero|station|name|photos?|images|photographer|credit|numbers?|transfers?|comment|路線名|路線記号色|路線記号|記号色|記号|路線カラー|説明|駅総数|総駅数|全駅数|収集済み|収集数|掲載数|扉絵|背景|駅名|写真|撮影者|駅番号|乗り換え|乗換|コメント)\s*[:：]\s*(.*)$/i)
           || line.match(/^\s*[-・]?\s*(station|駅名)\s+(.+)$/i);
    if (!m) return null;
    return { label: KEY_ALIASES[m[1].toLowerCase()] || KEY_ALIASES[m[1]], value: m[2].trim() };
  }

  function newStation(name) {
    return { name: name || "", photos: [], photographer: "", number: "", transfers: [], comment: "" };
  }

  /* ---------- 路線ファイルを読む ---------- */
  function parseRoute(text) {
    const route = { title: "", description: "", stations: [],
                    totalStations: null, collectedStations: null, covers: [] };
    const descLines = [];
    let cur = null;        // 編集中の駅
    let inComment = false; // コメント本文の中か

    for (const raw of String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
      const line = raw.replace(/\s+$/, "");

      /* 旧形式の見出しも受ける */
      if (line.startsWith("## ")) {
        cur = newStation(line.slice(3).trim());
        route.stations.push(cur);
        inComment = false;
        continue;
      }
      if (line.startsWith("# ")) {
        route.title = line.slice(2).trim();
        continue;
      }

      const hit = matchLabel(line);
      /* コメント本文の中では、路線レベルのラベル（扉絵など）は本文として扱う。
         扉絵・総数などは駅ブロックの前（またはコメントの外）に書く前提 */
      const routeLevel = hit && ["路線名", "読み飛ばし", "説明", "駅総数", "収集済み", "扉絵"].includes(hit.label);
      if (hit && !(inComment && routeLevel)) {
        const { label, value } = hit;
        if (label === "駅名") {
          cur = newStation(value);
          route.stations.push(cur);
          inComment = false;
          continue;
        }
        if (label === "路線名") { route.title = value; inComment = false; continue; }
        if (label === "読み飛ばし") { inComment = false; continue; }
        if (label === "説明") {
          if (value) descLines.push(value);
          inComment = false;
          continue;
        }
        if (label === "駅総数") { route.totalStations = toCount(value); inComment = false; continue; }
        if (label === "収集済み") { route.collectedStations = toCount(value); inComment = false; continue; }
        if (label === "扉絵") {
          /* 1行に複数枚は ; 区切りでも書ける。1行1枚が基本 */
          for (const part of value.split(/[;；]/)) {
            const cover = parseCover(part);
            if (cover.file) route.covers.push(cover);
          }
          inComment = false;
          continue;
        }
        if (!cur) continue; // 駅の前の項目は無視
        if (label === "写真") { cur.photos = parsePhotos(value); inComment = false; continue; }
        if (label === "撮影者") { cur.photographer = value; inComment = false; continue; }
        if (label === "駅番号") { cur.number = splitList(value).join(" "); inComment = false; continue; }
        if (label === "乗り換え") { cur.transfers = splitList(value); inComment = false; continue; }
        if (label === "コメント") {
          inComment = true;
          if (value) cur.commentLines = (cur.commentLines || []).concat(value);
          continue;
        }
      }

      /* ラベル以外の行 */
      if (cur) {
        (cur.commentLines = cur.commentLines || []).push(line);
      } else if (line.trim() && line.trim() !== "---") {
        descLines.push(line.trim());
      }
    }

    route.description = descLines.join("\n").trim();
    for (const st of route.stations) {
      st.comment = (st.commentLines || []).join("\n").trim();
      delete st.commentLines;
    }
    return route;
  }

  /* ---------- 路線ファイルを書き出す（新形式） ---------- */
  function serializeRoute(route) {
    const out = [];
    out.push("title: " + (route.title || ""));
    if (route.description) out.push("description: " + route.description.replace(/\n/g, "\n  "));
    if (toCount(route.totalStations) !== null) out.push("total: " + toCount(route.totalStations));
    if (toCount(route.collectedStations) !== null) out.push("collected: " + toCount(route.collectedStations));
    for (const cover of route.covers || []) {
      const line = formatCover(typeof cover === "string" ? parseCover(cover) : cover);
      if (line) out.push("cover: " + line);
    }
    for (const st of route.stations) {
      out.push("");
      out.push("station: " + (st.name || ""));
      const photoText = (st.photos || []).map(formatPhoto).filter(Boolean).join(" ");
      if (photoText) out.push("photos: " + photoText);
      if (st.photographer && st.photographer.trim()) out.push("photographer: " + st.photographer.trim());
      if (st.number) out.push("number: " + st.number);
      if (st.transfers && st.transfers.length) out.push("transfers: " + st.transfers.join(" "));
      if (st.comment) {
        out.push("comment:");
        out.push(st.comment.trim());
      }
    }
    return out.join("\n") + "\n";
  }

  /* ---------- 目次ファイルを読む ----------
     書き方: 字下げ（スペース2つ／タブ1つ／全角スペース1つ）で階層を表す。行頭の - や ・、コメント行（# や //）も可。
     路線ファイルがある項目は名前の後ろに | ファイル名 と書く。
     例:
       JR線
         JR東日本
           東海道線 | tokaido-east
           山手線 | yamanote
     「東海道本線（tokaido）」の書き方も読める。
     廃止した路線記号の欄が3つ目等に残っていても、エラーにせず読み飛ばして
     路線名とファイル名だけを正しく読む。 */
  function parseIndex(text) {
    const roots = [];
    const stack = [{ indent: -1, children: roots }];
    /* ファイル名の正規化: パスや .txt 拡張子、引用符が付いていても受ける */
    function normalizeFile(f) {
      return String(f || "").trim()
        .replace(/^["'「『]|["'」』]$/g, "")
        .replace(/^.*[\\/]/, "")
        .replace(/\.txt$/i, "");
    }
    const FILE_RE = /^[A-Za-z0-9._\\/-]+$/;
    /* 欄からファイル名だけを取り出す。廃止した路線記号の欄
       （「CA #f39800」「#0072bc」「💩」等）や、ファイル名の後ろに
       記号が続く形（「tokaido-east CA #f39800」）が残っていても、
       記号部分は無視してファイル名だけを返す。記号だけの欄は null。 */
    function extractFile(field) {
      const f = String(field || "").trim();
      if (!f) return null;
      const words = f.split(/\s+/).filter(Boolean);
      const looksIgnoredOnly =
        /^#/.test(f) ||
        /\p{Extended_Pictographic}/u.test(f) && words.length <= 4 ||
        (words.length === 2 && /^#[0-9a-fA-F]{3,8},?$/.test(words[1])) ||
        /[,，、;；]/.test(f) && /#|rgb\(/i.test(f) && !/^[A-Za-z0-9._\\/-]+\s+\S+\s+#/.test(f.replace(/,/g, " "));
      if (looksIgnoredOnly) return null;
      const m = f.match(/^([A-Za-z0-9._\\/-]+)\s+(.+)$/);
      if (m && /[#\p{Extended_Pictographic}]|[|｜、,，:：]/u.test(m[2])) {
        return normalizeFile(m[1]) || null;
      }
      if (/^\S+\s+#[0-9a-fA-F]{3,8}$/.test(f)) return null;
      return FILE_RE.test(f) ? (normalizeFile(f) || null) : null;
    }
    for (const raw0 of String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n")) {
      const trimmed = raw0.trim();
      /* 空行・コメント行（# // ! で始まる行）は読み飛ばす */
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("//") || trimmed.startsWith("!")) continue;
      /* 字下げ幅: タブ・全角スペースは2、半角スペース等は1として数える。
         スペース2つ＝タブ1つ＝全角スペース1つ、どれで書いても同じ階層になる。 */
      let indent = 0;
      for (const ch of raw0.match(/^[\s\u3000]*/)[0]) {
        indent += (ch === "\t" || ch === "\u3000") ? 2 : 1;
      }
      /* 行頭の箇条書き記号（- ・ * • – — >）は無視する */
      let body = trimmed.replace(/^[-・*•–—>]\s*/, "").trim();
      if (!body) continue;
      let file = null;
      /* | 区切り: 「名前 | ファイル名」が基本形。3つ目以降の欄
         （廃止した路線記号など）は読み飛ばす。「名前 | 記号 | ファイル名」の
         順で残っていても、ファイル名らしい欄を判別して読む。 */
      const parts = body.split(/[|｜]/).map(x => x.trim());
      if (parts.length >= 2 && parts[0]) {
        body = parts[0];
        const rest = parts.slice(1).filter(x => x !== "");
        /* 名前側に旧来形でファイル名が付いている場合
           （「中央線（chuo） | JC #f15a22」等）は、名前側からファイル名を
           取り出し、| の後ろは全部読み飛ばす */
        const head = body.match(/^(.*?)\s*[（(]\s*([A-Za-z0-9._\\/-]+)\s*[）)]\s*$/)
                  || body.match(/^(.*?)\s*[:：]\s*([A-Za-z0-9._\\/-]+)\s*$/)
                  || body.match(/^(.*?)\t+\s*([A-Za-z0-9._\\/-]+)\s*$/)
                  || body.match(/^(.*?)\s{2,}([A-Za-z0-9._\\/-]+)\s*$/);
        if (head && head[1].trim()) {
          body = head[1].trim();
          file = normalizeFile(head[2]) || null;
        } else if (rest.length === 1) {
          file = extractFile(rest[0]);
        } else if (rest.length >= 2) {
          const first = extractFile(rest[0]);
          const last = extractFile(rest[rest.length - 1]);
          if (first && !last) file = first;
          else if (last && !first) file = last;
          else if (first && last) {
            /* どちらもファイル名らしい場合: 大文字だけの短い欄は
               旧記号欄らしいので、もう一方をファイル名とする */
            const symbolLike = x => /^[A-Z]{1,4}$/.test(String(x).trim());
            file = (symbolLike(rest[0]) && !symbolLike(rest[rest.length - 1])) ? last : first;
          }
        }
      } else {
        /* 旧来の書き方: 名前（ファイル名）／名前: ファイル名／タブ区切り／空白2つ区切り。
           ファイル名の後ろに旧記号が続いていても読み飛ばす */
        let m = body.match(/^(.*?)\s*[（(]\s*([A-Za-z0-9._\\/-]+)\s*[）)]\s*(.*)$/)
             || body.match(/^(.*?)\s*[:：]\s*([A-Za-z0-9._\\/-]+)\s*(.*)$/)
             || body.match(/^(.*?)\t+\s*([A-Za-z0-9._\\/-]+)\s*(.*)$/)
             || body.match(/^(.*?)\s{2,}([A-Za-z0-9._\\/-]+)\s*(.*)$/);
        if (m && m[1].trim()) {
          body = m[1].trim();
          file = normalizeFile(m[2]) || null;
        }
      }
      /* 末尾の「:」「：」だけが付いた見出しも受ける */
      body = body.replace(/[:：]$/, "").trim();
      if (!body) continue;
      const node = { name: body, file, children: [] };
      while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
      stack[stack.length - 1].children.push(node);
      stack.push({ indent, children: node.children, node });
    }
    return roots;
  }

  /* 目次ツリーをテキストに書き出す */
  function serializeIndex(roots) {
    const lines = [];
    (function walk(nodes, depth) {
      for (const n of nodes) {
        lines.push("  ".repeat(depth) + n.name + (n.file ? " | " + n.file : ""));
        walk(n.children, depth + 1);
      }
    })(roots, 0);
    return lines.join("\n") + "\n";
  }

  /* 目次ツリーを平らな行リストにする（編集ページ用） */
  function flattenIndex(roots) {
    const rows = [];
    (function walk(nodes, depth) {
      for (const n of nodes) {
        rows.push({ depth, name: n.name, file: n.file || "" });
        walk(n.children, depth + 1);
      }
    })(roots, 0);
    return rows;
  }

  /* 平らな行リストから目次テキストを作る */
  function serializeIndexRows(rows) {
    return rows
      .filter(r => r.name && r.name.trim())
      .map(r =>
        "  ".repeat(Math.max(0, r.depth)) + r.name.trim() +
          (r.file && r.file.trim() ? " | " + r.file.trim() : ""))

      .join("\n") + "\n";
  }

  /* ---------- 乗り換えの解決 ----------
     token は次のどれでもよい:
       yamanote          … データベース名（路線ファイル名・拡張子なし）。推奨
       yamanote=山手線   … データベース名＋表示名の明示
       山手線            … 路線名（従来方式。目次に同名路線が複数あると先に見つかった方）
     leaves は目次の末端リスト [{name, file, path}]。
     戻り値 {display, file, registered}。目次に無ければ file は null で
     表示名は書かれたまま（=指定があればその表示名）。 */
  function resolveTransfer(token, leaves) {
    const raw = String(token || "").trim();
    const eq = raw.indexOf("=");
    const key = (eq >= 0 ? raw.slice(0, eq) : raw).trim();
    const label = eq >= 0 ? raw.slice(eq + 1).trim() : "";
    const list = leaves || [];
    const byFile = list.find(l => l.file === key);
    if (byFile) return { display: label || byFile.name, file: byFile.file, registered: true };
    const byName = list.find(l => l.name === key);
    if (byName) return { display: label || byName.name, file: byName.file, registered: true };
    return { display: label || key, file: null, registered: false };
  }

  /* 目次ツリーの末端（ファイル名を持つ項目）を平らなリストにする */
  function collectLeaves(roots) {
    const leaves = [];
    (function walk(nodes, path) {
      for (const n of nodes) {
        const p = path.concat(n.name);
        if (n.file) leaves.push({ name: n.name, file: n.file, path: p });
        walk(n.children, p);
      }
    })(roots || [], []);
    return leaves;
  }

  return { splitList, parsePhotoToken, parsePhotos, formatPhoto, photoPhotographer, normalizeStation, normalizeRoute, parseRoute, serializeRoute, parseIndex, serializeIndex, flattenIndex, serializeIndexRows, newStation, resolveTransfer, collectLeaves, toCount, parseCover, formatCover, routeProgress, parseProgress, normalizeCoverFile, coverPhotoPath };
})();

if (typeof module !== "undefined" && module.exports) module.exports = EkimeihyoData;
