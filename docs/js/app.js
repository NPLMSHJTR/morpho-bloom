/**
 * morpho-bloom Interactive 3D Normal-Mapped Morphogenesis Observatory
 */

import {
  GrayScottGrid,
  MORPHO_PRESETS,
  PHASE_BOUNDS,
  analyzeTuring,
  saddleNodeK,
} from "./rd-engine.js";

const GRID_W = 168;
const GRID_H = 168;

const PALETTES = {
  biolum: {
    name: "深海荧光",
    grad: "linear-gradient(90deg, #04091a, #0e3a5c, #14b8a6, #7efce8, #ffffff)",
    stops: [
      [0.0, 5, 10, 24],
      [0.18, 12, 36, 72],
      [0.42, 16, 134, 152],
      [0.72, 68, 245, 224],
      [1.0, 236, 254, 255],
    ],
    rim: [170, 255, 248],
  },
  coral: {
    name: "珊瑚礁",
    grad: "linear-gradient(90deg, #08121f, #1d3557, #e76f51, #f4a261, #fefae0)",
    stops: [
      [0.0, 8, 18, 32],
      [0.2, 29, 53, 87],
      [0.48, 224, 92, 92],
      [0.76, 246, 173, 102],
      [1.0, 255, 247, 224],
    ],
    rim: [255, 220, 190],
  },
  semgold: {
    name: "电镜金",
    grad: "linear-gradient(90deg, #09090b, #27272a, #a16207, #facc15, #fef9c3)",
    stops: [
      [0.0, 10, 10, 14],
      [0.22, 42, 38, 36],
      [0.52, 168, 114, 28],
      [0.8, 248, 206, 84],
      [1.0, 255, 252, 228],
    ],
    rim: [255, 244, 196],
  },
  thermal: {
    name: "热成像",
    grad: "linear-gradient(90deg, #070518, #4c1d95, #db2777, #fb923c, #fef08a)",
    stops: [
      [0.0, 8, 6, 24],
      [0.24, 76, 29, 149],
      [0.52, 219, 39, 119],
      [0.78, 251, 146, 60],
      [1.0, 254, 249, 195],
    ],
    rim: [255, 214, 232],
  },
  ivory: {
    name: "水墨象牙",
    grad: "linear-gradient(90deg, #f3efe6, #cfc7b8, #475569, #1e293b, #090d16)",
    stops: [
      [0.0, 242, 238, 228],
      [0.24, 204, 198, 186],
      [0.52, 74, 92, 112],
      [0.78, 28, 40, 58],
      [1.0, 9, 14, 24],
    ],
    rim: [255, 255, 255],
  },
};

function buildLUT(stops) {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];
    for (let j = 0; j < stops.length - 1; j++) {
      if (t >= stops[j][0] && t <= stops[j + 1][0]) {
        s0 = stops[j];
        s1 = stops[j + 1];
        break;
      }
    }
    const span = s1[0] - s0[0] || 1;
    const f = (t - s0[0]) / span;
    lut[i * 3] = Math.round(s0[1] + (s1[1] - s0[1]) * f);
    lut[i * 3 + 1] = Math.round(s0[2] + (s1[2] - s0[2]) * f);
    lut[i * 3 + 2] = Math.round(s0[3] + (s1[3] - s0[3]) * f);
  }
  return lut;
}

const PALETTE_LUTS = Object.fromEntries(
  Object.entries(PALETTES).map(([key, pal]) => [key, buildLUT(pal.stops)])
);

const dishCanvas = document.getElementById("dish-canvas");
const dishCtx = dishCanvas.getContext("2d");
const offCanvas = document.createElement("canvas");
offCanvas.width = GRID_W;
offCanvas.height = GRID_H;
const offCtx = offCanvas.getContext("2d");
const imgData = offCtx.createImageData(GRID_W, GRID_H);

const phaseCanvas = document.getElementById("phase-canvas");
const phaseCtx = phaseCanvas.getContext("2d");
const dispCanvas = document.getElementById("dispersion-canvas");
const dispCtx = dispCanvas.getContext("2d");

const presetBar = document.getElementById("preset-bar");
const paletteBar = document.getElementById("palette-bar");
const pauseBtn = document.getElementById("pause-btn");
const reseedBtn = document.getElementById("reseed-btn");
const clearBtn = document.getElementById("clear-btn");
const snapBtn = document.getElementById("snap-btn");

