(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // HUD
  const scoreValue = document.getElementById("scoreValue");
  const depthValue = document.getElementById("depthValue");
  const biomeValue = document.getElementById("biomeValue");
  const levelLabel = document.getElementById("levelLabel");
  const xpText = document.getElementById("xpText");
  const xpBarFill = document.getElementById("xpBarFill");
  const specialText = document.getElementById("specialText");
  const specialBarFill = document.getElementById("specialBarFill");
  const statusPills = document.getElementById("statusPills");

  const bossBarWrap = document.getElementById("bossBarWrap");
  const bossNameEl = document.getElementById("bossName");
  const bossHpText = document.getElementById("bossHpText");
  const bossBarFill = document.getElementById("bossBarFill");

  const muteBtn = document.getElementById("muteBtn");
  const pauseBtn = document.getElementById("pauseBtn");

  // Overlays
  const startOverlay = document.getElementById("startOverlay");
  const upgradeOverlay = document.getElementById("upgradeOverlay");
  const upgradeLevelNum = document.getElementById("upgradeLevelNum");
  const upgradeCardsEl = document.getElementById("upgradeCards");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const gameOverOverlay = document.getElementById("gameOverOverlay");

  const startBtn = document.getElementById("startBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const restartPauseBtn = document.getElementById("restartPauseBtn");
  const restartBtn = document.getElementById("restartBtn");

  const finalScoreEl = document.getElementById("finalScore");
  const finalDepthEl = document.getElementById("finalDepth");
  const finalBossesEl = document.getElementById("finalBosses");
  const finalBestEl = document.getElementById("finalBest");
  const newRecordBadge = document.getElementById("newRecordBadge");
  const deathReasonEl = document.getElementById("deathReason");

  const leftTouchBtn = document.getElementById("leftTouchBtn");
  const rightTouchBtn = document.getElementById("rightTouchBtn");
  const specialTouchBtn = document.getElementById("specialTouchBtn");

  const W = 460;
  const H = 700;
  const CEILING_SPIKE_H = 18;
  const FLOOR_PADDING = 16;
  const ROW_SPACING = 104;
  const STORAGE_KEY = "neonDropHighScore_v3";

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupCanvas();
  window.addEventListener("resize", setupCanvas);

  // Biome definitions (change every 180 m)
  const BIOMES = [
    {
      name: "CYBER-SZYB",
      bgTop: "#090b1a",
      bgBot: "#121633",
      accent: "#38e8ff",
      grid: "rgba(56, 232, 255, 0.065)",
      gravity: 1500,
      wind: 0,
      bossTitle: "⚠ STRAŻNIK CYBER-SZYBU"
    },
    {
      name: "STREFA WIATRU",
      bgTop: "#071718",
      bgBot: "#0d292a",
      accent: "#34d399",
      grid: "rgba(52, 211, 153, 0.075)",
      gravity: 1140,
      wind: 140,
      bossTitle: "⚠ TURBINA GRAWITACYJNA"
    },
    {
      name: "REAKTOR",
      bgTop: "#1a0910",
      bgBot: "#2c0e1c",
      accent: "#ff6b4a",
      grid: "rgba(255, 107, 74, 0.075)",
      gravity: 1680,
      wind: 0,
      bossTitle: "⚠ RDZEŃ REAKTORA"
    }
  ];

  // Web Audio
  const sound = (() => {
    let ac = null;
    let muted = false;
    function ensure() {
      if (muted) return null;
      if (!ac) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) ac = new Ctx();
      }
      if (ac && ac.state === "suspended") ac.resume().catch(() => {});
      return ac;
    }
    function tone(freq, dur, type = "sine", peak = 0.075, endFreq = null) {
      const c = ensure();
      if (!c) return;
      const t = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (endFreq !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
    return {
      toggle() {
        muted = !muted;
        muteBtn.textContent = muted ? "🔇" : "🔊";
      },
      xp: () => tone(620, 0.08, "sine", 0.06, 940),
      gem: (c) => tone(520 + Math.min(c, 8) * 50, 0.09, "sine", 0.07, 820),
      powerup: () => tone(440, 0.14, "triangle", 0.08, 920),
      special: () => tone(310, 0.2, "sawtooth", 0.075, 880),
      bounce: () => tone(260, 0.1, "triangle", 0.07, 500),
      bossWarn: () => tone(190, 0.28, "sawtooth", 0.08, 130),
      bossHit: () => tone(480, 0.14, "square", 0.07, 220),
      bossKill: () => {
        tone(340, 0.2, "sawtooth", 0.09, 680);
        setTimeout(() => tone(520, 0.25, "triangle", 0.09, 1040), 120);
      },
      levelUp: () => {
        tone(440, 0.12, "triangle", 0.08, 660);
        setTimeout(() => tone(660, 0.16, "sine", 0.08, 990), 90);
      },
      shieldBreak: () => tone(360, 0.18, "sawtooth", 0.09, 120),
      gameOver: () => {
        tone(280, 0.22, "sawtooth", 0.09, 110);
        setTimeout(() => tone(150, 0.3, "triangle", 0.09, 55), 140);
      }
    };
  })();

  // Roguelike upgrades (Phase starts empty; Magnet is the only passive)
  const UPGRADE_POOL = [
    { id: "ghost", name: "Przenikanie", icon: "👻", maxRank: 4, desc: (r) => (r === 0 ? "Podczas Fazy [Spacja] przenikasz przez platformy i koła." : "Wydłuża Fazę o +0.40s.") },
    { id: "invuln", name: "Nieśmiertelność", icon: "💎", maxRank: 4, desc: (r) => (r === 0 ? "Podczas Fazy [Spacja] jesteś odporny na lasery, piły, pociski bossa i sufit." : "Wydłuża Fazę o +0.35s.") },
    { id: "phaseSlow", name: "Spowolnienie Czasu", icon: "⏱", maxRank: 3, desc: (r) => (r === 0 ? "Podczas Fazy [Spacja] świat zwalnia o 40%." : "Wydłuża Fazę o +0.35s.") },
    { id: "phaseShield", name: "Tarcza Fazy", icon: "🛡", maxRank: 3, desc: (r) => (r === 0 ? "Aktywacja Fazy [Spacja] daje tarczę na 4.0s." : `Wydłuża tarczę po Fazie do ${(4 + r * 2.5).toFixed(1)}s.`) },
    { id: "phaseRecharge", name: "Szybkie Ładowanie", icon: "🔋", maxRank: 4, desc: () => "Energia Fazy [Spacja] ładuje się o 25% szybciej." },
    { id: "wrap", name: "Portal Krawędzi", icon: "🌀", maxRank: 2, desc: (r) => (r === 0 ? "Podczas Fazy [Spacja] przechodzisz przez lewą/prawą krawędź." : "Przechodzenie przez krawędzie działa ZAWSZE.") },
    { id: "phaseJump", name: "Skok w Fazie", icon: "🦘", maxRank: 3, desc: () => "Aktywacja [Spacji] wybija Cię mocno w górę." },
    { id: "phaseBlink", name: "Teleport w Fazie", icon: "✨", maxRank: 3, desc: () => "Aktywacja [Spacji] teleportuje Cię na krótki dystans." },
    { id: "shockwave", name: "Fala Uderzeniowa", icon: "💥", maxRank: 3, desc: () => "Aktywacja [Spacji] niszczy pobliskie przeszkody i zadaje dodatkowe obrażenia Bossowi!" },
    { id: "magnet", name: "Magnes XP", icon: "🧲", maxRank: 4, desc: () => "Przyciąga kule XP z większej odległości (+15% XP)." }
  ];

  const input = { left: false, right: false, pointerX: null };

  let state = "start";
  let bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);
  let score = 0;
  let depthPx = 0;
  let depthMeters = 0;
  let scrollSpeed = 114;
  let level = 1;
  let xp = 0;
  let xpToNext = 220;

  let specialEnergy = 100;
  let specialActiveTimer = 0;
  let phaseShieldTimer = 0;
  let slowMoTimer = 0;
  let comboCount = 0;
  let comboTimer = 0;
  let cameraZoom = 1;
  let invulnTimer = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let bgOffset = 0;
  let windTime = 0;
  let lastTime = 0;

  let currentBiomeIndex = 0;
  let lastBiomeDepthStep = 0;
  let biomeBannerTimer = 0;
  let biomeBannerText = "";
  let nextBossDepth = 85;
  let bossesDefeated = 0;
  let lastBossTypeIdx = -1;

  let upgrades = {};
  let currentDraft = [];

  const player = { x: W / 2, y: 125, vx: 0, vy: 0, r: 13.5, grounded: false, hasShield: false, trail: [] };

  let obstacles = [];
  let xpOrbs = [];
  let items = [];
  let bossShots = [];
  let particles = [];
  let floatingTexts = [];
  let shockwaves = [];

  // Boss FSM: null or { state: 'ENTERING'|'AIMING'|'FIRING'|'SWEEP'|'COOLDOWN', x, y, hp, maxHp, timer, targetX, angle }
  let boss = null;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rank = (id) => upgrades[id] || 0;

  function getDifficulty() {
    return clamp(depthMeters / 1200, 0, 1);
  }
  function getMaxHazardsOnScreen() {
    if (boss) return 1; // Keep shaft readable during boss fight
    if (depthMeters < 50) return 0;
    if (depthMeters < 160) return 1;
    if (depthMeters < 340) return 2;
    if (depthMeters < 620) return 3;
    return 4;
  }
  function countActiveHazards() {
    let n = 0;
    for (const ob of obstacles) {
      if (!ob.dead && (ob.kind === "saw" || ob.kind === "laser" || ob.spikeX != null)) n++;
    }
    return n;
  }

  function addShake(d, m) {
    shakeTime = Math.max(shakeTime, d);
    shakeMag = Math.max(shakeMag, m);
  }
  function spawnParticles(x, y, color, count = 12, speed = 160) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const m = rand(speed * 0.25, speed);
      particles.push({ x, y, vx: Math.cos(a) * m, vy: Math.sin(a) * m, size: rand(2, 4.5), color, life: rand(0.25, 0.55), maxLife: 0.55 });
    }
  }
  function addFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function spawnBoss() {
    const types = [
      { kind: "kong", title: "⚠ DONKEY CORE [BECZKI Z GÓRY]", color: "#ffb84d" },
      { kind: "sidewall", title: "⚠ BOCZNY ROZPRUWACZ [POZIOMY LASER]", color: "#ff4769" },
      { kind: "turbine", title: "⚠ TURBINA BURZOWA [WIATR Z DOŁU]", color: "#34d399" }
    ];
    const candidates = types.map((_, i) => i).filter((i) => i !== lastBossTypeIdx);
    const typeIdx = candidates[Math.floor(Math.random() * candidates.length)];
    lastBossTypeIdx = typeIdx;
    const spec = types[typeIdx];
    const maxHp = 100 + bossesDefeated * 35;
    boss = {
      kind: spec.kind,
      color: spec.color,
      state: "ENTERING",
      x: spec.kind === "sidewall" ? 28 : W / 2,
      y: spec.kind === "kong" ? -50 : spec.kind === "sidewall" ? H * 0.45 : H + 80,
      side: -1, // -1 left wall, 1 right wall
      hp: maxHp,
      maxHp,
      timer: 1.1,
      targetY: H * 0.45,
      gustDir: 1,
      angle: 0
    };
    bossNameEl.textContent = spec.title;
    bossBarWrap.classList.remove("hidden");
    sound.bossWarn();
    addFloatingText(W / 2, H * 0.35, spec.title, spec.color);
  }

  function damageBoss(amount) {
    if (!boss) return;
    boss.hp = Math.max(0, boss.hp - amount);
    sound.bossHit();
    spawnParticles(boss.x, boss.y, "#ff8552", 14, 180);
    if (boss.hp <= 0) {
      bossesDefeated++;
      score += 450;
      sound.bossKill();
      addShake(0.35, 11);
      spawnParticles(boss.x, boss.y, "#ffe066", 36, 260);
      addFloatingText(boss.x, boss.y - 20, "BOSS POKONANY! +450", "#fde68a");
      boss = null;
      bossShots = [];
      bossBarWrap.classList.add("hidden");
      nextBossDepth = depthMeters + 190;
      gainXp(150);
    }
  }

  // Exact tested row generator isolated from v2
  function spawnRow(yPos, isStarter = false) {
    const diff = getDifficulty();
    const roll = isStarter ? 0.99 : Math.random();

    if (roll < 0.18 + diff * 0.06) {
      const count = depthMeters >= 100 && Math.random() < 0.35 + diff * 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const radius = rand(26, 38);
        const cx = count === 2 ? (i === 0 ? rand(75, 175) : rand(285, 385)) : rand(95, W - 95);
        obstacles.push({
          kind: "wheel",
          x: cx,
          y: yPos,
          r: radius,
          angle: Math.random() * Math.PI * 2,
          rotSpeed: (Math.random() < 0.5 ? -1 : 1) * rand(1.1 + diff * 0.8, 2.0 + diff * 2.0),
          dead: false
        });
      }
    } else if (roll < 0.34 + diff * 0.1) {
      const count = depthMeters >= 150 && Math.random() < 0.25 + diff * 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const halfLen = count === 2 ? rand(46, 60) : rand(62, 86);
        const cx = count === 2 ? (i === 0 ? 120 : W - 120) : rand(120, W - 120);
        obstacles.push({
          kind: "spinner",
          x: cx,
          y: yPos,
          halfLen,
          thickness: 12,
          angle: Math.random() * Math.PI,
          rotSpeed: (Math.random() < 0.5 ? -1 : 1) * rand(0.9 + diff * 0.7, 1.8 + diff * 1.6),
          dead: false
        });
      }
    } else if (roll < 0.54) {
      const leftSlope = Math.random() < 0.5;
      const len = rand(135, 185);
      const x1 = leftSlope ? rand(30, 88) : rand(W - 88 - len, W - 30 - len);
      const y1 = yPos - 18;
      const x2 = x1 + len;
      const y2 = yPos + 20;
      obstacles.push({
        kind: "ramp",
        x1: leftSlope ? x1 : x2,
        y1,
        x2: leftSlope ? x2 : x1,
        y2,
        thickness: 12,
        dead: false
      });
      obstacles.push({
        kind: "bumper",
        x: leftSlope ? rand(W - 110, W - 55) : rand(55, 110),
        y: yPos + 4,
        r: rand(18, 24),
        pulse: 0,
        dead: false
      });
    } else if (roll < 0.74) {
      const w = rand(110, 165);
      const startX = rand(30, W - w - 30);
      obstacles.push({
        kind: "moving",
        x: startX,
        y: yPos,
        w,
        h: 15,
        vx: (Math.random() < 0.5 ? -1 : 1) * rand(65 + diff * 40, 120 + diff * 95),
        dead: false
      });
    } else {
      const gapW = isStarter ? 128 : rand(106 - diff * 26, 132 - diff * 24);
      const gapX = rand(28, W - gapW - 28);
      const spikeChance = depthMeters < 35 ? 0 : 0.14 + diff * 0.4;
      let rowHasSpike = false;

      if (gapX > 18) {
        const canSpike = !isStarter && !rowHasSpike && gapX >= 95 && countActiveHazards() < getMaxHazardsOnScreen();
        const hasSpike = canSpike && Math.random() < spikeChance;
        if (hasSpike) rowHasSpike = true;
        const spikeW = hasSpike ? Math.min(52, gapX * 0.44) : 0;
        const spikeX = hasSpike ? rand(10, gapX - spikeW - 10) : null;
        obstacles.push({ kind: "platform", x: 0, y: yPos, w: gapX, h: 15, spikeX, spikeW, dead: false });
      }
      if (W - (gapX + gapW) > 18) {
        const segW = W - (gapX + gapW);
        const canSpike = !isStarter && !rowHasSpike && segW >= 95 && countActiveHazards() < getMaxHazardsOnScreen();
        const hasSpike = canSpike && Math.random() < spikeChance;
        if (hasSpike) rowHasSpike = true;
        const spikeW = hasSpike ? Math.min(52, segW * 0.44) : 0;
        const spikeX = hasSpike ? gapX + gapW + rand(10, segW - spikeW - 10) : null;
        obstacles.push({ kind: "platform", x: gapX + gapW, y: yPos, w: segW, h: 15, spikeX, spikeW, dead: false });
      }
    }

    if (!isStarter && countActiveHazards() < getMaxHazardsOnScreen()) {
      const hazRoll = Math.random();
      const sawChance = depthMeters < 50 ? 0 : 0.08 + diff * 0.2;
      const laserChance = depthMeters < 200 ? 0 : 0.04 + diff * 0.11;
      if (hazRoll < sawChance) {
        obstacles.push({
          kind: "saw",
          x: rand(50, W - 50),
          y: yPos - ROW_SPACING * 0.48,
          r: rand(17, 22),
          angle: 0,
          vx: (Math.random() < 0.5 ? -1 : 1) * rand(50 + diff * 50, 95 + diff * 85),
          dead: false
        });
      } else if (hazRoll < sawChance + laserChance) {
        const lw = rand(85 + diff * 15, 120 + diff * 20);
        const lx = rand(40, W - lw - 40);
        const period = Math.max(2.4, 3.3 - diff * 0.7);
        obstacles.push({
          kind: "laser",
          x: lx,
          y: yPos - ROW_SPACING * 0.46,
          w: lw,
          timer: Math.random() * period * 0.45,
          period,
          dead: false
        });
      }
    }

    if (!isStarter && Math.random() < 0.78) {
      const orbCount = Math.random() < 0.25 ? 2 : 1;
      for (let i = 0; i < orbCount; i++) {
        xpOrbs.push({
          x: rand(34, W - 34),
          y: yPos - rand(22, 46),
          r: 7.5,
          value: Math.random() < 0.18 ? 24 : 14,
          phase: Math.random() * Math.PI * 2
        });
      }
    }
    if (!isStarter) {
      const ir = Math.random();
      const ix = rand(36, W - 36);
      const iy = yPos - rand(24, 52);
      if (ir < 0.24) items.push({ type: "gem", x: ix, y: iy, r: 9, phase: Math.random() * 6 });
      else if (ir < 0.275 && !player.hasShield) items.push({ type: "shield", x: ix, y: iy, r: 11, phase: Math.random() * 6 });
      else if (ir < 0.305 && slowMoTimer <= 0) items.push({ type: "slow", x: ix, y: iy, r: 11, phase: Math.random() * 6 });
    }
  }

  function resetGame() {
    score = 0;
    depthPx = 0;
    depthMeters = 0;
    scrollSpeed = 114;
    level = 1;
    xp = 0;
    xpToNext = 220;
    specialEnergy = 100;
    specialActiveTimer = 0;
    phaseShieldTimer = 0;
    slowMoTimer = 0;
    comboCount = 0;
    comboTimer = 0;
    cameraZoom = 1;
    invulnTimer = 0;
    shakeTime = 0;
    currentBiomeIndex = Math.floor(Math.random() * BIOMES.length);
    lastBiomeDepthStep = 0;
    biomeBannerTimer = 2.0;
    biomeBannerText = `STREFA: ${BIOMES[currentBiomeIndex].name}`;
    nextBossDepth = 85;
    bossesDefeated = 0;
    lastBossTypeIdx = -1;
    boss = null;
    bossBarWrap.classList.add("hidden");
    upgrades = {};
    currentDraft = [];

    player.x = W / 2;
    player.y = 125;
    player.vx = 0;
    player.vy = 0;
    player.hasShield = false;
    player.trail = [];

    obstacles = [];
    xpOrbs = [];
    items = [];
    bossShots = [];
    particles = [];
    floatingTexts = [];
    shockwaves = [];

    obstacles.push({ kind: "platform", x: W / 2 - 90, y: 220, w: 180, h: 15, spikeX: null, spikeW: 0, dead: false });
    for (let y = 220 + ROW_SPACING; y <= H + ROW_SPACING; y += ROW_SPACING) {
      spawnRow(y, y < 340);
    }
    updateHud();
  }

  function startGame() {
    resetGame();
    input.pointerX = null;
    state = "playing";
    pauseBtn.textContent = "⏸";
    startOverlay.classList.add("hidden");
    upgradeOverlay.classList.add("hidden");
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
    spawnParticles(player.x, player.y, "#ff4769", 30, 250);
    const fs = Math.floor(score);
    const isNew = fs > bestScore;
    if (isNew) {
      bestScore = fs;
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    }
    finalScoreEl.textContent = fs;
    finalDepthEl.textContent = `${depthMeters} m`;
    finalBossesEl.textContent = bossesDefeated;
    finalBestEl.textContent = bestScore;
    deathReasonEl.textContent = reason;
    newRecordBadge.classList.toggle("hidden", !isNew);
    gameOverOverlay.classList.remove("hidden");
  }

  function hitHazard(reason, knockDown = false) {
    const hasPhaseInvuln = specialActiveTimer > 0 && rank("invuln") > 0;
    if (hasPhaseInvuln || invulnTimer > 0) return false;
    if (player.hasShield || phaseShieldTimer > 0) {
      if (phaseShieldTimer > 0) {
        phaseShieldTimer = 0;
        if (rank("phaseShield") >= 2) specialEnergy = Math.min(100, specialEnergy + 20);
      } else {
        player.hasShield = false;
      }
      invulnTimer = 1.1;
      if (knockDown) {
        player.y = Math.max(player.y, CEILING_SPIKE_H + player.r + 56);
        player.vy = 260;
      } else {
        player.vy = -200;
      }
      sound.shieldBreak();
      addShake(0.2, 7);
      spawnParticles(player.x, player.y, "#34d399", 20, 200);
      addFloatingText(player.x, player.y - 16, "TARCZA URATOWAŁA!", "#a7f3d0");
      return false;
    }
    triggerGameOver(reason);
    return true;
  }

  function activateSpecial() {
    if (state !== "playing" || specialEnergy < 100 || specialActiveTimer > 0) return;
    specialEnergy = 0;
    const extraDur =
      Math.max(0, rank("ghost") - 1) * 0.4 +
      Math.max(0, rank("invuln") - 1) * 0.35 +
      Math.max(0, rank("phaseSlow") - 1) * 0.35;
    specialActiveTimer = 0.65 + extraDur;

    const hasAny =
      rank("ghost") > 0 ||
      rank("invuln") > 0 ||
      rank("phaseSlow") > 0 ||
      rank("phaseShield") > 0 ||
      rank("wrap") > 0 ||
      rank("phaseJump") > 0 ||
      rank("phaseBlink") > 0 ||
      rank("shockwave") > 0;

    sound.special();
    addShake(0.12, 4);
    spawnParticles(player.x, player.y, "#ff3e9d", hasAny ? 20 : 10, 190);
    addFloatingText(player.x, player.y - 16, hasAny ? "FAZA AKTYWNA!" : "FAZA (BRAK ULEPSZEŃ)", hasAny ? "#ffd1e8" : "#93a4c3");

    if (rank("phaseShield") > 0) phaseShieldTimer = 4.0 + (rank("phaseShield") - 1) * 2.5;
    if (rank("phaseBlink") > 0) {
      const dist = 74 + (rank("phaseBlink") - 1) * 28;
      let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      let dy = dx === 0 ? 1 : 0;
      spawnParticles(player.x, player.y, "#38e8ff", 12, 140);
      player.x = clamp(player.x + dx * dist, player.r + 4, W - player.r - 4);
      player.y = clamp(player.y + dy * dist, CEILING_SPIKE_H + player.r + 12, H - FLOOR_PADDING - player.r);
      spawnParticles(player.x, player.y, "#38e8ff", 14, 160);
    }
    if (rank("phaseJump") > 0) {
      player.vy = -(370 + (rank("phaseJump") - 1) * 75);
      spawnParticles(player.x, player.y + player.r, "#a855f7", 12, 130);
    }

    const swRank = rank("shockwave");
    if (swRank > 0) {
      const radius = 95 + swRank * 38;
      shockwaves.push({ x: player.x, y: player.y, r: 12, maxR: radius, life: 0.35, maxLife: 0.35 });
      for (const ob of obstacles) {
        const ox = ob.kind === "ramp" ? (ob.x1 + ob.x2) / 2 : ob.kind === "platform" || ob.kind === "moving" ? ob.x + ob.w / 2 : ob.x;
        const oy = ob.kind === "ramp" ? (ob.y1 + ob.y2) / 2 : ob.y;
        if ((ox - player.x) ** 2 + (oy - player.y) ** 2 <= radius * radius) {
          ob.dead = true;
          score += 30 * swRank;
        }
      }
      if (boss) damageBoss(22 + swRank * 10);
    } else if (boss && hasAny) {
      // Any active Phase near boss chips damage
      damageBoss(12);
    }
  }

  function openUpgradeDraft() {
    state = "upgrade";
    sound.levelUp();
    upgradeLevelNum.textContent = level;
    const avail = UPGRADE_POOL.filter((u) => rank(u.id) < u.maxRank).sort(() => Math.random() - 0.5);
    currentDraft = avail.slice(0, 3);
    if (currentDraft.length === 0) {
      score += 500;
      state = "playing";
      return;
    }
    upgradeCardsEl.innerHTML = "";
    currentDraft.forEach((u, idx) => {
      const r = rank(u.id);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "upgrade-card";
      btn.innerHTML = `
        <div class="upgrade-icon">${u.icon}</div>
        <div class="upgrade-body">
          <div class="upgrade-head">
            <span class="upgrade-name">${idx + 1}. ${u.name}</span>
            <span class="upgrade-rank">Poz. ${r} → ${r + 1}</span>
          </div>
          <div class="upgrade-desc">${u.desc(r)}</div>
        </div>`;
      btn.addEventListener("click", () => selectUpgrade(idx));
      upgradeCardsEl.appendChild(btn);
    });
    upgradeOverlay.classList.remove("hidden");
  }

  function selectUpgrade(idx) {
    const chosen = currentDraft[idx];
    if (!chosen) return;
    upgrades[chosen.id] = rank(chosen.id) + 1;
    upgradeOverlay.classList.add("hidden");
    state = "playing";
    lastTime = performance.now();
    addFloatingText(player.x, player.y - 18, `${chosen.icon} ${chosen.name}!`, "#fde68a");
    updateHud();
  }

  function gainXp(amount) {
    xp += amount * (1 + rank("magnet") * 0.15);
    if (xp >= xpToNext) {
      xp -= xpToNext;
      level++;
      xpToNext = Math.floor(xpToNext * 1.48 + 75);
      openUpgradeDraft();
    }
  }

  function closestPointOnSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return { x: x1, y: y1 };
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return { x: x1 + t * dx, y: y1 + t * dy };
  }

  function resolveCircleVsSegment(x1, y1, x2, y2, halfT, tangent = 0) {
    const c = closestPointOnSegment(player.x, player.y, x1, y1, x2, y2);
    const dx = player.x - c.x;
    const dy = player.y - c.y;
    const dist = Math.hypot(dx, dy);
    const minD = player.r + halfT;
    if (dist < minD && dist > 0.0001) {
      const nx = dx / dist;
      const ny = dy / dist;
      player.x += nx * (minD - dist);
      player.y += ny * (minD - dist);
      const vn = player.vx * nx + player.vy * ny;
      if (vn < 0) {
        player.vx -= nx * vn * 1.15;
        player.vy -= ny * vn * 1.15;
      }
      if (tangent !== 0) {
        player.vx += -ny * tangent;
        player.vy += nx * tangent;
      }
    }
  }

  function updateBossFSM(dt, visibleH) {
    if (!boss) return;
    boss.angle += dt * (boss.kind === "turbine" ? 4.2 : 2.0);
    boss.timer -= dt;

    if (boss.kind === "kong") {
      // BOSS 1 (TOP): Donkey Core — patrols the top & drops bouncing/rolling barrels!
      boss.y += (64 - boss.y) * Math.min(1, dt * 4);
      boss.x = clamp(W / 2 + Math.sin(windTime * 1.6) * (W * 0.36), 54, W - 54);
      if (boss.state === "ENTERING" && boss.timer <= 0) {
        boss.state = "THROW";
        boss.timer = 1.05;
      } else if (boss.state === "THROW" && boss.timer <= 0) {
        sound.bossWarn();
        bossShots.push({
          kind: "barrel",
          x: boss.x,
          y: boss.y + 24,
          vx: (Math.random() < 0.5 ? -1 : 1) * rand(85, 145),
          vy: 60,
          r: 13,
          angle: 0,
          color: "#ffb84d"
        });
        damageBoss(14);
        if (!boss) return;
        boss.timer = 1.15;
      }
    } else if (boss.kind === "sidewall") {
      // BOSS 2 (SIDE WALLS): Horizontal Laser Sweeper — clings to left/right wall & fires horizontally!
      const targetX = boss.side < 0 ? 26 : W - 26;
      boss.x += (targetX - boss.x) * Math.min(1, dt * 6);
      if (boss.state === "ENTERING") {
        if (boss.timer <= 0) {
          boss.state = "AIMING_H";
          boss.timer = 1.25;
        }
      } else if (boss.state === "AIMING_H") {
        boss.y += (clamp(player.y, 90, visibleH - 90) - boss.y) * Math.min(1, dt * 3.5);
        boss.targetY = boss.y;
        if (boss.timer <= 0) {
          boss.state = "FIRING_H";
          boss.timer = 0.52;
          sound.bossWarn();
        }
      } else if (boss.state === "FIRING_H") {
        if (Math.abs(player.y - boss.targetY) < player.r + 9) {
          if (hitHazard("Przecięty poziomym laserem Bossa!", false)) return;
        }
        if (boss.timer <= 0) {
          damageBoss(20);
          if (!boss) return;
          boss.side *= -1; // Switch to opposite wall!
          boss.state = "AIMING_H";
          boss.timer = 1.3;
        }
      }
    } else if (boss.kind === "turbine") {
      // BOSS 3 (FREE ROAM): Gravity Turbine — flies across the whole arena!
      const roamX = W * 0.5 + Math.sin(windTime * 1.35) * (W * 0.36);
      const roamY = visibleH * 0.5 + Math.sin(windTime * 2.1) * (visibleH * 0.32);
      boss.x += (clamp(roamX, 58, W - 58) - boss.x) * Math.min(1, dt * 3.5);
      boss.y += (clamp(roamY, 105, visibleH - 85) - boss.y) * Math.min(1, dt * 3.5);

      if (boss.state === "ENTERING" && boss.timer <= 0) {
        boss.state = "GUST";
        boss.timer = 1.5;
        boss.gustDir = Math.random() < 0.5 ? -1 : 1;
      } else if (boss.state === "GUST") {
        player.vx = clamp(player.vx + boss.gustDir * 240 * dt, -380, 380);
        if (boss.timer <= 0) {
          damageBoss(16);
          if (!boss) return;
          boss.state = "BARRAGE";
          boss.timer = 1.4;
          sound.bossWarn();
          for (const a of [-0.5, 0, 0.5]) {
            const aim = Math.atan2(player.y - boss.y, player.x - boss.x) + a;
            bossShots.push({ kind: "orb", x: boss.x, y: boss.y, vx: Math.cos(aim) * 220, vy: Math.sin(aim) * 220, r: 9.5, color: "#34d399" });
          }
        }
      } else if (boss.state === "BARRAGE") {
        if (boss.timer <= 0) {
          damageBoss(16);
          if (!boss) return;
          boss.state = "GUST";
          boss.timer = 1.5;
          boss.gustDir = -boss.gustDir;
        }
      }
    }

    // Update boss shots & rolling barrels
    for (let i = bossShots.length - 1; i >= 0; i--) {
      const s = bossShots[i];
      if (s.kind === "barrel") {
        s.vy = Math.min(540, s.vy + 980 * dt);
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.angle += (s.vx / s.r) * dt;
        if (s.x - s.r < 6) { s.x = 6 + s.r; s.vx = Math.abs(s.vx); }
        else if (s.x + s.r > W - 6) { s.x = W - 6 - s.r; s.vx = -Math.abs(s.vx); }
        // Bounce & roll across platforms like Donkey Kong!
        for (const ob of obstacles) {
          if (ob.dead || (ob.kind !== "platform" && ob.kind !== "moving")) continue;
          if (s.x + s.r > ob.x && s.x - s.r < ob.x + ob.w && s.vy > 0 && s.y + s.r >= ob.y && s.y + s.r <= ob.y + 18) {
            s.y = ob.y - s.r;
            s.vy = -170;
          }
        }
      } else {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }

      const dx = player.x - s.x;
      const dy = player.y - s.y;
      if (dx * dx + dy * dy < (player.r + s.r - 2) ** 2) {
        bossShots.splice(i, 1);
        if (hitHazard(s.kind === "barrel" ? "Rozgnieciony przez beczkę Bossa!" : "Trafiony pociskiem Bossa!", false)) return;
        continue;
      }
      if (s.y < -30 || s.y > visibleH + 50 || s.x < -30 || s.x > W + 30) bossShots.splice(i, 1);
    }
  }

  function updateHud() {
    const biome = BIOMES[currentBiomeIndex];
    scoreValue.textContent = Math.floor(score);
    depthValue.textContent = `${depthMeters} m`;
    biomeValue.textContent = biome.name;
    biomeValue.style.color = biome.accent;
    levelLabel.textContent = `LVL ${level} · XP`;
    xpText.textContent = `${Math.floor(xp)} / ${xpToNext}`;
    xpBarFill.style.width = `${clamp((xp / xpToNext) * 100, 0, 100)}%`;

    if (specialActiveTimer > 0) {
      specialText.textContent = `AKTYWNA ${specialActiveTimer.toFixed(1)}s`;
      specialBarFill.style.width = "100%";
    } else if (specialEnergy >= 100) {
      specialText.textContent = "GOTOWE!";
      specialBarFill.style.width = "100%";
    } else {
      specialText.textContent = `${Math.floor(specialEnergy)}%`;
      specialBarFill.style.width = `${specialEnergy}%`;
    }

    if (boss) {
      const pct = Math.ceil((boss.hp / boss.maxHp) * 100);
      bossHpText.textContent = `${pct}%`;
      bossBarFill.style.width = `${pct}%`;
    }

    const pills = [];
    if (specialActiveTimer > 0) pills.push(`<span class="pill active">⚡ FAZA ${specialActiveTimer.toFixed(1)}s</span>`);
    if (slowMoTimer > 0) pills.push(`<span class="pill">⏱ SLOW-MO ${slowMoTimer.toFixed(1)}s</span>`);
    if (comboCount >= 2 && comboTimer > 0) pills.push(`<span class="pill">🔥 COMBO x${comboCount}</span>`);
    if (player.hasShield) pills.push(`<span class="pill shield">🛡 TARCZA</span>`);
    if (phaseShieldTimer > 0) pills.push(`<span class="pill shield">🛡 TARCZA FAZY ${phaseShieldTimer.toFixed(1)}s</span>`);
    if (rank("ghost") > 0) pills.push(`<span class="pill">👻 PRZENIKANIE x${rank("ghost")}</span>`);
    if (rank("invuln") > 0) pills.push(`<span class="pill">💎 NIEŚMIERT. x${rank("invuln")}</span>`);
    if (rank("phaseSlow") > 0) pills.push(`<span class="pill">⏱ FAZA SLOW x${rank("phaseSlow")}</span>`);
    if (rank("wrap") > 0) pills.push(`<span class="pill">🌀 PORTAL${rank("wrap") >= 2 ? " (ZAWSZE)" : " (FAZA)"}</span>`);
    if (rank("phaseJump") > 0) pills.push(`<span class="pill">🦘 SKOK x${rank("phaseJump")}</span>`);
    if (rank("phaseBlink") > 0) pills.push(`<span class="pill">✨ BLINK x${rank("phaseBlink")}</span>`);
    if (rank("shockwave") > 0) pills.push(`<span class="pill">💥 FALA x${rank("shockwave")}</span>`);
    if (rank("magnet") > 0) pills.push(`<span class="pill">🧲 MAGNES x${rank("magnet")}</span>`);
    statusPills.innerHTML = pills.join("");
  }

  function update(dt) {
    windTime += dt;
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (phaseShieldTimer > 0) phaseShieldTimer = Math.max(0, phaseShieldTimer - dt);
    if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - dt);
    if (biomeBannerTimer > 0) biomeBannerTimer = Math.max(0, biomeBannerTimer - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboCount = 0;
    }

    const isPhasing = specialActiveTimer > 0;
    if (specialActiveTimer > 0) specialActiveTimer = Math.max(0, specialActiveTimer - dt);
    else if (specialEnergy < 100) specialEnergy = Math.min(100, specialEnergy + 16 * (1 + rank("phaseRecharge") * 0.25) * dt);

    // Random biome switching every 180m (always picks a different biome)
    const biomeStep = Math.floor(depthMeters / 180);
    if (biomeStep > lastBiomeDepthStep) {
      lastBiomeDepthStep = biomeStep;
      const others = BIOMES.map((_, idx) => idx).filter((idx) => idx !== currentBiomeIndex);
      currentBiomeIndex = others[Math.floor(Math.random() * others.length)];
      biomeBannerText = `STREFA: ${BIOMES[currentBiomeIndex].name}`;
      biomeBannerTimer = 2.6;
    }
    const biome = BIOMES[currentBiomeIndex];

    // Spawn Boss at milestone depth
    if (!boss && depthMeters >= nextBossDepth) {
      spawnBoss();
    }

    const diff = getDifficulty();
    const baseSpeed = Math.min(340, 114 + Math.pow(depthMeters, 0.72) * 1.45);
    let speedMult = 1;
    if (isPhasing && rank("phaseSlow") > 0) speedMult *= 0.6;
    if (slowMoTimer > 0) speedMult *= 0.55;
    scrollSpeed = baseSpeed * speedMult;

    const targetZoom = 1 - diff * 0.2;
    cameraZoom += (targetZoom - cameraZoom) * Math.min(1, dt * 2.5);
    const visibleH = H / cameraZoom;

    const dyWorld = scrollSpeed * dt;
    depthPx += dyWorld;
    depthMeters = Math.floor(depthPx / 18);
    score += dyWorld * 0.09;
    bgOffset = (bgOffset + dyWorld * 0.5) % 44;

    // Player horizontal + biome wind
    let dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir === 0 && input.pointerX !== null) {
      const d = input.pointerX - player.x;
      if (Math.abs(d) > 8) dir = Math.sign(d);
    }
    if (dir !== 0) player.vx += dir * 2250 * dt;
    else player.vx *= Math.pow(0.0008, dt);

    if (biome.wind !== 0) {
      const windDir = Math.sin(windTime * 0.9) >= 0 ? 1 : -1;
      player.vx += windDir * biome.wind * dt;
    }
    player.vx = clamp(player.vx, -360, 360);

    player.vy = Math.min(720, player.vy + biome.gravity * dt);
    const prevY = player.y;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    const canWrap = rank("wrap") >= 2 || (rank("wrap") === 1 && isPhasing);
    if (canWrap) {
      if (player.x < -player.r) player.x = W + player.r;
      else if (player.x > W + player.r) player.x = -player.r;
    } else {
      if (player.x - player.r < 4) {
        player.x = 4 + player.r;
        player.vx = Math.max(0, player.vx * -0.2);
      } else if (player.x + player.r > W - 4) {
        player.x = W - 4 - player.r;
        player.vx = Math.min(0, player.vx * -0.2);
      }
    }

    // Update obstacles
    for (const ob of obstacles) {
      if (ob.kind === "ramp") {
        ob.y1 -= dyWorld;
        ob.y2 -= dyWorld;
      } else {
        ob.y -= dyWorld;
      }
      if (ob.kind === "wheel" || ob.kind === "spinner") ob.angle += ob.rotSpeed * dt;
      else if (ob.kind === "moving") {
        ob.x += ob.vx * dt;
        if (ob.x < 10) { ob.x = 10; ob.vx = Math.abs(ob.vx); }
        else if (ob.x + ob.w > W - 10) { ob.x = W - 10 - ob.w; ob.vx = -Math.abs(ob.vx); }
      } else if (ob.kind === "bumper" && ob.pulse > 0) ob.pulse = Math.max(0, ob.pulse - dt * 4);
      else if (ob.kind === "saw") {
        ob.angle += 7.5 * dt;
        ob.x += ob.vx * dt;
        if (ob.x - ob.r < 14) { ob.x = 14 + ob.r; ob.vx = Math.abs(ob.vx); }
        else if (ob.x + ob.r > W - 14) { ob.x = W - 14 - ob.r; ob.vx = -Math.abs(ob.vx); }
      } else if (ob.kind === "laser") ob.timer = (ob.timer + dt) % ob.period;
    }

    // Collisions
    const canGhost = isPhasing && rank("ghost") > 0;
    for (const ob of obstacles) {
      if (ob.dead) continue;
      if (ob.kind === "saw") {
        if ((player.x - ob.x) ** 2 + (player.y - ob.y) ** 2 < (player.r + ob.r - 2) ** 2) {
          if (hitHazard("Przecięty przez piłę tarczową!", false)) return;
        }
        continue;
      }
      if (ob.kind === "laser") {
        if (ob.timer >= ob.period * 0.82 && player.x + player.r * 0.55 > ob.x && player.x - player.r * 0.55 < ob.x + ob.w && Math.abs(player.y - ob.y) < player.r + 2) {
          if (hitHazard("Spalony przez wiązkę lasera!", false)) return;
        }
        continue;
      }
      if (canGhost) continue;

      if (ob.kind === "platform" || ob.kind === "moving") {
        if (player.x + player.r * 0.72 > ob.x && player.x - player.r * 0.72 < ob.x + ob.w) {
          if (player.vy >= 0 && prevY + player.r <= ob.y + dyWorld + 9 && player.y + player.r >= ob.y) {
            player.y = ob.y - player.r;
            player.vy = 0;
            if (ob.kind === "moving") player.x += ob.vx * dt;
            if (ob.spikeX != null && player.x + player.r * 0.55 > ob.spikeX && player.x - player.r * 0.55 < ob.spikeX + ob.spikeW) {
              if (hitHazard("Nadziałeś się na kolce na platformie!", false)) return;
            }
          }
        }
      } else if (ob.kind === "wheel") {
        const dx = player.x - ob.x;
        const dy = player.y - ob.y;
        const dist = Math.hypot(dx, dy);
        if (dist < player.r + ob.r && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          player.x = ob.x + nx * (player.r + ob.r);
          player.y = ob.y + ny * (player.r + ob.r);
          const vn = player.vx * nx + player.vy * ny;
          if (vn < 0) { player.vx -= nx * vn * 1.1; player.vy -= ny * vn * 1.1; }
          player.vx += -ny * ob.rotSpeed * 42;
        }
      } else if (ob.kind === "bumper") {
        const dx = player.x - ob.x;
        const dy = player.y - ob.y;
        const dist = Math.hypot(dx, dy);
        if (dist < player.r + ob.r && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          player.x = ob.x + nx * (player.r + ob.r);
          player.y = ob.y + ny * (player.r + ob.r);
          player.vx = nx * 350;
          player.vy = ny * 350;
          ob.pulse = 1;
          score += 15;
          sound.bounce();
          spawnParticles(ob.x + nx * ob.r, ob.y + ny * ob.r, "#38e8ff", 10, 170);
        }
      } else if (ob.kind === "spinner") {
        const c = Math.cos(ob.angle) * ob.halfLen;
        const s = Math.sin(ob.angle) * ob.halfLen;
        resolveCircleVsSegment(ob.x - c, ob.y - s, ob.x + c, ob.y + s, ob.thickness * 0.5, ob.rotSpeed * 32);
      } else if (ob.kind === "ramp") {
        resolveCircleVsSegment(ob.x1, ob.y1, ob.x2, ob.y2, ob.thickness * 0.5, 0);
      }
    }

    // Boss FSM update
    updateBossFSM(dt, visibleH);
    if (state !== "playing") return;

    const maxY = H - FLOOR_PADDING - player.r;
    if (player.y > maxY) {
      player.y = maxY;
      player.vy = 0;
    }

    if (player.y - player.r <= CEILING_SPIKE_H) {
      if ((isPhasing && rank("invuln") > 0) || invulnTimer > 0) {
        player.y = CEILING_SPIKE_H + player.r + 2;
        player.vy = Math.max(player.vy, 160);
      } else if (hitHazard("Zmiażdżony przez kolce na suficie!", true)) return;
    }

    obstacles = obstacles.filter((ob) => !ob.dead && (ob.kind === "ramp" ? Math.max(ob.y1, ob.y2) : ob.y + 40) > -40);
    let lowestY = 0;
    for (const ob of obstacles) lowestY = Math.max(lowestY, ob.kind === "ramp" ? Math.max(ob.y1, ob.y2) : ob.y);
    while (lowestY < visibleH + ROW_SPACING) {
      lowestY += ROW_SPACING;
      spawnRow(lowestY, false);
    }

    // XP Orbs
    const magnetRange = 65 + rank("magnet") * 48;
    for (let i = xpOrbs.length - 1; i >= 0; i--) {
      const o = xpOrbs[i];
      o.y -= dyWorld;
      o.phase += dt * 5;
      const dx = player.x - o.x;
      const dy = player.y - o.y;
      const dist = Math.hypot(dx, dy);
      if (dist < magnetRange && dist > 1) {
        const pull = (260 + rank("magnet") * 90) * dt;
        o.x += (dx / dist) * pull;
        o.y += (dy / dist) * pull;
      }
      if (dist <= player.r + o.r + 4) {
        score += o.value;
        sound.xp();
        spawnParticles(o.x, o.y, "#ffe066", 9, 130);
        addFloatingText(o.x, o.y - 6, `+${o.value} XP`, "#fde68a");
        xpOrbs.splice(i, 1);
        gainXp(o.value);
        if (state !== "playing") return;
      } else if (o.y < -30) xpOrbs.splice(i, 1);
    }

    // Collectibles
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.y -= dyWorld;
      it.phase += dt * 4.2;
      if ((player.x - it.x) ** 2 + (player.y - it.y) ** 2 <= (player.r + it.r + 3) ** 2) {
        if (it.type === "gem") {
          comboCount++;
          comboTimer = 3.2;
          const b = 25 * Math.min(comboCount, 5);
          score += b;
          sound.gem(comboCount);
          spawnParticles(it.x, it.y, "#ffd166", 14, 160);
          addFloatingText(it.x, it.y - 8, `+${b}`, "#fde68a");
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
      } else if (it.y < -30) items.splice(i, 1);
    }

    player.trail.push({ x: player.x, y: player.y, phasing: isPhasing });
    if (player.trail.length > 14) player.trail.shift();
    for (const t of player.trail) t.y -= dyWorld * 0.5;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 280 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      sw.r = sw.maxR * (1 - sw.life / sw.maxLife);
      if (sw.life <= 0) shockwaves.splice(i, 1);
    }
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 48 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    updateHud();
  }

  function render() {
    const biome = BIOMES[currentBiomeIndex];
    ctx.save();
    if (shakeTime > 0) ctx.translate((Math.random() - 0.5) * 2 * shakeMag, (Math.random() - 0.5) * 2 * shakeMag);

    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, biome.bgTop);
    bgGrad.addColorStop(1, biome.bgBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const visibleH = H / cameraZoom;
    ctx.translate(W * 0.5, 0);
    ctx.scale(cameraZoom, cameraZoom);
    ctx.translate(-W * 0.5, 0);

    // Wind streaks in Wind Biome
    if (biome.wind !== 0) {
      const wd = Math.sin(windTime * 0.9) >= 0 ? 1 : -1;
      ctx.strokeStyle = "rgba(52, 211, 153, 0.16)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const wy = ((i * 110 + bgOffset * 2) % visibleH);
        const wx = (((windTime * 220 * wd + i * 73) % W) + W) % W;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx + wd * 42, wy);
        ctx.stroke();
      }
    }

    // Grid (pulses magenta during Special State just like v2!)
    ctx.strokeStyle = specialActiveTimer > 0 ? "rgba(255, 62, 157, 0.14)" : biome.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 46) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, visibleH);
      ctx.stroke();
    }
    for (let y = -bgOffset; y <= visibleH; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Shaft side boundary glow when zoomed out
    if (cameraZoom < 0.995) {
      ctx.fillStyle = "rgba(6, 5, 16, 0.55)";
      ctx.fillRect(-120, 0, 120, visibleH);
      ctx.fillRect(W, 0, 120, visibleH);
      ctx.strokeStyle = biome.accent;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, visibleH);
      ctx.moveTo(W, 0);
      ctx.lineTo(W, visibleH);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Slow-mo pickup vignette
    if (slowMoTimer > 0) {
      const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.7);
      vig.addColorStop(0, "rgba(56, 232, 255, 0)");
      vig.addColorStop(1, "rgba(56, 232, 255, 0.16)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, visibleH);
    }

    // Portal edges glow if Wrap unlocked
    if (rank("wrap") > 0) {
      ctx.fillStyle = "rgba(56, 232, 255, 0.32)";
      ctx.fillRect(0, 0, 3, visibleH);
      ctx.fillRect(W - 3, 0, 3, visibleH);
    }

    // Obstacles (full v2-grade neon polish)
    for (const ob of obstacles) {
      ctx.save();
      if (specialActiveTimer > 0 && rank("ghost") > 0 && ob.kind !== "saw" && ob.kind !== "laser") ctx.globalAlpha = 0.38;

      if (ob.kind === "platform" || ob.kind === "moving") {
        const isMov = ob.kind === "moving";
        ctx.fillStyle = isMov ? "#2e1a4d" : "#1c2248";
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.fillStyle = isMov ? "#ff3e9d" : biome.accent;
        ctx.shadowColor = isMov ? "#ff3e9d" : biome.accent;
        ctx.shadowBlur = 8;
        ctx.fillRect(ob.x, ob.y, ob.w, 4);
        ctx.shadowBlur = 0;

        if (ob.spikeX != null) {
          const c = Math.max(3, Math.floor(ob.spikeW / 10));
          const sw = ob.spikeW / c;
          ctx.fillStyle = "#ff4769";
          ctx.shadowColor = "#ff4769";
          ctx.shadowBlur = 8;
          ctx.beginPath();
          for (let i = 0; i < c; i++) {
            const sx = ob.spikeX + i * sw;
            ctx.moveTo(sx, ob.y);
            ctx.lineTo(sx + sw * 0.5, ob.y - 11);
            ctx.lineTo(sx + sw, ob.y);
          }
          ctx.closePath();
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      } else if (ob.kind === "saw") {
        ctx.translate(ob.x, ob.y);
        ctx.rotate(ob.angle);
        ctx.fillStyle = "#ff2e5b";
        ctx.shadowColor = "#ff2e5b";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        for (let i = 0; i < 20; i++) {
          const a = (i * Math.PI) / 10;
          const r = i % 2 === 0 ? ob.r : ob.r * 0.68;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#260814";
        ctx.beginPath();
        ctx.arc(0, 0, ob.r * 0.34, 0, Math.PI * 2);
        ctx.fill();
      } else if (ob.kind === "laser") {
        const ratio = ob.timer / ob.period;
        const isOn = ratio >= 0.82;
        const isFading = ratio >= 0.94;
        const isWarn = !isOn && ratio >= 0.55;

        if (isOn) {
          const fadeBlink = isFading && Math.floor(ob.timer * 40) % 2 === 0;
          ctx.globalAlpha = fadeBlink ? 0.35 : 1;
          ctx.strokeStyle = isFading ? "#ff8fa3" : "#ff2e5b";
          ctx.lineWidth = isFading ? 3.5 : 6;
          ctx.shadowColor = "#ff2e5b";
          ctx.shadowBlur = isFading ? 6 : 14;
          ctx.beginPath();
          ctx.moveTo(ob.x, ob.y);
          ctx.lineTo(ob.x + ob.w, ob.y);
          ctx.stroke();
          ctx.strokeStyle = "#fff0f3";
          ctx.lineWidth = isFading ? 1 : 2;
          ctx.beginPath();
          ctx.moveTo(ob.x, ob.y);
          ctx.lineTo(ob.x + ob.w, ob.y);
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.globalAlpha = 1;
        } else if (isWarn) {
          const charge = (ratio - 0.55) / 0.27;
          const pulse = 0.45 + 0.55 * Math.abs(Math.sin(charge * Math.PI * 6));
          ctx.setLineDash([7, 5]);
          ctx.strokeStyle = `rgba(255, 184, 77, ${pulse})`;
          ctx.lineWidth = 1.5 + charge * 2;
          ctx.beginPath();
          ctx.moveTo(ob.x, ob.y);
          ctx.lineTo(ob.x + ob.w, ob.y);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = `rgba(255, 184, 77, ${0.35 + charge * 0.5})`;
          ctx.beginPath();
          ctx.arc(ob.x, ob.y, 5 + charge * 6, 0, Math.PI * 2);
          ctx.arc(ob.x + ob.w, ob.y, 5 + charge * 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = isOn ? "#ff2e5b" : isWarn ? "#ffb84d" : "#5e2a3a";
        ctx.fillRect(ob.x - 5, ob.y - 6, 8, 12);
        ctx.fillRect(ob.x + ob.w - 3, ob.y - 6, 8, 12);
      } else if (ob.kind === "wheel") {
        ctx.translate(ob.x, ob.y);
        ctx.rotate(ob.angle);
        ctx.fillStyle = "#1d1a38";
        ctx.strokeStyle = biome.accent;
        ctx.shadowColor = biome.accent;
        ctx.shadowBlur = 10;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, ob.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = biome.accent;
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * ob.r, Math.sin(a) * ob.r);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ob.kind === "spinner") {
        ctx.translate(ob.x, ob.y);
        ctx.rotate(ob.angle);
        ctx.fillStyle = "#ffb84d";
        ctx.shadowColor = "#ffb84d";
        ctx.shadowBlur = 12;
        ctx.fillRect(-ob.halfLen, -ob.thickness / 2, ob.halfLen * 2, ob.thickness);
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ob.kind === "ramp") {
        ctx.strokeStyle = biome.accent;
        ctx.lineWidth = ob.thickness;
        ctx.lineCap = "round";
        ctx.shadowColor = biome.accent;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.moveTo(ob.x1, ob.y1);
        ctx.lineTo(ob.x2, ob.y2);
        ctx.stroke();
      } else if (ob.kind === "bumper") {
        const sc = 1 + ob.pulse * 0.25;
        ctx.translate(ob.x, ob.y);
        ctx.scale(sc, sc);
        ctx.fillStyle = "rgba(56, 232, 255, 0.25)";
        ctx.strokeStyle = "#38e8ff";
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 14;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, ob.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Boss rendering (Top Kong, Sidewall Horizontal Laser, Bottom Turbine!)
    if (boss) {
      if (boss.state === "AIMING_H") {
        ctx.save();
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = "rgba(255, 184, 77, 0.85)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, boss.targetY);
        ctx.lineTo(W, boss.targetY);
        ctx.stroke();
        ctx.restore();
      } else if (boss.state === "FIRING_H") {
        ctx.save();
        ctx.strokeStyle = "#ff2e5b";
        ctx.lineWidth = 14;
        ctx.shadowColor = "#ff2e5b";
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.moveTo(0, boss.targetY);
        ctx.lineTo(W, boss.targetY);
        ctx.stroke();
        ctx.strokeStyle = "#fff0f3";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(0, boss.targetY);
        ctx.lineTo(W, boss.targetY);
        ctx.stroke();
        ctx.restore();
      } else if (boss.state === "GUST") {
        const gd = boss.gustDir || 1;
        ctx.save();
        ctx.strokeStyle = "rgba(52, 211, 153, 0.4)";
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 6; i++) {
          const gy = 80 + i * 95;
          const gx = (((windTime * 360 * gd + i * 67) % W) + W) % W;
          ctx.beginPath();
          ctx.moveTo(gx, gy);
          ctx.lineTo(gx + gd * 55, gy);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.shadowColor = boss.color;
      ctx.shadowBlur = 18;

      if (boss.kind === "kong") {
        // Donkey Core (wide amber mech platform at the top)
        ctx.fillStyle = "#3b2108";
        ctx.strokeStyle = "#ffb84d";
        ctx.lineWidth = 3.5;
        ctx.fillRect(-34, -18, 68, 36);
        ctx.strokeRect(-34, -18, 68, 36);
        ctx.fillStyle = "#ffe066";
        ctx.fillRect(-16, -6, 10, 10);
        ctx.fillRect(6, -6, 10, 10);
      } else if (boss.kind === "sidewall") {
        // Side-wall horizontal cannon
        ctx.fillStyle = "#2b0c1a";
        ctx.strokeStyle = "#ff4769";
        ctx.lineWidth = 3.5;
        ctx.fillRect(-20, -28, 40, 56);
        ctx.strokeRect(-20, -28, 40, 56);
        ctx.fillStyle = "#ff2e5b";
        ctx.beginPath();
        ctx.arc(boss.side < 0 ? 12 : -12, 0, 8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // 4-blade emerald spinning turbine
        ctx.rotate(boss.angle);
        ctx.fillStyle = "#0b2e26";
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI / 2);
          ctx.fillRect(-7, -36, 14, 24);
          ctx.strokeRect(-7, -36, 14, 24);
        }
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#a7f3d0";
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Boss shots & Donkey Kong rolling barrels
    for (const s of bossShots) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.shadowColor = s.color || "#ff2e5b";
      ctx.shadowBlur = 12;
      if (s.kind === "barrel") {
        ctx.rotate(s.angle);
        ctx.fillStyle = "#5c3310";
        ctx.strokeStyle = "#ffb84d";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-s.r + 3, 0);
        ctx.lineTo(s.r - 3, 0);
        ctx.moveTo(0, -s.r + 3);
        ctx.lineTo(0, s.r - 3);
        ctx.stroke();
      } else {
        ctx.fillStyle = s.color || "#ff4769";
        ctx.beginPath();
        ctx.arc(0, 0, s.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-2, -2, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // XP Orbs (glow + specular highlight)
    for (const o of xpOrbs) {
      ctx.save();
      ctx.translate(o.x, o.y + Math.sin(o.phase) * 3);
      ctx.shadowColor = "#ffe066";
      ctx.shadowBlur = 10;
      ctx.fillStyle = o.value > 20 ? "#ff9f1c" : "#ffe066";
      ctx.beginPath();
      ctx.arc(0, 0, o.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-2, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Collectibles (full v2 diamond gem, shield ring, slow-mo ring)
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

    // Shockwaves (magenta like v2)
    for (const sw of shockwaves) {
      ctx.save();
      ctx.globalAlpha = clamp(sw.life / sw.maxLife, 0, 1);
      ctx.strokeStyle = "#ff3e9d";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Player trail (identical to v2)
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      const frac = (i + 1) / player.trail.length;
      ctx.fillStyle = t.phasing ? `rgba(255, 62, 157, ${frac * 0.45})` : `rgba(56, 232, 255, ${frac * 0.26})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, player.r * frac * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player orb (identical to v2)
    if (state !== "gameover") {
      ctx.save();
      ctx.translate(player.x, player.y);
      if (player.hasShield || phaseShieldTimer > 0) {
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.5;
        ctx.shadowColor = "#34d399";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(0, 0, player.r + 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (specialActiveTimer > 0) {
        ctx.strokeStyle = "#ff3e9d";
        ctx.lineWidth = 3;
        ctx.shadowColor = "#ff3e9d";
        ctx.shadowBlur = 20;
        ctx.beginPath();
        ctx.arc(0, 0, player.r + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.shadowColor = specialActiveTimer > 0 ? "#ff3e9d" : "#38e8ff";
      ctx.shadowBlur = 18;
      const g = ctx.createRadialGradient(-3, -3, 2, 0, 0, player.r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.5, specialActiveTimer > 0 ? "#ff85c0" : "#67f3ff");
      g.addColorStop(1, specialActiveTimer > 0 ? "#ff3e9d" : "#7c3aed");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, player.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Bottom-edge Danger Indicators
    const nowPulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.016);
    for (const ob of obstacles) {
      if (ob.dead) continue;
      let hx = null;
      let hw = 28;
      if (ob.kind === "saw") { hx = ob.x; hw = ob.r * 2; }
      else if (ob.kind === "laser") { hx = ob.x + ob.w * 0.5; hw = ob.w; }
      else if ((ob.kind === "platform" || ob.kind === "moving") && ob.spikeX != null) { hx = ob.spikeX + ob.spikeW * 0.5; hw = ob.spikeW; }

      if (hx !== null && ob.y > visibleH - 4 && ob.y < visibleH + 175) {
        const alpha = clamp(0.35 + (1 - (ob.y - (visibleH - 4)) / 179) * 0.65, 0, 1) * nowPulse;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#ff2e5b";
        ctx.shadowColor = "#ff2e5b";
        ctx.shadowBlur = 10;
        const barW = clamp(hw, 24, 140);
        ctx.fillRect(clamp(hx - barW * 0.5, 6, W - barW - 6), visibleH - 5, barW, 5);
        const bx = clamp(hx, 18, W - 18);
        ctx.fillStyle = "rgba(255, 46, 91, 0.9)";
        ctx.beginPath();
        ctx.arc(bx, visibleH - 20, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 13px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", bx, visibleH - 19.5);
        ctx.restore();
      }
    }

    for (const p of particles) {
      ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    for (const ft of floatingTexts) {
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Biome banner
    if (biomeBannerTimer > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(biomeBannerTimer, 0, 1);
      ctx.fillStyle = "rgba(8, 12, 24, 0.8)";
      ctx.fillRect(W * 0.5 - 140, 68, 280, 38);
      ctx.strokeStyle = biome.accent;
      ctx.strokeRect(W * 0.5 - 140, 68, 280, 38);
      ctx.fillStyle = biome.accent;
      ctx.font = "900 15px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(biomeBannerText, W * 0.5, 92);
      ctx.restore();
    }

    // Ceiling spikes
    ctx.fillStyle = "#ff4769";
    ctx.beginPath();
    for (let i = 0; i < Math.ceil(W / 16); i++) {
      ctx.moveTo(i * 16, 0);
      ctx.lineTo(i * 16 + 8, CEILING_SPIKE_H);
      ctx.lineTo(i * 16 + 16, 0);
    }
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function loop(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    if (state === "playing") update(dt);
    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("keydown", (e) => {
    if (state === "upgrade") {
      if (e.key === "1") selectUpgrade(0);
      else if (e.key === "2") selectUpgrade(1);
      else if (e.key === "3") selectUpgrade(2);
      return;
    }
    if (e.code === "ArrowLeft" || e.code === "KeyA") { input.left = true; input.pointerX = null; }
    else if (e.code === "ArrowRight" || e.code === "KeyD") { input.right = true; input.pointerX = null; }
    else if (e.code === "Space") { e.preventDefault(); if (state === "playing") activateSpecial(); else if (state === "start") startGame(); }
    else if (e.code === "KeyP" || e.code === "Escape") { if (state === "playing" || state === "paused") togglePause(); }
    else if (e.code === "KeyM") sound.toggle();
    else if (e.code === "Enter" && (state === "start" || state === "gameover")) startGame();
  });
  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") input.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") input.right = false;
  });

  function bindHold(btn, k) {
    btn.addEventListener("pointerdown", (e) => { e.preventDefault(); input[k] = true; });
    const up = (e) => { e.preventDefault(); input[k] = false; };
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
  }
  bindHold(leftTouchBtn, "left");
  bindHold(rightTouchBtn, "right");
  specialTouchBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); activateSpecial(); });

  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  restartPauseBtn.addEventListener("click", startGame);
  resumeBtn.addEventListener("click", togglePause);
  pauseBtn.addEventListener("click", () => { if (state === "playing" || state === "paused") togglePause(); });
  muteBtn.addEventListener("click", () => sound.toggle());

  resetGame();
  requestAnimationFrame(loop);
})();
