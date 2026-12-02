/*
 * アニマルセーバー — データ・シミュレーション・ステージ生成
 * ブラウザ（window.AnimalSaver）と Node（module.exports）の両方で動く。
 * シミュレーションは固定ステップ（DT）で決定的に動くため、
 * 画面で見える動きと「正解のゴール順」は必ず一致する。
 */
(function (root) {
  'use strict';

  const WORLD_W = 1000;
  const WORLD_H = 500;
  const ROAD_Y = 265;
  const EXIT_X = 945;
  const SPLIT_A = 360; // 分かれ道の始まり
  const SPLIT_B = 720; // 合流地点
  const BRANCH_DY = 110;
  const START_X = 20;
  const START_GAP = 68;
  const DT = 1 / 60;
  const MAX_LEVEL = 100;

  const ANIMALS = {
    lion:     { name: 'ライオン', emoji: '🦁', speed: 150, flip: false, desc: '水が苦手。水たまりの前で立ち止まって、遠回りする。' },
    monkey:   { name: 'サル',     emoji: '🐒', speed: 130, flip: true,  desc: '頭上の枝を伝って水たまりをスイスイ。大きな木では遊んでしまう。' },
    horse:    { name: 'ウマ',     emoji: '🐎', speed: 170, flip: true,  desc: '足が速く、水たまりも倒木もひとっ跳び。ぬかるみと岩場は苦手。' },
    rabbit:   { name: 'ウサギ',   emoji: '🐇', speed: 160, flip: false,  desc: 'すばしっこいけれど、草むらを見ると食べずにいられない。' },
    elephant: { name: 'ゾウ',     emoji: '🐘', speed: 105, flip: true,  desc: 'ゆっくり歩くが、ぬかるみでもペースが落ちない。草むらでひと休み。' },
    bird:     { name: 'コトリ',   emoji: '🐦', speed: 140, flip: true,  flying: true, desc: '空を飛ぶので障害物は関係なし。でも大きな木では一休み。トンネルの上も見える。' },
    turtle:   { name: 'カメ',     emoji: '🐢', speed: 80,  flip: false,  desc: 'とてもゆっくり。でも水たまりの中はスイスイ泳ぐ。倒木は苦手。' },
    penguin:  { name: 'ペンギン', emoji: '🐧', speed: 95,  flip: false, desc: '陸ではよちよち。水たまりは泳いで、ぬかるみは滑って一気に進む！' },
    giraffe:  { name: 'キリン',   emoji: '🦒', speed: 135, flip: false,  desc: '背が高く、大きな木を見ると葉っぱを食べに立ち止まる。' },
  };
  const ROSTER = ['lion', 'monkey', 'horse', 'rabbit', 'elephant', 'bird', 'turtle', 'penguin', 'giraffe'];
  const ANIMAL_UNLOCK = { lion: 1, monkey: 1, horse: 1, rabbit: 5, elephant: 10, bird: 15, turtle: 25, penguin: 35, giraffe: 45 };

  const OBSTACLES = {
    puddle: { name: '水たまり',   w: 90,  unlock: 2 },
    log:    { name: '倒木',       w: 56,  unlock: 6 },
    grass:  { name: '草むら',     w: 80,  unlock: 8 },
    tree:   { name: '大きな木',   w: 70,  unlock: 12 },
    mud:    { name: 'ぬかるみ',   w: 100, unlock: 18 },
    rocks:  { name: '岩場',       w: 80,  unlock: 30 },
    tunnel: { name: 'トンネル',   w: 170, unlock: 40 },
  };

  // [立ち止まる秒数, 通過速度の倍率, 動き, 立ち止まる場所('entry'|'mid'), 吹き出し]
  const BEHAV = {
    puddle: {
      _: [0, 0.8, 'splash'],
      lion: [1.0, 0.45, 'detour', 'entry', '❓'],
      monkey: [0, 1.4, 'swing'],
      horse: [0, 1.2, 'jump'],
      rabbit: [0.5, 0.7, 'detour', 'entry', '❓'],
      elephant: [0, 0.8, 'splash'],
      bird: [0, 1, 'fly'],
      turtle: [0, 1.7, 'swim'],
      penguin: [0, 2.1, 'swim'],
      giraffe: [0, 0.75, 'splash'],
    },
    log: {
      _: [0, 1, 'jump'],
      monkey: [0, 0.8, 'climb'],
      horse: [0, 1.2, 'jump'],
      elephant: [0, 0.5, 'climb'],
      bird: [0, 1, 'fly'],
      turtle: [1.4, 0.35, 'climb', 'entry', '💦'],
      penguin: [0.8, 0.4, 'climb', 'entry', '❓'],
      giraffe: [0, 0.8, 'jump'],
    },
    grass: {
      _: [0, 0.85, 'walk'],
      rabbit: [1.4, 0.85, 'walk', 'mid', '🍃'],
      elephant: [1.0, 0.85, 'walk', 'mid', '🍃'],
      horse: [0.6, 0.9, 'walk', 'mid', '🍃'],
      bird: [0, 1, 'fly'],
      turtle: [0, 0.6, 'walk'],
    },
    tree: {
      _: [0, 1, 'walk'],
      bird: [1.8, 1, 'fly', 'mid', '🎵'],
      monkey: [1.2, 1, 'climb', 'mid', '🎵'],
      giraffe: [1.4, 1, 'walk', 'mid', '🍃'],
    },
    mud: {
      _: [0, 0.6, 'walk'],
      elephant: [0, 1.0, 'walk'],
      horse: [0, 0.5, 'walk'],
      rabbit: [0, 0.5, 'walk'],
      bird: [0, 1, 'fly'],
      turtle: [0, 0.9, 'walk'],
      penguin: [0, 1.7, 'slide'],
    },
    rocks: {
      _: [0, 0.8, 'climb'],
      monkey: [0, 1.15, 'climb'],
      horse: [0, 0.6, 'climb'],
      elephant: [0, 0.5, 'climb'],
      rabbit: [0, 1.0, 'jump'],
      bird: [0, 1, 'fly'],
      turtle: [0, 0.5, 'climb'],
      penguin: [0.6, 0.5, 'climb', 'entry', '❓'],
      giraffe: [0, 0.7, 'climb'],
    },
    tunnel: {
      _: [0, 1, 'tunnel'],
      bird: [0, 1, 'fly'],
    },
  };

  // ようす（頭の上の吹き出し）。対応する障害物で追加で立ち止まる。
  const MOODS = {
    thirsty: { icon: '💧', label: 'のどがかわいた', obs: 'puddle', wait: 2.6, at: 'entry', unlock: 3 },
    hungry:  { icon: '🍎', label: 'おなかがすいた', obs: 'grass',  wait: 2.0, at: 'mid',   unlock: 14 },
    sleepy:  { icon: '💤', label: 'ねむたい',       obs: 'tree',   wait: 2.6, at: 'mid',   unlock: 22 },
  };

  const BRANCH_UNLOCK = 20;

  // ---------- 便利関数 ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

  // 道の y 座標（分かれ道では上下ルートに分かれる）
  function yAt(x, route, level) {
    if (!level || !level.branch || route === 'main' || !route) return ROAD_Y;
    const dir = route === 'up' ? -1 : 1;
    let k;
    if (x < SPLIT_A - 60) k = 0;
    else if (x < SPLIT_A + 30) k = smooth((x - (SPLIT_A - 60)) / 90);
    else if (x < SPLIT_B - 30) k = 1;
    else if (x < SPLIT_B + 60) k = 1 - smooth((x - (SPLIT_B - 30)) / 90);
    else k = 0;
    return ROAD_Y + dir * BRANCH_DY * k;
  }

  // ---------- シミュレーション ----------
  function behavior(a, o) {
    const table = BEHAV[o.type];
    const b = table[a.type] || table._;
    const out = { wait: b[0], mult: b[1], anim: b[2], waitAt: b[3] || 'entry', icon: b[4] || null };
    if (a.mood && !a.moodDone && MOODS[a.mood].obs === o.type) {
      const m = MOODS[a.mood];
      out.wait += m.wait;
      out.waitAt = m.at;
      out.icon = m.icon;
      a.moodDone = true;
    }
    return out;
  }

  function createSim(level) {
    const animals = level.animals.map((spec, i) => ({
      type: spec.type,
      route: spec.route || 'main',
      mood: spec.mood || null,
      moodDone: false,
      lane: i,
      x: START_X - i * START_GAP,
      obs: level.obstacles
        .filter((o) => o.route === 'main' || o.route === (spec.route || 'main'))
        .sort((p, q) => p.x - q.x),
      oi: 0,
      inObs: false,
      cur: null,
      b: null,
      waitT: 0,
      waitIcon: null,
      midWait: 0,
      midIcon: null,
      done: false,
      doneT: 0,
      speed: ANIMALS[spec.type].speed * level.speedMul,
    }));
    return { t: 0, animals, finished: [], times: [] };
  }

  function stepSim(sim) {
    sim.t += DT;
    for (const a of sim.animals) {
      if (a.done) continue;
      if (a.waitT > 0) {
        a.waitT -= DT;
        if (a.waitT <= 0) { a.waitT = 0; a.waitIcon = null; }
        continue;
      }
      if (!a.inObs) {
        let nx = a.x + a.speed * DT;
        const o = a.obs[a.oi];
        if (o && nx >= o.x - o.w / 2) {
          nx = o.x - o.w / 2;
          a.inObs = true;
          a.cur = o;
          a.b = behavior(a, o);
          if (a.b.wait > 0 && a.b.waitAt === 'entry') { a.waitT = a.b.wait; a.waitIcon = a.b.icon; }
          else if (a.b.wait > 0) { a.midWait = a.b.wait; a.midIcon = a.b.icon; }
        }
        a.x = nx;
      } else {
        const o = a.cur;
        let nx = a.x + a.speed * a.b.mult * DT;
        if (a.midWait > 0 && nx >= o.x) {
          nx = o.x; a.waitT = a.midWait; a.waitIcon = a.midIcon; a.midWait = 0;
        } else if (nx >= o.x + o.w / 2) {
          nx = o.x + o.w / 2; a.inObs = false; a.cur = null; a.oi++;
        }
        a.x = nx;
      }
      if (a.x >= EXIT_X) {
        a.done = true; a.doneT = sim.t;
        sim.finished.push(a.type); sim.times.push(sim.t);
      }
    }
    return sim.finished.length === sim.animals.length;
  }

  function simulate(level, maxT = 60) {
    const sim = createSim(level);
    while (!stepSim(sim)) { if (sim.t > maxT) break; }
    return { order: sim.finished.slice(), times: sim.times.slice(), t: sim.t };
  }

  function inversions(start, order) {
    const pos = {}; order.forEach((k, i) => { pos[k] = i; });
    let c = 0;
    for (let i = 0; i < start.length; i++)
      for (let j = i + 1; j < start.length; j++)
        if (pos[start[i]] > pos[start[j]]) c++;
    return c;
  }

  // ---------- ステージ生成 ----------
  function handmade(n) {
    if (n === 1) return {
      branch: false, speedMul: 1,
      animals: [{ type: 'horse' }, { type: 'lion' }, { type: 'monkey' }],
      obstacles: [],
    };
    if (n === 2) return {
      branch: false, speedMul: 1,
      animals: [{ type: 'lion' }, { type: 'monkey' }, { type: 'horse' }],
      obstacles: [{ type: 'puddle', x: 470, route: 'main', w: OBSTACLES.puddle.w }],
    };
    if (n === 3) return {
      branch: false, speedMul: 1,
      animals: [{ type: 'horse', mood: 'thirsty' }, { type: 'monkey' }, { type: 'lion' }],
      obstacles: [{ type: 'puddle', x: 470, route: 'main', w: OBSTACLES.puddle.w }],
    };
    return null;
  }

  function placeObstacles(n, branch, wanted, rng) {
    const segs = branch
      ? { main: [[110, SPLIT_A - 50], [SPLIT_B + 50, 910]], up: [[SPLIT_A + 40, SPLIT_B - 40]], down: [[SPLIT_A + 40, SPLIT_B - 40]] }
      : { main: [[110, 910]] };
    const placed = [];
    for (const type of wanted) {
      const w = OBSTACLES[type].w;
      let routes = branch ? ['main', 'up', 'down', 'up', 'down'] : ['main'];
      if (type === 'tunnel') routes = ['main'];
      let ok = false;
      for (let tries = 0; tries < 40 && !ok; tries++) {
        const route = routes[Math.floor(rng() * routes.length)];
        const segList = segs[route];
        const seg = segList[Math.floor(rng() * segList.length)];
        const lo = seg[0] + w / 2, hi = seg[1] - w / 2;
        if (hi < lo) continue;
        const x = Math.round(lo + rng() * (hi - lo));
        const clash = placed.some((p) => p.route === route && Math.abs(p.x - x) < (p.w + w) / 2 + 34);
        if (clash) continue;
        placed.push({ type, x, route, w });
        ok = true;
      }
    }
    return placed;
  }

  function buildCandidate(n, rng) {
    const pool = ROSTER.filter((k) => ANIMAL_UNLOCK[k] <= n);
    const count = Math.min(8, pool.length, 3 + Math.floor((n - 1) / 13));
    let chosen = shuffle(pool.slice(), rng).slice(0, count);
    const newA = ROSTER.find((k) => ANIMAL_UNLOCK[k] === n);
    if (newA && !chosen.includes(newA)) chosen[0] = newA;
    chosen = shuffle(chosen, rng);

    const branch = n === BRANCH_UNLOCK || (n > BRANCH_UNLOCK && rng() < Math.min(0.65, 0.3 + (n - BRANCH_UNLOCK) / 120));
    const types = Object.keys(OBSTACLES).filter((k) => OBSTACLES[k].unlock <= n);
    const obsCount = Math.min(6, 1 + Math.floor(n / 12)) + (branch ? 1 : 0);
    const wanted = [];
    const newO = types.find((k) => OBSTACLES[k].unlock === n);
    if (newO) wanted.push(newO);
    let tunnels = wanted.filter((t) => t === 'tunnel').length;
    while (wanted.length < obsCount) {
      const t = types[Math.floor(rng() * types.length)];
      if (t === 'tunnel' && tunnels >= 1) continue;
      if (t === 'tunnel') tunnels++;
      wanted.push(t);
    }
    const obstacles = placeObstacles(n, branch, wanted, rng);

    const animals = chosen.map((type) => ({ type, route: 'main', mood: null }));
    if (branch) {
      animals.forEach((a) => { a.route = rng() < 0.5 ? 'up' : 'down'; });
      if (animals.every((a) => a.route === animals[0].route)) animals[animals.length - 1].route = animals[0].route === 'up' ? 'down' : 'up';
    }

    if (n >= 7) {
      const p = Math.min(0.45, 0.18 + (n - 7) / 160);
      let moods = 0;
      for (const a of animals) {
        if (moods >= Math.floor(animals.length / 2)) break;
        if (rng() > p) continue;
        const onPath = obstacles.filter((o) => o.route === 'main' || o.route === a.route).map((o) => o.type);
        const opts = Object.keys(MOODS).filter((m) => MOODS[m].unlock <= n && onPath.includes(MOODS[m].obs));
        if (!opts.length) continue;
        a.mood = opts[Math.floor(rng() * opts.length)];
        moods++;
      }
    }
    return { branch, animals, obstacles, speedMul: 1 + (n - 1) * 0.004 };
  }

  function validate(n, lv, res) {
    const count = lv.animals.length;
    if (res.order.length !== count) return false;
    if (res.t > 32) return false;
    for (let i = 1; i < res.times.length; i++) if (res.times[i] - res.times[i - 1] < 0.4) return false;
    const start = lv.animals.map((a) => a.type);
    const need = Math.min(1 + Math.floor(n / 18), Math.floor((count * (count - 1)) / 4));
    const inv = inversions(start, res.order);
    if (inv < need) return false;
    if (inv > (count * (count - 1)) / 2 - 1) return false; // 完全な逆順は避ける
    if (lv.branch) {
      if (!lv.obstacles.some((o) => o.route === 'up') || !lv.obstacles.some((o) => o.route === 'down')) return false;
    }
    if (lv.obstacles.length === 0) return false;
    return true;
  }

  function newsFor(n) {
    const news = [];
    if (n === 1) news.push('動物たちが出口（保護区）へ向かいます。ゴールした順番を覚えよう！');
    ROSTER.forEach((k) => { if (ANIMAL_UNLOCK[k] === n && n > 1) news.push(`新しい動物：${ANIMALS[k].emoji} ${ANIMALS[k].name} — ${ANIMALS[k].desc}`); });
    Object.keys(OBSTACLES).forEach((k) => { if (OBSTACLES[k].unlock === n) news.push(`新しい障害物：${OBSTACLES[k].name}`); });
    Object.keys(MOODS).forEach((k) => { if (MOODS[k].unlock === n) news.push(`ようす ${MOODS[k].icon}「${MOODS[k].label}」の動物は${OBSTACLES[MOODS[k].obs].name}で長く立ち止まる。`); });
    if (n === 2) news.push('水たまりではライオンが立ち止まる…？ 追い越しに注目！');
    if (n === BRANCH_UNLOCK) news.push('分かれ道が登場！ 上と下の道は出口の手前で合流します。');
    if (n === 40) news.push('トンネルの中は見えない！ 動物の速さを思い出して推理しよう。');
    return news;
  }

  const cache = {};
  function getLevel(n) {
    n = Math.max(1, Math.min(MAX_LEVEL, n | 0));
    if (cache[n]) return cache[n];
    let lv = handmade(n);
    let res;
    if (lv) {
      res = simulate(lv);
    } else {
      for (let attempt = 0; attempt < 600; attempt++) {
        const rng = mulberry32(n * 9973 + attempt * 7919 + 17);
        const cand = buildCandidate(n, rng);
        const r = simulate(cand);
        if (validate(n, cand, r)) { lv = cand; res = r; break; }
      }
      if (!lv) { // 念のためのフォールバック
        lv = buildCandidate(n, mulberry32(n));
        res = simulate(lv);
      }
    }
    lv.n = n;
    lv.answer = res.order;
    lv.times = res.times;
    lv.news = newsFor(n);
    cache[n] = lv;
    return lv;
  }

  const api = {
    WORLD_W, WORLD_H, ROAD_Y, EXIT_X, SPLIT_A, SPLIT_B, DT, MAX_LEVEL, START_X,
    ANIMALS, ROSTER, ANIMAL_UNLOCK, OBSTACLES, MOODS, BRANCH_UNLOCK,
    yAt, createSim, stepSim, simulate, getLevel, inversions, validate,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AnimalSaver = api;
})(typeof window !== 'undefined' ? window : globalThis);
