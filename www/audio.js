/* Word Runners – âm thanh tự tổng hợp bằng WebAudio (không dùng tệp nhạc, chạy được khi không có mạng).
 * - Nhạc nền 3 bài: "menu" (êm, Đô trưởng), "run" (vui, Son trưởng, có trống), "boss" (căng, La thứ).
 *   Giai điệu sinh theo hạt giống cố định nên mỗi bài luôn nghe giống nhau, lặp theo câu 4 ô nhịp.
 * - Nhạc tự hạ nhỏ khi micro đang nghe hoặc khi máy đọc mẫu, để bé nghe rõ và máy nhận giọng tốt hơn.
 * - Hiệu ứng: đúng, sai, chạm, cổng hiện, thêm người, đội bạn xuất hiện, vỡ pha lê, đấu, sắp hết giờ, sao, thắng, thua.
 * Viết kiểu ES5 để chạy trên WebView đời cũ. */
(function () {
  "use strict";
  var AC = window.AudioContext || window.webkitAudioContext;
  var ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  var soundOn = true, musicOn = true;
  var ducks = {}, duckTimers = {}, MUSIC_VOL = 0.42, DUCK_VOL = 0.12;

  function mf(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function now() { return ctx ? ctx.currentTime : 0; }

  function ensure() {
    if (ctx || !AC) return !!ctx;
    try {
      ctx = new AC();
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      master = ctx.createGain(); master.gain.value = 0.9;
      master.connect(comp); comp.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return !!ctx;
  }

  // ---------- Nhạc cụ ----------
  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function osc(type, f, t, dur, dest, peak, a, filt) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    env(g, t, a || 0.005, peak, dur);
    if (filt) { var lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = filt; o.connect(lp); lp.connect(g); }
    else o.connect(g);
    g.connect(dest); o.start(t); o.stop(t + (a || 0.005) + dur + 0.05);
    return o;
  }
  function noise(t, dur, dest, peak, type, freq, q) {
    var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; if (q) f.Q.value = q;
    env(g, t, 0.003, peak, dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    return { src: s, filter: f };
  }
  var INST = {
    pluck: function (t, m, d, v, dest) { osc("triangle", mf(m), t, d, dest, 0.16 * v, 0.004, 2600); osc("sine", mf(m + 12), t, d * 0.5, dest, 0.04 * v); },
    bell: function (t, m, d, v, dest) { osc("sine", mf(m), t, 1.1, dest, 0.12 * v, 0.004); osc("sine", mf(m) * 2.76, t, 0.35, dest, 0.03 * v); },
    lead: function (t, m, d, v, dest) { osc("square", mf(m), t, d, dest, 0.055 * v, 0.01, 1700); osc("triangle", mf(m), t, d, dest, 0.08 * v, 0.01); },
    bass: function (t, m, d, v, dest) { osc("triangle", mf(m), t, d, dest, 0.3 * v, 0.006, 900); },
    pad: function (t, m, d, v, dest) {
      [-7, 7].forEach(function (cents) {
        var o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
        o.type = "sawtooth"; o.frequency.value = mf(m); o.detune.value = cents;
        lp.type = "lowpass"; lp.frequency.value = 800;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.022 * v, t + 0.35);
        g.gain.setValueAtTime(0.022 * v, t + d - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + d);
        o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + d + 0.05);
      });
    },
    kick: function (t, v, dest) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      env(g, t, 0.002, 0.55 * v, 0.28); o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.35);
    },
    hat: function (t, v, dest) { noise(t, 0.04, dest, 0.07 * v, "highpass", 7500); },
    clap: function (t, v, dest) { noise(t, 0.11, dest, 0.16 * v, "bandpass", 1600, 0.8); }
  };

  // ---------- Bài nhạc ----------
  var MAJ_P = [0, 2, 4, 7, 9], MIN_P = [0, 3, 5, 7, 10];
  var TRACKS = {
    menu: { bpm: 84, key: 60, pent: MAJ_P, chords: [[0, 4, 7], [9, 12, 16], [5, 9, 12], [7, 11, 14]], seed: 3,
      rhythm: [0, 6, 8, 12], melInst: "bell", drums: false },
    run: { bpm: 116, key: 55, pent: MAJ_P, chords: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], seed: 7,
      rhythm: [0, 3, 6, 8, 10, 12, 14], melInst: "lead", drums: "run" },
    boss: { bpm: 132, key: 57, pent: MIN_P, chords: [[0, 3, 7], [8, 12, 15], [3, 7, 10], [10, 14, 17]], seed: 11,
      rhythm: [0, 2, 4, 7, 8, 10, 12, 15], melInst: "lead", drums: "boss" }
  };
  function seeded(s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  // giai điệu: câu 4 ô nhịp, đi từng bước trên âm giai ngũ cung, bám nốt của hợp âm ở phách đầu
  function phrase(tr) {
    if (tr.mel) return tr.mel;
    var r = seeded(tr.seed), mel = [], deg = 5;
    for (var bar = 0; bar < 4; bar++) {
      var row = [];
      for (var s = 0; s < 16; s++) {
        if (tr.rhythm.indexOf(s) < 0 || (s > 0 && r() < 0.18)) { row.push(null); continue; }
        if (s === 0) deg = 5 + Math.floor(r() * 3) * 1; else deg += Math.floor(r() * 5) - 2;
        deg = Math.max(2, Math.min(9, deg));
        var oct = Math.floor(deg / 5), m = tr.key + 12 + oct * 12 + tr.pent[deg % 5];
        row.push(m);
      }
      mel.push(row);
    }
    mel[3][14] = null; mel[3][15] = null;
    tr.mel = mel;
    return mel;
  }

  var cur = null, curName = null, step = 0, nextT = 0, timer = 0;
  function scheduleStep(tr, s, t, dest) {
    var bar = Math.floor(s / 16) % 4, k = s % 16, ch = tr.chords[bar], key = tr.key, sp = 60 / tr.bpm / 4;
    var mel = phrase(tr), v = 1;
    if (k === 0) INST.pad(t, key + ch[0], sp * 16, 1, dest), INST.pad(t, key + ch[1], sp * 16, 0.8, dest), INST.pad(t, key + ch[2], sp * 16, 0.7, dest);
    if (tr.drums === false) {
      if (k % 2 === 0) INST.pluck(t, key + 12 + ch[[0, 1, 2, 1, 0, 2, 1, 2][k / 2]], sp * 3, 0.7, dest);
      if (k === 0 || k === 8) INST.bass(t, key - 12 + ch[0], sp * 7, 0.8, dest);
    } else if (tr.drums === "run") {
      if (k % 4 === 0) INST.kick(t, 1, dest);
      if (k % 4 === 2) INST.hat(t, 1, dest);
      if (k === 4 || k === 12) INST.clap(t, 1, dest);
      if (k % 2 === 0) INST.bass(t, key - 12 + (k % 4 === 2 ? ch[2] : ch[0]), sp * 1.6, 0.9, dest);
      if (k % 2 === 1) INST.pluck(t, key + 12 + ch[(k >> 1) % 3], sp * 1.4, 0.45, dest);
    } else {
      if (k === 0 || k === 3 || k === 8 || k === 11) INST.kick(t, 1, dest);
      if (k % 2 === 1) INST.hat(t, 0.8, dest);
      if (k === 4 || k === 12) INST.clap(t, 1, dest);
      INST.bass(t, key - 24 + ch[0] + (k % 8 === 6 ? 12 : 0), sp * 0.8, 0.75, dest);
    }
    var n = mel[bar][k];
    // ô nhịp 2 và 4 của mỗi 8 ô thì giai điệu nghỉ bớt để đỡ ồn
    if (n !== null && !(Math.floor(s / 64) % 2 === 1 && bar === 3 && k > 8)) INST[tr.melInst](t, n, sp * (tr.melInst === "bell" ? 4 : 1.7), v, dest);
  }
  function tick() {
    if (!ctx || !cur) return;
    var tr = TRACKS[curName], sp = 60 / tr.bpm / 4;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.18) {
      try { scheduleStep(tr, step, nextT, cur); } catch (e) {}
      step++; nextT += sp;
    }
  }
  // wanted: bài cần phát theo màn hình hiện tại; chỉ thật sự phát khi nhạc nền đang bật
  var wanted = null;
  function playMusic(name) {
    wanted = name;
    if (!musicOn) name = null;
    if (name === curName) return;
    curName = name;
    if (!ensure()) return;
    var t = now();
    if (cur) {
      var old = cur;
      old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.gain.value, t); old.gain.linearRampToValueAtTime(0.0001, t + 0.5);
      setTimeout(function () { try { old.disconnect(); } catch (e) {} }, 900);
      cur = null;
    }
    if (!name) { clearInterval(timer); timer = 0; return; }
    cur = ctx.createGain(); cur.gain.setValueAtTime(0.0001, t); cur.gain.linearRampToValueAtTime(1, t + 0.8);
    cur.connect(musicBus);
    step = 0; nextT = t + 0.08;
    if (!timer) timer = setInterval(tick, 30);
    tick();
  }
  function applyMusicVol() {
    if (!ctx) return;
    var ducked = false;
    for (var k in ducks) if (ducks[k]) ducked = true;
    var target = musicOn ? (ducked ? DUCK_VOL : MUSIC_VOL) : 0, t = now();
    musicBus.gain.cancelScheduledValues(t);
    musicBus.gain.setValueAtTime(musicBus.gain.value, t);
    musicBus.gain.linearRampToValueAtTime(target, t + (ducked ? 0.15 : 0.6));
  }

  // ---------- Hiệu ứng ----------
  function sfx(fn) {
    return function () {
      if (!soundOn || !ensure()) return;
      var args = Array.prototype.slice.call(arguments);
      try { fn.apply(null, [now() + 0.01].concat(args)); } catch (e) {}
    };
  }
  var FX = {
    good: sfx(function (t) {
      [76, 79, 84, 88].forEach(function (m, i) { INST.bell(t + i * 0.055, m, 0.3, 1.2, sfxBus); });
      noise(t, 0.35, sfxBus, 0.05, "highpass", 6000);
    }),
    bad: sfx(function (t) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.35);
      env(g, t, 0.01, 0.35, 0.4); o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + 0.5);
      osc("triangle", 196, t + 0.18, 0.3, sfxBus, 0.12, 0.01);
    }),
    tap: sfx(function (t) { INST.pluck(t, 72, 0.12, 1.4, sfxBus); INST.pluck(t + 0.06, 79, 0.16, 1.2, sfxBus); }),
    ui: sfx(function (t) { osc("triangle", 1250, t, 0.05, sfxBus, 0.08, 0.002); }),
    whoosh: sfx(function (t) {
      var n = noise(t, 0.45, sfxBus, 0.07, "bandpass", 500, 1.4);
      n.filter.frequency.setValueAtTime(400, t); n.filter.frequency.exponentialRampToValueAtTime(2400, t + 0.4);
    }),
    // tiếng bong bóng: mỗi tiếng một người mới vào đội (tối đa 10 tiếng), cao dần
    gain: sfx(function (t, n) {
      var k = Math.max(3, Math.min(10, Math.round(n / 2)));
      for (var i = 0; i < k; i++) {
        var o = ctx.createOscillator(), g = ctx.createGain(), tt = t + i * 0.045, f = 500 + i * 70;
        o.type = "sine"; o.frequency.setValueAtTime(f, tt); o.frequency.exponentialRampToValueAtTime(f * 1.9, tt + 0.06);
        env(g, tt, 0.004, 0.12, 0.07); o.connect(g); g.connect(sfxBus); o.start(tt); o.stop(tt + 0.12);
      }
    }),
    splash: sfx(function (t) { noise(t, 0.5, sfxBus, 0.12, "lowpass", 1100); noise(t + 0.05, 0.25, sfxBus, 0.05, "highpass", 3000); }),
    gong: sfx(function (t) {
      [45, 52, 57].forEach(function (m, i) { osc("sine", mf(m) * (i === 2 ? 1.01 : 1), t, 1.8, sfxBus, 0.22 / (i + 1), 0.01); });
      INST.kick(t, 1.2, sfxBus);
      noise(t, 1.2, sfxBus, 0.04, "bandpass", 900, 3);
    }),
    shatter: sfx(function (t) {
      noise(t, 0.22, sfxBus, 0.2, "highpass", 4000);
      [96, 101, 103, 108].forEach(function (m, i) { osc("sine", mf(m), t + i * 0.03, 0.25, sfxBus, 0.05, 0.002); });
    }),
    clash: sfx(function (t) { noise(t, 0.06, sfxBus, 0.12, "bandpass", 2500, 2); osc("square", 180 + Math.random() * 80, t, 0.05, sfxBus, 0.04, 0.002, 1200); }),
    tick: sfx(function (t, urgent) { osc("square", urgent ? 1400 : 1000, t, 0.04, sfxBus, 0.07, 0.002, 3000); }),
    star: sfx(function (t, i) { INST.bell(t, 79 + i * 5, 0.4, 1.6, sfxBus); INST.bell(t + 0.08, 91 + i * 5, 0.4, 0.8, sfxBus); }),
    win: sfx(function (t) {
      var notes = [67, 72, 76, 79, 84], d = 0.12;
      notes.forEach(function (m, i) { INST.lead(t + i * d, m, d * 1.4, 1.6, sfxBus); });
      [72, 76, 79, 84].forEach(function (m) { INST.lead(t + 5 * d, m, 0.9, 1.0, sfxBus); });
      INST.kick(t + 5 * d, 1, sfxBus); noise(t + 5 * d, 0.6, sfxBus, 0.06, "highpass", 5000);
    }),
    lose: sfx(function (t) {
      [67, 66, 65, 64].forEach(function (m, i) { INST.lead(t + i * 0.22, m, i === 3 ? 0.7 : 0.2, 1.2, sfxBus); });
    })
  };

  // ---------- Mở khóa âm thanh, tạm dừng khi ẩn app ----------
  function unlock() {
    if (!ensure()) return;
    if (ctx.state === "suspended") { try { ctx.resume(); } catch (e) {} }
  }
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("touchstart", unlock, true);
  document.addEventListener("keydown", unlock, true);
  function setPaused(p) {
    if (!ctx) return;
    try { if (p) ctx.suspend(); else ctx.resume(); } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () { setPaused(document.hidden); });
  // vỏ Android gọi khi app ra nền / quay lại (WebView không phải lúc nào cũng báo visibilitychange)
  window.__appPause = setPaused;

  window.WRAudio = {
    fx: FX,
    music: function (name) { playMusic(name); applyMusicVol(); },
    setSound: function (b) { soundOn = !!b; },
    setMusic: function (b) { musicOn = !!b; playMusic(wanted); applyMusicVol(); },
    duck: function (key, on, ms) {
      ducks[key] = !!on; applyMusicVol();
      clearTimeout(duckTimers[key]);
      if (on && ms) duckTimers[key] = setTimeout(function () { ducks[key] = false; applyMusicVol(); }, ms);
    },
    get state() { return { ctx: ctx ? ctx.state : "none", track: curName, music: musicOn, sound: soundOn, vol: musicBus ? musicBus.gain.value : 0 }; }
  };
})();
