/**
 * morpho-bloom — Gray–Scott Turing Reaction–Diffusion PDE Engine
 *
 * Solves the 2D coupled nonlinear reaction–diffusion system on a periodic torus T^2:
 *   du/dt = Du * laplacian(u) - u * v^2 + F * (1 - u)
 *   dv/dt = Dv * laplacian(v) + u * v^2 - (F + k) * v
 *
 * Uses a 9-point isotropic Laplacian stencil (weights: 0.20 orthogonal, 0.05 diagonal, -1.0 center)
 * in IEEE-754 Float64 for exact cross-language JS <-> Python verification and zero axis artifacts.
 * Zero runtime dependencies. Runs identically in browser ES Modules and Node.js tests.
 */

export const DEFAULT_DU = 0.16;
export const DEFAULT_DV = 0.08;
export const DEFAULT_DT = 1.0;

/** Phase-space map bounds used in both Parameter-Atlas Petri mode and the sidebar (F, k) chart. */
export const PHASE_BOUNDS = Object.freeze({
  fMin: 0.012,
  fMax: 0.078,
  kMin: 0.044,
  kMax: 0.069,
});

/**
 * Exact analytic saddle-node fold boundary k_sn(F) = 0.5 * sqrt(F) - F.
 * For k < k_sn(F), two nontrivial homogeneous equilibria (u_±, v_±) exist.
 */
export function saddleNodeK(F) {
  return 0.5 * Math.sqrt(Math.max(0, F)) - F;
}

/**
 * Analytic linear stability & Turing diffusion-driven dispersion analysis at (F, k, Du, Dv).
 * Returns steady state (u*, v*), Jacobian invariants tr(J), det(J), peak wavenumber q^2_peak,
 * max dispersion growth rate Re(lambda(q^2)), regime classification, and sampled dispersion curve.
 */
export function analyzeTuring(F, k, Du = DEFAULT_DU, Dv = DEFAULT_DV) {
  const fk = F + k;
  const disc = F * F - 4 * F * fk * fk;
  const kSn = saddleNodeK(F);

  if (disc <= 0 || fk <= 0) {
    return {
      exists: false,
      regime: "subcritical",
      regimeLabel: "亚临界自复制/激发区 (Subcritical Excitable)",
      uStar: 1.0,
      vStar: 0.0,
      trJ: -F - fk,
      detJ: F * fk,
      turingUnstable: false,
      hopfUnstable: false,
      maxGrowth: 0.0,
      peakQ2: 0.0,
      kSaddleNode: kSn,
      curve: [],
    };
  }

  // Upper branch (u+, v+) of nontrivial homogeneous equilibrium
  const vStar = (F + Math.sqrt(disc)) / (2 * fk);
  const uStar = fk / vStar;

  // Jacobian of reaction kinetics at (u*, v*) using u* v* = F + k
  const j11 = -(vStar * vStar + F);
  const j12 = -2 * fk;
  const j21 = vStar * vStar;
  const j22 = fk;

  const trJ = j11 + j22;
  const detJ = j11 * j22 - j12 * j21;
  const b = Du * j22 + Dv * j11;

  // Sample dispersion relation Re(lambda(q^2)) over q^2 in [0, 3.0]
  const samples = 150;
  const q2Max = 3.0;
  const curve = new Array(samples + 1);
  let maxGrowth = -Infinity;
  let peakQ2 = 0.0;

  for (let i = 0; i <= samples; i++) {
    const q2 = (i / samples) * q2Max;
    const trQ = trJ - (Du + Dv) * q2;
    const detQ = Du * Dv * q2 * q2 - b * q2 + detJ;
    const delta = trQ * trQ - 4 * detQ;
    const re = delta >= 0 ? 0.5 * (trQ + Math.sqrt(delta)) : 0.5 * trQ;
    curve[i] = { q2, re };
    if (re > maxGrowth) {
      maxGrowth = re;
      peakQ2 = q2;
    }
  }

  const hopfUnstable = trJ > 0;
  const turingUnstable = trJ < 0 && detJ > 0 && maxGrowth > 0 && peakQ2 > 0;

  let regime = "stable";
  let regimeLabel = "均匀稳态区 (Homogeneous Stable)";
  if (turingUnstable) {
    regime = "turing";
    regimeLabel = "经典图灵失稳区 (Turing Instability)";
  } else if (hopfUnstable && peakQ2 > 0) {
    regime = "turing-hopf";
    regimeLabel = "图灵–霍普夫耦合区 (Turing–Hopf)";
  } else if (hopfUnstable) {
    regime = "hopf";
    regimeLabel = "霍普夫振荡波区 (Hopf Oscillatory)";
  }

  return {
    exists: true,
    regime,
    regimeLabel,
    uStar,
    vStar,
    trJ,
    detJ,
    turingUnstable,
    hopfUnstable,
    maxGrowth,
    peakQ2,
    kSaddleNode: kSn,
    curve,
  };
}

