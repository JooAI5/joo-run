/* JOO RUN – Endless Runner
 * Canvas endless runner: three lanes, rideable trains, ramps, power-ups.
 * No dependencies, no network calls, works offline.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d', { alpha: false });
  var stage = document.getElementById('stage');
  function $(id) { return document.getElementById(id); }

  var ui = {
    hud: $('hud'), score: $('score'), coins: $('coins'), coinBox: $('coinBox'), powers: $('powers'),
    title: $('title'), over: $('over'), pause: $('pause'),
    bestTitle: $('bestTitle'), overScore: $('overScore'), overCoins: $('overCoins'),
    overBest: $('overBest'), record: $('record'), overKicker: $('overKicker'),
    playBtn: $('playBtn'), againBtn: $('againBtn'), homeBtn: $('homeBtn'),
    resumeBtn: $('resumeBtn'), pauseHomeBtn: $('pauseHomeBtn'), pauseBtn: $('pauseBtn'),
    soundBtn: $('soundBtn'), soundBtn2: $('soundBtn2')
  };

  var LANE_W = 1.72;
  var LANES = [-LANE_W, 0, LANE_W];
  var PLAYER_Z = 5.6;
  var CAM_Y0 = 3.05;
  var TRACK_HALF = 3.35;
  var SPAWN_Z = 66;
  var TIE = 0.85;
  var JUMP_V = 11.2;
  var GRAVITY = -27;
  var SLIDE_TIME = 0.62;
  var PLAYER_H = 1.7;
  var SLIDE_H = 0.9;
  var SPEED_MIN = 15;
  var SPEED_MAX = 47;
  var TRAIN_TOP = 1.75;
  var PUP_TIME = { magnet: 7, sneakers: 9 };

  var W = 0, H = 0, DPR = 1, F = 1, horizonY = 0;
  var camX = 0, camY = CAM_Y0;

  var state = 'title';
  var speed = SPEED_MIN, distance = 0, score = 0, coinCount = 0, elapsed = 0;
  var playerX = 0, targetLane = 1, playerY = 0, vy = 0, grounded = true;
  var sliding = false, slideT = 0, lean = 0, runPhase = 0;
  var landT = 0, rollT = 0, invuln = 0;
  var obs = [], coins = [], pups = [], parts = [];
  var nextSpawn = 6, shake = 0, crashT = 0, dieTimer = 0, flash = 0;
  var best = 0, soundOn = true;
  var lastScore = -1, lastCoins = -1;
  var magnetT = 0, sneakT = 0, boardOn = 0;
  var riding = null;

  try {
    best = parseInt(localStorage.getItem('joorun.best') || '0', 10) || 0;
    soundOn = localStorage.getItem('joorun.sound') !== '0';
  } catch (e) { best = 0; }

  var skyFar = null, skyNear = null, groundGrad = null, trackGrad = null, hazeGrad = null;
  var hazard = null, coinSprite = null, vignette = null, bottomFade = null;

  function resize() {
    var r = stage.getBoundingClientRect();
    W = Math.max(260, Math.round(r.width));
    H = Math.max(320, Math.round(r.height));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    horizonY = Math.round(H * 0.32);
    F = Math.min(W * 1.36, H * 0.62);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    buildBackground();
    buildGradients();
    buildVignette();
  }

  function buildGradients() {
    groundGrad = ctx.createLinearGradient(0, horizonY, 0, H);
    groundGrad.addColorStop(0, '#0d1a2c');
    groundGrad.addColorStop(0.28, '#0a1322');
    groundGrad.addColorStop(1, '#05090f');
    trackGrad = ctx.createLinearGradient(0, horizonY, 0, H);
    trackGrad.addColorStop(0, '#18263f');
    trackGrad.addColorStop(0.25, '#111d31');
    trackGrad.addColorStop(1, '#080f1b');
    hazeGrad = ctx.createLinearGradient(0, horizonY - 2, 0, horizonY + H * 0.2);
    hazeGrad.addColorStop(0, 'rgba(7,12,22,0.96)');
    hazeGrad.addColorStop(0.45, 'rgba(7,12,22,0.55)');
    hazeGrad.addColorStop(1, 'rgba(7,12,22,0)');
  }

  function rnd(ref) {
    ref.s = (ref.s * 1664525 + 1013904223) % 4294967296;
    return ref.s / 4294967296;
  }

  function skylineCanvas(seedVal, color, winAlpha, minW, maxW, minH, maxH, lit) {
    var c = document.createElement('canvas');
    c.width = Math.round(W * DPR);
    c.height = Math.round(horizonY * DPR);
    var g = c.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    var seed = { s: seedVal };
    var x = -30;
    while (x < W + 30) {
      var bw = minW + rnd(seed) * (maxW - minW);
      var bh = minH + rnd(seed) * (maxH - minH);
      g.fillStyle = color;
      g.fillRect(x, horizonY - bh, bw, bh);
      if (rnd(seed) > 0.72) g.fillRect(x + bw * 0.42, horizonY - bh - 7, bw * 0.14, 7);
      var cols = Math.max(1, Math.floor(bw / 7));
      var rows = Math.max(1, Math.floor(bh / 9));
      for (var c2 = 0; c2 < cols; c2++) {
        for (var rw = 0; rw < rows; rw++) {
          if (rnd(seed) > (1 - lit)) {
            g.fillStyle = 'rgba(245,196,81,' + (winAlpha * (0.3 + rnd(seed) * 0.7)).toFixed(2) + ')';
            g.fillRect(x + 3 + c2 * 7, horizonY - bh + 4 + rw * 9, 2.2, 3);
          }
        }
      }
      x += bw + 2 + rnd(seed) * 6;
    }
    return c;
  }

  function buildBackground() {
    skyFar = skylineCanvas(77123, '#1a2c47', 0.30, 8, 26, 14, 44, 0.30);
    skyNear = skylineCanvas(20261229, '#0a1424', 0.55, 14, 46, 24, 62, 0.42);
  }

  function project(x, y, z) {
    if (z < 0.6) z = 0.6;
    var s = F / z;
    return { x: W * 0.5 + (x - camX) * s, y: horizonY + (camY - y) * s, s: s };
  }

  function fadeAlpha(z) {
    var a = (108 - z) / 26;
    return a <= 0 ? 0 : (a > 1 ? 1 : a);
  }

  var actx = null;
  function ensureAudio() {
    if (!soundOn) return null;
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { actx = new AC(); } catch (e) { return null; }
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  function tone(freq, freq2, dur, type, gain) {
    var a = ensureAudio();
    if (!a) return;
    var t = a.currentTime;
    var osc = a.createOscillator();
    var g = a.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (freq2) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.06, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(a.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  var sfx = {
    coin: function () { tone(1180, 1760, 0.09, 'triangle', 0.05); },
    jump: function () { tone(330, 620, 0.14, 'sine', 0.05); },
    slide: function () { tone(240, 120, 0.16, 'sawtooth', 0.035); },
    lane: function () { tone(520, 660, 0.05, 'sine', 0.025); },
    land: function () { tone(150, 90, 0.10, 'sine', 0.05); },
    power: function () { tone(660, 1320, 0.20, 'triangle', 0.06); },
    board: function () { tone(300, 900, 0.22, 'square', 0.05); },
    crash: function () { tone(180, 48, 0.45, 'sawtooth', 0.09); }
  };

  function buzz(ms) {
    if (navigator.vibrate && soundOn) { try { navigator.vibrate(ms); } catch (e) {} }
  }

  var ptr = { x: 0, y: 0, active: false, id: null };

  function act(kind) {
    if (state !== 'run') return;
    if (kind === 'left') moveLane(-1);
    else if (kind === 'right') moveLane(1);
    else if (kind === 'up') jump();
    else if (kind === 'down') slide();
  }

  function moveLane(dir) {
    var next = targetLane + dir;
    if (next < 0) next = 0;
    if (next > 2) next = 2;
    if (next === targetLane) return;
    targetLane = next;
    lean = dir * 1;
    sfx.lane();
  }

  function jump() {
    if (!grounded) return;
    sliding = false;
    slideT = 0;
    rollT = 0;
    vy = JUMP_V * (sneakT > 0 ? 1.42 : 1);
    grounded = false;
    playerY += 0.001;
    sfx.jump();
  }

  function slide() {
    if (grounded) {
      sliding = true;
      slideT = SLIDE_TIME;
      sfx.slide();
    } else {
      vy = Math.min(vy, -17);
      sliding = true;
      slideT = SLIDE_TIME * 0.8;
      sfx.slide();
    }
  }

  function onPointerDown(e) {
    if (state !== 'run') return;
    ptr.active = true;
    ptr.id = e.pointerId;
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) {} }
  }

  function onPointerMove(e) {
    if (!ptr.active || e.pointerId !== ptr.id) return;
    var dx = e.clientX - ptr.x;
    var dy = e.clientY - ptr.y;
    var ax = Math.abs(dx), ay = Math.abs(dy);
    if (Math.max(ax, ay) < 22) return;
    if (ax > ay) act(dx > 0 ? 'right' : 'left');
    else act(dy > 0 ? 'down' : 'up');
    ptr.x = e.clientX;
    ptr.y = e.clientY;
  }

  function onPointerUp(e) {
    if (e.pointerId !== ptr.id) return;
    ptr.active = false;
    ptr.id = null;
  }

  canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
  canvas.addEventListener('pointermove', onPointerMove, { passive: true });
  canvas.addEventListener('pointerup', onPointerUp, { passive: true });
  canvas.addEventListener('pointercancel', onPointerUp, { passive: true });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  canvas.addEventListener('touchstart', function (e) { if (state === 'run') e.preventDefault(); }, { passive: false });

  window.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { act('left'); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') { act('right'); e.preventDefault(); }
    else if (k === 'ArrowUp' || k === 'w' || k === 'W') { act('up'); e.preventDefault(); }
    else if (k === 'ArrowDown' || k === 's' || k === 'S') { act('down'); e.preventDefault(); }
    else if (k === ' ' || k === 'Enter') {
      if (state === 'title' || state === 'over') { start(); e.preventDefault(); }
      else if (state === 'run') { act('up'); e.preventDefault(); }
    } else if (k === 'p' || k === 'P' || k === 'Escape') {
      if (state === 'run') pauseGame();
      else if (state === 'pause') resumeGame();
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && state === 'run') pauseGame();
  });
  window.addEventListener('blur', function () { if (state === 'run') pauseGame(); });

  function show(el, on) { if (el) el.classList.toggle('hidden', !on); }

  function start() {
    state = 'run';
    speed = SPEED_MIN; distance = 0; score = 0; coinCount = 0; elapsed = 0;
    playerX = 0; targetLane = 1; playerY = 0; vy = 0; grounded = true;
    sliding = false; slideT = 0; lean = 0; runPhase = 0;
    landT = 0; rollT = 0; invuln = 0; camY = CAM_Y0; riding = null;
    magnetT = 0; sneakT = 0; boardOn = 0;
    obs.length = 0; coins.length = 0; pups.length = 0; parts.length = 0;
    nextSpawn = 6; shake = 0; crashT = 0; dieTimer = 0; flash = 0; camX = 0;
    lastScore = -1; lastCoins = -1;
    syncHud(true);
    renderPowers();
    show(ui.title, false); show(ui.over, false); show(ui.pause, false); show(ui.hud, true);
    ensureAudio();
  }

  function toTitle() {
    state = 'title';
    obs.length = 0; coins.length = 0; pups.length = 0; parts.length = 0;
    playerX = 0; targetLane = 1; playerY = 0; vy = 0; grounded = true; sliding = false;
    camY = CAM_Y0; riding = null;
    speed = 7; distance = 0; camX = 0; shake = 0; flash = 0; crashT = 0;
    magnetT = 0; sneakT = 0; boardOn = 0;
    ui.bestTitle.textContent = String(best);
    renderPowers();
    show(ui.hud, false); show(ui.over, false); show(ui.pause, false); show(ui.title, true);
  }

  function pauseGame() { if (state !== 'run') return; state = 'pause'; show(ui.pause, true); }
  function resumeGame() { if (state !== 'pause') return; state = 'run'; show(ui.pause, false); }

  var wasRecord = false;

  function crash(obstacle) {
    if (state !== 'run') return;
    if (invuln > 0) return;
    if (boardOn > 0) {
      boardOn = 0;
      invuln = 1.2;
      vy = 8.5;
      grounded = false;
      playerY = Math.max(playerY, 0.5);
      if (obstacle) obstacle.dead = true;
      sfx.board();
      buzz(25);
      shake = 8;
      for (var k = 0; k < 12; k++) {
        parts.push({
          x: W * 0.5 + (Math.random() - 0.5) * 60, y: H * 0.7 + (Math.random() - 0.5) * 30,
          vx: (Math.random() - 0.5) * 220, vy: -Math.random() * 200,
          life: 0.7, max: 0.7, size: 2 + Math.random() * 3, color: '#7fd0ff'
        });
      }
      renderPowers();
      return;
    }
    state = 'dying';
    crashT = 0; dieTimer = 0; shake = 16; flash = 1;
    sfx.crash();
    buzz(45);
    for (var i = 0; i < 16; i++) {
      parts.push({
        x: W * 0.5 + (Math.random() - 0.5) * W * 0.3,
        y: H * 0.72 + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 260,
        vy: -Math.random() * 260 - 40,
        life: 0.9, max: 0.9, size: 3 + Math.random() * 4,
        color: i % 3 === 0 ? '#f5c451' : (i % 3 === 1 ? '#e0342f' : '#dfe7f3')
      });
    }
    wasRecord = Math.floor(score) > best;
    if (wasRecord) {
      best = Math.floor(score);
      try { localStorage.setItem('joorun.best', String(best)); } catch (e) {}
    }
  }

  function showOver() {
    state = 'over';
    ui.overScore.textContent = String(Math.floor(score));
    ui.overCoins.textContent = String(coinCount);
    ui.overBest.textContent = String(best);
    ui.record.classList.toggle('hidden', !wasRecord);
    show(ui.hud, false);
    show(ui.over, true);
  }

  var PUP_LABEL = { magnet: 'مغناطيس', sneakers: 'جزمة', board: 'هوفر' };
  var PUP_ICON = {
    magnet: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M5.5 3.5h4v9a2.5 2.5 0 0 0 5 0v-9h4v9a6.5 6.5 0 0 1-13 0z" fill="#ff5d6c"/><rect x="5.5" y="2.4" width="4" height="3.4" rx="0.6" fill="#e8f1ff"/><rect x="14.5" y="2.4" width="4" height="3.4" rx="0.6" fill="#e8f1ff"/></svg>',
    sneakers: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M2.6 14.4c1.6-3.6 3.4-6 5.4-6.4l1.6 3.1 3.2-1.6 4.2 3.4 4.2.9a1.8 1.8 0 0 1 1.4 1.8v1.2H4.2a1.9 1.9 0 0 1-1.6-2.4z" fill="#eef6ff"/><path d="M3.4 17.4h17.2v1.6a1.6 1.6 0 0 1-1.6 1.6H5a1.6 1.6 0 0 1-1.6-1.6z" fill="#7fd0ff"/></svg>',
    board: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="1.6" y="9.4" width="20.8" height="5.4" rx="2.7" fill="#f5c451"/><rect x="4.4" y="10.9" width="15.2" height="1.5" rx="0.75" fill="#fff6dd" opacity="0.85"/><ellipse cx="12" cy="17.6" rx="7.4" ry="1.7" fill="#7fd0ff" opacity="0.45"/></svg>'
  };

  function addPower(type) {
    if (type === 'magnet') magnetT = PUP_TIME.magnet;
    else if (type === 'sneakers') sneakT = PUP_TIME.sneakers;
    else boardOn = 1;
    sfx.power();
    buzz(15);
    renderPowers();
  }

  var powerSig = '';
  function renderPowers() {
    if (!ui.powers) return;
    var types = [];
    if (magnetT > 0) types.push('magnet');
    if (sneakT > 0) types.push('sneakers');
    if (boardOn > 0) types.push('board');
    var sig = types.join(',');
    if (sig !== powerSig) {
      powerSig = sig;
      var html = '';
      for (var i = 0; i < types.length; i++) {
        html += '<div class="pchip" data-t="' + types[i] + '"><span class="pico">' +
          PUP_ICON[types[i]] + '</span><span class="plbl">' + PUP_LABEL[types[i]] +
          '</span><span class="ptime"></span>' +
          '<span class="pbar"><i style="width:100%"></i></span></div>';
      }
      ui.powers.innerHTML = html;
    }
    var kids = ui.powers.children;
    for (var k = 0; k < kids.length; k++) {
      var t = kids[k].getAttribute('data-t'), frac = 1, txt = '';
      if (t === 'magnet') { frac = magnetT / PUP_TIME.magnet; txt = String(Math.ceil(magnetT)); }
      else if (t === 'sneakers') { frac = sneakT / PUP_TIME.sneakers; txt = String(Math.ceil(sneakT)); }
      else { frac = 1; txt = 'جاهز'; }
      var pt = kids[k].querySelector('.ptime');
      if (pt && pt.textContent !== txt) pt.textContent = txt;
      var bar = kids[k].querySelector('.pbar i');
      if (bar) bar.style.width = (Math.max(0, Math.min(1, frac)) * 100).toFixed(0) + '%';
    }
  }

  function addBarrier(lane, z) { obs.push({ kind: 'barrier', lane: lane, x: LANES[lane], z: z, len: 0.62 }); }
  function addGantry(lane, z) { obs.push({ kind: 'gantry', lane: lane, x: LANES[lane], z: z, len: 0.62 }); }
  function addTrain(lane, z, len, col) {
    obs.push({ kind: 'train', lane: lane, x: LANES[lane], z: z, len: len, top: TRAIN_TOP, col: col || 0, dead: false });
  }
  function addRamp(lane, z, h, v) {
    obs.push({ kind: 'ramp', lane: lane, x: LANES[lane], z: z, len: 2.6, h: h, v: v, dead: false });
  }
  function addCoin(lane, z, y) {
    coins.push({ kind: 'coin', lane: lane, x: LANES[lane], y: y, z: z, phase: Math.random() * 6.28, dead: false });
  }
  function addPup(type, lane, z) {
    pups.push({ kind: 'pup', type: type, lane: lane, x: LANES[lane], y: 1.05, z: z, dead: false });
  }

  function coinRun(lane, z, n, y, step) {
    for (var i = 0; i < n; i++) addCoin(lane, z + i * (step || 1.7), y || 0.95);
  }

  function pickLanes(n) {
    var pool = [0, 1, 2];
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, n);
  }

  function randLaneExcept(taken) {
    var pool = [0, 1, 2].filter(function (l) { return taken.indexOf(l) === -1; });
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function spawnPattern() {
    var diff = Math.min(1, distance / 900);
    var z = SPAWN_Z;
    var r = Math.random();
    var free, len, extra = 0;

    if (diff < 0.05) {
      free = pickLanes(1);
      if (r < 0.5) addBarrier(free[0], z);
      else coinRun(free[0], z, 5, 0.95);
      return 0;
    }

    if (r < 0.26) {
      free = pickLanes(1);
      len = 9 + Math.floor(Math.random() * 3) * 4;
      if (Math.random() < 0.45) {
        addRamp(free[0], z, TRAIN_TOP, 11.8);
        addTrain(free[0], z + len / 2 + 4.2, len, Math.floor(Math.random() * 3));
        for (var i = 0; i < 4; i++) addCoin(free[0], z + len / 2 + 4.2 + i * 2.2, TRAIN_TOP + 0.95);
      } else {
        addTrain(free[0], z + len / 2, len, Math.floor(Math.random() * 3));
        if (Math.random() < 0.5) coinRun(randLaneExcept([free[0]]), z, 5, 0.95);
      }
      extra = len + 8;
    } else if (r < 0.40 && diff > 0.2) {
      free = pickLanes(2);
      len = 8 + Math.floor(Math.random() * 3) * 3;
      addTrain(free[0], z + len / 2, len, Math.floor(Math.random() * 3));
      addTrain(free[1], z + len / 2, len, Math.floor(Math.random() * 3));
      coinRun(randLaneExcept(free), z, 6, 0.95);
      extra = len + 8;
    } else if (r < 0.54) {
      free = pickLanes(1);
      len = 8;
      addRamp(free[0], z, 2.0, 12.6);
      addTrain(free[0], z + len / 2 + 6, len, Math.floor(Math.random() * 3));
      for (var c = 0; c < 5; c++) addCoin(free[0], z + 6 + c * 2.0, 2.35);
      extra = len + 12;
    } else if (r < 0.66) {
      free = pickLanes(1);
      addBarrier(free[0], z);
      if (Math.random() < 0.55) coinRun(free[0], z, 4, 1.55, 1.5);
      else coinRun(randLaneExcept([free[0]]), z + 3, 4, 0.95);
    } else if (r < 0.78) {
      free = pickLanes(1);
      addGantry(free[0], z);
      coinRun(randLaneExcept([free[0]]), z + 2.5, 4, 0.95);
    } else if (r < 0.90) {
      free = pickLanes(1);
      var types = ['magnet', 'sneakers', 'board'];
      addPup(types[Math.floor(Math.random() * 3)], free[0], z);
      if (Math.random() < 0.6) {
        var bl = randLaneExcept([free[0]]);
        addBarrier(bl, z + 9);
        addGantry(randLaneExcept([bl]), z + 17);
        extra = 9;
      }
      coinRun(free[0], z + 3, 4, 0.95);
    } else {
      var a = pickLanes(1)[0];
      var b = randLaneExcept([a]);
      addBarrier(a, z);
      addGantry(b, z + 10);
      coinRun(a, z + 4.5, 3, 0.95);
      extra = 4;
    }
    return extra;
  }

  function supportAt(x, z) {
    var bestH = 0;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      if (o.kind !== 'train' || o.dead) continue;
      if (z > o.z - o.len * 0.5 - 0.25 && z < o.z + o.len * 0.5 + 0.25) {
        if (Math.abs(o.x - x) < 0.95 && o.top > bestH) bestH = o.top;
      }
    }
    return bestH;
  }

  function update(dt) {
    if (flash > 0) flash = Math.max(0, flash - dt * 2.2);

    if (state === 'title') {
      elapsed += dt;
      distance += speed * dt;
      runPhase += dt * 8.4;
      playerX = 0;
      camX = Math.sin(elapsed * 0.45) * 0.16;
      camY += (CAM_Y0 - camY) * Math.min(1, dt * 4);
      updateParts(dt);
      return;
    }
    if (state === 'pause') return;

    if (state === 'dying') {
      crashT += dt;
      dieTimer += dt;
      shake *= Math.pow(0.015, dt);
      speed = Math.max(0, speed - 70 * dt);
      distance += speed * dt;
      camY += (CAM_Y0 - camY) * Math.min(1, dt * 3);
      updateParts(dt);
      if (dieTimer > 0.9) showOver();
      return;
    }
    if (state === 'over') {
      shake *= Math.pow(0.02, dt);
      updateParts(dt);
      return;
    }

    elapsed += dt;
    speed = Math.min(SPEED_MAX, SPEED_MIN + 27 * (1 - Math.exp(-elapsed / 55)) + elapsed * 0.035);
    var dz = speed * dt;
    distance += dz;
    score += dz;
    runPhase += dt * (7.2 + speed * 0.24);

    if (magnetT > 0) magnetT = Math.max(0, magnetT - dt);
    if (sneakT > 0) sneakT = Math.max(0, sneakT - dt);
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (landT > 0) landT = Math.max(0, landT - dt);
    if (rollT > 0) rollT = Math.max(0, rollT - dt);

    var tx = LANES[targetLane];
    var k = 1 - Math.exp(-dt * 17);
    playerX += (tx - playerX) * k;
    if (Math.abs(tx - playerX) < 0.004) playerX = tx;
    lean += ((tx - playerX) * 2.4 - lean) * (1 - Math.exp(-dt * 11));

    var groundH = supportAt(playerX, PLAYER_Z);
    riding = groundH > 0.5 ? groundH : null;

    if (!grounded) {
      vy += GRAVITY * dt;
      playerY += vy * dt;
      if (playerY <= groundH) {
        if (vy < -9) { landT = 0.16; sfx.land(); if (vy < -14) rollT = 0.34; }
        playerY = groundH;
        vy = 0;
        grounded = true;
      }
    } else if (playerY > groundH + 0.06) {
      grounded = false;
      vy = 0;
    } else {
      playerY = groundH;
    }
    if (sliding) {
      slideT -= dt;
      if (slideT <= 0) sliding = false;
    }

    var onRoof = playerY > 0.45;
    var camXTarget = onRoof ? (playerX * 0.34 + (playerX >= 0 ? 0.45 : -0.45))
                            : (playerX * 0.55);
    camX += (camXTarget - camX) * (onRoof ? Math.min(1, dt * 5) : 1);
    var camYTarget = onRoof ? (playerY + 2.0) : (CAM_Y0 + playerY * 0.62);
    camY += (camYTarget - camY) * Math.min(1, dt * (onRoof ? 5 : 7));

    var i, o;
    for (i = 0; i < obs.length; i++) {
      o = obs[i];
      var slow = (o.kind === 'train' && Math.abs(o.top - playerY) < 0.3 && Math.abs(o.x - playerX) < 0.95) ? 0.34 : 1;
      o.z -= dz * slow;
    }
    for (i = 0; i < coins.length; i++) coins[i].z -= dz;
    for (i = 0; i < pups.length; i++) pups[i].z -= dz;

    var diff = Math.min(1, distance / 900);
    if (distance >= nextSpawn) {
      var extra = spawnPattern();
      nextSpawn = distance + Math.max(speed * (1.62 - 0.52 * diff), extra + 10);
    }

    collide();
    if (state === 'run') cull();
    updateParts(dt);
    syncHud(false);
    if (magnetT > 0 || sneakT > 0 || boardOn > 0) renderPowers();
  }

  function updateParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function collide() {
    var ph = sliding ? SLIDE_H : PLAYER_H;
    var px = playerX;
    var i, o, c;
    for (i = 0; i < obs.length; i++) {
      o = obs[i];
      if (o.dead) continue;
      var half = o.len * 0.5;
      var pad = o.kind === 'ramp' ? 1.3 : 0.4;
      if (PLAYER_Z < o.z - half - pad || PLAYER_Z > o.z + half + pad) continue;
      if (Math.abs(o.x - px) > 0.9) continue;

      if (o.kind === 'barrier') {
        if (playerY < 0.76) { crash(o); if (state !== 'run') return; }
      } else if (o.kind === 'gantry') {
        if (playerY + ph > 1.14) { crash(o); if (state !== 'run') return; }
      } else if (o.kind === 'train') {
        if (playerY < o.top - 0.45) { crash(o); if (state !== 'run') return; }
      } else if (o.kind === 'ramp') {
        if (grounded && playerY < 0.2) {
          vy = o.v;
          grounded = false;
          playerY = Math.max(playerY, 0.08);
          o.dead = true;
          sfx.jump();
          buzz(12);
        }
      }
    }

    for (i = 0; i < coins.length; i++) {
      c = coins[i];
      if (c.dead) continue;
      var pull = magnetT > 0 && Math.abs(c.z - PLAYER_Z) < 6.5;
      if (pull) {
        c.x += (px - c.x) * 0.14;
        c.y += (playerY + 0.9 - c.y) * 0.12;
      }
      if (Math.abs(c.z - PLAYER_Z) > (pull ? 1.3 : 0.92)) continue;
      if (Math.abs(c.x - px) > (pull ? 1.15 : 0.88)) continue;
      var cy = playerY + ph * 0.5;
      if (Math.abs(c.y - cy) > (pull ? 1.7 : 1.3)) continue;
      c.dead = true;
      coinCount++;
      score += 10;
      sfx.coin();
      buzz(8);
      spawnCoinBurst(c);
      popCoinHud();
    }

    for (i = 0; i < pups.length; i++) {
      var p = pups[i];
      if (p.dead) continue;
      if (Math.abs(p.z - PLAYER_Z) > 1.0) continue;
      if (Math.abs(p.x - px) > 0.95) continue;
      if (Math.abs(p.y - (playerY + 0.9)) > 1.5) continue;
      p.dead = true;
      addPower(p.type);
      spawnPupBurst(p);
    }
  }

  function cull() {
    var i, w = 0;
    for (i = 0; i < obs.length; i++) if (obs[i].z > -16 && !obs[i].dead) obs[w++] = obs[i];
    obs.length = w;
    w = 0;
    for (i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (!c.dead && c.z > -8) coins[w++] = c;
    }
    coins.length = w;
    w = 0;
    for (i = 0; i < pups.length; i++) {
      var p = pups[i];
      if (!p.dead && p.z > -8) pups[w++] = p;
    }
    pups.length = w;
  }

  function spawnCoinBurst(c) {
    var p = project(c.x, c.y, c.z);
    for (var i = 0; i < 5; i++) {
      parts.push({
        x: p.x, y: p.y,
        vx: (Math.random() - 0.5) * 190,
        vy: -Math.random() * 190 - 20,
        life: 0.42, max: 0.42, size: 2 + Math.random() * 2.6, color: '#f5c451'
      });
    }
  }

  function spawnPupBurst(pu) {
    var p = project(pu.x, pu.y, pu.z);
    for (var i = 0; i < 10; i++) {
      parts.push({
        x: p.x, y: p.y,
        vx: (Math.random() - 0.5) * 260,
        vy: -Math.random() * 240 - 30,
        life: 0.6, max: 0.6, size: 2.5 + Math.random() * 3, color: i % 2 ? '#7fd0ff' : '#f5c451'
      });
    }
  }

  function syncHud(force) {
    var sc = Math.floor(score);
    if (force || sc !== lastScore) { ui.score.textContent = String(sc); lastScore = sc; }
    if (force || coinCount !== lastCoins) { ui.coins.textContent = String(coinCount); lastCoins = coinCount; }
  }

  function popCoinHud() {
    ui.coinBox.classList.remove('pop');
    void ui.coinBox.offsetWidth;
    ui.coinBox.classList.add('pop');
  }

  var stars = [];

  function buildStars() {
    stars.length = 0;
    var seed = { s: 99117 };
    for (var i = 0; i < 70; i++) {
      stars.push({
        x: rnd(seed) * W,
        y: rnd(seed) * horizonY * 0.9,
        r: 0.4 + rnd(seed) * 1.15,
        a: 0.18 + rnd(seed) * 0.6
      });
    }
  }

  function drawSky() {
    var sky = ctx.createLinearGradient(0, 0, 0, horizonY + 4);
    sky.addColorStop(0, '#04070f');
    sky.addColorStop(0.5, '#080f1d');
    sky.addColorStop(1, '#122036');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizonY + 4);

    var i;
    for (i = 0; i < stars.length; i++) {
      var st = stars[i];
      ctx.fillStyle = 'rgba(226,238,255,' + st.a.toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, 6.2832);
      ctx.fill();
    }

    var px = -camX * 8;
    ctx.drawImage(skyFar, px, 0, W, horizonY);
    ctx.drawImage(skyFar, px + W, 0, W, horizonY);
    ctx.drawImage(skyFar, px - W, 0, W, horizonY);
    px = -camX * 20 - (distance * 0.4) % W;
    ctx.drawImage(skyNear, px, 0, W, horizonY);
    ctx.drawImage(skyNear, px + W, 0, W, horizonY);
    ctx.drawImage(skyNear, px - W, 0, W, horizonY);

    var glow = ctx.createRadialGradient(W * 0.5, horizonY, 0, W * 0.5, horizonY, W * 0.9);
    glow.addColorStop(0, 'rgba(245,196,81,0.20)');
    glow.addColorStop(0.4, 'rgba(245,196,81,0.06)');
    glow.addColorStop(1, 'rgba(245,196,81,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, horizonY + 4);
  }

  function tunnelOn(d) {
    var m = d % 1100;
    return m > 430 && m < 640;
  }

  function drawGround() {
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY - 1, W, H - horizonY + 1);

    var zn = 1.15, zf = 108;
    var nl = project(-TRACK_HALF, 0, zn), nr = project(TRACK_HALF, 0, zn);
    var fl = project(-TRACK_HALF, 0, zf), fr = project(TRACK_HALF, 0, zf);
    ctx.beginPath();
    ctx.moveTo(nl.x, nl.y); ctx.lineTo(nr.x, nr.y);
    ctx.lineTo(fr.x, fr.y); ctx.lineTo(fl.x, fl.y);
    ctx.closePath();
    ctx.fillStyle = trackGrad;
    ctx.fill();

    var phase = distance % TIE;
    var i, z0, z1, a, b, c, d;
    for (i = 0; i < 108; i++) {
      z0 = zn + i * TIE - phase;
      if (z0 < 1.25) continue;
      z1 = z0 + 0.45;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.05 * Math.min(1, (z0 - 1.0) / 2.2)).toFixed(3) + ')';
      a = project(-TRACK_HALF, 0, z0); b = project(TRACK_HALF, 0, z0);
      c = project(TRACK_HALF, 0, z1); d = project(-TRACK_HALF, 0, z1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fill();
    }

    var dl = distance % 2.9;
    ctx.fillStyle = 'rgba(245,196,81,0.34)';
    for (var side = -1; side <= 1; side += 2) {
      var dx = side * 0.86;
      for (i = 0; i < 34; i++) {
        z0 = zn + i * 2.9 - dl;
        if (z0 < 1.2) continue;
        z1 = z0 + 1.45;
        var p1 = project(dx - 0.05, 0, z0), p2 = project(dx + 0.05, 0, z0);
        var p3 = project(dx + 0.05, 0, z1), p4 = project(dx - 0.05, 0, z1);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
        ctx.closePath(); ctx.fill();
      }
    }

    var wallH = 1.0;
    var zSamples = [1.2, 1.55, 2.0, 2.8, 3.8, 5.2, 7.2, 10, 14, 20, 30, 48, 72, 108];
    for (var sgn = -1; sgn <= 1; sgn += 2) {
      var wx = sgn * TRACK_HALF;
      var k, pz, pb, pt;
      ctx.beginPath();
      for (k = 0; k < zSamples.length; k++) {
        pz = project(wx, wallH, zSamples[k]);
        if (k === 0) ctx.moveTo(pz.x, pz.y); else ctx.lineTo(pz.x, pz.y);
      }
      for (k = zSamples.length - 1; k >= 0; k--) {
        pb = project(wx, 0, zSamples[k]);
        ctx.lineTo(pb.x, pb.y);
      }
      ctx.closePath();
      ctx.fillStyle = '#0c1727';
      ctx.fill();
      ctx.beginPath();
      for (k = 0; k < zSamples.length; k++) {
        pt = project(wx, wallH, zSamples[k]);
        if (k === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = 'rgba(245,196,81,0.5)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    var pp = distance % 3.6;
    for (i = 0; i < 26; i++) {
      z0 = zn + 1.4 + i * 3.6 - pp;
      if (z0 < 2.2) continue;
      for (var sg = -1; sg <= 1; sg += 2) {
        var px2 = sg * TRACK_HALF;
        var q1 = project(px2, 0, z0), q2 = project(px2, 1.28, z0);
        var q3 = project(px2 + sg * 0.14, 1.28, z0), q4 = project(px2 + sg * 0.14, 0, z0);
        ctx.beginPath();
        ctx.moveTo(q1.x, q1.y); ctx.lineTo(q2.x, q2.y);
        ctx.lineTo(q3.x, q3.y); ctx.lineTo(q4.x, q4.y);
        ctx.closePath();
        ctx.fillStyle = '#16233c';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(q2.x, q2.y, Math.max(1, 0.06 * q2.s), 0, 6.2832);
        ctx.fillStyle = 'rgba(245,196,81,0.75)';
        ctx.fill();
      }
    }
  }

  var PLAYER = { kind: 'player', z: PLAYER_Z };
  var list = [];

  function drawWorld() {
    list.length = 0;
    var i;
    if (tunnelOn(distance)) {
      var ph = distance % 9;
      for (i = 0; i < 16; i++) {
        var az = 3.2 + i * 9 - ph;
        if (az > 3 && az < 105) list.push({ kind: 'arch', z: az });
      }
    }
    for (i = 0; i < obs.length; i++) if (obs[i].z < 108 && obs[i].z > -6) list.push(obs[i]);
    for (i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (!c.dead && c.z < 108 && c.z > -2) list.push(c);
    }
    for (i = 0; i < pups.length; i++) {
      var p = pups[i];
      if (!p.dead && p.z < 108 && p.z > -2) list.push(p);
    }
    var playerLast = playerY > 0.45;
    if (!playerLast) list.push(PLAYER);
    list.sort(function (a, b) { return b.z - a.z; });
    for (i = 0; i < list.length; i++) {
      var it = list[i];
      if (it === PLAYER) drawRunner();
      else if (it.kind === 'coin') drawCoin(it);
      else if (it.kind === 'pup') drawPup(it);
      else if (it.kind === 'arch') drawArch(it.z);
      else drawObstacle(it);
    }
    if (playerLast) drawRunner();
    drawParts();
  }

  function face(pts, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }

  function qp(q, u, v) {
    var ax = q[0].x + (q[1].x - q[0].x) * u;
    var ay = q[0].y + (q[1].y - q[0].y) * u;
    var bx = q[3].x + (q[2].x - q[3].x) * u;
    var by = q[3].y + (q[2].y - q[3].y) * u;
    return { x: ax + (bx - ax) * v, y: ay + (by - ay) * v };
  }

  function sub(q, u0, v0, u1, v1) {
    return [qp(q, u0, v0), qp(q, u1, v0), qp(q, u1, v1), qp(q, u0, v1)];
  }

  function drawBox(x, y0, y1, hw, zN, zF, col) {
    var nl = project(x - hw, y0, zN), nr = project(x + hw, y0, zN);
    var nlt = project(x - hw, y1, zN), nrt = project(x + hw, y1, zN);
    var fl = project(x - hw, y0, zF), fr = project(x + hw, y0, zF);
    var flt = project(x - hw, y1, zF), frt = project(x + hw, y1, zF);

    var sideQuad = null, sideIsLeft = false;
    if (camX < x - hw) { sideQuad = [nl, nlt, flt, fl]; sideIsLeft = true; }
    else if (camX > x + hw) { sideQuad = [nr, nrt, frt, fr]; }

    if (sideQuad) face(sideQuad, col.side);
    if (camY > y1) face([nlt, nrt, frt, flt], col.top);
    var near = [nl, nr, nrt, nlt];
    face(near, col.front);
    return { near: near, top: [nlt, nrt, frt, flt], side: sideQuad, sideIsLeft: sideIsLeft };
  }

  function drawObstacle(o) {
    if (o.kind === 'train') {
      if (o.z + o.len * 0.5 < PLAYER_Z - 0.6) return;
    } else if (o.z - o.len * 0.5 < 0.9) return;
    var a = fadeAlpha(o.z);
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    if (o.kind === 'barrier') drawBarrier(o);
    else if (o.kind === 'gantry') drawGantry(o);
    else if (o.kind === 'train') drawTrain(o);
    else drawRamp(o);
    ctx.globalAlpha = 1;
  }

  function hazardFill(q) {
    if (!hazard) return;
    var minX = q[0].x, maxX = q[0].x, minY = q[0].y, maxY = q[0].y, i;
    for (i = 1; i < q.length; i++) {
      minX = Math.min(minX, q[i].x); maxX = Math.max(maxX, q[i].x);
      minY = Math.min(minY, q[i].y); maxY = Math.max(maxY, q[i].y);
    }
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(q[0].x, q[0].y);
    for (i = 1; i < q.length; i++) ctx.lineTo(q[i].x, q[i].y);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = hazard;
    ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    ctx.restore();
  }

  function drawBarrier(o) {
    var zN = o.z - o.len * 0.5, zF = o.z + o.len * 0.5;
    var f = drawBox(o.x, 0, 0.92, 0.87, zN, zF, { front: '#1d2739', top: '#2c3c58', side: '#141c2b' });
    hazardFill(f.near);
    ctx.beginPath();
    ctx.moveTo(f.top[0].x, f.top[0].y);
    ctx.lineTo(f.top[1].x, f.top[1].y);
    ctx.strokeStyle = 'rgba(245,196,81,0.9)';
    ctx.lineWidth = Math.max(1, 0.03 * f.near[0].s);
    ctx.stroke();
  }

  function drawGantry(o) {
    var zN = o.z - o.len * 0.5, zF = o.z + o.len * 0.5;
    var postCol = { front: '#1b2436', top: '#26334a', side: '#121a27' };
    drawBox(o.x - 1.04, 0, 2.0, 0.09, zN, zF, postCol);
    drawBox(o.x + 1.04, 0, 2.0, 0.09, zN, zF, postCol);
    var f = drawBox(o.x, 1.14, 1.74, 1.08, zN, zF, { front: '#1b2436', top: '#2c3c58', side: '#121a27' });
    hazardFill(f.near);
    var g1 = qp(f.near, 0.1, 0), g2 = qp(f.near, 0.9, 0);
    ctx.beginPath();
    ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y);
    ctx.strokeStyle = 'rgba(224,52,47,0.85)';
    ctx.lineWidth = Math.max(1, 0.035 * f.near[0].s);
    ctx.stroke();
    var lamp = project(o.x, 1.8, zN);
    var lr = Math.max(1.4, 0.07 * lamp.s);
    var g = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, lr * 3.4);
    g.addColorStop(0, 'rgba(245,196,81,0.85)');
    g.addColorStop(1, 'rgba(245,196,81,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, lr * 3.4, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(lamp.x, lamp.y, lr, 0, 6.2832); ctx.fill();
  }

  var TRAIN_PAL = [
    { front: '#c9202c', side: '#a81a24', roof: '#8e9aac', stripe: '#f2f4f8' },
    { front: '#2453b8', side: '#1c3f92', roof: '#8a96a8', stripe: '#f2f4f8' },
    { front: '#1f8f86', side: '#17706a', roof: '#87939f', stripe: '#f2f4f8' }
  ];

  function drawTrain(o) {
    var zN = Math.max(o.z - o.len * 0.5, 1.2), zF = o.z + o.len * 0.5;
    var hw = 0.84, y1 = o.top;
    var pal = TRAIN_PAL[o.col % 3];

    var s1 = project(o.x - hw - 0.2, 0, zN), s2 = project(o.x + hw + 0.2, 0, zN);
    var s3 = project(o.x + hw + 0.2, 0, zF), s4 = project(o.x - hw - 0.2, 0, zF);
    face([s1, s2, s3, s4], 'rgba(0,0,0,0.42)');

    var f = drawBox(o.x, 0, y1, hw, zN, zF, { front: pal.front, top: pal.roof, side: pal.side });

    face(f.top, pal.roof);
    face(sub(f.top, 0.0, 0.0, 0.13, 1.0), 'rgba(26,36,52,0.40)');
    face(sub(f.top, 0.87, 0.0, 1.0, 1.0), 'rgba(26,36,52,0.40)');
    face(sub(f.top, 0.255, 0.0, 0.285, 1.0), 'rgba(44,56,76,0.70)');
    face(sub(f.top, 0.715, 0.0, 0.745, 1.0), 'rgba(44,56,76,0.70)');
    face(sub(f.top, 0.475, 0.0, 0.525, 1.0), 'rgba(168,180,198,0.32)');
    face(sub(f.top, 0.0, 0.0, 0.05, 1.0), 'rgba(206,216,232,0.60)');
    face(sub(f.top, 0.95, 0.0, 1.0, 1.0), 'rgba(206,216,232,0.60)');
    face(sub(f.top, 0.05, 0.0, 0.075, 1.0), 'rgba(22,30,44,0.55)');
    face(sub(f.top, 0.925, 0.0, 0.95, 1.0), 'rgba(22,30,44,0.55)');
    var cars2 = Math.max(2, Math.round(o.len / 4.2));
    for (var ci = 1; ci < cars2; ci++) {
      var vv = ci / cars2;
      face(sub(f.top, 0.0, vv - 0.016, 1.0, vv + 0.016), 'rgba(34,46,64,0.90)');
      face(sub(f.top, 0.0, vv - 0.032, 1.0, vv - 0.016), 'rgba(198,208,224,0.26)');
      face(sub(f.top, 0.0, vv + 0.016, 1.0, vv + 0.030), 'rgba(214,224,240,0.16)');
    }
    face(sub(f.top, 0.07, 0.028, 0.93, 0.046), 'rgba(245,196,81,0.50)');
    face(sub(f.top, 0.07, 0.954, 0.93, 0.972), 'rgba(245,196,81,0.50)');
    var vents = Math.max(1, Math.round(o.len / 8));
    for (var vi = 0; vi < vents; vi++) {
      var vc = 0.20 + (vi + 0.5) * (0.60 / vents);
      face(sub(f.top, 0.33, vc - 0.040, 0.67, vc + 0.040), 'rgba(44,58,80,0.92)');
      face(sub(f.top, 0.33, vc + 0.026, 0.67, vc + 0.040), 'rgba(186,198,216,0.45)');
      face(sub(f.top, 0.33, vc - 0.040, 0.67, vc - 0.030), 'rgba(16,24,36,0.55)');
    }

    var shA = project(o.x - hw, y1, zN), shB = project(o.x - hw, y1, zF);
    var shC = project(o.x - hw - 0.18, y1 - 0.17, zF), shD = project(o.x - hw - 0.18, y1 - 0.17, zN);
    face([shA, shB, shC, shD], '#66738a');
    var shE = project(o.x + hw, y1, zN), shF = project(o.x + hw, y1, zF);
    var shG = project(o.x + hw + 0.18, y1 - 0.17, zF), shH = project(o.x + hw + 0.18, y1 - 0.17, zN);
    face([shE, shF, shG, shH], '#727f97');

    if (f.side) {
      var cars = Math.max(2, Math.round(o.len / 4.2));
      for (var k = 0; k < cars; k++) {
        var v0 = 0.06 + k / cars * 0.88;
        var v1 = v0 + 0.88 / cars * 0.78;
        face(sub(f.side, 0.56, v0, 0.84, v1), 'rgba(14,24,40,0.92)');
      }
      face(sub(f.side, 0.30, 0.02, 0.42, 0.98), pal.stripe);
    }

    face(f.near, pal.side);
    face(sub(f.near, 0.06, 0.06, 0.94, 0.94), pal.side);
    face(sub(f.near, 0.12, 0.60, 0.88, 0.86), 'rgba(9,15,25,0.82)');
    face(sub(f.near, 0.46, 0.04, 0.54, 0.96), 'rgba(0,0,0,0.30)');
    face(sub(f.near, 0.0, 0.0, 1.0, 0.09), 'rgba(0,0,0,0.42)');
    face(sub(f.near, 0.06, 0.30, 0.94, 0.34), pal.stripe);

    var tl1 = qp(f.near, 0.19, 0.20), tl2 = qp(f.near, 0.81, 0.20);
    var rr = Math.max(1.2, 0.035 * f.near[0].s);
    for (var i = 0; i < 2; i++) {
      var tl = i ? tl2 : tl1;
      var g = ctx.createRadialGradient(tl.x, tl.y, 0, tl.x, tl.y, rr * 3.6);
      g.addColorStop(0, 'rgba(255,96,86,0.75)');
      g.addColorStop(1, 'rgba(255,96,86,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(tl.x, tl.y, rr * 3.6, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#ff8d7f';
      ctx.beginPath(); ctx.arc(tl.x, tl.y, rr, 0, 6.2832); ctx.fill();
    }
  }

  function drawRamp(o) {
    var zN = o.z - o.len * 0.5, zF = o.z + o.len * 0.5;
    var hw = 0.82, h = o.h;
    var bl = project(o.x - hw, 0, zN), br = project(o.x + hw, 0, zN);
    var tl = project(o.x - hw, h, zF), tr = project(o.x + hw, h, zF);
    var blf = project(o.x - hw, 0, zF), brf = project(o.x + hw, 0, zF);
    face([bl, br, tr, tl], '#233449');
    face([bl, tl, blf], '#2c4159');
    face([br, tr, brf], '#243548');
    face([blf, brf, tr, tl], '#1a2739');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bl.x, bl.y); ctx.lineTo(br.x, br.y);
    ctx.lineTo(tr.x, tr.y); ctx.lineTo(tl.x, tl.y);
    ctx.closePath();
    ctx.clip();
    for (var i = 0; i < 3; i++) {
      var f0 = 0.15 + i * 0.28;
      var a1 = project(o.x - hw, h * f0, zN + (zF - zN) * f0);
      var a2 = project(o.x + hw, h * (f0 + 0.1), zN + (zF - zN) * (f0 + 0.1));
      var a3 = project(o.x + hw, h * f0, zN + (zF - zN) * f0);
      var a4 = project(o.x - hw, h * (f0 + 0.1), zN + (zF - zN) * (f0 + 0.1));
      face([a1, a3, a2, a4], 'rgba(245,196,81,0.42)');
    }
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y); ctx.lineTo(tr.x, tr.y);
    ctx.strokeStyle = 'rgba(245,196,81,0.95)';
    ctx.lineWidth = Math.max(1.5, 0.05 * tl.s);
    ctx.stroke();
  }

  function drawArch(z) {
    var a = fadeAlpha(z);
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    var hw = TRACK_HALF + 0.5, top = 3.5, beam = 0.45, d = 0.5;
    var zN = z - d, zF = z + d;
    var col = { front: '#1d2d48', top: '#263d5c', side: '#1b2a42' };
    drawBox(-hw, 0, top, 0.28, zN, zF, col);
    drawBox(hw, 0, top, 0.28, zN, zF, col);
    var f = drawBox(0, top, top + beam, hw + 0.28, zN, zF, col);
    ctx.beginPath();
    ctx.moveTo(f.near[0].x, f.near[0].y);
    ctx.lineTo(f.near[1].x, f.near[1].y);
    ctx.strokeStyle = 'rgba(245,196,81,0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    var i2;
    for (i2 = 0; i2 < 2; i2++) {
      var lx = i2 ? hw - 0.35 : -hw + 0.35;
      var g0 = project(lx, top + 0.06, zN), g1 = project(lx, top + 0.34, zN);
      ctx.beginPath();
      ctx.moveTo(g0.x, g0.y); ctx.lineTo(g1.x, g1.y);
      ctx.strokeStyle = 'rgba(245,196,81,0.8)';
      ctx.lineWidth = Math.max(1.4, 0.07 * g0.s);
      ctx.stroke();
    }
    for (i2 = 0; i2 < 2; i2++) {
      var lx2 = i2 ? hw - 0.12 : -hw + 0.12;
      var sp = project(lx2, 2.35, zN);
      var rad = Math.max(1.1, 0.05 * sp.s);
      ctx.beginPath(); ctx.arc(sp.x, sp.y, rad * 2.6, 0, 6.2832);
      ctx.fillStyle = 'rgba(245,196,81,0.16)';
      ctx.fill();
      ctx.beginPath(); ctx.arc(sp.x, sp.y, rad, 0, 6.2832);
      ctx.fillStyle = 'rgba(255,226,150,0.92)';
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function buildCoinSprite() {
    var c = document.createElement('canvas');
    c.width = 96; c.height = 96;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(36, 30, 3, 48, 48, 46);
    grad.addColorStop(0, '#fff6d0');
    grad.addColorStop(0.45, '#f7c94f');
    grad.addColorStop(1, '#d99a1e');
    g.beginPath(); g.arc(48, 48, 44, 0, 6.2832);
    g.fillStyle = grad; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(126,78,10,0.55)'; g.stroke();
    g.beginPath(); g.arc(48, 48, 31, 0, 6.2832);
    g.lineWidth = 3; g.strokeStyle = 'rgba(255,248,220,0.9)'; g.stroke();
    g.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5;
      var r = i % 2 ? 6.5 : 14;
      var x = 48 + Math.cos(ang) * r, y = 48 + Math.sin(ang) * r;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = '#e2a327'; g.fill();
    return c;
  }

  function drawCoin(c) {
    var a = fadeAlpha(c.z);
    if (a <= 0.01) return;
    var p = project(c.x, c.y, c.z);
    var r = 0.36 * p.s;
    if (r < 0.7) return;
    var spin = Math.abs(Math.cos(c.phase + elapsed * 3.4));
    var rx = Math.max(r * 0.18, r * spin);
    ctx.globalAlpha = a;
    ctx.drawImage(coinSprite, p.x - rx, p.y - r, rx * 2, r * 2);
    ctx.globalAlpha = 1;
  }

  function drawPup(pu) {
    var a = fadeAlpha(pu.z);
    if (a <= 0.01) return;
    var p = project(pu.x, pu.y + Math.sin(elapsed * 3 + pu.z) * 0.08, pu.z);
    var r = 0.46 * p.s;
    if (r < 1.2) return;
    ctx.globalAlpha = a;
    var glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.2);
    glow.addColorStop(0, 'rgba(127,208,255,0.5)');
    glow.addColorStop(1, 'rgba(127,208,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.2, 0, 6.2832); ctx.fill();

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 6.2832);
    ctx.fillStyle = 'rgba(8,16,30,0.9)';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.strokeStyle = '#7fd0ff';
    ctx.stroke();

    ctx.save();
    ctx.translate(p.x, p.y);
    var k = r * 0.52;
    if (pu.type === 'magnet') {
      ctx.strokeStyle = '#e0342f';
      ctx.lineWidth = k * 0.42;
      ctx.beginPath();
      ctx.arc(0, k * 0.15, k * 0.62, Math.PI, 0, false);
      ctx.stroke();
      ctx.strokeStyle = '#f2f4f8';
      ctx.beginPath();
      ctx.moveTo(-k * 0.62, k * 0.15); ctx.lineTo(-k * 0.62, k * 0.62);
      ctx.moveTo(k * 0.62, k * 0.15); ctx.lineTo(k * 0.62, k * 0.62);
      ctx.stroke();
    } else if (pu.type === 'sneakers') {
      ctx.fillStyle = '#f2f4f8';
      ctx.beginPath();
      ctx.moveTo(-k * 0.7, k * 0.42);
      ctx.lineTo(k * 0.62, k * 0.42);
      ctx.quadraticCurveTo(k * 0.75, k * 0.42, k * 0.62, k * 0.05);
      ctx.lineTo(k * 0.05, -k * 0.12);
      ctx.lineTo(-k * 0.2, -k * 0.6);
      ctx.lineTo(-k * 0.7, -k * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e0342f';
      ctx.fillRect(-k * 0.7, k * 0.42, k * 1.42, k * 0.16);
    } else {
      ctx.fillStyle = '#7fd0ff';
      ctx.beginPath();
      ctx.ellipse(0, k * 0.1, k * 0.78, k * 0.24, 0, 0, 6.2832);
      ctx.fill();
      ctx.fillStyle = '#f5c451';
      ctx.beginPath();
      ctx.ellipse(0, k * 0.1, k * 0.4, k * 0.12, 0, 0, 6.2832);
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function drawParts() {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawHaze() {
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, horizonY - 2, W, H * 0.2);
  }

  function drawSpeedLines() {
    var t = Math.max(0, (speed - 24) / 22);
    if (t <= 0.01) return;
    var vp = project(0, 0, 900);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, horizonY, W, H - horizonY);
    ctx.clip();
    ctx.strokeStyle = 'rgba(214,230,255,' + (0.11 * t).toFixed(3) + ')';
    ctx.lineWidth = 1.6;
    for (var i = 0; i < 18; i++) {
      var ang = 0.35 + (i / 18) * 2.44;
      var r0 = 0.3 * H + ((elapsed * 320 + i * 57) % 180);
      var r1 = r0 + 100 * t;
      ctx.beginPath();
      ctx.moveTo(vp.x + Math.cos(ang) * r0 * 1.5, vp.y + Math.sin(ang) * r0);
      ctx.lineTo(vp.x + Math.cos(ang) * r1 * 1.5, vp.y + Math.sin(ang) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  function buildVignette() {
    vignette = ctx.createRadialGradient(W * 0.5, H * 0.56, Math.min(W, H) * 0.30,
      W * 0.5, H * 0.56, Math.max(W, H) * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
    bottomFade = ctx.createLinearGradient(0, H * 0.82, 0, H);
    bottomFade.addColorStop(0, 'rgba(4,7,13,0)');
    bottomFade.addColorStop(1, 'rgba(4,7,13,0.55)');
  }

  function drawVignette() {
    if (vignette) {
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.fillStyle = bottomFade;
    ctx.fillRect(0, H * 0.82, W, H * 0.18);
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawSky();
    drawGround();
    drawHaze();
    drawWorld();
    drawSpeedLines();
    drawVignette();
    if (flash > 0.01) {
      ctx.fillStyle = 'rgba(224,52,47,' + (flash * 0.3).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }
  var C = {
    skin: '#f4c9a1', skinD: '#d9a87f',
    cap: '#e0342f', capD: '#a81d19', capW: '#f7f9fc',
    hood: '#eef2f8', hoodS: '#ccd7e8', hoodD: '#b3c1d7',
    tee: '#e0342f', teeD: '#b02420',
    jean: '#2f5bd6', jeanD: '#223f96',
    shoe: '#f7f9fc', shoeD: '#cfd8e6', sole: '#aeb9cc',
    hair: '#7a4c2a', hairD: '#5c3719', hairL: '#96603a',
    gold: '#f5c451', out: '#0a1120'
  };

  function pose() {
    var st = state;
    var p = runPhase;
    var hipY = 0.78, shY = 1.25, headY = 1.50, headR = 0.205;
    var thA = 0, bA = 0, thB = 0, bB = 0;
    var arA = 0, ebA = 0.55, arB = 0, ebB = 0.55;
    var strideA = 0, strideB = 0, swingA = 0, swingB = 0, useStride = false;
    var roll = 0, sway = 0;

    if (st === 'dying' || st === 'over') {
      var u = Math.min(1, crashT / 0.5);
      var e = u * u;
      hipY = 0.78 - 0.44 * e;
      shY = 1.25 - 0.36 * e;
      headY = 1.50 - 0.34 * e;
      roll = 0.55 * e;
      thA = 0.3 + 1.2 * e; bA = 0.35 + 1.1 * e;
      thB = -0.2 - 0.5 * e; bB = 0.3 + 0.8 * e;
      swingA = -1.6 - 1.0 * e;
      swingB = -1.2 - 1.1 * e;
    } else if (!grounded) {
      var up = Math.max(-1, Math.min(1, vy / 9.7));
      hipY = 0.80; shY = 1.28; headY = 1.54;
      thA = 1.05 + 0.15 * (1 - up); bA = 1.75;
      thB = 0.30 - 0.25 * up; bB = 2.0;
      swingA = -1.5; swingB = -1.2;
      roll = -0.05;
    } else if (sliding) {
      hipY = 0.34; shY = 0.68; headY = 0.90;
      thA = 1.45; bA = 0.30;
      thB = 0.95; bB = 1.65;
      swingA = 1.5; swingB = 1.25;
      roll = -0.12;
    } else {
      strideA = Math.sin(p);
      strideB = Math.sin(p + Math.PI);
      swingA = -strideA;
      swingB = -strideB;
      var bob = 0.03 * Math.cos(2 * p);
      hipY += bob; shY += bob * 1.2; headY += bob * 1.3;
      roll = -lean * 0.05;
      sway = 0.018 * Math.cos(2 * p);
      useStride = true;
    }

    function leg(side, th, bend) {
      var hx = side * 0.118;
      var knee = { x: hx + Math.sin(th) * 0.37 * 0.45, y: hipY - Math.cos(th) * 0.37 };
      var a2 = th - bend;
      var ankle = { x: knee.x + Math.sin(a2) * 0.34 * 0.45, y: knee.y - Math.cos(a2) * 0.34 };
      return { hip: { x: hx, y: hipY }, knee: knee, ankle: ankle, ang: a2, side: side };
    }

    function legStride(side, stride) {
      var th, bend;
      if (stride >= 0) { th = 0.10 + 0.88 * stride; bend = 0.25 + 1.55 * stride; }
      else { th = 0.10 + 0.42 * stride; bend = 0.25 + 0.10 * stride; }
      return leg(side, th, bend);
    }

    function arm(side, swing) {
      var sx = side * 0.205 + sway;
      var a = 0.90 * swing;
      var elbow = { x: sx + Math.sin(a) * 0.25 * 0.50, y: shY - Math.cos(a) * 0.25 };
      var c = -(0.15 + 1.50 * (0.5 + 0.5 * swing));
      var hand = { x: elbow.x + Math.sin(c) * 0.22 * 0.55, y: elbow.y - Math.cos(c) * 0.22 };
      return { sh: { x: sx, y: shY }, elbow: elbow, hand: hand, side: side };
    }

    return {
      hipY: hipY, shY: shY, headY: headY, headR: headR, sway: sway,
      legA: useStride ? legStride(1, strideA) : leg(1, thA, bA),
      legB: useStride ? legStride(-1, strideB) : leg(-1, thB, bB),
      armA: arm(1, swingA), armB: arm(-1, swingB),
      roll: roll
    };
  }

  function rrect(g, cx, cy, w, h, r, fill, stroke, lw) {
    var x = cx - w / 2, y = cy - h / 2;
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 0.022; g.stroke(); }
  }

  function drawFigure(P, g) {
    g = g || ctx;
    var Y = function (v) { return -v; };
    var LW = 0.022;

    function limb(pts, w, col) {
      g.beginPath();
      g.moveTo(pts[0].x, Y(pts[0].y));
      for (var i = 1; i < pts.length; i++) g.lineTo(pts[i].x, Y(pts[i].y));
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.strokeStyle = C.out;
      g.lineWidth = w + LW * 2;
      g.stroke();
      g.strokeStyle = col;
      g.lineWidth = w;
      g.stroke();
    }

    function shoe(ankle, ang) {
      g.save();
      g.translate(ankle.x, Y(ankle.y));
      g.rotate(-0.14 - ang * 0.40);
      rrect(g, 0, -0.06, 0.145, 0.20, 0.055, C.shoe, C.out, LW);
      rrect(g, 0, 0.012, 0.152, 0.052, 0.024, C.sole, C.out, LW * 0.75);
      rrect(g, 0, -0.088, 0.06, 0.05, 0.022, C.cap, null);
      g.restore();
    }

    function drawLeg(L, near) {
      limb([L.hip, L.knee, L.ankle], 0.145, near ? C.jean : C.jeanD);
      g.beginPath();
      g.arc(L.ankle.x, Y(L.ankle.y), 0.07, 0, 6.2832);
      g.fillStyle = near ? C.jeanD : '#1a3170';
      g.fill();
      shoe(L.ankle, L.ang);
    }

    function drawArm(A, near) {
      limb([A.sh, A.elbow, A.hand], 0.118, near ? C.hood : C.hoodS);
      g.beginPath();
      g.arc(A.hand.x, Y(A.hand.y), 0.052, 0, 6.2832);
      g.fillStyle = near ? C.hood : C.hoodS;
      g.fill();
      g.strokeStyle = C.out;
      g.lineWidth = LW * 0.75;
      g.stroke();
      g.beginPath();
      g.arc(A.hand.x, Y(A.hand.y - 0.035), 0.042, 0, 6.2832);
      g.fillStyle = C.skin;
      g.fill();
      g.strokeStyle = C.out;
      g.lineWidth = LW * 0.7;
      g.stroke();
    }

    drawLeg(P.legB, false);
    drawArm(P.armB, false);

    var hipL = -0.155, hipR = 0.155, shL = -0.20, shR = 0.20;
    g.beginPath();
    g.moveTo(hipL, Y(P.hipY - 0.01));
    g.lineTo(shL, Y(P.shY + 0.005));
    g.quadraticCurveTo(0, Y(P.shY + 0.085), shR, Y(P.shY + 0.005));
    g.lineTo(hipR, Y(P.hipY - 0.01));
    g.quadraticCurveTo(0, Y(P.hipY - 0.065), hipL, Y(P.hipY - 0.01));
    g.closePath();
    g.fillStyle = C.hood;
    g.fill();
    g.strokeStyle = C.out;
    g.lineWidth = LW;
    g.stroke();

    g.save();
    g.beginPath();
    g.moveTo(hipL, Y(P.hipY - 0.01));
    g.lineTo(shL, Y(P.shY + 0.005));
    g.quadraticCurveTo(0, Y(P.shY + 0.085), shR, Y(P.shY + 0.005));
    g.lineTo(hipR, Y(P.hipY - 0.01));
    g.quadraticCurveTo(0, Y(P.hipY - 0.065), hipL, Y(P.hipY - 0.01));
    g.closePath();
    g.clip();
    g.beginPath();
    g.moveTo(-0.24, Y(P.hipY + 0.1));
    g.lineTo(-0.06, Y(P.hipY + 0.1));
    g.lineTo(-0.14, Y(P.shY + 0.05));
    g.lineTo(-0.24, Y(P.shY + 0.05));
    g.closePath();
    g.fillStyle = 'rgba(166,182,208,0.72)';
    g.fill();
    g.restore();

    g.beginPath();
    g.moveTo(hipL + 0.006, Y(P.hipY - 0.005));
    g.lineTo(hipR - 0.006, Y(P.hipY - 0.005));
    g.lineTo(hipR - 0.026, Y(P.hipY - 0.085));
    g.lineTo(hipL + 0.026, Y(P.hipY - 0.085));
    g.closePath();
    g.fillStyle = C.tee;
    g.fill();
    g.strokeStyle = C.out;
    g.lineWidth = LW * 0.7;
    g.stroke();

    g.beginPath();
    g.moveTo(hipL + 0.004, Y(P.hipY - 0.05));
    g.lineTo(hipR - 0.004, Y(P.hipY - 0.05));
    g.strokeStyle = 'rgba(150,166,192,0.5)';
    g.lineWidth = 0.02;
    g.stroke();

    g.beginPath();
    g.moveTo(-0.10, Y(P.hipY + 0.09));
    g.lineTo(0.10, Y(P.hipY + 0.09));
    g.strokeStyle = 'rgba(150,166,192,0.45)';
    g.lineWidth = 0.016;
    g.stroke();

    g.beginPath();
    g.moveTo(-0.082, Y(P.shY - 0.10));
    g.lineTo(0, Y(P.shY - 0.175));
    g.lineTo(0.082, Y(P.shY - 0.10));
    g.strokeStyle = C.gold;
    g.lineWidth = 0.03;
    g.lineCap = 'round';
    g.stroke();

    g.beginPath();
    g.ellipse(0, Y(P.shY + 0.02), 0.125, 0.055, 0, 0, 6.2832);
    g.fillStyle = C.hoodD;
    g.fill();
    g.strokeStyle = C.out;
    g.lineWidth = LW * 0.85;
    g.stroke();

    drawLeg(P.legA, true);
    drawArm(P.armA, true);

    rrect(g, 0, Y(P.headY - P.headR - 0.015), 0.105, 0.11, 0.035, C.skinD, C.out, LW * 0.8);

    var hr = P.headR, hy = P.headY;

    g.beginPath();
    g.arc(0, Y(hy), hr, 0, 6.2832);
    g.fillStyle = C.hair;
    g.fill();
    g.strokeStyle = C.out;
    g.lineWidth = LW;
    g.stroke();

    g.beginPath();
    g.arc(-hr * 0.30, Y(hy - 0.10 * hr), hr * 0.62, Math.PI * 1.15, Math.PI * 1.75);
    g.strokeStyle = C.hairL;
    g.lineWidth = hr * 0.14;
    g.lineCap = 'round';
    g.stroke();

    g.beginPath();
    g.arc(hr * 0.42, Y(hy - 0.05 * hr), hr * 0.40, Math.PI * 1.05, Math.PI * 1.55);
    g.strokeStyle = C.hairD;
    g.lineWidth = hr * 0.16;
    g.lineCap = 'round';
    g.stroke();

    g.beginPath();
    g.arc(-hr * 0.97, Y(hy - 0.02 * hr), 0.042, 0, 6.2832);
    g.arc(hr * 0.97, Y(hy - 0.02 * hr), 0.042, 0, 6.2832);
    g.fillStyle = C.skin;
    g.fill();
    g.strokeStyle = C.out;
    g.lineWidth = LW * 0.7;
    g.stroke();

    g.beginPath();
    g.moveTo(-hr * 0.86, Y(hy - 0.50 * hr));
    g.quadraticCurveTo(-hr * 0.40, Y(hy - 0.92 * hr), 0, Y(hy - 0.86 * hr));
    g.quadraticCurveTo(hr * 0.40, Y(hy - 0.92 * hr), hr * 0.86, Y(hy - 0.50 * hr));
    g.quadraticCurveTo(hr * 0.55, Y(hy - 0.62 * hr), hr * 0.20, Y(hy - 0.52 * hr));
    g.quadraticCurveTo(-hr * 0.10, Y(hy - 0.44 * hr), -hr * 0.40, Y(hy - 0.56 * hr));
    g.quadraticCurveTo(-hr * 0.66, Y(hy - 0.64 * hr), -hr * 0.86, Y(hy - 0.50 * hr));
    g.closePath();
    g.fillStyle = C.hairD;
    g.fill();

    g.beginPath();
    g.arc(0, Y(hy + 0.04 * hr), hr * 1.03, Math.PI * 1.0, Math.PI * 2.0);
    g.closePath();
    g.fillStyle = C.cap;
    g.fill();
    g.strokeStyle = C.out;
    g.lineWidth = LW;
    g.stroke();

    g.beginPath();
    g.arc(0, Y(hy + 0.04 * hr), hr * 0.94, Math.PI * 1.10, Math.PI * 1.55);
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = hr * 0.22;
    g.lineCap = 'round';
    g.stroke();

    g.beginPath();
    g.beginPath();
    g.arc(0, Y(hy + 0.02 * hr), hr * 0.70, Math.PI * 0.06, Math.PI * 0.94);
    g.strokeStyle = 'rgba(48,22,12,0.75)';
    g.lineWidth = hr * 0.17;
    g.lineCap = 'round';
    g.stroke();

    g.beginPath();
    g.ellipse(0, Y(hy - 0.10 * hr), hr * 0.66, hr * 0.16, 0, 0, 6.2832);
    g.fillStyle = C.hairD;
    g.fill();

    g.beginPath();
    g.arc(0, Y(hy + 0.04 * hr), hr * 1.0, Math.PI * 1.30, Math.PI * 1.70);
    g.strokeStyle = C.capD;
    g.lineWidth = hr * 0.16;
    g.lineCap = 'round';
    g.stroke();
  }

  function drawRunner() {
    var s = F / PLAYER_Z;
    var supportH = supportAt(playerX, PLAYER_Z);
    var base = project(playerX, 0, PLAYER_Z);
    var cx = base.x;
    var groundY = project(playerX, supportH, PLAYER_Z).y;
    var air = Math.max(0, playerY - supportH);

    ctx.save();
    ctx.globalAlpha = 0.34 * (1 - Math.min(0.8, air * 0.4));
    ctx.fillStyle = '#02050a';
    var sr = 0.42 * s * (1 - Math.min(0.45, air * 0.22));
    ctx.beginPath();
    ctx.ellipse(cx, groundY, sr, sr * 0.28, 0, 0, 6.2832);
    ctx.fill();
    ctx.restore();

    var feetY = project(playerX, playerY, PLAYER_Z).y;
    var P = pose();
    ctx.save();
    ctx.translate(cx, feetY);
    if (P.roll) ctx.rotate(P.roll);
    if (rollT > 0) {
      var u = 1 - rollT / 0.34;
      ctx.translate(0, -0.62 * s);
      ctx.rotate(-u * 6.2832);
      ctx.translate(0, 0.62 * s);
    }
    if (landT > 0) {
      var q = landT / 0.16;
      ctx.scale(1 + 0.12 * q, 1 - 0.16 * q);
    }
    ctx.scale(s, s);
    drawFigure(P, ctx);
    ctx.restore();
  }


  var lastT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastT) lastT = now;
    var dt = (now - lastT) / 1000;
    lastT = now;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    update(dt);
    render();
  }

  function updateSoundButtons() {
    var label = soundOn ? 'الصوت: مفتوح' : 'الصوت: مقفول';
    ui.soundBtn.textContent = label;
    ui.soundBtn2.textContent = label;
    ui.soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    ui.soundBtn2.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  }

  function toggleSound() {
    soundOn = !soundOn;
    try { localStorage.setItem('joorun.sound', soundOn ? '1' : '0'); } catch (e) {}
    updateSoundButtons();
    if (soundOn) { ensureAudio(); sfx.coin(); }
  }

  ui.playBtn.addEventListener('click', function () { ensureAudio(); start(); });
  ui.againBtn.addEventListener('click', function () { ensureAudio(); start(); });
  ui.homeBtn.addEventListener('click', toTitle);
  ui.pauseHomeBtn.addEventListener('click', toTitle);
  ui.resumeBtn.addEventListener('click', resumeGame);
  ui.pauseBtn.addEventListener('click', pauseGame);
  ui.soundBtn.addEventListener('click', toggleSound);
  ui.soundBtn2.addEventListener('click', toggleSound);

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });

  function buildHazard() {
    var c = document.createElement('canvas');
    c.width = 40; c.height = 40;
    var g = c.getContext('2d');
    g.fillStyle = '#eef2f8';
    g.fillRect(0, 0, 40, 40);
    g.strokeStyle = '#e0342f';
    g.lineWidth = 11;
    for (var i = -40; i < 80; i += 22) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + 40, 40);
      g.stroke();
    }
    hazard = ctx.createPattern(c, 'repeat');
  }

  function boot() {
    buildHazard();
    coinSprite = buildCoinSprite();
    resize();
    buildStars();
    updateSoundButtons();
    toTitle();
    requestAnimationFrame(frame);

    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('./sw.js').catch(function () {});
      });
    }
  }


  boot();
})();