const teleSteps = document.getElementById("tele-steps");
const teleBiomass = document.getElementById("tele-biomass");
const teleRegime = document.getElementById("tele-regime");
const teleQ2 = document.getElementById("tele-q2");

const noteTitle = document.getElementById("note-title");
const noteBody = document.getElementById("note-body");
const dispBadge = document.getElementById("disp-badge");
const stUstar = document.getElementById("st-ustar");
const stVstar = document.getElementById("st-vstar");
const stTr = document.getElementById("st-tr");
const stDet = document.getElementById("st-det");

const ctrlF = document.getElementById("ctrl-f");
const ctrlK = document.getElementById("ctrl-k");
const ctrlRelief = document.getElementById("ctrl-relief");
const ctrlSpeed = document.getElementById("ctrl-speed");
const ctrlBrush = document.getElementById("ctrl-brush");
const ctrlAtlas = document.getElementById("ctrl-atlas");
const valF = document.getElementById("val-f");
const valK = document.getElementById("val-k");
const valRelief = document.getElementById("val-relief");
const valSpeed = document.getElementById("val-speed");
const valBrush = document.getElementById("val-brush");

const modeSeedBtn = document.getElementById("mode-seed");
const modeEraseBtn = document.getElementById("mode-erase");

const grid = new GrayScottGrid(GRID_W, GRID_H);

const state = {
  presetId: MORPHO_PRESETS[0].id,
  F: MORPHO_PRESETS[0].F,
  k: MORPHO_PRESETS[0].k,
  atlas: MORPHO_PRESETS[0].atlas,
  palette: MORPHO_PRESETS[0].palette,
  relief: 0.85,
  stepsPerFrame: 10,
  brushRadius: 6,
  brushMode: "seed",
  paused: false,
  pointerDown: false,
  pointerButton: 0,
  hoverCell: null,
  seedCounter: 2026,
};

// Precompute static analytic (F, k) bifurcation phase-diagram backdrop once
const phaseBackdrop = document.createElement("canvas");
phaseBackdrop.width = phaseCanvas.width;
phaseBackdrop.height = phaseCanvas.height;

