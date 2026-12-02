/* アニマルセーバー — 描画と画面遷移 */
(() => {
  'use strict';
  const L = window.AnimalSaver;
  const { WORLD_W, WORLD_H, ROAD_Y, EXIT_X, ANIMALS, OBSTACLES, ROSTER, MOODS, DT, MAX_LEVEL } = L;
  const $ = (s) => document.querySelector(s);
  const canvas = $('#stage');
  const ctx = canvas.getContext('2d');
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

  // ---------- セーブ ----------
  const SAVE_KEY = 'animal-saver-v1';
  function loadSave() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (s && s.maxLevel) return { maxLevel: s.maxLevel, stars: s.stars || {}, zukan: s.zukan || {} };
    } catch (e) { /* ignore */ }
    return { maxLevel: 1, stars: {}, zukan: {} };
  }
  let save = loadSave();
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }

  // ---------- 状態 ----------
  let mode = 'title'; // title | intro | watch | answer | result | select | zukan
  let level = null;
  let sim = null;
  let acc = 0;
  let lastTs = 0;
  let endTimer = 0;
  let attempts = 0;
  let answer = [];
  let current = 1;
  let decor = [];

  // ---------- キャンバス ----------
  let scale = 1;
  function resize() {
    const w = canvas.clientWidth || 800;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round((w * WORLD_H / WORLD_W) * dpr);
    scale = canvas.width / WORLD_W;
  }
  window.addEventListener('resize', resize);

  function makeDecor(seed) {
    let a = seed * 2654435761 >>> 0;
    const rnd = () => { a ^= a << 13; a >>>= 0; a ^= a >> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
    const items = [];
    const pool = ['🌼', '🌸', '🌱', '🍄', '🌾', '🌷'];
    for (let i = 0; i < 26; i++) {
      const x = 20 + rnd() * 880;
      const y = rnd() < 0.5 ? 20 + rnd() * 90 : 410 + rnd() * 80;
      items.push({ x, y, e: pool[Math.floor(rnd() * pool.length)], s: 16 + rnd() * 10 });
    }
    return items;
  }

  function emoji(ch, x, y, size, flip, alpha) {
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.font = `${size}px ${EMOJI_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  }

  function routesOf(lv) { return lv && lv.branch ? ['up', 'down'] : ['main']; }

  function drawBackground() {
    const g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, '#a8db84');
    g.addColorStop(1, '#8cc96b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    // 保護区
    ctx.fillStyle = '#c4ebab';
    ctx.fillRect(EXIT_X, 0, WORLD_W - EXIT_X, WORLD_H);
    for (const d of decor) emoji(d.e, d.x, d.y, d.s);
    // 道
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [color, width] of [['#b98c52', 86], ['#e4c58f', 74]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      for (const r of routesOf(level)) {
        ctx.beginPath();
        for (let x = -40; x <= WORLD_W + 40; x += 8) {
          const y = L.yAt(x, r, level);
          if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
    // スタート側の看板
    ctx.fillStyle = 'rgba(59,47,34,.55)';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('← 密猟者の森', 10, ROAD_Y + 72);
  }

  function ellipse(x, y, rx, ry, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }

  function drawObstacleGround(o) {
    const y = L.yAt(o.x, o.route, level);
    const w = o.w;
    switch (o.type) {
      case 'puddle':
        ellipse(o.x, y + 4, w / 2 + 4, 30, '#3f8fc4');
        ellipse(o.x, y + 2, w / 2, 26, '#6cc0ee');
        ellipse(o.x - 14, y - 6, 14, 5, 'rgba(255,255,255,.55)');
        // 頭上の枝
        emoji('🌳', o.x - w / 2 - 14, y - 78, 66);
        ctx.strokeStyle = '#7b5230';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(o.x - w / 2 + 6, y - 78);
        ctx.quadraticCurveTo(o.x, y - 92, o.x + w / 2 + 8, y - 74);
        ctx.stroke();
        break;
      case 'mud':
        ellipse(o.x, y + 2, w / 2, 30, '#6b4a2b');
        ellipse(o.x - 20, y - 4, 12, 6, '#5a3c22');
        ellipse(o.x + 22, y + 10, 10, 5, '#5a3c22');
        break;
      case 'grass':
        for (let i = -1; i <= 1; i++) emoji('🌿', o.x + i * 26, y - 26, 30);
        break;
      case 'log':
        emoji('🪵', o.x, y + 4, 46);
        break;
      case 'rocks':
        emoji('🪨', o.x - 22, y - 10, 34);
        emoji('🪨', o.x + 20, y + 14, 30);
        emoji('🪨', o.x + 4, y - 22, 26);
        break;
      case 'tree':
        emoji('🌳', o.x, y - 62, 100);
        break;
      default:
        break;
    }
  }

  function drawObstacleTop(o) {
    const y = L.yAt(o.x, o.route, level);
    if (o.type === 'grass') {
      for (let i = -1; i <= 1; i++) emoji('🌿', o.x + i * 28 + 10, y + 26, 28);
    }
    if (o.type === 'tunnel') {
      const x0 = o.x - o.w / 2;
      ctx.fillStyle = '#5f9a45';
      ctx.beginPath();
      ctx.roundRect(x0, y - 66, o.w, 120, [60, 60, 14, 14]);
      ctx.fill();
      ctx.fillStyle = '#4c8136';
      ctx.beginPath();
      ctx.roundRect(x0 + 8, y - 58, o.w - 16, 104, [52, 52, 10, 10]);
      ctx.fill();
      ellipse(x0 + 6, y + 8, 12, 36, '#2a2a2a');
      ellipse(x0 + o.w - 6, y + 8, 12, 36, '#2a2a2a');
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('トンネル', o.x, y - 30);
    }
  }

  function drawGate(top) {
    const y = ROAD_Y;
    if (!top) {
      // 柵
      ctx.strokeStyle = '#8b6235';
      ctx.lineWidth = 5;
      for (const [y0, y1] of [[0, y - 48], [y + 48, WORLD_H]]) {
        ctx.beginPath(); ctx.moveTo(EXIT_X, y0); ctx.lineTo(EXIT_X, y1); ctx.stroke();
        for (let yy = y0 + 10; yy < y1; yy += 28) {
          ctx.fillStyle = '#a5773f';
          ctx.fillRect(EXIT_X - 5, yy, 10, 18);
        }
      }
      return;
    }
    // 門柱と看板（動物の上に描く）
    ctx.fillStyle = '#7a5129';
    ctx.fillRect(EXIT_X - 7, y - 120, 14, 72);
    ctx.fillRect(EXIT_X - 7, y + 44, 14, 30);
    ctx.fillStyle = '#f7e2b0';
    ctx.strokeStyle = '#7a5129';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(EXIT_X - 48, y - 150, 96, 36, 8);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#3b2f22';
    ctx.font = 'bold 17px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🛡️ 保護区', EXIT_X, y - 131);
    ctx.textBaseline = 'alphabetic';
  }

  function laneOff(a) {
    const n = sim.animals.length;
    return (a.lane - (n - 1) / 2) * 7;
  }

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
    const waiting = a.waitT > 0;
    if (a.inObs && a.cur && a.b) {
      const o = a.cur;
      const p = Math.max(0, Math.min(1, (a.x - (o.x - o.w / 2)) / o.w));
      const s = Math.sin(Math.PI * p);
      anim = a.b.anim;
      switch (anim) {
        case 'jump': off = -s * 40; break;
        case 'swing': off = -s * 80; break;
        case 'climb': off = -s * 18; break;
        case 'detour': off = s * 58; break;
        case 'swim': off = 6; break;
        default: break;
      }
    }
    if (spec.flying) {
      if (waiting && a.cur && a.cur.type === 'tree') off = -86;
      else if (waiting) off = -4;
      else off = -44 + Math.sin(t * 9 + a.lane) * 5;
    } else if (!waiting && !a.done && (anim === 'walk' || anim === 'splash' || anim === 'tunnel' || anim === 'detour')) {
      off -= Math.abs(Math.sin(t * 11 + a.lane * 1.7)) * 4;
    }
    return { x, y: baseY + off, baseY, alpha, anim, spec, waiting };
  }

  function bubble(icon, x, y) {
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(59,47,34,.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    emoji(icon, x, y + 1, 17);
  }

  function drawAnimal(a, pose) {
    if (pose.alpha <= 0) return;
    // 影
    ctx.save();
    ctx.globalAlpha = 0.18 * pose.alpha;
    ellipse(pose.x, pose.baseY + 16, 16, 5, '#000');
    ctx.restore();
    if (pose.anim === 'swim') {
      ctx.save();
      ctx.globalAlpha = 0.7;
      ellipse(pose.x, pose.y + 12, 22, 6, '#bfe6fb');
      ctx.restore();
    }
    if (pose.anim === 'splash' && !pose.waiting) emoji('💦', pose.x - 18, pose.y + 10, 14);
    emoji(pose.spec.emoji, pose.x, pose.y, 50, pose.spec.flip, pose.alpha);
    if (a.done) return;
    const showMood = a.mood && (!a.moodDone || (a.waitT > 0 && a.waitIcon === MOODS[a.mood].icon));
    if (showMood) bubble(MOODS[a.mood].icon, pose.x + 20, pose.y - 40);
    else if (a.waitIcon && a.waitT > 0) bubble(a.waitIcon, pose.x + 20, pose.y - 40);
  }

  function render(t) {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    drawBackground();
    drawGate(false);
    if (level) for (const o of level.obstacles) drawObstacleGround(o);

    if (sim) {
      const poses = sim.animals.map((a) => ({ a, p: animalPose(a, t) }));
      const ground = poses.filter((q) => !q.p.spec.flying).sort((m, n) => m.p.baseY - n.p.baseY);
      const flying = poses.filter((q) => q.p.spec.flying);
      for (const q of ground) drawAnimal(q.a, q.p);
      if (level) for (const o of level.obstacles) drawObstacleTop(o);
      for (const q of flying) drawAnimal(q.a, q.p);
      // 密猟者の車（最初だけ）
      if (t < 3) emoji('🚙', 50 - t * 70, ROAD_Y + 150, 44, true, Math.max(0, 1 - t / 3));
    } else if (level) {
      for (const o of level.obstacles) drawObstacleTop(o);
    }
    drawGate(true);
  }

  // ---------- ループ ----------
  function frame(ts) {
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    if ((mode === 'watch' || mode === 'title') && sim) {
      acc += dt;
      let all = sim.finished.length === sim.animals.length;
      while (acc >= DT) {
        acc -= DT;
        if (!all) all = L.stepSim(sim);
        else sim.t += DT; // フェードアウト用に時間だけ進める
      }
      if (all) {
        endTimer += dt;
        if (mode === 'watch' && endTimer > 0.8) showAnswer();
        if (mode === 'title' && endTimer > 1.8) { sim = L.createSim(level); endTimer = 0; }
      }
    }
    render(sim ? sim.t : ts / 1000);
    requestAnimationFrame(frame);
  }

  // ---------- 画面遷移 ----------
  const panels = ['title', 'intro', 'watch', 'answer', 'result', 'select', 'zukan'];
  function showPanel(name) {
    for (const p of panels) $('#panel-' + p).classList.toggle('hidden', p !== name);
  }
  function setStatus(text) { $('#status').textContent = text; }

  function loadLevel(n) {
    current = n;
    level = L.getLevel(n);
    decor = makeDecor(n);
  }

  function goTitle() {
    mode = 'title';
    loadLevel(2);
    sim = L.createSim(level);
    endTimer = 0;
    acc = 0;
    showPanel('title');
    const next = Math.min(save.maxLevel, MAX_LEVEL);
    $('#btn-start').textContent = next > 1 ? `つづきから（ステージ ${next}）` : 'はじめる';
    setStatus(`レンジャー記録：ステージ ${next} / ${MAX_LEVEL}・図鑑 ${Object.keys(save.zukan).length} / ${ROSTER.length}`);
  }

  function goIntro(n) {
    mode = 'intro';
    loadLevel(n);
    sim = null;
    attempts = 0;
    $('#intro-title').textContent = `ステージ ${n}`;
    const ul = $('#intro-news');
    ul.innerHTML = '';
    for (const msg of level.news) {
      const li = document.createElement('li');
      li.textContent = msg;
      ul.appendChild(li);
    }
    const parts = [`動物 ${level.animals.length} 匹`];
    const names = [...new Set(level.obstacles.map((o) => OBSTACLES[o.type].name))];
    if (names.length) parts.push(`障害物：${names.join('・')}`);
    if (level.branch) parts.push('分かれ道あり');
    $('#intro-hint').textContent = parts.join(' ／ ');
    showPanel('intro');
    setStatus(`ステージ ${n} / ${MAX_LEVEL}`);
  }

  function beginWatch() {
    mode = 'watch';
    sim = L.createSim(level);
    acc = 0;
    endTimer = 0;
    showPanel('watch');
    setStatus(`ステージ ${current} / ${MAX_LEVEL}・見守り中`);
  }

  function showAnswer() {
    mode = 'answer';
    answer = [];
    showPanel('answer');
    setStatus(`ステージ ${current} / ${MAX_LEVEL}・回答中`);
    renderAnswer();
  }

  function renderAnswer() {
    const types = level.animals.map((a) => a.type).sort((p, q) => ROSTER.indexOf(p) - ROSTER.indexOf(q));
    const slots = $('#slots');
    slots.innerHTML = '';
    for (let i = 0; i < types.length; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'slot' + (answer[i] ? ' filled' : '');
      b.innerHTML = `<span class="num">${i + 1}</span>${answer[i] ? ANIMALS[answer[i]].emoji : ''}`;
      b.setAttribute('aria-label', answer[i] ? `${i + 1}番目：${ANIMALS[answer[i]].name}（タップで外す）` : `${i + 1}番目：未選択`);
      if (answer[i]) b.addEventListener('click', () => { answer.splice(i, 1); renderAnswer(); });
      slots.appendChild(b);
    }
    const choices = $('#choices');
    choices.innerHTML = '';
    for (const k of types) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'choice';
      b.disabled = answer.includes(k);
      b.innerHTML = `<span class="e">${ANIMALS[k].emoji}</span>${ANIMALS[k].name}`;
      b.addEventListener('click', () => { if (!answer.includes(k)) { answer.push(k); renderAnswer(); } });
      choices.appendChild(b);
    }
    $('#btn-undo').disabled = answer.length === 0;
    $('#btn-check').disabled = answer.length !== types.length;
  }

  function cellsHTML(list, marks) {
    return list.map((k, i) => {
      const cls = marks ? (marks[i] ? 'ok' : 'ng') : '';
      const mark = marks ? `<span class="mark">${marks[i] ? '✅' : '❌'}</span>` : '';
      return `<div class="cell ${cls}" title="${ANIMALS[k].name}">${ANIMALS[k].emoji}${mark}</div>`;
    }).join('');
  }

  function checkAnswer() {
    const correct = level.answer;
    const marks = answer.map((k, i) => k === correct[i]);
    const ok = marks.every(Boolean);
    mode = 'result';
    const body = $('#result-body');
    const acts = $('#result-actions');
    acts.innerHTML = '';
    const btn = (label, fn, primary) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      if (primary) b.className = 'primary';
      b.addEventListener('click', fn);
      acts.appendChild(b);
    };
    if (ok) {
      const stars = attempts === 0 ? 3 : attempts === 1 ? 2 : 1;
      save.stars[current] = Math.max(save.stars[current] || 0, stars);
      save.maxLevel = Math.max(save.maxLevel, Math.min(MAX_LEVEL, current + 1));
      const fresh = [];
      for (const a of level.animals) if (!save.zukan[a.type]) { save.zukan[a.type] = true; fresh.push(a.type); }
      persist();
      $('#result-title').textContent = current === MAX_LEVEL ? '🎉 全ステージ保護完了！' : '✅ 保護完了！';
      body.innerHTML =
        `<div class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>` +
        `<div class="result-row"><div class="label">到着順</div><div class="cells">${cellsHTML(correct)}</div></div>` +
        (fresh.length ? `<div class="registered">📖 保護図鑑に登録：${fresh.map((k) => ANIMALS[k].emoji + ANIMALS[k].name).join('、')}</div>` : '');
      if (current < MAX_LEVEL) btn('次のステージへ ▶', () => goIntro(current + 1), true);
      btn('ステージ選択', goSelect);
    } else {
      attempts++;
      $('#result-title').textContent = '❌ 順番がちがうみたい…';
      body.innerHTML =
        `<div class="result-row"><div class="label">あなたの回答</div><div class="cells">${cellsHTML(answer, marks)}</div></div>` +
        `<div class="result-row"><div class="label">実際の到着順</div><div class="cells">${cellsHTML(correct)}</div></div>` +
        `<p class="hint">道中のどこで順番が入れ替わったか、もう一度見て確かめよう。</p>`;
      btn('もう一度挑戦', beginWatch, true);
      btn('ステージ選択', goSelect);
    }
    showPanel('result');
    setStatus(`ステージ ${current} / ${MAX_LEVEL}`);
  }

  function goSelect() {
    mode = 'select';
    sim = null;
    const grid = $('#level-grid');
    grid.innerHTML = '';
    for (let n = 1; n <= MAX_LEVEL; n++) {
      const b = document.createElement('button');
      b.type = 'button';
      const s = save.stars[n] || 0;
      b.innerHTML = `${n}<small>${s ? '★'.repeat(s) : ''}</small>`;
      b.disabled = n > save.maxLevel;
      if (n === save.maxLevel) b.classList.add('current');
      b.addEventListener('click', () => goIntro(n));
      grid.appendChild(b);
    }
    showPanel('select');
    setStatus(`解放済み：ステージ ${save.maxLevel} / ${MAX_LEVEL}`);
  }

  function goZukan() {
    mode = 'zukan';
    const grid = $('#zukan-grid');
    grid.innerHTML = '';
    for (const k of ROSTER) {
      const got = !!save.zukan[k];
      const a = ANIMALS[k];
      const div = document.createElement('div');
      div.className = 'zcard' + (got ? '' : ' locked');
      div.innerHTML = `<div class="e">${a.emoji}</div><div><h3>${got ? a.name : '？？？'}</h3><p>${got ? a.desc : `ステージ ${L.ANIMAL_UNLOCK[k]} 以降で出会えるかも`}</p></div>`;
      grid.appendChild(div);
    }
    $('#zukan-count').textContent = `登録数 ${Object.keys(save.zukan).length} / ${ROSTER.length}`;
    showPanel('zukan');
  }

  // ---------- イベント ----------
  $('#btn-home').addEventListener('click', goTitle);
  $('#btn-select').addEventListener('click', goSelect);
  $('#btn-select2').addEventListener('click', goSelect);
  $('#btn-zukan').addEventListener('click', goZukan);
  $('#btn-start').addEventListener('click', () => goIntro(Math.min(save.maxLevel, MAX_LEVEL)));
  $('#btn-watch').addEventListener('click', beginWatch);
  $('#btn-undo').addEventListener('click', () => { answer.pop(); renderAnswer(); });
  $('#btn-check').addEventListener('click', checkAnswer);
  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('クリア記録と図鑑をリセットしますか？')) return;
    save = { maxLevel: 1, stars: {}, zukan: {} };
    persist();
    goSelect();
  });

  // デバッグ用：URL に ?unlock を付けると全ステージ解放
  if (/[?&]unlock\b/.test(location.search)) save.maxLevel = MAX_LEVEL;

  resize();
  goTitle();
  requestAnimationFrame(frame);
})();
