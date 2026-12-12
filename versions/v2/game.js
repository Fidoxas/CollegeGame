(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // HUD elements
  const scoreValue = document.getElementById("scoreValue");
  const depthValue = document.getElementById("depthValue");
  const levelValue = document.getElementById("levelValue");
  const xpText = document.getElementById("xpText");
  const xpBarFill = document.getElementById("xpBarFill");
  const specialText = document.getElementById("specialText");
  const specialBarFill = document.getElementById("specialBarFill");
  const statusPills = document.getElementById("statusPills");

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
  const finalLevelEl = document.getElementById("finalLevel");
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
  const STORAGE_KEY = "neonDropHighScore_v2";

  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupCanvas();
  window.addEventListener("resize", setupCanvas);

  // Procedural Web Audio synth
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
      toggle() {
        muted = !muted;
        muteBtn.textContent = muted ? "🔇" : "🔊";
      },
      bounce() {
        playTone(260, 0.11, "triangle", 0.08, 520);
      },
      xp() {
        playTone(620, 0.08, "sine", 0.07, 940);
      },
      gem(combo) {
        const base = 520 + Math.min(combo, 8) * 55;
        playTone(base, 0.09, "sine", 0.08, base * 1.35);
      },
      powerup() {
        playTone(420, 0.12, "triangle", 0.09, 880);
        setTimeout(() => playTone(660, 0.15, "sine", 0.08, 1180), 70);
      },
      special() {
        playTone(320, 0.22, "sawtooth", 0.08, 920);
      },
      blink() {
        playTone(760, 0.09, "triangle", 0.08, 280);
      },
      jump() {
        playTone(240, 0.1, "sine", 0.07, 480);
      },
      levelUp() {
        playTone(440, 0.12, "triangle", 0.09, 660);
        setTimeout(() => playTone(660, 0.14, "triangle", 0.09, 880), 90);
        setTimeout(() => playTone(880, 0.2, "sine", 0.09, 1320), 180);
      },
      shieldBreak() {
        playTone(380, 0.18, "sawtooth", 0.1, 120);
      },
      gameOver() {
        playTone(280, 0.22, "sawtooth", 0.1, 110);
        setTimeout(() => playTone(150, 0.34, "triangle", 0.1, 50), 140);
      }
    };
  })();

  // Roguelike Upgrade Pool (Phase starts empty — upgrades add every effect to Space!)
  const UPGRADE_POOL = [
    {
      id: "ghost",
      name: "Przenikanie",
      icon: "👻",
      maxRank: 4,
      desc: (r) =>
        r === 0
          ? "Podczas Fazy [Spacja] przenikasz przez wszystkie platformy, koła i rampy."
          : "Wydłuża czas trwania Fazy [Spacja] o +0.40s."
    },
    {
      id: "invuln",
      name: "Nieśmiertelność",
      icon: "💎",
      maxRank: 4,
      desc: (r) =>
        r === 0
          ? "Podczas Fazy [Spacja] jesteś całkowicie odporny na piły, lasery, kolce i sufit."
          : "Wydłuża czas trwania Fazy [Spacja] o +0.35s."
    },
    {
      id: "phaseSlow",
      name: "Spowolnienie Czasu",
      icon: "⏱",
      maxRank: 3,
      desc: (r) =>
        r === 0
          ? "Podczas Fazy [Spacja] świat zwalnia o 40%, ułatwiając precyzyjne manewry."
          : "Wydłuża czas trwania Fazy [Spacja] o +0.35s."
    },
    {
      id: "phaseRecharge",
      name: "Szybkie Ładowanie",
      icon: "🔋",
      maxRank: 4,
      desc: () => "Energia Stanu Specjalnego [Spacja] ładuje się o 25% szybciej."
    },
    {
      id: "wrap",
      name: "Portal Krawędzi",
      icon: "🌀",
      maxRank: 2,
      desc: (r) =>
        r === 0
          ? "Podczas Stanu Specjalnego [Spacja] przechodzisz z lewej krawędzi ekranu na prawą i odwrotnie!"
          : "Przechodzenie przez krawędzie działa teraz ZAWSZE, a dodatkowo ładuje +10% Fazy."
    },
    {
      id: "phaseJump",
      name: "Skok w Fazie",
      icon: "🦘",
      maxRank: 3,
      desc: (r) =>
        r === 0
          ? "Aktywacja Stanu Specjalnego [Spacja] wybija Cię mocno w górę."
          : "Wzmacnia wybicie w górę przy aktywacji [Spacji]."
    },
    {
      id: "phaseBlink",
      name: "Teleport w Fazie",
      icon: "✨",
      maxRank: 3,
      desc: (r) =>
        r === 0
          ? "Aktywacja [Spacji] natychmiast teleportuje Cię na krótki dystans w kierunku ruchu (lub w dół)."
          : "Zwiększa dystans teleportacji przy aktywacji [Spacji]."
    },
    {
      id: "shockwave",
      name: "Fala Uderzeniowa",
      icon: "💥",
      maxRank: 3,
      desc: (r) =>
        r === 0
          ? "Aktywacja [Spacji] rozbija pobliskie przeszkody i zagrożenia."
          : "Zwiększa promień fali uderzeniowej i daje dodatkowe punkty za zniszczone obiekty."
    },
    {
      id: "magnet",
      name: "Magnes XP",
      icon: "🧲",
      maxRank: 4,
      desc: () => "Pasywnie przyciąga kule XP z większej odległości i zwiększa zdobywane XP o +15%."
    },
    {
      id: "phaseShield",
      name: "Tarcza Fazy",
      icon: "🛡",
      maxRank: 3,
      desc: (r) =>
        r === 0
          ? "Aktywacja Fazy [Spacja] otacza Cię tarczą ochronną na 4.0s (pochłania 1 trafienie)."
          : `Wydłuża czas tarczy po Fazie do ${(4 + r * 2.5).toFixed(1)}s i oddaje +20% energii Fazy po jej zbiciu.`
    }
  ];

  // Input
  const input = {
    left: false,
    right: false,
    pointerX: null
  };

  // State
  let state = "start"; // start | playing | upgrade | paused | gameover
  let bestScore = Number(localStorage.getItem(STORAGE_KEY) || 0);

  let score = 0;
  let depthPx = 0;
  let depthMeters = 0;
  let scrollSpeed = 122;
  let level = 1;
  let xp = 0;
  let xpToNext = 90;

  let specialEnergy = 100; // 0..100
  let specialActiveTimer = 0;
  let phaseShieldTimer = 0;
  let slowMoTimer = 0;
  let comboCount = 0;
  let comboTimer = 0;
  let cameraZoom = 1;
  let blinkCooldown = 0;
  let invulnTimer = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let bgOffset = 0;
  let lastTime = 0;

  let upgrades = {};
  let currentDraft = [];

  const player = {
    x: W / 2,
    y: 130,
    vx: 0,
    vy: 0,
    r: 13.5,
    grounded: false,
    jumpsLeft: 0,
    hasShield: false,
    trail: []
  };

  let obstacles = [];
  let xpOrbs = [];
  let items = [];
  let particles = [];
  let floatingTexts = [];
  let shockwaves = [];

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }
  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }
  function rank(id) {
    return upgrades[id] || 0;
  }

  function addShake(duration, mag) {
    shakeTime = Math.max(shakeTime, duration);
    shakeMag = Math.max(shakeMag, mag);
  }

  function spawnParticles(x, y, color, count = 12, speed = 160) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const m = rand(speed * 0.25, speed);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * m,
        vy: Math.sin(a) * m,
        size: rand(2, 4.5),
        color,
        life: rand(0.25, 0.55),
        maxLife: 0.55
      });
    }
  }

  function addFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  // Row generator with diverse shapes:
  // - moving platforms
  // - rotating gear wheels (circles with teeth)
  // - rotating spinner bars (OBB/line segments)
  // - angled ramps (sloped segments)
  // - pinball bumpers
  // - classic platforms with gaps
  function getDifficulty() {
    // Gradual 0..1 curve based strictly on depthMeters (0..1200 m)
    return clamp(depthMeters / 1200, 0, 1);
  }

  function getMaxHazardsOnScreen() {
    if (depthMeters < 50) return 0;
    if (depthMeters < 160) return 1;
    if (depthMeters < 340) return 2;
    if (depthMeters < 620) return 3;
    return 4;
  }

  function countActiveHazards() {
    let n = 0;
    for (const ob of obstacles) {
      if (ob.dead) continue;
      if (ob.kind === "saw" || ob.kind === "laser" || ob.spikeX != null) n++;
    }
    return n;
  }

  function spawnRow(yPos, isStarter = false) {
    const diff = getDifficulty();
    const roll = isStarter ? 0.99 : Math.random();

    if (roll < 0.18 + diff * 0.06) {
      // Rotating gear wheels (1 or 2 wheels)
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
      // Rotating spinner beams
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
      // Angled ramps (left & right slopes)
      const leftSlope = Math.random() < 0.5;
      const len = rand(140, 200);
      const x1 = leftSlope ? rand(24, 90) : rand(W - 90 - len, W - 24 - len);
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

      // Add a bumper on the opposite side
      obstacles.push({
        kind: "bumper",
        x: leftSlope ? rand(W - 110, W - 55) : rand(55, 110),
        y: yPos + 4,
        r: rand(18, 24),
        pulse: 0,
        dead: false
      });
    } else if (roll < 0.74) {
      // Horizontally moving platform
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
      // Classic platform row with gap (gaps tighten and spikes respect the global hazard cap)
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

    // Depth-scaled hazards with a strict cap on simultaneous hazards so difficulty ramps gradually
    if (!isStarter && countActiveHazards() < getMaxHazardsOnScreen()) {
      const hazRoll = Math.random();
      const sawChance = depthMeters < 50 ? 0 : 0.08 + diff * 0.2;
      const laserChance = depthMeters < 200 ? 0 : 0.04 + diff * 0.11;

      if (hazRoll < sawChance) {
        const r = rand(17, 22);
        obstacles.push({
          kind: "saw",
          x: rand(50, W - 50),
          y: yPos - ROW_SPACING * 0.48,
          r,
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

    // Spawn XP orb(s) near this row (tighter XP economy)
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

    // Spawn classic v1 collectibles (Gems with combo, Shield, Slow-Mo)
    if (!isStarter) {
      const itemRoll = Math.random();
      const ix = rand(36, W - 36);
      const iy = yPos - rand(24, 52);
      if (itemRoll < 0.24) {
        items.push({ type: "gem", x: ix, y: iy, r: 9, phase: Math.random() * Math.PI * 2 });
      } else if (itemRoll < 0.275 && !player.hasShield) {
        items.push({ type: "shield", x: ix, y: iy, r: 11, phase: Math.random() * Math.PI * 2 });
      } else if (itemRoll < 0.305 && slowMoTimer <= 0) {
        items.push({ type: "slow", x: ix, y: iy, r: 11, phase: Math.random() * Math.PI * 2 });
      }
    }
  }

  function resetGame() {
    score = 0;
    depthPx = 0;
    depthMeters = 0;
    scrollSpeed = 122;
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
    blinkCooldown = 0;
    invulnTimer = 0;
    shakeTime = 0;
    shakeMag = 0;
    upgrades = {};
    currentDraft = [];

    player.x = W / 2;
    player.y = 125;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.jumpsLeft = 0;
    player.hasShield = false;
    player.trail = [];

    obstacles = [];
    xpOrbs = [];
    items = [];
    particles = [];
    floatingTexts = [];
    shockwaves = [];

    // Safe starting platform
    obstacles.push({
      kind: "platform",
      x: W / 2 - 90,
      y: 220,
      w: 180,
      h: 15,
      dead: false
    });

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

    const finalScore = Math.floor(score);
    const isNewRecord = finalScore > bestScore;
    if (isNewRecord) {
      bestScore = finalScore;
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    }

    finalScoreEl.textContent = finalScore;
    finalDepthEl.textContent = `${depthMeters} m`;
    finalLevelEl.textContent = level;
    finalBestEl.textContent = bestScore;
    deathReasonEl.textContent = reason;
    newRecordBadge.classList.toggle("hidden", !isNewRecord);

    gameOverOverlay.classList.remove("hidden");
  }

  function hitHazard(reason, knockDown = false) {
    const hasPhaseInvuln = specialActiveTimer > 0 && rank("invuln") > 0;
    if (hasPhaseInvuln || invulnTimer > 0) return false;
    if (player.hasShield || phaseShieldTimer > 0) {
      if (phaseShieldTimer > 0) {
        phaseShieldTimer = 0;
        if (rank("phaseShield") >= 2) {
          specialEnergy = Math.min(100, specialEnergy + 20);
        }
      } else {
        player.hasShield = false;
      }
      invulnTimer = 1.1;
      if (knockDown) {
        player.y = Math.max(player.y, CEILING_SPIKE_H + player.r + 56);
        player.vy = 260;
      } else {
        player.vy = -210;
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
    if (state !== "playing") return;
    if (specialEnergy < 100 || specialActiveTimer > 0) return;

    specialEnergy = 0;
    const extraDur =
      Math.max(0, rank("ghost") - 1) * 0.4 +
      Math.max(0, rank("invuln") - 1) * 0.35 +
      Math.max(0, rank("phaseSlow") - 1) * 0.35;
    const duration = 0.65 + extraDur;
    specialActiveTimer = duration;

    const hasAnyEffect =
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
    spawnParticles(player.x, player.y, "#ff3e9d", hasAnyEffect ? 20 : 10, 190);
    addFloatingText(
      player.x,
      player.y - 16,
      hasAnyEffect ? "FAZA AKTYWNA!" : "FAZA (BRAK ULEPSZEŃ)",
      hasAnyEffect ? "#ffd1e8" : "#9b95bd"
    );

    // Tarcza Fazy (Shield granted on Space activation)
    const psRank = rank("phaseShield");
    if (psRank > 0) {
      phaseShieldTimer = 4.0 + (psRank - 1) * 2.5;
    }

    // Teleport w Fazie (Blink on Space)
    const bRank = rank("phaseBlink");
    if (bRank > 0) {
      const dist = 74 + (bRank - 1) * 28;
      let dx = 0;
      let dy = 0;
      if (input.left) dx -= 1;
      if (input.right) dx += 1;
      if (dx === 0) dy = 1;

      spawnParticles(player.x, player.y, "#38e8ff", 12, 140);
      player.x += dx * dist;
      player.y += dy * dist;

      if (rank("wrap") > 0) {
        if (player.x < 0) player.x += W;
        if (player.x > W) player.x -= W;
      } else {
        player.x = clamp(player.x, player.r + 4, W - player.r - 4);
      }
      player.y = clamp(player.y, CEILING_SPIKE_H + player.r + 12, H - FLOOR_PADDING - player.r);
      sound.blink();
      spawnParticles(player.x, player.y, "#38e8ff", 14, 160);
    }

    // Skok w Fazie (Jump impulse on Space)
    const jRank = rank("phaseJump");
    if (jRank > 0) {
      player.vy = -(370 + (jRank - 1) * 75);
      player.grounded = false;
      sound.jump();
      spawnParticles(player.x, player.y + player.r, "#a855f7", 12, 130);
    }

    // Shockwave upgrade
    const swRank = rank("shockwave");
    if (swRank > 0) {
      const radius = 95 + swRank * 38;
      shockwaves.push({ x: player.x, y: player.y, r: 12, maxR: radius, life: 0.35, maxLife: 0.35 });
      for (const ob of obstacles) {
        const ox = ob.kind === "ramp" ? (ob.x1 + ob.x2) / 2 : ob.kind === "platform" || ob.kind === "moving" ? ob.x + ob.w / 2 : ob.x;
        const oy = ob.kind === "ramp" ? (ob.y1 + ob.y2) / 2 : ob.y;
        const dx = ox - player.x;
        const dy = oy - player.y;
        if (dx * dx + dy * dy <= radius * radius) {
          ob.dead = true;
          score += 30 * swRank;
          spawnParticles(ox, oy, "#ff3e9d", 10, 150);
        }
      }
      if (player.y < 140) {
        player.vy = Math.max(player.vy, 280);
      }
    }
  }

  function openUpgradeDraft() {
    state = "upgrade";
    sound.levelUp();
    upgradeLevelNum.textContent = level;

    // Pick up to 3 available upgrades
    const available = UPGRADE_POOL.filter((u) => rank(u.id) < u.maxRank);
    const shuffled = [...available].sort(() => Math.random() - 0.5);
    currentDraft = shuffled.slice(0, 3);

    if (currentDraft.length === 0) {
      // Fallback bonus if everything maxed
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
        </div>
      `;
      btn.addEventListener("click", () => selectUpgrade(idx));
      upgradeCardsEl.appendChild(btn);
    });

    upgradeOverlay.classList.remove("hidden");
  }

  function selectUpgrade(index) {
    const chosen = currentDraft[index];
    if (!chosen) return;

    upgrades[chosen.id] = rank(chosen.id) + 1;
    if (chosen.id === "jump") {
      player.jumpsLeft = rank("jump");
    }

    upgradeOverlay.classList.add("hidden");
    state = "playing";
    lastTime = performance.now();
    addFloatingText(player.x, player.y - 18, `${chosen.icon} ${chosen.name}!`, "#fde68a");
    updateHud();
  }

  function gainXp(amount) {
    const mult = 1 + rank("magnet") * 0.15;
    xp += amount * mult;
    while (xp >= xpToNext) {
      xp -= xpToNext;
      level++;
      xpToNext = Math.floor(xpToNext * 1.48 + 75);
      openUpgradeDraft();
      break;
    }
  }

  // Geometry helper: closest point on line segment AB to point P
  function closestPointOnSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return { x: x1, y: y1 };
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return { x: x1 + t * dx, y: y1 + t * dy };
  }

  function resolveCircleVsSegment(x1, y1, x2, y2, halfThickness, tangentBoost = 0) {
    const closest = closestPointOnSegment(player.x, player.y, x1, y1, x2, y2);
    const dx = player.x - closest.x;
    const dy = player.y - closest.y;
    const dist = Math.hypot(dx, dy);
    const minDist = player.r + halfThickness;

    if (dist < minDist && dist > 0.0001) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      player.x += nx * overlap;
      player.y += ny * overlap;

      const vn = player.vx * nx + player.vy * ny;
      if (vn < 0) {
        player.vx -= nx * vn * 1.15;
        player.vy -= ny * vn * 1.15;
      }

      if (ny < -0.45) {
        player.grounded = true;
      }

      // Apply tangential push (e.g. rotating spinner)
      if (tangentBoost !== 0) {
        const tx = -ny;
        const ty = nx;
        player.vx += tx * tangentBoost;
        player.vy += ty * tangentBoost;
      }
      return true;
    }
    return false;
  }

  function updateHud() {
    scoreValue.textContent = Math.floor(score);
    depthValue.textContent = `${depthMeters} m`;
    levelValue.textContent = `LVL ${level}`;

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

    // Active skills pills
    const pills = [];
    if (specialActiveTimer > 0) pills.push(`<span class="pill active">⚡ FAZA ${specialActiveTimer.toFixed(1)}s</span>`);
    if (slowMoTimer > 0) pills.push(`<span class="pill">⏱ SLOW-MO ${slowMoTimer.toFixed(1)}s</span>`);
    if (comboCount >= 2 && comboTimer > 0) pills.push(`<span class="pill">🔥 COMBO x${comboCount}</span>`);
    if (player.hasShield) pills.push(`<span class="pill shield">🛡 TARCZA</span>`);
    if (phaseShieldTimer > 0) pills.push(`<span class="pill shield">🛡 TARCZA FAZY ${phaseShieldTimer.toFixed(1)}s</span>`);
    if (rank("wrap") > 0) pills.push(`<span class="pill">🌀 PORTAL${rank("wrap") >= 2 ? " (ZAWSZE)" : " (FAZA)"}</span>`);
    if (rank("phaseJump") > 0) pills.push(`<span class="pill">🦘 SKOK x${rank("phaseJump")}</span>`);
    if (rank("phaseBlink") > 0) pills.push(`<span class="pill">✨ BLINK x${rank("phaseBlink")}</span>`);
    statusPills.innerHTML = pills.join("");
  }

  function update(dt) {
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - dt);
    if (phaseShieldTimer > 0) phaseShieldTimer = Math.max(0, phaseShieldTimer - dt);
    if (blinkCooldown > 0) blinkCooldown = Math.max(0, blinkCooldown - dt);
    if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboCount = 0;
    }

    // Special State timer & recharge
    const isPhasing = specialActiveTimer > 0;
    if (specialActiveTimer > 0) {
      specialActiveTimer = Math.max(0, specialActiveTimer - dt);
    } else if (specialEnergy < 100) {
      const rechargeRate = 16 * (1 + rank("phaseRecharge") * 0.25);
      specialEnergy = Math.min(100, specialEnergy + rechargeRate * dt);
    }

    // World scroll speed scales smoothly and gradually with depth
    const diff = getDifficulty();
    const baseSpeed = Math.min(340, 114 + Math.pow(depthMeters, 0.72) * 1.45);
    let speedMult = 1;
    if (isPhasing && rank("phaseSlow") > 0) speedMult *= 0.6;
    if (slowMoTimer > 0) speedMult *= 0.55;
    scrollSpeed = baseSpeed * speedMult;

    // Smooth camera zoom-out as difficulty increases (1.0 -> 0.80) so you can see further ahead!
    const targetZoom = 1 - diff * 0.2;
    cameraZoom += (targetZoom - cameraZoom) * Math.min(1, dt * 2.5);
    const dyWorld = scrollSpeed * dt;

    depthPx += dyWorld;
    depthMeters = Math.floor(depthPx / 18);
    score += dyWorld * 0.09;
    bgOffset = (bgOffset + dyWorld * 0.5) % 44;

    // Horizontal movement
    const accel = 2250;
    const maxVx = 360;
    let dir = 0;
    if (input.left) dir -= 1;
    if (input.right) dir += 1;
    if (dir === 0 && input.pointerX !== null) {
      const diff = input.pointerX - player.x;
      if (Math.abs(diff) > 8) dir = Math.sign(diff);
    }

    if (dir !== 0) {
      player.vx += dir * accel * dt;
    } else {
      player.vx *= Math.pow(0.0008, dt);
      if (Math.abs(player.vx) < 4) player.vx = 0;
    }
    player.vx = clamp(player.vx, -maxVx, maxVx);

    // Gravity
    player.vy = Math.min(720, player.vy + 1500 * dt);
    const prevY = player.y;

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Side walls OR Screen Wrap (Portal Krawędzi: rank 1 during Phase, rank 2 always)
    const canWrap = rank("wrap") >= 2 || (rank("wrap") === 1 && isPhasing);
    if (canWrap) {
      if (player.x < -player.r) {
        player.x = W + player.r;
        if (rank("wrap") >= 2) {
          specialEnergy = Math.min(100, specialEnergy + 10);
          spawnParticles(W - 8, player.y, "#38e8ff", 8, 120);
        }
      } else if (player.x > W + player.r) {
        player.x = -player.r;
        if (rank("wrap") >= 2) {
          specialEnergy = Math.min(100, specialEnergy + 10);
          spawnParticles(8, player.y, "#38e8ff", 8, 120);
        }
      }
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

      if (ob.kind === "wheel" || ob.kind === "spinner") {
        ob.angle += ob.rotSpeed * dt;
      } else if (ob.kind === "moving") {
        ob.x += ob.vx * dt;
        if (ob.x < 10) {
          ob.x = 10;
          ob.vx = Math.abs(ob.vx);
        } else if (ob.x + ob.w > W - 10) {
          ob.x = W - 10 - ob.w;
          ob.vx = -Math.abs(ob.vx);
        }
      } else if (ob.kind === "bumper" && ob.pulse > 0) {
        ob.pulse = Math.max(0, ob.pulse - dt * 4);
      } else if (ob.kind === "saw") {
        ob.angle += 7.5 * dt;
        ob.x += ob.vx * dt;
        if (ob.x - ob.r < 14) {
          ob.x = 14 + ob.r;
          ob.vx = Math.abs(ob.vx);
        } else if (ob.x + ob.r > W - 14) {
          ob.x = W - 14 - ob.r;
          ob.vx = -Math.abs(ob.vx);
        }
      } else if (ob.kind === "laser") {
        ob.timer = (ob.timer + dt) % ob.period;
      }
    }

    // Collisions (solid obstacles skipped only when Ghost upgrade is active during Phase!)
    const canGhost = isPhasing && rank("ghost") > 0;
    player.grounded = false;
    for (const ob of obstacles) {
      if (ob.dead) continue;

      // Hazards always check unless Invulnerability upgrade is active (handled in hitHazard)
      if (ob.kind === "saw") {
        const dx = player.x - ob.x;
        const dy = player.y - ob.y;
        const hitDist = player.r + ob.r - 2;
        if (dx * dx + dy * dy < hitDist * hitDist) {
          if (hitHazard("Przecięty przez piłę tarczową!", false)) return;
        }
        continue;
      } else if (ob.kind === "laser") {
        // Deadly only in the final 18% of the cycle (~0.45-0.55s)
        const isOn = ob.timer >= ob.period * 0.82;
        if (
          isOn &&
          player.x + player.r * 0.55 > ob.x &&
          player.x - player.r * 0.55 < ob.x + ob.w &&
          Math.abs(player.y - ob.y) < player.r + 2
        ) {
          if (hitHazard("Spalony przez wiązkę lasera!", false)) return;
        }
        continue;
      }

      if (canGhost) continue;

      if (ob.kind === "platform" || ob.kind === "moving") {
        const withinX = player.x + player.r * 0.72 > ob.x && player.x - player.r * 0.72 < ob.x + ob.w;
        if (withinX) {
          const prevBottom = prevY + player.r;
          const currBottom = player.y + player.r;
          const prevTop = ob.y + dyWorld;
          if (player.vy >= 0 && prevBottom <= prevTop + 9 && currBottom >= ob.y) {
            player.y = ob.y - player.r;
            player.vy = 0;
            player.grounded = true;
            if (ob.kind === "moving") {
              player.x += ob.vx * dt;
            }
            if (
              ob.spikeX != null &&
              player.x + player.r * 0.55 > ob.spikeX &&
              player.x - player.r * 0.55 < ob.spikeX + ob.spikeW
            ) {
              if (hitHazard("Nadziałeś się na kolce na platformie!", false)) return;
            }
          }
        }
      } else if (ob.kind === "wheel") {
        const dx = player.x - ob.x;
        const dy = player.y - ob.y;
        const dist = Math.hypot(dx, dy);
        const minDist = player.r + ob.r;
        if (dist < minDist && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          player.x = ob.x + nx * minDist;
          player.y = ob.y + ny * minDist;
          const vn = player.vx * nx + player.vy * ny;
          if (vn < 0) {
            player.vx -= nx * vn * 1.1;
            player.vy -= ny * vn * 1.1;
          }
          const tx = -ny;
          const ty = nx;
          player.vx += tx * ob.rotSpeed * 42;
          player.vy += ty * ob.rotSpeed * 18;
          if (ny < -0.35) player.grounded = true;
        }
      } else if (ob.kind === "bumper") {
        const dx = player.x - ob.x;
        const dy = player.y - ob.y;
        const dist = Math.hypot(dx, dy);
        const minDist = player.r + ob.r;
        if (dist < minDist && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          player.x = ob.x + nx * minDist;
          player.y = ob.y + ny * minDist;
          player.vx = nx * 360;
          player.vy = ny * 360;
          ob.pulse = 1;
          score += 15;
          sound.bounce();
          spawnParticles(ob.x + nx * ob.r, ob.y + ny * ob.r, "#38e8ff", 10, 170);
        }
      } else if (ob.kind === "spinner") {
        const cos = Math.cos(ob.angle);
        const sin = Math.sin(ob.angle);
        const x1 = ob.x - cos * ob.halfLen;
        const y1 = ob.y - sin * ob.halfLen;
        const x2 = ob.x + cos * ob.halfLen;
        const y2 = ob.y + sin * ob.halfLen;
        resolveCircleVsSegment(x1, y1, x2, y2, ob.thickness * 0.5, ob.rotSpeed * 32);
      } else if (ob.kind === "ramp") {
        resolveCircleVsSegment(ob.x1, ob.y1, ob.x2, ob.y2, ob.thickness * 0.5, 0);
      }
    }

    // Reset air jumps on landing
    if (player.grounded && rank("jump") > 0) {
      player.jumpsLeft = rank("jump");
    }

    // Soft floor
    const maxY = H - FLOOR_PADDING - player.r;
    if (player.y > maxY) {
      player.y = maxY;
      player.vy = 0;
      player.grounded = true;
      if (rank("jump") > 0) player.jumpsLeft = rank("jump");
    }

    // Ceiling spike check (immune only if Invulnerability upgrade is active during Phase!)
    if (player.y - player.r <= CEILING_SPIKE_H) {
      if ((isPhasing && rank("invuln") > 0) || invulnTimer > 0) {
        player.y = CEILING_SPIKE_H + player.r + 2;
        player.vy = Math.max(player.vy, 160);
      } else {
        if (hitHazard("Zmiażdżony przez kolce na suficie!", true)) return;
      }
    }

    // Cleanup & spawn new rows
    obstacles = obstacles.filter((ob) => {
      if (ob.dead) return false;
      const topY = ob.kind === "ramp" ? Math.max(ob.y1, ob.y2) : ob.y + (ob.r || ob.halfLen || 20);
      return topY > -40;
    });

    let lowestY = 0;
    for (const ob of obstacles) {
      const oy = ob.kind === "ramp" ? Math.max(ob.y1, ob.y2) : ob.y;
      if (oy > lowestY) lowestY = oy;
    }
    const visibleH = H / cameraZoom;
    while (lowestY < visibleH + ROW_SPACING) {
      lowestY += ROW_SPACING;
      spawnRow(lowestY, false);
    }

    // XP orbs (with magnet pull)
    const magnetRange = 65 + rank("magnet") * 48;
    for (let i = xpOrbs.length - 1; i >= 0; i--) {
      const orb = xpOrbs[i];
      orb.y -= dyWorld;
      orb.phase += dt * 5;

      const dx = player.x - orb.x;
      const dy = player.y - orb.y;
      const dist = Math.hypot(dx, dy);

      if (dist < magnetRange && dist > 1) {
        const pull = (260 + rank("magnet") * 90) * dt;
        orb.x += (dx / dist) * pull;
        orb.y += (dy / dist) * pull;
      }

      if (dist <= player.r + orb.r + 4) {
        score += orb.value;
        sound.xp();
        spawnParticles(orb.x, orb.y, "#ffe066", 9, 130);
        addFloatingText(orb.x, orb.y - 6, `+${orb.value} XP`, "#fde68a");
        xpOrbs.splice(i, 1);
        gainXp(orb.value);
        if (state !== "playing") return;
      } else if (orb.y < -30) {
        xpOrbs.splice(i, 1);
      }
    }

    // Classic v1 collectibles (Gems, Shield, Slow-Mo)
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.y -= dyWorld;
      it.phase += dt * 4.2;

      const dx = player.x - it.x;
      const dy = player.y - it.y;
      const hitR = player.r + it.r + 3;
      if (dx * dx + dy * dy <= hitR * hitR) {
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

    // Trail
    player.trail.push({ x: player.x, y: player.y, phasing: isPhasing });
    if (player.trail.length > 14) player.trail.shift();
    for (const t of player.trail) t.y -= dyWorld * 0.5;

    // Particles, shockwaves, floating texts
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 300 * dt;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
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
    ctx.save();
    if (shakeTime > 0) {
      ctx.translate((Math.random() - 0.5) * 2 * shakeMag, (Math.random() - 0.5) * 2 * shakeMag);
    }

    // Background (full canvas)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, "#0a0818");
    bgGrad.addColorStop(1, "#140d29");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Apply smooth camera zoom-out around top-center so more vertical space is visible below!
    const visibleH = H / cameraZoom;
    ctx.translate(W * 0.5, 0);
    ctx.scale(cameraZoom, cameraZoom);
    ctx.translate(-W * 0.5, 0);

    // Shaft side boundary glow when zoomed out
    if (cameraZoom < 0.995) {
      ctx.fillStyle = "rgba(6, 5, 16, 0.55)";
      ctx.fillRect(-120, 0, 120, visibleH);
      ctx.fillRect(W, 0, 120, visibleH);
      ctx.strokeStyle = "rgba(255, 62, 157, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, visibleH);
      ctx.moveTo(W, 0);
      ctx.lineTo(W, visibleH);
      ctx.stroke();
    }

    // Grid
    ctx.strokeStyle = specialActiveTimer > 0 ? "rgba(255, 62, 157, 0.14)" : "rgba(168, 85, 247, 0.065)";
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

    // Portal edges glow if Wrap unlocked
    if (rank("wrap") > 0) {
      ctx.fillStyle = "rgba(56, 232, 255, 0.28)";
      ctx.fillRect(0, 0, 3, H);
      ctx.fillRect(W - 3, 0, 3, H);
    }

    // Slow-mo pickup vignette
    if (slowMoTimer > 0) {
      const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.7);
      vig.addColorStop(0, "rgba(56, 232, 255, 0)");
      vig.addColorStop(1, "rgba(56, 232, 255, 0.14)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    // Obstacles
    for (const ob of obstacles) {
      ctx.save();
      if (specialActiveTimer > 0) ctx.globalAlpha = 0.42;

      if (ob.kind === "platform" || ob.kind === "moving") {
        const isMov = ob.kind === "moving";
        ctx.fillStyle = isMov ? "#2e1a4d" : "#1c2248";
        ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
        ctx.fillStyle = isMov ? "#ff3e9d" : "#a855f7";
        ctx.fillRect(ob.x, ob.y, ob.w, 4);

        if (ob.spikeX != null) {
          const count = Math.max(3, Math.floor(ob.spikeW / 10));
          const sw = ob.spikeW / count;
          ctx.fillStyle = "#ff4769";
          ctx.shadowColor = "#ff4769";
          ctx.shadowBlur = 8;
          ctx.beginPath();
          for (let i = 0; i < count; i++) {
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
        const teeth = 10;
        ctx.fillStyle = "#ff2e5b";
        ctx.shadowColor = "#ff2e5b";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        for (let i = 0; i < teeth * 2; i++) {
          const a = (i * Math.PI) / teeth;
          const rad = i % 2 === 0 ? ob.r : ob.r * 0.68;
          const px = Math.cos(a) * rad;
          const py = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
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
          // Flicker & thin out right before turning off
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
          // Clear pulsing amber-red charge warning before firing
          const charge = (ratio - 0.55) / 0.27; // 0..1
          const pulse = 0.45 + 0.55 * Math.abs(Math.sin(charge * Math.PI * 6));
          ctx.setLineDash([7, 5]);
          ctx.strokeStyle = `rgba(255, 184, 77, ${pulse})`;
          ctx.lineWidth = 1.5 + charge * 2;
          ctx.beginPath();
          ctx.moveTo(ob.x, ob.y);
          ctx.lineTo(ob.x + ob.w, ob.y);
          ctx.stroke();
          ctx.setLineDash([]);

          // Charging aura on emitters
          ctx.fillStyle = `rgba(255, 184, 77, ${0.35 + charge * 0.5})`;
          ctx.beginPath();
          ctx.arc(ob.x, ob.y, 5 + charge * 6, 0, Math.PI * 2);
          ctx.arc(ob.x + ob.w, ob.y, 5 + charge * 6, 0, Math.PI * 2);
          ctx.fill();
        }

        // Laser emitters (dim when off, amber when charging, red when firing)
        ctx.fillStyle = isOn ? "#ff2e5b" : isWarn ? "#ffb84d" : "#5e2a3a";
        ctx.fillRect(ob.x - 5, ob.y - 6, 8, 12);
        ctx.fillRect(ob.x + ob.w - 3, ob.y - 6, 8, 12);
      } else if (ob.kind === "wheel") {
        ctx.translate(ob.x, ob.y);
        ctx.rotate(ob.angle);
        ctx.fillStyle = "#22163b";
        ctx.strokeStyle = "#ff3e9d";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, ob.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Spokes
        ctx.strokeStyle = "rgba(255, 62, 157, 0.65)";
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * ob.r, Math.sin(a) * ob.r);
          ctx.stroke();
        }
        ctx.fillStyle = "#ffd1e8";
        ctx.beginPath();
        ctx.arc(0, 0, 6, 0, Math.PI * 2);
        ctx.fill();
      } else if (ob.kind === "spinner") {
        ctx.translate(ob.x, ob.y);
        ctx.rotate(ob.angle);
        ctx.fillStyle = "#ffb84d";
        ctx.shadowColor = "#ffb84d";
        ctx.shadowBlur = 10;
        ctx.fillRect(-ob.halfLen, -ob.thickness / 2, ob.halfLen * 2, ob.thickness);
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (ob.kind === "ramp") {
        ctx.strokeStyle = "#38e8ff";
        ctx.lineWidth = ob.thickness;
        ctx.lineCap = "round";
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(ob.x1, ob.y1);
        ctx.lineTo(ob.x2, ob.y2);
        ctx.stroke();
      } else if (ob.kind === "bumper") {
        const scale = 1 + ob.pulse * 0.25;
        ctx.translate(ob.x, ob.y);
        ctx.scale(scale, scale);
        ctx.fillStyle = "rgba(56, 232, 255, 0.25)";
        ctx.strokeStyle = "#38e8ff";
        ctx.lineWidth = 3;
        ctx.shadowColor = "#38e8ff";
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(0, 0, ob.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // XP Orbs
    for (const orb of xpOrbs) {
      const bob = Math.sin(orb.phase) * 3;
      ctx.save();
      ctx.translate(orb.x, orb.y + bob);
      ctx.shadowColor = "#ffe066";
      ctx.shadowBlur = 10;
      ctx.fillStyle = orb.value > 20 ? "#ff9f1c" : "#ffe066";
      ctx.beginPath();
      ctx.arc(0, 0, orb.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-2, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Classic v1 collectibles (Gems, Shield, Slow-Mo)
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

    // Shockwaves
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

    // Player trail
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      const frac = (i + 1) / player.trail.length;
      ctx.fillStyle = t.phasing
        ? `rgba(255, 62, 157, ${frac * 0.45})`
        : `rgba(56, 232, 255, ${frac * 0.26})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, player.r * frac * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player
    if (state !== "gameover") {
      ctx.save();
      ctx.translate(player.x, player.y);

      if (player.hasShield || phaseShieldTimer > 0) {
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 2.5;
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

    // Particles & floating texts
    for (const pt of particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = "center";
    ctx.font = "800 12.5px 'Segoe UI', system-ui, sans-serif";
    for (const ft of floatingTexts) {
      ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    // Bottom-edge Danger Indicators for off-screen hazards approaching from below
    const nowPulse = 0.55 + 0.45 * Math.sin(performance.now() * 0.016);
    for (const ob of obstacles) {
      if (ob.dead) continue;
      let hx = null;
      let hw = 28;
      let hy = ob.y;

      if (ob.kind === "saw") {
        hx = ob.x;
        hw = ob.r * 2;
      } else if (ob.kind === "laser") {
        hx = ob.x + ob.w * 0.5;
        hw = ob.w;
      } else if ((ob.kind === "platform" || ob.kind === "moving") && ob.spikeX != null) {
        hx = ob.spikeX + ob.spikeW * 0.5;
        hw = ob.spikeW;
      }

      if (hx !== null && hy > visibleH - 4 && hy < visibleH + 175) {
        const proximity = 1 - (hy - (visibleH - 4)) / 179; // 0..1 as it gets closer
        const alpha = clamp(0.35 + proximity * 0.65, 0, 1) * nowPulse;

        ctx.save();
        ctx.globalAlpha = alpha;
        // Glowing red warning strip on bottom edge
        ctx.fillStyle = "#ff2e5b";
        ctx.shadowColor = "#ff2e5b";
        ctx.shadowBlur = 10;
        const barW = clamp(hw, 24, 140);
        const bx = clamp(hx - barW * 0.5, 6, W - barW - 6);
        ctx.fillRect(bx, visibleH - 5, barW, 5);

        // Warning badge with !
        const badgeX = clamp(hx, 18, W - 18);
        ctx.fillStyle = "rgba(255, 46, 91, 0.9)";
        ctx.beginPath();
        ctx.arc(badgeX, visibleH - 20, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "#ffffff";
        ctx.font = "900 13px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("!", badgeX, visibleH - 19.5);
        ctx.restore();
      }
    }

    // Ceiling spikes
    ctx.fillStyle = "#1b0c18";
    ctx.fillRect(0, 0, W, 6);
    const toothW = 16;
    ctx.fillStyle = "#ff4769";
    ctx.beginPath();
    for (let i = 0; i < Math.ceil(W / toothW); i++) {
      const sx = i * toothW;
      ctx.moveTo(sx, 4);
      ctx.lineTo(sx + toothW * 0.5, CEILING_SPIKE_H);
      ctx.lineTo(sx + toothW, 4);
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

  // Keyboard
  window.addEventListener("keydown", (e) => {
    if (state === "upgrade") {
      if (e.key === "1") selectUpgrade(0);
      else if (e.key === "2") selectUpgrade(1);
      else if (e.key === "3") selectUpgrade(2);
      return;
    }

    if (e.code === "ArrowLeft" || e.code === "KeyA") {
      input.left = true;
      input.pointerX = null;
    } else if (e.code === "ArrowRight" || e.code === "KeyD") {
      input.right = true;
      input.pointerX = null;
    } else if (e.code === "Space") {
      e.preventDefault();
      if (state === "playing") activateSpecial();
      else if (state === "start") startGame();
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (state === "playing" || state === "paused") togglePause();
    } else if (e.code === "KeyM") {
      sound.toggle();
    } else if (e.code === "Enter") {
      if (state === "start" || state === "gameover") startGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") input.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") input.right = false;
  });

  // Pointer drag on canvas
  function setPointer(e) {
    const rect = canvas.getBoundingClientRect();
    input.pointerX = ((e.clientX - rect.left) / rect.width) * W;
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (state !== "playing") return;
    canvas.setPointerCapture(e.pointerId);
    setPointer(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (state !== "playing" || input.pointerX === null) return;
    setPointer(e);
  });
  canvas.addEventListener("pointerup", () => (input.pointerX = null));
  canvas.addEventListener("pointercancel", () => (input.pointerX = null));

  // Touch buttons
  function bindHold(btn, key) {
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
  bindHold(leftTouchBtn, "left");
  bindHold(rightTouchBtn, "right");
  specialTouchBtn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    activateSpecial();
  });

  // UI buttons
  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  restartPauseBtn.addEventListener("click", startGame);
  resumeBtn.addEventListener("click", togglePause);
  pauseBtn.addEventListener("click", () => {
    if (state === "playing" || state === "paused") togglePause();
  });
  muteBtn.addEventListener("click", () => sound.toggle());

  resetGame();
  requestAnimationFrame(loop);
})();
