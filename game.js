const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const wrapper = document.getElementById("game-wrapper");

// UI Elements
const scoreEl = document.getElementById("scoreVal");
const bestEl = document.getElementById("bestVal");
const finalScoreEl = document.getElementById("final-score");
const startOverlay = document.getElementById("start-overlay");
const gameoverOverlay = document.getElementById("gameover-overlay");
const fullscreenBtn = document.getElementById("fullscreen-btn");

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

// Player Car
const player = {
  x: 0,
  y: 0,
  targetX: 0,
  tilt: 0,
  w: 34,
  h: 60
};

let traffic = [];
let floatingTexts = [];
let isDragging = false;
let dragStartX = 0;
let playerStartX = 0;
const keys = { left: false, right: false };

// Resize canvas cleanly to fit portrait screen
function resize() {
  width = wrapper.clientWidth;
  height = wrapper.clientHeight;
  canvas.width = width;
  canvas.height = height;

  roadWidth = Math.min(width * 0.84, 380);
  roadLeft = (width - roadWidth) / 2;
  laneWidth = roadWidth / LANES;

  player.w = Math.max(28, Math.min(44, laneWidth * 0.56));
  player.h = player.w * 1.75;
  player.y = height - player.h - 45;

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

// Controls: Touch Drag & Tap + Smooth Continuous Keyboard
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
  if (e.key === "ArrowLeft" || key === "a") {
    keys.left = true;
  } else if (e.key === "ArrowRight" || key === "d") {
    keys.right = true;
  }
});

window.addEventListener("keyup", e => {
  const key = e.key.toLowerCase();
  if (e.key === "ArrowLeft" || key === "a") {
    keys.left = false;
  } else if (e.key === "ArrowRight" || key === "d") {
    keys.right = false;
  }
});

window.addEventListener("blur", () => {
  keys.left = false;
  keys.right = false;
  isDragging = false;
});

// VFX Helpers
function initWeather() {
  weatherParticles = [];
  if (selectedTheme === "snow" || selectedTheme === "desert") {
    for (let i = 0; i < 36; i++) {
      weatherParticles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: selectedTheme === "snow" ? 1.5 + Math.random() * 2.5 : 1 + Math.random() * 1.5,
        vx: selectedTheme === "snow" ? (Math.random() - 0.5) * 0.8 : 2.5 + Math.random() * 2,
        vy: selectedTheme === "snow" ? 1.5 + Math.random() * 2 : 0.8 + Math.random() * 1.2
      });
    }
  }
}
initWeather();

