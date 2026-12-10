const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d", { alpha: false });
const wrapper = document.getElementById("game-wrapper");

// UI Elements
const scoreEl = document.getElementById("scoreVal");
const bestEl = document.getElementById("bestVal");
const finalScoreEl = document.getElementById("final-score");
const startOverlay = document.getElementById("start-overlay");
const gameoverOverlay = document.getElementById("gameover-overlay");
const fullscreenBtn = document.getElementById("fullscreen-btn");

const titleEl = startOverlay.querySelector("h1");
if (titleEl) titleEl.textContent = "Street Dodger v14.3";

// Themes configuration
const THEMES = {
  day: {
    grass: "#2e7d32",
    road: "#374151",
    shoulder: "#d1d5db",
    line: "#f9fafb",
    headlights: false
  },
  night: {
    grass: "#090d16",
    road: "#111827",
    shoulder: "#06b6d4",
    line: "#38bdf8",
    headlights: true
  },
  desert: {
    grass: "#d97706",
    road: "#44403c",
    shoulder: "#fde68a",
    line: "#fef3c7",
    headlights: false
  },
  snow: {
    grass: "#e2e8f0",
    road: "#475569",
    shoulder: "#94a3b8",
    line: "#ffffff",
    headlights: false
  }
};

const TRAFFIC_COLORS = ["#f97316", "#06b6d4", "#ec4899", "#84cc16", "#6366f1", "#cbd5e1"];

// Performance Caps
const MAX_PARTICLES = 45;
const MAX_WEATHER = 18;

// Game State
let width = 0;
let height = 0;
const LANES = 4;
let roadLeft = 0;
let roadWidth = 0;
let laneWidth = 0;

let selectedCarColor = "#ef4444";
let selectedTheme = "day";
let score = 0;
let highScore = Number(localStorage.getItem("portrait_racer_best") || 0);
bestEl.textContent = highScore;

let isRunning = false;
let isCrashing = false;
let crashFrames = 0;
let animationId = null;
let lastTime = 0;
let roadOffset = 0;
let baseSpeed = 5.2;
let spawnTimer = 0;

// VFX State
let particles = [];
let shockwaves = [];
let speedLines = [];
let weatherParticles = [];
let shakeIntensity = 0;
let flashAlpha = 0;
let cachedHeadlightGrad = null;

// Player Car (Compact model for tighter weaving)
const player = {
  x: 0,
  y: 0,
  targetX: 0,
  tilt: 0,
  w: 28,
  h: 50
};

let traffic = [];
let floatingTexts = [];
let isDragging = false;
let dragStartX = 0;
let playerStartX = 0;
const keys = { left: false, right: false };

function resize() {
  width = wrapper.clientWidth;
  height = wrapper.clientHeight;
  canvas.width = width;
  canvas.height = height;

  roadWidth = Math.min(width * 0.84, 380);
  roadLeft = (width - roadWidth) / 2;
  laneWidth = roadWidth / LANES;

  // Slightly smaller car model
  player.w = Math.max(24, Math.min(36, laneWidth * 0.48));
  player.h = player.w * 1.78;
  player.y = height - player.h - 45;

  // Pre-cache headlight gradient
  const oy = -player.h / 2;
  cachedHeadlightGrad = ctx.createLinearGradient(0, oy, 0, oy - 80);
  cachedHeadlightGrad.addColorStop(0, "rgba(255, 250, 205, 0.32)");
  cachedHeadlightGrad.addColorStop(1, "rgba(255, 250, 205, 0)");

  if (!isRunning) {
    player.x = roadLeft + laneWidth * 1.5 - player.w / 2;
    player.targetX = player.x;
  } else {
    player.x = Math.max(roadLeft + 4, Math.min(roadLeft + roadWidth - player.w - 4, player.x));
    player.targetX = player.x;
  }
}

window.addEventListener("resize", resize);
resize();

// Customization Pickers
document.querySelectorAll("#car-picker .color-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#car-picker .color-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedCarColor = btn.dataset.color;
    draw();
  });
});

document.querySelectorAll("#theme-picker .theme-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#theme-picker .theme-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    selectedTheme = btn.dataset.theme;
    initWeather();
    draw();
  });
});

// Fullscreen Toggle
fullscreenBtn.addEventListener("click", () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
    fullscreenBtn.textContent = "✕ Exit";
  } else {
    document.exitFullscreen().catch(() => {});
    fullscreenBtn.textContent = "⛶ Full";
  }
});

