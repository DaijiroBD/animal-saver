/* アニマルセーバー — 描画・演出・画面遷移 */
(() => {
  'use strict';
  const L = window.AnimalSaver;
  const { WORLD_W, WORLD_H, ROAD_Y, EXIT_X, SPLIT_A, ANIMALS, OBSTACLES, ROSTER, MOODS, DT, MAX_LEVEL } = L;
  const $ = (s) => document.querySelector(s);
  const canvas = $('#stage');
  const ctx = canvas.getContext('2d');
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  const UI_FONT = '"Zen Maru Gothic","Hiragino Maru Gothic ProN","Hiragino Sans",sans-serif';
  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const POACHER_GAP = 150; // 普段の追跡距離
  const POACHER_CLOSE = 78; // 動物が立ち止まったときに詰め寄る距離

  // ---------- エリア（10ステージごと） ----------
  const CHAPTERS = [
    { name: 'はじまりの草原', emo: '🌱', grass: ['#addf88', '#8fcc6c'], decor: ['🌼', '🌸', '🌱', '🌷'] },
    { name: '水辺の小道', emo: '💧', grass: ['#a3dba3', '#80c78c'], decor: ['🌱', '🪷', '🌾', '🌼'] },
    { name: 'しげみの森', emo: '🌿', grass: ['#8cc86e', '#68ad52'], decor: ['🌲', '🍄', '🌿', '🌱'], tint: 'rgba(20,60,20,.10)' },
    { name: '岩山のふもと', emo: '⛰️', grass: ['#c3d28e', '#a6b972'], decor: ['🪨', '🌾', '🌼', '🌵'] },
    { name: 'トンネル谷', emo: '🌄', grass: ['#a0ca7d', '#82b062'], decor: ['🍄', '🌿', '🪨', '🌱'], tint: 'rgba(40,40,70,.08)' },
    { name: '夕焼けサバンナ', emo: '🌅', grass: ['#e6cf7e', '#cfb662'], decor: ['🌾', '🌵', '🌳', '🌾'], tint: 'rgba(255,110,40,.16)' },
    { name: '霧の湿原', emo: '🌫️', grass: ['#a3cca9', '#88b594'], decor: ['🌾', '🪷', '🌱', '🍄'], tint: 'rgba(210,220,230,.16)', fog: true },
    { name: '月夜の森', emo: '🌙', grass: ['#759f6f', '#5e895d'], decor: ['🍄', '🌲', '✨', '🌿'], tint: 'rgba(20,30,90,.32)', night: true },
    { name: '嵐の峡谷', emo: '⛈️', grass: ['#93b17d', '#789866'], decor: ['🌿', '🪨', '🌲', '🌾'], tint: 'rgba(50,60,80,.22)', rain: true },
    { name: '最後の保護区', emo: '🏞️', grass: ['#b4e28f', '#96d072'], decor: ['🌸', '🌼', '🌷', '🦋'], tint: 'rgba(255,215,120,.10)' },
  ];
  const chapterOf = (n) => CHAPTERS[Math.min(CHAPTERS.length - 1, Math.floor((n - 1) / 10))];

  // ---------- セーブ ----------
  const SAVE_KEY = 'animal-saver-v1';
  function blankSave() { return { maxLevel: 1, stars: {}, zukan: {}, rescued: {}, sound: true }; }
  function loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.maxLevel) return Object.assign(blankSave(), s);
    } catch (e) { /* ignore */ }
    return blankSave();
  }
  let save = loadSave();
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }
  const totalStars = () => Object.values(save.stars).reduce((s, v) => s + v, 0);

  // ---------- サウンド（WebAudioで合成） ----------
  const Sound = {
    ac: null,
    ensure() {
      if (!this.ac) { try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
      if (this.ac.state === 'suspended') this.ac.resume();
      return this.ac;
    },
    tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slide = 0) {
      if (!save.sound) return;
      const c = this.ensure();
      if (!c) return;
      const t0 = c.currentTime + when;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(c.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    },
    tap() { this.tone(880, 0.07, 'triangle', 0.1); },
    untap() { this.tone(520, 0.08, 'triangle', 0.08, 0, 380); },
    count() { this.tone(660, 0.12, 'square', 0.06); },
    go() { this.tone(990, 0.25, 'square', 0.07); },
    honk() { this.tone(330, 0.16, 'sawtooth', 0.07); this.tone(311, 0.22, 'sawtooth', 0.07, 0.2); },
    arrive(i) { const f = 523.25 * Math.pow(2, (i * 2) / 12); this.tone(f, 0.18, 'triangle', 0.1); this.tone(f * 1.5, 0.22, 'sine', 0.06, 0.06); },
    barrier() { this.tone(160, 0.18, 'square', 0.08, 0, 70); },
    thud() { this.tone(110, 0.25, 'sawtooth', 0.09, 0, 50); },
    clear() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.11, i * 0.11)); this.tone(1319, 0.5, 'sine', 0.07, 0.48); },
    wrong() { this.tone(300, 0.22, 'square', 0.06, 0, 200); this.tone(200, 0.35, 'square', 0.06, 0.2, 120); },
    star(i) { this.tone(1046 + i * 220, 0.15, 'sine', 0.08); },
  };
  const buzz = (ms) => { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch (e) { /* ignore */ } };

  // ---------- 状態 ----------
  // title | intro | countdown | watch | answer | result | review
  let mode = 'title';
  let level = null;
  let current = 1;
  let sim = null;
  let acc = 0;
  let lastTs = 0;
  let endTimer = 0;
  let countT = 0;
  let countShown = -1;
  let attempts = 0;
  let answer = [];
  let lastResult = null;
  let speed = 1;
  let sheetOpen = null;
  let poacher = null;
  let barrier = 0;
  let arrived = 0;
  let shake = 0;
  let particles = [];
  let floaters = [];
  let decor = [];
  let bg = null;
  let wallT = 0;

  // ---------- キャンバス ----------
  let scale = 1;
  function resize() {
    const w = canvas.clientWidth || 800;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round((w * WORLD_H / WORLD_W) * dpr);
    scale = canvas.width / WORLD_W;
    bg = null;
  }
  if (window.ResizeObserver) new ResizeObserver(() => resize()).observe(canvas);
  else window.addEventListener('resize', resize);

  function seeded(seed) {
    let a = (seed * 2654435761) >>> 0 || 1;
    return () => { a ^= a << 13; a >>>= 0; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
  }

  function makeDecor(n) {
    const rnd = seeded(n + 11);
    const pool = chapterOf(n).decor;
    const items = [];
    for (let i = 0; i < 30; i++) {
      const top = rnd() < 0.5;
      items.push({ x: 20 + rnd() * 900, y: top ? 70 + rnd() * 70 : 395 + rnd() * 95, e: pool[Math.floor(rnd() * pool.length)], s: 15 + rnd() * 12 });
    }
    return items;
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
    g.fillStyle = '#000'; // 色付き絵文字は fillStyle のアルファを引き継ぐため不透明にしておく
    g.fillText(ch, 0, 0);
    g.restore();
  }
  function ellipse(g, x, y, rx, ry, fill) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }
  const routesOf = (lv) => (lv && lv.branch ? ['up', 'down'] : ['main']);

  // ---------- 静的な背景（オフスクリーンに描いて使い回す） ----------
  function roadPath(g, r) {
    g.beginPath();
    for (let x = -40; x <= WORLD_W + 40; x += 6) {
      const y = L.yAt(x, r, level);
      if (x === -40) g.moveTo(x, y); else g.lineTo(x, y);
    }
  }

  function drawStatic(g) {
    const ch = chapterOf(current);
    const grad = g.createLinearGradient(0, 0, 0, WORLD_H);
    grad.addColorStop(0, ch.grass[0]);
    grad.addColorStop(1, ch.grass[1]);
    g.fillStyle = grad;
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    // 草のまだら模様
    const rnd = seeded(current * 7 + 3);
    for (let i = 0; i < 150; i++) {
      ellipse(g, rnd() * WORLD_W, rnd() * WORLD_H, 10 + rnd() * 40, 5 + rnd() * 16, rnd() < 0.5 ? 'rgba(255,255,255,.06)' : 'rgba(0,40,0,.06)');
    }
    for (let i = 0; i < 220; i++) {
      const x = rnd() * WORLD_W, y = rnd() * WORLD_H;
      g.strokeStyle = 'rgba(30,80,20,.16)';
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - 2, y - 6); g.moveTo(x + 2, y); g.lineTo(x + 3, y - 5); g.stroke();
    }
    // 保護区
    const sg = g.createLinearGradient(EXIT_X, 0, WORLD_W, 0);
    sg.addColorStop(0, 'rgba(255,255,220,.55)');
    sg.addColorStop(1, 'rgba(255,255,220,.25)');
    g.fillStyle = sg;
    g.fillRect(EXIT_X, 0, WORLD_W - EXIT_X, WORLD_H);
    for (const d of decor) emoji(g, d.e, d.x, d.y, d.s);

    // 道
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const routes = routesOf(level);
    g.save();
    g.translate(0, 5);
    g.strokeStyle = 'rgba(40,30,10,.13)'; g.lineWidth = 92;
    for (const r of routes) { roadPath(g, r); g.stroke(); }
    g.restore();
    for (const [color, width] of [['#b2834a', 88], ['#d9b779', 78], ['#e8cc94', 66]]) {
      g.strokeStyle = color; g.lineWidth = width;
      for (const r of routes) { roadPath(g, r); g.stroke(); }
    }
    // わだち
    g.setLineDash([16, 12]);
    g.strokeStyle = 'rgba(150,105,55,.28)'; g.lineWidth = 3;
    for (const r of routes) for (const dy of [-15, 15]) {
      g.beginPath();
      for (let x = -40; x <= WORLD_W + 40; x += 6) { const y = L.yAt(x, r, level) + dy; if (x === -40) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
    g.setLineDash([]);
    // 小石
    for (let i = 0; i < 70; i++) {
      const x = rnd() * WORLD_W;
      const r = routes[Math.floor(rnd() * routes.length)];
      ellipse(g, x, L.yAt(x, r, level) + (rnd() - 0.5) * 56, 1.5 + rnd() * 2.5, 1 + rnd() * 1.6, 'rgba(120,85,45,.35)');
    }
    if (level) for (const o of level.obstacles) drawObstacleGround(g, o);
    drawFence(g);
    if (ch.tint) { g.fillStyle = ch.tint; g.fillRect(0, 0, WORLD_W, WORLD_H); }
    // スタート側
    g.fillStyle = 'rgba(40,30,15,.55)';
    g.font = `700 14px ${UI_FONT}`;
    g.textAlign = 'left';
    g.fillText('◀ 密猟者の森', 10, ROAD_Y + 70);
  }

  function prerender() {
    bg = document.createElement('canvas');
    bg.width = canvas.width;
    bg.height = canvas.height;
    const g = bg.getContext('2d');
    g.setTransform(scale, 0, 0, scale, 0, 0);
    drawStatic(g);
  }

  function drawObstacleGround(g, o) {
    const y = L.yAt(o.x, o.route, level);
    const w = o.w;
    switch (o.type) {
      case 'puddle': {
        ellipse(g, o.x, y + 6, w / 2 + 7, 32, 'rgba(70,50,20,.25)');
        ellipse(g, o.x, y + 4, w / 2 + 3, 29, '#3b8bc2');
        const wg = g.createRadialGradient(o.x - 10, y - 4, 4, o.x, y + 2, w / 2);
        wg.addColorStop(0, '#9fdcff'); wg.addColorStop(1, '#4fa7de');
        ellipse(g, o.x, y + 2, w / 2, 25, wg);
        // 頭上の枝
        emoji(g, '🌳', o.x - w / 2 - 16, y - 80, 68);
        g.strokeStyle = '#6e4626'; g.lineWidth = 8; g.lineCap = 'round';
        g.beginPath(); g.moveTo(o.x - w / 2 + 4, y - 80); g.quadraticCurveTo(o.x, y - 96, o.x + w / 2 + 10, y - 76); g.stroke();
        g.strokeStyle = '#8a5a33'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(o.x - w / 2 + 6, y - 82); g.quadraticCurveTo(o.x, y - 97, o.x + w / 2 + 8, y - 78); g.stroke();
        emoji(g, '🍃', o.x + w / 2 + 12, y - 80, 18);
        emoji(g, '🍃', o.x + 6, y - 92, 14);
        break;
      }
      case 'mud':
        ellipse(g, o.x, y + 5, w / 2 + 6, 33, 'rgba(60,35,10,.25)');
        ellipse(g, o.x, y + 2, w / 2, 29, '#6e4b2a');
        ellipse(g, o.x - 22, y - 4, 13, 6, '#5a3b20');
        ellipse(g, o.x + 24, y + 11, 11, 5, '#5a3b20');
        ellipse(g, o.x + 4, y - 12, 7, 3, 'rgba(255,255,255,.12)');
        break;
      case 'grass':
        for (let i = -1; i <= 1; i++) emoji(g, '🌿', o.x + i * 26, y - 28, 32);
        break;
      case 'log':
        ellipse(g, o.x, y + 18, 30, 8, 'rgba(40,25,10,.25)');
        emoji(g, '🪵', o.x, y + 4, 48);
        break;
      case 'rocks':
        ellipse(g, o.x, y + 18, 40, 10, 'rgba(40,25,10,.2)');
        emoji(g, '🪨', o.x - 22, y - 10, 34);
        emoji(g, '🪨', o.x + 20, y + 14, 30);
        emoji(g, '🪨', o.x + 4, y - 22, 26);
        break;
      case 'tree':
        ellipse(g, o.x + 6, y - 10, 46, 14, 'rgba(20,40,10,.22)');
        emoji(g, '🌳', o.x, y - 62, 104);
        break;
      default: break;
    }
  }

  function drawFence(g) {
    g.strokeStyle = '#8b6235'; g.lineWidth = 4;
    for (const [y0, y1] of [[8, ROAD_Y - 50], [ROAD_Y + 50, WORLD_H - 8]]) {
      g.beginPath(); g.moveTo(EXIT_X - 4, y0); g.lineTo(EXIT_X - 4, y1); g.stroke();
      g.beginPath(); g.moveTo(EXIT_X + 4, y0); g.lineTo(EXIT_X + 4, y1); g.stroke();
      for (let yy = y0; yy < y1; yy += 26) {
        g.fillStyle = '#a5773f';
        g.beginPath(); g.roundRect(EXIT_X - 6, yy, 12, 18, 3); g.fill();
        g.fillStyle = 'rgba(255,255,255,.18)';
        g.fillRect(EXIT_X - 4, yy + 2, 3, 14);
      }
    }
  }

  // ---------- 動的な描画 ----------
  function drawObstacleLive(o, t) {
    const y = L.yAt(o.x, o.route, level);
    if (o.type === 'puddle') {
      const k = (Math.sin(t * 2 + o.x) + 1) / 2;
      ellipse(ctx, o.x - 14 + k * 10, y - 6, 14, 4, 'rgba(255,255,255,.55)');
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * (1 - ((t * 0.7) % 1))})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(o.x + 12, y + 6, 6 + ((t * 0.7) % 1) * 18, 2 + ((t * 0.7) % 1) * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawObstacleTop(o) {
    const y = L.yAt(o.x, o.route, level);
    if (o.type === 'grass') for (let i = -1; i <= 1; i++) emoji(ctx, '🌿', o.x + i * 28 + 10, y + 28, 28);
    if (o.type === 'tunnel') {
      const x0 = o.x - o.w / 2;
      ctx.fillStyle = 'rgba(20,30,10,.25)';
      ctx.beginPath(); ctx.roundRect(x0 + 4, y - 58, o.w, 120, [60, 60, 16, 16]); ctx.fill();
      const tg = ctx.createLinearGradient(0, y - 70, 0, y + 56);
      tg.addColorStop(0, '#79b85b'); tg.addColorStop(1, '#4d8435');
      ctx.fillStyle = tg;
      ctx.beginPath(); ctx.roundRect(x0, y - 68, o.w, 122, [64, 64, 16, 16]); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.12)';
      ctx.beginPath(); ctx.roundRect(x0 + 14, y - 60, o.w - 28, 22, 12); ctx.fill();
      for (const sx of [x0 + 2, x0 + o.w - 2]) {
        ellipse(ctx, sx, y + 8, 14, 38, '#6b5a45');
        ellipse(ctx, sx, y + 8, 10, 33, '#1e1a14');
      }
      emoji(ctx, '🌿', o.x - 40, y - 62, 20);
      emoji(ctx, '🌼', o.x + 44, y - 58, 16);
      ctx.fillStyle = 'rgba(255,255,255,.95)';
      ctx.font = `900 16px ${UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('トンネル', o.x, y - 8);
      ctx.font = `700 11px ${UI_FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillText('中は見えない', o.x, y + 10);
    }
  }

  function drawGateTop(t) {
    const y = ROAD_Y;
    // 門柱
    for (const py of [y - 56, y + 46]) {
      ctx.fillStyle = 'rgba(40,25,10,.25)';
      ctx.fillRect(EXIT_X - 6, py + 4, 16, py < y ? 12 : 26);
      ctx.fillStyle = '#7a5129';
      ctx.beginPath(); ctx.roundRect(EXIT_X - 9, py - (py < y ? 64 : 0), 18, py < y ? 74 : 26, 4); ctx.fill();
      ctx.fillStyle = '#9b6a38';
      ctx.fillRect(EXIT_X - 6, py - (py < y ? 62 : -2), 4, py < y ? 70 : 22);
    }
    // 遮断機（全員が通ると下りる）
    const ang = -Math.PI / 2 + barrier * Math.PI; // -90°(上向き) → +90°(道をふさぐ)
    const px = EXIT_X - 16, py = y - 52;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    const len = 104;
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff' : '#d8392c';
      ctx.fillRect(i * (len / 6), -4, len / 6 + 0.5, 8);
    }
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
    ctx.strokeRect(0, -4, len, 8);
    ctx.restore();
    ellipse(ctx, px, py, 7, 7, '#444');
    // 看板
    const sy = y - 158 + Math.sin(t * 2) * 1.5;
    ctx.fillStyle = 'rgba(40,25,10,.25)';
    ctx.beginPath(); ctx.roundRect(EXIT_X - 50, sy + 4, 100, 42, 10); ctx.fill();
    const sg = ctx.createLinearGradient(0, sy, 0, sy + 40);
    sg.addColorStop(0, '#fff3cf'); sg.addColorStop(1, '#f2d58f');
    ctx.fillStyle = sg;
    ctx.strokeStyle = '#7a5129'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(EXIT_X - 50, sy, 100, 40, 10); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2f5d32';
    ctx.font = `900 17px ${UI_FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('保護区', EXIT_X + 10, sy + 21);
    emoji(ctx, '🛡️', EXIT_X - 30, sy + 20, 18);
    ctx.textBaseline = 'alphabetic';
    // 旗
    ctx.fillStyle = '#7a5129';
    ctx.fillRect(EXIT_X + 36, sy - 26, 3, 28);
    const wave = Math.sin(t * 6) * 3;
    ctx.fillStyle = '#2f7d47';
    ctx.beginPath(); ctx.moveTo(EXIT_X + 39, sy - 26); ctx.quadraticCurveTo(EXIT_X + 50, sy - 22 + wave, EXIT_X + 60, sy - 20); ctx.lineTo(EXIT_X + 39, sy - 12); ctx.fill();
  }

  // ---------- 動物の見た目 ----------
  const laneOff = (a) => (a.lane - (sim.animals.length - 1) / 2) * 7;

  function animalPose(a, t) {
    const spec = ANIMALS[a.type];
    let x = a.x;
    let alpha = 1;
    if (a.done) {
      const d = t - a.doneT;
      x = EXIT_X + d * a.speed;
      alpha = Math.max(0, 1 - d / 0.5);
    }
    const baseY = L.yAt(x, a.route, level) + laneOff(a);
    let off = 0;
    let anim = 'walk';
    let rot = 0;
    const waiting = a.waitT > 0;
    if (a.inObs && a.cur && a.b) {
      const o = a.cur;
      const p = Math.max(0, Math.min(1, (a.x - (o.x - o.w / 2)) / o.w));
      const s = Math.sin(Math.PI * p);
      anim = a.b.anim;
      switch (anim) {
        case 'jump': off = -s * 42; rot = (p - 0.5) * 0.5; break;
        case 'swing': off = -s * 82; rot = Math.sin(t * 10) * 0.2; break;
        case 'climb': off = -s * 18; break;
        case 'detour': off = s * 58; break;
        case 'swim': off = 6; break;
        case 'slide': rot = -0.35; break;
        default: break;
      }
    }
    if (spec.flying) {
      if (waiting && a.cur && a.cur.type === 'tree') off = -90;
      else if (waiting) off = -4;
      else off = -46 + Math.sin(t * 9 + a.lane) * 5;
    } else if (!waiting && !a.done && ['walk', 'splash', 'tunnel', 'detour', 'swim'].includes(anim)) {
      off -= Math.abs(Math.sin(t * 11 + a.lane * 1.7)) * 4;
    }
    if (waiting && !spec.flying) off += Math.sin(t * 4 + a.lane) * 1.2;
    return { x, y: baseY + off, baseY, alpha, anim, spec, waiting, rot };
  }

  function bubble(icon, x, y, t) {
    const s = 1 + Math.sin(t * 5) * 0.05;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(-6, 11); ctx.lineTo(-12, 19); ctx.lineTo(1, 13); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fillStyle = '#fff'; ctx.fill();
    ctx.strokeStyle = 'rgba(51,40,28,.3)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.restore();
    emoji(ctx, icon, x, y + 1, 18);
  }

  function drawAnimal(a, pose, t) {
    if (pose.alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = 0.2 * pose.alpha;
    const lift = Math.max(0, pose.baseY - pose.y);
    ellipse(ctx, pose.x, pose.baseY + 18, Math.max(8, 19 - lift * 0.12), Math.max(3, 6 - lift * 0.04), '#000');
    ctx.restore();
    if (pose.anim === 'swim') {
      ctx.save(); ctx.globalAlpha = 0.75;
      ellipse(ctx, pose.x, pose.y + 14, 24, 6, '#c9ecff');
      ctx.restore();
    }
    emoji(ctx, pose.spec.emoji, pose.x, pose.y, 52, pose.spec.flip, pose.alpha, pose.rot);
    if (a.done) return;
    const showMood = a.mood && (!a.moodDone || (a.waitT > 0 && a.waitIcon === MOODS[a.mood].icon));
    if (showMood) bubble(MOODS[a.mood].icon, pose.x + 22, pose.y - 42, t);
    else if (a.waitIcon && a.waitT > 0) bubble(a.waitIcon, pose.x + 22, pose.y - 42, t);
  }

  // ---------- 密猟者 ----------
  function makePoacher() {
    return { x: -260, y: ROAD_Y, route: 'main', state: 'chase', t: 0, alpha: 1, v: 0, gap: 999 };
  }

  function updatePoacher(dt) {
    const p = poacher;
    if (!p || !sim) return;
    const live = sim.animals.filter((a) => !a.done);
    p.t += dt;
    if (p.state === 'chase') {
      let target;
      if (live.length) {
        const trail = live.reduce((m, a) => (a.x < m.x ? a : m));
        target = trail.x - (trail.waitT > 0 ? POACHER_CLOSE : POACHER_GAP);
        if (p.x < SPLIT_A - 70) p.route = trail.route;
        p.gap = trail.x - p.x;
      } else {
        target = EXIT_X - 70;
        p.gap = 999;
      }
      target = Math.min(target, EXIT_X - 70);
      const max = 215 * level.speedMul;
      const d = target - p.x;
      p.v = d > 0 ? Math.min(max, d * 3.2) : 0;
      p.x += p.v * dt;
      if (!live.length && EXIT_X - 70 - p.x < 4 && barrier > 0.95) {
        p.state = 'blocked'; p.t = 0;
        shake = REDUCED ? 0 : 0.35;
        if (mode !== 'title') Sound.thud();
        floaters.push({ text: '💢', x: p.x + 20, y: p.y - 40, t: 0, life: 1.2, size: 30, emoji: true });
        burst(p.x + 30, p.y, 10, ['#c9a56a', '#a88350', '#e6d2a6'], 120);
      }
    } else if (p.state === 'blocked') {
      if (p.t > 0.7) { p.state = 'retreat'; p.t = 0; }
    } else if (p.state === 'retreat') {
      p.x -= 300 * dt;
      p.alpha = Math.max(0, p.alpha - dt * 0.5);
    }
    const ty = L.yAt(p.x, p.route, level) + 2;
    p.y += (ty - p.y) * Math.min(1, dt * 10);
    // 砂ぼこり
    if ((p.v > 30 || p.state === 'retreat') && Math.random() < 0.5) {
      const back = p.state === 'retreat' ? 30 : -34;
      particles.push({ x: p.x + back, y: p.y + 14 + (Math.random() - 0.5) * 10, vx: (p.state === 'retreat' ? 40 : -40) * Math.random(), vy: -10 - Math.random() * 15, life: 0.8, t: 0, r: 4 + Math.random() * 6, c: 'rgba(190,160,110,', layer: 'under' });
    }
  }

  function drawPoacher(t) {
    const p = poacher;
    if (!p || p.alpha <= 0 || p.x < -120) return;
    const night = chapterOf(current).night;
    const facingRight = p.state !== 'retreat';
    ctx.save();
    ctx.globalAlpha = p.alpha;
    // ヘッドライト
    if (facingRight && p.state === 'chase') {
      const fx = p.x + 26;
      const lg = ctx.createLinearGradient(fx, 0, fx + 170, 0);
      lg.addColorStop(0, `rgba(255,240,170,${night ? 0.45 : 0.22})`);
      lg.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.moveTo(fx, p.y - 4); ctx.lineTo(fx + 170, p.y - 40); ctx.lineTo(fx + 170, p.y + 34); ctx.lineTo(fx, p.y + 10); ctx.closePath(); ctx.fill();
    }
    ellipse(ctx, p.x, p.y + 22, 30, 7, 'rgba(0,0,0,.25)');
    const bounce = p.v > 10 ? Math.abs(Math.sin(t * 18)) * 2 : 0;
    const shakeX = p.state === 'blocked' ? Math.sin(p.t * 60) * 3 : 0;
    emoji(ctx, '🚙', p.x + shakeX, p.y - bounce, 60, !facingRight);
    emoji(ctx, '🥷', p.x + (facingRight ? -4 : 4) + shakeX, p.y - 26 - bounce, 24, !facingRight);
    ctx.restore();
    // 赤色灯ふうの警告
    if (p.state === 'chase' && p.gap < 120 && Math.floor(t * 6) % 2 === 0) emoji(ctx, '❗', p.x + 30, p.y - 44, 22);
    // ラベル
    if (p.state === 'chase' && p.t < 3.5) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (3.5 - p.t) * 1.5);
      ctx.fillStyle = 'rgba(180,30,25,.92)';
      ctx.beginPath(); ctx.roundRect(p.x - 34, p.y - 76, 68, 22, 11); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `900 12px ${UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('密猟者', p.x, p.y - 60);
      ctx.restore();
    }
  }

  // ---------- パーティクル ----------
  function burst(x, y, n, colors, spd, layer) {
    if (REDUCED) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = spd * (0.4 + Math.random() * 0.8);
      particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 40, life: 0.7 + Math.random() * 0.5, t: 0, r: 2 + Math.random() * 3, color: colors[i % colors.length], layer: layer || 'over', g: 160 });
    }
  }
  function confetti() {
    if (REDUCED) return;
    const colors = ['#f0b429', '#4fb06c', '#e04a3c', '#5aa9e6', '#ffffff', '#b06cd6'];
    for (let i = 0; i < 140; i++) {
      particles.push({ x: Math.random() * WORLD_W, y: -20 - Math.random() * 120, vx: (Math.random() - 0.5) * 80, vy: 60 + Math.random() * 120, life: 3 + Math.random(), t: 0, w: 6 + Math.random() * 6, h: 3 + Math.random() * 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, color: colors[i % colors.length], layer: 'over', conf: true, g: 40 });
    }
  }
  function updateParticles(dt) {
    for (const p of particles) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.g) p.vy += p.g * dt;
      if (p.vr) p.rot += p.vr * dt;
    }
    particles = particles.filter((p) => p.t < p.life);
    for (const f of floaters) f.t += dt;
    floaters = floaters.filter((f) => f.t < f.life);
  }
  function drawParticles(layer) {
    for (const p of particles) {
      if (p.layer !== layer) continue;
      const k = 1 - p.t / p.life;
      if (p.conf) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha = Math.min(1, k * 2);
        ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      } else if (p.c) {
        ellipse(ctx, p.x, p.y, p.r * (1.5 - k * 0.5), p.r * 0.7 * (1.5 - k * 0.5), p.c + (0.45 * k) + ')');
      } else {
        ctx.save(); ctx.globalAlpha = k;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
  }
  function drawFloaters() {
    for (const f of floaters) {
      const k = f.t / f.life;
      const y = f.y - k * 30;
      const a = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      if (f.emoji) { emoji(ctx, f.text, f.x, y, f.size || 24, false, a); continue; }
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `900 ${f.size || 18}px ${UI_FONT}`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(29,77,44,.9)';
      ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = '#fff'; ctx.fillText(f.text, f.x, y);
      ctx.restore();
    }
  }

  function drawWeather(t) {
    const ch = chapterOf(current);
    if (ch.fog) {
      for (let i = 0; i < 5; i++) {
        const x = ((t * 18 + i * 260) % (WORLD_W + 400)) - 200;
        const y = 120 + i * 70;
        const fg = ctx.createRadialGradient(x, y, 10, x, y, 180);
        fg.addColorStop(0, 'rgba(255,255,255,.22)'); fg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = fg; ctx.fillRect(x - 180, y - 180, 360, 360);
      }
    }
    if (ch.rain && !REDUCED) {
      ctx.strokeStyle = 'rgba(220,230,255,.35)'; ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (let i = 0; i < 70; i++) {
        const x = (i * 137.5 + t * 120) % (WORLD_W + 60) - 30;
        const y = (i * 71.3 + t * 520) % (WORLD_H + 40) - 20;
        ctx.moveTo(x, y); ctx.lineTo(x - 6, y + 16);
      }
      ctx.stroke();
    }
    if (ch.night) {
      for (let i = 0; i < 18; i++) {
        const x = (i * 211) % WORLD_W, y = 60 + ((i * 97) % 380);
        const a = (Math.sin(t * 2 + i) + 1) / 2;
        ctx.fillStyle = `rgba(220,255,140,${0.25 + a * 0.5})`;
        ctx.beginPath(); ctx.arc(x + Math.sin(t + i) * 8, y + Math.cos(t * 0.8 + i) * 6, 2, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  // ---------- 描画まとめ ----------
  function render(t) {
    if (!bg) prerender();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let sx = 0, sy = 0;
    if (shake > 0) { sx = (Math.random() - 0.5) * 10 * shake; sy = (Math.random() - 0.5) * 10 * shake; }
    ctx.setTransform(scale, 0, 0, scale, sx * scale, sy * scale);
    ctx.drawImage(bg, 0, 0, WORLD_W, WORLD_H);
    if (level) for (const o of level.obstacles) drawObstacleLive(o, t);
    drawParticles('under');

    if (sim) {
      drawPoacher(t);
      const poses = sim.animals.map((a) => ({ a, p: animalPose(a, t) }));
      const ground = poses.filter((q) => !q.p.spec.flying).sort((m, n) => m.p.baseY - n.p.baseY);
      const flying = poses.filter((q) => q.p.spec.flying);
      for (const q of ground) drawAnimal(q.a, q.p, t);
      if (level) for (const o of level.obstacles) drawObstacleTop(o);
      for (const q of flying) drawAnimal(q.a, q.p, t);
    } else if (level) {
      for (const o of level.obstacles) drawObstacleTop(o);
    }
    drawGateTop(t);
    drawWeather(t);
    drawParticles('over');
    drawFloaters();
  }

  // ---------- ゲーム進行 ----------
  function onArrive(a, idx) {
    const y = L.yAt(EXIT_X, a.route, level) + laneOff(a);
    burst(EXIT_X + 10, y - 6, 16, ['#ffe680', '#ffffff', '#8fe0a4', '#f0b429'], 150);
    floaters.push({ text: mode === 'review' ? `${idx + 1}番` : 'セーフ！', x: EXIT_X - 30, y: y - 40, t: 0, life: 1.1, size: 16 });
    if (mode !== 'title') { Sound.arrive(idx); }
    const slot = $('#board').querySelectorAll('.b-slot')[idx];
    if (slot) {
      slot.classList.add('on');
      slot.textContent = mode === 'review' ? ANIMALS[a.type].emoji : '✓';
    }
  }

  function stepWorld() {
    if (!sim) return;
    const before = sim.finished.length;
    const all = sim.finished.length === sim.animals.length;
    if (!all) L.stepSim(sim); else sim.t += DT;
    if (sim.finished.length > before) {
      for (let i = before; i < sim.finished.length; i++) {
        const a = sim.animals.find((x) => x.type === sim.finished[i]);
        onArrive(a, i);
      }
    }
    if (sim.finished.length === sim.animals.length) {
      if (barrier === 0 && mode !== 'title') Sound.barrier();
      barrier = Math.min(1, barrier + DT * 5);
    }
    updatePoacher(DT);
  }

  function frame(ts) {
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    wallT += dt;
    const paused = !!sheetOpen;
    if (!paused) {
      if (mode === 'countdown') {
        countT += dt;
        const n = Math.floor(countT / 0.8);
        if (n !== countShown) {
          countShown = n;
          const el = $('#countdown');
          if (n < 3) { el.innerHTML = `<span>${3 - n}<small>コースを確認</small></span>`; Sound.count(); }
          else { el.innerHTML = ''; startRun(); }
        }
      }
      if (sim && mode !== 'countdown' && mode !== 'intro') {
        acc += dt * (mode === 'review' ? speed : 1);
        while (acc >= DT) { acc -= DT; stepWorld(); }
        const all = sim.finished.length === sim.animals.length;
        const poacherGone = !poacher || poacher.state === 'retreat';
        if (all && poacherGone && (mode === 'watch' || mode === 'review' || mode === 'title')) {
          endTimer += dt;
          if (mode === 'watch' && endTimer > 0.6) showAnswer();
          if (mode === 'review' && endTimer > 0.8) finishReview();
          if (mode === 'title' && endTimer > 1.6) startDemo();
        }
      }
      if (shake > 0) shake = Math.max(0, shake - dt);
      updateParticles(dt);
    }
    // 迫ってくる演出
    const vg = $('#vignette');
    let danger = 0;
    if (poacher && poacher.state === 'chase' && (mode === 'watch' || mode === 'review')) danger = Math.max(0, Math.min(1, (130 - poacher.gap) / 60));
    vg.style.opacity = danger ? (danger * (0.55 + Math.sin(wallT * 8) * 0.25)).toFixed(3) : '0';
    render(sim ? sim.t : wallT);
    requestAnimationFrame(frame);
  }

  // ---------- 画面遷移 ----------
  const panels = ['title', 'intro', 'watch', 'answer', 'result'];
  function showPanel(name) {
    for (const p of panels) $('#panel-' + p).classList.toggle('hidden', p !== name);
    // パネルが画面外なら見える位置までスクロール（ステージも見えるよう最小限に）
    const el = $('#panel-' + name);
    if (name === 'answer' || name === 'result' || name === 'intro') {
      requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        if (r.bottom > window.innerHeight) el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'end' });
      });
    } else if (name === 'watch' || name === 'title') {
      const r = $('#stage-wrap').getBoundingClientRect();
      if (r.top < 0) window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
    }
  }
  function setHud(show) {
    const el = $('#hud-stage');
    if (!show) { el.innerHTML = ''; return; }
    const ch = chapterOf(current);
    el.innerHTML = `<span class="no">${current}</span>${ch.emo} ${ch.name}`;
  }
  function setBoard(n) {
    const b = $('#board');
    b.innerHTML = n ? '<span class="b-label">保護</span>' + '<span class="b-slot"></span>'.repeat(n) : '';
  }
  function banner(text, good) {
    const el = $('#banner');
    el.textContent = text;
    el.classList.toggle('good', !!good);
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
  function toast(emo, text) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span class="emo">${emo}</span><span>${text}</span>`;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }
  function refreshTop() {
    $('#star-total').textContent = totalStars();
    $('#sound-ico').textContent = save.sound ? '🔊' : '🔇';
  }

  function loadLevel(n) {
    current = n;
    level = L.getLevel(n);
    decor = makeDecor(n);
    bg = null;
  }

  function resetRun() {
    sim = L.createSim(level);
    poacher = makePoacher();
    barrier = 0;
    acc = 0;
    endTimer = 0;
    particles = [];
    floaters = [];
  }

  function startDemo() {
    loadLevel(2);
    resetRun();
    setBoard(0);
  }

  function goTitle() {
    closeSheet();
    mode = 'title';
    startDemo();
    $('#hero').classList.remove('hidden');
    setHud(false);
    showPanel('title');
    const next = Math.min(save.maxLevel, MAX_LEVEL);
    $('#btn-start').textContent = next > 1 ? `つづきから　ステージ ${next} ▶` : 'はじめる ▶';
    const cleared = Object.keys(save.stars).length;
    $('#title-progress-text').textContent = `${cleared} / ${MAX_LEVEL} ステージ ・ ★${totalStars()} ・ 図鑑 ${Object.keys(save.zukan).length}/${ROSTER.length}`;
    requestAnimationFrame(() => { $('#title-progress-bar').style.width = `${(cleared / MAX_LEVEL) * 100}%`; });
    refreshTop();
  }

  function goIntro(n) {
    closeSheet();
    mode = 'intro';
    loadLevel(n);
    sim = null;
    poacher = null;
    particles = [];
    floaters = [];
    attempts = 0;
    $('#hero').classList.add('hidden');
    setHud(true);
    setBoard(0);
    const ch = chapterOf(n);
    $('#intro-no').textContent = n;
    $('#intro-chapter').innerHTML = `<span class="emo">${ch.emo}</span>${ch.name}<small>エリア ${Math.floor((n - 1) / 10) + 1}</small>`;
    const chips = [];
    chips.push(`<span class="tag"><span class="emo">🐾</span>${level.animals.length}匹</span>`);
    const obsTypes = [...new Set(level.obstacles.map((o) => o.type))];
    const obsEmo = { puddle: '💧', log: '🪵', grass: '🌿', tree: '🌳', mud: '🟫', rocks: '🪨', tunnel: '🚇' };
    for (const t of obsTypes) chips.push(`<span class="tag"><span class="emo">${obsEmo[t]}</span>${OBSTACLES[t].name}</span>`);
    if (level.branch) chips.push('<span class="tag"><span class="emo">🔀</span>分かれ道</span>');
    if (level.animals.some((a) => a.mood)) chips.push('<span class="tag"><span class="emo">💭</span>ようす</span>');
    chips.push('<span class="tag warn"><span class="emo">🚙</span>密猟者が追跡中</span>');
    if (save.stars[n]) chips.push(`<span class="tag">ベスト ${'★'.repeat(save.stars[n])}</span>`);
    $('#intro-chips').innerHTML = chips.join('');
    const news = $('#intro-news');
    news.innerHTML = '';
    level.news.forEach((msg, i) => {
      const m = msg.match(/^(新しい動物|新しい障害物|ようす)[：\s]?(.*)$/);
      let emo = '📣', title = 'お知らせ', body = msg;
      if (m) {
        title = m[1];
        body = m[2];
        if (m[1] === '新しい動物') { const k = ROSTER.find((r) => ANIMALS[r].name && body.includes(ANIMALS[r].name)); emo = k ? ANIMALS[k].emoji : '🐾'; body = k ? `${ANIMALS[k].name} — ${ANIMALS[k].desc}` : body; }
        if (m[1] === '新しい障害物') { const k = Object.keys(OBSTACLES).find((o) => OBSTACLES[o].name === body); emo = obsEmo[k] || '🚧'; body = `${body}が登場。動物ごとに越え方がちがう！`; }
        if (m[1] === 'ようす') { emo = body.trim().charAt(0) === '' ? '💭' : [...body.trim()][0]; body = body.trim().slice(emo.length); }
      }
      const isNew = /^新しい|ようす/.test(msg) || /分かれ道|トンネル/.test(msg);
      const div = document.createElement('div');
      div.className = 'new-card';
      div.style.animationDelay = `${0.08 * i}s`;
      div.innerHTML = `<span class="emo">${emo}</span><div><b>${isNew ? '<span class="badge">NEW</span>' : ''}${title}</b><p>${body}</p></div>`;
      news.appendChild(div);
    });
    const cast = [...level.animals].map((a) => a.type).sort((p, q) => ROSTER.indexOf(p) - ROSTER.indexOf(q));
    $('#intro-cast').innerHTML = cast.map((k, i) => `<span title="${ANIMALS[k].name}" style="animation-delay:${0.05 * i}s">${ANIMALS[k].emoji}</span>`).join('');
    showPanel('intro');
    refreshTop();
  }

  function beginWatch() {
    Sound.ensure();
    mode = 'countdown';
    resetRun();
    poacher.x = -400;
    countT = 0;
    countShown = -1;
    $('#hero').classList.add('hidden');
    setBoard(level.animals.length);
    setHud(true);
    const moods = [...new Set(level.animals.filter((a) => a.mood).map((a) => a.mood))];
    $('#watch-legend').innerHTML = moods.map((m) => `<span class="tag"><span class="emo">${MOODS[m].icon}</span>${MOODS[m].label}→${OBSTACLES[MOODS[m].obs].name}</span>`).join('');
    $('#watch-text').textContent = '👀 保護区に着く順番を覚えよう';
    $('#btn-speed').classList.add('hidden');
    showPanel('watch');
  }

  function startRun() {
    mode = 'watch';
    acc = 0;
    Sound.go();
    setTimeout(() => Sound.honk(), 500);
    banner('🚨 密猟者が追ってきた！ 保護区へ急げ！');
  }

  function showAnswer() {
    mode = 'answer';
    answer = [];
    showPanel('answer');
    renderAnswer();
  }

  function answerTypes() {
    return level.animals.map((a) => a.type).sort((p, q) => ROSTER.indexOf(p) - ROSTER.indexOf(q));
  }

  function renderAnswer(popIndex) {
    const types = answerTypes();
    const slots = $('#slots');
    slots.innerHTML = '';
    for (let i = 0; i < types.length; i++) {
      const wrap = document.createElement('div');
      wrap.className = 'slot-wrap';
      const b = document.createElement('button');
      b.type = 'button';
      const filled = !!answer[i];
      b.className = 'slot' + (filled ? ' filled' : '') + (i === answer.length ? ' next' : '');
      b.innerHTML = `<span class="num">${i + 1}</span>${filled ? `<span class="face"${popIndex === i ? '' : ' style="animation:none"'}>${ANIMALS[answer[i]].emoji}</span>` : ''}`;
      b.setAttribute('aria-label', filled ? `${i + 1}番目：${ANIMALS[answer[i]].name}（タップで外す）` : `${i + 1}番目：未選択`);
      if (filled) b.addEventListener('click', () => { answer.splice(i, 1); Sound.untap(); renderAnswer(); });
      else b.tabIndex = -1;
      wrap.appendChild(b);
      slots.appendChild(wrap);
    }
    const choices = $('#choices');
    choices.innerHTML = '';
    types.forEach((k, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'choice';
      b.disabled = answer.includes(k);
      b.innerHTML = `<span class="key">${i + 1}</span><span class="e">${ANIMALS[k].emoji}</span>${ANIMALS[k].name}`;
      b.addEventListener('click', () => pick(k));
      choices.appendChild(b);
    });
    $('#answer-counter').textContent = `${answer.length} / ${types.length}`;
    $('#btn-undo').disabled = answer.length === 0;
    $('#btn-check').disabled = answer.length !== types.length;
  }

  function pick(k) {
    if (mode !== 'answer' || answer.includes(k)) return;
    answer.push(k);
    Sound.tap();
    buzz(8);
    renderAnswer(answer.length - 1);
    if (answer.length === answerTypes().length) $('#btn-check').focus();
  }

  function cellsHTML(list, marks, delay = 0) {
    return list.map((k, i) => {
      const cls = marks ? (marks[i] ? 'ok' : 'ng') : '';
      const mark = marks ? `<span class="mark">${marks[i] ? '✓' : '✕'}</span>` : '';
      return `<div class="cell ${cls}" title="${ANIMALS[k].name}" style="animation-delay:${delay + i * 0.09}s"><span class="n">${i + 1}</span>${ANIMALS[k].emoji}${mark}</div>`;
    }).join('');
  }

  function checkAnswer() {
    const correct = level.answer;
    const marks = answer.map((k, i) => k === correct[i]);
    const ok = marks.every(Boolean);
    const res = { ok, marks, mine: answer.slice(), correct, stars: 0, fresh: [], hits: marks.filter(Boolean).length };
    if (ok) {
      res.stars = attempts === 0 ? 3 : attempts === 1 ? 2 : 1;
      save.stars[current] = Math.max(save.stars[current] || 0, res.stars);
      save.maxLevel = Math.max(save.maxLevel, Math.min(MAX_LEVEL, current + 1));
      for (const a of level.animals) {
        save.rescued[a.type] = (save.rescued[a.type] || 0) + 1;
        if (!save.zukan[a.type]) { save.zukan[a.type] = true; res.fresh.push(a.type); }
      }
      persist();
      Sound.clear();
      confetti();
      banner(current === MAX_LEVEL ? '🎉 全ステージ保護完了！' : '🛡️ 全員保護！', true);
      res.fresh.forEach((k, i) => setTimeout(() => toast(ANIMALS[k].emoji, `${ANIMALS[k].name}を図鑑に登録！`), 600 + i * 350));
    } else {
      attempts++;
      Sound.wrong();
      buzz([20, 40, 20]);
    }
    lastResult = res;
    renderResult(res, true);
    refreshTop();
  }

  function renderResult(res, fresh) {
    mode = 'result';
    const body = $('#result-body');
    const acts = $('#result-actions');
    acts.innerHTML = '';
    const btn = (label, fn, cls) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ' + (cls || '');
      b.innerHTML = label;
      b.addEventListener('click', fn);
      acts.appendChild(b);
      return b;
    };
    const anim = fresh ? '' : ' style="animation:none"';
    if (res.ok) {
      const starHTML = [0, 1, 2].map((i) => `<span class="${i < res.stars ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.18}s">★</span>`).join('');
      if (fresh) for (let i = 0; i < res.stars; i++) setTimeout(() => Sound.star(i), 300 + i * 180);
      body.innerHTML =
        `<div class="result-hero"><span class="big-emo"${anim}>🛡️</span><div><h2>${current === MAX_LEVEL ? '全ステージ保護完了！' : '保護完了！'}</h2><p>${res.stars === 3 ? '一発クリア！ 見事な観察眼です。' : `${attempts + 1}回目でクリア`}</p></div><div class="stars">${starHTML}</div></div>` +
        `<div class="compare"><div class="result-row"><span class="label">到着順</span><div class="cells">${cellsHTML(res.correct, null, 0.1)}</div></div></div>` +
        (res.fresh.length ? `<div class="reg"><span>📖 図鑑に登録</span>${res.fresh.map((k) => `<span class="emo">${ANIMALS[k].emoji}</span>${ANIMALS[k].name}`).join('　')}</div>` : '');
      if (current < MAX_LEVEL) btn('次のステージへ ▶ <span class="kbd">Enter</span>', () => goIntro(current + 1), 'primary big');
      btn('🎬 リプレイ', startReview);
      btn('🗺️ ステージ選択', openSelect);
    } else {
      body.innerHTML =
        `<div class="result-hero"><span class="big-emo"${anim}>🔍</span><div><h2>順番がちがうみたい…</h2><p>${res.correct.length}匹中 ${res.hits}匹が正しい位置でした</p></div></div>` +
        `<div class="compare">` +
        `<div class="result-row"><span class="label">あなたの回答</span><div class="cells">${cellsHTML(res.mine, res.marks, 0.05)}</div></div>` +
        `<div class="result-row"><span class="label">実際の到着順</span><div class="cells">${cellsHTML(res.correct, null, 0.4)}</div></div>` +
        `</div><p class="result-note">💡「リプレイで確認」で、どこで順番が入れ替わったかを見直せます。</p>`;
      btn('もう一度挑戦 <span class="kbd">Enter</span>', beginWatch, 'primary big');
      btn('🎬 リプレイで確認', startReview);
      btn('🗺️ ステージ選択', openSelect);
    }
    showPanel('result');
    if (!fresh) { body.querySelectorAll('.cell, .stars span').forEach((e) => { e.style.animation = 'none'; }); }
  }

  function startReview() {
    mode = 'review';
    resetRun();
    speed = 1;
    setBoard(level.animals.length);
    $('#watch-text').textContent = '🎬 リプレイ中：到着順が左下に表示されます';
    const sp = $('#btn-speed');
    sp.textContent = '速さ ×1';
    sp.classList.remove('hidden');
    $('#watch-legend').innerHTML = '';
    showPanel('watch');
  }

  function finishReview() {
    renderResult(lastResult, false);
  }

  // ---------- シート ----------
  function openSheet(id) {
    closeSheet();
    sheetOpen = id;
    const el = $('#' + id);
    el.classList.remove('hidden');
    const c = el.querySelector('[data-close]');
    if (c) c.focus();
  }
  function closeSheet() {
    if (!sheetOpen) return;
    $('#' + sheetOpen).classList.add('hidden');
    sheetOpen = null;
  }

  function openSelect() {
    const body = $('#select-body');
    body.innerHTML = '';
    CHAPTERS.forEach((ch, ci) => {
      const from = ci * 10 + 1;
      const sec = document.createElement('section');
      const locked = from > save.maxLevel;
      sec.className = 'chap' + (locked ? ' locked' : '');
      let got = 0;
      for (let n = from; n < from + 10; n++) got += save.stars[n] || 0;
      sec.innerHTML = `<div class="chap-head"><span class="emo">${locked ? '🔒' : ch.emo}</span><div><b>エリア${ci + 1}　${ch.name}</b><small>ステージ ${from}〜${from + 9}</small></div><span class="chap-stars">★ ${got} / 30</span></div>`;
      const grid = document.createElement('div');
      grid.className = 'lv-grid';
      for (let n = from; n < from + 10; n++) {
        const b = document.createElement('button');
        b.type = 'button';
        const s = save.stars[n] || 0;
        b.className = 'lv' + (s ? ' cleared' : '') + (n === save.maxLevel && !s ? ' current' : '');
        b.innerHTML = `${n}<small>${s ? '★'.repeat(s) : ''}</small>`;
        b.disabled = n > save.maxLevel;
        b.setAttribute('aria-label', `ステージ${n}${s ? ` 星${s}` : ''}${b.disabled ? '（未解放）' : ''}`);
        b.addEventListener('click', () => { Sound.tap(); goIntro(n); });
        grid.appendChild(b);
      }
      sec.appendChild(grid);
      body.appendChild(sec);
    });
    openSheet('sheet-select');
    const cur = body.querySelector('.lv.current') || body.querySelector('.lv:not(:disabled):last-of-type');
    if (cur) cur.scrollIntoView({ block: 'center' });
  }

  function openZukan() {
    const grid = $('#zukan-grid');
    grid.innerHTML = '';
    ROSTER.forEach((k, i) => {
      const got = !!save.zukan[k];
      const a = ANIMALS[k];
      const div = document.createElement('div');
      div.className = 'zcard' + (got ? '' : ' locked');
      div.style.animationDelay = `${i * 0.04}s`;
      const speedLv = Math.round(a.speed / 34);
      div.innerHTML =
        `<span class="no">No.${String(i + 1).padStart(2, '0')}</span>` +
        `<div class="portrait">${a.emoji}</div>` +
        `<div><h3>${got ? a.name : '？？？'}</h3><p>${got ? a.desc : `ステージ ${L.ANIMAL_UNLOCK[k]} 以降で出会えるかも…`}</p>` +
        (got ? `<div class="meta"><span class="tag">足の速さ ${'●'.repeat(speedLv)}${'○'.repeat(5 - speedLv)}</span><span class="tag">保護 ${save.rescued[k] || 0}回</span></div>` : '') +
        `</div>`;
      grid.appendChild(div);
    });
    $('#zukan-count').textContent = `${Object.keys(save.zukan).length} / ${ROSTER.length}`;
    openSheet('sheet-zukan');
  }

  // ---------- イベント ----------
  $('#btn-home').addEventListener('click', () => { Sound.tap(); goTitle(); });
  $('#btn-select').addEventListener('click', () => { Sound.tap(); openSelect(); });
  $('#btn-select2').addEventListener('click', () => { Sound.tap(); openSelect(); });
  $('#btn-zukan').addEventListener('click', () => { Sound.tap(); openZukan(); });
  $('#btn-sound').addEventListener('click', () => { save.sound = !save.sound; persist(); refreshTop(); Sound.tap(); });
  $('#btn-start').addEventListener('click', () => { Sound.tap(); goIntro(Math.min(save.maxLevel, MAX_LEVEL)); });
  $('#btn-watch').addEventListener('click', beginWatch);
  $('#btn-undo').addEventListener('click', () => { if (answer.length) { answer.pop(); Sound.untap(); renderAnswer(); } });
  $('#btn-check').addEventListener('click', checkAnswer);
  $('#btn-speed').addEventListener('click', () => { speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1; $('#btn-speed').textContent = `速さ ×${speed}`; });
  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('クリア記録と図鑑をすべてリセットしますか？（元に戻せません）')) return;
    const sound = save.sound;
    save = blankSave();
    save.sound = sound;
    persist();
    goTitle();
  });
  document.querySelectorAll('.sheet').forEach((s) => {
    s.addEventListener('click', (e) => { if (e.target === s || e.target.closest('[data-close]')) closeSheet(); });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetOpen) { closeSheet(); return; }
    if (sheetOpen || e.metaKey || e.ctrlKey || e.altKey) return;
    if (mode === 'answer') {
      const n = parseInt(e.key, 10);
      const types = answerTypes();
      if (n >= 1 && n <= types.length) { pick(types[n - 1]); e.preventDefault(); }
      else if (e.key === 'Backspace') { $('#btn-undo').click(); e.preventDefault(); }
      else if (e.key === 'Enter' && !$('#btn-check').disabled && document.activeElement === document.body) { checkAnswer(); e.preventDefault(); }
    } else if (e.key === 'Enter' && document.activeElement === document.body) {
      if (mode === 'intro') { beginWatch(); e.preventDefault(); }
      else if (mode === 'result') { const p = $('#result-actions .primary'); if (p) { p.click(); e.preventDefault(); } }
      else if (mode === 'title') { $('#btn-start').click(); e.preventDefault(); }
    }
  });

  // デバッグ用：URL に ?unlock を付けると全ステージ解放
  if (/[?&]unlock\b/.test(location.search)) save.maxLevel = MAX_LEVEL;

  resize();
  goTitle();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { bg = null; });
  requestAnimationFrame(frame);
})();
