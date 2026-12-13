"""Independent pure-stdlib Python reference implementation of the Gray-Scott 2D PDE."""

from __future__ import annotations

import math
from dataclasses import dataclass

DEFAULT_DU = 0.16
DEFAULT_DV = 0.08
DEFAULT_DT = 1.0

PHASE_BOUNDS = {
    "f_min": 0.012,
    "f_max": 0.078,
    "k_min": 0.044,
    "k_max": 0.069,
}


def saddle_node_k(F: float) -> float:
    return 0.5 * math.sqrt(max(0.0, F)) - F


@dataclass(frozen=True)
class TuringAnalysis:
    exists: bool
    regime: str
    u_star: float
    v_star: float
    tr_j: float
    det_j: float
    turing_unstable: bool
    hopf_unstable: bool
    max_growth: float
    peak_q2: float
    k_saddle_node: float


def analyze_turing(
    F: float,
    k: float,
    Du: float = DEFAULT_DU,
    Dv: float = DEFAULT_DV,
) -> TuringAnalysis:
    """Analytic linear stability and diffusion-driven dispersion analysis."""
    fk = F + k
    disc = F * F - 4.0 * F * fk * fk
    k_sn = saddle_node_k(F)

    if disc <= 0.0 or fk <= 0.0:
        return TuringAnalysis(
            exists=False,
            regime="subcritical",
            u_star=1.0,
            v_star=0.0,
            tr_j=-F - fk,
            det_j=F * fk,
            turing_unstable=False,
            hopf_unstable=False,
            max_growth=0.0,
            peak_q2=0.0,
            k_saddle_node=k_sn,
        )

    v_star = (F + math.sqrt(disc)) / (2.0 * fk)
    u_star = fk / v_star

    j11 = -(v_star * v_star + F)
    j12 = -2.0 * fk
    j21 = v_star * v_star
    j22 = fk

    tr_j = j11 + j22
    det_j = j11 * j22 - j12 * j21
    b = Du * j22 + Dv * j11

    samples = 150
    q2_max = 3.0
    max_growth = -math.inf
    peak_q2 = 0.0

    for i in range(samples + 1):
        q2 = (i / samples) * q2_max
        tr_q = tr_j - (Du + Dv) * q2
        det_q = Du * Dv * q2 * q2 - b * q2 + det_j
        delta = tr_q * tr_q - 4.0 * det_q
        re = 0.5 * (tr_q + math.sqrt(delta)) if delta >= 0.0 else 0.5 * tr_q
        if re > max_growth:
            max_growth = re
            peak_q2 = q2

    hopf_unstable = tr_j > 0.0
    turing_unstable = tr_j < 0.0 and det_j > 0.0 and max_growth > 0.0 and peak_q2 > 0.0

    if turing_unstable:
        regime = "turing"
    elif hopf_unstable and peak_q2 > 0.0:
        regime = "turing-hopf"
    elif hopf_unstable:
        regime = "hopf"
    else:
        regime = "stable"

    return TuringAnalysis(
        exists=True,
        regime=regime,
        u_star=u_star,
        v_star=v_star,
        tr_j=tr_j,
        det_j=det_j,
        turing_unstable=turing_unstable,
        hopf_unstable=hopf_unstable,
        max_growth=max_growth,
        peak_q2=peak_q2,
        k_saddle_node=k_sn,
    )


class GrayScottGrid:
    """Periodic 2D Gray-Scott solver using the exact 9-point isotropic Laplacian."""

    def __init__(
        self,
        width: int,
        height: int,
        Du: float = DEFAULT_DU,
        Dv: float = DEFAULT_DV,
        dt: float = DEFAULT_DT,
    ) -> None:
        self.width = width
        self.height = height
        self.size = width * height
        self.Du = Du
        self.Dv = Dv
        self.dt = dt
        self.u = [1.0] * self.size
        self.v = [0.0] * self.size
        self.steps = 0

    def seed_rect(
        self,
        x0: int,
        y0: int,
        w: int,
        h: int,
        u_val: float = 0.5,
        v_val: float = 0.25,
    ) -> None:
        for dy in range(h):
            y = (y0 + dy) % self.height
            row = y * self.width
            for dx in range(w):
                x = (x0 + dx) % self.width
                self.u[row + x] = u_val
                self.v[row + x] = v_val

    def compute_laplacian(self, field: list[float]) -> list[float]:
        w, h = self.width, self.height
        out = [0.0] * self.size
        for y in range(h):
            ym = ((y - 1) % h) * w
            yc = y * w
            yp = ((y + 1) % h) * w
            for x in range(w):
                xm = (x - 1) % w
                xp = (x + 1) % w
                idx = yc + x
                out[idx] = (
                    0.05 * (field[ym + xm] + field[ym + xp] + field[yp + xm] + field[yp + xp])
                    + 0.2 * (field[ym + x] + field[yp + x] + field[yc + xm] + field[yc + xp])
                    - field[idx]
                )
        return out

    def step(self, F: float, k: float, atlas_mode: bool = False) -> None:
        w, h = self.width, self.height
        u, v = self.u, self.v
        u_next = [0.0] * self.size
        v_next = [0.0] * self.size
        Du, Dv, dt = self.Du, self.Dv, self.dt

        f_min, f_max = PHASE_BOUNDS["f_min"], PHASE_BOUNDS["f_max"]
        k_min, k_max = PHASE_BOUNDS["k_min"], PHASE_BOUNDS["k_max"]
        inv_w = 1.0 / (w - 1) if w > 1 else 0.0
        inv_h = 1.0 / (h - 1) if h > 1 else 0.0

        for y in range(h):
            ym = ((y - 1) % h) * w
            yc = y * w
            yp = ((y + 1) % h) * w
            ky = k_max - y * inv_h * (k_max - k_min) if atlas_mode else k

            for x in range(w):
                xm = (x - 1) % w
                xp = (x + 1) % w
                idx = yc + x

                uc = u[idx]
                vc = v[idx]

                lap_u = (
                    0.05 * (u[ym + xm] + u[ym + xp] + u[yp + xm] + u[yp + xp])
                    + 0.2 * (u[ym + x] + u[yp + x] + u[yc + xm] + u[yc + xp])
                    - uc
                )
                lap_v = (
                    0.05 * (v[ym + xm] + v[ym + xp] + v[yp + xm] + v[yp + xp])
                    + 0.2 * (v[ym + x] + v[yp + x] + v[yc + xm] + v[yc + xp])
                    - vc
                )

                fx = f_min + x * inv_w * (f_max - f_min) if atlas_mode else F
                uvv = uc * vc * vc

                un = uc + (Du * lap_u - uvv + fx * (1.0 - uc)) * dt
                vn = vc + (Dv * lap_v + uvv - (fx + ky) * vc) * dt

                if un < 0.0:
                    un = 0.0
                elif un > 1.0:
                    un = 1.0
                if vn < 0.0:
                    vn = 0.0
                elif vn > 1.0:
                    vn = 1.0

                u_next[idx] = un
                v_next[idx] = vn

        self.u = u_next
        self.v = v_next
        self.steps += 1
