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
let animationId = null;
let roadOffset = 0;
let baseSpeed = 5.2;
let spawnTimer = 0;

// Player Car (Compact model for generous lane clearance)
const player = {
  x: 0,
  y: 0,
  targetX: 0,
  w: 28,
  h: 52
};

let traffic = [];
let isDragging = false;
let dragStartX = 0;
let playerStartX = 0;

// Resize canvas cleanly to fit portrait screen
function resize() {
  width = wrapper.clientWidth;
  height = wrapper.clientHeight;
  canvas.width = width;
  canvas.height = height;

  roadWidth = Math.min(width * 0.84, 380);
  roadLeft = (width - roadWidth) / 2;
  laneWidth = roadWidth / LANES;

  player.w = Math.max(24, Math.min(32, laneWidth * 0.42));
  player.h = player.w * 1.85;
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

// Controls: Touch Drag & Tap + Keyboard
canvas.addEventListener("pointerdown", e => {
  if (!isRunning) return;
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
  if (!isRunning || !isDragging) return;
  const dx = e.clientX - dragStartX;
  if (Math.abs(dx) > 4) {
    const nextX = playerStartX + dx * 1.15;
    player.targetX = Math.max(roadLeft + 4, Math.min(roadLeft + roadWidth - player.w - 4, nextX));
  }
});

window.addEventListener("pointerup", () => {
  isDragging = false;
});

window.addEventListener("keydown", e => {
  if (!isRunning) return;
  if (e.key === "ArrowLeft" || e.key === "a") {
    player.targetX = Math.max(roadLeft + 4, player.x - laneWidth);
  } else if (e.key === "ArrowRight" || e.key === "d") {
    player.targetX = Math.min(roadLeft + roadWidth - player.w - 4, player.x + laneWidth);
  }
});
// Fair Traffic Spawner (Prevents overlapping cars)
function spawnTrafficWave() {
  // Only pick lanes that don't already have a car near the top of the screen
  const safeLanes = [0, 1, 2, 3].filter(lane => {
    const laneCenter = roadLeft + lane * laneWidth + laneWidth / 2;
    return !traffic.some(car => Math.abs((car.x + car.w / 2) - laneCenter) < 10 && car.y < player.h * 2.5);
  });

  if (safeLanes.length === 0) return;

  // Shuffle safe lanes
  for (let i = safeLanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [safeLanes[i], safeLanes[j]] = [safeLanes[j], safeLanes[i]];
  }

  // Spawn at most 2 cars per wave, always leaving at least 1 lane completely open
  const maxSpawn = Math.min(2, safeLanes.length - 1);
  if (maxSpawn <= 0) return;

  const count = Math.random() < 0.55 ? 1 : maxSpawn;
  const chosenLanes = safeLanes.slice(0, count);

  chosenLanes.forEach((lane, idx) => {
    const carW = player.w * (0.95 + Math.random() * 0.15);
    const carH = player.h * (0.95 + Math.random() * 0.35);
    const laneCenter = roadLeft + lane * laneWidth + laneWidth / 2;
    const yOffset = idx * (carH * 1.4);

    traffic.push({
      lane: lane,
      x: laneCenter - carW / 2,
      y: -carH - yOffset,
      w: carW,
      h: carH,
      speed: baseSpeed * (0.52 + Math.random() * 0.25),
      color: TRAFFIC_COLORS[Math.floor(Math.random() * TRAFFIC_COLORS.length)],
      passed: false
    });
 
  });
}

// Draw compact car sprite
function drawCar(x, y, w, h, color, isPlayer) {
  const theme = THEMES[selectedTheme];

  if (theme.headlights) {
    const grad = ctx.createLinearGradient(x + w / 2, y, x + w / 2, y - 90);
    grad.addColorStop(0, "rgba(255, 250, 205, 0.35)");
    grad.addColorStop(1, "rgba(255, 250, 205, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x + 3, y);
    ctx.lineTo(x - 14, y - 90);
    ctx.lineTo(x + w + 14, y - 90);
    ctx.lineTo(x + w - 3, y);
    ctx.closePath();
    ctx.fill();
  }

  // Shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 4, w, h, 7);
  ctx.fill();

  // Tires
  ctx.fillStyle = "#111";
  const tireW = 3;
  const tireH = h * 0.2;
  ctx.fillRect(x - 2, y + h * 0.15, tireW, tireH);
  ctx.fillRect(x + w - 1, y + h * 0.15, tireW, tireH);
  ctx.fillRect(x - 2, y + h * 0.65, tireW, tireH);
  ctx.fillRect(x + w - 1, y + h * 0.65, tireW, tireH);

  // Car Body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 7);
  ctx.fill();

  // Windows
  ctx.fillStyle = "#1e293b";
  ctx.beginPath();
  ctx.roundRect(x + 4, y + h * 0.22, w - 8, h * 0.22, 3);
  ctx.roundRect(x + 4, y + h * 0.62, w - 8, h * 0.16, 3);
  ctx.fill();

  // Roof highlight
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(x + 5, y + h * 0.45, w - 10, h * 0.14);

  // Lights
  ctx.fillStyle = isPlayer ? "#fef08a" : "#ef4444";
  ctx.fillRect(x + 3, isPlayer ? y + 1 : y + h - 3, 5, 2);
  ctx.fillRect(x + w - 8, isPlayer ? y + 1 : y + h - 3, 5, 2);
}

function update() {
  player.x += (player.targetX - player.x) * 0.22;
  roadOffset = (roadOffset + baseSpeed) % 48;

  spawnTimer -= baseSpeed;
  if (spawnTimer <= 0) {
    spawnTrafficWave();
    spawnTimer = Math.max(155, 230 - score * 0.4);
  }

  const pad = 4;
  for (let i = traffic.length - 1; i >= 0; i--) {
    const car = traffic[i];

    // Prevent faster cars from driving over slower cars in the same lane
    for (let j = 0; j < traffic.length; j++) {
      if (i !== j && traffic[j].lane === car.lane && traffic[j].y > car.y) {
        const gap = traffic[j].y - (car.y + car.h);
        if (gap < 18 && car.speed > traffic[j].speed) {
          car.speed = traffic[j].speed;
        }
      }
    }

    car.y += car.speed;

    if (!car.passed && car.y > player.y + player.h) {
      car.passed = true;
      score += 10;
      scoreEl.textContent = score;
    }

    if (
      player.x + pad < car.x + car.w - pad &&
      player.x + player.w - pad > car.x + pad &&
      player.y + pad < car.y + car.h - pad &&
      player.y + player.h - pad > car.y + pad
    ) {
      endGame();
      return;
    }

    if (car.y > height + 80) {
      traffic.splice(i, 1);
    
    }
  }
      }

function draw() {
  const theme = THEMES[selectedTheme];

  ctx.fillStyle = theme.grass;
  ctx.fillRect(0, 0, width, height);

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

  traffic.forEach(car => {
    drawCar(car.x, car.y, car.w, car.h, car.color, false);
  });

  drawCar(player.x, player.y, player.w, player.h, selectedCarColor, true);
}

function loop() {
  if (!isRunning) return;
  update();
  draw();
  animationId = requestAnimationFrame(loop);
}

function startGame() {
  score = 0;
  scoreEl.textContent = "0";
  traffic = [];
  spawnTimer = 40;
  player.x = roadLeft + laneWidth * 1.5 - player.w / 2;
  player.targetX = player.x;
  isRunning = true;

  startOverlay.classList.add("hidden");
  gameoverOverlay.classList.add("hidden");
  loop();
}

function endGame() {
  isRunning = false;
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

// Initial render
draw();
