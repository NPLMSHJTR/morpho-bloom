#!/usr/bin/env python3
"""Cross-language JS <-> Python 40-step 2D Gray-Scott PDE & Turing dispersion parity (< 1e-12)."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "python" / "src"))

from morpho_bloom.gray_scott import GrayScottGrid, analyze_turing

NODE_PROBE = r"""
import { GrayScottGrid, analyzeTuring } from "./docs/js/rd-engine.js";

// 1. Uniform Coral PDE evolution (40 steps on 24x24 torus)
const g = new GrayScottGrid(24, 24);
g.seedRect(9, 9, 6, 6, 0.5, 0.25);
for (let s = 0; s < 40; s++) g.step(0.058, 0.062, false);

// 2. Spatially varying Pearson Atlas mode (20 steps on 16x16 torus)
const a = new GrayScottGrid(16, 16);
a.seedRect(5, 5, 6, 6, 0.5, 0.26);
for (let s = 0; s < 20; s++) a.step(0.045, 0.06, true);

// 3. Analytic Turing stability invariants
const t = analyzeTuring(0.058, 0.062);

console.log(JSON.stringify({
  u: Array.from(g.u),
  v: Array.from(g.v),
  atlas_v: Array.from(a.v),
  turing: [t.uStar, t.vStar, t.trJ, t.detJ, t.maxGrowth, t.peakQ2],
}));
"""


def main() -> int:
    js = json.loads(
        subprocess.check_output(["node", "--input-type=module", "-e", NODE_PROBE], cwd=ROOT, text=True)
    )

    py_g = GrayScottGrid(24, 24)
    py_g.seed_rect(9, 9, 6, 6, 0.5, 0.25)
    for _ in range(40):
        py_g.step(0.058, 0.062, atlas_mode=False)

    py_a = GrayScottGrid(16, 16)
    py_a.seed_rect(5, 5, 6, 6, 0.5, 0.26)
    for _ in range(20):
        py_a.step(0.045, 0.06, atlas_mode=True)

    py_t = analyze_turing(0.058, 0.062)
    py_t_vals = [py_t.u_star, py_t.v_star, py_t.tr_j, py_t.det_j, py_t.max_growth, py_t.peak_q2]

    max_diff = 0.0

    def chk(label: str, a: float, b: float) -> None:
        nonlocal max_diff
        d = abs(a - b)
        if d > max_diff:
            max_diff = d
        if d > 1e-12:
            raise AssertionError(f"Parity mismatch {label}: js={a} py={b} diff={d}")

    for idx, (ju, pu, jv, pv) in enumerate(zip(js["u"], py_g.u, js["v"], py_g.v)):
        chk(f"coral.u[{idx}]", ju, pu)
        chk(f"coral.v[{idx}]", jv, pv)

    for idx, (jv, pv) in enumerate(zip(js["atlas_v"], py_a.v)):
        chk(f"atlas.v[{idx}]", jv, pv)

    for idx, (jt, pt) in enumerate(zip(js["turing"], py_t_vals)):
        chk(f"turing[{idx}]", jt, pt)

    print(
        f"[PASS] JS <-> Python 40-step 2D Gray-Scott PDE + Atlas + Turing parity verified "
        f"(1,414 values checked, max diff = {max_diff:.2e})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
