/* アニマルセーバー — 画面・描画・演出 */
(() => {
  'use strict';
  const L = window.AnimalSaver;
  const { ROAD_Y, EXIT_X, SPLIT_A, ANIMALS, OBSTACLES, ROSTER, MOODS, DT, MAX_LEVEL } = L;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const DISPLAY_FONT = '"Dela Gothic One","M PLUS Rounded 1c","Hiragino Maru Gothic ProN",sans-serif';
  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const INK = '#2b2240';

  // 縦長コース：ワールド座標(x=進行方向, y=道の横位置)を画面へ回転して描く
  const VIEW_MIN_W = 440;
  const VIEW_H = 1080;
  const SPRITE = 58;

  // ---------- データ ----------
  const AREAS = [
    { name: 'はじまりの草原', emo: '🌱', g: ['#9be46f', '#7fd457'], decor: ['🌼', '🌸', '🌱', '🌷'] },
    { name: '水辺の小道', emo: '💧', g: ['#93df95', '#71cf86'], decor: ['🌱', '🪷', '🌾', '🌼'] },
    { name: 'しげみの森', emo: '🌿', g: ['#7fcf62', '#5fb84c'], decor: ['🌲', '🍄', '🌿', '🌱'] },
    { name: '岩山のふもと', emo: '⛰️', g: ['#c2d585', '#a4bf69'], decor: ['🪨', '🌾', '🌼', '🌵'] },
    { name: 'トンネル谷', emo: '🌄', g: ['#94cf72', '#77b85a'], decor: ['🍄', '🌿', '🪨', '🌱'] },
    { name: '夕焼けサバンナ', emo: '🌅', g: ['#ecc96b', '#dba852'], decor: ['🌾', '🌵', '🌳', '🌾'], tint: 'rgba(255,110,40,.14)' },
    { name: '霧の湿原', emo: '🌫️', g: ['#9ccfa6', '#80b991'], decor: ['🌾', '🪷', '🌱', '🍄'], fog: true },
    { name: '月夜の森', emo: '🌙', g: ['#5f8f69', '#4a7856'], decor: ['🍄', '🌲', '✨', '🌿'], tint: 'rgba(25,30,100,.30)', night: true },
    { name: '嵐の峡谷', emo: '⛈️', g: ['#8fb07c', '#738f63'], decor: ['🌿', '🪨', '🌲', '🌾'], tint: 'rgba(50,60,90,.18)', rain: true },
    { name: '最後の保護区', emo: '🏞️', g: ['#a8ea7f', '#86d861'], decor: ['🌸', '🌼', '🌷', '🦋'] },
  ];
  const areaOf = (n) => AREAS[Math.min(AREAS.length - 1, Math.floor((n - 1) / 10))];

  const SPECIES = {
    lion:     { ranks: ['ライオン', 'キングライオン', '黄金のライオン'], text: '水が苦手。水たまりで足が止まる' },
    monkey:   { ranks: ['サル', 'ボスザル', '金色のサル'], text: '枝をつたって水たまりを越える' },
    horse:    { ranks: ['ウマ', 'はやてのウマ', '天かけるウマ'], text: 'いちばん速い。ぬかるみは苦手' },
    rabbit:   { ranks: ['ウサギ', 'ゆきウサギ', '月のウサギ'], text: '草むらを見ると食べちゃう' },
    elephant: { ranks: ['ゾウ', '長老ゾウ', '虹色のゾウ'], text: 'ゆっくり。でもぬかるみは平気' },
    bird:     { ranks: ['コトリ', 'うたうコトリ', '幸せの青いトリ'], text: '空を飛ぶ。大きな木でひと休み' },
    turtle:   { ranks: ['カメ', '長寿のカメ', '千年ガメ'], text: 'とてもゆっくり。水の中は速い' },
    penguin:  { ranks: ['ペンギン', '皇帝ペンギン', '氷の王ペンギン'], text: '水たまりとぬかるみはスイスイ' },
    giraffe:  { ranks: ['キリン', 'ながーいキリン', '星空のキリン'], text: '大きな木の葉っぱに夢中' },
  };
  const RANK_RATE = [0.84, 0.15, 0.01];
  const OBS_EMO = { puddle: '💧', log: '🪵', grass: '🌿', tree: '🌳', mud: '🟤', rocks: '🪨', tunnel: '🚇' };

  // ---------- セーブ ----------
  const SAVE_KEY = 'animal-saver-v2';
  const blank = () => ({ maxLevel: 1, stars: {}, owned: {}, sound: true });
  function loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.maxLevel) return Object.assign(blank(), s);
      const old = JSON.parse(localStorage.getItem('animal-saver-v1'));
      if (old && old.maxLevel) {
        const m = blank();
        m.maxLevel = old.maxLevel; m.stars = old.stars || {};
        for (const k of Object.keys(old.zukan || {})) m.owned[k] = [Math.max(1, (old.rescued || {})[k] || 1), 0, 0];
        return m;
      }
    } catch (e) { /* ignore */ }
    return blank();
  }
  let save = loadSave();
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } };
  const owned = (k) => save.owned[k] || [0, 0, 0];
  const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
  const totalOwned = () => ROSTER.reduce((s, k) => s + owned(k).reduce((a, b) => a + b, 0), 0);
  const bestRank = (k) => { const o = owned(k); return o[2] ? 3 : o[1] ? 2 : o[0] ? 1 : 0; };

  // ---------- サウンド ----------
  const Sound = {
    ac: null,
    ensure() {
      if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
      if (this.ac.state === 'suspended') this.ac.resume();
      return this.ac;
    },
    tone(f, d, type = 'sine', v = 0.12, when = 0, slide = 0) {
      if (!save.sound) return;
      const c = this.ensure(); if (!c) return;
      const t0 = c.currentTime + when;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + d);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(g).connect(c.destination);
      o.start(t0); o.stop(t0 + d + 0.03);
    },
    tap() { this.tone(880, 0.07, 'triangle', 0.1); },
    pop() { this.tone(600, 0.09, 'sine', 0.12, 0, 1200); },
    untap() { this.tone(520, 0.08, 'triangle', 0.08, 0, 380); },
    count() { this.tone(660, 0.12, 'square', 0.06); },
    go() { this.tone(990, 0.25, 'square', 0.07); },
    honk() { this.tone(330, 0.16, 'sawtooth', 0.07); this.tone(311, 0.22, 'sawtooth', 0.07, 0.2); },
    arrive(i) { const f = 523.25 * Math.pow(2, (i * 2) / 12); this.tone(f, 0.16, 'triangle', 0.1); this.tone(f * 1.5, 0.2, 'sine', 0.05, 0.05); },
    thud() { this.tone(110, 0.25, 'sawtooth', 0.09, 0, 50); },
    clear() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.26, 'triangle', 0.11, i * 0.1)); },
    wrong() { this.tone(300, 0.22, 'square', 0.06, 0, 200); this.tone(200, 0.35, 'square', 0.06, 0.2, 120); },
    star(i) { this.tone(880 + i * 260, 0.18, 'triangle', 0.1); },
    flip() { this.tone(420, 0.06, 'square', 0.05, 0, 700); },
    rare() { [784, 988, 1175].forEach((f, i) => this.tone(f, 0.2, 'sine', 0.1, i * 0.07)); },
    ultra() {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.12, i * 0.08));
      this.tone(2093, 0.8, 'sine', 0.08, 0.5);
    },
  };
  const buzz = (ms) => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch (e) { /* ignore */ } };

  // ---------- 状態 ----------
  let phase = 'home'; // home | intro | countdown | watch | answer | result
  let tab = 'home';
  let level = null, current = 1, sim = null;
  let acc = 0, lastTs = 0, wallT = 0, endTimer = 0, countT = 0, countShown = -1;
  let attempts = 0, answer = [];
  let poacher = null, barrier = 0, shake = 0;
  let particles = [], floaters = [];
  let decor = [], bg = null;
  let mapArea = 0;

  // ---------- キャンバス ----------
  const canvas = $('#stage');
  const ctx = canvas.getContext('2d');
  const field = $('#g-field');
  let scale = 1, VW = VIEW_MIN_W, VHs = VIEW_H, offY = 0;
  function resize() {
    const r = field.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    canvas.style.width = r.width + 'px';
    canvas.style.height = r.height + 'px';
    scale = Math.min(canvas.width / VIEW_MIN_W, canvas.height / VIEW_H);
    VW = canvas.width / scale;
    VHs = canvas.height / scale;
    offY = (VHs - VIEW_H) / 2;
    bg = null;
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(field);
  window.addEventListener('resize', resize);

  const SX = (wy) => wy - ROAD_Y + VW / 2;
  const SY = (wx) => VIEW_H - 40 - wx + offY;

  function seeded(seed) {
    let a = (seed * 2654435761) >>> 0 || 1;
    return () => { a ^= a << 13; a >>>= 0; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
  }
  function emoji(g, ch, x, y, size, flip, alpha, rot) {
    g.save();
    if (alpha !== undefined && alpha < 1) g.globalAlpha = Math.max(0, alpha);
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if (flip) g.scale(-1, 1);
    g.font = `${size}px ${EMOJI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#000'; // 色付き絵文字は fillStyle のアルファを引き継ぐため不透明に
    g.fillText(ch, 0, 0);
    g.restore();
  }
  function ellipse(g, x, y, rx, ry, fill) {
    g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
    g.fillStyle = fill; g.fill();
  }
  function label(g, text, x, y, size, color) {
    g.save();
    g.font = `${size}px ${DISPLAY_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = size * 0.28; g.strokeStyle = INK;
    g.strokeText(text, x, y);
    g.fillStyle = color || '#fff'; g.fillText(text, x, y);
    g.restore();
  }
  const routesOf = (lv) => (lv && lv.branch ? ['up', 'down'] : ['main']);

  // ---------- 背景（オフスクリーン） ----------
  function roadPath(g, r, dx = 0) {
    g.beginPath();
    for (let x = -120; x <= 1120; x += 6) {
      const px = SX(L.yAt(x, r, level)) + dx, py = SY(x);
      if (x === -120) g.moveTo(px, py); else g.lineTo(px, py);
    }
  }
  function makeDecor(n) {
    const rnd = seeded(n * 13 + 5);
    const pool = areaOf(n).decor;
    const items = [];
    for (let i = 0; i < 60; i++) {
      const side = rnd() < 0.5 ? -1 : 1;
      items.push({ dx: side * (175 + rnd() * 380), y: rnd() * VIEW_H, e: pool[Math.floor(rnd() * pool.length)], s: 18 + rnd() * 14 });
    }
    return items;
  }

  function drawStatic(g) {
    const ar = areaOf(current);
    const grad = g.createLinearGradient(0, 0, 0, VHs);
    grad.addColorStop(0, ar.g[0]); grad.addColorStop(1, ar.g[1]);
    g.fillStyle = grad; g.fillRect(0, 0, VW, VHs);
    const rnd = seeded(current * 7 + 3);
    g.fillStyle = 'rgba(255,255,255,.07)';
    for (let y = -40; y < VHs; y += 90) { g.beginPath(); g.moveTo(0, y); g.lineTo(VW, y - 60); g.lineTo(VW, y - 15); g.lineTo(0, y + 45); g.fill(); }
    for (let i = 0; i < 260; i++) {
      const x = rnd() * VW, y = rnd() * VHs;
      g.strokeStyle = 'rgba(30,90,20,.18)'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y - 7); g.moveTo(x + 3, y); g.lineTo(x + 4, y - 6); g.stroke();
    }
    // ゴールの先
    const gy = SY(EXIT_X);
    const sg = g.createLinearGradient(0, 0, 0, gy);
    sg.addColorStop(0, 'rgba(255,250,200,.7)'); sg.addColorStop(1, 'rgba(255,250,200,.2)');
    g.fillStyle = sg; g.fillRect(0, 0, VW, gy);
    for (const d of decor) { const x = VW / 2 + d.dx; if (x > -20 && x < VW + 20) emoji(g, d.e, x, d.y + offY, d.s); }

    // 道
    g.lineCap = 'round'; g.lineJoin = 'round';
    const routes = routesOf(level);
    g.strokeStyle = 'rgba(40,30,10,.16)'; g.lineWidth = 96;
    for (const r of routes) { roadPath(g, r, 5); g.stroke(); }
    for (const [c, w] of [[INK, 92], ['#d9a865', 84], ['#f2d398', 70]]) {
      g.strokeStyle = c; g.lineWidth = w;
      for (const r of routes) { roadPath(g, r); g.stroke(); }
    }
    g.setLineDash([18, 14]); g.strokeStyle = 'rgba(190,140,80,.45)'; g.lineWidth = 4;
    for (const r of routes) for (const dx of [-16, 16]) { roadPath(g, r, dx); g.stroke(); }
    g.setLineDash([]);

    if (level) for (const o of level.obstacles) drawObstacleGround(g, o);

    // 下端：密猟者の森
    const fg = g.createLinearGradient(0, VHs - 160, 0, VHs);
    fg.addColorStop(0, 'rgba(20,40,25,0)'); fg.addColorStop(1, 'rgba(20,40,25,.55)');
    g.fillStyle = fg; g.fillRect(0, VHs - 160, VW, 160);
    for (let x = 10; x < VW; x += 44) {
      if (Math.abs(x - VW / 2) < 70) continue;
      emoji(g, '🌲', x, VHs - 26 - (Math.floor(x) % 3) * 8, 44);
    }
    // 柵
    const cx = VW / 2;
    g.strokeStyle = '#8d5a2b'; g.lineWidth = 6;
    for (const [a, b] of [[0, cx - 56], [cx + 56, VW]]) {
      g.beginPath(); g.moveTo(a, gy - 8); g.lineTo(b, gy - 8); g.moveTo(a, gy + 8); g.lineTo(b, gy + 8); g.stroke();
      for (let x = a + 8; x < b; x += 30) {
        g.fillStyle = INK; g.beginPath(); g.roundRect(x - 6, gy - 20, 12, 38, 4); g.fill();
        g.fillStyle = '#c98b4e'; g.beginPath(); g.roundRect(x - 4, gy - 18, 8, 34, 3); g.fill();
      }
    }
    if (ar.tint) { g.fillStyle = ar.tint; g.fillRect(0, 0, VW, VHs); }
  }
  function prerender() {
    bg = document.createElement('canvas');
    bg.width = canvas.width; bg.height = canvas.height;
    const g = bg.getContext('2d');
    g.setTransform(scale, 0, 0, scale, 0, 0);
    drawStatic(g);
  }

  const obsPos = (o) => ({ cx: SX(L.yAt(o.x, o.route, level)), cy: SY(o.x), h: o.w });

  function drawObstacleGround(g, o) {
    const { cx, cy, h } = obsPos(o);
    switch (o.type) {
      case 'puddle': {
        ellipse(g, cx, cy + 5, 40, h / 2 + 8, 'rgba(40,30,10,.22)');
        ellipse(g, cx, cy, 39, h / 2 + 5, INK);
        const wg = g.createRadialGradient(cx - 8, cy - 12, 4, cx, cy, h / 2);
        wg.addColorStop(0, '#bff0ff'); wg.addColorStop(1, '#42aee8');
        ellipse(g, cx, cy, 35, h / 2 + 1, wg);
        emoji(g, '🌳', cx - 78, cy + 22, 70);
        g.lineCap = 'round';
        for (const [c, w] of [[INK, 11], ['#8d5a2b', 6]]) {
          g.strokeStyle = c; g.lineWidth = w;
          g.beginPath(); g.moveTo(cx - 62, cy + 8); g.quadraticCurveTo(cx - 44, cy - h / 2 + 4, cx - 14, cy - h / 2 - 16); g.stroke();
        }
        emoji(g, '🍃', cx - 12, cy - h / 2 - 22, 18);
        break;
      }
      case 'mud':
        ellipse(g, cx, cy, 41, h / 2 + 4, INK);
        ellipse(g, cx, cy, 37, h / 2, '#7b5330');
        ellipse(g, cx - 12, cy - 16, 10, 7, '#5f3d20');
        ellipse(g, cx + 14, cy + 18, 9, 6, '#5f3d20');
        ellipse(g, cx + 6, cy - 4, 6, 3, 'rgba(255,255,255,.15)');
        break;
      case 'grass':
        emoji(g, '🌿', cx - 32, cy - 20, 32); emoji(g, '🌿', cx + 30, cy + 4, 32); emoji(g, '🌿', cx - 26, cy + 26, 30);
        break;
      case 'log':
        ellipse(g, cx, cy + 14, 34, 9, 'rgba(40,25,10,.25)');
        emoji(g, '🪵', cx, cy, 56);
        break;
      case 'rocks':
        ellipse(g, cx, cy + 16, 40, 12, 'rgba(40,25,10,.2)');
        emoji(g, '🪨', cx - 22, cy - 12, 34); emoji(g, '🪨', cx + 20, cy + 12, 32); emoji(g, '🪨', cx + 8, cy - 24, 26);
        break;
      case 'tree':
        ellipse(g, cx + 70, cy + 14, 46, 14, 'rgba(20,40,10,.25)');
        emoji(g, '🌳', cx + 70, cy - 22, 104);
        break;
      default: break;
    }
  }
  function drawObstacleLive(o, t) {
    if (o.type !== 'puddle') return;
    const { cx, cy, h } = obsPos(o);
    const k = (t * 0.8) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * (1 - k)})`; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx + 6, cy + 8, 4 + k * 16, 2 + k * 10, 0, 0, Math.PI * 2); ctx.stroke();
    ellipse(ctx, cx - 10, cy - h / 4 + Math.sin(t * 2) * 3, 8, 4, 'rgba(255,255,255,.6)');
  }
  function drawObstacleTop(o) {
    const { cx, cy, h } = obsPos(o);
    if (o.type === 'grass') { emoji(ctx, '🌿', cx + 26, cy - 22, 30); emoji(ctx, '🌿', cx - 4, cy + 30, 28); }
    if (o.type === 'tunnel') {
      const w = 124, top = cy - h / 2 - 14, H = h + 28;
      ctx.fillStyle = 'rgba(20,30,10,.3)';
      ctx.beginPath(); ctx.roundRect(cx - w / 2 + 6, top + 8, w, H, 44); ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath(); ctx.roundRect(cx - w / 2 - 4, top - 4, w + 8, H + 8, 48); ctx.fill();
      const tg = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
      tg.addColorStop(0, '#7cc95c'); tg.addColorStop(1, '#4e9a3a');
      ctx.fillStyle = tg;
      ctx.beginPath(); ctx.roundRect(cx - w / 2, top, w, H, 44); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.16)';
      ctx.beginPath(); ctx.roundRect(cx - w / 2 + 10, top + 14, 20, H - 28, 10); ctx.fill();
      for (const sy of [top + 4, top + H - 4]) { ellipse(ctx, cx, sy, 40, 13, '#6b5a45'); ellipse(ctx, cx, sy, 34, 9, '#1a1510'); }
      emoji(ctx, '🌼', cx + 38, cy - h / 4, 18);
      emoji(ctx, '🌿', cx - 40, cy + h / 4, 20);
      label(ctx, 'トンネル', cx, cy, 18);
    }
  }
  function drawGateTop(t) {
    const cx = VW / 2, gy = SY(EXIT_X);
    for (const px of [cx - 56, cx + 56]) {
      ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(px - 10, gy - 34, 20, 52, 6); ctx.fill();
      ctx.fillStyle = '#c98b4e'; ctx.beginPath(); ctx.roundRect(px - 7, gy - 31, 14, 46, 4); ctx.fill();
      ellipse(ctx, px, gy - 34, 10, 6, INK); ellipse(ctx, px, gy - 35, 7, 4, '#ffd23f');
    }
    // 遮断機（全員通過で下りる）
    const ang = -Math.PI / 2 + barrier * Math.PI / 2;
    ctx.save(); ctx.translate(cx - 52, gy - 6); ctx.rotate(ang);
    ctx.fillStyle = INK; ctx.fillRect(-2, -7, 108, 14);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#fff' : '#ff4b3e'; ctx.fillRect(i * 17.5, -5, 17.5, 10); }
    ctx.restore();
    // 看板
    const sy = gy - 66 + Math.sin(t * 2.4) * 2;
    ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(cx - 64, sy - 22, 128, 46, 14); ctx.fill();
    const sg = ctx.createLinearGradient(0, sy - 20, 0, sy + 20);
    sg.addColorStop(0, '#8ae86a'); sg.addColorStop(1, '#2fae3c');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.roundRect(cx - 60, sy - 18, 120, 38, 11); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.beginPath(); ctx.roundRect(cx - 54, sy - 15, 108, 12, 6); ctx.fill();
    label(ctx, 'ゴール', cx, sy + 2, 21);
  }

  // ---------- 動物 ----------
  const laneOff = (a) => (a.lane - (sim.animals.length - 1) / 2) * 8;
  function animalPose(a, t) {
    const spec = ANIMALS[a.type];
    let wx = a.x, alpha = 1;
    if (a.done) { const d = t - a.doneT; wx = EXIT_X + d * a.speed; alpha = Math.max(0, 1 - d / 0.5); }
    const bx = SX(L.yAt(wx, a.route, level)) + laneOff(a);
    const by = SY(wx);
    let dx = 0, dy = 0, sc = 1, rot = 0, anim = 'walk';
    const waiting = a.waitT > 0;
    if (a.inObs && a.cur && a.b) {
      const o = a.cur;
      const p = Math.max(0, Math.min(1, (a.x - (o.x - o.w / 2)) / o.w));
      const s = Math.sin(Math.PI * p);
      anim = a.b.anim;
      switch (anim) {
        case 'jump': sc = 1 + 0.42 * s; dy = -16 * s; break;
        case 'swing': dx = -44 * s; dy = -10 * s; sc = 1 + 0.12 * s; rot = Math.sin(t * 10) * 0.2; break;
        case 'climb': sc = 1 + 0.18 * s; if (o.type === 'tree' && waiting) { dx = 46; dy = -20; } break;
        case 'detour': dx = 52 * s; break;
        case 'swim': sc = 0.9; break;
        case 'slide': rot = -0.4; break;
        default: if (o.type === 'tree' && waiting) dx = 24; break;
      }
    }
    if (spec.flying) {
      if (waiting && a.cur && a.cur.type === 'tree') { dx = 62; dy = -48; sc = 0.9; }
      else if (!waiting) { dy = -26 + Math.sin(t * 9 + a.lane) * 4; sc = 1.04; }
    } else if (!waiting && !a.done && ['walk', 'splash', 'tunnel', 'detour', 'swim'].includes(anim)) {
      dy -= Math.abs(Math.sin(t * 11 + a.lane * 1.7)) * 5;
    }
    if (waiting && !spec.flying) rot += Math.sin(t * 6 + a.lane) * 0.06;
    return { x: bx + dx, y: by + dy, bx: bx + dx, by, sc, rot, alpha, anim, spec, waiting, lift: Math.max(0, -dy) + (sc - 1) * 60 };
  }
  function bubble(icon, x, y, t) {
    const s = 1 + Math.sin(t * 5) * 0.06;
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(-16, 24); ctx.lineTo(2, 16); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-7, 11); ctx.lineTo(-12, 19); ctx.lineTo(1, 13); ctx.fill();
    ctx.restore();
    emoji(ctx, icon, x, y + 1, 18);
  }
  function drawAnimal(a, p, t) {
    if (p.alpha <= 0) return;
    ctx.save(); ctx.globalAlpha = 0.22 * p.alpha;
    ellipse(ctx, p.bx, p.by + 20, Math.max(8, 20 - p.lift * 0.12), Math.max(3, 7 - p.lift * 0.05), '#000');
    ctx.restore();
    if (p.anim === 'swim') { ctx.save(); ctx.globalAlpha = 0.8; ellipse(ctx, p.x, p.y + 14, 26, 7, '#d8f3ff'); ctx.restore(); }
    emoji(ctx, p.spec.emoji, p.x, p.y, SPRITE * p.sc, p.spec.flip, p.alpha, p.rot);
    if (a.done) return;
    const mood = a.mood && (!a.moodDone || (a.waitT > 0 && a.waitIcon === MOODS[a.mood].icon));
    if (mood) bubble(MOODS[a.mood].icon, p.x + 26, p.y - 34, t);
    else if (a.waitIcon && a.waitT > 0) bubble(a.waitIcon, p.x + 26, p.y - 34, t);
  }

  // ---------- 密猟者 ----------
  const poacherScreen = () => ({ x: SX(poacher.y), y: SY(poacher.x) });
  function updatePoacher(dt) {
    const p = poacher; if (!p || !sim) return;
    const live = sim.animals.filter((a) => !a.done);
    p.t += dt;
    if (p.state === 'chase') {
      let target;
      if (live.length) {
        const trail = live.reduce((m, a) => (a.x < m.x ? a : m));
        target = trail.x - (trail.waitT > 0 ? 82 : 150);
        if (p.x < SPLIT_A - 70) p.route = trail.route;
        p.gap = trail.x - p.x;
      } else { target = EXIT_X - 78; p.gap = 999; }
      target = Math.min(target, EXIT_X - 78);
      const d = target - p.x;
      p.v = d > 0 ? Math.min(215 * level.speedMul, d * 3.2) : 0;
      p.x += p.v * dt;
      if (!live.length && EXIT_X - 78 - p.x < 4 && barrier > 0.95) {
        p.state = 'blocked'; p.t = 0;
        shake = REDUCED ? 0 : 0.35;
        Sound.thud();
        const s = poacherScreen();
        floaters.push({ e: '💢', x: s.x + 24, y: s.y - 40, t: 0, life: 1.1, size: 34 });
        burst(s.x, s.y - 30, 10, ['#d9b47a', '#b48a55', '#f2e0b8'], 130);
      }
    } else if (p.state === 'blocked') { if (p.t > 0.7) { p.state = 'retreat'; p.t = 0; } }
    else { p.x -= 300 * dt; p.alpha = Math.max(0, p.alpha - dt * 0.5); }
    const ty = L.yAt(p.x, p.route, level);
    p.y += (ty - p.y) * Math.min(1, dt * 10);
    if ((p.v > 30 || p.state === 'retreat') && Math.random() < 0.5) {
      const s = poacherScreen();
      const back = p.state === 'retreat' ? -34 : 34;
      particles.push({ x: s.x + (Math.random() - 0.5) * 20, y: s.y + back, vx: (Math.random() - 0.5) * 30, vy: (p.state === 'retreat' ? -30 : 30) * Math.random(), life: 0.8, t: 0, r: 5 + Math.random() * 7, dust: true, layer: 'under' });
    }
  }
  function drawPoacher(t) {
    const p = poacher;
    if (!p || p.alpha <= 0) return;
    const { x, y } = poacherScreen();
    if (y > VHs + 80) return;
    const up = p.state !== 'retreat';
    ctx.save(); ctx.globalAlpha = p.alpha;
    if (up && p.state === 'chase') {
      const night = areaOf(current).night;
      const lg = ctx.createLinearGradient(0, y - 30, 0, y - 210);
      lg.addColorStop(0, `rgba(255,240,170,${night ? 0.5 : 0.28})`); lg.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.moveTo(x - 14, y - 30); ctx.lineTo(x - 56, y - 210); ctx.lineTo(x + 56, y - 210); ctx.lineTo(x + 14, y - 30); ctx.closePath(); ctx.fill();
    }
    ellipse(ctx, x + 4, y + 6, 24, 36, 'rgba(0,0,0,.25)');
    const jig = p.v > 10 ? Math.sin(t * 30) * 1.2 : 0;
    const sx = p.state === 'blocked' ? Math.sin(p.t * 60) * 3 : 0;
    emoji(ctx, '🚙', x + jig + sx, y, 70, false, 1, up ? -Math.PI / 2 : Math.PI / 2);
    emoji(ctx, '🥷', x + sx, y + (up ? 6 : -6), 26);
    ctx.restore();
    if (p.state === 'chase' && p.gap < 120 && Math.floor(t * 6) % 2 === 0) emoji(ctx, '❗', x + 34, y - 30, 26);
    if (p.state === 'chase' && p.t < 3.5) {
      ctx.save(); ctx.globalAlpha = Math.min(1, (3.5 - p.t) * 1.5);
      ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(x - 46, y + 38, 92, 28, 14); ctx.fill();
      ctx.fillStyle = '#e0403a'; ctx.beginPath(); ctx.roundRect(x - 43, y + 41, 86, 22, 11); ctx.fill();
      label(ctx, 'みつりょう者', x, y + 52, 13);
      ctx.restore();
    }
  }

  // ---------- パーティクル ----------
  function burst(x, y, n, colors, spd) {
    if (REDUCED) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = spd * (0.4 + Math.random() * 0.8);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.7 + Math.random() * 0.5, t: 0, r: 3 + Math.random() * 3, color: colors[i % colors.length], g: 200, layer: 'over', star: Math.random() < 0.4 });
    }
  }
  function updateParticles(dt) {
    for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.g) p.vy += p.g * dt; }
    particles = particles.filter((p) => p.t < p.life);
    for (const f of floaters) f.t += dt;
    floaters = floaters.filter((f) => f.t < f.life);
  }
  function drawParticles(layer) {
    for (const p of particles) {
      if (p.layer !== layer) continue;
      const k = 1 - p.t / p.life;
      if (p.dust) { ellipse(ctx, p.x, p.y, p.r * (1.6 - k * 0.6), p.r * (1.6 - k * 0.6), `rgba(200,170,120,${0.5 * k})`); continue; }
      ctx.save(); ctx.globalAlpha = k; ctx.fillStyle = p.color;
      if (p.star) { ctx.translate(p.x, p.y); ctx.rotate(p.t * 6); ctx.fillRect(-p.r, -p.r / 3, p.r * 2, p.r / 1.5); ctx.fillRect(-p.r / 3, -p.r, p.r / 1.5, p.r * 2); }
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    }
  }
  function drawFloaters() {
    for (const f of floaters) {
      const k = f.t / f.life;
      const s = k < 0.15 ? 0.5 + (k / 0.15) * 0.6 : 1.1 - Math.min(0.1, k - 0.15);
      const y = f.y - k * 34;
      const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      if (f.e) { emoji(ctx, f.e, f.x, y, (f.size || 26) * s, false, a); continue; }
      ctx.save(); ctx.globalAlpha = a; ctx.translate(f.x, y); ctx.scale(s, s);
      label(ctx, f.text, 0, 0, f.size || 20, f.color);
      ctx.restore();
    }
  }
  function drawWeather(t) {
    const ar = areaOf(current);
    if (ar.fog) for (let i = 0; i < 5; i++) {
      const y = ((t * 16 + i * 260) % (VHs + 400)) - 200, x = 60 + ((i * 157) % VW);
      const fg = ctx.createRadialGradient(x, y, 10, x, y, 200);
      fg.addColorStop(0, 'rgba(255,255,255,.26)'); fg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = fg; ctx.fillRect(x - 200, y - 200, 400, 400);
    }
    if (ar.rain && !REDUCED) {
      ctx.strokeStyle = 'rgba(225,235,255,.4)'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = 0; i < 80; i++) {
        const x = ((i * 137.5 + t * 90) % (VW + 60)) - 30, y = ((i * 71.3 + t * 620) % (VHs + 40)) - 20;
        ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 18);
      }
      ctx.stroke();
    }
    if (ar.night) for (let i = 0; i < 20; i++) {
      const x = (i * 97) % VW, y = (i * 211) % VHs, a = (Math.sin(t * 2 + i) + 1) / 2;
      ctx.fillStyle = `rgba(220,255,140,${0.25 + a * 0.55})`;
      ctx.beginPath(); ctx.arc(x + Math.sin(t + i) * 8, y + Math.cos(t * 0.8 + i) * 6, 2.4, 0, Math.PI * 2); ctx.fill();
    }
  }

  function render(t) {
    if (!canvas.width) return;
    if (!bg) prerender();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const sx = shake > 0 ? (Math.random() - 0.5) * 12 * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * 12 * shake : 0;
    ctx.setTransform(scale, 0, 0, scale, sx * scale, sy * scale);
    ctx.drawImage(bg, 0, 0, VW, VHs);
    if (level) for (const o of level.obstacles) drawObstacleLive(o, t);
    drawParticles('under');
    if (sim) {
      drawPoacher(t);
      const poses = sim.animals.map((a) => ({ a, p: animalPose(a, t) }));
      const ground = poses.filter((q) => !q.p.spec.flying).sort((m, n) => m.p.by - n.p.by);
      for (const q of ground) drawAnimal(q.a, q.p, t);
      if (level) for (const o of level.obstacles) drawObstacleTop(o);
      for (const q of poses.filter((q) => q.p.spec.flying)) drawAnimal(q.a, q.p, t);
    } else if (level) for (const o of level.obstacles) drawObstacleTop(o);
    drawGateTop(t);
    drawWeather(t);
    drawParticles('over');
    drawFloaters();
  }

  // ---------- 進行 ----------
  function onArrive(a, idx) {
    const x = SX(L.yAt(EXIT_X, a.route, level)) + laneOff(a), y = SY(EXIT_X);
    burst(x, y, 18, ['#ffe169', '#ffffff', '#8ae86a', '#ff9ff3'], 170);
    floaters.push({ text: 'セーフ!', x, y: y - 30, t: 0, life: 1, size: 20, color: '#ffe169' });
    Sound.arrive(idx);
    const b = $$('#board .b')[idx];
    if (b) b.classList.add('on');
  }
  function stepWorld() {
    if (!sim) return;
    const before = sim.finished.length;
    if (sim.finished.length < sim.animals.length) L.stepSim(sim); else sim.t += DT;
    for (let i = before; i < sim.finished.length; i++) onArrive(sim.animals.find((x) => x.type === sim.finished[i]), i);
    if (sim.finished.length === sim.animals.length) barrier = Math.min(1, barrier + DT * 5);
    updatePoacher(DT);
  }
  function frame(ts) {
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
    lastTs = ts; wallT += dt;
    if (phase === 'countdown') {
      countT += dt;
      const n = Math.floor(countT / 0.75);
      if (n !== countShown) {
        countShown = n;
        if (n < 3) { $('#countdown').innerHTML = `<span>${3 - n}</span>`; Sound.count(); }
        else { $('#countdown').innerHTML = ''; startRun(); }
      }
    }
    if (sim && ['watch', 'answer', 'result'].includes(phase)) {
      acc += dt;
      while (acc >= DT) { acc -= DT; stepWorld(); }
      const all = sim.finished.length === sim.animals.length;
      if (phase === 'watch' && all && (!poacher || poacher.state === 'retreat')) {
        endTimer += dt;
        if (endTimer > 0.5) showAnswer();
      }
    }
    if (shake > 0) shake = Math.max(0, shake - dt);
    updateParticles(dt);
    let danger = 0;
    if (poacher && poacher.state === 'chase' && phase === 'watch') danger = Math.max(0, Math.min(1, (130 - poacher.gap) / 60));
    $('#vignette').style.opacity = danger ? (danger * (0.55 + Math.sin(wallT * 8) * 0.25)).toFixed(3) : '0';
    if (phase !== 'home') render(sim ? sim.t : wallT);
    requestAnimationFrame(frame);
  }

  // ---------- 画面切り替え ----------
  function showScreen(id) {
    for (const s of ['scr-home', 'scr-game']) {
      const el = $('#' + s);
      const on = s === id;
      el.classList.toggle('hidden', !on);
      if (on) { el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }
    }
  }
  const overlay = (id, on) => $('#' + id).classList.toggle('hidden', !on);

  function refreshTop() {
    const st = totalStars();
    $('#p-lv').textContent = 1 + Math.floor(st / 6);
    $('#p-xp').style.width = `${((st % 6) / 6) * 100}%`;
    $('#s-stars').textContent = st;
    $('#s-owned').textContent = totalOwned();
    $('#sound-ico').textContent = save.sound ? '🔊' : '🔇';
  }

  function goHome(t) {
    phase = 'home';
    sim = null; poacher = null;
    for (const id of ['ov-intro', 'ov-answer', 'ov-result']) overlay(id, false);
    showScreen('scr-home');
    refreshTop();
    switchTab(t || tab);
  }

  function switchTab(t) {
    tab = t;
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    for (const v of ['home', 'map', 'zukan']) $('#view-' + v).classList.toggle('hidden', v !== t);
    if (t === 'home') renderHome();
    if (t === 'map') { mapArea = Math.floor((Math.min(save.maxLevel, MAX_LEVEL) - 1) / 10); renderMap(); }
    if (t === 'zukan') renderZukan();
  }

  // ホーム（牧場）
  let petTimer = null;
  function renderHome() {
    const next = Math.min(save.maxLevel, MAX_LEVEL);
    const ar = areaOf(next);
    $('#home-stage').textContent = next;
    $('#home-area').innerHTML = `<span class="emo">${ar.emo}</span> ${ar.name}`;
    renderPasture();
  }
  function renderPasture() {
    const box = $('#pasture');
    box.querySelectorAll('.pet').forEach((e) => e.remove());
    const list = [];
    for (const k of ROSTER) { const o = owned(k); for (let r = 2; r >= 0; r--) if (o[r]) list.push({ k, r: r + 1 }); }
    list.sort((a, b) => b.r - a.r);
    const show = list.slice(0, 12);
    $('#pasture-empty').classList.toggle('hidden', show.length > 0);
    show.forEach((it) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `pet r${it.r}`;
      el.dataset.k = it.k;
      el.innerHTML = `<span class="sh"></span><span class="wrap${ANIMALS[it.k].flip ? ' flip' : ''}"><span class="sp var-${it.k}-${it.r}">${ANIMALS[it.k].emoji}</span></span>${it.r > 1 ? `<span class="rk">★${it.r}</span>` : ''}`;
      el.style.left = `${15 + Math.random() * 70}%`;
      el.style.top = `${30 + Math.random() * 55}%`;
      el.addEventListener('click', () => {
        Sound.pop(); buzz(10);
        el.classList.remove('jump'); void el.offsetWidth; el.classList.add('jump');
        const h = document.createElement('span'); h.className = 'heart'; h.textContent = '💗';
        el.appendChild(h); setTimeout(() => h.remove(), 900);
      });
      box.appendChild(el);
    });
    clearInterval(petTimer);
    petTimer = setInterval(() => {
      if (phase !== 'home' || tab !== 'home') return;
      box.querySelectorAll('.pet').forEach((el) => {
        if (Math.random() < 0.45) return;
        const nx = 12 + Math.random() * 76, ny = 28 + Math.random() * 60;
        const right = nx > parseFloat(el.style.left);
        const nativeLeft = ANIMALS[el.dataset.k].flip; // flip=true の絵文字は元々左向き
        el.querySelector('.wrap').classList.toggle('flip', right ? nativeLeft : !nativeLeft);
        el.style.left = `${nx}%`; el.style.top = `${ny}%`;
      });
    }, 2700);
  }

  // ステージマップ
  const NODE_POS = [[22, 90], [52, 84], [80, 74], [62, 62], [30, 56], [18, 42], [46, 34], [78, 28], [64, 15], [34, 9]];
  function renderMap() {
    const map = $('#map');
    map.querySelectorAll('.node, .map-deco').forEach((e) => e.remove());
    const ar = AREAS[mapArea];
    const from = mapArea * 10 + 1;
    $('#map-no').textContent = `AREA ${mapArea + 1}`;
    $('#map-name').textContent = ar.name;
    let got = 0;
    for (let n = from; n < from + 10; n++) got += save.stars[n] || 0;
    $('#map-stars').textContent = `★ ${got} / 30`;
    $('#map-prev').disabled = mapArea === 0;
    $('#map-next').disabled = mapArea === AREAS.length - 1;
    map.style.background = `repeating-linear-gradient(135deg, ${ar.g[0]} 0 16px, ${ar.g[1]} 16px 32px)`;
    map.classList.toggle('locked', from > save.maxLevel);
    $('#map-line').setAttribute('points', NODE_POS.map((p) => p.join(',')).join(' '));
    const rnd = seeded(mapArea + 99);
    for (let i = 0; i < 9; i++) {
      const d = document.createElement('span');
      d.className = 'map-deco emo';
      d.textContent = ar.decor[i % ar.decor.length];
      d.style.left = `${4 + rnd() * 88}%`; d.style.top = `${4 + rnd() * 88}%`;
      map.appendChild(d);
    }
    NODE_POS.forEach(([x, y], i) => {
      const n = from + i;
      const s = save.stars[n] || 0;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'node' + (s ? ' cleared' : '') + (n === save.maxLevel && !s ? ' current' : '');
      b.style.left = `${x}%`; b.style.top = `${y}%`;
      b.disabled = n > save.maxLevel;
      b.innerHTML = `${n}${s ? `<span class="ns">${[0, 1, 2].map((j) => `<i class="${j < s ? 'on' : ''}">★</i>`).join('')}</span>` : ''}`;
      b.addEventListener('click', () => { Sound.tap(); enterStage(n); });
      map.appendChild(b);
    });
  }

  // 図鑑
  function renderZukan() {
    const grid = $('#zukan-grid');
    grid.innerHTML = '';
    let have = 0;
    ROSTER.forEach((k) => {
      const o = owned(k), best = bestRank(k);
      have += o.filter(Boolean).length;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `zc${best ? ` best${best}` : ' locked'}`;
      b.innerHTML = `<span class="ze ${best ? `var-${k}-${best}` : ''}">${ANIMALS[k].emoji}</span><span class="zn">${best ? SPECIES[k].ranks[best - 1] : '？？？'}</span><span class="zr">${[1, 2, 3].map((r) => `<i class="${o[r - 1] ? 'h' + r : ''}">★</i>`).join('')}</span>`;
      b.addEventListener('click', () => { Sound.tap(); openDetail(k); });
      grid.appendChild(b);
    });
    $('#zukan-count').textContent = `${have} / ${ROSTER.length * 3}`;
  }
  function openDetail(k) {
    const o = owned(k), known = bestRank(k) > 0, best = bestRank(k) || 1, sp = SPECIES[k];
    $('#detail-card').innerHTML =
      `<button class="round-btn red close-x" type="button" data-close aria-label="とじる">✕</button>` +
      `<div class="ribbon"><small>No.${String(ROSTER.indexOf(k) + 1).padStart(2, '0')}</small>${known ? ANIMALS[k].name : '？？？'}</div>` +
      `<div class="big f${best}"><span class="e ${known ? `var-${k}-${best}` : ''}" style="${known ? '' : 'filter:brightness(0);opacity:.3'}">${ANIMALS[k].emoji}</span></div>` +
      `<div class="dn">${known ? sp.ranks[best - 1] : '？？？'}</div>` +
      `<div class="dd">${known ? sp.text : `ステージ ${L.ANIMAL_UNLOCK[k]} から出会える`}</div>` +
      `<div class="ranks">${[1, 2, 3].map((r) => {
        const c = o[r - 1];
        return `<div class="rk-row${c ? '' : ' no'}"><div class="mini f${r}"><span class="e var-${k}-${r}">${ANIMALS[k].emoji}</span></div>` +
          `<div class="nm">${c ? sp.ranks[r - 1] : '？？？'}<small>${'★'.repeat(r)}　出現率 ${RANK_RATE[r - 1] * 100}%</small></div>` +
          `<div class="cnt">${c ? `×${c}` : '-'}</div></div>`;
      }).join('')}</div>`;
    overlay('ov-detail', true);
  }

  // ---------- ステージ ----------
  function loadLevel(n) {
    current = n;
    level = L.getLevel(n);
    decor = makeDecor(n);
    bg = null;
  }
  function resetRun() {
    sim = L.createSim(level);
    poacher = { x: -420, y: ROAD_Y, route: 'main', state: 'chase', t: 0, alpha: 1, v: 0, gap: 999 };
    barrier = 0; acc = 0; endTimer = 0; particles = []; floaters = [];
    $('#board').innerHTML = '<span class="b"></span>'.repeat(level.animals.length);
  }

  function enterStage(n) {
    loadLevel(n);
    attempts = 0;
    sim = null; poacher = null; barrier = 0;
    showScreen('scr-game');
    requestAnimationFrame(resize);
    const ar = areaOf(n);
    $('#g-stage').innerHTML = `<span class="no">${n}</span><span class="emo">${ar.emo}</span>${ar.name}`;
    $('#board').innerHTML = '';
    $('#watch-tip').classList.add('hidden');
    for (const id of ['ov-answer', 'ov-result']) overlay(id, false);
    phase = 'intro';
    renderIntro();
  }

  function newsOf(n) {
    const out = [];
    ROSTER.forEach((k) => { if (L.ANIMAL_UNLOCK[k] === n && n > 1) out.push({ e: ANIMALS[k].emoji, t: ANIMALS[k].name, s: SPECIES[k].text }); });
    Object.keys(OBSTACLES).forEach((k) => { if (OBSTACLES[k].unlock === n) out.push({ e: OBS_EMO[k], t: OBSTACLES[k].name, s: k === 'tunnel' ? '中に入ると見えない！' : 'どうぶつごとに越え方がちがう' }); });
    Object.keys(MOODS).forEach((k) => { if (MOODS[k].unlock === n) out.push({ e: MOODS[k].icon, t: MOODS[k].label, s: `${OBSTACLES[MOODS[k].obs].name}で長く止まる` }); });
    if (n === L.BRANCH_UNLOCK) out.push({ e: '🔀', t: '分かれ道', s: 'ゴールの手前で合流する' });
    return out;
  }
  function renderIntro() {
    const n = current, ar = areaOf(n);
    const cast = level.animals.map((a) => a.type).sort((p, q) => ROSTER.indexOf(p) - ROSTER.indexOf(q));
    const feats = [...new Set(level.obstacles.map((o) => o.type))].map((t) => `<span class="feat"><span class="emo">${OBS_EMO[t]}</span>${OBSTACLES[t].name}</span>`);
    if (level.branch) feats.push('<span class="feat"><span class="emo">🔀</span>分かれ道</span>');
    [...new Set(level.animals.filter((a) => a.mood).map((a) => a.mood))].forEach((m) => feats.push(`<span class="feat"><span class="emo">${MOODS[m].icon}</span>${MOODS[m].label}</span>`));
    feats.push('<span class="feat danger"><span class="emo">🚙</span>みつりょう者</span>');
    const news = newsOf(n);
    $('#intro-card').innerHTML =
      `<div class="ribbon"><small>STAGE</small>${n}</div>` +
      `<div class="area"><span class="emo">${ar.emo}</span> ${ar.name}${save.stars[n] ? `　<span style="color:#ffb31a">${'★'.repeat(save.stars[n])}</span>` : ''}</div>` +
      `<div class="cast">${cast.map((k, i) => `<span style="animation-delay:${i * 0.05}s">${ANIMALS[k].emoji}</span>`).join('')}</div>` +
      `<div class="feats">${feats.join('')}</div>` +
      (news.length ? `<div class="news">${news.map((x, i) => `<div class="newb" style="animation-delay:${0.15 + i * 0.08}s"><span class="tagnew">NEW</span><span class="emo">${x.e}</span><div>${x.t}<small>${x.s}</small></div></div>`).join('')}</div>` : '') +
      `<button class="btn btn-yellow" type="button" id="btn-go">スタート</button>`;
    $('#btn-go').addEventListener('click', beginWatch);
    overlay('ov-intro', true);
  }

  function beginWatch() {
    Sound.ensure(); Sound.tap();
    overlay('ov-intro', false); overlay('ov-answer', false); overlay('ov-result', false);
    resetRun();
    phase = 'countdown';
    countT = 0; countShown = -1;
    const moods = [...new Set(level.animals.filter((a) => a.mood).map((a) => a.mood))];
    const tip = $('#watch-tip');
    tip.innerHTML = `<span>👀 ゴールの順番をおぼえて！</span>${moods.map((m) => `<span class="emo">${MOODS[m].icon}</span>`).join('')}`;
    tip.classList.remove('hidden');
  }
  function startRun() {
    phase = 'watch';
    acc = 0;
    Sound.go();
    setTimeout(() => Sound.honk(), 450);
    const b = $('#banner');
    b.textContent = 'にげろー！';
    b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  }

  // 回答
  const answerTypes = () => level.animals.map((a) => a.type).sort((p, q) => ROSTER.indexOf(p) - ROSTER.indexOf(q));
  function showAnswer() {
    phase = 'answer';
    answer = [];
    $('#watch-tip').classList.add('hidden');
    overlay('ov-answer', true);
    renderAnswer();
  }
  function renderAnswer(popI) {
    const types = answerTypes();
    $('#slots').innerHTML = types.map((_, i) => {
      const k = answer[i];
      return `<button type="button" class="slot${k ? ' filled' : ''}${i === answer.length ? ' next' : ''}" data-i="${i}"><span class="num">${i + 1}</span>${k ? `<span class="f"${popI === i ? '' : ' style="animation:none"'}>${ANIMALS[k].emoji}</span>` : ''}</button>`;
    }).join('');
    $('#choices').innerHTML = types.map((k) => `<button type="button" class="choice" data-k="${k}"${answer.includes(k) ? ' disabled' : ''}><span class="e">${ANIMALS[k].emoji}</span><span class="n">${ANIMALS[k].name}</span></button>`).join('');
    $('#answer-counter').textContent = `${answer.length}/${types.length}`;
    $('#btn-undo').disabled = !answer.length;
    $('#btn-check').disabled = answer.length !== types.length;
  }
  $('#slots').addEventListener('click', (e) => {
    const b = e.target.closest('.slot.filled'); if (!b) return;
    answer.splice(+b.dataset.i, 1); Sound.untap(); renderAnswer();
  });
  $('#choices').addEventListener('click', (e) => {
    const b = e.target.closest('.choice'); if (!b || b.disabled || phase !== 'answer') return;
    answer.push(b.dataset.k); Sound.tap(); buzz(8);
    renderAnswer(answer.length - 1);
  });

  const cells = (list, marks) => list.map((k, i) => `<div class="cell${marks ? (marks[i] ? ' ok' : ' ng') : ''}" style="animation-delay:${i * 0.06}s">${ANIMALS[k].emoji}${marks ? `<span class="m">${marks[i] ? '○' : '×'}</span>` : ''}</div>`).join('');
  const FORCE_RANK = (location.search.match(/[?&]rank=([123])/) || [])[1];
  function rollRank() { if (FORCE_RANK) return +FORCE_RANK; const r = Math.random(); return r < RANK_RATE[2] ? 3 : r < RANK_RATE[2] + RANK_RATE[1] ? 2 : 1; }

  function checkAnswer() {
    if (phase !== 'answer') return;
    overlay('ov-answer', false);
    phase = 'result';
    const correct = level.answer;
    const marks = answer.map((k, i) => k === correct[i]);
    const card = $('#result-card');
    if (marks.every(Boolean)) {
      const stars = attempts === 0 ? 3 : attempts === 1 ? 2 : 1;
      save.stars[current] = Math.max(save.stars[current] || 0, stars);
      save.maxLevel = Math.max(save.maxLevel, Math.min(MAX_LEVEL, current + 1));
      const rewards = level.animals.map((a) => {
        const r = rollRank();
        const o = owned(a.type).slice();
        const isNew = !o[r - 1];
        o[r - 1]++;
        save.owned[a.type] = o;
        return { k: a.type, r, isNew };
      });
      persist();
      Sound.clear();
      confetti(60);
      card.innerHTML =
        `<div class="ribbon gold">CLEAR!</div>` +
        `<div class="stars3">${[0, 1, 2].map((i) => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.2 + i * 0.2}s">★</span>`).join('')}</div>` +
        `<div class="r-title">保護したどうぶつ</div>` +
        `<div class="rewards">${rewards.map((w) => `<div class="rc"><div class="in"><div class="face back">?</div><div class="face front f${w.r}"><span class="e var-${w.k}-${w.r}">${ANIMALS[w.k].emoji}</span><span class="st">${'★'.repeat(w.r)}</span></div></div>${w.isNew ? '<span class="newtag">NEW</span>' : ''}</div>`).join('')}</div>` +
        `<div class="btn-row"><button class="btn btn-blue small" type="button" data-act="home">ホーム</button>${current < MAX_LEVEL ? '<button class="btn btn-yellow small" type="button" data-act="next">つぎへ ▶</button>' : ''}</div>`;
      for (let i = 0; i < stars; i++) setTimeout(() => Sound.star(i), 250 + i * 200);
      revealRewards(rewards);
    } else {
      attempts++;
      Sound.wrong(); buzz([20, 40, 20]);
      card.innerHTML =
        `<div class="ribbon gray">ざんねん…</div>` +
        `<div class="lose-msg">${correct.length}匹中 ${marks.filter(Boolean).length}匹 正解</div>` +
        `<div class="cmp"><div class="cmp-row"><span class="lbl">あなた</span><div class="cells">${cells(answer, marks)}</div></div>` +
        `<div class="cmp-row"><span class="lbl">せいかい</span><div class="cells">${cells(correct)}</div></div></div>` +
        `<div class="btn-row"><button class="btn btn-blue small" type="button" data-act="home">ホーム</button><button class="btn btn-yellow small" type="button" data-act="retry">もう一回</button></div>`;
    }
    overlay('ov-result', true);
    refreshTop();
  }

  let revealTimers = [];
  function revealRewards(rewards) {
    revealTimers.forEach(clearTimeout);
    revealTimers = [];
    const els = $$('#result-card .rc');
    let t = 900;
    rewards.forEach((w, i) => {
      const el = els[i];
      if (w.r === 3) { revealTimers.push(setTimeout(() => el.classList.add('shake'), t)); t += 700; }
      revealTimers.push(setTimeout(() => {
        el.classList.remove('shake');
        el.classList.add('open');
        Sound.flip();
        if (w.r === 2) { Sound.rare(); popText('レア！', 'rare'); }
        if (w.r === 3) {
          Sound.ultra(); buzz([30, 30, 60]);
          const f = $('#flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
          popText(`超激レア!!<small>${SPECIES[w.k].ranks[2]}</small>`, '');
          confetti(120);
        }
      }, t));
      t += w.r === 3 ? 1300 : w.r === 2 ? 650 : 280;
    });
  }
  function popText(text, cls) {
    const d = document.createElement('div');
    d.className = 'super ' + cls; d.innerHTML = text;
    $('#fx').appendChild(d);
    setTimeout(() => d.remove(), 1900);
  }
  function confetti(n) {
    if (REDUCED) return;
    const colors = ['#ffd23f', '#5ad15a', '#ff5f5f', '#45b2ff', '#ffffff', '#b06cff', '#ff9ff3'];
    const fx = $('#fx');
    for (let i = 0; i < n; i++) {
      const c = document.createElement('i');
      c.className = 'conf';
      c.style.left = `${Math.random() * 100}%`;
      c.style.background = colors[i % colors.length];
      c.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
      c.style.setProperty('--rot', `${(Math.random() - 0.5) * 1440}deg`);
      c.style.animationDuration = `${1.8 + Math.random() * 1.6}s`;
      c.style.animationDelay = `${Math.random() * 0.4}s`;
      fx.appendChild(c);
      setTimeout(() => c.remove(), 4200);
    }
  }

  // ---------- イベント ----------
  $$('.tab').forEach((b) => b.addEventListener('click', () => { if (b.dataset.tab !== tab) { Sound.tap(); switchTab(b.dataset.tab); } }));
  $('#btn-play').addEventListener('click', () => { Sound.ensure(); Sound.tap(); enterStage(Math.min(save.maxLevel, MAX_LEVEL)); });
  $('#btn-sound').addEventListener('click', () => { save.sound = !save.sound; persist(); refreshTop(); Sound.tap(); });
  $('#btn-quit').addEventListener('click', () => { Sound.tap(); revealTimers.forEach(clearTimeout); goHome(); });
  $('#map-prev').addEventListener('click', () => { if (mapArea > 0) { mapArea--; Sound.tap(); renderMap(); } });
  $('#map-next').addEventListener('click', () => { if (mapArea < AREAS.length - 1) { mapArea++; Sound.tap(); renderMap(); } });
  $('#btn-undo').addEventListener('click', () => { if (answer.length) { answer.pop(); Sound.untap(); renderAnswer(); } });
  $('#btn-check').addEventListener('click', checkAnswer);
  $('#result-card').addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    Sound.tap();
    revealTimers.forEach(clearTimeout);
    if (b.dataset.act === 'home') goHome('home');
    if (b.dataset.act === 'next') enterStage(current + 1);
    if (b.dataset.act === 'retry') beginWatch();
  });
  $('#ov-detail').addEventListener('click', (e) => {
    if (e.target.id === 'ov-detail' || e.target.closest('[data-close]')) { Sound.tap(); overlay('ov-detail', false); }
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());

  // 確認用：URL に ?unlock を付けると全ステージ解放
  if (/[?&]unlock\b/.test(location.search)) save.maxLevel = MAX_LEVEL;

  goHome('home');
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { bg = null; });
  requestAnimationFrame(frame);
})();
