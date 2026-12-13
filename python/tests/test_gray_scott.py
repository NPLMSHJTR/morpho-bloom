"""Analytic PDE conservation, equilibrium, and Turing instability proofs for morpho-bloom."""

from __future__ import annotations

import math
import unittest

from morpho_bloom.gray_scott import GrayScottGrid, analyze_turing, saddle_node_k


class GrayScottMathProofs(unittest.TestCase):
    def test_trivial_equilibrium_is_exact_fixed_point(self) -> None:
        """Uniform state (u=1, v=0) must remain an exact fixed point to < 1e-15."""
        grid = GrayScottGrid(16, 16)
        for _ in range(30):
            grid.step(0.058, 0.062)
        self.assertLess(max(abs(val - 1.0) for val in grid.u), 1e-15)
        self.assertLess(max(abs(val) for val in grid.v), 1e-15)

    def test_periodic_9point_laplacian_conserves_total_mass(self) -> None:
        """Sum of discrete 9-point Laplacian over periodic torus T^2 equals 0 identically."""
        grid = GrayScottGrid(24, 20)
        field = [
            0.3 + 0.5 * math.sin(0.4 * (i % 24)) * math.cos(0.3 * (i // 24)) + 0.1 * ((i * 7) % 11)
            for i in range(grid.size)
        ]
        lap = grid.compute_laplacian(field)
        self.assertLess(abs(sum(lap)), 1e-12)

    def test_turing_diffusion_driven_instability_criterion(self) -> None:
        """Verify classic Turing instability at (F=0.058, k=0.062): stable ODE, unstable PDE."""
        res = analyze_turing(0.058, 0.062)
        self.assertTrue(res.exists)
        self.assertLess(res.tr_j, 0.0)
        self.assertGreater(res.det_j, 0.0)
        self.assertTrue(res.turing_unstable)
        self.assertGreater(res.max_growth, 0.0)
        self.assertGreater(res.peak_q2, 0.0)

        # Verify equilibrium equations hold analytically: u* v*^2 = F(1 - u*) = (F + k) v*
        lhs = res.u_star * (res.v_star ** 2)
        self.assertAlmostEqual(lhs, 0.058 * (1.0 - res.u_star), places=14)
        self.assertAlmostEqual(lhs, (0.058 + 0.062) * res.v_star, places=14)

    def test_subcritical_mitosis_lies_beyond_saddle_node_fold(self) -> None:
        """Mitosis (F=0.0367, k=0.0649) lies above k_sn(F), where only (1, 0) is homogeneous."""
        F, k = 0.0367, 0.0649
        self.assertGreater(k, saddle_node_k(F))
        res = analyze_turing(F, k)
        self.assertFalse(res.exists)
        self.assertEqual(res.regime, "subcritical")

    def test_seeded_coral_evolution_remains_bounded_and_nontrivial(self) -> None:
        """Seeded chemical colony stays strictly in [0, 1] and sustains active v-biomass."""
        grid = GrayScottGrid(28, 28)
        grid.seed_rect(11, 11, 6, 6, 0.5, 0.25)
        for _ in range(60):
            grid.step(0.058, 0.062)
        self.assertTrue(all(0.0 <= val <= 1.0 for val in grid.u))
        self.assertTrue(all(0.0 <= val <= 1.0 for val in grid.v))
        self.assertGreater(max(grid.v), 0.15)
        self.assertLess(min(grid.u), 0.75)


if __name__ == "__main__":
    unittest.main()