// Controls
canvas.addEventListener("pointerdown", e => {
  if (!isRunning || isCrashing) return;
  isDragging = true;
  dragStartX = e.clientX;
  playerStartX = player.x;

  const rect = canvas.getBoundingClientRect();
  const tapX = e.clientX - rect.left;
  if (tapX < width / 2) {
    player.targetX = Math.max(roadLeft + 4, player.x - laneWidth * 0.85);
  } else {
    player.targetX = Math.min(roadLeft + roadWidth - player.w - 4, player.x + laneWidth * 0.85);
  }
});

window.addEventListener("pointermove", e => {
  if (!isRunning || isCrashing || !isDragging) return;
  const minX = roadLeft + 4;
  const maxX = roadLeft + roadWidth - player.w - 4;
  const dx = e.clientX - dragStartX;

  if (Math.abs(dx) > 4) {
    const rawNextX = playerStartX + dx * 1.15;
    if (rawNextX < minX) {
      player.targetX = minX;
      playerStartX = minX;
      dragStartX = e.clientX;
    } else if (rawNextX > maxX) {
      player.targetX = maxX;
      playerStartX = maxX;
      dragStartX = e.clientX;
    } else {
      player.targetX = rawNextX;
    }
  }
});

window.addEventListener("pointerup", () => {
  isDragging = false;
});

window.addEventListener("keydown", e => {
  const key = e.key.toLowerCase();
  if (e.key === "ArrowLeft" || key === "a") keys.left = true;
  else if (e.key === "ArrowRight" || key === "d") keys.right = true;
});

window.addEventListener("keyup", e => {
  const key = e.key.toLowerCase();
  if (e.key === "ArrowLeft" || key === "a") keys.left = false;
  else if (e.key === "ArrowRight" || key === "d") keys.right = false;
});

window.addEventListener("blur", () => {
  keys.left = false;
  keys.right = false;
  isDragging = false;
});

// Lightweight VFX Helpers
function initWeather() {
  weatherParticles = [];
  if (selectedTheme === "snow" || selectedTheme === "desert") {
    for (let i = 0; i < MAX_WEATHER; i++) {
      weatherParticles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        s: selectedTheme === "snow" ? 3 : 2,
        vx: selectedTheme === "snow" ? (Math.random() - 0.5) * 0.6 : 2.2 + Math.random() * 1.5,
        vy: selectedTheme === "snow" ? 1.4 + Math.random() * 1.6 : 0.7 + Math.random()
      });
    }
  }
}
initWeather();

function spawnParticles(x, y, count, colors, speedMin, speedMax, sizeMin, sizeMax, lifeDecay = 0.04) {
  const allowed = Math.min(count, MAX_PARTICLES - particles.length);
  for (let i = 0; i < allowed; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = speedMin + Math.random() * (speedMax - speedMin);
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      size: sizeMin + Math.random() * (sizeMax - sizeMin),
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
      decay: lifeDecay + Math.random() * 0.015
    });
  }
}

function spawnExhaust(x, y, isDrifting) {
  if (particles.length >= MAX_PARTICLES) return;
  particles.push({
    x: x + (Math.random() - 0.5) * 4,
    y,
    vx: (Math.random() - 0.5) * (isDrifting ? 1.8 : 0.4),
    vy: 1.4 + Math.random() * 1.2,
    size: isDrifting ? 3 : 4,
    color: isDrifting ? "#fb923c" : "#cbd5e1",
    alpha: isDrifting ? 0.85 : 0.3,
    decay: isDrifting ? 0.06 : 0.035
  });
}

// Anti-overlap & Guaranteed Escape-Lane Traffic Spawner
function spawnTrafficWave(speed = baseSpeed) {
  const dangerZoneY = player.h * 3.6;
  const blockedLanes = new Set();

  for (let i = 0; i < traffic.length; i++) {
    if (traffic[i].y < dangerZoneY) blockedLanes.add(traffic[i].lane);
  }

  const slotsAvailable = LANES - 1 - blockedLanes.size;
  if (slotsAvailable <= 0) return;

  const freeLanes = [0, 1, 2, 3].filter(lane => !blockedLanes.has(lane));
  for (let i = freeLanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [freeLanes[i], freeLanes[j]] = [freeLanes[j], freeLanes[i]];
  }

  const desiredCount = Math.random() < 0.55 ? 1 : 2;
  const count = Math.min(desiredCount, slotsAvailable, freeLanes.length);

  for (let idx = 0; idx < count; idx++) {
    const lane = freeLanes[idx];
    const carW = player.w * (0.96 + Math.random() * 0.1);
    const carH = player.h * (0.95 + Math.random() * 0.28);
    const laneCenter = roadLeft + lane * laneWidth + laneWidth / 2;
    const yOffset = idx * (carH * 0.85);

    let carSpeed = speed * (0.55 + Math.random() * 0.22);
    for (let j = 0; j < traffic.length; j++) {
      const existing = traffic[j];
      if (existing.lane === lane && existing.speed < carSpeed) {
        carSpeed = existing.speed * 0.95;
      }
    }

    traffic.push({
      lane,
      x: laneCenter - carW / 2,
      y: -carH - yOffset,
      w: carW,
      h: carH,
      speed: carSpeed,
      color: TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)],
      passed: false,
      nearMissed: false
    });
  }
}