function buildPhaseBackdrop() {
  const ctx = phaseBackdrop.getContext("2d");
  const w = phaseBackdrop.width;
  const h = phaseBackdrop.height;
  const padL = 34;
  const padR = 10;
  const padT = 10;
  const padB = 24;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const { fMin, fMax, kMin, kMax } = PHASE_BOUNDS;

  ctx.fillStyle = "#060a16";
  ctx.fillRect(0, 0, w, h);

  // Sample exact stability classification pixel-by-pixel inside plot area
  const img = ctx.createImageData(pw, ph);
  const d = img.data;
  for (let py = 0; py < ph; py++) {
    const k = kMax - (py / (ph - 1)) * (kMax - kMin);
    for (let px = 0; px < pw; px++) {
      const F = fMin + (px / (pw - 1)) * (fMax - fMin);
      const res = analyzeTuring(F, k);
      let r = 10;
      let g = 16;
      let b = 34;
      if (res.regime === "turing") {
        const boost = Math.min(1, res.maxGrowth * 110);
        r = 16 + Math.round(32 * boost);
        g = 115 + Math.round(115 * boost);
        b = 118 + Math.round(98 * boost);
      } else if (res.regime === "turing-hopf") {
        r = 168;
        g = 72;
        b = 148;
      } else if (res.regime === "hopf") {
        r = 186;
        g = 58;
        b = 90;
      } else if (res.regime === "stable") {
        r = 22;
        g = 46;
        b = 88;
      } else {
        // Subcritical excitable band right above saddle-node fold
        const dist = k - res.kSaddleNode;
        const glow = Math.max(0, 1 - dist / 0.011);
        r = 12 + Math.round(30 * glow);
        g = 18 + Math.round(34 * glow);
        b = 38 + Math.round(62 * glow);
      }
      const idx = (py * pw + px) * 4;
      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, padL, padT);

  // Draw exact analytic saddle-node fold curve k_sn(F) = 0.5*sqrt(F) - F
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  let started = false;
  for (let px = 0; px <= pw; px++) {
    const F = fMin + (px / pw) * (fMax - fMin);
    const kSn = saddleNodeK(F);
    const py = padT + ((kMax - kSn) / (kMax - kMin)) * ph;
    if (py >= padT && py <= padT + ph) {
      if (!started) {
        ctx.moveTo(padL + px, py);
        started = true;
      } else {
        ctx.lineTo(padL + px, py);
      }
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Plot axes and ticks
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, pw, ph);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px Consolas, monospace";
  ctx.textAlign = "center";
  for (const fv of [0.02, 0.04, 0.06, 0.075]) {
    const x = padL + ((fv - fMin) / (fMax - fMin)) * pw;
    ctx.fillText(fv.toFixed(2), x, h - 7);
  }
  ctx.fillStyle = "#cbd5e1";
  ctx.fillText("Feed F →", padL + pw - 26, h - 7);

  ctx.textAlign = "right";
  for (const kv of [0.045, 0.055, 0.065]) {
    const y = padT + ((kMax - kv) / (kMax - kMin)) * ph;
    ctx.fillText(kv.toFixed(3), padL - 4, y + 3);
  }
}

function drawPhaseDiagram() {
  const w = phaseCanvas.width;
  const h = phaseCanvas.height;
  const padL = 34;
  const padR = 10;
  const padT = 10;
  const padB = 24;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const { fMin, fMax, kMin, kMax } = PHASE_BOUNDS;

  phaseCtx.drawImage(phaseBackdrop, 0, 0);

  // Preset anchor pins
  for (const p of MORPHO_PRESETS) {
    if (p.atlas) continue;
    const x = padL + ((p.F - fMin) / (fMax - fMin)) * pw;
    const y = padT + ((kMax - p.k) / (kMax - kMin)) * ph;
    phaseCtx.fillStyle = "rgba(255,255,255,0.45)";
    phaseCtx.beginPath();
    phaseCtx.arc(x, y, 2.5, 0, Math.PI * 2);
    phaseCtx.fill();
  }

  // Active (F, k) crosshair
  if (!state.atlas) {
    const cx = padL + ((state.F - fMin) / (fMax - fMin)) * pw;
    const cy = padT + ((kMax - state.k) / (kMax - kMin)) * ph;
    phaseCtx.strokeStyle = "rgba(255,255,255,0.65)";
    phaseCtx.lineWidth = 1;
    phaseCtx.beginPath();
    phaseCtx.moveTo(padL, cy);
    phaseCtx.lineTo(padL + pw, cy);
    phaseCtx.moveTo(cx, padT);
    phaseCtx.lineTo(cx, padT + ph);
    phaseCtx.stroke();

    phaseCtx.fillStyle = "#38f5e6";
    phaseCtx.beginPath();
    phaseCtx.arc(cx, cy, 4.8, 0, Math.PI * 2);
    phaseCtx.fill();
    phaseCtx.strokeStyle = "#ffffff";
    phaseCtx.lineWidth = 1.6;
    phaseCtx.stroke();
  } else {
    phaseCtx.strokeStyle = "#38f5e6";
    phaseCtx.lineWidth = 2;
    phaseCtx.strokeRect(padL + 2, padT + 2, pw - 4, ph - 4);
    phaseCtx.fillStyle = "rgba(56,245,230,0.9)";
    phaseCtx.font = "bold 11px sans-serif";
    phaseCtx.textAlign = "center";
    phaseCtx.fillText("全相图培养皿已覆盖整个 (F, k) 平面", padL + pw * 0.5, padT + 18);
  }
}

function drawDispersion(analysis) {
  const w = dispCanvas.width;
  const h = dispCanvas.height;
  const padL = 34;
  const padR = 10;
  const padT = 12;
  const padB = 20;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  dispCtx.fillStyle = "#060a16";
  dispCtx.fillRect(0, 0, w, h);

  const yMin = -0.04;
  const yMax = 0.03;
  const yZero = padT + ((yMax - 0) / (yMax - yMin)) * ph;

  // Zero reference line
  dispCtx.strokeStyle = "rgba(255,255,255,0.22)";
  dispCtx.lineWidth = 1;
  dispCtx.setLineDash([3, 3]);
  dispCtx.beginPath();
  dispCtx.moveTo(padL, yZero);
  dispCtx.lineTo(padL + pw, yZero);
  dispCtx.stroke();
  dispCtx.setLineDash([]);

  if (!analysis.exists || analysis.curve.length === 0) {
    dispCtx.fillStyle = "#94a3b8";
    dispCtx.font = "11px sans-serif";
    dispCtx.textAlign = "center";
    dispCtx.fillText("位于鞍结折线之上 (仅存在激发态孤子/自复制解)", padL + pw * 0.5, padT + ph * 0.52);
    return;
  }

  const pts = analysis.curve;
  const qMax = pts[pts.length - 1].q2 || 3.0;

  // Shade positive unstable wavenumber band
  dispCtx.beginPath();
  let hasPos = false;
  for (let i = 0; i < pts.length; i++) {
    const x = padL + (pts[i].q2 / qMax) * pw;
    const clamped = Math.max(0, Math.min(yMax, pts[i].re));
    const y = padT + ((yMax - clamped) / (yMax - yMin)) * ph;
    if (i === 0) dispCtx.moveTo(x, yZero);
    dispCtx.lineTo(x, y);
    if (pts[i].re > 0) hasPos = true;
  }
  dispCtx.lineTo(padL + pw, yZero);
  dispCtx.closePath();
  if (hasPos) {
    dispCtx.fillStyle = analysis.turingUnstable
      ? "rgba(56, 245, 230, 0.24)"
      : "rgba(251, 113, 133, 0.24)";
    dispCtx.fill();
  }

  // Dispersion curve stroke
  dispCtx.strokeStyle = analysis.turingUnstable ? "#38f5e6" : "#fb7185";
  dispCtx.lineWidth = 2;
  dispCtx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const x = padL + (pts[i].q2 / qMax) * pw;
    const clamped = Math.max(yMin, Math.min(yMax, pts[i].re));
    const y = padT + ((yMax - clamped) / (yMax - yMin)) * ph;
    if (i === 0) dispCtx.moveTo(x, y);
    else dispCtx.lineTo(x, y);
  }
  dispCtx.stroke();

  // Peak wavenumber dot
  if (analysis.maxGrowth > 0) {
    const px = padL + (analysis.peakQ2 / qMax) * pw;
    const py = padT + ((yMax - Math.min(yMax, analysis.maxGrowth)) / (yMax - yMin)) * ph;
    dispCtx.fillStyle = "#facc15";
    dispCtx.beginPath();
    dispCtx.arc(px, py, 3.6, 0, Math.PI * 2);
    dispCtx.fill();
  }

  // Labels
  dispCtx.fillStyle = "#94a3b8";
  dispCtx.font = "10px Consolas, monospace";
  dispCtx.textAlign = "right";
  dispCtx.fillText("0.00", padL - 4, yZero + 3);
  dispCtx.fillText("+0.03", padL - 4, padT + 7);
  dispCtx.fillText("-0.04", padL - 4, padT + ph);
  dispCtx.textAlign = "center";
  dispCtx.fillText("波数 q² (0 → 3.0)", padL + pw * 0.5, h - 5);
}

function updateAnalysisUI() {
  const res = analyzeTuring(state.F, state.k);
  teleRegime.textContent = state.atlas ? "全相图全景模式 (28,224 坐标)" : res.regimeLabel;
  teleQ2.textContent = res.exists ? res.peakQ2.toFixed(2) : "Subcritical";
  dispBadge.textContent = res.exists
    ? `max ${res.maxGrowth >= 0 ? "+" : ""}${res.maxGrowth.toFixed(4)}`
    : "Excitable";

  stUstar.textContent = res.exists ? res.uStar.toFixed(3) : "1.000";
  stVstar.textContent = res.exists ? res.vStar.toFixed(3) : "0.000";
  stTr.textContent = res.trJ.toFixed(4);
  stDet.textContent = res.detJ.toFixed(5);

  drawPhaseDiagram();
  drawDispersion(res);
}

/** Real-time 3D normal-mapped bio-luminescent surface shading of concentration field v. */
function renderDish() {
  const { width, height, v } = grid;
  const data = imgData.data;
  const lut = PALETTE_LUTS[state.palette] || PALETTE_LUTS.biolum;
  const rim = (PALETTES[state.palette] || PALETTES.biolum).rim;
  const relief = state.relief;

  // Normalized key light direction (-0.52, -0.58, 0.62) + cool back-rim specular
  const lx = -0.52;
  const ly = -0.58;
  const lz = 0.626;
  const hx = -0.27;
  const hy = -0.3;
  const hz = 0.915;

  const slopeScale = 14.5 * relief;

  for (let y = 0; y < height; y++) {
    const ym = ((y - 1 + height) % height) * width;
    const yc = y * width;
    const yp = ((y + 1) % height) * width;

    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;
      const idx = yc + x;

      const vc = v[idx];
      // Remap physical v in [0, 0.45] smoothly onto [0, 1] palette space
      const normV = Math.min(1, Math.max(0, vc * 2.55));
      const cIdx = Math.round(normV * 255) * 3;
      let r = lut[cIdx];
      let g = lut[cIdx + 1];
      let b = lut[cIdx + 2];

      if (relief > 0.01) {
        const dvdx = (v[yc + xp] - v[yc + xm]) * slopeScale;
        const dvdy = (v[yp + x] - v[ym + x]) * slopeScale;
        const invLen = 1 / Math.sqrt(dvdx * dvdx + dvdy * dvdy + 1.0);
        const nx = -dvdx * invLen;
        const ny = -dvdy * invLen;
        const nz = invLen;

        const diff = Math.max(0, nx * lx + ny * ly + nz * lz);
        const ndh = Math.max(0, nx * hx + ny * hy + nz * hz);
        const spec = Math.pow(ndh, 18) * 0.55 * relief * Math.min(1, normV * 2.2);

        const shade = (1 - relief * 0.48) + relief * (0.58 * diff + 0.14 * nz);
        r = r * shade + rim[0] * spec;
        g = g * shade + rim[1] * spec;
        b = b * shade + rim[2] * spec;
      }

      const p = idx * 4;
      data[p] = r > 255 ? 255 : r < 0 ? 0 : r;
      data[p + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
      data[p + 2] = b > 255 ? 255 : b < 0 ? 0 : b;
      data[p + 3] = 255;
    }
  }

  offCtx.putImageData(imgData, 0, 0);
  dishCtx.imageSmoothingEnabled = true;
  dishCtx.imageSmoothingQuality = "high";
  dishCtx.drawImage(offCanvas, 0, 0, dishCanvas.width, dishCanvas.height);

  // Atlas coordinate overlay when Pearson Full-Phase-Atlas mode is active
  if (state.atlas) {
    const w = dishCanvas.width;
    const h = dishCanvas.height;
    const { fMin, fMax, kMin, kMax } = PHASE_BOUNDS;
    dishCtx.save();
    dishCtx.strokeStyle = "rgba(250, 204, 21, 0.75)";
    dishCtx.lineWidth = 2;
    dishCtx.setLineDash([6, 5]);
    dishCtx.beginPath();
    let started = false;
    for (let px = 0; px <= w; px += 4) {
      const F = fMin + (px / w) * (fMax - fMin);
      const kSn = saddleNodeK(F);
      const py = ((kMax - kSn) / (kMax - kMin)) * h;
      if (py >= 0 && py <= h) {
        if (!started) {
          dishCtx.moveTo(px, py);
          started = true;
        } else {
          dishCtx.lineTo(px, py);
        }
      }
    }
    dishCtx.stroke();
    dishCtx.setLineDash([]);
    dishCtx.fillStyle = "rgba(250, 204, 21, 0.92)";
    dishCtx.font = "bold 12px Consolas, monospace";
    dishCtx.fillText("鞍结分岔边界 k_sn(F) = 0.5√F − F", 16, 26);
    dishCtx.fillStyle = "rgba(226, 232, 240, 0.85)";
    dishCtx.fillText(`F: ${fMin.toFixed(3)} → ${fMax.toFixed(3)}`, w - 165, h - 16);
    dishCtx.restore();
  }

  // Interactive brush preview ring
  if (state.hoverCell) {
    const scaleX = dishCanvas.width / GRID_W;
    const scaleY = dishCanvas.height / GRID_H;
    dishCtx.save();
    dishCtx.strokeStyle = state.brushMode === "seed" ? "rgba(56, 245, 230, 0.85)" : "rgba(251, 113, 133, 0.85)";
    dishCtx.lineWidth = 1.6;
    dishCtx.beginPath();
    dishCtx.arc(
      state.hoverCell.x * scaleX,
      state.hoverCell.y * scaleY,
      state.brushRadius * scaleX,
      0,
      Math.PI * 2
    );
    dishCtx.stroke();
    dishCtx.restore();
  }
}

function applyPreset(presetId) {
  const preset = MORPHO_PRESETS.find((p) => p.id === presetId) || MORPHO_PRESETS[0];
  state.presetId = preset.id;
  state.F = preset.F;
  state.k = preset.k;
  state.atlas = preset.atlas;
  state.palette = preset.palette;

  ctrlF.value = String(state.F);
  ctrlK.value = String(state.k);
  ctrlAtlas.checked = state.atlas;
  valF.textContent = state.F.toFixed(4);
  valK.textContent = state.k.toFixed(4);

  noteTitle.textContent = preset.title;
  noteBody.textContent = preset.note;

  state.seedCounter += 17;
  grid.seedPattern(preset.seedStyle, state.seedCounter);
  // Pre-warm 45 steps so the first frame already blooms visibly!
  for (let i = 0; i < 45; i++) grid.step(state.F, state.k, state.atlas);

  document.querySelectorAll(".preset-card").forEach((el) => {
    el.classList.toggle("active", el.dataset.id === preset.id);
  });
  document.querySelectorAll(".palette-chip").forEach((el) => {
    el.classList.toggle("active", el.dataset.key === state.palette);
  });

  updateAnalysisUI();
  renderDish();
}

function buildUI() {
  for (const p of MORPHO_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-card";
    btn.dataset.id = p.id;
    btn.innerHTML = `<strong>${p.title}</strong><span>${p.subtitle}</span>`;
    btn.addEventListener("click", () => applyPreset(p.id));
    presetBar.appendChild(btn);
  }

  for (const [key, pal] of Object.entries(PALETTES)) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "palette-chip";
    chip.dataset.key = key;
    chip.innerHTML = `<span class="swatch" style="background:${pal.grad}"></span>${pal.name}`;
    chip.addEventListener("click", () => {
      state.palette = key;
      document.querySelectorAll(".palette-chip").forEach((el) => {
        el.classList.toggle("active", el.dataset.key === key);
      });
      renderDish();
    });
    paletteBar.appendChild(chip);
  }
}

