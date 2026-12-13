# morpho-bloom

**Real-Time Gray–Scott Turing Reaction–Diffusion PDE Engine, 3D Normal-Mapped Bio-Luminescent Sculpting, Interactive Chemical Brush & Live $(F, k)$ Bifurcation Phase Observatory.**

[![CI](https://github.com/NPLMSHJTR/morpho-bloom/actions/workflows/ci.yml/badge.svg)](https://github.com/NPLMSHJTR/morpho-bloom/actions/workflows/ci.yml)
[![Pages](https://github.com/NPLMSHJTR/morpho-bloom/actions/workflows/pages.yml/badge.svg)](https://nplmshjtr.github.io/morpho-bloom/)

**Live Interactive Lab:** https://nplmshjtr.github.io/morpho-bloom/

## Mathematical Foundation

`morpho-bloom` solves the coupled nonlinear 2D Gray–Scott morphogenesis PDE on a periodic torus $\mathbb{T}^2$ using a **9-point isotropic Laplacian stencil** in IEEE-754 `Float64`:

$$\frac{\partial u}{\partial t} = D_u \nabla^2 u - u v^2 + F(1 - u), \qquad \frac{\partial v}{\partial t} = D_v \nabla^2 v + u v^2 - (F + k) v$$

- **Exact Saddle-Node Fold Boundary**: $k_{\text{sn}}(F) = \frac{1}{2}\sqrt{F} - F$, separating the monostable/subcritical excitable regime from the bistable homogeneous equilibria $(u_\pm, v_\pm)$.
- **Live Turing Dispersion Analyzer**: Computes $\operatorname{tr}(J)$, $\det(J)$, and $\operatorname{Re}\,\lambda(q^2)$ across wavenumbers $q^2 \in [0, 3]$ in real time, highlighting the exact diffusion-driven instability band ($\operatorname{tr}(J) < 0,\; \det(J) > 0,\; \max_{q^2 > 0}\operatorname{Re}\,\lambda(q^2) > 0$).
- **Pearson Full Phase-Atlas Mode**: Evolves all $28{,}224$ spatially mapped $(F, k)$ coordinates simultaneously across a single Petri dish.
- **3D Normal-Mapped Surface Relief**: Computes live surface gradients $\nabla v$ to illuminate Turing patterns with directional key + rim specular bio-luminescent shading across 5 scientific palettes, with 1-click PNG export.

## Verification & Zero-Dependency Architecture

- **Zero Runtime Dependencies**: Pure ES Modules + HTML5 Canvas (`docs/js/rd-engine.js`) and pure Python standard library reference (`python/src/morpho_bloom/gray_scott.py`).
- **Automated CI Proofs**:
  1. Python unit proofs (`python/tests/test_gray_scott.py`): fixed-point exactness (`< 1e-15`), periodic 9-point Laplacian zero-sum mass conservation (`< 1e-12`), analytic Turing instability criterion, saddle-node fold classification, and bounded morphogenesis evolution.
  2. Node.js engine tests (`tests/gray_scott.test.mjs`) directly importing `docs/js/rd-engine.js`.
  3. Cross-language JS $\leftrightarrow$ Python 40-step 2D PDE + Pearson Atlas + Turing dispersion parity (`scripts/verify_parity.py`, `< 1e-12` across 1,414 values).

## Run Tests Locally

```bash
PYTHONPATH=python/src python -m unittest discover -s python/tests -v
node --test tests/gray_scott.test.mjs
python scripts/verify_parity.py
```

## License

MIT — see [LICENSE](LICENSE).