/** Deterministic PRNG (Mulberry32) so initial Petri dishes are reproducible across JS & Python. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 2D Periodic Gray–Scott Reaction–Diffusion Grid in Float64 precision. */
export class GrayScottGrid {
  constructor(width, height, { Du = DEFAULT_DU, Dv = DEFAULT_DV, dt = DEFAULT_DT } = {}) {
    this.width = width;
    this.height = height;
    this.size = width * height;
    this.Du = Du;
    this.Dv = Dv;
    this.dt = dt;
    this.u = new Float64Array(this.size);
    this.v = new Float64Array(this.size);
    this.uNext = new Float64Array(this.size);
    this.vNext = new Float64Array(this.size);
    this.steps = 0;
    this.resetUniform();
  }

  /** Reset to exact trivial homogeneous equilibrium (u = 1, v = 0). */
  resetUniform() {
    this.u.fill(1.0);
    this.v.fill(0.0);
    this.steps = 0;
  }

  /** Seed a circular disk of activator chemical v with smooth radial blend. */
  seedDisk(cx, cy, radius, uVal = 0.5, vVal = 0.25) {
    const { width, height, u, v } = this;
    const r2 = radius * radius;
    const x0 = Math.floor(cx - radius);
    const x1 = Math.ceil(cx + radius);
    const y0 = Math.floor(cy - radius);
    const y1 = Math.ceil(cy + radius);
    for (let y = y0; y <= y1; y++) {
      const wy = ((y % height) + height) % height;
      const dy = y - cy;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy <= r2) {
          const wx = ((x % width) + width) % width;
          const idx = wy * width + wx;
          u[idx] = uVal;
          v[idx] = vVal;
        }
      }
    }
  }

  /** Seed an integer square block (exact deterministic reference seeding for parity tests). */
  seedRect(x0, y0, w, h, uVal = 0.5, vVal = 0.25) {
    const { width, height, u, v } = this;
    for (let dy = 0; dy < h; dy++) {
      const y = ((y0 + dy) % height + height) % height;
      for (let dx = 0; dx < w; dx++) {
        const x = ((x0 + dx) % width + width) % width;
        const idx = y * width + x;
        u[idx] = uVal;
        v[idx] = vVal;
      }
    }
  }

  /** Seed an organic multi-colony Petri dish pattern according to a preset's seed style. */
  seedPattern(style = "colonies", seed = 2026) {
    this.resetUniform();
    const rand = mulberry32(seed);
    const { width, height } = this;
    const cx = width * 0.5;
    const cy = height * 0.5;

    if (style === "ring") {
      const count = 12;
      const ringR = Math.min(width, height) * 0.24;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        this.seedDisk(cx + Math.cos(a) * ringR, cy + Math.sin(a) * ringR, 4.2, 0.5, 0.26);
      }
      this.seedDisk(cx, cy, 5.5, 0.48, 0.27);
    } else if (style === "atlas") {
      // Uniform grid of germination nuclei spanning the entire (F, k) phase atlas
      const cols = 10;
      const rows = 8;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const px = ((c + 0.5) / cols) * width;
          const py = ((r + 0.5) / rows) * height;
          this.seedDisk(px, py, 3.6, 0.5, 0.27);
        }
      }
    } else if (style === "center") {
      this.seedDisk(cx, cy, 7.5, 0.48, 0.27);
      this.seedDisk(cx - 11, cy + 5, 4.0, 0.5, 0.25);
      this.seedDisk(cx + 10, cy - 6, 4.0, 0.5, 0.25);
    } else {
      // Multi-colony organic scatter
      this.seedDisk(cx, cy, 6.0, 0.5, 0.26);
      for (let i = 0; i < 16; i++) {
        const px = width * (0.14 + 0.72 * rand());
        const py = height * (0.14 + 0.72 * rand());
        const rad = 3.0 + rand() * 3.5;
        this.seedDisk(px, py, rad, 0.5, 0.25 + rand() * 0.04);
      }
    }
  }

  /** Compute exact 9-point isotropic discrete Laplacian of a field on the periodic torus. */
  computeLaplacian(field) {
    const { width, height, size } = this;
    const out = new Float64Array(size);
    for (let y = 0; y < height; y++) {
      const ym = ((y - 1 + height) % height) * width;
      const yc = y * width;
      const yp = ((y + 1) % height) * width;
      for (let x = 0; x < width; x++) {
        const xm = (x - 1 + width) % width;
        const xp = (x + 1) % width;
        const idx = yc + x;
        out[idx] =
          0.05 * (field[ym + xm] + field[ym + xp] + field[yp + xm] + field[yp + xp]) +
          0.2 * (field[ym + x] + field[yp + x] + field[yc + xm] + field[yc + xp]) -
          field[idx];
      }
    }
    return out;
  }

  /**
   * Advance the Gray–Scott PDE by 1 explicit Euler step.
   * When atlasMode === true, (F, k) varies smoothly across (x, y) over PHASE_BOUNDS.
   */
  step(F, k, atlasMode = false) {
    const { width, height, Du, Dv, dt, u, v, uNext, vNext } = this;
    const { fMin, fMax, kMin, kMax } = PHASE_BOUNDS;
    const invW = width > 1 ? 1 / (width - 1) : 0;
    const invH = height > 1 ? 1 / (height - 1) : 0;

    for (let y = 0; y < height; y++) {
      const ym = ((y - 1 + height) % height) * width;
      const yc = y * width;
      const yp = ((y + 1) % height) * width;
      const ky = atlasMode ? kMax - y * invH * (kMax - kMin) : k;

      for (let x = 0; x < width; x++) {
        const xm = (x - 1 + width) % width;
        const xp = (x + 1) % width;
        const idx = yc + x;

        const uc = u[idx];
        const vc = v[idx];

        const lapU =
          0.05 * (u[ym + xm] + u[ym + xp] + u[yp + xm] + u[yp + xp]) +
          0.2 * (u[ym + x] + u[yp + x] + u[yc + xm] + u[yc + xp]) -
          uc;
        const lapV =
          0.05 * (v[ym + xm] + v[ym + xp] + v[yp + xm] + v[yp + xp]) +
          0.2 * (v[ym + x] + v[yp + x] + v[yc + xm] + v[yc + xp]) -
          vc;

        const fx = atlasMode ? fMin + x * invW * (fMax - fMin) : F;
        const uvv = uc * vc * vc;

        let un = uc + (Du * lapU - uvv + fx * (1.0 - uc)) * dt;
        let vn = vc + (Dv * lapV + uvv - (fx + ky) * vc) * dt;

        if (un < 0.0) un = 0.0;
        else if (un > 1.0) un = 1.0;
        if (vn < 0.0) vn = 0.0;
        else if (vn > 1.0) vn = 1.0;

        uNext[idx] = un;
        vNext[idx] = vn;
      }
    }

    // Swap double buffers
    this.u = uNext;
    this.v = vNext;
    this.uNext = u;
    this.vNext = v;
    this.steps += 1;
  }

  /** Summary field telemetry for live HUD and verification assertions. */
  stats() {
    const { u, v, size } = this;
    let sumU = 0;
    let sumV = 0;
    let maxV = 0;
    let minU = 1;
    for (let i = 0; i < size; i++) {
      const ui = u[i];
      const vi = v[i];
      sumU += ui;
      sumV += vi;
      if (vi > maxV) maxV = vi;
      if (ui < minU) minU = ui;
    }
    return {
      meanU: sumU / size,
      meanV: sumV / size,
      maxV,
      minU,
      steps: this.steps,
    };
  }
}

