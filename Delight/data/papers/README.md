# Thaw example / eval papers

The full data is in `catalog.json`: figure, model, parameters with verbatim quotes and pages, and spot checks I read off the figures myself. Every arXiv ID was checked against its abs page on 2026-12-02. Page numbers are 1-based PDF pages.

| # | arXiv | Paper | Target figure | Field | Diff. | PDF committed |
|---|-------|-------|---------------|-------|-------|---------------|
| 1 | 2609.21904 | Compartmental Epidemiological Models: Discussing Fundamental Elements via the SIR Model | Fig. 3, p.22: S/I/R curves vs days | epidemics | 1 | yes |
| 2 | cond-mat/0001432 | Statistical mechanics of money (Dragulescu & Yakovenko) | Fig. 1, p.2: money histogram becomes exponential | econophysics ABM | 2 | no (fetch at runtime) |
| 3 | 2102.02916 | Complexity reduction in the 3D Kuramoto model | Fig. 2, p.9: order parameter p vs K, Gaussian and Lorentzian | synchronization | 2 | yes |
| 4 | cond-mat/0111494 | Interacting Agents and Continuous Opinions Dynamics (Deffuant et al.) | Fig. 2, p.5: opinions split into 2 clusters, d=0.2 | opinion dynamics | 2 | no (fetch at runtime) |
| 5 | 2407.07919 | Describing chaotic systems | Fig. 5, p.7: Lyapunov exponent of the logistic map vs r (Fig. 6: bifurcation) | chaos | 1 | yes |
| 6 | 2511.08202 | Mean-Field Analytical Solution of the Mesa Boltzmann Wealth Model | Table 2, p.7 (has no figure) | econophysics ABM | 1 | yes |
| 7 | 2411.17925 | Stability and Synchronization of Kuramoto Oscillators | Fig. 4, p.16: r(t) for K=0.5..3 | synchronization | 3 | yes |

## Licenses (from each abs page's "view license" link)

- 2609.21904: CC BY 4.0
- cond-mat/0001432: arXiv assumed-1991-2003, not CC. Do not commit the PDF; fetch it from arXiv at runtime.
- 2102.02916: CC BY 4.0
- cond-mat/0111494: arXiv assumed-1991-2003, not CC. Do not commit the PDF; fetch it from arXiv at runtime.
- 2407.07919: CC BY 4.0
- 2511.08202: CC BY 4.0
- 2411.17925: CC BY 4.0

## Notes

- #1 is checked against my own RK solve: I peaks at 0.718 at t=8.07, and the paper says "approximately 72% ... on the eighth day".
- #6 has no figure. Its ground truth is tabulated (p_k, Gini, variance), which makes it a good numeric check but not a figure overlay.
- #7 is a deliberate hard/negative control. The frequency distribution and time step are not stated, so only qualitative checks are possible.
- Not covered (no suitable CC paper found in the time box): ecology (Lotka-Volterra), toy ML (momentum on quadratics), Lorenz, cellular automata, Schelling. Almost all classic papers in these areas carry the arXiv non-exclusive license.