// Fast car renderer
function drawCar(x, y, w, h, color, isPlayer, tilt = 0) {
  const theme = THEMES[selectedTheme];

  if (tilt !== 0) {
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(tilt);
    drawCarBody(-w / 2, -h / 2, w, h, color, isPlayer, theme.headlights);
    ctx.restore();
  } else {
    drawCarBody(x, y, w, h, color, isPlayer, theme.headlights);
  }
}

function drawCarBody(ox, oy, w, h, color, isPlayer, hasHeadlights) {
  if (hasHeadlights && isPlayer && cachedHeadlightGrad) {
    ctx.save();
    ctx.translate(ox + w / 2, oy + h / 2);
    const localOy = -h / 2;
    ctx.fillStyle = cachedHeadlightGrad;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 3, localOy);
    ctx.lineTo(-w / 2 - 12, localOy - 80);
    ctx.lineTo(w / 2 + 12, localOy - 80);
    ctx.lineTo(w / 2 - 3, localOy);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.fillRect(ox + 2, oy + 3, w, h);

  // Tires
  ctx.fillStyle = "#111";
  const tireH = h * 0.2;
  ctx.fillRect(ox - 2, oy + h * 0.15, 2, tireH);
  ctx.fillRect(ox + w, oy + h * 0.15, 2, tireH);
  ctx.fillRect(ox - 2, oy + h * 0.65, 2, tireH);
  ctx.fillRect(ox + w, oy + h * 0.65, 2, tireH);

  // Car Body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(ox, oy, w, h, 6);
  ctx.fill();

  // Windows
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(ox + 4, oy + h * 0.22, w - 8, h * 0.22);
  ctx.fillRect(ox + 4, oy + h * 0.62, w - 8, h * 0.16);

  // Roof highlight
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(ox + 5, oy + h * 0.45, w - 10, h * 0.14);

  // Lights
  ctx.fillStyle = isPlayer ? "#fef08a" : "#ef4444";
  const lightY = isPlayer ? oy + 1 : oy + h - 3;
  ctx.fillRect(ox + 3, lightY, 4, 2);
  ctx.fillRect(ox + w - 7, lightY, 4, 2);
}

function updateVFX(currentSpeed, vx, dt) {
  if (shakeIntensity > 0) {
    shakeIntensity *= Math.pow(0.86, dt);
    if (shakeIntensity < 0.2) shakeIntensity = 0;
  }
  if (flashAlpha > 0) {
    flashAlpha = Math.max(0, flashAlpha - 0.055 * dt);
  }

  if (isRunning && !isCrashing) {
    const isDrifting = Math.abs(vx) > 2.0 * dt;
    if (Math.random() < (isDrifting ? 0.5 : 0.18)) {
      spawnExhaust(player.x + player.w * 0.5, player.y + player.h, isDrifting);
    }
  }

  if (isRunning && !isCrashing && currentSpeed > 6.8 && speedLines.length < 10) {
    if (Math.random() < (currentSpeed - 6.8) * 0.09) {
      const onLeft = Math.random() < 0.5;
      speedLines.push({
        x: onLeft ? roadLeft + 8 + Math.random() * 14 : roadLeft + roadWidth - 22 + Math.random() * 14,
        y: -35,
        len: 24 + Math.random() * 25,
        speed: currentSpeed * 1.85
      });
    }
  }

  for (let i = speedLines.length - 1; i >= 0; i--) {
    speedLines[i].y += speedLines[i].speed * dt;
    if (speedLines[i].y > height + 40) speedLines.splice(i, 1);
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.alpha -= p.decay * dt;
    if (p.alpha <= 0) particles.splice(i, 1);
  }

  for (let i = shockwaves.length - 1; i >= 0; i--) {
    const sw = shockwaves[i];
    sw.radius += 3.6 * dt;
    sw.alpha -= 0.055 * dt;
    if (sw.alpha <= 0) shockwaves.splice(i, 1);
  }

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.alpha -= 0.03 * dt;
    if (ft.alpha <= 0) floatingTexts.splice(i, 1);
  }

  for (let i = 0; i < weatherParticles.length; i++) {
    const wp = weatherParticles[i];
    wp.x += wp.vx * dt;
    wp.y += (wp.vy + (isRunning ? currentSpeed * 0.3 : 0)) * dt;
    if (wp.y > height) {
      wp.y = -4;
      wp.x = Math.random() * width;
    }
    if (wp.x > width) wp.x = 0;
    else if (wp.x < 0) wp.x = width;
  }
}

