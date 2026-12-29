/* JOO RUN – Endless Runner
 * Canvas endless runner: 3 lanes, swipe / arrows, jump, slide, coins, rising speed.
 * No dependencies, no network calls, works offline.
 */
(function () {
  'use strict';

  /* ---------------------------------------------------------------- dom */
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d', { alpha: false });
  var stage = document.getElementById('stage');
  function $(id) { return document.getElementById(id); }

  var ui = {
    hud: $('hud'), score: $('score'), coins: $('coins'), coinBox: $('coinBox'),
    title: $('title'), over: $('over'), pause: $('pause'),
    bestTitle: $('bestTitle'), overScore: $('overScore'), overCoins: $('overCoins'),
    overBest: $('overBest'), record: $('record'), overKicker: $('overKicker'),
    playBtn: $('playBtn'), againBtn: $('againBtn'), homeBtn: $('homeBtn'),
    resumeBtn: $('resumeBtn'), pauseHomeBtn: $('pauseHomeBtn'), pauseBtn: $('pauseBtn'),
    soundBtn: $('soundBtn'), soundBtn2: $('soundBtn2')
  };

  /* ------------------------------------------------------------ tuning */
  var LANE_W = 1.72;
  var LANES = [-LANE_W, 0, LANE_W];
  var PLAYER_Z = 5.6;        // distance in front of the camera
  var CAM_Y = 3.1;           // camera height above the rails
  var TRACK_HALF = 3.35;
  var SPAWN_Z = 98;
  var TIE = 0.85;
  var JUMP_V = 9.7;
  var GRAVITY = -27;
  var SLIDE_TIME = 0.62;
  var PLAYER_H = 1.7;
  var SLIDE_H = 0.9;
  var SPEED_MIN = 15;
  var SPEED_MAX = 46;

  var W = 0, H = 0, DPR = 1, F = 1, horizonY = 0;
  var camX = 0, camShakeX = 0;

  var state = 'title';        // title | run | dying | over | pause
  var speed = SPEED_MIN, distance = 0, score = 0, coinCount = 0, elapsed = 0;
  var playerX = 0, targetLane = 1, playerY = 0, vy = 0, grounded = true;
  var sliding = false, slideT = 0, lean = 0, runPhase = 0;
  var obs = [], coins = [], parts = [];
  var nextSpawn = 30, shake = 0, crashT = 0, dieTimer = 0, flash = 0;
  var runPhaseBack = 0;
  var best = 0, soundOn = true;
  var lastScore = -1, lastCoins = -1;

  try {
    best = parseInt(localStorage.getItem('joorun.best') || '0', 10) || 0;
    soundOn = localStorage.getItem('joorun.sound') !== '0';
  } catch (e) { best = 0; }

  /* ------------------------------------------------------------ canvas */
  var skyCanvas = null, groundGrad = null, trackGrad = null, hazeGrad = null, hazard = null, coinSprite = null;

  function resize() {
    var r = stage.getBoundingClientRect();
    W = Math.max(260, Math.round(r.width));
    H = Math.max(320, Math.round(r.height));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    horizonY = Math.round(H * 0.33);
    // focal: lane spacing ~0.215 of the width, character ~0.2 of the height
    F = Math.min(W * 1.556, H * 0.72);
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
    trackGrad.addColorStop(0, '#16233c');
    trackGrad.addColorStop(0.25, '#101b2e');
    trackGrad.addColorStop(1, '#080f1b');

    hazeGrad = ctx.createLinearGradient(0, horizonY - 2, 0, horizonY + H * 0.2);
    hazeGrad.addColorStop(0, 'rgba(7,12,22,0.96)');
    hazeGrad.addColorStop(0.45, 'rgba(7,12,22,0.55)');
    hazeGrad.addColorStop(1, 'rgba(7,12,22,0)');
  }

  function rnd(seedRef) { // tiny deterministic PRNG for the backdrop
    seedRef.s = (seedRef.s * 1664525 + 1013904223) % 4294967296;
    return seedRef.s / 4294967296;
  }

  function buildBackground() {
    skyCanvas = document.createElement('canvas');
    skyCanvas.width = Math.round(W * DPR);
    skyCanvas.height = Math.round(H * DPR);
    var g = skyCanvas.getContext('2d');
    g.setTransform(DPR, 0, 0, DPR, 0, 0);

    var sky = g.createLinearGradient(0, 0, 0, horizonY + 4);
    sky.addColorStop(0, '#04070f');
    sky.addColorStop(0.5, '#080f1d');
    sky.addColorStop(1, '#122036');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, horizonY + 6);

    var glow = g.createRadialGradient(W * 0.5, horizonY, 0, W * 0.5, horizonY, W * 0.9);
    glow.addColorStop(0, 'rgba(245,196,81,0.18)');
    glow.addColorStop(0.4, 'rgba(245,196,81,0.05)');
    glow.addColorStop(1, 'rgba(245,196,81,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, horizonY + 6);

    var seed = { s: 20261229 };
    var i;
    for (i = 0; i < 80; i++) {
      var sx = rnd(seed) * W;
      var sy = rnd(seed) * horizonY * 0.86;
      var sr = 0.4 + rnd(seed) * 1.15;
      g.fillStyle = 'rgba(226,238,255,' + (0.18 + rnd(seed) * 0.55).toFixed(2) + ')';
      g.beginPath();
      g.arc(sx, sy, sr, 0, 6.2832);
      g.fill();
    }

    // far skyline
    drawSkyline(g, seed, horizonY + 2, '#16263f', 0.45, 10, 34, 18, 40);
    // near skyline
    drawSkyline(g, seed, horizonY + 4, '#0a1424', 0.7, 16, 52, 26, 60);
  }

  function drawSkyline(g, seed, baseY, color, winAlpha, minW, maxW, minH, maxH) {
    var x = -20;
    while (x < W + 20) {
      var bw = minW + rnd(seed) * (maxW - minW);
      var bh = minH + rnd(seed) * (maxH - minH);
      g.fillStyle = color;
      g.fillRect(x, baseY - bh, bw, bh);
      // roof detail
      if (rnd(seed) > 0.7) {
        g.fillRect(x + bw * 0.4, baseY - bh - 6, bw * 0.16, 6);
      }
      // windows
      var cols = Math.max(1, Math.floor(bw / 7));
      var rows = Math.max(1, Math.floor(bh / 9));
      for (var c = 0; c < cols; c++) {
        for (var rw = 0; rw < rows; rw++) {
          if (rnd(seed) > 0.62) {
            g.fillStyle = 'rgba(245,196,81,' + (winAlpha * (0.35 + rnd(seed) * 0.65)).toFixed(2) + ')';
            g.fillRect(x + 3 + c * 7, baseY - bh + 4 + rw * 9, 2.2, 3);
          }
        }
      }
      x += bw + 2 + rnd(seed) * 6;
    }
  }

  /* -------------------------------------------------------- projection */
  function project(x, y, z) {
    if (z < 0.6) z = 0.6;
    var s = F / z;
    return { x: W * 0.5 + (x - camX) * s, y: horizonY + (CAM_Y - y) * s, s: s };
  }

  function fadeAlpha(z) {
    var a = (108 - z) / 26;
    return a <= 0 ? 0 : (a > 1 ? 1 : a);
  }

  /* ------------------------------------------------------------ audio */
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
    crash: function () { tone(180, 48, 0.45, 'sawtooth', 0.09); }
  };

  function buzz(ms) {
    if (navigator.vibrate && soundOn) { try { navigator.vibrate(ms); } catch (e) {} }
  }

  /* ------------------------------------------------------------ input */
  var ptr = { x: 0, y: 0, active: false, moved: false, id: null };

  function act(kind) {
    if (state === 'run') {
      if (kind === 'left') moveLane(-1);
      else if (kind === 'right') moveLane(1);
      else if (kind === 'up') jump();
      else if (kind === 'down') slide();
    }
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
    if (!grounded) {
      // mid-air: a slide cancels into a quick drop, a second jump is ignored
      return;
    }
    sliding = false;
    slideT = 0;
    vy = JUMP_V;
    grounded = false;
    playerY = 0.001;
    sfx.jump();
  }

  function slide() {
    if (grounded) {
      sliding = true;
      slideT = SLIDE_TIME;
      sfx.slide();
    } else {
      vy = Math.min(vy, -16);
      sliding = true;
      slideT = SLIDE_TIME * 0.8;
      sfx.slide();
    }
  }

  function onPointerDown(e) {
    if (state !== 'run') return;
    ptr.active = true;
    ptr.moved = false;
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
    var TH = 22;
    if (Math.max(ax, ay) < TH) return;
    if (ax > ay) act(dx > 0 ? 'right' : 'left');
    else act(dy > 0 ? 'down' : 'up');
    // reset origin so a second flick in the same gesture still registers
    ptr.x = e.clientX;
    ptr.y = e.clientY;
    ptr.moved = true;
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
      if (state === 'title') { start(); e.preventDefault(); }
      else if (state === 'over') { start(); e.preventDefault(); }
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

  /* ------------------------------------------------------- game states */
  function show(el, on) { el.classList.toggle('hidden', !on); }

  function start() {
    state = 'run';
    speed = SPEED_MIN; distance = 0; score = 0; coinCount = 0; elapsed = 0;
    playerX = 0; targetLane = 1; playerY = 0; vy = 0; grounded = true;
    sliding = false; slideT = 0; lean = 0; runPhase = 0;
    obs.length = 0; coins.length = 0; parts.length = 0;
    nextSpawn = 34; shake = 0; crashT = 0; dieTimer = 0; flash = 0;
    camX = 0;
    lastScore = -1; lastCoins = -1;
    syncHud(true);
    show(ui.title, false); show(ui.over, false); show(ui.pause, false); show(ui.hud, true);
    ensureAudio();
  }

  function toTitle() {
    state = 'title';
    obs.length = 0; coins.length = 0; parts.length = 0;
    playerX = 0; targetLane = 1; playerY = 0; vy = 0; grounded = true; sliding = false;
    speed = 7; distance = 0; camX = 0; shake = 0; flash = 0; crashT = 0;
    ui.bestTitle.textContent = String(best);
    show(ui.hud, false); show(ui.over, false); show(ui.pause, false); show(ui.title, true);
  }

  function pauseGame() {
    if (state !== 'run') return;
    state = 'pause';
    show(ui.pause, true);
  }

  function resumeGame() {
    if (state !== 'pause') return;
    state = 'run';
    show(ui.pause, false);
  }

  function crash() {
    if (state !== 'run') return;
    state = 'dying';
    crashT = 0;
    dieTimer = 0;
    shake = 16;
    flash = 1;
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

  var wasRecord = false;

  /* ------------------------------------------------------------ spawn */
  function addBarrier(lane, z) { obs.push({ kind: 'barrier', lane: lane, x: LANES[lane], z: z, len: 0.62 }); }
  function addGantry(lane, z) { obs.push({ kind: 'gantry', lane: lane, x: LANES[lane], z: z, len: 0.62 }); }
  function addTrain(lane, z) { obs.push({ kind: 'train', lane: lane, x: LANES[lane], z: z, len: 3.6 }); }
  function addCoin(lane, z, y) { coins.push({ kind: 'coin', lane: lane, x: LANES[lane], y: y, z: z, phase: Math.random() * 6.28, dead: false }); }

  function coinRun(lane, z, n, y, step) {
    for (var i = 0; i < n; i++) addCoin(lane, z + i * (step || 1.7), y || 0.95);
  }

  function spawnPattern() {
    var diff = Math.min(1, distance / 800);
    var z = SPAWN_Z;
    var r = Math.random();
    var free;

    if (diff < 0.18) {
      // warm-up: one obstacle, plenty of room
      if (r < 0.45) { free = pickLanes(1); addBarrier(free[0], z); }
      else if (r < 0.8) { free = pickLanes(1); addGantry(free[0], z); }
      else { free = pickLanes(1); coinRun(free[0], z, 5, 0.95); }
      return;
    }

    if (r < 0.2) {
      free = pickLanes(1); addBarrier(free[0], z);
      if (Math.random() < 0.55) coinRun(free[0], z, 4, 1.55, 1.5); // coins over the jump
      else coinRun(randLaneExcept([free[0]]), z + 3, 4, 0.95);
    } else if (r < 0.4) {
      free = pickLanes(1); addGantry(free[0], z);
      coinRun(randLaneExcept([free[0]]), z + 2.5, 4, 0.95);
    } else if (r < 0.58) {
      free = pickLanes(1); addTrain(free[0], z);
      coinRun(randLaneExcept([free[0]]), z + 1, 5, 0.95);
    } else if (r < 0.76 && diff > 0.2) {
      free = pickLanes(2);
      addBarrier(free[0], z);
      if (Math.random() < 0.5) addGantry(free[1], z);
      else addBarrier(free[1], z);
      coinRun(randLaneExcept([free[0], free[1]]), z + 2, 4, 0.95);
    } else if (r < 0.9 && diff > 0.35) {
      free = pickLanes(2);
      addTrain(free[0], z);
      addBarrier(free[1], z + 1.2);
      coinRun(randLaneExcept([free[0], free[1]]), z + 2, 5, 0.95);
    } else {
      // zigzag: two single obstacles a beat apart
      var a = pickLanes(1)[0];
      var b = randLaneExcept([a]);
      addBarrier(a, z);
      addGantry(b, z + 9);
      coinRun(a, z + 4.5, 3, 0.95);
    }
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

  /* ------------------------------------------------------------ update */
  function update(dt) {
    if (flash > 0) flash = Math.max(0, flash - dt * 2.2);

    if (state === 'title') {
      elapsed += dt;
      distance += speed * dt;
      runPhase += dt * 8.4;
      playerX = 0;
      camX = Math.sin(elapsed * 0.45) * 0.16;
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
      updateParts(dt);
      if (dieTimer > 0.9) showOver();
      return;
    }
    if (state === 'over') {
      shake *= Math.pow(0.02, dt);
      updateParts(dt);
      return;
    }

    /* running */
    elapsed += dt;
    speed = Math.min(SPEED_MAX, SPEED_MIN + 26 * (1 - Math.exp(-elapsed / 55)) + elapsed * 0.035);
    var dz = speed * dt;
    distance += dz;
    score += dz;
    runPhase += dt * (7.2 + speed * 0.24);

    var tx = LANES[targetLane];
    var k = 1 - Math.exp(-dt * 17);
    playerX += (tx - playerX) * k;
    if (Math.abs(tx - playerX) < 0.004) playerX = tx;
    lean += ((tx - playerX) * 2.4 - lean) * (1 - Math.exp(-dt * 11));

    if (!grounded) {
      vy += GRAVITY * dt;
      playerY += vy * dt;
      if (playerY <= 0) { playerY = 0; vy = 0; grounded = true; }
    }
    if (sliding) {
      slideT -= dt;
      if (slideT <= 0) sliding = false;
    }

    camX = playerX * 0.55 + lean * 0.06;

    var i;
    for (i = 0; i < obs.length; i++) obs[i].z -= dz;
    for (i = 0; i < coins.length; i++) coins[i].z -= dz;

    var diff = Math.min(1, distance / 800);
    if (distance >= nextSpawn) {
      spawnPattern();
      nextSpawn = distance + speed * (1.62 - 0.52 * diff);
    }

    collide();
    if (state === 'run') cull();
    updateParts(dt);
    syncHud(false);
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
    var i, o;
    for (i = 0; i < obs.length; i++) {
      o = obs[i];
      var zN = o.z - o.len * 0.5 - 0.4;
      var zF = o.z + o.len * 0.5 + 0.4;
      if (PLAYER_Z < zN || PLAYER_Z > zF) continue;
      if (Math.abs(o.x - px) > 0.9) continue;
      if (o.kind === 'barrier') {
        if (playerY < 0.76) { crash(); return; }
      } else if (o.kind === 'gantry') {
        if (playerY + ph > 1.14) { crash(); return; }
      } else {
        crash(); return;
      }
    }

    for (i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (c.dead) continue;
      if (Math.abs(c.z - PLAYER_Z) > 0.92) continue;
      if (Math.abs(c.x - px) > 0.88) continue;
      var cy = playerY + ph * 0.5;
      if (Math.abs(c.y - cy) > 1.3) continue;
      c.dead = true;
      coinCount++;
      score += 10;
      sfx.coin();
      buzz(8);
      spawnCoinBurst(c);
      popCoinHud();
    }
  }

  function cull() {
    var i, w = 0;
    for (i = 0; i < obs.length; i++) if (obs[i].z > -8) obs[w++] = obs[i];
    obs.length = w;
    w = 0;
    for (i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (!c.dead && c.z > -8) coins[w++] = c;
    }
    coins.length = w;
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

  function syncHud(force) {
    var sc = Math.floor(score);
    if (force || sc !== lastScore) { ui.score.textContent = String(sc); lastScore = sc; }
    if (force || coinCount !== lastCoins) { ui.coins.textContent = String(coinCount); lastCoins = coinCount; }
  }

  var popTimer = 0;
  function popCoinHud() {
    ui.coinBox.classList.remove('pop');
    void ui.coinBox.offsetWidth;
    ui.coinBox.classList.add('pop');
  }

  /* ------------------------------------------------------------ render */
  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (shake > 0.5) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

    ctx.drawImage(skyCanvas, 0, 0, W, H);
    drawGround();
    drawWorld();
    drawHaze();
    drawSpeedLines();
    drawVignette();

    if (flash > 0.01) {
      ctx.fillStyle = 'rgba(224,52,47,' + (flash * 0.3).toFixed(3) + ')';
      ctx.fillRect(0, 0, W, H);
    }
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

    // sleepers
    var phase = distance % TIE;
    var i, z0, z1, a, b, c, d;
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (i = 0; i < 108; i++) {
      z0 = zn + i * TIE - phase;
      if (z0 < 1.25) continue;
      z1 = z0 + 0.45;
      a = project(-TRACK_HALF, 0, z0); b = project(TRACK_HALF, 0, z0);
      c = project(TRACK_HALF, 0, z1); d = project(-TRACK_HALF, 0, z1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
      ctx.closePath(); ctx.fill();
    }

    // lane dividers
    var dl = distance % 2.9;
    for (var side = -1; side <= 1; side += 2) {
      var dx = side * 0.86;
      for (i = 0; i < 34; i++) {
        z0 = zn + i * 2.9 - dl;
        if (z0 < zn) continue;
        z1 = z0 + 1.45;
        var p1 = project(dx - 0.05, 0, z0), p2 = project(dx + 0.05, 0, z0);
        var p3 = project(dx + 0.05, 0, z1), p4 = project(dx - 0.05, 0, z1);
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y); ctx.lineTo(p4.x, p4.y);
        ctx.closePath();
        ctx.fillStyle = 'rgba(245,196,81,0.34)';
        ctx.fill();
      }
    }

    // walls
    var wallH = 1.0;
    var zSamples = [2.0, 2.8, 3.8, 5.2, 7.2, 10, 14, 20, 30, 48, 72, 108];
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

    // wall posts
    var pp = distance % 3.6;
    for (i = 0; i < 26; i++) {
      z0 = zn + 1.4 + i * 3.6 - pp;
      if (z0 < 2.2) continue;
      for (var sg = -1; sg <= 1; sg += 2) {
        var px = sg * TRACK_HALF;
        var q1 = project(px, 0, z0), q2 = project(px, 1.28, z0);
        var q3 = project(px + sg * 0.14, 1.28, z0), q4 = project(px + sg * 0.14, 0, z0);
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
    for (i = 0; i < obs.length; i++) if (obs[i].z < 108 && obs[i].z > -3) list.push(obs[i]);
    for (i = 0; i < coins.length; i++) {
      var c = coins[i];
      if (!c.dead && c.z < 108 && c.z > -2) list.push(c);
    }
    list.push(PLAYER);
    list.sort(function (a, b) { return b.z - a.z; });
    for (i = 0; i < list.length; i++) {
      var it = list[i];
      if (it === PLAYER) drawRunner();
      else if (it.kind === 'coin') drawCoin(it);
      else drawObstacle(it);
    }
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
    if (CAM_Y > y1) face([nlt, nrt, frt, flt], col.top);
    var near = [nl, nr, nrt, nlt];
    face(near, col.front);
    return { near: near, top: [nlt, nrt, frt, flt], side: sideQuad, sideIsLeft: sideIsLeft };
  }

  function drawObstacle(o) {
    if (o.z - o.len * 0.5 < 1.0) return;
    var a = fadeAlpha(o.z);
    if (a <= 0.01) return;
    ctx.globalAlpha = a;
    if (o.kind === 'barrier') drawBarrier(o);
    else if (o.kind === 'gantry') drawGantry(o);
    else drawTrain(o);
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
    // legs
    ctx.strokeStyle = 'rgba(10,16,28,0.9)';
    ctx.lineWidth = Math.max(1, 0.06 * f.near[0].s);
    ctx.beginPath();
    ctx.moveTo(f.near[0].x, f.near[0].y);
    ctx.lineTo(f.near[0].x, f.near[0].y + 0.12 * f.near[0].s);
    ctx.moveTo(f.near[1].x, f.near[1].y);
    ctx.lineTo(f.near[1].x, f.near[1].y + 0.12 * f.near[1].s);
    ctx.stroke();
    // top edge highlight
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
    // warning glow under the beam
    var g1 = qp(f.near, 0.1, 0), g2 = qp(f.near, 0.9, 0);
    ctx.beginPath();
    ctx.moveTo(g1.x, g1.y); ctx.lineTo(g2.x, g2.y);
    ctx.strokeStyle = 'rgba(224,52,47,0.85)';
    ctx.lineWidth = Math.max(1, 0.035 * f.near[0].s);
    ctx.stroke();
    // lamp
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

  function drawTrain(o) {
    var zN = o.z - o.len * 0.5, zF = o.z + o.len * 0.5;
    var f = drawBox(o.x, 0, 3.1, 0.86, zN, zF, { front: '#c9202c', top: '#18202f', side: '#a81a24' });
    var q = f.near;
    // roof band
    face(sub(q, 0, 0.9, 1, 1), '#e8eef8');
    // windshield
    face(sub(q, 0.12, 0.42, 0.88, 0.82), '#101a2a');
    face(sub(q, 0.12, 0.42, 0.88, 0.44), '#2a3a55');
    // headlights
    var hl1 = qp(q, 0.24, 0.2), hl2 = qp(q, 0.76, 0.2);
    var rr = Math.max(1.5, 0.075 * q[0].s);
    var g;
    for (var i = 0; i < 2; i++) {
      var hl = i ? hl2 : hl1;
      g = ctx.createRadialGradient(hl.x, hl.y, 0, hl.x, hl.y, rr * 3.2);
      g.addColorStop(0, 'rgba(255,232,150,0.85)');
      g.addColorStop(1, 'rgba(255,232,150,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(hl.x, hl.y, rr * 3.2, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#fff2b8';
      ctx.beginPath(); ctx.arc(hl.x, hl.y, rr, 0, 6.2832); ctx.fill();
    }
    // side windows
    if (f.side) {
      face(sub(f.side, 0.06, 0.5, 0.94, 0.78), 'rgba(18,28,44,0.92)');
      face(sub(f.side, 0.06, 0.14, 0.94, 0.26), 'rgba(232,238,248,0.85)');
    }
  }

  var coinSprite = null;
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
    // star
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
    ctx.strokeStyle = 'rgba(214,230,255,' + (0.09 * t).toFixed(3) + ')';
    ctx.lineWidth = 1.6;
    for (var i = 0; i < 16; i++) {
      var ang = 0.35 + (i / 16) * 2.44;
      var r0 = 0.3 * H + ((elapsed * 260 + i * 57) % 160);
      var r1 = r0 + 90 * t;
      ctx.beginPath();
      ctx.moveTo(vp.x + Math.cos(ang) * r0 * 1.5, vp.y + Math.sin(ang) * r0);
      ctx.lineTo(vp.x + Math.cos(ang) * r1 * 1.5, vp.y + Math.sin(ang) * r1);
      ctx.stroke();
    }
    ctx.restore();
  }

  var vignette = null;
  function buildVignette() {
    vignette = ctx.createRadialGradient(W * 0.5, H * 0.56, Math.min(W, H) * 0.30,
      W * 0.5, H * 0.56, Math.max(W, H) * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.55)');
  }

  var bottomFade = null;
  function drawVignette() {
    if (vignette) {
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, W, H);
    }
    if (!bottomFade) {
      bottomFade = ctx.createLinearGradient(0, H * 0.82, 0, H);
      bottomFade.addColorStop(0, 'rgba(4,7,13,0)');
      bottomFade.addColorStop(1, 'rgba(4,7,13,0.55)');
    }
    ctx.fillStyle = bottomFade;
    ctx.fillRect(0, H * 0.82, W, H * 0.18);
  }

  /* --------------------------------------------------------- character */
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
    var base = project(playerX, 0, PLAYER_Z);
    var s = F / PLAYER_Z;
    var cx = base.x, feetY = base.y;
    var air = playerY;

    ctx.save();
    ctx.globalAlpha = 0.34 * (1 - Math.min(0.8, air * 0.4));
    ctx.fillStyle = '#02050a';
    var sr = 0.42 * s * (1 - Math.min(0.45, air * 0.22));
    ctx.beginPath();
    ctx.ellipse(cx, feetY, sr, sr * 0.28, 0, 0, 6.2832);
    ctx.fill();
    ctx.restore();

    var P = pose();
    ctx.save();
    ctx.translate(cx, feetY - air * s);
    if (P.roll) ctx.rotate(P.roll);
    ctx.scale(s, s);
    drawFigure(P, ctx);
    ctx.restore();
  }

  /* ------------------------------------------------------------- loop */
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

  /* ------------------------------------------------------------- wire */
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

  /* ------------------------------------------------------------- boot */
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
    buildVignette();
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
