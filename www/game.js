/* Word Runners – game chạy đám đông, nói đúng từ tiếng Anh để chọn cổng.
   Chạy trong trình duyệt (Web Speech API) hoặc trong app Android (cầu nối AndroidSpeech / AndroidTTS). */
(function () {
  "use strict";

  // ---------- Cấu hình màn ----------
  var LEVELS = [
    { n: 1, name: "Khởi động", desc: "6 cổng · 6 giây mỗi cổng", gates: 6, time: 6.0, boss: 3, pool: 8 },
    { n: 2, name: "Tăng tốc", desc: "8 cổng · 4,5 giây mỗi cổng", gates: 8, time: 4.5, boss: 4, pool: 99 },
    { n: 3, name: "Thử thách", desc: "10 cổng · 3,5 giây mỗi cổng", gates: 10, time: 3.5, boss: 5, pool: 99 }
  ];
  var TOPICS = window.TOPICS || [];

  // ---------- Lưu tiến độ ----------
  var Store = {
    key: "wordrunners.v1",
    data: null,
    load: function () {
      try { this.data = JSON.parse(localStorage.getItem(this.key)) || {}; } catch (e) { this.data = {}; }
      var d = this.data;
      d.stars = d.stars || {}; d.words = d.words || {};
      if (!d.mode) d.mode = "read";
      if (d.tap === undefined) d.tap = true;
      if (d.sound === undefined) d.sound = true;
      // trong app robot đã có nhạc nền riêng nên mặc định tắt nhạc của game
      if (d.music === undefined) d.music = !window.MaiCa;
      if (d.hint === undefined) d.hint = true;
    },
    save: function () { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) {} },
    totalStars: function () { var s = 0, k; for (k in this.data.stars) s += this.data.stars[k]; return s; },
    levelStars: function (tid, n) { return this.data.stars[tid + "-" + n] || 0; },
    topicStars: function (tid) { var s = 0; for (var i = 1; i <= LEVELS.length; i++) s += this.levelStars(tid, i); return s; },
    word: function (en, ok) {
      var w = this.data.words[en] || (this.data.words[en] = { ok: 0, miss: 0 });
      if (ok) w.ok++; else w.miss++;
    }
  };

  // ---------- So khớp lời nói ----------
  var NUM = { "0": "zero", "1": "one", "2": "two", "3": "three", "4": "four", "5": "five", "6": "six", "7": "seven", "8": "eight", "9": "nine", "10": "ten", "11": "eleven", "12": "twelve", "20": "twenty", "100": "hundred" };
  var ALIAS = {
    eye: ["i", "ai", "aye"], two: ["to", "too"], four: ["for", "fore"], eight: ["ate"], one: ["won"],
    right: ["write", "alright", "rite"], write: ["right", "rite"], sea: ["see", "c"], bee: ["be", "b"],
    pear: ["pair", "pare", "bear"], ant: ["aunt"], sun: ["son"], hair: ["hare"], nose: ["knows", "no's"],
    flower: ["flour"], blue: ["blew"], bear: ["bare"], "ice cream": ["icecream", "i scream"],
    "teddy bear": ["teddy"], "yo-yo": ["yoyo", "yo yo"], up: ["op", "app"], in: ["inn"], go: ["goal", "gold"],
    pea: ["p"], peas: ["peace", "pees"], tea: ["t"], hundred: ["a hundred", "one hundred"],
    cat: ["kat", "cut"], car: ["cart"], whale: ["wail", "well"], seal: ["ceil"], red: ["read"],
    read: ["red", "reed"], hot: ["hut", "hat"], hat: ["head"], dog: ["dock", "doug"], pen: ["pan"],
    egg: ["eg", "ag"], arm: ["um"], ear: ["here", "year"], leg: ["lake", "lag"], fox: ["fax", "folks"],
    sheep: ["ship"], ship: ["sheep"], bike: ["bikes", "bye"], fly: ["fried"], duck: ["dark", "dock"]
  };
  function norm(s) {
    s = (s || "").toLowerCase().replace(/[’'`]/g, "").replace(/-/g, " ").replace(/[^a-z0-9 ]/g, " ");
    return s.split(/\s+/).filter(Boolean).map(function (t) { return NUM[t] || t; }).join(" ");
  }
  function lev(a, b) {
    var m = a.length, n = b.length, i, j, prev, cur = [];
    for (j = 0; j <= n; j++) cur[j] = j;
    for (i = 1; i <= m; i++) {
      prev = cur.slice(); cur[0] = i;
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    return cur[n];
  }
  // điểm 0..1: lời nói "text" khớp từ "word" đến đâu
  function wordScore(text, word) {
    var t = norm(text), w = norm(word);
    if (!t || !w) return 0;
    var toks = t.split(" "), wt = w.split(" ").length, best = 0, i;
    var aliases = (ALIAS[word] || []).map(norm);
    if ((" " + t + " ").indexOf(" " + w + " ") >= 0) return 1;
    if (t.replace(/ /g, "").indexOf(w.replace(/ /g, "")) >= 0 && w.length >= 4) return 1;
    for (i = 0; i < aliases.length; i++) if ((" " + t + " ").indexOf(" " + aliases[i] + " ") >= 0) return 0.9;
    for (i = 0; i + wt <= toks.length; i++) {
      var piece = toks.slice(i, i + wt).join(" ");
      if (piece === w + "s" || piece === w + "es") { best = Math.max(best, 0.95); continue; }
      if (w.length <= 3) continue; // từ ngắn: chỉ nhận đúng hẳn
      var sim = 1 - lev(piece, w) / Math.max(piece.length, w.length);
      if (sim > best) best = sim;
    }
    var need = w.length <= 5 ? 0.75 : 0.7;
    return best >= need ? best : 0;
  }
  // list: các câu máy nghe được; cands: các từ đích. Trả về {idx, score, heard} hoặc null
  function matchSpeech(list, cands) {
    var scores = cands.map(function () { return 0; }), heard = "";
    list.forEach(function (txt) {
      cands.forEach(function (c, i) {
        var s = wordScore(txt, c);
        if (s > scores[i]) { scores[i] = s; heard = txt; }
      });
    });
    var bi = -1, bs = 0, second = 0;
    scores.forEach(function (s, i) { if (s > bs) { second = bs; bs = s; bi = i; } else if (s > second) second = s; });
    if (bi < 0 || bs === 0) return null;
    if (cands.length > 1 && second >= bs) return null; // nói cả hai từ: chưa chọn
    return { idx: bi, score: bs, heard: heard };
  }

  // ---------- Nhận giọng nói ----------
  var Speech = {
    mode: "none", active: false, handler: null, running: false, rec: null, failed: false,
    init: function () {
      if (window.AndroidSpeech) {
        this.mode = "native";
        window.__speech = this._native.bind(this);
        try { if (!window.AndroidSpeech.available()) this.failed = true; } catch (e) {}
        return;
      }
      var R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!R) { this.mode = "none"; return; }
      this.mode = "web";
      var self = this, rec = new R();
      rec.lang = "en-US"; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 5;
      rec.onresult = function (e) {
        var list = [], fin = false;
        for (var i = e.resultIndex; i < e.results.length; i++) {
          var r = e.results[i];
          for (var j = 0; j < r.length; j++) list.push(r[j].transcript);
          if (r.isFinal) fin = true;
        }
        self._emit(list, fin);
      };
      rec.onend = function () { self.running = false; self._restart(); };
      rec.onerror = function (e) {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") { self.failed = true; self.active = false; UI.speechProblem(); }
      };
      this.rec = rec;
    },
    available: function () { return this.mode !== "none" && !this.failed; },
    listen: function (handler) {
      this.handler = handler; this.active = true;
      if (!this.available()) return;
      Music.duck("mic", true);
      this._start();
    },
    stop: function () {
      this.active = false; this.handler = null;
      Music.duck("mic", false);
      if (this.mode === "native") { try { window.AndroidSpeech.stop(); } catch (e) {} }
      else if (this.mode === "web" && this.running) { try { this.rec.abort(); } catch (e) {} }
    },
    _start: function () {
      if (this.mode === "native") { try { window.AndroidSpeech.start("en-US"); } catch (e) {} return; }
      if (this.mode === "web" && !this.running) {
        try { this.rec.start(); this.running = true; } catch (e) {}
      }
    },
    _restart: function () {
      var self = this;
      if (self.active) setTimeout(function () { if (self.active) self._start(); }, 120);
    },
    _emit: function (list, fin) { if (this.handler) this.handler(list, fin); },
    // gọi từ Java: type = partial | results | end | error | ready | denied
    _native: function (type, payload) {
      if (type === "partial" || type === "results") {
        var list = [];
        try { list = JSON.parse(payload); } catch (e) {}
        this._emit(list, type === "results");
        if (type === "results") this._restart();
      } else if (type === "error") {
        if (payload === "denied") { this.failed = true; this.active = false; UI.speechProblem(); return; }
        if (payload === "unavailable") { this.failed = true; this.active = false; UI.speechProblem(); return; }
        this._restart();
      } else if (type === "ready") {
        UI.micState(true);
      }
    }
  };

  // ---------- Đọc mẫu (TTS) ----------
  var TTS = {
    speak: function (text, rate) {
      Music.duck("tts", true, 700 + String(text).length * 90);
      if (window.VoiceFile && VoiceFile.play(text, function () { TTS.speak(text, rate); })) return;
      if (window.AndroidTTS) { try { window.AndroidTTS.speak(text, "en-US", rate || 0.85); } catch (e) {} return; }
      if (!window.speechSynthesis) return;
      try {
        speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(text);
        u.lang = "en-US"; u.rate = rate || 0.85;
        speechSynthesis.speak(u);
      } catch (e) {}
    }
  };

  // ---------- Âm thanh (www/audio.js) ----------
  // Sfx.x(...) gọi hiệu ứng x; thiếu audio.js thì bỏ qua.
  var Sfx = {};
  ["good", "bad", "tap", "ui", "whoosh", "gain", "splash", "gong", "shatter", "clash", "tick", "star", "win", "lose"].forEach(function (k) {
    Sfx[k] = function (a) { var A = window.WRAudio; if (A) A.fx[k](a); };
  });
  var Music = {
    play: function (name) { if (window.WRAudio) window.WRAudio.music(name); },
    duck: function (key, on, ms) { if (window.WRAudio) window.WRAudio.duck(key, on, ms); },
    apply: function () { var A = window.WRAudio; if (A) { A.setSound(Store.data.sound); A.setMusic(Store.data.music); } }
  };

  // ---------- Tiện ích ----------
  // Robot Mai Ca: khi game chạy trong app "Bạn Robot", báo sự kiện để robot khen, động viên, cử động. Chạy riêng thì bỏ qua.
  function maiCa(k, tu) { try { if (window.MaiCa) window.MaiCa.suKien(k, tu || ""); } catch (e) {} }
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function wordObj(w) { return { en: w[0], vi: w[1], pic: w[2] }; }
  function fmtSec(s) { return s.toFixed(1).replace(".", ","); }
  function starStr(n, max) { var s = ""; for (var i = 0; i < max; i++) s += i < n ? "★" : '<span class="off">★</span>'; return s; }

  // ---------- Giao diện ----------
  var UI = {
    screen: "home", topic: null,
    show: function (name) {
      document.querySelectorAll(".screen").forEach(function (s) { s.classList.remove("active"); });
      $("scr-" + name).classList.add("active");
      this.screen = name;
      if (name === "home" || name === "topic") Music.play("menu");
    },
    renderHome: function () {
      $("home-stars").textContent = Store.totalStars();
      var nWords = 0;
      TOPICS.forEach(function (t) { nWords += t.words.length; });
      $("topic-count").textContent = "(" + TOPICS.length + " chủ đề · " + nWords + " từ)";
      $("mode-read").setAttribute("aria-pressed", Store.data.mode === "read");
      $("mode-trans").setAttribute("aria-pressed", Store.data.mode === "trans");
      var html = "";
      TOPICS.forEach(function (t, i) {
        var st = Store.topicStars(t.id);
        html += '<button class="topic' + (st ? " done" : "") + '" data-topic="' + i + '">' +
          '<span class="ti" aria-hidden="true">' + t.icon + '</span><span><b>' + esc(t.en) + '</b><span class="sub">' + esc(t.vi) +
          ' · ' + t.words.length + ' từ</span><span class="tstars">★ ' + st + '/' + (LEVELS.length * 3) + '</span></span></button>';
      });
      $("topic-grid").innerHTML = html;
      var w = $("speech-warning");
      if (!Speech.available()) {
        w.textContent = Speech.mode === "none"
          ? "Thiết bị hoặc trình duyệt này chưa nghe được giọng nói. Con vẫn chơi được bằng cách chạm vào cổng."
          : "Chưa dùng được micro. Hãy cho phép micro trong cài đặt máy; trong lúc đó con chạm vào cổng để chọn.";
        w.classList.remove("hidden");
      } else w.classList.add("hidden");
    },
    openTopic: function (i) {
      var t = TOPICS[i]; this.topic = i;
      $("tp-icon").textContent = t.icon; $("tp-page").textContent = i + 2; $("tp-en").textContent = t.en; $("tp-vi").textContent = t.vi + " · " + t.words.length + " từ";
      var html = "";
      LEVELS.forEach(function (L, k) {
        var st = Store.levelStars(t.id, L.n);
        var locked = k > 0 && Store.levelStars(t.id, L.n - 1) === 0;
        html += '<button class="level" data-level="' + k + '"' + (locked ? " disabled" : "") + '><span class="ln">' + (locked ? "🔒" : L.n) +
          '</span><span><b>Màn ' + L.n + ' · ' + L.name + '</b><small>' + (locked ? "Qua màn " + (L.n - 1) + " để mở" : L.desc) +
          '</small></span><span class="lstars">' + starStr(st, 3) + '</span></button>';
      });
      $("level-list").innerHTML = html;
      var wl = "";
      t.words.forEach(function (w, k) {
        wl += '<button class="word" data-word="' + k + '"><span class="wp" aria-hidden="true">' + w[2] + '</span><b>' + esc(w[0]) + '</b><small>' + esc(w[1]) + '</small></button>';
      });
      $("word-list").innerHTML = wl;
      this.show("topic");
    },
    speechProblem: function () { this.micState(false); },
    micState: function (on) {
      var m = document.querySelector("#panel .mic");
      if (m) { m.classList.toggle("on", !!on); m.classList.toggle("off", !on); }
    },
    toast: function (big, small, cls) {
      var t = $("toast");
      t.className = "toast " + (cls || "");
      t.innerHTML = "<b>" + esc(big) + "</b>" + (small ? "<span>" + esc(small) + "</span>" : "");
      clearTimeout(this._tt);
      this._tt = setTimeout(function () { t.classList.add("hidden"); }, 1400);
    }
  };

  // ---------- Trò chơi ----------
  var cv, ctx, W = 0, H = 0, DPR = 1, U = 1;
  var G = null; // trạng thái màn đang chơi
  var D0 = 18;  // khoảng cách cổng xuất hiện (tính lại theo màn hình trong layout)
  var S = 48;   // số px ứng với 1 đơn vị trong thế giới

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2.5);
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    U = Math.min(W, 560) / 390;
    S = Math.min(W, 560) / 8.4;
  }
  // Phép chiếu xiên kiểu sa bàn: z (phía trước) đi lên và lệch phải, h là độ cao
  var KZX = 0.12, KZY = 0.5, KH = 0.82, R = 2.2, WL = -0.7;
  function layout() {
    if (G && G.lock) { D0 = G.lock.D0; return G.lock; }
    var ph = $("panel").offsetHeight || 220;
    var Yp = Math.max(H * 0.45, H - ph - 30 * U);
    var top = 92 * U;
    D0 = Math.max(10, (Yp - top) / (S * KZY) - 3);
    if (!isFinite(D0)) D0 = 18;
    return { Yp: Yp, cx: W / 2 - D0 * S * KZX * 0.5, top: top };
  }
  function P3(x, z, h, L) { return [L.cx + x * S + z * S * KZX, L.Yp - z * S * KZY - h * S * KH]; }
  function project(d, L) { var p = P3(0, d, 0, L); return { x: p[0], y: p[1], s: 1 }; }

  function buildPairs(topic, lvl) {
    var pool = topic.words.slice(0, Math.min(lvl.pool, topic.words.length)).map(wordObj);
    var bag = [], pairs = [], i;
    function next(avoid) {
      if (!bag.length) bag = shuffle(pool.slice());
      for (var k = 0; k < bag.length; k++) if (!avoid || (bag[k].en !== avoid.en && bag[k].pic !== avoid.pic)) return bag.splice(k, 1)[0];
      return bag.shift();
    }
    for (i = 0; i < lvl.gates; i++) {
      var a = next(null), b = next(a);
      // từ dài hơn (khó hơn) được thưởng nhiều hơn
      var hardFirst = a.en.length > b.en.length;
      var small = 4 + lvl.n * 2 + Math.floor(Math.random() * 3);
      var easyR = { op: "+", v: small }, hardR = { op: "+", v: small * 2 };
      pairs.push({ words: [a, b], rewards: hardFirst ? [hardR, easyR] : [easyR, hardR], hard: hardFirst ? 0 : 1 });
    }
    return { pairs: pairs, pool: pool };
  }

  function startLevel(topicIdx, levelIdx) {
    var topic = TOPICS[topicIdx], lvl = LEVELS[levelIdx];
    maiCa("bat_dau", topic.id);
    var built = buildPairs(topic, lvl);
    G = {
      topicIdx: topicIdx, levelIdx: levelIdx, topic: topic, lvl: lvl, mode: Store.data.mode,
      pairs: built.pairs, pool: built.pool, pi: -1, pair: null,
      crowd: 10, shown: 10, lane: 0, laneX: 0, timeLimit: lvl.time, fast: 0,
      phase: "run", wait: 1.2, scroll: 0, t: 0, paused: false,
      pops: [], enemy: 0, enemyD: 60, fallen: [], parts: [], shake: 0, flash: null, dustT: 0, tickT: 0, streak: 0,
      stats: { voice: 0, tap: 0, miss: 0, times: [], ok: {}, bad: {} }
    };
    $("hud-title").textContent = "Màn " + lvl.n + " · " + topic.en + (G.mode === "trans" ? " · Dịch từ" : "");
    UI.show("game");
    Music.play("run");
    resize();
    panelRun("Chuẩn bị chạy", false);
    G.lock = null; var L0 = layout(); G.lock = { Yp: L0.Yp, cx: L0.cx, top: L0.top, D0: D0 };
    updateHud();
    last = 0;
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function updateHud() {
    $("hud-crowd").textContent = G.crowd;
    var done = Math.max(0, G.pi + (G.pair ? 0 : 1));
    var prog = G.phase === "run" ? done / (G.pairs.length + 1) : 1;
    $("hud-progress").style.width = Math.round(prog * 100) + "%";
  }

  function gateLabel(w) { return G.mode === "trans" ? w.vi : w.en; }

  // --- panel khi chạy ---
  function panelRun(prompt, listening, words) {
    var canTap = Store.data.tap || !Speech.available();
    var cards = [0, 1].map(function (i) {
      var w = words && words[i];
      return '<button class="pick pick' + i + '" data-pick="' + i + '"' + (w && canTap ? "" : " disabled") + '><span class="pk-pic">' + (w ? w.pic : "·") +
        '</span><span class="pk-word">' + (w ? esc(gateLabel(w)) : "…") + '</span><span class="pk-side">' + (i === 0 ? "◂ TRÁI" : "PHẢI ▸") + '</span></button>';
    }).join("");
    $("panel").innerHTML =
      '<div class="plate">' + esc(prompt) + '</div>' +
      '<div class="picks">' + cards + '</div>' +
      '<div class="listen"><button class="mic ' + (listening && Speech.available() ? "on" : "off") + '" id="p-mic" aria-label="Micro">🎤</button>' +
      '<div class="heard"><small id="p-hstate">' + (Speech.available() ? (listening ? "ĐANG NGHE…" : "MICRO") : "CHẠM ĐỂ CHỌN") + '</small><b id="p-heard">' + (listening ? "…" : "") + '</b></div>' +
      '<div class="clock"><span id="p-sec">–</span><div class="timer"><div id="p-timer"></div></div></div></div>' +
      '<p class="hint" id="p-prompt">' + (Speech.available() ? (canTap ? "Nói từ trên cổng. Không nói được thì chạm vào thẻ." : "Nói to, rõ từng âm nhé.") : "Chạm vào thẻ để chọn cổng.") + '</p>';
  }

  function spawnPair() {
    G.pi++;
    var pr = G.pairs[G.pi];
    G.pair = { words: pr.words, rewards: pr.rewards, hard: pr.hard, d: D0, chosen: -1, how: null, born: G.t, resolved: false };
    var a = gateLabel(pr.words[0]), b = gateLabel(pr.words[1]);
    panelRun(G.mode === "trans" ? "Nói bằng tiếng Anh" : "Nói tên cổng muốn đi", true, pr.words);
    Sfx.whoosh();
    G.tickT = 0;
    var cands = [pr.words[0].en, pr.words[1].en];
    Speech.listen(function (list, fin) {
      if (!G || !G.pair || G.pair.chosen >= 0) return;
      if (list.length) { var h = $("p-heard"); if (h) h.textContent = "“" + list[0] + "”"; }
      var m = matchSpeech(list, cands);
      if (m) choose(m.idx, "voice", m.heard);
    });
    updateHud();
  }

  function choose(i, how, heard) {
    var P = G.pair;
    if (!P || P.chosen >= 0 || P.d <= 0.3) return;
    P.chosen = i; P.how = how;
    G.lane = i === 0 ? -1 : 1;
    Speech.stop();
    var used = G.t - P.born, w = P.words[i];
    if (how === "voice") {
      G.stats.voice++; G.stats.times.push(used); G.stats.ok[w.en] = w; Store.word(w.en, true);
      G.streak++;
      UI.toast(w.en + "!", G.streak >= 3 ? "🔥 " + G.streak + " cổng liền · giỏi quá!" : (G.mode === "trans" ? w.vi + " = " + w.en + " · chuẩn rồi" : "Chuẩn rồi, " + (i === 0 ? "rẽ trái" : "rẽ phải") + " nào"), "");
      Sfx.good();
      maiCa("dung", w.en);
      var Lg = layout(), gm = gateMid(i, P, Lg, 2.5);
      burst(gm[0], gm[1], 26, { colors: ["#F7D774", "#FFFFFF", COL.acc[i], "#F08A3C"], shape: "spark", speed: 230, up: 60 });
      G.flash = { x: gm[0], y: gm[1], t: 0, color: COL.acc[i] };
      if (used < Math.min(1.8, G.timeLimit * 0.4)) { var pn = P3(i === 0 ? -1.1 : 1.1, 1.0, 2.8, Lg); pop("Nhanh!", pn[0], pn[1], "#9FE3D6"); }
      // trả lời nhanh liên tiếp thì rút ngắn thời gian
      if (used < G.timeLimit * 0.5) { G.fast++; if (G.fast >= 2) { G.timeLimit = Math.max(G.lvl.time * 0.6, G.timeLimit * 0.9); G.fast = 0; } } else G.fast = 0;
    } else {
      G.stats.tap++;
      UI.toast(w.en, "Con chọn bằng tay. Lần sau thử nói nhé!", "blue");
      Sfx.tap();
      var Lt = layout(), gt = gateMid(i, P, Lt, 2.5);
      burst(gt[0], gt[1], 10, { colors: ["#C9B8FF", "#FFFFFF"], shape: "dot", speed: 140, up: 30 });
    }
    var hs = $("p-hstate"), hb = $("p-heard"), mic = $("p-mic");
    if (hs) hs.textContent = how === "voice" ? "CON ĐÃ NÓI" : "CON ĐÃ CHỌN";
    if (hb) hb.textContent = w.en + (how === "voice" ? " ✓" : "");
    if (mic) { mic.classList.remove("on"); mic.classList.add("off"); }
    var pc = document.querySelector(".pick" + i); if (pc) pc.classList.add("chosen");
    var po = document.querySelector(".pick" + (1 - i)); if (po) po.classList.add("dim");
    var pp = $("p-prompt"); if (pp) pp.textContent = (how === "voice" ? "Nói trong " : "Chọn trong ") + fmtSec(used) + " giây";
  }

  function resolvePair() {
    var P = G.pair, L = layout();
    P.resolved = true;
    if (P.chosen >= 0) {
      var r = P.rewards[P.chosen], before = G.crowd;
      G.crowd = r.op === "×" ? G.crowd * r.v : G.crowd + r.v;
      var pp0 = P3(G.lane * R * 0.5, 0.5, 2.2, L); pop("+" + (G.crowd - before), pp0[0], pp0[1], "#F7D774");
      Sfx.gain(G.crowd - before);
      var pc0 = P3(G.laneX, 0, 0.3, L);
      burst(pc0[0], pc0[1], 18, { colors: ["#F07A2E", "#FFF4DE", "#F7D774"], shape: "conf", speed: 170, up: 120 });
      G.pair = null; G.wait = 0.9; G.lane = 0;
      updateHud();
    } else {
      // không kịp: đâm vào rào giữa
      Speech.stop();
      var loss = Math.min(G.crowd - 1, Math.max(1, Math.round(G.crowd * 0.15)));
      G.crowd -= loss; G.stats.miss++;
      P.words.forEach(function (w) { G.stats.bad[w.en] = w; Store.word(w.en, false); });
      G.fast = 0;
      G.timeLimit = Math.min(G.lvl.time * 1.5, G.timeLimit * 1.15);
      G.streak = 0;
      for (var k = 0; k < Math.min(loss, 6); k++) { var fp = P3((Math.random() - 0.5) * 1.6, 0.4 + Math.random() * 0.4, 0, L); G.fallen.push({ x: fp[0], y: fp[1], t: 0, sp: false }); }
      var pm0 = P3(0.6, 0.6, 2.4, L); pop("−" + loss, pm0[0], pm0[1], "#F3AFC0");
      var pb = P3(0, 0.5, 1.2, L);
      burst(pb[0], pb[1], 16, { colors: ["#E8DCBC", "#C7B08C", "#A28B6C"], shape: "shard", speed: 200, up: 80 });
      G.shake = 0.45;
      Sfx.bad();
      maiCa("sai", P.words[0].en);
      updateHud();
      showMiss(P);
    }
  }

  function showMiss(P) {
    G.paused = true;
    var a = P.words[0], b = P.words[1];
    $("panel").innerHTML =
      '<p class="prompt">Hết giờ rồi! Không sao đâu.</p>' +
      '<p class="hint" style="margin-top:-6px">Nghe cách nói rồi thử ở cổng sau nhé.</p>' +
      '<div class="answer g"><span class="ap">' + a.pic + '</span><div><small>' + esc(a.vi) + ' =</small><b>' + esc(a.en) + '</b></div><button class="speak" data-say="' + esc(a.en) + '" aria-label="Nghe từ ' + esc(a.en) + '">🔊</button></div>' +
      '<div class="answer b"><span class="ap">' + b.pic + '</span><div><small>' + esc(b.vi) + ' =</small><b>' + esc(b.en) + '</b></div><button class="speak" data-say="' + esc(b.en) + '" aria-label="Nghe từ ' + esc(b.en) + '">🔊</button></div>' +
      '<p class="hint">⏱ Cổng sau con có ' + fmtSec(G.timeLimit) + ' giây.</p>' +
      '<button class="btn primary" id="p-continue">Chạy tiếp</button>';
    TTS.speak(a.en);
    setTimeout(function () { if (G && G.paused) TTS.speak(b.en); }, 1300);
  }

  function continueRun() {
    G.paused = false; G.pair = null; G.wait = 0.6; G.lane = 0;
    panelRun("Chạy tiếp nào", false);
  }

  // --- trận cuối màn ---
  function startBoss() {
    G.phase = "boss-in";
    G.enemyStart = G.crowd + 5 + G.lvl.n * 3;
    G.enemy = G.enemyStart;
    G.enemyD = D0;
    var words = shuffle(G.pool.slice()).slice(0, G.lvl.boss);
    G.boss = { words: words, k: -1, res: [], t0: 0, limit: G.lvl.time + 2, hit: Math.round(G.enemyStart * 0.6 / words.length), hintShown: false };
    Speech.stop();
    Music.play("boss"); Sfx.gong(); G.shake = 0.6;
    $("panel").innerHTML = '<p class="prompt">Đội bạn xuất hiện!</p><p class="hint">Chuẩn bị thử thách tốc độ…</p>';
    updateHud();
  }

  function bossPanel() {
    var B = G.boss, cols = B.words.length;
    var tiles = "";
    B.words.forEach(function (w, i) {
      var cls = i < B.k ? (B.res[i] ? "ok" : "no") : (i === B.k ? "cur" : "");
      var label = i < B.k ? esc(w.en) : (i === B.k && B.hintShown && Store.data.hint ? esc(w.en) : "?");
      var st = i < B.k ? (B.res[i] ? "✓ Đúng" : "Bỏ qua") : (i === B.k ? "Đang nghe" : "Tiếp theo");
      tiles += '<div class="tile ' + cls + '"><span class="tp">' + w.pic + '</span><b>' + label + '</b><span>' + st + '</span></div>';
    });
    var useVoice = Speech.available();
    var choices = "";
    if (!useVoice) {
      var w = B.words[B.k], other = shuffle(G.pool.filter(function (x) { return x.en !== w.en; }))[0] || w;
      var opts = shuffle([w, other]);
      choices = '<div class="choices">' + opts.map(function (o) { return '<button class="btn choice" data-boss="' + esc(o.en) + '">' + esc(o.en) + '</button>'; }).join("") + '</div>';
    }
    $("panel").innerHTML =
      '<div class="plate">Thử thách tốc độ</div>' +
      '<p class="hint">Nhìn hình, nói tên tiếng Anh. Mỗi từ đúng hạ ' + B.hit + ' quái pha lê.</p>' +
      '<div class="boss-tiles" style="grid-template-columns:repeat(' + cols + ',minmax(0,1fr))">' + tiles + '</div>' +
      (useVoice ? '<div class="listen"><button class="mic on" aria-label="Micro">🎤</button><div class="heard"><small>ĐANG NGHE…</small><b id="p-heard">…</b></div></div>' : choices) +
      '<div class="timer"><div id="p-timer"></div></div>';
  }

  function bossNext() {
    var B = G.boss;
    B.k++;
    Speech.stop();
    if (B.k >= B.words.length) { G.phase = "fight"; G.fightT = 0; $("panel").innerHTML = '<p class="prompt">Xông lên!</p><p class="hint">Hai đội đang đấu…</p>'; return; }
    B.t0 = G.t; B.hintShown = false;
    bossPanel();
    var w = B.words[B.k];
    Speech.listen(function (list) {
      if (!G || G.phase !== "boss" || G.boss.k !== B.k) return;
      if (list.length) { var h = $("p-heard"); if (h) h.textContent = "“" + list[0] + "”"; }
      var m = matchSpeech(list, [w.en]);
      if (m) bossAnswer(true, true);
    });
  }

  function bossAnswer(ok, voice) {
    var B = G.boss, w = B.words[B.k], L = layout();
    if (B.res.length > B.k) return;
    B.res.push(ok);
    if (ok) {
      G.enemy = Math.max(0, G.enemy - B.hit);
      if (voice) { G.stats.voice++; G.stats.times.push(G.t - B.t0); } else G.stats.tap++;
      G.stats.ok[w.en] = w; Store.word(w.en, true);
      var e = project(G.enemyD, L);
      pop("−" + B.hit, e.x + 50 * U, e.y - 50 * U, "#C9B8FF");
      UI.toast(w.en + "!", "Hạ " + B.hit + " người đội bạn", "");
      Sfx.good(); Sfx.shatter();
      burst(e.x, e.y - 14 * U, 30, { colors: ["#9A8BD3", "#62529F", "#C9B8FF", "#FFF7C9"], shape: "shard", speed: 260, up: 120 });
      G.shake = 0.25;
      maiCa("dung", w.en);
    } else {
      G.stats.miss++; G.stats.bad[w.en] = w; Store.word(w.en, false);
      UI.toast(w.en, w.vi + " – nghe nhé", "dark");
      Sfx.bad();
      maiCa("sai", w.en);
      TTS.speak(w.en);
    }
    updateHud();
    G.bossWait = ok ? 0.7 : 1.6;
  }

  function finishLevel(win) {
    Speech.stop();
    G.phase = "done";
    var S = G.stats, total = G.pairs.length + G.boss.words.length;
    var speechOk = Speech.available();
    var good = speechOk ? S.voice + S.tap * 0.5 : S.voice + S.tap;
    var ratio = good / total, stars = 0;
    if (win) stars = ratio >= 0.85 ? 3 : ratio >= 0.55 ? 2 : 1;
    var key = G.topic.id + "-" + G.lvl.n, prev = Store.levelStars(G.topic.id, G.lvl.n);
    var earned = Math.max(0, stars - prev);
    if (stars > prev) Store.data.stars[key] = stars;
    Store.save();
    Music.play(null);
    if (win) {
      Sfx.win();
      for (var c = 0; c < 70; c++) G.parts.push({ x: Math.random() * W, y: -10 - Math.random() * H * 0.5, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 90, g: 40,
        life: 2.6 + Math.random(), t: 0, size: (5 + Math.random() * 5) * U, color: ["#F07A2E", "#F7D774", "#2A9D8F", "#8A63D2", "#FFFFFF", "#F3AFC0"][c % 6], shape: "conf", rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10 });
    } else Sfx.lose();
    maiCa(win ? "thang" : "thua");
    setTimeout(function () { showResult(win, stars, earned); }, win ? 1500 : 1000);
  }

  function showResult(win, stars, earned) {
    var S = G.stats;
    $("rs-stars").innerHTML = [0, 1, 2].map(function (i) { return '<span class="pop ' + (i === 1 ? "mid " : "") + (i < stars ? "" : "off") + '" style="animation-delay:' + (0.25 + i * 0.35) + 's">★</span>'; }).join("");
    for (var si = 0; si < stars; si++) (function (k) { setTimeout(function () { if (UI.screen === "result") Sfx.star(k); }, 250 + k * 350); })(si);
    setTimeout(function () { if (UI.screen === "result") Music.play("menu"); }, 2400);
    $("rs-title").textContent = win ? "Qua màn " + G.lvl.n + " rồi!" : "Suýt nữa thôi!";
    $("rs-sub").textContent = win ? "Đội con thắng với " + Math.max(1, G.crowd) + " người còn lại." : "Đội bạn đông hơn. Luyện từ rồi thử lại nhé!";
    var okList = Object.keys(S.ok), badList = Object.keys(S.bad).filter(function (k) { return !S.ok[k]; });
    $("rs-correct").textContent = (S.voice + S.tap) + "/" + (G.pairs.length + G.boss.words.length);
    var avg = S.times.length ? S.times.reduce(function (a, b) { return a + b; }, 0) / S.times.length : 0;
    $("rs-speed").textContent = S.times.length ? fmtSec(avg) + " s" : "–";
    $("rs-earned").textContent = "+" + earned;
    $("rs-good").innerHTML = okList.length ? okList.map(function (k) { return '<span class="chip">' + esc(k) + '</span>'; }).join("") : '<span class="muted small">Chưa có từ nào, cố lên nhé!</span>';
    $("rs-miss-card").classList.toggle("hidden", !badList.length);
    $("rs-miss").innerHTML = badList.map(function (k) {
      var w = S.bad[k];
      return '<div class="answer b"><span class="ap">' + w.pic + '</span><div><b>' + esc(w.en) + '</b><small>' + esc(w.vi) + '</small></div><button class="speak" data-say="' + esc(w.en) + '" aria-label="Nghe từ ' + esc(w.en) + '">🔊</button></div>';
    }).join("");
    var hasNext = win && G.levelIdx < LEVELS.length - 1;
    $("rs-next").textContent = hasNext ? "Màn tiếp theo" : (win ? "Chọn chủ đề khác" : "Thử lại");
    $("rs-next").dataset.act = hasNext ? "next" : (win ? "topics" : "retry");
    UI.show("result");
  }

  // ---------- Vòng lặp ----------
  var raf = 0, last = 0;
  function loop(ts) {
    raf = requestAnimationFrame(loop);
    if (UI.screen !== "game" || !G) { last = 0; return; }
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    if (!G.paused && !$("pause").classList.contains("hidden")) dt = 0;
    if (!G.paused) update(dt); else updateFx(dt);
    draw(dt);
  }

  function speedNow() { return D0 / G.timeLimit; }

  function update(dt) {
    if (!(dt >= 0)) dt = 0;
    G.t += dt;
    if (!isFinite(G.scroll)) G.scroll = 0;
    if (G.pair && !isFinite(G.pair.d)) G.pair.d = D0;
    var L = layout();
    if (G.phase === "run") {
      G.scroll += speedNow() * dt;
      if (G.pair) {
        G.pair.d -= speedNow() * dt;
        var frac = Math.max(0, G.pair.d / D0);
        var tb = $("p-timer"), sec = $("p-sec");
        if (tb && G.pair.chosen < 0) { tb.style.width = (frac * 100) + "%"; tb.classList.toggle("low", frac < 0.35); }
        if (G.pair.chosen < 0 && frac < 0.35 && frac > 0) lowTimeTick(dt, frac < 0.18);
        if (sec && G.pair.chosen < 0) sec.textContent = fmtSec(frac * G.timeLimit) + "s";
        if (G.pair.d <= 0 && !G.pair.resolved) resolvePair();
      } else {
        G.wait -= dt;
        if (G.wait <= 0) {
          if (G.pi + 1 < G.pairs.length) spawnPair(); else startBoss();
        }
      }
    } else if (G.phase === "boss-in") {
      G.scroll += speedNow() * dt * 0.6;
      G.enemyD = Math.max(9, G.enemyD - 22 * dt);
      if (G.enemyD <= 9) { G.phase = "boss"; G.bossWait = 0; G.boss.k = -1; bossNext(); }
    } else if (G.phase === "boss") {
      var B = G.boss;
      if (G.bossWait > 0) { G.bossWait -= dt; if (G.bossWait <= 0) bossNext(); }
      else if (B.k >= 0 && B.k < B.words.length) {
        var el = G.t - B.t0, f = Math.max(0, 1 - el / B.limit);
        var tb2 = $("p-timer"); if (tb2) { tb2.style.width = (f * 100) + "%"; tb2.classList.toggle("low", f < 0.3); }
        if (f < 0.3 && f > 0 && G.bossWait <= 0) lowTimeTick(dt, f < 0.15);
        if (!B.hintShown && el > B.limit * 0.5 && Store.data.hint) { B.hintShown = true; bossPanel(); }
        if (el >= B.limit) bossAnswer(false, false);
      }
    } else if (G.phase === "fight") {
      G.fightT += dt;
      G.enemyD = Math.max(2, G.enemyD - 6 * dt);
      if (G.enemyD <= 3) {
        G.tick = (G.tick || 0) + dt;
        while (G.tick > 0.06 && G.enemy > 0 && G.crowd > 0) { G.tick -= 0.06; G.enemy--; G.crowd--; updateHud(); }
        G.clashT = (G.clashT || 0) + dt;
        if (G.clashT > 0.14 && G.enemy > 0 && G.crowd > 0) {
          G.clashT = 0; Sfx.clash(); G.shake = Math.max(G.shake, 0.12);
          var cp = P3((Math.random() - 0.5) * 1.6, G.enemyD * 0.5, 0.5, L);
          burst(cp[0], cp[1], 6, { colors: ["#FFFFFF", "#F7D774", "#C9B8FF"], shape: "spark", speed: 160, up: 50 });
        }
        if (G.enemy <= 0 || G.crowd <= 0) finishLevel(G.crowd > 0);
      }
    }
    // dịch chuyển đội sang làn đã chọn
    var target = G.lane * R * 0.5;
    G.laneX += (target - G.laneX) * Math.min(1, dt * 6);
    // số người hiển thị đuổi theo số thật
    if (G.shown !== G.crowd) G.shown += (G.crowd > G.shown ? 1 : -1) * Math.max(1, Math.round(Math.abs(G.crowd - G.shown) * 0.2));
    // bụi dưới chân đội khi đang chạy
    if (G.phase === "run" && G.crowd > 0) {
      G.dustT += dt;
      while (G.dustT > 0.09) {
        G.dustT -= 0.09;
        var dp = P3(G.laneX + (Math.random() - 0.5) * 1.4, -0.5 - Math.random() * 0.4, 0.05, L);
        G.parts.push({ x: dp[0], y: dp[1], vx: (Math.random() - 0.5) * 12, vy: 18 + Math.random() * 10, g: -30, life: 0.7, t: 0, size: (3 + Math.random() * 3) * U, color: "#FFF4DE", shape: "puff" });
      }
    }
    updateFx(dt);
  }

  // hạt, chữ nổi, người rơi, rung màn hình: vẫn chạy khi game dừng chờ (bảng "Hết giờ")
  function updateFx(dt) {
    G.pops = G.pops.filter(function (p) { p.t += dt; return p.t < 1.2; });
    var splashed = false;
    G.fallen = G.fallen.filter(function (f) {
      f.t += dt;
      if (!f.sp && f.t > 0.45) {
        f.sp = true; splashed = true;
        burst(f.x, f.y + 0.45 * 24 * U, 8, { colors: ["#E4F3FF", "#FFFFFF", "#7FB4F5"], shape: "dot", speed: 110, up: 140 });
      }
      return f.t < 1.5;
    });
    if (splashed) Sfx.splash();
    G.parts =G.parts.filter(function (p) {
      p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt;
      if (p.rot !== undefined) p.rot += p.vr * dt;
      return p.t < p.life;
    });
    if (G.parts.length > 400) G.parts.splice(0, G.parts.length - 400);
    G.shake = Math.max(0, G.shake - dt);
    if (G.flash) { G.flash.t += dt; if (G.flash.t > 0.6) G.flash = null; }
  }

  function pop(text, x, y, color) { G.pops.push({ text: text, x: x, y: y, color: color, t: 0 }); }

  // ---------- Hiệu ứng hình ----------
  function burst(x, y, n, o) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = o.speed * (0.35 + Math.random() * 0.65) * U;
      G.parts.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - (o.up || 0) * U, g: 320 * U,
        life: 0.6 + Math.random() * 0.5, t: 0, size: (3 + Math.random() * 4) * U, color: o.colors[i % o.colors.length], shape: o.shape,
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 14 });
    }
  }
  function gateMid(i, P, L, h) { return P3(i === 0 ? -1.25 : 1.25, Math.max(0, P.d) + 0.15, h, L); }
  function lowTimeTick(dt, urgent) {
    G.tickT -= dt;
    if (G.tickT <= 0) { Sfx.tick(urgent); G.tickT = urgent ? 0.25 : 0.5; }
  }
  function drawParts() {
    G.parts.forEach(function (p) {
      var k = p.t / p.life, a = Math.max(0, 1 - k);
      ctx.globalAlpha = p.shape === "puff" ? a * 0.55 : a;
      ctx.fillStyle = p.color;
      if (p.shape === "puff") { ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + k * 1.5), 0, 6.283); ctx.fill(); }
      else if (p.shape === "dot") { ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.6, 0, 6.283); ctx.fill(); }
      else {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot || 0);
        var s = p.size;
        if (p.shape === "conf") ctx.fillRect(-s * 0.6, -s * 0.3, s * 1.2, s * 0.6 * Math.abs(Math.cos(p.t * 8)) + 1);
        else if (p.shape === "shard") poly([[0, -s], [s * 0.7, s * 0.5], [-s * 0.5, s * 0.6]], p.color);
        else poly([[0, -s], [s * 0.35, 0], [0, s], [-s * 0.35, 0]], p.color);
        ctx.restore();
      }
    });
    ctx.globalAlpha = 1;
    if (G.flash) {
      var f = G.flash, q = f.t / 0.6;
      ctx.globalAlpha = Math.max(0, 1 - q);
      ctx.strokeStyle = "#FFFFFF"; ctx.lineWidth = 5 * U * (1 - q) + 1;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, (30 + q * 110) * U, (14 + q * 50) * U, 0, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = f.color; ctx.lineWidth = 3 * U * (1 - q) + 1;
      ctx.beginPath(); ctx.ellipse(f.x, f.y, (20 + q * 80) * U, (10 + q * 36) * U, 0, 0, 6.283); ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ---------- Vẽ: sa bàn đảo đa giác ----------
  var COL = {
    sea1: "#4A8FF0", sea2: "#2B5FD0", foam: "#E4F3FF",
    moss: "#AEBA63", moss2: "#BBC66F", cliff: "#D3828A", cliffD: "#A65E78", cliffLine: "#BC6B7E",
    stoneT: "#E8DCBC", stoneS: "#C7B08C", stoneE: "#A28B6C",
    pave: "#EADFBF", pave2: "#E0D2AC",
    tree: "#7C9A55", treeD: "#56723F", pink: "#F3AFC0", pinkD: "#D98AA2",
    team: "#F07A2E", teamD: "#B4521A", cream: "#FFF4DE",
    enemy: "#9A8BD3", enemyD: "#62529F", ink: "#1E2440",
    acc: ["#2A9D8F", "#8A63D2"]
  };
  var SEG = 3;
  function rnd(i, k) { var x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); }
  function poly(pts, fill) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }
  // khối hộp: x0..x1, z0..z1, đáy h0, đỉnh h1; thấy mặt trên, mặt trước (nam) và mặt phải (đông)
  function box(x0, x1, z0, z1, h0, h1, top, south, east, L) {
    var a = P3(x0, z0, h1, L), b = P3(x1, z0, h1, L), c = P3(x1, z1, h1, L), d = P3(x0, z1, h1, L);
    var a0 = P3(x0, z0, h0, L), b0 = P3(x1, z0, h0, L), c0 = P3(x1, z1, h0, L);
    if (east) poly([b0, c0, c, b], east);
    if (south) poly([a0, b0, b, a], south);
    if (top) poly([a, b, c, d], top);
  }
  function foam(x0, x1, z0, z1, L, t) {
    var e = 0.16 + Math.sin(t * 2.2 + x0 + z0) * 0.04;
    poly([P3(x0 - e, z0 - e, WL, L), P3(x1 + e, z0 - e, WL, L), P3(x1 + e, z1 + e, WL, L), P3(x0 - e, z1 + e, WL, L)], COL.foam);
  }
  function cone(x, z, h, r, L) {
    var tip = P3(x, z, h + r * 3.2, L), l = P3(x - r, z, h, L), m = P3(x + r * 0.15, z - r * 0.8, h, L), rgt = P3(x + r, z, h, L);
    poly([l, m, tip], COL.tree); poly([m, rgt, tip], COL.treeD);
  }
  function ballTree(x, z, h, r, L) {
    var p = P3(x, z, h, L), q = P3(x, z, h + r * 2.4, L);
    ctx.fillStyle = COL.cliffD; ctx.fillRect(p[0] - 1.5 * U, q[1], 3 * U, p[1] - q[1]);
    ctx.fillStyle = COL.pinkD; ctx.beginPath(); ctx.ellipse(q[0] + 2.5 * U, q[1] + 2 * U, r * S, r * S * 1.2, 0, 0, 6.283); ctx.fill();
    ctx.fillStyle = COL.pink; ctx.beginPath(); ctx.ellipse(q[0] - 1 * U, q[1], r * S * 0.86, r * S * 1.08, 0, 0, 6.283); ctx.fill();
  }
  function drawIsland(o, L, t) {
    foam(o.x0, o.x1, o.z0, o.z1, L, t);
    box(o.x0, o.x1, o.z0, o.z1, WL, o.h, COL.moss, COL.cliff, COL.cliffD, L);
    var hm = (WL + o.h) / 2, a = P3(o.x0, o.z0, hm, L), b = P3(o.x1, o.z0, hm - 0.12, L);
    ctx.strokeStyle = COL.cliffLine; ctx.lineWidth = 1.5 * U;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo((a[0] + b[0]) / 2, a[1] + 3 * U); ctx.lineTo(b[0], b[1]); ctx.stroke();
    var kind = rnd(o.seed, 11), cxw = (o.x0 + o.x1) / 2, czw = (o.z0 + o.z1) / 2;
    if (kind < 0.45) {
      var n = 1 + Math.floor(rnd(o.seed, 12) * 3);
      for (var k = n - 1; k >= 0; k--) cone(o.x0 + (k + 0.5) * (o.x1 - o.x0) / n, czw + (k % 2) * 0.35, o.h, 0.3, L);
    } else if (kind < 0.75) ballTree(cxw, czw, o.h, 0.4, L);
    else box(cxw - 0.35, cxw + 0.35, czw - 0.3, czw + 0.4, o.h, o.h + 0.7, COL.stoneT, COL.stoneS, COL.stoneE, L);
  }
  function islands(zMin, zMax, scroll) {
    var left = [], right = [];
    var i0 = Math.floor((scroll + zMin) / SEG), i1 = Math.ceil((scroll + zMax) / SEG);
    for (var i = i1; i >= i0; i--) {
      var z0 = i * SEG - scroll;
      for (var si = 0; si < 2; si++) {
        if (rnd(i, si) < 0.22) continue;
        var w = 1.0 + rnd(i, si + 2) * 2.0, gap = 0.45 + rnd(i, si + 4) * 0.5;
        var x0 = si === 0 ? -R - gap - w : R + gap;
        var o = { x0: x0, x1: x0 + w, z0: z0 + rnd(i, si + 8) * 0.7, z1: z0 + SEG - 0.3 - rnd(i, si + 9) * 0.6,
          h: si === 0 ? 0.2 + rnd(i, si + 6) * 1.6 : rnd(i, si + 6) * 0.9, seed: i * 2 + si };
        (si === 0 ? left : right).push(o);
      }
    }
    return { left: left, right: right };
  }
  function drawRoad(zMin, zMax, scroll, L, t) {
    foam(-R, R, zMin, zMax, L, t);
    box(-R, R, zMin, zMax, WL, 0, null, COL.cliff, COL.cliffD, L);
    var j0 = Math.floor(scroll + zMin), j1 = Math.ceil(scroll + zMax);
    for (var j = j1; j >= j0; j--) {
      var z0 = j - scroll, z1 = z0 + 1;
      poly([P3(-R, z0, 0, L), P3(R, z0, 0, L), P3(R, z1, 0, L), P3(-R, z1, 0, L)], j % 2 ? COL.pave : COL.pave2);
      // đường ron giữa các phiến đá
      var off = j % 2 ? 0 : 0.55;
      for (var x = -R + 0.75 + off; x < R - 0.3; x += 1.1) {
        var p = P3(x, z0, 0, L), q = P3(x, z1, 0, L);
        ctx.strokeStyle = "rgba(160,135,95,0.35)"; ctx.lineWidth = 1 * U;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
    }
    poly([P3(-R, zMin, 0, L), P3(-R + 0.26, zMin, 0, L), P3(-R + 0.26, zMax, 0, L), P3(-R, zMax, 0, L)], COL.moss);
    poly([P3(R - 0.26, zMin, 0, L), P3(R, zMin, 0, L), P3(R, zMax, 0, L), P3(R - 0.26, zMax, 0, L)], COL.moss2);
  }

  // người chạy: dáng giọt nước đội mũ trùm, khăn quàng
  function runner(x, y, sc, body, dark, ph, moving) {
    var lg = moving ? Math.sin(ph) * 3 * sc : 0;
    ctx.fillStyle = "rgba(40,30,80,0.22)";
    ctx.beginPath(); ctx.ellipse(x, y, 6 * sc, 2.4 * sc, 0, 0, 6.283); ctx.fill();
    ctx.strokeStyle = dark; ctx.lineWidth = 2.2 * sc; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 2 * sc, y - 5 * sc); ctx.lineTo(x - 2 * sc + lg, y - 0.6 * sc);
    ctx.moveTo(x + 2 * sc, y - 5 * sc); ctx.lineTo(x + 2 * sc - lg, y - 0.6 * sc);
    ctx.stroke();
    var bob = moving ? Math.abs(Math.sin(ph)) * 1.2 * sc : 0;
    y -= bob;
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(x, y - 20 * sc);
    ctx.quadraticCurveTo(x + 7.5 * sc, y - 9 * sc, x + 5 * sc, y - 4.5 * sc);
    ctx.lineTo(x - 5 * sc, y - 4.5 * sc);
    ctx.quadraticCurveTo(x - 7.5 * sc, y - 9 * sc, x, y - 20 * sc); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.moveTo(x, y - 20 * sc);
    ctx.quadraticCurveTo(x + 7.5 * sc, y - 9 * sc, x + 5 * sc, y - 4.5 * sc);
    ctx.lineTo(x + 1.5 * sc, y - 4.5 * sc); ctx.quadraticCurveTo(x + 3 * sc, y - 12 * sc, x, y - 20 * sc); ctx.fill();
    ctx.fillStyle = COL.cream; ctx.fillRect(x - 5.2 * sc, y - 10 * sc, 10.4 * sc, 2.4 * sc);
    ctx.beginPath(); ctx.arc(x + 0.8 * sc, y - 13.6 * sc, 2.5 * sc, 0, 6.283); ctx.fill();
    ctx.fillStyle = COL.ink; ctx.fillRect(x + 1.4 * sc, y - 14.6 * sc, 1.1 * sc, 1.7 * sc);
  }
  // quái pha lê của đội bạn
  function crystal(x, y, sc, ph) {
    var b = Math.sin(ph) * 1.2 * sc;
    ctx.fillStyle = "rgba(40,30,80,0.25)"; ctx.beginPath(); ctx.ellipse(x, y, 6 * sc, 2.4 * sc, 0, 0, 6.283); ctx.fill();
    poly([[x, y - 21 * sc + b], [x - 6 * sc, y - 9 * sc + b], [x - 3 * sc, y - 1 * sc], [x, y - 3 * sc]], COL.enemy);
    poly([[x, y - 21 * sc + b], [x, y - 3 * sc], [x + 3 * sc, y - 1 * sc], [x + 6 * sc, y - 9 * sc + b]], COL.enemyD);
    ctx.fillStyle = "#FFF7C9"; ctx.fillRect(x - 3 * sc, y - 12 * sc + b, 1.6 * sc, 1.6 * sc);
  }
  var crowdCache = {};
  function offsets(n) {
    if (crowdCache[n]) return crowdCache[n];
    var sp = Math.min(0.3, 1.75 / Math.sqrt(Math.max(1, n))), out = [];
    for (var i = 0; i < n; i++) {
      var r = sp * Math.sqrt(i + 0.5), a = i * 2.39996;
      out.push({ x: r * Math.cos(a), z: r * Math.sin(a) * 0.8, ph: (i * 1.7) % 6.28 });
    }
    out.sort(function (a, b) { return b.z - a.z || a.x - b.x; });
    crowdCache[n] = out;
    return out;
  }
  function drawCrowd(n, xw, zw, enemy, t, moving, L) {
    var off = offsets(Math.min(n, 140)), sc = U * 1.3;
    for (var i = 0; i < off.length; i++) {
      var o = off[i], p = P3(xw + o.x, zw + o.z, 0, L);
      if (enemy) crystal(p[0], p[1], sc, t * 4 + o.ph);
      else runner(p[0], p[1], sc, COL.team, COL.teamD, t * 13 + o.ph, moving);
    }
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r); ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  var SERIF = "'Noto Serif', Cambria, 'Times New Roman', Georgia, serif";
  function fitText(text, maxW, size, weight) {
    var s = size;
    ctx.font = weight + " " + s + "px " + SERIF;
    while (ctx.measureText(text).width > maxW && s > 8) { s -= 1; ctx.font = weight + " " + s + "px " + SERIF; }
    return s;
  }
  function hexGem(x, y, r, fill, text) {
    var pts = [];
    for (var k = 0; k < 6; k++) { var a = Math.PI / 6 + k * Math.PI / 3; pts.push([x + Math.cos(a) * r * 1.25, y + Math.sin(a) * r]); }
    poly(pts, "#15131C");
    ctx.lineWidth = 1.5 * U; ctx.strokeStyle = "#F4EFE3"; ctx.stroke();
    ctx.fillStyle = fill; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "700 " + Math.round(r * 0.95) + "px " + SERIF; ctx.fillText(text, x, y + 1);
  }

  function draw() {
    var L = layout(), t = G ? G.t : 0, scroll = G ? G.scroll : 0;
    var zMin = -7, zMax = D0 + 9;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (G && G.shake > 0 && $("pause").classList.contains("hidden")) { var sa = Math.min(1, G.shake * 2.2) * 7 * U; ctx.translate((Math.random() - 0.5) * sa * 2, (Math.random() - 0.5) * sa * 2); ctx.scale(1, 1); }
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, COL.sea1); g.addColorStop(1, COL.sea2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(255,255,255,0.22)"; ctx.lineWidth = 2 * U; ctx.lineCap = "round";
    for (var k = 0; k < 16; k++) {
      var wy = ((k * 97 + scroll * S * KZY) % (H + 40)) - 20, wx = (k * 173 + Math.sin(t + k) * 6) % W;
      ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + 22 * U, wy - 5 * U); ctx.stroke();
    }
    var isl = islands(zMin, zMax, scroll);
    isl.left.forEach(function (o) { drawIsland(o, L, t); });
    drawRoad(zMin, zMax, scroll, L, t);

    if (G) {
      var ents = [];
      if (G.pair && !G.pair.resolved) ents.push({ z: Math.max(0, G.pair.d) + 0.3, f: function () { drawGates(G.pair, L, t); } });
      if (G.phase !== "run" && G.enemy > 0) ents.push({ z: G.enemyD, f: function () { drawCrowd(G.enemy, 0, G.enemyD, true, t, true, L); } });
      if (G.crowd > 0) ents.push({ z: 0, f: function () { drawCrowd(G.shown, G.laneX, 0, false, t, G.phase === "run" && !G.paused, L); } });
      ents.sort(function (a, b) { return b.z - a.z; }).forEach(function (e) { e.f(); });

      if ((G.phase === "boss" || G.phase === "boss-in") && G.enemy > 0) {
        var pe = P3(0, G.enemyD, 0, L), pm = P3(0, G.enemyD / 2, 0, L);
        hexGem(pm[0], pm[1] - 6 * U, 18 * U, "#F08A3C", "VS");
        ctx.font = "700 " + Math.round(18 * U) + "px " + SERIF; ctx.fillStyle = "#FFFFFF"; ctx.textAlign = "center";
        ctx.lineWidth = 4 * U; ctx.strokeStyle = COL.enemyD; ctx.strokeText(G.enemy, pe[0], pe[1] - 42 * U); ctx.fillText(G.enemy, pe[0], pe[1] - 42 * U);
      }
      G.fallen.forEach(function (f) {
        ctx.globalAlpha = Math.max(0, 1 - f.t / 1.5);
        ctx.save(); ctx.translate(f.x, f.y + f.t * 24 * U); ctx.rotate(1.5); runner(0, 0, U, "#C9BBA6", "#9C8E7A", 0, false); ctx.restore();
        ctx.globalAlpha = 1;
      });
    }
    isl.right.forEach(function (o) { drawIsland(o, L, t); });

    // sương mờ phía xa (tilt-shift)
    var gt = ctx.createLinearGradient(0, 0, 0, H * 0.24);
    gt.addColorStop(0, "rgba(255,238,220,0.85)"); gt.addColorStop(1, "rgba(255,238,220,0)");
    ctx.fillStyle = gt; ctx.fillRect(0, 0, W, H * 0.24);

    if (!G) { ctx.restore(); return; }
    drawParts();
    G.pops.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / 1.2);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      // chữ nảy lên: phóng to nhanh rồi về cỡ thường
      var sc = p.t < 0.12 ? 0.5 + p.t / 0.12 * 0.75 : p.t < 0.25 ? 1.25 - (p.t - 0.12) / 0.13 * 0.25 : 1;
      ctx.font = "700 " + Math.round(40 * U * sc) + "px " + SERIF;
      ctx.lineWidth = 6 * U; ctx.strokeStyle = "#15131C"; ctx.strokeText(p.text, p.x, p.y - p.t * 50 * U);
      ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, p.y - p.t * 50 * U);
      ctx.globalAlpha = 1;
    });
    // viền đỏ nhấp nháy khi sắp hết giờ
    var P = G.pair, low = P && !P.resolved && P.chosen < 0 && !G.paused ? Math.max(0, P.d) / D0 : 1;
    if (low < 0.25) {
      var pulse = 0.5 + 0.5 * Math.sin(t * 14), vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      vg.addColorStop(0, "rgba(220,40,60,0)"); vg.addColorStop(1, "rgba(220,40,60," + (0.18 + pulse * 0.22) * (1 - low / 0.25) + ")");
      ctx.fillStyle = vg; ctx.fillRect(-20, -20, W + 40, H + 40);
    }
    ctx.restore();
  }

  function drawGates(P, L, t) {
    var z = Math.max(0, P.d);
    box(-0.24, 0.24, z - 0.1, z + 0.35, 0, 1.6, COL.stoneT, COL.stoneS, COL.stoneE, L);
    var tipA = P3(0, z + 0.12, 1.6, L), tipB = P3(0, z + 0.12, 2.5, L);
    poly([[tipA[0] - 7 * U, tipA[1]], [tipB[0], tipB[1]], [tipA[0] + 7 * U, tipA[1]]], "#8E7FCB");
    for (var i = 0; i < 2; i++) {
      var xa = i === 0 ? -R + 0.12 : 0.42, xb = i === 0 ? -0.42 : R - 0.12;
      var chosen = P.chosen === i, faded = P.chosen >= 0 && !chosen, acc = COL.acc[i];
      ctx.globalAlpha = faded ? 0.35 : 1;
      box(xa, xa + 0.3, z, z + 0.3, 0, 2.0, COL.stoneT, COL.stoneS, COL.stoneE, L);
      box(xb - 0.3, xb, z, z + 0.3, 0, 2.0, COL.stoneT, COL.stoneS, COL.stoneE, L);
      box(xa - 0.12, xb + 0.12, z, z + 0.3, 2.0, 2.95, COL.stoneT, null, COL.stoneE, L);
      // biển tên trên mặt trước của xà
      var p0 = P3(xa - 0.12, z, 2.95, L), p1 = P3(xb + 0.12, z, 2.0, L);
      var bx = p0[0], by = p0[1], bw = p1[0] - p0[0], bh = p1[1] - p0[1];
      ctx.fillStyle = chosen ? acc : "#F7F0DE"; ctx.fillRect(bx, by, bw, bh);
      ctx.lineWidth = 2.5 * U; ctx.strokeStyle = acc; ctx.strokeRect(bx + 3 * U, by + 3 * U, bw - 6 * U, bh - 6 * U);
      var label = gateLabel(P.words[i]);
      fitText(label, bw - 14 * U, Math.round(24 * U), 700);
      ctx.fillStyle = chosen ? "#FFFFFF" : COL.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(label, bx + bw / 2, by + bh / 2 + 1);
      // hình nổi phía trên + viên thưởng
      var mid = P3((xa + xb) / 2, z + 0.15, 3.85 + Math.sin(t * 3 + i) * 0.12, L);
      ctx.font = Math.round(46 * U) + "px 'Noto Color Emoji', 'Segoe UI Emoji', sans-serif";
      ctx.fillText(P.words[i].pic, mid[0], mid[1]);
      var r = P.rewards[i], gem = P3(xa + 0.1, z + 0.15, 3.35, L);
      hexGem(gem[0], gem[1], 14 * U, "#F08A3C", (r.op === "+" ? "+" : "×") + r.v);
      if (P.hard === i) {
        var hp = P3((xa + xb) / 2, z, 1.72, L);
        ctx.font = "700 " + Math.round(11 * U) + "px " + SERIF; ctx.fillStyle = "#FFFFFF";
        ctx.lineWidth = 3 * U; ctx.strokeStyle = "#15131C"; ctx.strokeText("KHÓ", hp[0], hp[1]); ctx.fillText("KHÓ", hp[0], hp[1]);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ---------- Sự kiện ----------
  function onClick(e) {
    var t = e.target.closest ? e.target : null;
    if (!t) return;
    if (t.closest("button, .word, [data-topic]") && !t.closest("[data-pick]")) Sfx.ui();
    var say = t.closest("[data-say]");
    if (say) { TTS.speak(say.getAttribute("data-say")); return; }
    var tp = t.closest("[data-topic]");
    if (tp) { UI.openTopic(+tp.getAttribute("data-topic")); return; }
    var lv = t.closest("[data-level]");
    if (lv && !lv.disabled) { startLevel(UI.topic, +lv.getAttribute("data-level")); return; }
    var wd = t.closest("[data-word]");
    if (wd) {
      var w = TOPICS[UI.topic].words[+wd.getAttribute("data-word")];
      TTS.speak(w[0]);
      document.querySelectorAll(".word.playing").forEach(function (x) { x.classList.remove("playing"); });
      wd.classList.add("playing");
      return;
    }
    if (t.closest("[data-back]")) { goBack(); return; }
    var bb = t.closest("[data-boss]");
    if (bb && G && G.phase === "boss" && G.boss.res.length === G.boss.k) {
      bossAnswer(bb.getAttribute("data-boss") === G.boss.words[G.boss.k].en, false); return;
    }
    if (t.id === "p-continue") { continueRun(); return; }
    var pk = t.closest("[data-pick]");
    if (pk && !pk.disabled && G && G.pair && G.pair.chosen < 0) { choose(+pk.getAttribute("data-pick"), "tap"); return; }
  }

  function goBack() {
    if (UI.screen === "topic") { UI.renderHome(); UI.show("home"); return true; }
    if (UI.screen === "result") { UI.openTopic(UI.topic); return true; }
    if (UI.screen === "game") { togglePause(true); return true; }
    var st = $("settings");
    if (!st.classList.contains("hidden")) { st.classList.add("hidden"); return true; }
    return false; // ở màn chính: cho app thoát
  }
  window.__back = goBack;

  function togglePause(on) {
    if (!G) return;
    $("pause").classList.toggle("hidden", !on);
    Music.duck("pause", on);
    if (on) { Speech.stop(); UI.micState(false); }
    else if (G.phase === "run" && G.pair && G.pair.chosen < 0 && !G.paused) {
      var cands = [G.pair.words[0].en, G.pair.words[1].en];
      Speech.listen(function (list) {
        if (!G || !G.pair || G.pair.chosen >= 0) return;
        if (list.length) { var h = $("p-heard"); if (h) h.textContent = "“" + list[0] + "”"; }
        var m = matchSpeech(list, cands);
        if (m) choose(m.idx, "voice", m.heard);
      });
      UI.micState(true);
    } else if (G.phase === "boss" && G.boss.k >= 0) { G.boss.k--; G.bossWait = 0.01; }
  }

  function quitGame() {
    Speech.stop(); $("pause").classList.add("hidden"); Music.duck("pause", false);
    G = null; UI.openTopic(UI.topic);
  }

  function detectFlexGap() {
    var d = document.createElement("div");
    d.style.cssText = "display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden";
    d.appendChild(document.createElement("div")); d.appendChild(document.createElement("div"));
    document.body.appendChild(d);
    var ok = d.scrollHeight === 1;
    d.parentNode.removeChild(d);
    if (!ok) document.documentElement.classList.add("nogap");
  }

  function init() {
    detectFlexGap();
    Store.load();
    Music.apply();
    Music.play("menu");
    Speech.init();
    cv = $("cv"); ctx = cv.getContext("2d");
    window.addEventListener("resize", function () { if (UI.screen === "game" && cv.clientWidth > 0 && cv.clientHeight > 0) { resize(); if (G) { G.lock = null; var l = layout(); G.lock = { Yp: l.Yp, cx: l.cx, top: l.top, D0: D0 }; } } });
    document.addEventListener("click", onClick);
    cv.addEventListener("pointerdown", function (e) {
      if (!G || G.phase !== "run" || !G.pair || G.pair.chosen >= 0 || G.paused) return;
      if (!(Store.data.tap || !Speech.available())) return;
      choose(e.clientX - cv.getBoundingClientRect().left < W / 2 ? 0 : 1, "tap");
    });
    $("mode-read").onclick = function () { Store.data.mode = "read"; Store.save(); UI.renderHome(); };
    $("mode-trans").onclick = function () { Store.data.mode = "trans"; Store.save(); UI.renderHome(); };
    $("btn-pause").onclick = function () { togglePause(true); };
    $("btn-resume").onclick = function () { togglePause(false); };
    $("btn-restart").onclick = function () { var t = G.topicIdx, l = G.levelIdx; Speech.stop(); $("pause").classList.add("hidden"); Music.duck("pause", false); startLevel(t, l); };
    $("btn-quit").onclick = quitGame;
    $("rs-retry").onclick = function () { startLevel(G.topicIdx, G.levelIdx); };
    $("rs-home").onclick = function () { G = null; UI.openTopic(UI.topic); };
    $("rs-next").onclick = function () {
      var act = this.dataset.act;
      if (act === "next") startLevel(G.topicIdx, G.levelIdx + 1);
      else if (act === "retry") startLevel(G.topicIdx, G.levelIdx);
      else { G = null; UI.renderHome(); UI.show("home"); }
    };
    $("btn-settings").onclick = function () {
      $("set-tap").checked = Store.data.tap; $("set-sound").checked = Store.data.sound; $("set-hint").checked = Store.data.hint;
      $("set-music").checked = Store.data.music;
      $("mic-test-out").textContent = "";
      $("settings").classList.remove("hidden");
    };
    $("btn-close-settings").onclick = function () {
      Store.data.tap = $("set-tap").checked; Store.data.sound = $("set-sound").checked; Store.data.hint = $("set-hint").checked;
      Store.data.music = $("set-music").checked;
      Store.save(); Music.apply(); Speech.stop(); $("settings").classList.add("hidden"); UI.renderHome();
    };
    $("btn-test-mic").onclick = function () {
      var out = $("mic-test-out");
      if (!Speech.available()) { out.textContent = "Chưa nghe được giọng nói trên thiết bị này."; return; }
      out.textContent = "Con hãy nói “apple”…";
      Speech.listen(function (list) {
        if (!list.length) return;
        var m = matchSpeech(list, ["apple"]);
        out.textContent = "Máy nghe được: “" + list[0] + "”" + (m ? " ✓ Tốt lắm!" : "");
        if (m) Speech.stop();
      });
    };
    $("btn-reset").onclick = function () {
      if (confirm("Xoá toàn bộ sao và tiến độ?")) { Store.data.stars = {}; Store.data.words = {}; Store.save(); UI.renderHome(); }
    };
    UI.renderHome();
    // để kiểm thử
    window.WR = { matchSpeech: matchSpeech, wordScore: wordScore, get G() { return G; }, choose: function (i) { choose(i, "voice", "test"); }, Speech: Speech,
      step: function (sec) { for (var i = 0; i < sec * 30 && G && !G.paused && G.phase !== "done"; i++) update(1 / 30); if (G) draw(); } };
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