function eventToGridCell(ev) {
  const rect = dishCanvas.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * GRID_W;
  const y = ((ev.clientY - rect.top) / rect.height) * GRID_H;
  return { x, y };
}

function paintAt(ev) {
  const { x, y } = eventToGridCell(ev);
  state.hoverCell = { x, y };
  const erase = state.pointerButton === 2 || state.brushMode === "erase";
  if (erase) {
    grid.seedDisk(x, y, state.brushRadius * 1.15, 1.0, 0.0);
  } else {
    grid.seedDisk(x, y, state.brushRadius, 0.48, 0.27);
  }
}

dishCanvas.addEventListener("contextmenu", (ev) => ev.preventDefault());
dishCanvas.addEventListener("pointerdown", (ev) => {
  dishCanvas.setPointerCapture(ev.pointerId);
  state.pointerDown = true;
  state.pointerButton = ev.button;
  paintAt(ev);
});
dishCanvas.addEventListener("pointermove", (ev) => {
  state.hoverCell = eventToGridCell(ev);
  if (state.pointerDown) paintAt(ev);
});
dishCanvas.addEventListener("pointerup", () => {
  state.pointerDown = false;
});
dishCanvas.addEventListener("pointerleave", () => {
  state.pointerDown = false;
  state.hoverCell = null;
});