export const MORPHO_PRESETS = [
  {
    id: "turing-coral",
    title: "🪸 深海图灵珊瑚",
    subtitle: "经典图灵线性失稳区 (tr J < 0, max Re λ(q²) > 0)",
    F: 0.058,
    k: 0.062,
    atlas: false,
    seedStyle: "center",
    palette: "biolum",
    note: "严格处于图灵扩散失稳舌内部：均匀稳态本身稳定，但扩散率差 D_u = 2 D_v 放大有限波数 q² ≈ 0.32，自发长出分支珊瑚骨架。",
  },
  {
    id: "coral-bloom",
    title: "🌊 珊瑚礁芽生",
    subtitle: "图灵–霍普夫临界边缘的枝状生物形态发生",
    F: 0.0545,
    k: 0.062,
    atlas: false,
    seedStyle: "ring",
    palette: "coral",
    note: "处于图灵–霍普夫余维二临界点附近，从环形菌落边缘不断分叉增殖出细密的生物珊瑚礁纹理。",
  },
  {
    id: "mitosis",
    title: "🧬 细胞有丝分裂",
    subtitle: "亚临界孤立斑点不断拉长、缢缩并一分为二",
    F: 0.0367,
    k: 0.0649,
    atlas: false,
    seedStyle: "center",
    palette: "semgold",
    note: "生命形态发生的经典奇迹：单个化学液滴在消耗底物 u 后被拉长并从中间分裂成两个子斑点，如同原核细胞分裂。",
  },
  {
    id: "labyrinth",
    title: "🦓 图灵斑马迷宫",
    subtitle: "高对称性蠕虫条纹自组织成连续指纹迷宫",
    F: 0.029,
    k: 0.057,
    atlas: false,
    seedStyle: "colonies",
    palette: "ivory",
    note: "酷似热带神仙鱼与斑马皮毛的条纹自组织——任意涂抹几滴催化剂 v，几秒内即可铺满无缝衔接的连续拓扑迷宫。",
  },
  {
    id: "solitons",
    title: "✨ 脉动孤子水母",
    subtitle: "呼吸振荡的化学孤波团簇与波阵面",
    F: 0.025,
    k: 0.06,
    atlas: false,
    seedStyle: "colonies",
    palette: "thermal",
    note: "位于激发边界附近的孤立化学斑块持续发生周期性膨胀与收缩脉动，呈现宛若深海发光水母群落般的动态生命感。",
  },
  {
    id: "pearson-atlas",
    title: "🗺️ Pearson 全相图培养皿",
    subtitle: "横轴 F ∈ [0.012, 0.078] × 纵轴 k ∈ [0.044, 0.069] 全景演化",
    F: 0.045,
    k: 0.06,
    atlas: true,
    seedStyle: "atlas",
    palette: "biolum",
    note: "在一张画布上同时运行全部 28,224 个不同 (F, k) 坐标！一次看清混沌波、迷宫、珊瑚、细胞分裂与灭绝边界的完整分岔地貌。",
  },
];
