/* ========================================================
   贪吃蛇·打嗝版 + 四大新机制 (原生 JS 版本)
   - 系统故障与病毒
   - 惯性“打滑”
   - 断尾求生
   - 动态陷阱
   ======================================================== */

(function () {
  'use strict';

  // ---- DOM 元素 ----
  const canvas      = document.getElementById('game-canvas');
  const ctx         = canvas.getContext('2d');
  const scoreEl     = document.getElementById('score');
  const highScoreEl = document.getElementById('high-score');
  const fullnessFill= document.getElementById('fullness-fill');
  const overlay     = document.getElementById('overlay');
  const overlayTitle= document.getElementById('overlay-title');
  const overlayDesc = document.getElementById('overlay-desc');
  const btnStart    = document.getElementById('btn-start');
  const canvasFrame = document.getElementById('canvas-frame');
  const burpToast   = document.getElementById('burp-toast');

  // ---- 常量 ----
  const GRID   = 20;                     // 格子大小
  const COLS   = canvas.width  / GRID;
  const ROWS   = canvas.height / GRID;
  const BURP_THRESHOLD = 5;
  const BASE_SPEED     = 130;
  const MIN_SPEED      = 55;

  // ---- 方向 ----
  const DIR = {
    UP:    { x:  0, y: -1 },
    DOWN:  { x:  0, y:  1 },
    LEFT:  { x: -1, y:  0 },
    RIGHT: { x:  1, y:  0 },
  };

  // ---- 状态 ----
  let snake, direction, nextDirection, food, score, highScore;
  let fullness, isBurping, burpStepsLeft;
  let speed, loopTimer;
  let running = false;
  let foodGlow = 0, foodGlowDir = 1;

  // 新四大特性状态
  let glitchFood = null;
  let glitchTimer = 0;
  let obstacles = [];
  let traps = [];
  let turnCooldown = 0;

  highScore = parseInt(localStorage.getItem('snake_hi') || '0', 10);
  highScoreEl.textContent = highScore;

  function initGame() {
    const startX = Math.floor(COLS / 2);
    const startY = Math.floor(ROWS / 2);
    snake = [
      { x: startX,     y: startY },
      { x: startX - 1, y: startY },
      { x: startX - 2, y: startY },
    ];
    direction     = DIR.RIGHT;
    nextDirection = DIR.RIGHT;
    score         = 0;
    fullness      = 0;
    isBurping     = false;
    burpStepsLeft = 0;
    speed         = BASE_SPEED;
    scoreEl.textContent = '0';
    
    glitchFood    = null;
    glitchTimer   = 0;
    obstacles     = [];
    traps         = [];
    turnCooldown  = 0;
    document.body.classList.remove('glitchActive');

    updateFullnessBar();
    spawnFood();
  }

  function spawnFood() {
    let pos;
    do {
      pos = { x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS) };
    } while (
      snake.some(s => s.x === pos.x && s.y === pos.y) ||
      obstacles.some(o => o.x === pos.x && o.y === pos.y)
    );
    food = pos;
  }

  function spawnGlitchFood() {
    let pos;
    do {
      pos = { x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS) };
    } while (
      snake.some(s => s.x === pos.x && s.y === pos.y) ||
      obstacles.some(o => o.x === pos.x && o.y === pos.y) ||
      (pos.x === food.x && pos.y === food.y)
    );
    glitchFood = pos;
  }

  function gameLoop() {
    update();
    draw();
    if (running) {
      loopTimer = setTimeout(gameLoop, speed);
    }
  }

  function update() {
    // 动态陷阱 (Traps)
    traps = traps.map(t => { t.timer--; return t; }).filter(t => t.timer > 0);
    if (Math.random() < 0.02 && traps.length < 3) {
      traps.push({
        x: Math.floor(Math.random() * COLS), y: Math.floor(Math.random() * ROWS),
        state: 'warning', timer: 45
      });
    }
    traps.forEach(t => { if (t.timer <= 30) t.state = 'active'; });

    // 故障病毒 (Glitch)
    if (glitchTimer > 0) {
      glitchTimer--;
      if (glitchTimer === 0) document.body.classList.remove('glitchActive');
    }
    if (!glitchFood && Math.random() < 0.015) {
      spawnGlitchFood();
    }

    // 打嗝干扰转向
    if (isBurping && burpStepsLeft > 0) {
      burpStepsLeft--;
      if (Math.random() < 0.5) {
        const dirs = [DIR.UP, DIR.DOWN, DIR.LEFT, DIR.RIGHT];
        const valid = dirs.filter(d => !(d.x === -direction.x && d.y === -direction.y));
        nextDirection = valid[Math.floor(Math.random() * valid.length)];
      }
      if (burpStepsLeft === 0) isBurping = false;
    }

    // 惯性处理
    if (direction !== nextDirection) {
      turnCooldown = 0;
      direction = nextDirection;
    } else {
      turnCooldown++;
    }

    const head = { x: snake[0].x + direction.x, y: snake[0].y + direction.y };

    const hitWall = head.x < 0 || head.x >= COLS || head.y < 0 || head.y >= ROWS;
    const hitSelf = snake.some(s => s.x === head.x && s.y === head.y);
    const hitObstacle = obstacles.some(o => o.x === head.x && o.y === head.y);
    const hitTrap = traps.some(t => t.state === 'active' && t.x === head.x && t.y === head.y);

    if (hitWall || hitSelf || hitObstacle || hitTrap) return gameOver();

    snake.unshift(head);

    // 吃到常规食物
    if (head.x === food.x && head.y === food.y) {
      score++;
      scoreEl.textContent = score;
      fullness++;
      updateFullnessBar();

      speed = Math.max(MIN_SPEED, BASE_SPEED - score * 2);

      if (fullness >= BURP_THRESHOLD) {
        triggerBurp();
      } else {
        playEatSound();
      }
      spawnFood();
    } else {
      // 吃故障食物
      let ateGlitch = false;
      if (glitchFood && head.x === glitchFood.x && head.y === glitchFood.y) {
        ateGlitch = true;
        glitchFood = null;
      }

      if (ateGlitch) {
        score += 5; // 病毒巨额加分
        scoreEl.textContent = score;
        glitchTimer = 35; // 画面崩塌一会
        document.body.classList.add('glitchActive');
        playEatSound();
      } else {
        snake.pop(); // 没吃到东西
      }
    }
  }

  function triggerBurp() {
    isBurping = true;
    burpStepsLeft = 3;
    fullness = 0;
    updateFullnessBar();

    canvasFrame.classList.remove('shake');
    void canvasFrame.offsetWidth;
    canvasFrame.classList.add('shake');
    setTimeout(() => canvasFrame.classList.remove('shake'), 500);

    fullnessFill.classList.add('burping');
    setTimeout(() => fullnessFill.classList.remove('burping'), 800);

    burpToast.classList.remove('show');
    void burpToast.offsetWidth;
    burpToast.classList.add('show');
    setTimeout(() => burpToast.classList.remove('show'), 1300);

    playBurpSound();
  }

  function updateFullnessBar() {
    const pct = Math.min(fullness / BURP_THRESHOLD * 100, 100);
    fullnessFill.style.width = pct + '%';
  }

  let audioCtx;
  function getAudioCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    return audioCtx;
  }
  function playBurpSound() {
    try {
      const ac = getAudioCtx(); const osc = ac.createOscillator(); const gain = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(180, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(60, ac.currentTime + 0.35);
      gain.gain.setValueAtTime(0.35, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ac.currentTime + 0.4);
      osc.connect(gain).connect(ac.destination);
      osc.start(ac.currentTime); osc.stop(ac.currentTime + 0.4);
    } catch (_) {}
  }
  function playEatSound() {
    try {
      const ac = getAudioCtx(); const osc = ac.createOscillator(); const gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, ac.currentTime);
      osc.frequency.exponentialRampToValueAtTime(780, ac.currentTime + 0.08);
      gain.gain.setValueAtTime(0.18, ac.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ac.currentTime + 0.1);
      osc.connect(gain).connect(ac.destination);
      osc.start(ac.currentTime); osc.stop(ac.currentTime + 0.1);
    } catch (_) {}
  }

  function gameOver() {
    running = false;
    clearTimeout(loopTimer);
    if (score > highScore) {
      highScore = score;
      localStorage.setItem('snake_hi', highScore);
      highScoreEl.textContent = highScore;
    }
    overlayTitle.textContent = '游戏结束';
    overlayDesc.innerHTML = `最终分数：<strong>${score}</strong><br>系统发生严重崩溃<br>点击下方按钮重启`;
    btnStart.textContent = '重启系统';
    overlay.classList.remove('hidden');
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawGrid();
    drawTraps();
    drawObstacles();
    if (glitchFood) drawGlitchFood();
    drawFood();
    drawSnake();
  }

  function drawGrid() {
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = 0.5;
    for (let x = 0; x <= canvas.width; x += GRID) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
    }
    for (let y = 0; y <= canvas.height; y += GRID) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
    }
  }

  function drawTraps() {
    traps.forEach(trap => {
      ctx.shadowBlur = 0;
      if (trap.state === 'warning') {
        ctx.fillStyle = trap.timer % 4 < 2 ? 'rgba(255, 0, 0, 0.4)' : 'transparent';
        ctx.strokeStyle = '#ff0000';
        ctx.lineWidth = 1;
        ctx.strokeRect(trap.x * GRID, trap.y * GRID, GRID, GRID);
        ctx.fillRect(trap.x * GRID, trap.y * GRID, GRID, GRID);
      } else {
        ctx.fillStyle = 'rgba(255, 40, 40, 0.9)';
        ctx.shadowBlur = 15;
        ctx.shadowColor = '#ff0000';
        ctx.fillRect(trap.x * GRID, trap.y * GRID, GRID, GRID);
        ctx.shadowBlur = 0;
      }
    });
  }

  function drawObstacles() {
    ctx.fillStyle = '#475569';
    ctx.shadowBlur = 5;
    ctx.shadowColor = '#1e293b';
    obstacles.forEach(obs => {
      ctx.beginPath();
      roundRect(ctx, obs.x * GRID + 2, obs.y * GRID + 2, GRID - 4, GRID - 4, 3);
      ctx.fill();
    });
    ctx.shadowBlur = 0;
  }

  function drawGlitchFood() {
    const cx = glitchFood.x * GRID + GRID / 2;
    const cy = glitchFood.y * GRID + GRID / 2;
    ctx.shadowBlur = 15;
    ctx.shadowColor = '#c084fc';
    ctx.fillStyle = Date.now() % 300 < 150 ? '#c084fc' : '#2dd4bf'; // 快闪视效
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx, cy + 8); ctx.lineTo(cx - 8, cy);
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function drawFood() {
    foodGlow += 0.06 * foodGlowDir;
    if (foodGlow > 1) { foodGlow = 1; foodGlowDir = -1; }
    if (foodGlow < 0) { foodGlow = 0; foodGlowDir = 1;  }
    const cx = food.x * GRID + GRID / 2;
    const cy = food.y * GRID + GRID / 2;
    const r  = GRID / 2 - 2;

    const glow = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 2.5);
    glow.addColorStop(0, `rgba(232, 121, 249, ${0.35 + foodGlow * 0.2})`);
    glow.addColorStop(1, 'rgba(232, 121, 249, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - r * 2.5, cy - r * 2.5, r * 5, r * 5);

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#e879f9';
    ctx.shadowColor = '#d946ef';
    ctx.shadowBlur  = 12 + foodGlow * 6;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  function drawSnake() {
    const len = snake.length;
    snake.forEach((seg, i) => {
      let px = seg.x * GRID;
      let py = seg.y * GRID;
      let expand = 0; 
      if (isBurping) {
        px += (Math.random() - 0.5) * 4; py += (Math.random() - 0.5) * 4;
        if (i > 0 && i < len - 1) {
          const progress = i / (len - 1); 
          expand = Math.sin(progress * Math.PI) * 6; 
        }
      }
      const t = i / Math.max(len - 1, 1);
      const r = Math.round(34  - t * 20);
      const g = Math.round(211 - t * 80);
      const b = Math.round(238 - t * 60);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      const pad = 1.5; const rr = 4;
      roundRect(ctx, px + pad - expand/2, py + pad - expand/2, GRID - pad*2 + expand, GRID - pad*2 + expand, rr);
      ctx.fill();
      if (i === 0) drawEyes(px, py);
    });
  }

  function drawEyes(px, py) {
    const eyeR = 2.5; ctx.fillStyle = '#fff';
    let e1x, e1y, e2x, e2y;
    if (direction === DIR.RIGHT) { e1x = px + GRID - 6; e1y = py + 5; e2x = px + GRID - 6; e2y = py + GRID - 5; }
    else if (direction === DIR.LEFT) { e1x = px + 6; e1y = py + 5; e2x = px + 6; e2y = py + GRID - 5; }
    else if (direction === DIR.UP) { e1x = px + 5; e1y = py + 6; e2x = px + GRID - 5; e2y = py + 6; }
    else { e1x = px + 5; e1y = py + GRID - 6; e2x = px + GRID - 5; e2y = py + GRID - 6; }
    ctx.beginPath(); ctx.arc(e1x, e1y, eyeR, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(e2x, e2y, eyeR, 0, Math.PI * 2); ctx.fill();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    if(w < 2*r) r = w/2; if(h < 2*r) r = h/2;
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  // 修改：键盘控制带惯性
  function setDir(d) {
    if (d.x === -direction.x && d.y === -direction.y) return;
    const inertiaLimit = snake.length > 8 ? 1 : 0;
    if (turnCooldown < inertiaLimit) return; // 打滑
    nextDirection = d;
  }

  document.addEventListener('keydown', (e) => {
    switch (e.key) {
      case 'ArrowUp':    case 'w': case 'W': e.preventDefault(); setDir(DIR.UP);    break;
      case 'ArrowDown':  case 's': case 'S': e.preventDefault(); setDir(DIR.DOWN);  break;
      case 'ArrowLeft':  case 'a': case 'A': e.preventDefault(); setDir(DIR.LEFT);  break;
      case 'ArrowRight': case 'd': case 'D': e.preventDefault(); setDir(DIR.RIGHT); break;
      case 'e': case 'E': e.preventDefault(); dropTail(); break;
    }
  });

  // 断尾求生
  function dropTail() {
    if (running && snake.length > 4) {
      const keepLen = Math.ceil(snake.length / 2);
      const dropPart = snake.splice(keepLen);
      obstacles.push(...dropPart);
      score = Math.max(0, score - dropPart.length * 2);
      scoreEl.textContent = score;
    }
  }

  document.getElementById('d-up')   ?.addEventListener('click', () => setDir(DIR.UP));
  document.getElementById('d-down') ?.addEventListener('click', () => setDir(DIR.DOWN));
  document.getElementById('d-left') ?.addEventListener('click', () => setDir(DIR.LEFT));
  document.getElementById('d-right')?.addEventListener('click', () => setDir(DIR.RIGHT));
  document.getElementById('d-drop') ?.addEventListener('click', () => dropTail());

  btnStart.addEventListener('click', () => {
    overlay.classList.add('hidden');
    if (audioCtx && audioCtx.state === 'suspended') { audioCtx.resume(); } // 防止浏览器静音限制
    initGame();
    running = true;
    clearTimeout(loopTimer);
    gameLoop();
  });

  drawGrid();

})();