// Interactive clicking/dragging on the (F, k) bifurcation phase diagram
let phaseDragging = false;
function pickPhase(ev) {
  const rect = phaseCanvas.getBoundingClientRect();
  const scaleX = phaseCanvas.width / rect.width;
  const scaleY = phaseCanvas.height / rect.height;
  const px = (ev.clientX - rect.left) * scaleX;
  const py = (ev.clientY - rect.top) * scaleY;
  const padL = 34;
  const padR = 10;
  const padT = 10;
  const padB = 24;
  const pw = phaseCanvas.width - padL - padR;
  const ph = phaseCanvas.height - padT - padB;
  const u = Math.max(0, Math.min(1, (px - padL) / pw));
  const v = Math.max(0, Math.min(1, (py - padT) / ph));
  const { fMin, fMax, kMin, kMax } = PHASE_BOUNDS;
  state.F = Number((fMin + u * (fMax - fMin)).toFixed(4));
  state.k = Number((kMax - v * (kMax - kMin)).toFixed(4));
  state.atlas = false;
  ctrlAtlas.checked = false;
  ctrlF.value = String(state.F);
  ctrlK.value = String(state.k);
  valF.textContent = state.F.toFixed(4);
  valK.textContent = state.k.toFixed(4);
  updateAnalysisUI();
}

