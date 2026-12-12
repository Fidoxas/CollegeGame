(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const scoreValue = document.getElementById("scoreValue");
  const depthValue = document.getElementById("depthValue");
  const bestValue = document.getElementById("bestValue");
  const muteBtn = document.getElementById("muteBtn");
  const pauseBtn = document.getElementById("pauseBtn");

  const shieldBadge = document.getElementById("shieldBadge");
  const slowBadge = document.getElementById("slowBadge");
  const slowTimerEl = document.getElementById("slowTimer");
  const comboBadge = document.getElementById("comboBadge");
  const comboCountEl = document.getElementById("comboCount");

  const startOverlay = document.getElementById("startOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");

  const startBtn = document.getElementById("startBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const restartPauseBtn = document.getElementById("restartPauseBtn");
  const restartBtn = document.getElementById("restartBtn");

  const finalScoreEl = document.getElementById("finalScore");
  const finalDepthEl = document.getElementById("finalDepth");
  const finalBestEl = document.getElementById("finalBest");
  const newRecordBadge = document.getElementById("newRecordBadge");
  const deathReasonEl = document.getElementById("deathReason");

  const leftTouchBtn = document.getElementById("leftTouchBtn");
  const rightTouchBtn = document.getElementById("rightTouchBtn");

  // Logical game dimensions
  const W = 460;
  const H = 700;
  const CEILING_SPIKE_H = 18;
  const FLOOR_PADDING = 16;
  const PLATFORM_H = 16;
  const ROW_SPACING = 94;
  const STORAGE_KEY = "neonDropHighScore_v1";

  // Setup crisp HiDPI canvas
  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupCanvas();
  window.addEventListener("resize", setupCanvas);

  // Simple procedural Web Audio synth
  const sound = (() => {
    let audioCtx = null;
    let muted = false;

    function ensureCtx() {
      if (muted) return null;
      if (!audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) audioCtx = new AudioCtx();
      }
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }

    function playTone(freq, duration, type = "sine", gainPeak = 0.08, endFreq = null) {
      const ac = ensureCtx();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      get muted() {
        return muted;
      },
      toggle() {
        muted = !muted;
        muteBtn.textContent = muted ? "🔇" : "🔊";
      },
      land() {
        playTone(150, 0.07, "triangle", 0.06, 75);
      },
      gem(combo) {
        const base = 520 + Math.min(combo, 8) * 55;
        playTone(base, 0.09, "sine", 0.08, base * 1.35);
      },
      powerup() {
        playTone(420, 0.12, "triangle", 0.09, 880);
        setTimeout(() => playTone(660, 0.15, "sine", 0.08, 1180), 70);
      },
      crumble() {
        playTone(210, 0.14, "sawtooth", 0.05, 85);
      },
      shieldBreak() {
        playTone(360, 0.18, "sawtooth", 0.1, 140);
      },
      gameOver() {
        playTone(300, 0.22, "sawtooth", 0.1, 130);
        setTimeout(() => playTone(160, 0.32, "triangle", 0.1, 55), 140);
      }
    };
  })();

  // Input state
  const input = {
    left: false,
    right: false,
    pointerX: null
  };

  // Game state
  let state = "start"; // start | playing | paused | gameover
  let bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  bestValue.textContent = bestScore;

  let score = 0;
  let depthPx = 0;
  let depthMeters = 0;
  let scrollSpeed = 125;
  let rowsSpawned = 0;
  let shakeTime = 0;
  let shakeMagnitude = 0;
  let slowMoTimer = 0;
  let invulnTimer = 0;
  let comboCount = 0;
  let comboTimer = 0;
  let bgOffset = 0;
  let lastTime = 0;

  const player = {
    x: W / 2,
    y: 160,
    vx: 0,
    vy: 0,
    r: 14,
    grounded: false,
    hasShield: false,
    squashX: 1,
    squashY: 1,
    trail: []
  };

  let platforms = [];
  let items = [];
  let particles = [];
  let floatingTexts = [];
  const bgStars = Array.from({ length: 42 }, () => ({
    x: Math.random() * W,
    y: Math.random() * H,
    size: 1 + Math.random() * 2,
    speed: 0.25 + Math.random() * 0.65,
    alpha: 0.15 + Math.random() * 0.45
  }));

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function addShake(duration, magnitude) {
    shakeTime = Math.max(shakeTime, duration);
    shakeMagnitude = Math.max(shakeMagnitude, magnitude);
  }

  function spawnParticles(x, y, color, count = 12, speed = 150) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const mag = rand(speed * 0.3, speed);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        size: rand(2, 4.5),
        color,
        life: rand(0.28, 0.55),
        maxLife: 0.55
      });
    }
  }

  function addFloatingText(x, y, text, color) {
    floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 0.85,
      maxLife: 0.85
    });
  }

  function createRow(yPos, isStarter = false) {
    rowsSpawned++;
    const difficulty = Math.min(1, depthMeters / 600);

    // Gap width narrows gently as you go deeper
    const gapWidth = isStarter ? 120 : rand(84 - difficulty * 18, 114 - difficulty * 14);
    const twoGaps = !isStarter && Math.random() < 0.34;

    const segments = [];
    if (twoGaps) {
      const g1 = rand(46, W * 0.42 - gapWidth * 0.5);
      const g2 = rand(Math.max(g1 + gapWidth + 46, W * 0.52), W - gapWidth - 30);
      if (g1 > 18) segments.push({ x: 0, w: g1 });
      if (g2 - (g1 + gapWidth) > 22) segments.push({ x: g1 + gapWidth, w: g2 - (g1 + gapWidth) });
      if (W - (g2 + gapWidth) > 18) segments.push({ x: g2 + gapWidth, w: W - (g2 + gapWidth) });
    } else {
      const gapX = isStarter
        ? W / 2 - gapWidth / 2 + (Math.random() < 0.5 ? -85 : 85)
        : rand(22, W - gapWidth - 22);
      if (gapX > 14) segments.push({ x: 0, w: gapX });
      if (W - (gapX + gapWidth) > 14) segments.push({ x: gapX + gapWidth, w: W - (gapX + gapWidth) });
    }

    // Choose special type for segments on this row
    const roll = Math.random();
    let rowType = "normal";
    if (!isStarter) {
      if (roll < 0.16 + difficulty * 0.08) rowType = "crumble";
      else if (roll < 0.30 + difficulty * 0.10) rowType = "conveyor";
    }
    const conveyorDir = Math.random() < 0.5 ? -1 : 1;

    // Optional small spike hazard on a wide segment after 80m
    let spikeSegmentIndex = -1;
    if (!isStarter && depthMeters >= 60 && rowType === "normal" && Math.random() < 0.16 + difficulty * 0.14) {
      const wideIndices = segments
        .map((s, idx) => ({ s, idx }))
        .filter(({ s }) => s.w >= 115);
      if (wideIndices.length > 0) {
        spikeSegmentIndex = wideIndices[Math.floor(Math.random() * wideIndices.length)].idx;
      }
    }

    segments.forEach((seg, idx) => {
      let spikeX = null;
      let spikeW = 0;
      if (idx === spikeSegmentIndex) {
        spikeW = Math.min(54, seg.w * 0.42);
        spikeX = seg.x + rand(14, seg.w - spikeW - 14);
      }

      platforms.push({
        x: seg.x,
        y: yPos,
        w: seg.w,
        h: PLATFORM_H,
        type: rowType,
        conveyorDir,
        crumbleTimer: 0,
        crumbling: false,
        broken: false,
        scored: isStarter,
        spikeX,
        spikeW
      });
    });

    // Spawn collectible / power-up
    if (!isStarter && segments.length > 0) {
      const itemRoll = Math.random();
      const targetSeg = segments[Math.floor(Math.random() * segments.length)];
      const safeX = clamp(targetSeg.x + targetSeg.w * 0.5, 28, W - 28);

      // Avoid spawning directly on top of a spike
      const targetPlatform = platforms[platforms.length - segments.length + segments.indexOf(targetSeg)];
      const onSpike =
        targetPlatform &&
        targetPlatform.spikeX !== null &&
        safeX >= targetPlatform.spikeX - 16 &&
        safeX <= targetPlatform.spikeX + targetPlatform.spikeW + 16;

      if (!onSpike) {
        if (itemRoll < 0.32) {
          items.push({
            type: "gem",
            x: safeX,
            y: yPos - 22,
            r: 9,
            phase: Math.random() * Math.PI * 2
          });
        } else if (itemRoll < 0.355 && !player.hasShield) {
          items.push({
            type: "shield",
            x: safeX,
            y: yPos - 24,
            r: 11,
            phase: Math.random() * Math.PI * 2
          });
        } else if (itemRoll < 0.385 && slowMoTimer <= 0) {
          items.push({
            type: "slow",
            x: safeX,
            y: yPos - 24,
            r: 11,
            phase: Math.random() * Math.PI * 2
          });
        }
      }
    }
  }

  function resetGame() {
    score = 0;
    depthPx = 0;
    depthMeters = 0;
    scrollSpeed = 128;
    rowsSpawned = 0;
    shakeTime = 0;
    shakeMagnitude = 0;
    slowMoTimer = 0;
    invulnTimer = 0;
    comboCount = 0;
    comboTimer = 0;

    player.x = W / 2;
    player.y = 130;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.hasShield = false;
    player.squashX = 1;
    player.squashY = 1;
    player.trail = [];

    platforms = [];
    items = [];
    particles = [];
    floatingTexts = [];

    // Safe starting platform under player
    platforms.push({
      x: W / 2 - 90,
      y: 230,
      w: 180,
      h: PLATFORM_H,
      type: "normal",
      conveyorDir: 1,
      crumbleTimer: 0,
      crumbling: false,
      broken: false,
      scored: true,
      spikeX: null,
      spikeW: 0
    });

    for (let y = 230 + ROW_SPACING; y <= H + ROW_SPACING; y += ROW_SPACING) {
      createRow(y, y < 380);
    }

    updateHud();
  }

  function startGame() {
    resetGame();
    input.pointerX = null;
    state = "playing";
    pauseBtn.textContent = "⏸";
    startOverlay.classList.add("hidden");
    pauseOverlay.classList.add("hidden");
    gameOverOverlay.classList.add("hidden");
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      pauseOverlay.classList.remove("hidden");
      pauseBtn.textContent = "▶";
    } else if (state === "paused") {
      state = "playing";
      pauseOverlay.classList.add("hidden");
      pauseBtn.textContent = "⏸";
      lastTime = performance.now();
    }
  }

  function triggerGameOver(reason) {
    state = "gameover";
    sound.gameOver();
    addShake(0.32, 10);
    spawnParticles(player.x, player.y, "#ff4769", 28, 240);

    const finalScore = Math.floor(score);
    const isNewRecord = finalScore > bestScore;
    if (isNewRecord) {
      bestScore = finalScore;
      localStorage.setItem(STORAGE_KEY, String(bestScore));
      bestValue.textContent = bestScore;
    }

    finalScoreEl.textContent = finalScore;
    finalDepthEl.textContent = `${depthMeters} m`;
    finalBestEl.textContent = bestScore;
    deathReasonEl.textContent = reason;
    newRecordBadge.classList.toggle("hidden", !isNewRecord);

    gameOverOverlay.classList.remove("hidden");
  }

  function useShieldOrDie(reason, knockDown = false) {
    if (invulnTimer > 0) return;
    if (player.hasShield) {
      player.hasShield = false;
      invulnTimer = 1.1;
      sound.shieldBreak();
      addShake(0.22, 7);
      spawnParticles(player.x, player.y, "#34d399", 22, 210);
      addFloatingText(player.x, player.y - 16, "TARCZA ZUŻYTA!", "#86efac");
      if (knockDown) {
        player.y = Math.max(player.y, CEILING_SPIKE_H + player.r + 48);
        player.vy = 260;
      } else {
        player.vy = -180;
      }
      return;
    }
    triggerGameOver(reason);
  }

  function updateHud() {
    scoreValue.textContent = Math.floor(score);
    depthValue.textContent = `${depthMeters} m`;
    bestValue.textContent = bestScore;

    shieldBadge.classList.toggle("hidden", !player.hasShield);

    if (slowMoTimer > 0) {
      slowBadge.classList.remove("hidden");
      slowTimerEl.textContent = `${slowMoTimer.toFixed(1)}s`;
    } else {
      slowBadge.classList.add("hidden");
    }

    if (comboCount >= 2 && comboTimer > 0) {
      comboBadge.classList.remove("hidden");
      comboCountEl.textContent = comboCount;
    } else {
      comboBadge.classList.add("hidden");
    }
  }

  function update(dt) {
    // Timers
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - dt);
    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboCount = 0;
    }

    // Difficulty & world speed
    const targetBaseSpeed = Math.min(350, 128 + depthMeters * 0.42);
    const speedFactor = slowMoTimer > 0 ? 0.55 : 1;
    scrollSpeed = targetBaseSpeed * speedFactor;

    const dyWorld = scrollSpeed * dt;
    depthPx += dyWorld;
    depthMeters = Math.floor(depthPx / 18);
    score += dyWorld * 0.08;
    bgOffset = (bgOffset + dyWorld * 0.45) % 44;

    // Background stars
    for (const s of bgStars) {
      s.y -= dyWorld * s.speed;
      if (s.y < -4) {
        s.y = H + 4;
        s.x = Math.random() * W;
      }
    }

    // Horizontal player controls
    const accel = 2150;
    const maxVx = 345;
    let dir = 0;
    if (input.left) dir -= 1;
    if (input.right) dir += 1;

    if (dir === 0 && input.pointerX !== null) {
      const diff = input.pointerX - player.x;
      if (Math.abs(diff) > 8) {
        dir = Math.sign(diff);
      }
    }

    if (dir !== 0) {
      player.vx += dir * accel * dt;
    } else {
      // Snappy friction
      const friction = Math.pow(0.0007, dt);
      player.vx *= friction;
      if (Math.abs(player.vx) < 4) player.vx = 0;
    }
    player.vx = clamp(player.vx, -maxVx, maxVx);

    // Gravity
    const gravity = 1520;
    const prevY = player.y;
    const wasGrounded = player.grounded;
    player.vy = Math.min(720, player.vy + gravity * dt);

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Keep inside side walls
    if (player.x - player.r < 4) {
      player.x = 4 + player.r;
      player.vx = Math.max(0, player.vx * -0.2);
    } else if (player.x + player.r > W - 4) {
      player.x = W - 4 - player.r;
      player.vx = Math.min(0, player.vx * -0.2);
    }

    // Move platforms upward
    for (const p of platforms) {
      p.y -= dyWorld;
      if (p.crumbling && !p.broken) {
        p.crumbleTimer += dt;
        if (p.crumbleTimer >= 0.42) {
          p.broken = true;
          sound.crumble();
          spawnParticles(p.x + p.w * 0.5, p.y + p.h * 0.5, "#ffb84d", 14, 140);
        }
      }
    }

    // Platform collisions (landing on top)
    player.grounded = false;
    let standingPlatform = null;

    for (const p of platforms) {
      if (p.broken) continue;
      const withinX = player.x + player.r * 0.72 > p.x && player.x - player.r * 0.72 < p.x + p.w;
      if (!withinX) continue;

      const prevBottom = prevY + player.r;
      const currBottom = player.y + player.r;
      const platTop = p.y;
      const prevPlatTop = p.y + dyWorld;

      if (player.vy >= 0 && prevBottom <= prevPlatTop + 8 && currBottom >= platTop) {
        player.y = platTop - player.r;
        if (!wasGrounded && player.vy > 180) {
          sound.land();
          player.squashX = 1.24;
          player.squashY = 0.78;
          spawnParticles(player.x, platTop, "#38e8ff", 5, 80);
        }
        player.vy = 0;
        player.grounded = true;
        standingPlatform = p;
        break;
      }
    }

    // Apply standing platform effects
    if (standingPlatform) {
      if (standingPlatform.type === "crumble" && !standingPlatform.crumbling) {
        standingPlatform.crumbling = true;
      }
      if (standingPlatform.type === "conveyor") {
        player.x += standingPlatform.conveyorDir * 115 * dt;
        player.x = clamp(player.x, 4 + player.r, W - 4 - player.r);
      }
      if (
        standingPlatform.spikeX !== null &&
        player.x + player.r * 0.55 > standingPlatform.spikeX &&
        player.x - player.r * 0.55 < standingPlatform.spikeX + standingPlatform.spikeW
      ) {
        useShieldOrDie("Nadziałeś się na kolce na platformie!", false);
        if (state !== "playing") return;
      }
    }

    // Soft bottom floor so the player stays visible near the bottom
    const maxY = H - FLOOR_PADDING - player.r;
    if (player.y > maxY) {
      player.y = maxY;
      player.vy = 0;
      player.grounded = true;
    }

    // Ceiling spike check
    if (player.y - player.r <= CEILING_SPIKE_H) {
      useShieldOrDie("Zmiażdżony przez kolce na suficie!", true);
      if (state !== "playing") return;
    }

    // Score platforms that pass above the player
    for (const p of platforms) {
      if (!p.scored && p.y + p.h < player.y - player.r) {
        p.scored = true;
        score += 5;
      }
    }

    // Remove off-screen platforms & spawn new rows
    platforms = platforms.filter((p) => !p.broken && p.y + p.h > -30);

    let lowestY = 0;
    for (const p of platforms) {
      if (p.y > lowestY) lowestY = p.y;
    }
    while (lowestY < H + ROW_SPACING) {
      lowestY += ROW_SPACING;
      createRow(lowestY, false);
    }

    // Update & collect items
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.y -= dyWorld;
      it.phase += dt * 4.2;

      const dx = player.x - it.x;
      const dy = player.y - it.y;
      const distSq = dx * dx + dy * dy;
      const hitR = player.r + it.r + 3;

      if (distSq <= hitR * hitR) {
        if (it.type === "gem") {
          comboCount++;
          comboTimer = 3.2;
          const bonus = 25 * Math.min(comboCount, 5);
          score += bonus;
          sound.gem(comboCount);
          spawnParticles(it.x, it.y, "#ffd166", 14, 160);
          addFloatingText(it.x, it.y - 8, `+${bonus}`, "#fde68a");
        } else if (it.type === "shield") {
          player.hasShield = true;
          sound.powerup();
          spawnParticles(it.x, it.y, "#34d399", 18, 175);
          addFloatingText(it.x, it.y - 10, "TARCZA!", "#86efac");
        } else if (it.type === "slow") {
          slowMoTimer = 4.5;
          sound.powerup();
          spawnParticles(it.x, it.y, "#38e8ff", 18, 175);
          addFloatingText(it.x, it.y - 10, "SLOW-MO!", "#a5f3fc");
        }
        items.splice(i, 1);
      } else if (it.y < -30) {
        items.splice(i, 1);
      }
    }

    // Squash & stretch recovery
    player.squashX += (1 - player.squashX) * Math.min(1, dt * 14);
    player.squashY += (1 - player.squashY) * Math.min(1, dt * 14);

    // Trail
    player.trail.push({ x: player.x, y: player.y });
    if (player.trail.length > 12) player.trail.shift();
    for (const t of player.trail) {
      t.y -= dyWorld * 0.55;
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 320 * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    // Floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 48 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    updateHud();
  }

  function drawRoundedRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function render(now) {
    ctx.save();

    // Screen shake
    if (shakeTime > 0) {
      const sx = (Math.random() - 0.5) * 2 * shakeMagnitude;
      const sy = (Math.random() - 0.5) * 2 * shakeMagnitude;
      ctx.translate(sx, sy);
    }

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#080c1a");
    bgGrad.addColorStop(1, "#0d1429");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle synthwave grid
    ctx.strokeStyle = "rgba(56, 232, 255, 0.055)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = -bgOffset; y <= H; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Background stars
    for (const s of bgStars) {
      ctx.fillStyle = `rgba(190, 230, 255, ${s.alpha})`;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }

    // Slow-mo subtle vignette
    if (slowMoTimer > 0) {
      const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.7);
      vig.addColorStop(0, "rgba(56, 232, 255, 0)");
      vig.addColorStop(1, "rgba(56, 232, 255, 0.14)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    // Platforms
    for (const p of platforms) {
      let shakeX = 0;
      if (p.crumbling) {
        shakeX = Math.sin(now * 0.08) * 3;
      }

      const px = p.x + shakeX;
      const py = p.y;

      let fill = "#173252";
      let topGlow = "#38e8ff";
      if (p.type === "crumble") {
        fill = "#4a2c12";
        topGlow = "#ffb84d";
      } else if (p.type === "conveyor") {
        fill = "#2d1a4a";
        topGlow = "#a855f7";
      }

      drawRoundedRect(px, py, p.w, p.h, 6);
      ctx.fillStyle = fill;
      ctx.fill();

      // Glowing top lip
      ctx.fillStyle = topGlow;
      drawRoundedRect(px, py, p.w, 4, 3);
      ctx.fill();

      // Conveyor animated arrows
      if (p.type === "conveyor") {
        ctx.save();
        ctx.beginPath();
        ctx.rect(px + 4, py + 4, p.w - 8, p.h - 4);
        ctx.clip();
        ctx.strokeStyle = "rgba(216, 180, 254, 0.75)";
        ctx.lineWidth = 2;
        const offset = ((now * 0.06 * p.conveyorDir) % 22 + 22) % 22;
        for (let cx = px - 22 + offset; cx < px + p.w + 22; cx += 22) {
          ctx.beginPath();
          const midY = py + 10;
          if (p.conveyorDir > 0) {
            ctx.moveTo(cx - 4, midY - 3);
            ctx.lineTo(cx + 2, midY);
            ctx.lineTo(cx - 4, midY + 3);
          } else {
            ctx.moveTo(cx + 4, midY - 3);
            ctx.lineTo(cx - 2, midY);
            ctx.lineTo(cx + 4, midY + 3);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // Crumble cracks
      if (p.type === "crumble") {
        ctx.strokeStyle = "rgba(255, 214, 140, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const mid = px + p.w * 0.5;
        ctx.moveTo(mid - 10, py + 4);
        ctx.lineTo(mid - 3, py + 10);
        ctx.lineTo(mid + 6, py + 7);
        ctx.lineTo(mid + 12, py + 15);
        ctx.stroke();
      }

      // Platform spike hazard
      if (p.spikeX !== null) {
        const spikeCount = Math.max(3, Math.floor(p.spikeW / 10));
        const sw = p.spikeW / spikeCount;
        ctx.fillStyle = "#ff4769";
        ctx.beginPath();
        for (let i = 0; i < spikeCount; i++) {
          const sx = p.spikeX + i * sw + shakeX;
          ctx.moveTo(sx, py);
          ctx.lineTo(sx + sw * 0.5, py - 11);
          ctx.lineTo(sx + sw, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    // Collectibles
    for (const it of items) {
      const bobY = it.y + Math.sin(it.phase) * 4;
      ctx.save();
      ctx.translate(it.x, bobY);

      if (it.type === "gem") {
        ctx.rotate(Math.sin(it.phase * 0.7) * 0.25);
        ctx.shadowColor = "#ffd166";
        ctx.shadowBlur = 12;
        ctx.fillStyle = "#ffd166";
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(8, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#fff8dc";
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(3.5, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-3.5, 0);
        ctx.closePath();
        ctx.fill();
      } else if (it.type === "shield") {
        ctx.shadowColor = "#34d399";
        ctx.shadowBlur = 14;
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.5;
        ctx.fillStyle = "rgba(52, 211, 153, 0.25)";
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#d1fae5";
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("S", 0, 1);
      } else if (it.type === "slow") {
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 14;
        ctx.strokeStyle = "#38e8ff";
        ctx.lineWidth = 2.5;
        ctx.fillStyle = "rgba(56, 232, 255, 0.22)";
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e0faff";
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("⏱", 0, 1);
      }
      ctx.restore();
    }

    // Player trail
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      const frac = (i + 1) / player.trail.length;
      ctx.fillStyle = `rgba(56, 232, 255, ${frac * 0.24})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, player.r * frac * 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player orb
    if (state !== "gameover") {
      const blink = invulnTimer > 0 && Math.floor(now / 70) % 2 === 0;
      if (!blink) {
        ctx.save();
        ctx.translate(player.x, player.y);
        ctx.scale(player.squashX, player.squashY);

        // Outer shield ring
        if (player.hasShield) {
          ctx.strokeStyle = "#34d399";
          ctx.lineWidth = 2.5;
          ctx.shadowColor = "#34d399";
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(0, 0, player.r + 5, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Glow + core
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 18;
        const orbGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, player.r);
        orbGrad.addColorStop(0, "#ffffff");
        orbGrad.addColorStop(0.45, "#67f3ff");
        orbGrad.addColorStop(1, "#00a8e8");
        ctx.fillStyle = orbGrad;
        ctx.beginPath();
        ctx.arc(0, 0, player.r, 0, Math.PI * 2);
        ctx.fill();

        // Cute expressive eyes pointing slightly in movement direction
        ctx.shadowBlur = 0;
        const lookX = clamp(player.vx / 140, -2.5, 2.5);
        const lookY = clamp(player.vy / 220, -1.5, 2.5);
        ctx.fillStyle = "#061526";
        ctx.beginPath();
        ctx.arc(-4.2 + lookX, -1 + lookY, 2.2, 0, Math.PI * 2);
        ctx.arc(4.2 + lookX, -1 + lookY, 2.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    // Particles
    for (const pt of particles) {
      const alpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating texts
    ctx.textAlign = "center";
    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    for (const ft of floatingTexts) {
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Ceiling danger spikes
    ctx.fillStyle = "#1b0c18";
    ctx.fillRect(0, 0, W, 6);
    const toothW = 16;
    const count = Math.ceil(W / toothW);
    ctx.fillStyle = "#ff4769";
    ctx.shadowColor = "#ff4769";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const sx = i * toothW;
      ctx.moveTo(sx, 4);
      ctx.lineTo(sx + toothW * 0.5, CEILING_SPIKE_H);
      ctx.lineTo(sx + toothW, 4);
    }
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  function loop(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (state === "playing") {
      update(dt);
    }
    render(now);
    requestAnimationFrame(loop);
  }

  // Keyboard listeners
  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      input.left = true;
      input.pointerX = null;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      input.right = true;
      input.pointerX = null;
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (state === "playing" || state === "paused") togglePause();
    } else if (e.code === "KeyM") {
      sound.toggle();
    } else if (e.code === "Space" || e.code === "Enter") {
      if (state === "start" || state === "gameover") {
        e.preventDefault();
        startGame();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") input.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") input.right = false;
  });

  // Pointer / touch drag directly on canvas
  function setPointerFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    input.pointerX = ((clientX - rect.left) / rect.width) * W;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (state !== "playing") return;
    canvas.setPointerCapture(e.pointerId);
    setPointerFromEvent(e);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (state !== "playing" || input.pointerX === null) return;
    setPointerFromEvent(e);
  });

  canvas.addEventListener("pointerup", () => {
    input.pointerX = null;
  });

  canvas.addEventListener("pointercancel", () => {
    input.pointerX = null;
  });

  // Mobile on-screen buttons
  function bindHoldButton(btn, key) {
    const down = (e) => {
      e.preventDefault();
      input[key] = true;
    };
    const up = (e) => {
      e.preventDefault();
      input[key] = false;
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
  }
  bindHoldButton(leftTouchBtn, "left");
  bindHoldButton(rightTouchBtn, "right");

  // UI buttons
  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  restartPauseBtn.addEventListener("click", startGame);
  resumeBtn.addEventListener("click", togglePause);
  pauseBtn.addEventListener("click", () => {
    if (state === "playing" || state === "paused") togglePause();
  });
  muteBtn.addEventListener("click", () => sound.toggle());

  // Initial render state
  resetGame();
  requestAnimationFrame(loop);
})();
