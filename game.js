// ================================================================
//  BRICK BREAKER — PewPlay original
//  Bounce the ball off the paddle, smash every breakable brick,
//  catch the power-ups. Ten hand-designed levels, then faster;
//  Endless mode generates a fresh wall forever.
//  Zero-bar HUD: mode top-left, big scoreboard top-centre, red
//  fullscreen + pause/sound top-right (also in the menu).
//  Graphics and sounds are drawn/played from code. No network.
// ================================================================
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $('game'), ctx = canvas.getContext('2d');
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // ---- storage (same keys as the previous version: best, muted) ----
  var store = {
    get: function (k, fb) {
      try { var v = localStorage.getItem('brick-breaker:' + k); return v === null ? fb : JSON.parse(v); }
      catch (e) { return fb; }
    },
    set: function (k, v) { try { localStorage.setItem('brick-breaker:' + k, JSON.stringify(v)); } catch (e) { /* full/blocked */ } },
    del: function (k) { try { localStorage.removeItem('brick-breaker:' + k); } catch (e) { /* ignore */ } }
  };
  var muted = store.get('muted', false);

  // ---- sound, all from code ----
  var AC = null;
  function tone(f, dur, type, vol, slide) {
    if (muted) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state === 'suspended') AC.resume();
      var o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
      g.gain.setValueAtTime(vol || 0.06, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + dur);
    } catch (e) { /* no audio */ }
  }
  function noise(dur, vol, freq) {
    if (muted) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      var len = Math.floor(AC.sampleRate * dur), buf = AC.createBuffer(1, len, AC.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
      f.type = 'lowpass'; f.frequency.value = freq || 600; g.gain.value = vol || 0.15;
      src.buffer = buf; src.connect(f); f.connect(g); g.connect(AC.destination); src.start();
    } catch (e) { /* no audio */ }
  }
  var sfx = {
    launch: function () { tone(440, 0.08, 'square', 0.07, 660); },
    wall: function () { tone(260, 0.03, 'sine', 0.035); },
    paddle: function () { tone(520, 0.05, 'square', 0.06); },
    brick: function (combo) { tone(300 + Math.min(combo, 12) * 45, 0.07, 'triangle', 0.1); },
    steel: function () { tone(820, 0.05, 'square', 0.055); },
    solid: function () { tone(180, 0.05, 'square', 0.04); },
    power: function () { [700, 900, 1200].forEach(function (f, i) { setTimeout(function () { tone(f, 0.12, 'triangle', 0.08); }, i * 45); }); },
    guard: function () { tone(880, 0.12, 'triangle', 0.09, 1320); },
    lose: function () { noise(0.3, 0.16, 600); },
    over: function () { [392, 330, 262, 196].forEach(function (f, i) { setTimeout(function () { tone(f, 0.18, 'triangle', 0.08); }, i * 130); }); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { tone(f, 0.16, 'triangle', 0.08); }, i * 95); }); }
  };

  // ---- field and levels (original PewPlay layouts, kept) ----
  var FW = 480, FH = 640;
  var COLS = 10, BW = 44, BH = 20, GAP = 2, TOP = 56;
  var LEFT = (FW - COLS * BW - (COLS - 1) * GAP) / 2;
  var PADDLE_Y = 596, BALL_R = 7, GUARD_Y = 628;
  var COLORS = ['#ff4d6d', '#ff7a45', '#ffc145', '#7bd66b', '#38c6f4', '#8b7bff', '#e46bff'];
  var GLYPHS = ['●', '▲', '◆', '★', '■', '✚', '☾']; // one glyph per colour, for colour-blind players
  // . empty · 1-7 colour · S steel (3 hits) · X solid (never breaks)
  var LEVELS = [
    ['..........', '1111111111', '2222222222', '3333333333', '4444444444', '5555555555'],
    ['1........1', '22......22', '333....333', '4444..4444', '5555555555', '.66666666.', '..777777..'],
    ['5555555555', '5........5', '5.333333.5', '5.3SSSS3.5', '5.333333.5', '5........5', '5555555555'],
    ['1.2.3.4.5.', '.1.2.3.4.5', '1.2.3.4.5.', '.1.2.3.4.5', '1.2.3.4.5.', '.1.2.3.4.5'],
    ['....SS....', '...S11S...', '..S1221S..', '.S123321S.', 'S12344321S', '.S123321S.', '..S1221S..', '...S11S...'],
    ['X........X', '7777777777', '6666666666', '..XX..XX..', '5555555555', '4444444444', '3333333333'],
    ['1111111111', '2S2S2S2S2S', '3333333333', 'S4S4S4S4S4', '5555555555', '6S6S6S6S6S', '7777777777'],
    ['.77....77.', '7667..7667', '7556776557', '7445665447', '.74455447.', '..743347..', '...7227...', '....77....'],
    ['SSSSSSSSSS', '1111111111', 'X2222222X.', '3333333333', '.X4444444X', '5555555555', 'SSSSSSSSSS'],
    ['5.5.5.5.5.', 'S4S4S4S4S4', '3X3X3X3X3X', '2222222222', '1S1S1S1S1S', '7777777777', 'X666666X66', '5555555555']
  ];
  var POWERS = {
    W: { c: '#38c6f4', label: '⇔ WIDE' },
    M: { c: '#e46bff', label: '●● MULTI' },
    S: { c: '#7bd66b', label: '◐ SLOW' },
    L: { c: '#ff4d6d', label: '♥ +1' }
  };

  var MODES = {
    gentle:  { label: 'Gentle',  lives: 5, speed: 0.82, paddle: 106, guard: true,  mult: 1 },
    classic: { label: 'Classic', lives: 3, speed: 1,    paddle: 86,  guard: false, mult: 1 },
    turbo:   { label: 'Turbo',   lives: 3, speed: 1.18, paddle: 86,  guard: false, mult: 1.5 },
    endless: { label: 'Endless ∞', lives: 3, speed: 1,  paddle: 86,  guard: false, mult: 1 }
  };
  var mode = MODES[store.get('mode', 'classic')] ? store.get('mode', 'classic') : 'classic';

  // best per mode; the old single 'best' key becomes the Classic best
  function best(m) {
    var v = store.get('best-' + m, null);
    if (v === null && m === 'classic') v = store.get('best', 0);
    return v || 0;
  }
  function saveBest(m, score) {
    if (score > best(m)) store.set('best-' + m, score);
    if (m !== 'endless' && score > store.get('best', 0)) store.set('best', score);
  }

  // ---- state ----
  var playing = false, paused = false, over = false;
  var level = 0, score = 0, lives = 3, combo = 0;
  var bricks = [], balls = [], drops = [], trail = [], particles = [], floats = [];
  var paddle = { x: FW / 2, w: 86, wideT: 0 };
  var slowT = 0, launched = false, banner = 0, guardLeft = false, shake = 0;
  var aim = -0.35; // launch angle offset from straight up, steered with ← →
  var keys = {};
  var time = 0;

  // Endless walls: generated fresh forever, mirrored left/right.
  // Rows, density, steel and solid blocks grow with the wall number.
  function genWall(n) {
    var rows = Math.min(6 + Math.floor(n / 2), 9);
    var fill = Math.min(0.55 + n * 0.03, 0.88);
    var steel = Math.min(0.03 + n * 0.012, 0.16);
    var solid = n < 2 ? 0 : Math.min(0.02 + n * 0.006, 0.07);
    var map = [], breakable = 0;
    for (var r = 0; r < rows; r++) {
      var half = [];
      for (var c = 0; c < COLS / 2; c++) {
        var ch = '.';
        if (Math.random() < fill) {
          var t = Math.random();
          if (t < solid) ch = 'X';
          else if (t < solid + steel) ch = 'S';
          else ch = String(1 + Math.floor(Math.random() * COLORS.length));
        }
        half.push(ch);
        if (ch !== '.' && ch !== 'X') breakable += 2;
      }
      map.push(half.join('') + half.slice().reverse().join(''));
    }
    if (breakable < 24) return genWall(n); // never a near-empty wall
    return map;
  }
  function buildLevel(n) {
    var map = mode === 'endless' ? genWall(n) : LEVELS[n % LEVELS.length];
    bricks = [];
    map.forEach(function (row, r) {
      row.split('').forEach(function (ch, c) {
        if (ch === '.') return;
        var b = { x: LEFT + c * (BW + GAP), y: TOP + r * (BH + GAP), w: BW, h: BH, hp: 1, max: 1, kind: 'n', ci: 0, flash: 0 };
        if (ch === 'S') { b.hp = 3; b.max = 3; b.kind = 's'; }
        else if (ch === 'X') { b.hp = Infinity; b.max = Infinity; b.kind = 'x'; }
        else b.ci = (+ch - 1) % COLORS.length;
        bricks.push(b);
      });
    });
  }
  function baseSpeed() { return (330 + Math.min(level, mode === 'endless' ? 14 : 12) * (mode === 'endless' ? 14 : 16)) * MODES[mode].speed; }
  function resetBall() {
    launched = false; aim = -0.35;
    balls = [{ x: paddle.x, y: PADDLE_Y - BALL_R - 1, vx: 0, vy: 0 }];
  }
  function launch() {
    if (!playing || paused || over || launched || !balls.length) return;
    launched = true;
    var a = -Math.PI / 2 + aim, s = baseSpeed();
    balls[0].vx = Math.cos(a) * s; balls[0].vy = Math.sin(a) * s;
    sfx.launch(); setMessage('');
  }
  function saveRun() {
    if (playing && !over && mode !== 'endless') store.set('run', { mode: mode, level: level, score: score, lives: lives });
  }
  function startRun(m, resume) {
    mode = m; store.set('mode', m);
    var run = resume ? store.get('run', null) : null;
    level = run ? run.level : 0;
    score = run ? run.score : 0;
    lives = run ? run.lives : MODES[m].lives;
    paddle.w = MODES[m].paddle; paddle.wideT = 0; paddle.x = FW / 2;
    slowT = 0; drops = []; combo = 0; trail = []; particles = []; floats = [];
    buildLevel(level); resetBall();
    guardLeft = MODES[m].guard; banner = 1.6;
    playing = true; paused = false; over = false;
    saveRun(); showGame(); updateHud();
    setMessage('Tap or press Space to launch — ← → aim');
  }
  function nextLevel() {
    level++;
    var bonus = Math.round(250 * MODES[mode].mult);
    score += bonus;
    sfx.win();
    floats.push({ x: FW / 2, y: FH / 2, text: (mode === 'endless' ? 'WALL CLEAR +' : 'LEVEL CLEAR +') + bonus, color: '#ffc145', size: 26, t: 1.4 });
    buildLevel(level); drops = []; paddle.wideT = 0; paddle.w = MODES[mode].paddle; slowT = 0;
    guardLeft = MODES[mode].guard;
    resetBall(); banner = 1.6;
    saveRun(); updateHud();
    setMessage((mode === 'endless' ? 'Wall ' : 'Level ') + (level + 1) + ' — tap or press Space to launch');
  }
  function loseLife() {
    lives--;
    shake = reduced ? 0 : 10;
    sfx.lose(); combo = 0;
    if (lives <= 0) {
      over = true; playing = false;
      var prev = best(mode), rec = score > prev && score > 0;
      saveBest(mode, score);
      if (mode !== 'endless') store.del('run'); // endless never touches the campaign Continue
      sfx.over();
      showPanel(rec ? 'New record!' : 'Game over', 'Brick Breaker',
        'Score: ' + score + ' · ' + (mode === 'endless' ? 'Wall ' : 'Level ') + (level + 1) + ' · ' + MODES[mode].label + '\nBest: ' + Math.max(prev, score),
        'Play again', function () { startRun(mode, false); });
      updateHud();
      return;
    }
    drops = []; paddle.wideT = 0; paddle.w = MODES[mode].paddle; slowT = 0;
    resetBall(); saveRun(); updateHud();
    setMessage(lives + (lives === 1 ? ' life' : ' lives') + ' left — tap or press Space to launch');
  }

  function hitBrick(b) {
    if (b.kind === 'x') { b.flash = 0.15; sfx.solid(); return; }
    b.hp--; b.flash = 0.15; combo++;
    if (b.hp <= 0) {
      var pts = Math.round((b.kind === 's' ? 50 : 10) * Math.min(combo, 8) * MODES[mode].mult);
      score += pts;
      burst(b.x + b.w / 2, b.y + b.h / 2, b.kind === 's' ? '#c9d1ee' : COLORS[b.ci]);
      if (combo > 2) floats.push({ x: b.x + b.w / 2, y: b.y, text: '×' + Math.min(combo, 8), color: '#ffffff', size: 16, t: 0.8 });
      sfx.brick(combo);
      if (Math.random() < 0.13) {
        var types = ['W', 'M', 'S', 'W', 'M', 'L'];
        drops.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, type: types[Math.floor(Math.random() * types.length)] });
      }
      updateHud();
    } else sfx.steel();
  }
  function collideBricks(ball, axis) {
    for (var i = 0; i < bricks.length; i++) {
      var b = bricks[i];
      if (b.hp <= 0) continue;
      if (ball.x + BALL_R < b.x || ball.x - BALL_R > b.x + b.w || ball.y + BALL_R < b.y || ball.y - BALL_R > b.y + b.h) continue;
      if (axis === 'x') { ball.x = ball.vx > 0 ? b.x - BALL_R : b.x + b.w + BALL_R; ball.vx *= -1; }
      else { ball.y = ball.vy > 0 ? b.y - BALL_R : b.y + b.h + BALL_R; ball.vy *= -1; }
      hitBrick(b);
      return true;
    }
    return false;
  }
  function burst(x, y, color) {
    if (reduced) return;
    for (var i = 0; i < 12; i++) {
      var a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 160;
      particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, t: 0.55, color: color });
    }
  }
  function applyPower(t) {
    sfx.power();
    floats.push({ x: paddle.x, y: PADDLE_Y - 30, text: POWERS[t].label, color: POWERS[t].c, size: 18, t: 1 });
    if (t === 'W') paddle.wideT = 12;
    if (t === 'S') slowT = 9;
    if (t === 'L') lives = Math.min(lives + 1, 6);
    if (t === 'M' && launched) {
      var src = balls.slice(0, 3);
      src.forEach(function (b) {
        [-0.5, 0.5].forEach(function (ang) {
          if (balls.length >= 9) return;
          var sp = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx) + ang;
          balls.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
        });
      });
    }
    score += Math.round(25 * MODES[mode].mult);
    updateHud();
  }

  // ---- fixed-step simulation, 120 steps per second ----
  function step(dt) {
    time += dt;
    if (banner > 0) banner -= dt;
    // paddle: keyboard velocity; pointer sets x directly in the same frame
    var kdir = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    if (kdir) {
      if (!launched) aim = clamp(aim + kdir * 1.6 * dt, -1.05, 1.05);
      else paddle.x = clamp(paddle.x + kdir * 640 * dt, paddle.w / 2, FW - paddle.w / 2);
    }
    paddle.wideT = Math.max(0, paddle.wideT - dt);
    var wantW = paddle.wideT > 0 ? MODES[mode].paddle + 50 : MODES[mode].paddle;
    paddle.w += (wantW - paddle.w) * Math.min(1, dt * 8);
    paddle.x = clamp(paddle.x, paddle.w / 2, FW - paddle.w / 2);
    slowT = Math.max(0, slowT - dt);
    bricks.forEach(function (b) { b.flash = Math.max(0, b.flash - dt); });

    if (!launched) {
      if (balls.length) { balls[0].x = paddle.x; balls[0].y = PADDLE_Y - BALL_R - 1; }
    } else {
      var k = slowT > 0 ? 0.65 : 1;
      for (var i = balls.length - 1; i >= 0; i--) {
        var ball = balls[i];
        ball.x += ball.vx * k * dt;
        if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx); sfx.wall(); }
        if (ball.x > FW - BALL_R) { ball.x = FW - BALL_R; ball.vx = -Math.abs(ball.vx); sfx.wall(); }
        collideBricks(ball, 'x');
        ball.y += ball.vy * k * dt;
        if (ball.y < BALL_R + 8) { ball.y = BALL_R + 8; ball.vy = Math.abs(ball.vy); sfx.wall(); }
        collideBricks(ball, 'y');
        // never let the ball settle into a near-horizontal loop
        var sp0 = Math.hypot(ball.vx, ball.vy);
        if (sp0 > 0 && Math.abs(ball.vy) < sp0 * 0.22) {
          ball.vy = (ball.vy < 0 ? -1 : 1) * sp0 * 0.22;
          ball.vx = (ball.vx < 0 ? -1 : 1) * Math.sqrt(sp0 * sp0 - ball.vy * ball.vy);
        }
        // paddle: the angle depends on where the ball lands
        if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y && ball.y + BALL_R <= PADDLE_Y + 16 &&
            Math.abs(ball.x - paddle.x) <= paddle.w / 2 + BALL_R) {
          var off = clamp((ball.x - paddle.x) / (paddle.w / 2), -1, 1);
          var a = -Math.PI / 2 + off * 1.05;
          var sp = Math.min(Math.hypot(ball.vx, ball.vy) * 1.012, baseSpeed() * 1.45);
          ball.vx = Math.cos(a) * sp; ball.vy = Math.sin(a) * sp;
          ball.y = PADDLE_Y - BALL_R;
          combo = 0; updateHud();
          sfx.paddle();
        }
        // Gentle guard line: saves every falling ball once per level
        if (guardLeft && ball.vy > 0 && ball.y + BALL_R >= GUARD_Y) {
          ball.y = GUARD_Y - BALL_R; ball.vy = -Math.abs(ball.vy);
          guardLeft = false; combo = 0;
          sfx.guard();
          floats.push({ x: FW / 2, y: GUARD_Y - 26, text: 'GUARD SAVED YOU', color: '#7bd66b', size: 17, t: 1.2 });
          setMessage('The guard line saved the ball');
          updateHud();
        }
        if (!reduced) trail.push({ x: ball.x, y: ball.y, t: 0.22 });
        if (ball.y > FH + 20) balls.splice(i, 1);
      }
      if (!balls.length && playing && !over) loseLife();
    }
    for (var ti = trail.length - 1; ti >= 0; ti--) { trail[ti].t -= dt; if (trail[ti].t <= 0) trail.splice(ti, 1); }
    for (var pi = particles.length - 1; pi >= 0; pi--) {
      var p = particles[pi];
      p.t -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 420 * dt;
      if (p.t <= 0) particles.splice(pi, 1);
    }
    for (var fi = floats.length - 1; fi >= 0; fi--) {
      floats[fi].t -= dt; floats[fi].y -= 34 * dt;
      if (floats[fi].t <= 0) floats.splice(fi, 1);
    }
    for (var di = drops.length - 1; di >= 0; di--) {
      var d = drops[di];
      d.y += 150 * dt;
      if (d.y > PADDLE_Y - 8 && d.y < PADDLE_Y + 16 && Math.abs(d.x - paddle.x) < paddle.w / 2 + 12) {
        applyPower(d.type); drops.splice(di, 1);
      } else if (d.y > FH + 20) drops.splice(di, 1);
    }
    if (playing && !over && bricks.length && !bricks.some(function (b) { return b.hp > 0 && b.kind !== 'x'; })) nextLevel();
  }

  // ---- drawing (field coordinates, canvas scaled to fit) ----
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function shade(hex, k) {
    var n = parseInt(hex.slice(1), 16);
    var f = function (c) { return clamp(Math.round(c * (1 + k)), 0, 255); };
    return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
  }
  function draw() {
    var light = document.documentElement.getAttribute('data-theme') === 'light';
    var s = canvas.width / FW;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    if (shake > 0) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.88; if (shake < 0.4) shake = 0; }
    var g = ctx.createLinearGradient(0, 0, 0, FH);
    if (light) { g.addColorStop(0, '#e2d9fa'); g.addColorStop(1, '#b7a6ec'); }
    else { g.addColorStop(0, '#1d1545'); g.addColorStop(1, '#0a0818'); }
    ctx.fillStyle = g; ctx.fillRect(-14, -14, FW + 28, FH + 28);
    // drifting stars / specks
    for (var i = 0; i < 60; i++) {
      var sx = (i * 137.5) % FW, sy = ((i * 91.7) + (reduced ? 0 : time * (8 + (i % 5) * 4))) % FH;
      ctx.fillStyle = light ? 'rgba(60,45,140,.18)' : 'rgba(255,255,255,' + (0.12 + (i % 4) * 0.07) + ')';
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.strokeStyle = light ? 'rgba(60,45,140,.06)' : 'rgba(255,255,255,.035)';
    ctx.lineWidth = 1;
    for (var gx = 0; gx <= FW; gx += 32) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, FH); ctx.stroke(); }
    for (var gy = 0; gy <= FH; gy += 32) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(FW, gy); ctx.stroke(); }
    // side pillars with brick studs + a warm floor line: the arena is a room
    [0, FW - 14].forEach(function (px) {
      ctx.fillStyle = light ? 'rgba(76,63,133,.16)' : 'rgba(139,123,255,.16)';
      ctx.fillRect(px, 0, 14, FH);
      for (var py = 12; py < FH - 10; py += 34) {
        ctx.fillStyle = COLORS[Math.floor(py / 34) % COLORS.length];
        ctx.globalAlpha = 0.55;
        rr(px + 3, py, 8, 16, 3); ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
    ctx.fillStyle = 'rgba(255,122,69,.5)';
    ctx.fillRect(14, FH - 5, FW - 28, 3);
    // soft glow behind the brick wall
    var wg = ctx.createRadialGradient(FW / 2, 150, 30, FW / 2, 150, 300);
    wg.addColorStop(0, light ? 'rgba(255,193,69,.20)' : 'rgba(255,193,69,.13)');
    wg.addColorStop(1, 'rgba(255,193,69,0)');
    ctx.fillStyle = wg; ctx.fillRect(0, 0, FW, 420);

    // bricks
    bricks.forEach(function (b) {
      if (b.hp <= 0) return;
      var base = b.kind === 's' ? (b.hp === 3 ? '#9aa3c7' : b.hp === 2 ? '#b8bfdc' : '#d7dbef')
               : b.kind === 'x' ? '#4b4f6b' : COLORS[b.ci];
      var bg = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      bg.addColorStop(0, b.flash > 0 ? '#ffffff' : base);
      bg.addColorStop(1, b.flash > 0 ? '#ffffff' : shade(base, -0.28));
      rr(b.x, b.y, b.w, b.h, 5); ctx.fillStyle = bg; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(b.x + 4, b.y + 3, b.w - 8, 3);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (b.kind === 'n') {
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(20,16,50,.45)';
        ctx.fillText(GLYPHS[b.ci], b.x + b.w / 2, b.y + b.h / 2 + 2);
      } else if (b.kind === 's') {
        // hit pips: how many hits the steel still needs
        ctx.fillStyle = 'rgba(40,44,70,.75)';
        for (var pi2 = 0; pi2 < b.hp; pi2++) {
          ctx.beginPath(); ctx.arc(b.x + b.w / 2 + (pi2 - (b.hp - 1) / 2) * 11, b.y + b.h / 2 + 1, 3, 0, 7); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(40,44,70,.55)'; ctx.lineWidth = 1.5;
        for (var ci2 = 0; ci2 < b.max - b.hp; ci2++) {
          ctx.beginPath(); ctx.moveTo(b.x + 8 + ci2 * 13, b.y + 3); ctx.lineTo(b.x + 16 + ci2 * 13, b.y + b.h - 3); ctx.stroke();
        }
      } else {
        ctx.font = '900 13px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        ctx.fillText('✕', b.x + b.w / 2, b.y + b.h / 2 + 1);
      }
    });

    // guard line (Gentle)
    if (MODES[mode].guard) {
      ctx.save();
      ctx.strokeStyle = guardLeft ? '#7bd66b' : 'rgba(123,214,107,.25)';
      ctx.lineWidth = 3; ctx.setLineDash([9, 7]);
      ctx.beginPath(); ctx.moveTo(10, GUARD_Y); ctx.lineTo(FW - 10, GUARD_Y); ctx.stroke();
      ctx.restore();
    }
    // power-up drops
    drops.forEach(function (d) {
      var p = POWERS[d.type];
      ctx.save(); ctx.shadowColor = p.c; ctx.shadowBlur = reduced ? 0 : 12;
      rr(d.x - 27, d.y - 10, 54, 20, 10); ctx.fillStyle = p.c; ctx.fill(); ctx.restore();
      ctx.font = '900 10.5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#14102e'; ctx.fillText(p.label, d.x, d.y + 1);
    });
    // launch guide
    if (playing && !launched && balls.length && banner <= 0) {
      var a = -Math.PI / 2 + aim;
      ctx.save();
      ctx.strokeStyle = light ? 'rgba(60,45,140,.65)' : 'rgba(255,255,255,.65)';
      ctx.lineWidth = 2.5; ctx.setLineDash([2, 8]); ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(balls[0].x, balls[0].y);
      ctx.lineTo(balls[0].x + Math.cos(a) * 74, balls[0].y + Math.sin(a) * 74);
      ctx.stroke(); ctx.restore();
    }
    // paddle
    ctx.save();
    ctx.shadowColor = '#ff7a45'; ctx.shadowBlur = reduced ? 0 : 16;
    var pg = ctx.createLinearGradient(0, PADDLE_Y, 0, PADDLE_Y + 14);
    pg.addColorStop(0, '#ffb07a'); pg.addColorStop(1, '#ff5d2a');
    rr(paddle.x - paddle.w / 2, PADDLE_Y, paddle.w, 14, 7); ctx.fillStyle = pg; ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.fillRect(paddle.x - 1.5, PADDLE_Y + 3, 3, 8);
    ctx.fillStyle = '#fff6e8';
    ctx.beginPath(); ctx.arc(paddle.x - paddle.w / 2 + 7, PADDLE_Y + 7, 3, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(paddle.x + paddle.w / 2 - 7, PADDLE_Y + 7, 3, 0, 7); ctx.fill();
    // trail and balls
    trail.forEach(function (t) {
      ctx.globalAlpha = Math.max(0, t.t * 1.5);
      ctx.fillStyle = slowT > 0 ? '#7bd66b' : '#ffcf9e';
      ctx.beginPath(); ctx.arc(t.x, t.y, BALL_R * t.t * 2.6, 0, 7); ctx.fill();
    });
    ctx.globalAlpha = 1;
    balls.forEach(function (b) {
      ctx.save(); ctx.shadowColor = '#ffffff'; ctx.shadowBlur = reduced ? 0 : 13;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(b.x, b.y, BALL_R, 0, 7); ctx.fill();
      ctx.strokeStyle = '#e85d24'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#ff7a45';
      ctx.beginPath(); ctx.arc(b.x - 2, b.y - 2, 2.2, 0, 7); ctx.fill();
    });
    // particles and floating text
    particles.forEach(function (p) {
      ctx.globalAlpha = Math.max(0, p.t * 1.6);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
    });
    ctx.globalAlpha = 1;
    floats.forEach(function (f) {
      ctx.globalAlpha = Math.min(1, f.t);
      ctx.font = '900 ' + f.size + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
    });
    ctx.globalAlpha = 1;
    if (banner > 0 && playing) {
      ctx.globalAlpha = Math.min(1, banner);
      ctx.font = '900 40px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = light ? '#241b4d' : '#ffffff';
      ctx.fillText((mode === 'endless' ? 'WALL ' : 'LEVEL ') + (level + 1), FW / 2, FH * 0.58);
      ctx.globalAlpha = 1;
    }
  }

  // ---- canvas sizing ----
  function resize() {
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(240, Math.round(r.width * dpr));
    canvas.height = Math.round(canvas.width * FH / FW);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('pewplay-theme', function () { if (!playing) draw(); });

  // ---- main loop: accumulate real time, simulate at 120 Hz ----
  var last = 0, acc = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!last) last = ts;
    var dt = Math.min((ts - last) / 1000, 0.1);
    last = ts;
    if (playing && !paused && !over) {
      acc += dt;
      var h = 1 / 120, n = 0;
      while (acc >= h && n < 16) { step(h); acc -= h; n++; }
      if (n === 16) acc = 0;
    }
    if (!$('stage').classList.contains('hidden')) draw();
  }
  requestAnimationFrame(frame);

  // ---- UI ----
  function setMessage(t) { $('message').textContent = t; }
  function updateHud() {
    $('sb-score').textContent = score;
    $('sb-best').textContent = 'BEST ' + Math.max(best(mode), score);
    $('sb-combo').textContent = combo > 2 ? 'COMBO \u00d7' + Math.min(combo, 8) : 'COMBO \u2014';
    var hearts = '';
    for (var i = 0; i < lives; i++) hearts += '\u2665';
    $('sb-lives').textContent = hearts || '\u2014';
    $('hud-mode-name').textContent = mode === 'turbo' ? 'Turbo \u00d71.5' : MODES[mode].label;
    $('hud-mode-sub').textContent = mode === 'endless'
      ? 'Wall ' + (level + 1) + ' \u00b7 generated forever'
      : 'Level ' + (level + 1) + ' of 10' + (MODES[mode].guard ? ' \u00b7 guard ' + (guardLeft ? 'ready' : 'used') : '');
  }
  function showGame() {
    $('start').classList.add('hidden');
    $('overlay').classList.add('hidden');
    $('hud-mode').classList.remove('hidden');
    $('scoreboard').classList.remove('hidden');
    $('hint-line').classList.remove('hidden');
    $('stage').classList.remove('hidden');
    resize();
  }
  function showStart() {
    playing = false; paused = false;
    $('hud-mode').classList.add('hidden');
    $('scoreboard').classList.add('hidden');
    $('hint-line').classList.add('hidden');
    $('stage').classList.add('hidden');
    $('overlay').classList.add('hidden');
    $('start').classList.remove('hidden');
    var run = store.get('run', null);
    if (run && MODES[run.mode]) {
      $('continue-row').classList.remove('hidden');
      $('btn-continue').textContent = 'Continue · ' + MODES[run.mode].label + ' · Level ' + (run.level + 1) + ' · ★ ' + run.score;
    } else $('continue-row').classList.add('hidden');
    var parts = [];
    ['gentle', 'classic', 'turbo', 'endless'].forEach(function (m) {
      if (best(m) > 0) parts.push(MODES[m].label + ' best ' + best(m));
    });
    $('record').textContent = parts.join(' · ');
  }
  var panelAction = null;
  function showPanel(eyebrow, title, text, primary, action) {
    $('ov-title').textContent = eyebrow;
    $('ov-name').textContent = title;
    $('ov-text').textContent = text;
    $('ov-primary').textContent = primary;
    panelAction = action;
    $('overlay').classList.remove('hidden');
    $('ov-primary').focus();
  }
  function pauseGame() {
    if (!playing || paused || over) return;
    paused = true;
    showPanel('Paused', 'Brick Breaker',
      'Score: ' + score + ' · ' + (mode === 'endless' ? 'Wall ' : 'Level ') + (level + 1) + ' · ' + lives + (lives === 1 ? ' life' : ' lives'),
      'Resume', function () { paused = false; $('overlay').classList.add('hidden'); });
  }
  $('ov-primary').addEventListener('click', function () { if (panelAction) panelAction(); });
  $('ov-secondary').addEventListener('click', function () { saveRun(); showStart(); });
  $('btn-pause').addEventListener('click', pauseGame);
  $('btn-gentle').addEventListener('click', function () { startRun('gentle', false); });
  $('btn-classic').addEventListener('click', function () { startRun('classic', false); });
  $('btn-turbo').addEventListener('click', function () { startRun('turbo', false); });
  $('btn-endless').addEventListener('click', function () { startRun('endless', false); });
  $('btn-continue').addEventListener('click', function () {
    var run = store.get('run', null);
    if (run && MODES[run.mode]) startRun(run.mode, true);
  });
  function refreshSound() {
    $('btn-sound').setAttribute('aria-pressed', String(!muted));
    $('btn-sound').setAttribute('aria-label', muted ? 'Sound off' : 'Sound on');
  }
  $('btn-sound').addEventListener('click', function () {
    muted = !muted; store.set('muted', muted); refreshSound();
    if (!muted) sfx.paddle();
  });
  refreshSound();

  // ---- fullscreen: red button inside the game, also in the menu ----
  // Safari iPhone has no element fullscreen: the button stays hidden.
  // If the request is refused (iframe without allowfullscreen) it hides.
  var btnFs = $('btn-fullscreen');
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    var el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  btnFs.addEventListener('click', function () {
    btnFs.blur();
    try {
      var pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        var el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(function () { btnFs.classList.add('hidden'); });
    } catch (err) { btnFs.classList.add('hidden'); }
  });
  // keep Space for launching, never for re-pressing a focused button
  ['btn-pause', 'btn-sound', 'btn-gentle', 'btn-classic', 'btn-turbo', 'btn-endless', 'btn-continue', 'ov-primary', 'ov-secondary'].forEach(function (id) {
    $(id).addEventListener('click', function () { this.blur(); });
  });

  // ---- input: mouse absolute, touch relative (finger never covers the
  //      paddle), keyboard velocity; a short tap launches ----
  var drag = null;
  function fieldX(clientX) {
    var r = canvas.getBoundingClientRect();
    return (clientX - r.left) / r.width * FW;
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (!playing || paused || over) return;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    drag = { id: e.pointerId, type: e.pointerType, x: e.clientX, t: performance.now(), moved: 0 };
    if (e.pointerType === 'mouse') paddle.x = clamp(fieldX(e.clientX), paddle.w / 2, FW - paddle.w / 2);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!playing || paused || over) return;
    if (e.pointerType === 'mouse') {
      paddle.x = clamp(fieldX(e.clientX), paddle.w / 2, FW - paddle.w / 2);
    } else if (drag && drag.id === e.pointerId) {
      var r = canvas.getBoundingClientRect();
      var dx = (e.clientX - drag.x) / r.width * FW * 1.35;
      drag.moved += Math.abs(e.clientX - drag.x);
      drag.x = e.clientX;
      paddle.x = clamp(paddle.x + dx, paddle.w / 2, FW - paddle.w / 2);
    }
  });
  function pointerEnd(e) {
    if (!drag || drag.id !== e.pointerId) return;
    var tap = performance.now() - drag.t < 300 && drag.moved < 12;
    drag = null;
    if (tap) launch();
  }
  canvas.addEventListener('pointerup', pointerEnd);
  canvas.addEventListener('pointercancel', function () { drag = null; });

  window.addEventListener('keydown', function (e) {
    if (['ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0 && playing) e.preventDefault();
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') launch();
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.code === 'Escape' && fsElement()) return; // Esc exits fullscreen, no pause
      if (paused) { paused = false; $('overlay').classList.add('hidden'); }
      else pauseGame();
    }
    if (e.code === 'KeyM') $('btn-sound').click();
  });
  window.addEventListener('keyup', function (e) { keys[e.code] = false; });
  document.addEventListener('visibilitychange', function () { if (document.hidden) pauseGame(); });

  // ---- screenshot / test hook: arrange a scene, read the state ----
  window.__brickBreaker = {
    state: function () {
      return {
        playing: playing, paused: paused, over: over, mode: mode,
        level: level, score: score, lives: lives, combo: combo,
        launched: launched, guardLeft: guardLeft,
        balls: balls.length, drops: drops.length,
        bricksLeft: bricks.filter(function (b) { return b.hp > 0 && b.kind !== 'x'; }).length,
        paddleX: Math.round(paddle.x), paddleW: Math.round(paddle.w),
        ball: balls.length ? { x: Math.round(balls[0].x), y: Math.round(balls[0].y) } : null
      };
    },
    arrange: function (n) {
      var conf = [
        { mode: 'classic', level: 0, score: 0, broken: 5 },
        { mode: 'classic', level: 4, score: 1240, broken: 5, drop: 'M' },
        { mode: 'turbo', level: 7, score: 3870, broken: 14, multi: 3, wide: true, drop: 'W' },
        { mode: 'gentle', level: 2, score: 820, broken: 6, drop: 'S' }
      ][n] || {};
      startRun(conf.mode || 'classic', false);
      level = conf.level || 0; score = conf.score || 0;
      buildLevel(level); guardLeft = MODES[mode].guard;
      var count = 0;
      bricks.forEach(function (b, i) {
        if (b.kind === 'n' && count < (conf.broken || 0) && i % 3 === 0) { b.hp = 0; count++; }
      });
      paddle.x = n === 2 ? 200 : 260;
      if (conf.wide) { paddle.wideT = 8; paddle.w = MODES[mode].paddle + 50; }
      launched = true; banner = 0;
      balls = [{ x: 250, y: 420, vx: 140, vy: -260 }];
      if (conf.multi) {
        balls = [
          { x: 150, y: 380, vx: 160, vy: -240 },
          { x: 310, y: 300, vx: -180, vy: -220 },
          { x: 230, y: 500, vx: 120, vy: -300 }
        ];
      }
      drops = conf.drop ? [{ x: 140, y: 470, type: conf.drop }] : [];
      trail = [];
      balls.forEach(function (b) {
        for (var k2 = 1; k2 < 6; k2++) trail.push({ x: b.x - k2 * 6, y: b.y + k2 * 9, t: 0.22 - k2 * 0.03 });
      });
      burst(240, 220, '#ffc145');
      setMessage('');
      updateHud(); draw();
    },
    clearBricks: function () {
      bricks.forEach(function (b) { if (b.kind !== 'x') b.hp = 0; });
    },
    dropBall: function () {
      launched = true;
      balls = [{ x: 60, y: FH - 30, vx: 0, vy: 300 }];
      paddle.x = FW - 60;
    }
  };

  buildLevel(7); // backdrop bricks behind the start screen stage
  showStart();
})();