phaseCanvas.addEventListener("pointerdown", (ev) => {
  phaseCanvas.setPointerCapture(ev.pointerId);
  phaseDragging = true;
  pickPhase(ev);
});
phaseCanvas.addEventListener("pointermove", (ev) => {
  if (phaseDragging) pickPhase(ev);
});
phaseCanvas.addEventListener("pointerup", () => {
  phaseDragging = false;
});

ctrlF.addEventListener("input", () => {
  state.F = Number(ctrlF.value);
  state.atlas = false;
  ctrlAtlas.checked = false;
  valF.textContent = state.F.toFixed(4);
  updateAnalysisUI();
});

ctrlK.addEventListener("input", () => {
  state.k = Number(ctrlK.value);
  state.atlas = false;
  ctrlAtlas.checked = false;
  valK.textContent = state.k.toFixed(4);
  updateAnalysisUI();
});

ctrlAtlas.addEventListener("change", () => {
  state.atlas = ctrlAtlas.checked;
  if (state.atlas) {
    grid.seedPattern("atlas", ++state.seedCounter);
  }
  updateAnalysisUI();
});

ctrlRelief.addEventListener("input", () => {
  const pct = Number(ctrlRelief.value);
  state.relief = pct / 100;
  valRelief.textContent = `${pct}%`;
  renderDish();
});

