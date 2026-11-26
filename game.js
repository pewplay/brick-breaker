// ================================================================
//  BRICK BREAKER — PewPlay
//  @bg #0d0b1f
//  @accent #ff7a45
//  Area di gioco 480×640 scalata e centrata. 10 livelli disegnati,
//  mattoni resistenti, potenziamenti, 3 vite.
// ================================================================
(function () {
  'use strict';
  const { clamp, rand, sfx, store } = PP;

  const GAME_ID = 'brick-breaker';
  const FW = 480, FH = 640;
  const COLS = 10, BW = 44, BH = 20, GAP = 2, TOP = 70, LEFT = (FW - COLS * BW - (COLS - 1) * GAP) / 2;
  const PADDLE_Y = 596, BALL_R = 7;
  const COLORS = ['#ff4d6d', '#ff7a45', '#ffc145', '#7bd66b', '#38c6f4', '#8b7bff', '#e46bff'];

  // . vuoto · 1-7 colore · 2 colpi = maiuscola? usiamo 'S' acciaio (3 colpi) e 'X' indistruttibile
  const LEVELS = [
    ['..........', '1111111111', '2222222222', '3333333333', '4444444444', '5555555555'],
    ['1........1', '22......22', '333....333', '4444..4444', '5555555555', '.66666666.', '..777777..'],
    ['5555555555', '5........5', '5.333333.5', '5.3SSSS3.5', '5.333333.5', '5........5', '5555555555'],
    ['1.2.3.4.5.', '.1.2.3.4.5', '1.2.3.4.5.', '.1.2.3.4.5', '1.2.3.4.5.', '.1.2.3.4.5'],
    ['....SS....', '...S11S...', '..S1221S..', '.S123321S.', 'S12344321S', '.S123321S.', '..S1221S..', '...S11S...'],
    ['X........X', '7777777777', '6666666666', '..XX..XX..', '5555555555', '4444444444', '3333333333'],
    ['1111111111', '2S2S2S2S2S', '3333333333', 'S4S4S4S4S4', '5555555555', '6S6S6S6S6S', '7777777777'],
    ['.77....77.', '7667..7667', '7556776557', '7445665447', '.74455447.', '..743347..', '...7227...', '....77....'],
    ['SSSSSSSSSS', '1111111111', 'X2222222X.', '3333333333', '.X4444444X', '5555555555', 'SSSSSSSSSS'],
    ['5.5.5.5.5.', 'S4S4S4S4S4', '3X3X3X3X3X', '2222222222', '1S1S1S1S1S', '7777777777', 'X666666X66', '5555555555'],
  ];
  const POWERS = { W: { c: '#38c6f4', label: 'WIDE' }, M: { c: '#e46bff', label: 'MULTI' }, S: { c: '#7bd66b', label: 'SLOW' }, L: { c: '#ff4d6d', label: '+1' } };

  let view = PP.fit(FW, FH);
  let level = 0, score = 0, lives = 3;
  let bricks = [], balls = [], drops = [], trail = [];
  let paddle = { x: FW / 2, w: 86, target: FW / 2, wideT: 0 };
  let slowT = 0, launched = false, levelBanner = 0, combo = 0;
  let pointerActive = false;

  const best = () => store.get('best', 0);

  function buildLevel(n) {
    const map = LEVELS[n % LEVELS.length];
    bricks = [];
    map.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === '.') return;
      const x = LEFT + c * (BW + GAP), y = TOP + r * (BH + GAP);
      let hp = 1, color = COLORS[(+ch - 1) % COLORS.length], kind = 'n';
      if (ch === 'S') { hp = 3; color = '#9aa3c7'; kind = 's'; }
      if (ch === 'X') { hp = Infinity; color = '#4b4f6b'; kind = 'x'; }
      bricks.push({ x, y, w: BW, h: BH, hp, max: hp, color, kind, flash: 0 });
    }));
  }

  function baseSpeed() { return 330 + Math.min(level, 12) * 16; }
  function resetBall() {
    launched = false;
    balls = [{ x: paddle.x, y: PADDLE_Y - BALL_R - 1, vx: 0, vy: 0 }];
  }
  function launch() {
    if (launched) return;
    launched = true;
    const a = rand(-0.45, 0.45) - Math.PI / 2;
    const s = baseSpeed();
    balls[0].vx = Math.cos(a) * s; balls[0].vy = Math.sin(a) * s;
    sfx.tone(440, 0.08, 'square', 0.1, 660);
  }

  function start() {
    level = 0; score = 0; lives = 3;
    paddle.w = 86; paddle.wideT = 0; paddle.x = paddle.target = FW / 2;
    slowT = 0; drops = []; combo = 0;
    buildLevel(0); resetBall(); levelBanner = 1.6;
  }

  function nextLevel() {
    level++;
    score += 250;
    sfx.win();
    PP.floatText('LEVEL CLEAR +250', toScreenX(FW / 2), toScreenY(FH / 2), '#ffc145', 26);
    buildLevel(level); drops = []; paddle.wideT = 0; paddle.w = 86; slowT = 0;
    resetBall(); levelBanner = 1.6;
  }

  const toScreenX = x => view.x + x * view.s;
  const toScreenY = y => view.y + y * view.s;

  function hitBrick(b, ball) {
    if (b.kind === 'x') { b.flash = 0.15; sfx.tone(180, 0.05, 'square', 0.06); return; }
    b.hp--; b.flash = 0.15;
    combo++;
    if (b.hp <= 0) {
      const pts = (b.kind === 's' ? 50 : 10) * Math.min(combo, 8);
      score += pts;
      PP.burst(toScreenX(b.x + b.w / 2), toScreenY(b.y + b.h / 2), [b.color, '#fff'], 12, 180 * view.s, 3 * view.s, 0.6, 400 * view.s);
      if (combo > 2) PP.floatText(`x${Math.min(combo, 8)}`, toScreenX(b.x + b.w / 2), toScreenY(b.y), '#fff', 16);
      sfx.tone(300 + Math.min(combo, 12) * 45, 0.07, 'triangle', 0.14);
      if (Math.random() < 0.13) {
        const type = PP.pick(['W', 'M', 'S', 'W', 'M', 'L']);
        drops.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, type });
      }
    } else {
      b.color = b.hp === 2 ? '#b8bfdc' : '#d7dbef';
      sfx.tone(820, 0.05, 'square', 0.08);
    }
  }

  function collideBricks(ball, axis) {
    for (const b of bricks) {
      if (b.hp <= 0) continue;
      if (ball.x + BALL_R < b.x || ball.x - BALL_R > b.x + b.w || ball.y + BALL_R < b.y || ball.y - BALL_R > b.y + b.h) continue;
      if (axis === 'x') { ball.x = ball.vx > 0 ? b.x - BALL_R : b.x + b.w + BALL_R; ball.vx *= -1; }
      else { ball.y = ball.vy > 0 ? b.y - BALL_R : b.y + b.h + BALL_R; ball.vy *= -1; }
      hitBrick(b, ball);
      return true;
    }
    return false;
  }

  function update(dt) {
    if (levelBanner > 0) levelBanner -= dt;
    // racchetta
    const kdir = (PP.keys.ArrowRight || PP.keys.KeyD ? 1 : 0) - (PP.keys.ArrowLeft || PP.keys.KeyA ? 1 : 0);
    if (kdir) { paddle.target = paddle.x + kdir * 620 * dt; pointerActive = false; }
    paddle.wideT = Math.max(0, paddle.wideT - dt);
    const wantW = paddle.wideT > 0 ? 136 : 86;
    paddle.w += (wantW - paddle.w) * Math.min(1, dt * 8);
    paddle.target = clamp(paddle.target, paddle.w / 2, FW - paddle.w / 2);
    paddle.x += (paddle.target - paddle.x) * Math.min(1, dt * 22);
    slowT = Math.max(0, slowT - dt);
    for (const b of bricks) b.flash = Math.max(0, b.flash - dt);

    if (!launched) { balls[0].x = paddle.x; balls[0].y = PADDLE_Y - BALL_R - 1; }
    else {
      const k = slowT > 0 ? 0.65 : 1;
      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        const steps = 4;
        for (let s = 0; s < steps; s++) {
          ball.x += ball.vx * k * dt / steps;
          if (ball.x < BALL_R) { ball.x = BALL_R; ball.vx = Math.abs(ball.vx); sfx.tone(260, 0.03, 'sine', 0.05); }
          if (ball.x > FW - BALL_R) { ball.x = FW - BALL_R; ball.vx = -Math.abs(ball.vx); sfx.tone(260, 0.03, 'sine', 0.05); }
          collideBricks(ball, 'x');
          ball.y += ball.vy * k * dt / steps;
          if (ball.y < BALL_R + 40) { ball.y = BALL_R + 40; ball.vy = Math.abs(ball.vy); sfx.tone(260, 0.03, 'sine', 0.05); }
          collideBricks(ball, 'y');
          // racchetta: l'angolo dipende da dove la palla tocca
          if (ball.vy > 0 && ball.y + BALL_R >= PADDLE_Y && ball.y + BALL_R <= PADDLE_Y + 14 && Math.abs(ball.x - paddle.x) <= paddle.w / 2 + BALL_R) {
            const off = clamp((ball.x - paddle.x) / (paddle.w / 2), -1, 1);
            const a = -Math.PI / 2 + off * 1.05;
            const sp = Math.min(Math.hypot(ball.vx, ball.vy) * 1.012, baseSpeed() * 1.45);
            ball.vx = Math.cos(a) * sp; ball.vy = Math.sin(a) * sp;
            ball.y = PADDLE_Y - BALL_R;
            combo = 0;
            sfx.tone(520, 0.05, 'square', 0.09);
          }
        }
        trail.push({ x: ball.x, y: ball.y, t: 0.25 });
        if (ball.y > FH + 20) balls.splice(i, 1);
      }
      if (!balls.length) loseLife();
    }
    for (let i = trail.length - 1; i >= 0; i--) { trail[i].t -= dt; if (trail[i].t <= 0) trail.splice(i, 1); }

    // potenziamenti che cadono
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += 150 * dt;
      if (d.y > PADDLE_Y - 8 && d.y < PADDLE_Y + 16 && Math.abs(d.x - paddle.x) < paddle.w / 2 + 12) {
        applyPower(d.type); drops.splice(i, 1);
      } else if (d.y > FH + 20) drops.splice(i, 1);
    }

    if (!bricks.some(b => b.hp > 0 && b.kind !== 'x')) nextLevel();
  }

  function applyPower(t) {
    sfx.chord([700, 900, 1200], 0.12, 'triangle', 0.12, 0.04);
    PP.floatText(POWERS[t].label, toScreenX(paddle.x), toScreenY(PADDLE_Y - 30), POWERS[t].c, 18);
    if (t === 'W') paddle.wideT = 12;
    if (t === 'S') slowT = 9;
    if (t === 'L') lives = Math.min(lives + 1, 6);
    if (t === 'M' && launched) {
      const src = balls.slice(0, 3);
      for (const b of src) for (const ang of [-0.5, 0.5]) {
        const sp = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx) + ang;
        balls.push({ x: b.x, y: b.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
      }
    }
    score += 25;
  }

  function loseLife() {
    lives--;
    PP.shake = 12;
    sfx.noise(0.3, 0.25, 600);
    if (lives <= 0) {
      const b = best(); const rec = score > b;
      if (rec) store.set('best', score);
      sfx.lose();
      PP.over(rec && score > 0 ? 'New record!' : 'Game over', `Score: ${score} · Level ${level + 1}\nBest: ${Math.max(b, score)}`);
      return;
    }
    drops = []; paddle.wideT = 0; slowT = 0; combo = 0;
    resetBall();
  }

  // ── DISEGNO ──────────────────────────────────────
  function drawBackground(ctx, W, H) {
    ctx.fillStyle = PP.vgrad(0, H, '#151033', '#07060f');
    ctx.fillRect(0, 0, W, H);
    // stelle che scorrono
    for (let i = 0; i < 60; i++) {
      const x = (i * 137.5) % W, y = ((i * 91.7) + PP.time * (8 + (i % 5) * 4)) % H;
      ctx.fillStyle = `rgba(255,255,255,${0.15 + (i % 4) * 0.08})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  function draw(ctx, W, H) {
    view = PP.fit(FW, FH, 6);
    drawBackground(ctx, W, H);
    ctx.save();
    ctx.translate(view.x, view.y);
    ctx.scale(view.s, view.s);
    // campo
    PP.rr(0, 0, FW, FH, 18);
    ctx.fillStyle = 'rgba(10,8,26,.85)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,122,69,.35)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save(); PP.rr(0, 0, FW, FH, 18); ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.035)'; ctx.lineWidth = 1;
    for (let x = 0; x < FW; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, FH); ctx.stroke(); }
    for (let y = 0; y < FH; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(FW, y); ctx.stroke(); }
    ctx.restore();

    if (PP.state !== 'menu') {
      // HUD dentro al campo
      PP.text(`${score}`, 18, 22, 22, '#fff', 'left', 800);
      PP.text(`LEVEL ${level + 1}`, FW / 2, 22, 14, 'rgba(255,255,255,.7)', 'center', 700);
      for (let i = 0; i < lives; i++) PP.circle(FW - 20 - i * 18, 22, 6, '#ff7a45');
      ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(12, 40, FW - 24, 1);
    }

    // mattoni
    for (const b of (PP.state === 'menu' ? menuBricks() : bricks)) {
      if (b.hp <= 0) continue;
      const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      g.addColorStop(0, b.flash > 0 ? '#fff' : b.color);
      g.addColorStop(1, b.flash > 0 ? '#fff' : shade(b.color, -0.25));
      PP.rr(b.x, b.y, b.w, b.h, 5); ctx.fillStyle = g; ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(b.x + 4, b.y + 3, b.w - 8, 3);
      if (b.kind === 's') { ctx.strokeStyle = 'rgba(40,44,70,.6)'; ctx.lineWidth = 1.5; for (let i = 0; i < b.max - b.hp; i++) { ctx.beginPath(); ctx.moveTo(b.x + 10 + i * 12, b.y + 4); ctx.lineTo(b.x + 18 + i * 12, b.y + b.h - 4); ctx.stroke(); } }
      if (b.kind === 'x') { ctx.fillStyle = 'rgba(255,255,255,.18)'; for (const dx of [8, b.w - 8]) PP.circle(b.x + dx, b.y + b.h / 2, 2.5, 'rgba(255,255,255,.25)'); }
    }

    if (PP.state !== 'menu') {
      for (const d of drops) {
        const p = POWERS[d.type];
        ctx.save(); ctx.shadowColor = p.c; ctx.shadowBlur = 12;
        PP.rr(d.x - 20, d.y - 9, 40, 18, 9); ctx.fillStyle = p.c; ctx.fill(); ctx.restore();
        PP.text(p.label, d.x, d.y + 1, 10, '#0d0b1f', 'center', 900);
      }
      // racchetta
      ctx.save();
      ctx.shadowColor = '#ff7a45'; ctx.shadowBlur = 18;
      const pg = ctx.createLinearGradient(0, PADDLE_Y, 0, PADDLE_Y + 14);
      pg.addColorStop(0, '#ffb07a'); pg.addColorStop(1, '#ff5d2a');
      PP.rr(paddle.x - paddle.w / 2, PADDLE_Y, paddle.w, 14, 7); ctx.fillStyle = pg; ctx.fill();
      ctx.restore();
      // scia e palle
      for (const t of trail) { ctx.globalAlpha = t.t * 1.6; PP.circle(t.x, t.y, BALL_R * t.t * 3, slowT > 0 ? '#7bd66b' : '#ffcf9e'); }
      ctx.globalAlpha = 1;
      for (const b of balls) {
        ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = 14;
        PP.circle(b.x, b.y, BALL_R, '#fff'); ctx.restore();
      }
      if (!launched && levelBanner <= 0) PP.text(pointerActive ? 'Tap to launch' : 'Tap or press Space to launch', FW / 2, PADDLE_Y - 60, 15, 'rgba(255,255,255,.75)', 'center', 600);
      if (levelBanner > 0) {
        ctx.globalAlpha = Math.min(1, levelBanner);
        PP.text(`LEVEL ${level + 1}`, FW / 2, FH * 0.58, 40, '#fff', 'center', 900);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
    PP.drawFx();
  }

  let menuCache = null;
  function menuBricks() {
    if (!menuCache) { const keep = bricks; buildLevel(7); menuCache = bricks; bricks = keep; }
    return menuCache;
  }

  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const f = c => clamp(Math.round(c * (1 + k)), 0, 255);
    return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
  }

  // ── INPUT ────────────────────────────────────────
  const toField = p => (p.x - view.x) / view.s;
  function pointerDown(p) { pointerActive = true; paddle.target = toField(p); if (!launched) launch(); }
  function pointerMove(p) { if (p.type === 'mouse' || pointerActive) { pointerActive = true; paddle.target = toField(p); } }
  function keyDown(code) { if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') launch(); }

  function demo(n) {
    level = [0, 4, 7, 2][n];
    buildLevel(level);
    score = [0, 1240, 3870, 820][n];
    levelBanner = 0;
    // un po' di mattoni già rotti
    bricks.forEach((b, i) => { if (b.kind === 'n' && ((i * 7) % 5 === 0 || (n === 2 && i % 3 === 0))) b.hp = 0; });
    launched = true;
    paddle.x = paddle.target = n === 2 ? 200 : 260;
    if (n === 1) { balls = [{ x: 250, y: 420, vx: 0, vy: 0 }]; drops = [{ x: 140, y: 470, type: 'M' }]; }
    if (n === 2) { balls = [{ x: 150, y: 380, vx: 0, vy: 0 }, { x: 310, y: 300, vx: 0, vy: 0 }, { x: 230, y: 500, vx: 0, vy: 0 }]; paddle.wideT = 8; paddle.w = 136; drops = [{ x: 360, y: 430, type: 'W' }]; }
    if (n === 3) { balls = [{ x: 300, y: 260, vx: 0, vy: 0 }]; drops = [{ x: 90, y: 400, type: 'S' }]; }
    for (const b of balls) for (let k = 1; k < 6; k++) trail.push({ x: b.x - k * 6, y: b.y + k * 9, t: 0.25 - k * 0.035 });
    PP.burst(toScreenX(240), toScreenY(220), COLORS, 26, 160 * view.s, 3 * view.s, 1.2, 0);
    // ferma il movimento per la foto
    balls.forEach(b => { b.vx = 0; b.vy = 0; });
  }

  function icon(c, s) {
    const g = c.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0, '#1d1545'); g.addColorStop(1, '#0a0818');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
    const bw = s * 0.12, bh = s * 0.055;
    const rows = ['#ff4d6d', '#ffc145', '#38c6f4'];
    rows.forEach((col, r) => {
      for (let i = 0; i < 5; i++) {
        if (r === 2 && i === 3) continue;
        c.fillStyle = col;
        c.beginPath(); c.roundRect(s * 0.19 + i * (bw + s * 0.01), s * 0.26 + r * (bh + s * 0.012), bw, bh, 6); c.fill();
      }
    });
    c.shadowColor = '#ff7a45'; c.shadowBlur = 30;
    c.fillStyle = '#ff7a45'; c.beginPath(); c.roundRect(s * 0.3, s * 0.72, s * 0.4, s * 0.05, 14); c.fill();
    c.shadowColor = '#fff'; c.shadowBlur = 24;
    c.fillStyle = '#fff'; c.beginPath(); c.arc(s * 0.56, s * 0.56, s * 0.04, 0, 7); c.fill();
  }

  PP.run({
    id: GAME_ID,
    title: 'Brick Breaker',
    intro: 'Bounce the ball, smash every brick and catch the power-ups.\nMove with mouse, finger or arrow keys.',
    bestText: () => `Best: ${best()}`,
    pauseText: () => `Score: ${score} · Level ${level + 1}`,
    start, update, draw, pointerDown, pointerMove, keyDown, demo, icon,
  });
})();
