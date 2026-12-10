/* Crimson Nano - all constants, with units.
   Every length is in nanometres (nm) unless the name says otherwise. */
(function () {
  var NF = window.NF = window.NF || {};

  NF.config = {
    /* Design parameters (module 1). def = default value. */
    params: {
      diameter: { label: 'Cell diameter', min: 200, max: 3000, step: 10, def: 1000, unit: 'nm',
        help: 'Outer diameter of each donut-shaped mold.' },
      hole: { label: 'Centre dimple', min: 0, max: 60, step: 5, def: 40, unit: '%',
        help: 'Diameter of the centre hole as a percentage of the cell diameter.' },
      spacing: { label: 'Space between molds', min: 50, max: 1000, step: 10, def: 300, unit: 'nm',
        help: 'Edge-to-edge gap between neighbouring molds.' },
      perRow: { label: 'Molds per row', min: 3, max: 10, step: 1, def: 6, unit: '',
        help: 'The grid is N x N molds.' }
    },
    paramOrder: ['diameter', 'hole', 'spacing', 'perRow'],

    marginNm: 600,            // empty border around the grid of molds (nm)
    rbcDiameterNm: 7800,      // a typical human red blood cell (nm)

    /* Electron-beam exposure model (module 2). */
    litho: {
      alpha: 20,              // forward-scattering range (nm)
      beta: 1000,             // back-scattering range (nm)
      eta: 0.6,               // back-scattered / forward-scattered energy ratio
      threshold: 0.5,         // resist opens where dose x energy >= threshold
      maxPixels: 2.5e6,       // cap on simulation grid size (pixels)
      minPixelNm: 10,         // smallest simulation pixel (nm)
      backDownsample: 10,     // back-scatter blur runs on a grid 10x coarser
      kernelSigmas: 3         // Gaussian kernels are cut at 3 sigma
    },
    dose: { min: 0.5, max: 2.0, step: 0.05, def: 1.0 },

    /* Defect classification (module 2). */
    defects: {
      areaTolerance: 0.20,    // > 20 % area error => misshapen
      dimpleMinPixels: 1.5,   // a dimple counts as designed only if r >= 1.5 pixels
      degradedYield: 0.70     // yield >= 70 % => degraded, else failed
    },

    /* "Hard to fabricate" warnings (module 1). */
    warnings: { minSpacing: 120, minHole: 60, minRing: 80, maxDiameter: 2000 },

    /* Impedance sensor model (module 3). Features are relative: 1.0 = as designed. */
    sensors: {
      noise: 0.06,            // Gaussian noise on size, length and inside signal
      doubleNoise: 0.18,      // Gaussian noise on the double-peak feature
      closedInside: 1.35,     // inside signal of a cell whose dimple closed
      seed: 20120611,         // fixed seed: every run is repeatable
      traceCells: 14          // cells shown in the signal trace
    },

    /* k-nearest-neighbour classifier (module 4). */
    classifier: {
      k: 5,
      trainPerClass: 80,
      testPerClass: 40,
      trainSeed: 7,
      testSeed: 99,
      minGoodFraction: 0.90,  // predicted good / all molds must be >= 90 %
      maxFusedFraction: 0.02  // predicted fused / cells made must be <= 2 %
    },

    classes: ['good', 'misshapen', 'fused'],
    classLabels: { good: 'Good', misshapen: 'Misshapen', fused: 'Fused', missing: 'Never opened' },
    featureNames: ['Size signal', 'Length', 'Inside signal', 'Double peak'],

    colors: {
      bg: '#FFF6F5', ink: '#26121A', muted: '#5A4A50', line: '#F0D9DB',
      primary: '#9B1023', crimson: '#D81E37', deep: '#6E0614',
      good: '#1F7A5A', warn: '#B7791F', bad: '#C62D3A', gold: '#DEB646',
      /* colours of the cells themselves (3D views, scatter plot) */
      cellGood: '#D21F3C', cellMisshapen: '#D08A22', cellFused: '#4A1019', cellFaulty: '#9A9094'
    }
  };
})();