ctrlSpeed.addEventListener("input", () => {
  state.stepsPerFrame = Number(ctrlSpeed.value);
  valSpeed.textContent = String(state.stepsPerFrame);
});

ctrlBrush.addEventListener("input", () => {
  state.brushRadius = Number(ctrlBrush.value);
  valBrush.textContent = `${state.brushRadius} px`;
});

modeSeedBtn.addEventListener("click", () => {
  state.brushMode = "seed";
  modeSeedBtn.classList.add("active");
  modeEraseBtn.classList.remove("active");
});

modeEraseBtn.addEventListener("click", () => {
  state.brushMode = "erase";
  modeEraseBtn.classList.add("active");
  modeSeedBtn.classList.remove("active");
});

pauseBtn.addEventListener("click", () => {
  state.paused = !state.paused;
  pauseBtn.textContent = state.paused ? "▶ 继续" : "⏸ 暂停";
});

reseedBtn.addEventListener("click", () => {
  const p = MORPHO_PRESETS.find((item) => item.id === state.presetId) || MORPHO_PRESETS[0];
  state.seedCounter += 29;
  grid.seedPattern(state.atlas ? "atlas" : p.seedStyle, state.seedCounter);
  for (let i = 0; i < 30; i++) grid.step(state.F, state.k, state.atlas);
  renderDish();
});

clearBtn.addEventListener("click", () => {
  grid.resetUniform();
  renderDish();
});

snapBtn.addEventListener("click", () => {
  const link = document.createElement("a");
  link.download = `morpho-bloom-${state.presetId}-t${grid.steps}.png`;
  link.href = dishCanvas.toDataURL("image/png");
  link.click();
});

let frameCounter = 0;
function tick() {
  if (!state.paused) {
    for (let s = 0; s < state.stepsPerFrame; s++) {
      grid.step(state.F, state.k, state.atlas);
    }
  }
  renderDish();

  frameCounter += 1;
  if (frameCounter % 6 === 0) {
    const st = grid.stats();
    teleSteps.textContent = String(st.steps);
    teleBiomass.textContent = `${(st.meanV * 100).toFixed(1)}%`;
  }
  requestAnimationFrame(tick);
}

buildPhaseBackdrop();
buildUI();
applyPreset(MORPHO_PRESETS[0].id);
requestAnimationFrame(tick);
