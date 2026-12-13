import assert from "node:assert/strict";
import test from "node:test";

import {
  GrayScottGrid,
  MORPHO_PRESETS,
  analyzeTuring,
  saddleNodeK,
} from "../docs/js/rd-engine.js";

test("uniform equilibrium (u=1, v=0) is exact fixed point to < 1e-15", () => {
  const g = new GrayScottGrid(16, 16);
  for (let i = 0; i < 30; i++) g.step(0.058, 0.062);
  for (let i = 0; i < g.size; i++) {
    assert.ok(Math.abs(g.u[i] - 1.0) < 1e-15);
    assert.ok(Math.abs(g.v[i]) < 1e-15);
  }
});

test("9-point periodic Laplacian sums to 0.0 identically (< 1e-12)", () => {
  const g = new GrayScottGrid(24, 20);
  const field = new Float64Array(g.size);
  for (let i = 0; i < g.size; i++) {
    field[i] = 0.3 + 0.5 * Math.sin(0.4 * (i % 24)) * Math.cos(0.3 * Math.floor(i / 24));
  }
  const lap = g.computeLaplacian(field);
  let total = 0;
  for (let i = 0; i < lap.length; i++) total += lap[i];
  assert.ok(Math.abs(total) < 1e-12, `Laplacian sum ${total} not zero`);
});

test("analytic Turing dispersion identifies diffusion-driven instability at (0.058, 0.062)", () => {
  const res = analyzeTuring(0.058, 0.062);
  assert.equal(res.exists, true);
  assert.ok(res.trJ < 0 && res.detJ > 0);
  assert.equal(res.turingUnstable, true);
  assert.ok(res.maxGrowth > 0 && res.peakQ2 > 0);

  const mit = analyzeTuring(0.0367, 0.0649);
  assert.equal(mit.exists, false);
  assert.ok(0.0649 > saddleNodeK(0.0367));
});

test("all morpho presets evolve cleanly within [0, 1] including Pearson atlas mode", () => {
  for (const preset of MORPHO_PRESETS) {
    const g = new GrayScottGrid(32, 32);
    g.seedPattern(preset.seedStyle, 2026);
    for (let s = 0; s < 25; s++) g.step(preset.F, preset.k, preset.atlas);
    const st = g.stats();
    assert.ok(st.minU >= 0 && st.minU <= 1, `${preset.id} minU out of range: ${st.minU}`);
    assert.ok(st.maxV > 0.05 && st.maxV <= 1, `${preset.id} maxV unexpected: ${st.maxV}`);
  }
});