function update(dt) {
  const currentSpeed = Math.min(11, baseSpeed + score * 0.005);

  if (isCrashing) {
    updateVFX(0, 0, dt);
    crashFrames -= dt;
    if (crashFrames <= 0) endGame();
    return;
  }

  const steerSpeed = laneWidth * 0.14 * dt;
  if (keys.left && !keys.right) {
    player.targetX = Math.max(roadLeft + 4, player.targetX - steerSpeed);
  } else if (keys.right && !keys.left) {
    player.targetX = Math.min(roadLeft + roadWidth - player.w - 4, player.targetX + steerSpeed);
  }

  const prevX = player.x;
  const lerpFactor = 1 - Math.pow(1 - 0.22, dt);
  player.x += (player.targetX - player.x) * lerpFactor;

  const vx = player.x - prevX;
  const targetTilt = Math.max(-0.22, Math.min(0.22, (vx / Math.max(0.2, dt)) * 0.025));
  player.tilt += (targetTilt - player.tilt) * lerpFactor;

  roadOffset = (roadOffset + currentSpeed * dt) % 48;

  spawnTimer -= currentSpeed * dt;
  if (spawnTimer <= 0) {
    spawnTrafficWave(currentSpeed);
    spawnTimer = Math.max(155, 230 - score * 0.4);
  }

  const pad = 2;
  // Tightened near-miss bonus range
  const nearMissMargin = laneWidth * 0.16;

  for (let i = traffic.length - 1; i >= 0; i--) {
    const car = traffic[i];
    car.y += car.speed * dt;

    if (
      player.x + pad < car.x + car.w - pad &&
      player.x + player.w - pad > car.x + pad &&
      player.y + pad < car.y + car.h - pad &&
      player.y + player.h - pad > car.y + pad
    ) {
      triggerCrash();
      return;
    }

    const yOverlap = player.y < car.y + car.h && player.y + player.h > car.y;
    if (!car.nearMissed && yOverlap) {
      const horizGap = Math.max(
        car.x - (player.x + player.w),
        player.x - (car.x + car.w)
      );
      if (horizGap >= 0 && horizGap <= nearMissMargin) {
        car.nearMissed = true;
        score += 25;
        scoreEl.textContent = score;

        const cx = player.x + player.w / 2;
        const cy = player.y + player.h / 2;
        shockwaves.push({ x: cx, y: cy, radius: player.w * 0.5, alpha: 0.8 });
        spawnParticles(cx, cy, 8, ["#facc15", "#fef08a"], 1.5, 4.0, 2, 3.5, 0.045);

        floatingTexts.push({
          text: "+25 NEAR MISS!",
          x: cx,
          y: player.y - 10,
          alpha: 1,
          vy: -1.3
        });
      }
    }

    if (!car.passed && car.y > player.y + player.h) {
      car.passed = true;
      score += 10;
      scoreEl.textContent = score;
    }

    if (car.y > height + 80) {
      traffic.splice(i, 1);
    }
  }

  updateVFX(currentSpeed, vx, dt);
}