function spawnParticles(x, y, count, colors, speedMin, speedMax, sizeMin, sizeMax, lifeDecay = 0.03) {
  for (let i = 0; i < count; i++) {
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
  particles.push({
    x: x + (Math.random() - 0.5) * 6,
    y,
    vx: (Math.random() - 0.5) * (isDrifting ? 2.2 : 0.6),
    vy: 1.5 + Math.random() * 1.5,
    size: isDrifting ? 2.5 + Math.random() * 2 : 3 + Math.random() * 3,
    color: isDrifting ? "#fb923c" : "rgba(203, 213, 225, 0.45)",
    alpha: isDrifting ? 0.95 : 0.4,
    decay: isDrifting ? 0.05 : 0.025
  });
}

// Anti-overlap & Guaranteed Escape-Lane Traffic Spawner
function spawnTrafficWave(speed = baseSpeed) {
  const dangerZoneY = player.h * 3.6;
  const blockedLanes = new Set();

  traffic.forEach(car => {
    if (car.y < dangerZoneY) {
      blockedLanes.add(car.lane);
    }
  });

  // Guarantee at least 1 completely open escape lane across the upper danger zone
  const maxAllowedOccupied = LANES - 1;
  const slotsAvailable = maxAllowedOccupied - blockedLanes.size;
  if (slotsAvailable <= 0) return;

  const freeLanes = [0, 1, 2, 3].filter(lane => !blockedLanes.has(lane));
  for (let i = freeLanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [freeLanes[i], freeLanes[j]] = [freeLanes[j], freeLanes[i]];
  }

  const desiredCount = Math.random() < 0.55 ? 1 : 2;
  const count = Math.min(desiredCount, slotsAvailable, freeLanes.length);
  const chosenLanes = freeLanes.slice(0, count);

  chosenLanes.forEach((lane, idx) => {
    const carW = player.w * (0.96 + Math.random() * 0.12);
    const carH = player.h * (0.95 + Math.random() * 0.3);
    const laneCenter = roadLeft + lane * laneWidth + laneWidth / 2;
    const yOffset = idx * (carH * 0.85);

    // Prevent rear-ending any slower car already ahead in the same lane
    let carSpeed = speed * (0.55 + Math.random() * 0.22);
    traffic.forEach(existing => {
      if (existing.lane === lane && existing.speed < carSpeed) {
        carSpeed = existing.speed * 0.95;
      }
    });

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
  });
}

// Draw compact car sprite with optional tilt rotation
function drawCar(x, y, w, h, color, isPlayer, tilt = 0) {
  const theme = THEMES[selectedTheme];

  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  if (tilt !== 0) {
    ctx.rotate(tilt);
  }

  const ox = -w / 2;
  const oy = -h / 2;

  if (theme.headlights) {
    const grad = ctx.createLinearGradient(0, oy, 0, oy - 90);
    grad.addColorStop(0, "rgba(255, 250, 205, 0.35)");
    grad.addColorStop(1, "rgba(255, 250, 205, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ox + 3, oy);
    ctx.lineTo(ox - 14, oy - 90);
    ctx.lineTo(ox + w + 14, oy - 90);
    ctx.lineTo(ox + w - 3, oy);
    ctx.closePath();
    ctx.fill();
  }

  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.roundRect(ox + 2, oy + 4, w, h, 7);
  ctx.fill();

  // Tires
  ctx.fillStyle = "#111";
  const tireW = 3;
  const tireH = h * 0.2;
  ctx.fillRect(ox - 2, oy + h * 0.15, tireW, tireH);
  ctx.fillRect(ox + w - 1, oy + h * 0.15, tireW, tireH);
  ctx.fillRect(ox - 2, oy + h * 0.65, tireW, tireH);
  ctx.fillRect(ox + w - 1, oy + h * 0.65, tireW, tireH);

  // Car Body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(ox, oy, w, h, 7);
  ctx.fill();

  // Windows
  ctx.fillStyle = "#1e293b";
  ctx.beginPath();
  ctx.roundRect(ox + 4, oy + h * 0.22, w - 8, h * 0.22, 3);
  ctx.roundRect(ox + 4, oy + h * 0.62, w - 8, h * 0.16, 3);
  ctx.fill();

  // Roof highlight
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(ox + 5, oy + h * 0.45, w - 10, h * 0.14);

  // Lights
  ctx.fillStyle = isPlayer ? "#fef08a" : "#ef4444";
  ctx.fillRect(ox + 3, isPlayer ? oy + 1 : oy + h - 3, 5, 2);
  ctx.fillRect(ox + w - 8, isPlayer ? oy + 1 : oy + h - 3, 5, 2);

  ctx.restore();
}

function updateVFX(currentSpeed, vx, dt) {
  if (shakeIntensity > 0) {
    shakeIntensity *= Math.pow(0.88, dt);
    if (shakeIntensity < 0.2) shakeIntensity = 0;
  }
  if (flashAlpha > 0) {
    flashAlpha = Math.max(0, flashAlpha - 0.045 * dt);
  }

  if (isRunning && !isCrashing) {
    const isDrifting = Math.abs(vx) > 1.8 * dt;
    if (Math.random() < (isDrifting ? 0.85 : 0.35)) {
      spawnExhaust(player.x + player.w * 0.3, player.y + player.h, isDrifting);
      if (isDrifting) {
        spawnExhaust(player.x + player.w * 0.7, player.y + player.h, true);
      }
    }
  }

  if (isRunning && !isCrashing && currentSpeed > 6.5) {
    const spawnChance = (currentSpeed - 6.5) * 0.14;
    if (Math.random() < spawnChance) {
      const onLeft = Math.random() < 0.5;
      speedLines.push({
        x: onLeft ? roadLeft + 8 + Math.random() * 18 : roadLeft + roadWidth - 26 + Math.random() * 18,
        y: -40,
        len: 28 + Math.random() * 35,
        speed: currentSpeed * 1.9,
        alpha: 0.18 + Math.random() * 0.18
      });
    }
  }

  for (let i = speedLines.length - 1; i >= 0; i--) {
    const sl = speedLines[i];
    sl.y += sl.speed * dt;
    if (sl.y > height + 50) speedLines.splice(i, 1);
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
    sw.radius += 3.5 * dt;
    sw.alpha -= 0.045 * dt;
    if (sw.alpha <= 0) shockwaves.splice(i, 1);
  }

  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y += ft.vy * dt;
    ft.alpha -= 0.024 * dt;
    if (ft.alpha <= 0) floatingTexts.splice(i, 1);
  }

  weatherParticles.forEach(wp => {
    wp.x += wp.vx * dt;
    wp.y += (wp.vy + (isRunning ? currentSpeed * 0.35 : 0)) * dt;
    if (wp.y > height) {
      wp.y = -5;
      wp.x = Math.random() * width;
    }
    if (wp.x > width) wp.x = 0;
    if (wp.x < 0) wp.x = width;
  });
}

function update(dt) {
  const currentSpeed = Math.min(11, baseSpeed + score * 0.005);

  if (isCrashing) {
    updateVFX(0, 0, dt);
    crashFrames -= dt;
    if (crashFrames <= 0) {
      endGame();
    }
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
  const targetTilt = Math.max(-0.24, Math.min(0.24, (vx / Math.max(0.2, dt)) * 0.025));
  player.tilt += (targetTilt - player.tilt) * lerpFactor;

  roadOffset = (roadOffset + currentSpeed * dt) % 48;

  spawnTimer -= currentSpeed * dt;
  if (spawnTimer <= 0) {
    spawnTrafficWave(currentSpeed);
    spawnTimer = Math.max(155, 230 - score * 0.4);
  }

  const pad = 2;
  const nearMissMargin = laneWidth * 0.28;

  for (let i = traffic.length - 1; i >= 0; i--) {
    const car = traffic[i];
    car.y += car.speed * dt;

    // Collision check
    if (
      player.x + pad < car.x + car.w - pad &&
      player.x + player.w - pad > car.x + pad &&
      player.y + pad < car.y + car.h - pad &&
      player.y + player.h - pad > car.y + pad
    ) {
      triggerCrash();
      return;
    }

    // Near-miss graze check while alongside traffic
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
        shockwaves.push({ x: cx, y: cy, radius: player.w * 0.5, alpha: 0.85 });
        spawnParticles(cx, cy, 14, ["#facc15", "#fef08a", "#38bdf8"], 1.5, 4.5, 2, 4, 0.035);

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

  ctx.save();
  if (shakeIntensity > 0) {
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

  for (let i = 1; i < LANES; i++) {
    const lx = roadLeft + i * laneWidth;
    ctx.beginPath();
    ctx.moveTo(lx, 0);
    ctx.lineTo(lx, height);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Speed lines
  speedLines.forEach(sl => {
    ctx.save();
    ctx.strokeStyle = `rgba(255, 255, 255, ${sl.alpha})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sl.x, sl.y);
    ctx.lineTo(sl.x, sl.y + sl.len);
    ctx.stroke();
    ctx.restore();
  });

  // Near-miss shockwaves
  shockwaves.forEach(sw => {
    ctx.save();
    ctx.strokeStyle = `rgba(250, 204, 21, ${sw.alpha})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  traffic.forEach(car => {
    drawCar(car.x, car.y, car.w, car.h, car.color, false);
  });

  if (!isCrashing) {
    drawCar(player.x, player.y, player.w, player.h, selectedCarColor, true, player.tilt);
  }

  // Exhaust, drift sparks, near-miss & explosion particles
  particles.forEach(p => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Theme weather
  if (weatherParticles.length > 0) {
    ctx.save();
    ctx.fillStyle = selectedTheme === "snow" ? "rgba(255, 255, 255, 0.75)" : "rgba(253, 230, 138, 0.45)";
    weatherParticles.forEach(wp => {
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, wp.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }

  // Floating near-miss popups
  floatingTexts.forEach(ft => {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ft.alpha);
    ctx.font = "800 13px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
    ctx.lineWidth = 3;
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = "#facc15";
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  });

  // Crash screen flash
  if (flashAlpha > 0) {
    ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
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
  crashFrames = 25;
  keys.left = false;
  keys.right = false;
  isDragging = false;
  shakeIntensity = 12;
  flashAlpha = 0.65;

  const cx = player.x + player.w / 2;
  const cy = player.y + player.h / 2;
  spawnParticles(cx, cy, 42, ["#ef4444", "#f97316", "#facc15", "#ffffff", "#1e293b"], 1.5, 7.5, 2.5, 6.5, 0.022);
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