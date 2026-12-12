(() => {
  const canvasP1 = document.getElementById("canvasP1");
  const canvasP2 = document.getElementById("canvasP2");
  const p1ScoreEl = document.getElementById("p1Score");
  const p2ScoreEl = document.getElementById("p2Score");
  const p1DepthEl = document.getElementById("p1Depth");
  const p2DepthEl = document.getElementById("p2Depth");
  const p1TierEl = document.getElementById("p1Tier");
  const p2TierEl = document.getElementById("p2Tier");
  const p1WinsEl = document.getElementById("p1Wins");
  const p2WinsEl = document.getElementById("p2Wins");
  const seedDisplay = document.getElementById("seedDisplay");
  const muteBtn = document.getElementById("muteBtn");

  const startOverlay = document.getElementById("startOverlay");
  const resultOverlay = document.getElementById("resultOverlay");
  const winnerTitle = document.getElementById("winnerTitle");
  const winnerSub = document.getElementById("winnerSub");
  const startBtn = document.getElementById("startBtn");
  const rematchBtn = document.getElementById("rematchBtn");

  const W = 420;
  const H = 640;
  const CEILING_H = 16;
  const ROW_SPACING = 96;

  // Attack tiers powered by collected points (charge)
  const TIERS = [
    { cost: 75, name: "PIŁA", label: "1/3 [PIŁA]" },
    { cost: 150, name: "LASER", label: "2/3 [LASER]" },
    { cost: 240, name: "RÓJ PIŁ", label: "3/3 [RÓJ!]" }
  ];

  function createRng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const sound = (() => {
    let ac = null;
    let muted = false;
    function tone(f, d, type = "sine", peak = 0.06, endF = null) {
      if (muted) return;
      if (!ac) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) ac = new Ctx();
      }
      if (!ac) return;
      if (ac.state === "suspended") ac.resume().catch(() => {});
      const t = ac.currentTime;
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      if (endF) o.frequency.exponentialRampToValueAtTime(endF, t + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t);
      o.stop(t + d + 0.02);
    }
    return {
      toggle() {
        muted = !muted;
        muteBtn.textContent = muted ? "🔇" : "🔊";
      },
      gem: () => tone(620, 0.08, "sine", 0.06, 920),
      powerup: () => tone(440, 0.14, "triangle", 0.07, 880),
      phase: () => tone(360, 0.18, "sawtooth", 0.07, 840),
      sabotage: () => tone(210, 0.22, "square", 0.065, 120),
      shieldBreak: () => tone(350, 0.16, "sawtooth", 0.08, 120),
      ko: () => tone(240, 0.3, "sawtooth", 0.09, 65)
    };
  })();

  class FallerInstance {
    constructor(canvas, accent, label, onSabotage) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.accent = accent;
      this.label = label;
      this.onSabotage = onSabotage;
      this.setupCanvas();
      this.reset(1234);
    }

    setupCanvas() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = W * dpr;
      this.canvas.height = H * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    reset(seed) {
      this.rng = createRng(seed);
      this.alive = true;
      this.score = 0;
      this.charge = 0; // points bank for 3-tier sabotage
      this.depthPx = 0;
      this.depthMeters = 0;
      this.phaseTimer = 0;
      this.slowTimer = 0;
      this.hasteTimer = 0;
      this.invulnTimer = 0;
      this.bgOffset = 0;
      this.bannerTimer = 0;
      this.bannerText = "";
      this.player = { x: W / 2, y: 120, vx: 0, vy: 0, r: 13, hasShield: false, trail: [] };
      this.obstacles = [{ kind: "platform", x: W / 2 - 80, y: 210, w: 160, h: 14 }];
      this.items = [];
      this.floatingTexts = [];
      for (let y = 210 + ROW_SPACING; y <= H + ROW_SPACING; y += ROW_SPACING) {
        this.spawnRow(y, y < 320);
      }
    }

    rand(min, max) {
      return min + this.rng() * (max - min);
    }

    getReadyTier() {
      if (this.charge >= TIERS[2].cost) return 3;
      if (this.charge >= TIERS[1].cost) return 2;
      if (this.charge >= TIERS[0].cost) return 1;
      return 0;
    }

    addText(x, y, text, color) {
      this.floatingTexts.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
    }

    receiveSabotage(tier) {
      if (!this.alive) return;
      sound.sabotage();
      if (tier === 1) {
        this.obstacles.push({
          kind: "saw",
          x: this.rand(55, W - 55),
          y: H + 30,
          r: 18,
          angle: 0,
          vx: (this.rng() < 0.5 ? -1 : 1) * 110
        });
        this.bannerText = "⚠ SABOTAŻ: PIŁA!";
      } else if (tier === 2) {
        const lw = 115;
        this.obstacles.push({
          kind: "laser",
          x: this.rand(36, W - lw - 36),
          y: H + 36,
          w: lw,
          timer: 0,
          period: 2.6
        });
        this.bannerText = "⚠ SABOTAŻ: LASER!";
      } else {
        for (const offset of [-70, 70]) {
          this.obstacles.push({
            kind: "saw",
            x: Math.max(40, Math.min(W - 40, W / 2 + offset)),
            y: H + 30 + Math.abs(offset) * 0.4,
            r: 18,
            angle: 0,
            vx: offset < 0 ? 125 : -125
          });
        }
        this.hasteTimer = 3.2;
        this.bannerText = "⚠ RÓJ PIŁ + PRZYSPIESZENIE!";
      }
      this.bannerTimer = 1.8;
    }

    triggerAction() {
      if (!this.alive || this.phaseTimer > 0) return;
      const tier = this.getReadyTier();
      if (tier === 0) {
        this.addText(this.player.x, this.player.y - 16, "ZBIERZ PKT!", "#8e9ec2");
        return;
      }
      this.charge = 0;
      this.phaseTimer = 0.75;
      sound.phase();
      this.addText(this.player.x, this.player.y - 16, `ATAK: ${TIERS[tier - 1].name}!`, "#fde68a");
      this.onSabotage(tier);
    }

    hitHazard(knockDown = false) {
      if (this.phaseTimer > 0 || this.invulnTimer > 0) return;
      if (this.player.hasShield) {
        this.player.hasShield = false;
        this.invulnTimer = 1.1;
        if (knockDown) {
          this.player.y = Math.max(this.player.y, CEILING_H + this.player.r + 48);
          this.player.vy = 240;
        } else {
          this.player.vy = -190;
        }
        sound.shieldBreak();
        this.addText(this.player.x, this.player.y - 14, "TARCZA!", "#86efac");
        return;
      }
      this.alive = false;
      sound.ko();
    }

    spawnRow(yPos, isStarter = false) {
      const diff = Math.min(1, this.depthMeters / 800);
      const roll = isStarter ? 0.99 : this.rng();

      if (roll < 0.22) {
        this.obstacles.push({
          kind: "wheel",
          x: this.rand(85, W - 85),
          y: yPos,
          r: this.rand(24, 34),
          angle: this.rng() * 6,
          rotSpeed: (this.rng() < 0.5 ? -1 : 1) * (1.3 + diff * 1.4)
        });
      } else if (roll < 0.42) {
        const w = this.rand(100, 145);
        this.obstacles.push({
          kind: "moving",
          x: this.rand(25, W - w - 25),
          y: yPos,
          w,
          h: 14,
          vx: (this.rng() < 0.5 ? -1 : 1) * (75 + diff * 75)
        });
      } else {
        const gapW = isStarter ? 115 : this.rand(94 - diff * 20, 118 - diff * 18);
        const gapX = this.rand(24, W - gapW - 24);
        if (gapX > 16) this.obstacles.push({ kind: "platform", x: 0, y: yPos, w: gapX, h: 14 });
        if (W - (gapX + gapW) > 16) this.obstacles.push({ kind: "platform", x: gapX + gapW, y: yPos, w: W - (gapX + gapW), h: 14 });
      }

      // Deterministic collectibles (same seed for both players!)
      if (!isStarter) {
        const ir = this.rng();
        const ix = this.rand(36, W - 36);
        const iy = yPos - this.rand(22, 46);
        if (ir < 0.55) {
          this.items.push({ type: "gem", x: ix, y: iy, r: 9, phase: this.rng() * 6 });
        } else if (ir < 0.62) {
          this.items.push({ type: "shield", x: ix, y: iy, r: 10.5, phase: this.rng() * 6 });
        } else if (ir < 0.68) {
          this.items.push({ type: "slow", x: ix, y: iy, r: 10.5, phase: this.rng() * 6 });
        }
      }
    }

    update(dt, moveDir) {
      if (!this.alive) return;
      if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
      if (this.hasteTimer > 0) this.hasteTimer = Math.max(0, this.hasteTimer - dt);

      const isPhasing = this.phaseTimer > 0;
      if (this.phaseTimer > 0) this.phaseTimer = Math.max(0, this.phaseTimer - dt);

      let speed = Math.min(320, 120 + Math.pow(this.depthMeters, 0.72) * 1.45);
      if (this.slowTimer > 0) speed *= 0.6;
      if (this.hasteTimer > 0) speed *= 1.32;

      const dyWorld = speed * dt;
      this.depthPx += dyWorld;
      this.depthMeters = Math.floor(this.depthPx / 18);
      this.score += dyWorld * 0.06;
      this.bgOffset = (this.bgOffset + dyWorld * 0.5) % 40;

      const p = this.player;
      if (moveDir !== 0) p.vx += moveDir * 2200 * dt;
      else p.vx *= Math.pow(0.0008, dt);
      p.vx = Math.max(-340, Math.min(340, p.vx));
      p.vy = Math.min(700, p.vy + 1480 * dt);

      const prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x - p.r < 4) { p.x = 4 + p.r; p.vx = 0; }
      if (p.x + p.r > W - 4) { p.x = W - 4 - p.r; p.vx = 0; }

      for (const ob of this.obstacles) {
        ob.y -= dyWorld;
        if (ob.kind === "wheel") ob.angle += ob.rotSpeed * dt;
        else if (ob.kind === "moving") {
          ob.x += ob.vx * dt;
          if (ob.x < 8) { ob.x = 8; ob.vx = Math.abs(ob.vx); }
          else if (ob.x + ob.w > W - 8) { ob.x = W - 8 - ob.w; ob.vx = -Math.abs(ob.vx); }
        } else if (ob.kind === "saw") {
          ob.angle += 8 * dt;
          ob.x += ob.vx * dt;
          if (ob.x - ob.r < 12) { ob.x = 12 + ob.r; ob.vx = Math.abs(ob.vx); }
          else if (ob.x + ob.r > W - 12) { ob.x = W - 12 - ob.r; ob.vx = -Math.abs(ob.vx); }
        } else if (ob.kind === "laser") {
          ob.timer = (ob.timer + dt) % ob.period;
        }
      }

      if (!isPhasing) {
        for (const ob of this.obstacles) {
          if (ob.kind === "saw") {
            if ((p.x - ob.x) ** 2 + (p.y - ob.y) ** 2 < (p.r + ob.r - 2) ** 2) {
              this.hitHazard(false);
              if (!this.alive) return;
            }
          } else if (ob.kind === "laser") {
            if (ob.timer >= ob.period * 0.8 && p.x + p.r * 0.6 > ob.x && p.x - p.r * 0.6 < ob.x + ob.w && Math.abs(p.y - ob.y) < p.r + 3) {
              this.hitHazard(false);
              if (!this.alive) return;
            }
          } else if (ob.kind === "platform" || ob.kind === "moving") {
            if (p.x + p.r * 0.7 > ob.x && p.x - p.r * 0.7 < ob.x + ob.w) {
              if (p.vy >= 0 && prevY + p.r <= ob.y + dyWorld + 9 && p.y + p.r >= ob.y) {
                p.y = ob.y - p.r;
                p.vy = 0;
                if (ob.kind === "moving") p.x += ob.vx * dt;
              }
            }
          } else if (ob.kind === "wheel") {
            const dx = p.x - ob.x;
            const dy = p.y - ob.y;
            const dist = Math.hypot(dx, dy);
            if (dist < p.r + ob.r && dist > 0.0001) {
              const nx = dx / dist;
              const ny = dy / dist;
              p.x = ob.x + nx * (p.r + ob.r);
              p.y = ob.y + ny * (p.r + ob.r);
              const vn = p.vx * nx + p.vy * ny;
              if (vn < 0) { p.vx -= nx * vn * 1.1; p.vy -= ny * vn * 1.1; }
              p.vx += -ny * ob.rotSpeed * 38;
            }
          }
        }
      }

      // Collectibles
      for (let i = this.items.length - 1; i >= 0; i--) {
        const it = this.items[i];
        it.y -= dyWorld;
        it.phase += dt * 4.5;
        if ((p.x - it.x) ** 2 + (p.y - it.y) ** 2 <= (p.r + it.r + 4) ** 2) {
          if (it.type === "gem") {
            this.score += 30;
            this.charge = Math.min(TIERS[2].cost, this.charge + 30);
            sound.gem();
            this.addText(it.x, it.y - 6, "+30", "#fde68a");
          } else if (it.type === "shield") {
            p.hasShield = true;
            sound.powerup();
            this.addText(it.x, it.y - 8, "TARCZA!", "#86efac");
          } else if (it.type === "slow") {
            this.slowTimer = 4.0;
            sound.powerup();
            this.addText(it.x, it.y - 8, "SLOW-MO!", "#a5f3fc");
          }
          this.items.splice(i, 1);
        } else if (it.y < -25) {
          this.items.splice(i, 1);
        }
      }

      if (p.y > H - 14 - p.r) { p.y = H - 14 - p.r; p.vy = 0; }
      if (p.y - p.r <= CEILING_H) {
        if (isPhasing) {
          p.y = CEILING_H + p.r + 2;
          p.vy = 160;
        } else {
          this.hitHazard(true);
          if (!this.alive) return;
        }
      }

      this.obstacles = this.obstacles.filter((ob) => ob.y + 40 > -30);
      let lowestY = 0;
      for (const ob of this.obstacles) if (ob.y > lowestY) lowestY = ob.y;
      while (lowestY < H + ROW_SPACING) {
        lowestY += ROW_SPACING;
        this.spawnRow(lowestY, false);
      }

      p.trail.push({ x: p.x, y: p.y, phasing: isPhasing });
      if (p.trail.length > 12) p.trail.shift();
      for (const t of p.trail) t.y -= dyWorld * 0.5;

      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y -= 42 * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
    }

    render() {
      const ctx = this.ctx;
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0, "#0a0818");
      bgGrad.addColorStop(1, "#140d29");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      ctx.strokeStyle = this.phaseTimer > 0 ? "rgba(255, 255, 255, 0.12)" : "rgba(168, 85, 247, 0.065)";
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 42) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = -this.bgOffset; y <= H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      for (const ob of this.obstacles) {
        ctx.save();
        if (this.phaseTimer > 0) ctx.globalAlpha = 0.35;
        if (ob.kind === "platform" || ob.kind === "moving") {
          const isMov = ob.kind === "moving";
          ctx.fillStyle = isMov ? "#2e1a4d" : "#1c2448";
          ctx.fillRect(ob.x, ob.y, ob.w, ob.h);
          ctx.fillStyle = isMov ? "#ffb84d" : this.accent;
          ctx.shadowColor = isMov ? "#ffb84d" : this.accent;
          ctx.shadowBlur = 8;
          ctx.fillRect(ob.x, ob.y, ob.w, 4);
          ctx.shadowBlur = 0;
        } else if (ob.kind === "wheel") {
          ctx.translate(ob.x, ob.y);
          ctx.rotate(ob.angle);
          ctx.fillStyle = "#1d1a38";
          ctx.strokeStyle = this.accent;
          ctx.shadowColor = this.accent;
          ctx.shadowBlur = 10;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(0, 0, ob.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = this.accent;
          ctx.globalAlpha = 0.6;
          ctx.lineWidth = 2;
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
          ctx.arc(0, 0, 5, 0, Math.PI * 2);
          ctx.fill();
        } else if (ob.kind === "saw") {
          ctx.translate(ob.x, ob.y);
          ctx.rotate(ob.angle);
          ctx.fillStyle = "#ff2e5b";
          ctx.shadowColor = "#ff2e5b";
          ctx.shadowBlur = 12;
          ctx.beginPath();
          for (let i = 0; i < 16; i++) {
            const a = (i * Math.PI) / 8;
            const r = i % 2 === 0 ? ob.r : ob.r * 0.65;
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
          const isOn = ratio >= 0.8;
          const isWarn = !isOn && ratio >= 0.5;
          if (isOn) {
            ctx.strokeStyle = "#ff2e5b";
            ctx.lineWidth = 6;
            ctx.shadowColor = "#ff2e5b";
            ctx.shadowBlur = 14;
            ctx.beginPath();
            ctx.moveTo(ob.x, ob.y);
            ctx.lineTo(ob.x + ob.w, ob.y);
            ctx.stroke();
          } else if (isWarn) {
            ctx.setLineDash([7, 5]);
            ctx.strokeStyle = "#ffb84d";
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(ob.x, ob.y);
            ctx.lineTo(ob.x + ob.w, ob.y);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          ctx.fillStyle = isOn ? "#ff2e5b" : isWarn ? "#ffb84d" : "#5e2a3a";
          ctx.fillRect(ob.x - 5, ob.y - 6, 8, 12);
          ctx.fillRect(ob.x + ob.w - 3, ob.y - 6, 8, 12);
        }
        ctx.restore();
      }

      // Collectibles (identical icons & glow to v1/v2/v3)
      for (const it of this.items) {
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

      // Trail
      for (let i = 0; i < this.player.trail.length; i++) {
        const t = this.player.trail[i];
        const frac = (i + 1) / this.player.trail.length;
        ctx.save();
        ctx.globalAlpha = frac * (t.phasing ? 0.5 : 0.28);
        ctx.fillStyle = t.phasing ? "#ffffff" : this.accent;
        ctx.beginPath();
        ctx.arc(t.x, t.y, this.player.r * frac * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Player
      if (this.alive) {
        ctx.save();
        ctx.translate(this.player.x, this.player.y);
        if (this.player.hasShield) {
          ctx.strokeStyle = "#34d399";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, this.player.r + 5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.shadowColor = this.accent;
        ctx.shadowBlur = 18;
        const g = ctx.createRadialGradient(-3, -3, 2, 0, 0, this.player.r);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.55, this.accent);
        g.addColorStop(1, "#4c1d95");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, this.player.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = "rgba(255, 46, 91, 0.25)";
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = "#ff4769";
        ctx.font = "900 32px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("K.O.", W / 2, H / 2);
      }

      // Floating texts
      ctx.textAlign = "center";
      ctx.font = "800 12.5px 'Segoe UI', sans-serif";
      for (const ft of this.floatingTexts) {
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      if (this.bannerTimer > 0) {
        ctx.fillStyle = "#ff4769";
        ctx.font = "900 15px 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(this.bannerText, W / 2, 56);
      }

      // Ceiling spikes
      ctx.fillStyle = "#ff4769";
      ctx.shadowColor = "#ff4769";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      for (let i = 0; i < Math.ceil(W / 16); i++) {
        ctx.moveTo(i * 16, 0);
        ctx.lineTo(i * 16 + 8, CEILING_H);
        ctx.lineTo(i * 16 + 16, 0);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  let state = "start";
  let p1Wins = 0;
  let p2Wins = 0;
  let lastTime = 0;

  const keys = { a: false, d: false, left: false, right: false };

  const p1 = new FallerInstance(canvasP1, "#38e8ff", "GRACZ 1", (tier) => p2.receiveSabotage(tier));
  const p2 = new FallerInstance(canvasP2, "#ff3e9d", "GRACZ 2", (tier) => p1.receiveSabotage(tier));

  function updateTierBadge(el, inst) {
    const t = inst.getReadyTier();
    if (t > 0) {
      el.textContent = `ATAK ${TIERS[t - 1].label}`;
      el.classList.add("ready");
    } else {
      const pct = Math.floor((inst.charge / TIERS[0].cost) * 100);
      el.textContent = `ATAK: ${pct}%`;
      el.classList.remove("ready");
    }
  }

  function startRound() {
    const seed = Math.floor(1000 + Math.random() * 9000);
    seedDisplay.textContent = `#${seed}`;
    p1.reset(seed);
    p2.reset(seed);
    state = "playing";
    startOverlay.classList.add("hidden");
    resultOverlay.classList.add("hidden");
    lastTime = performance.now();
  }

  function finishRound() {
    state = "result";
    if (p1.alive && !p2.alive) {
      p1Wins++;
      winnerTitle.textContent = "GRACZ 1 WYGRYWA!";
      winnerTitle.style.color = "#38e8ff";
    } else if (p2.alive && !p1.alive) {
      p2Wins++;
      winnerTitle.textContent = "GRACZ 2 WYGRYWA!";
      winnerTitle.style.color = "#ff3e9d";
    } else {
      winnerTitle.textContent = "REMIS!";
      winnerTitle.style.color = "#ffb84d";
    }
    p1WinsEl.textContent = p1Wins;
    p2WinsEl.textContent = p2Wins;
    winnerSub.textContent = `Wynik: P1 ${Math.floor(p1.score)} pkt (${p1.depthMeters} m) vs P2 ${Math.floor(p2.score)} pkt (${p2.depthMeters} m)`;
    resultOverlay.classList.remove("hidden");
  }

  function loop(now) {
    if (!lastTime) lastTime = now;
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (state === "playing") {
      p1.update(dt, (keys.d ? 1 : 0) - (keys.a ? 1 : 0));
      p2.update(dt, (keys.right ? 1 : 0) - (keys.left ? 1 : 0));
      p1ScoreEl.textContent = `${Math.floor(p1.score)} pkt`;
      p2ScoreEl.textContent = `${Math.floor(p2.score)} pkt`;
      p1DepthEl.textContent = `${p1.depthMeters} m`;
      p2DepthEl.textContent = `${p2.depthMeters} m`;
      updateTierBadge(p1TierEl, p1);
      updateTierBadge(p2TierEl, p2);
      if (!p1.alive || !p2.alive) finishRound();
    }

    p1.render();
    p2.render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyA") keys.a = true;
    else if (e.code === "KeyD") keys.d = true;
    else if (e.code === "ArrowLeft") keys.left = true;
    else if (e.code === "ArrowRight") keys.right = true;
    else if (e.code === "Space") {
      e.preventDefault();
      if (state === "playing") p1.triggerAction();
      else if (state === "start") startRound();
    } else if (e.code === "Enter") {
      e.preventDefault();
      if (state === "playing") p2.triggerAction();
      else if (state === "start" || state === "result") startRound();
    } else if (e.code === "KeyR" && state === "result") {
      startRound();
    } else if (e.code === "KeyM") {
      sound.toggle();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "KeyA") keys.a = false;
    else if (e.code === "KeyD") keys.d = false;
    else if (e.code === "ArrowLeft") keys.left = false;
    else if (e.code === "ArrowRight") keys.right = false;
  });

  startBtn.addEventListener("click", startRound);
  rematchBtn.addEventListener("click", startRound);
  muteBtn.addEventListener("click", () => sound.toggle());

  requestAnimationFrame(loop);
})();