function draw() {
  const theme = THEMES[selectedTheme];
  const hasShake = shakeIntensity > 0;

  if (hasShake) {
    ctx.save();
    const dx = (Math.random() - 0.5) * shakeIntensity * 2;
    const dy = (Math.random() - 0.5) * shakeIntensity * 2;
    ctx.translate(dx, dy);
  }

  ctx.fillStyle = theme.grass;
  ctx.fillRect(-10, -10, width + 20, height + 20);

  ctx.fillStyle = theme.road;
  ctx.fillRect(roadLeft, 0, roadWidth, height);

  ctx.fillStyle = theme.shoulder;
  ctx.fillRect(roadLeft - 5, 0, 5, height);
  ctx.fillRect(roadLeft + roadWidth, 0, 5, height);

  ctx.strokeStyle = theme.line;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([24, 24]);
  ctx.lineDashOffset = -roadOffset;

  ctx.beginPath();
  for (let i = 1; i < LANES; i++) {
    const lx = roadLeft + i * laneWidth;
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, height);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Batched speed lines
  if (speedLines.length > 0) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < speedLines.length; i++) {
      const sl = speedLines[i];
      ctx.moveTo(sl.x, sl.y);
      ctx.lineTo(sl.x, sl.y + sl.len);
    }
    ctx.stroke();
  }

  // Near-miss shockwaves
  for (let i = 0; i < shockwaves.length; i++) {
    const sw = shockwaves[i];
    ctx.strokeStyle = `rgba(250, 204, 21, ${sw.alpha})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let i = 0; i < traffic.length; i++) {
    const car = traffic[i];
    drawCar(car.x, car.y, car.w, car.h, car.color, false);
  }

  if (!isCrashing) {
    drawCar(player.x, player.y, player.w, player.h, selectedCarColor, true, player.tilt);
  }

  // Fast rectangle particles (no per-particle save/restore or arc)
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // Batched weather particles
  if (weatherParticles.length > 0) {
    ctx.fillStyle = selectedTheme === "snow" ? "rgba(255, 255, 255, 0.75)" : "rgba(253, 230, 138, 0.45)";
    for (let i = 0; i < weatherParticles.length; i++) {
      const wp = weatherParticles[i];
      ctx.fillRect(wp.x, wp.y, wp.s, wp.s);
    }
  }

  // Fast drop-shadow floating popups
  if (floatingTexts.length > 0) {
    ctx.font = "800 13px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    for (let i = 0; i < floatingTexts.length; i++) {
      const ft = floatingTexts[i];
      ctx.globalAlpha = Math.max(0, ft.alpha);
      ctx.fillStyle = "rgba(0, 0, 0, 0.85)";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = "#facc15";
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;
  }

  if (flashAlpha > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
    ctx.fillRect(0, 0, width, height);
  }

  if (hasShake) {
    ctx.restore();
  }
}

function loop(now = performance.now()) {
  if (!isRunning) return;
  const dt = lastTime ? Math.min(2.5, (now - lastTime) / 16.667) : 1;
  lastTime = now;

  update(dt);
  draw();
  animationId = requestAnimationFrame(loop);
}

function startGame() {
  cancelAnimationFrame(animationId);
  score = 0;
  scoreEl.textContent = "0";
  traffic = [];
  floatingTexts = [];
  particles = [];
  shockwaves = [];
  speedLines = [];
  shakeIntensity = 0;
  flashAlpha = 0;
  spawnTimer = 40;
  keys.left = false;
  keys.right = false;
  isDragging = false;
  player.x = roadLeft + laneWidth * 1.5 - player.w / 2;
  player.targetX = player.x;
  player.tilt = 0;
  isCrashing = false;
  crashFrames = 0;
  lastTime = performance.now();
  isRunning = true;

  startOverlay.classList.add("hidden");
  gameoverOverlay.classList.add("hidden");
  loop(lastTime);
}

function triggerCrash() {
  if (isCrashing) return;
  isCrashing = true;
  crashFrames = 22;
  keys.left = false;
  keys.right = false;
  isDragging = false;
  shakeIntensity = 10;
  flashAlpha = 0.55;

  const cx = player.x + player.w / 2;
  const cy = player.y + player.h / 2;
  spawnParticles(cx, cy, 24, ["#ef4444", "#f97316", "#facc15", "#ffffff"], 1.5, 6.5, 3, 6, 0.03);
}

function endGame() {
  isRunning = false;
  isCrashing = false;
  cancelAnimationFrame(animationId);

  if (score > highScore) {
    highScore = score;
    localStorage.setItem("portrait_racer_best", highScore);
    bestEl.textContent = highScore;
  }

  finalScoreEl.textContent = score;
  gameoverOverlay.classList.remove("hidden");
}

// Button listeners
document.getElementById("start-btn").addEventListener("click", startGame);
document.getElementById("restart-btn").addEventListener("click", startGame);
document.getElementById("customize-btn").addEventListener("click", () => {
  gameoverOverlay.classList.add("hidden");
  startOverlay.classList.remove("hidden");
});

draw();