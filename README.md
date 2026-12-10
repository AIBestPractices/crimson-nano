# Crimson Nano

**A tiny chip that makes artificial blood.**

Crimson Nano is an interactive, educational simulation of a chip whose nanoscale, donut-shaped molds cast artificial red blood cells, and whose on-chip sensors then measure every cell before a batch is approved. It follows one connected story in five steps: design the mold, fabricate it with simulated electron-beam lithography (NanoPrint), sense every cell with an impedance sensor (NanoSense), identify each cell with a simple classifier, and learn the science behind each step. Decisions made early ripple forward: molds packed too close fuse, tiny dimples close, under-exposed molds never open, and the sensor and classifier have to catch every faulty cell.

The idea builds on real research. In 2012, researchers at the University of North Carolina at Chapel Hill used lithography-made molds (the PRINT method) to cast soft, hemoglobin-loaded particles shaped like red blood cells. Crimson Nano shrinks that idea to the nanoscale. **All data on this site is simulated.** It does not predict real devices and it is not a medical tool.

**Live site:** https://aibestpractices.github.io/crimson-nano/ (tests: https://aibestpractices.github.io/crimson-nano/tests.html)

## How to run it

Double-click `index.html`. It works fully offline, with no install, no build step and no internet connection.

To run the tests, open `tests.html` in a browser, or run `node tests/tests.js` (Node 18 or later).

## Things to try in a demo

1. **3D energy (step 2):** drag to rotate the electron-energy landscape. Red peaks that rise above the glass plane open into molds.
2. **Fuse the cells, then Identify:** in step 2 press *Fuse the cells*. Neighbouring molds merge, 16 cells come out fused, and in step 4 the batch is rejected.
3. **Close the dimples:** the tiny centre holes fill in with stray electrons and every cell comes out flat. Only the inside signal gives them away.
4. **Under-expose:** at dose 0.70 the corner molds never open, because the edge of the grid gets the least back-scattered energy.
5. **3D cells (step 2):** see the cast cells lying on the chip: red for good, amber for misshapen, dark for fused, gaps where molds never opened.
6. **Live sensor (step 3):** watch the cells your chip made flow past the gold electrodes and get labelled.

## File structure

```
index.html           the whole site (hero + five steps)
tests.html           runs the tests in the browser
.nojekyll            tells GitHub Pages to serve files as-is
css/styles.css
js/config.js         all constants, with units
js/state.js          shared state and "out of date" logic
js/geometry.js       mold layout, metrics, warnings, rasterisation
js/lithography.js    exposure (double-Gaussian blur) and development
js/defects.js        what each mold cast: one record per cell
js/sensors.js        impedance features, training examples, pulse trace
js/classifier.js     k-nearest neighbours, evaluation, batch approval
js/charts.js         2D canvas charts and a zoom/pan viewer
js/three.js          tiny 3D renderer (no libraries) and all 3D scenes
js/ui-*.js           one file per step, plus visual effects
js/main.js           navigation, compute pipeline, progress bar, summary
tests/tests.js       16 tests; run in the browser or in Node
```

Plain HTML, CSS and JavaScript with no frameworks, libraries, external fonts or network requests. All paths are relative, so the site works from disk and from a GitHub Pages sub-path.

## The model in brief

- **Layout:** an N x N grid of rings (outer radius R = diameter / 2, inner radius r = R x hole %), pitch = diameter + spacing, with a 600 nm margin.
- **Exposure:** the layout is rasterised (pixel at least 10 nm, grid capped near 2.5 million pixels) and blurred by a double Gaussian point-spread function: energy = (blur(mask, alpha) + eta x blur(mask, beta)) / (1 + eta), with **alpha = 20 nm** (forward scattering), **beta = 1000 nm** (back scattering) and **eta = 0.6**. A large pad receives 1.0 at nominal dose.
- **Development:** positive resist; a pixel opens where dose x energy >= **0.5**.
- **Defects:** connected open regions are labelled. Each mold is *missing* (never opened), *fused* (shares a region), *misshapen* (area off by more than 20 % or dimple closed) or *good*.
- **Sensing:** four features per cell relative to a perfect cell: size signal, length, inside signal and double peak, with seeded Gaussian noise (sigma 0.06; 0.18 for the double peak).
- **Classifier:** k-nearest neighbours (k = 5, distance-weighted) on standardised features, trained on 80 synthetic examples per class and checked on 40 fresh examples per class.
- **Approval:** predicted good cells / all molds >= 90 % **and** predicted fused / cells made <= 2 %.

## Honest limits

- The exposure model is a textbook double-Gaussian approximation with fixed constants; real resists, beams and substrates differ.
- It ignores gel chemistry, mold filling and release, development time, and sensor drift.
- Sensor signals and classifier training data are synthetic. The classifier is deliberately simple.
- Artificial red blood cells are not yet approved for patients. Nothing here is medical advice or a claim about a real device.

## Sources

- Chen K., Merkel T.J., DeSimone J.M. et al. (2012). Low modulus biomimetic microgel particles with high loading of hemoglobin. *Biomacromolecules*. https://pmc.ncbi.nlm.nih.gov/articles/PMC3438367
- Merkel T.J. et al. (2011). Using mechanobiological mimicry of red blood cells to extend circulation times of hydrogel microparticles. *PNAS*. https://pmc.ncbi.nlm.nih.gov/articles/PMC3021010
- University of Illinois (2016). Nano blood cells could offer convenient, portable alternative to transfusion (ErythroMer). https://grainger.illinois.edu/news/stories/29196
- Penn State (2025). $2.7M NIH grant to fund next generation of synthetic blood. https://news.engr.psu.edu/2025/pan-dipanjan-synthetic-blood-nih-grant.aspx

---

Designed by Ashley Siddiqui
