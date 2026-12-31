# Checking a spatial sampling grid against a moving load

## Question

A static step analysis can move a vehicle over the beam many times without ever placing it at the governing position. The [CSI analysis reference](https://docs.csiamerica.com/manuals/sap2000/CSiRefer.pdf) describes influence-based vehicle placement, and the [step-by-step procedure](https://docs.csiamerica.com/manuals/etabs/Analysis%20Reference.pdf) retains corresponding responses. Those methods address broader structural models. This tool isolates spatial sampling in one elementary model and finds both an adversarial grid origin and every qualifying origin. There is no comparison against commercial solver output. Classroom and software QA use are hypotheses. No field measurements or user study were made.

## Model and derivation

Consider a simply supported, massless beam of length L with positive downward point forces P. Distances below are in µm unless stated. Each axle position is t + d where t is the first axle coordinate and d is its nonnegative offset. Ignore forces outside [0,L]. A load exactly over a support contributes to its reaction but produces no bending moment. The diagram plots positive sagging downward. It omits off-span axles and scales arrow lengths for visibility.

At any translation, bending moment is linear between loads and zero at the supports. Its maximum is attained under some active axle whenever any load is present. For an axle section y and a load at z the moment contribution in kN·m is

    P × min(y,z) × (L − max(y,z)) / (L × 1000000).

Split travel at −d and L−d for every axle. On each closed interval, axle order is fixed and support events agree in moment on both sides. For each active axle section the summed numerator is a concave quadratic −a t² + b t + c. Evaluate its clamped vertex b/(2a) for the continuous peak. For a grid origin p and spacing H, choose the nearest integer j to (b/(2a)−p)/H, clamped to the allowed range for t=p+jH. Ties can have several valid witnesses. The implementation chooses the first maximizing interval and axle, with an upward tie when rounding the grid index.

For integer origins the numerator is integral. A sampled peak reaches numerator q when at least one active quadratic has

    (2a t − b)² ≤ b² + 4a(c − q).

Use the integer square root and signed ceiling and floor division. Intersect with the travel interval, then reduce modulo H. Split wrapping ranges and merge overlapping or adjacent integer ranges. An interval containing H consecutive translations covers every origin. For a fractional target of the continuous peak, round the threshold numerator **up** before testing.

The largest q covering every origin equals the smallest sampled peak. Binary search from zero to the chosen score plus one, which cannot cover all origins. The first gap at q+1 gives the smallest worst origin. Recalculate the actual grid and check equality. Exact comparisons, floor correction and fraction reduction use BigInt. A floating square-root seed is corrected in both directions with integer tests. Only the diagram, preview curve and decimal displays are approximate.

For a fixed beam section, each unit influence line has slope magnitude at most one even when extended by zero off the span. Summing forces and taking maxima over sections and integer sample indices preserves a Lipschitz bound of ΣP per metre. Nearest grid origin distance on the periodic axis is at most half a micrometre. Thus the true minimum over continuous origins lies between the reported grid minimum minus **0.0000005 × ΣP** kN·m and the reported grid minimum. This concerns the origin search only. The primary continuous peak has no sampling error.

There are O(n²) quadratics for n axles. Direct coefficient construction takes O(n³) arithmetic operations. Each coverage pass sorts O(n²) ranges. For a numerator upper bound U, search takes O(n² log(n+1) log(U+1)) operations after construction with O(n²) storage. Integer bit costs depend on input sizes. The CLI and web interface use the same solver. Verification re-solves and separately replays equilibrium. The independent oracles below address shared implementation errors.

## Case study

The 16 m case uses numerical inputs from [Structural Analysis, example 9.14 and figure 9.23](https://eng.libretexts.org/Bookshelves/Civil_Engineering/Structural_Analysis_(Udoeyo)/01%3A_Chapters/1.09%3A_Influence_Lines_for_Statically_Determinate_Structures). Forces are 20, 50 and 90 kN at offsets 0, 3 and 8 m. The governing section is under the third axle at 9.28125 m. The right reaction is 67.1875 kN. Multiplying by the right arm 6.71875 m gives 451.416015625 kN·m. The printed answer 451.58 follows from 67.2 × 6.72 after intermediate rounding. The solver preserves the original integers. Continuous-origin uncertainty for the worst grid is at most 0.00008 kN·m.

At a 4 m step, zero origin misses 3.63656% of the continuous peak and the worst misses 7.87049%. To capture at least 99%, the inclusive origin interval is 609375–1953125 µm. The 4 m step intentionally makes sampling effects visible.

## Validation and negative controls

- 13 Node tests exercise the textbook reaction, analytic one-axle cases, negative travel, half-micrometre extrema, no qualifying origin, support-only samples, malformed files, CLI round trips and damaged results.
- Python seed 590031. Independent equilibrium at three positions reconstructs each quadratic using rational arithmetic. All integer translations are scanned on small examples. All 490 inputs, 2,290,000 origins and 240 reflection pairs agreed. The verifier rejected 12 altered values across the three witnesses.
- A separate direct influence-line sweep with seed 590042 covered 120 trains and 444,000 origins at seven targets. All 3,108,000 membership decisions and smallest worst origins matched.
- Benchmarks independently rescore the three reported placements and directly enumerate both reported sampling grids. Small-domain exhaustiveness does not imply field validation.

## Same-input benchmark

Linux x86-64, AMD EPYC 9V74, Node 24.22.3, single JS thread. The [measurements](evidence/benchmark.json) use seed 0xa59e2026. 360 synthetic jobs have 1–12 axles and spans of 6–60 m. There are 60 cases each for steps of 50, 100, 250, 500, 1000 mm and a deliberately coarse band from 1001 mm to half the span. Both methods see the same loads and step. One timed call per job after 12 warm-up cases, alternating order within bands. Validation is outside timing. The baseline scans four origins separated by H/4, using support reaction and shear sign to locate the maximum for each translation. It visits 439,928 positions. All runs fit a 3 s per job and 384 MiB process budget.

| Underestimate relative to continuous peak | Median | 95th percentile | Maximum |
|---|---:|---:|---:|
| Zero origin | 0.00275% | 2.29307% | 16.42733% |
| Best of four origins, equivalent to H/4 spacing | 0.00021% | 0.18162% | 1.16189% |
| Worst over every integer origin at H | 0.02051% | 8.49190% | 24.15763% |

The largest observed loss among four origins underestimated the true lattice worst in 359 jobs. Median difference was only 0.00282 percentage points. The maximum was 7.09323 points for a deliberately coarse step of 19931 mm on a 45683 mm span (case 179). For the 300 cases with steps up to 1 m, the largest difference was 0.83319 points or less. These are generated counterexamples and do not estimate how often real analyses fail.

The solver median was **0.215 ms** against **0.048 ms** for four direct scans. Direct stepping usually won on this sample. Three additional 24-axle stress jobs took 5.32, 16.62 and 2.73 ms against 180.70, 0.017 and 0.013 ms. The 1 mm step shows the benefit of avoiding enumeration. Coarse steps can make direct scans much cheaper. Peak RSS was 49,880 KiB. Replay any index 0–362 with the README commands. Timing and RSS vary between machines.

## Browser, reproducibility and rights

The seven-file static distribution runs at /axlephase/ with no network dependency. Browser checks use Chromium at 1366, 390, 320 and 768 pixels. They exercise keyboard input, both languages, selecting positions, one-point capture, invalid import and restore, CSV parity with Node, JSON round trips, refresh, a 24-axle case and same-site resources. Twelve axe checks cover WCAG 2.0/2.1 A and AA tags. Where axe could not determine editor contrast, the test checks opaque foreground and background colours and hit-tests nine points. No physical phone, screen reader or other engine has been tested.

Use the README checks with the versions in runtime.lock. For optional browser tests install Chromium as chromium on PATH and run the following from the source folder.

```sh
python3 -m venv ../qa-env
../qa-env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts --no-fund --no-audit
../qa-env/bin/python -B browser.py ../shots --axe qa/node_modules/axe-core/axe.min.js
```

Extract AxlePhase.zip into a clean directory, enter axlephase and repeat the checks with fresh output paths. Compare the CLI, reference and sweep results with evidence/. For the benchmark compare rows after excluding ms and baselineMs. The release script uses fixed timestamps and emits both archives with SHA-256 checksums. Serve the extracted site via an HTTP static server for ES modules.

Original code and drawings are MIT licensed. Only numerical exercise facts are used. No textbook figures or external fonts are distributed. The other examples are synthetic. QA dependencies stay outside both archives. Playwright uses Apache-2.0, greenlet MIT and PSF terms, pyee MIT, typing_extensions PSF-2.0 and axe-core MPL-2.0. Versions and integrity data are in requirements.txt, qa/wheels.sha256 and qa/package-lock.json.
