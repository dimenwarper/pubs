/* Generated from blog/hero_text.md by scripts/build_hero_text.py. Edit the markdown, not this file. */
window.PLATO_HERO_TEXT = {
 "acts": [
  {
   "kicker": "1 · Model representation space",
   "label": "Waypoints",
   "title": "Models are waypoints in a representation space"
  },
  {
   "kicker": "2 · Paths",
   "label": "Paths",
   "title": "Plato's key connects the models"
  },
  {
   "kicker": "3 · Holonomy",
   "label": "Holonomy",
   "title": "Holonomy of Plato's key loops"
  },
  {
   "kicker": "4 · Curvature Spectrum Through a Holonomy Laplacian",
   "label": "Laplacian",
   "title": "Aggregating curvature of all loops leads to a Laplacian..."
  },
  {
   "kicker": "5 · Decomposition through the Laplacian",
   "label": "Decomposition",
   "title": "...its spectrum is Plato's Decomposition"
  },
  {
   "kicker": "6 · Interpreting Platonic and Curved subspaces",
   "label": "Interpretation",
   "title": "\"Shared\" representations live in V<sub>Platonic</sub>"
  },
  {
   "kicker": "7 · Decomposing the Curved subspace",
   "label": "Curved subspace",
   "title": "Decomposing the variance of V<sub>curved</sub>"
  }
 ],
 "captions": [
  [
   0.0,
   "Each LLM is a <b>waypoint</b> in a representation space with mixed commonalities."
  ],
  [
   5.0,
   "Models read the <b>same prompts</b>, but represent them differently."
  ],
  [
   11.0,
   "<b>Plato's key</b> translates between two models. <i>R</i><sub>AB</sub> translates A's activations onto B's."
  ],
  [
   16.6,
   "We can follow chained transforms along any path in the map."
  ],
  [
   21.0,
   "Loops tell us how transforms distort the representations when they come back."
  ],
  [
   25.6,
   "If the space is curved, the round trip <i>H</i><sub>γ</sub> is not the identity. The distortion is the loop's <b>holonomy</b>."
  ],
  [
   31.6,
   "Some directions come back <span class=\"c\">untouched</span> (Platonic!); but the rest are <span class=\"o\">twisted</span> (Curved!)."
  ],
  [
   35.0,
   "We can aggregate the twists from all loops across all directions to get a summary of the space's geometry."
  ],
  [
   38.6,
   "Anchored on A and weighted, they add up to the <b>holonomy Laplacian</b>."
  ],
  [
   48.0,
   "The Laplacian's eigenvectors can split the space into: flat (near zero eigenvalues) <span class=\"c\">V<sub>Platonic</sub></span> and curved (the rest) <span class=\"o\">V<sub>curved</sub></span>."
  ],
  [
   53.6,
   "Curvature is a spectrum, but we can still take a threshold of flat directions (say ≤ 0.1)."
  ],
  [
   59.0,
   "Stream tokens into <span class=\"c\">V<sub>Platonic</sub></span> and all models agree up to a scaled rotation. This flat core is a <b>shared representation</b>."
  ],
  [
   65.0,
   "Along <span class=\"o\">V<sub>curved</sub></span> the representations are not orthogonal-like and twist from model to model."
  ],
  [
   71.0,
   "Can we further decompose <span class=\"o\">V<sub>curved</sub></span>? We can explain its variance through increasingly complex transforms."
  ],
  [
   75.8,
   "For example through general linear maps, not just rotations/orthogonal..."
  ],
  [
   79.2,
   "...or allowing non-linear transforms."
  ],
  [
   82.4,
   "Whatever is left is model-specific."
  ],
  [
   85.6,
   "This is a useful tool to measure how models distort shared representation spaces across datasets and in post-training."
  ]
 ],
 "formulas": [
  [
   0.0,
   "\\hat Z_A,\\ \\hat Z_B,\\ \\hat Z_C,\\ \\dots\\ \\in \\mathbb{R}^{k \\times n}",
   "Ẑ_A, Ẑ_B, Ẑ_C, … ∈ ℝ^k × n"
  ],
  [
   11.0,
   "R_{AB} = \\arg\\min_{R \\in O(k)} \\lVert R\\,\\hat Z_A - \\hat Z_B \\rVert_F",
   "R_AB = argmin_R ∈ O(k) ‖ R Ẑ_A - Ẑ_B ‖_F"
  ],
  [
   15.6,
   "\\hat Z_A \\xrightarrow{\\ R_{AB}\\ } \\hat Z_B \\xrightarrow{\\ R_{BC}\\ } \\hat Z_C",
   "Ẑ_A → Ẑ_B → Ẑ_C"
  ],
  [
   21.0,
   "\\gamma = A \\to B \\to C \\to A",
   "γ = A → B → C → A"
  ],
  [
   22.6,
   "R_{AB}",
   "R_AB"
  ],
  [
   25.6,
   "R_{BC}\\,R_{AB}",
   "R_BC R_AB"
  ],
  [
   28.6,
   "H_\\gamma = R_{CA}\\,R_{BC}\\,R_{AB}",
   "H_γ = R_CA R_BC R_AB"
  ],
  [
   31.3,
   "H_\\gamma = R_{CA}\\,R_{BC}\\,R_{AB} \\mathrel{\\char\"2260} I",
   "H_γ = R_CA R_BC R_AB ≠ I"
  ],
  [
   35.0,
   "(H_\\gamma - I)^{\\top}(H_\\gamma - I)",
   "(H_γ - I)ᵀ(H_γ - I)"
  ],
  [
   37.6,
   "L_{\\mathrm{hol}} = \\sum_\\gamma w_\\gamma\\,(H_\\gamma - I)^{\\top}(H_\\gamma - I)",
   "L_hol = Σ_γ w_γ (H_γ - I)ᵀ(H_γ - I)"
  ],
  [
   48.0,
   "L_{\\mathrm{hol}}\\, v_j = \\lambda_j\\, \\hat\\Sigma_A\\, v_j",
   "L_hol v_j = λ_j Σ̂_A v_j"
  ],
  [
   50.6,
   "\\mathbb{R}^k = {\\color{#38bdf8} V_{\\mathrm{Platonic}}} \\oplus {\\color{#fb923c} V_{\\mathrm{curved}}}",
   "ℝ^k = V_Platonic ⊕ V_curved"
  ],
  [
   53.6,
   "{\\color{#38bdf8} \\lambda_j \\le 0.1} \\;\\Rightarrow\\; v_j \\in {\\color{#38bdf8} V_{\\mathrm{Platonic}}}",
   "λ_j ≤ 0.1 ⇒ v_j ∈ V_Platonic"
  ],
  [
   59.0,
   "Q_d^{\\top} R_{mA}\\,\\hat z_{m,i} \\;\\approx\\; Q_d^{\\top}\\hat z_{A,i} \\quad \\text{for every model } m",
   "Q_dᵀ R_mA ẑ_m,i ≈ Q_dᵀẑ_A,i for every model m"
  ],
  [
   65.0,
   "R_{mA}\\,\\hat z_{m,i} \\mathrel{\\char\"2260} \\hat z_{A,i} \\ \\text{ on } {\\color{#fb923c} V_{\\mathrm{curved}}}",
   "R_mA ẑ_m,i ≠ ẑ_A,i on V_curved"
  ],
  [
   71.0,
   "\\min_{R \\in O(k)} \\lVert R\\,\\hat z_{B} - \\hat z_{A} \\rVert \\ \\text{ on } {\\color{#fb923c} V_{\\mathrm{curved}}}",
   "min_R ∈ O(k) ‖ R ẑ_B - ẑ_A ‖ on V_curved"
  ],
  [
   75.8,
   "\\text{Orthogonal} \\;\\longrightarrow\\; {\\color{#fbbf24} \\text{Linear}}",
   "Orthogonal → Linear"
  ],
  [
   79.2,
   "\\text{Linear} \\;\\longrightarrow\\; {\\color{#34d399} \\text{RBF kernel map}}",
   "Linear → RBF kernel map"
  ],
  [
   82.4,
   "\\text{what remains} \\;=\\; {\\color{#fb7185} \\text{model-specific}}",
   "what remains = model-specific"
  ]
 ],
 "labels": {
  "models": "Qwen2.5, SmolLM2, Granite-3.1, OLMo-2, R1-Distill",
  "prompts": "the same n prompts",
  "lines_up": "✓ lines up",
  "exact": "✓ exact",
  "no_close": "✗ doesn't close",
  "axis_home": "this axis comes home",
  "loops_summed": "{n} of {total} loops summed",
  "platonic_hint": "small λ: every loop leaves it alone",
  "curved_hint": "large λ: twisted by the loops",
  "spectrum_kicker": "MEASURED · FACTUAL RECALL",
  "spectrum_models": "Qwen2.5 · SmolLM2 · Granite-3.1,  k = 64",
  "spectrum_axis": "{k} eigen-directions of L_hol, sorted by λ",
  "spectrum_null": "shuffled-pairing null (median)",
  "spectrum_flat": "{flat} flat directions",
  "spectrum_var": "{pct}% of variance",
  "spectrum_nullcount": "null: {null}",
  "consensus_hint": "same prompt, same reading, in every model",
  "disagree_hint": "readings disagree",
  "endon_hint": "pointing straight at you",
  "ladder_kicker": "MEASURED · SWE-BENCH VERIFIED · FAULT LOCALIZATION",
  "ladder_title": "Most-curved band: how much of B maps onto A",
  "rung_rotation": "Rotation | orthogonal",
  "rung_stretch": "Stretch & shear | linear",
  "rung_bend": "Bend | nonlinear RBF",
  "rung_private": "Model-private | no map recovers it",
  "shared_total": "shared · {pct}%",
  "private_total": "model-specific · {pct}%",
  "compare_band": "band, same benchmark",
  "compare_rotation": "{pct}% by rotation alone",
  "ladder_footnote": "All benchmarks: 51–86% private in the most-curved band",
  "note": "Toy 3-D geometry · measured spectrum"
 },
 "aria": "An animation in seven acts. Five language models appear as waypoints in an unknown space, each holding the same prompts in its own coordinates. Pairwise rotations connect them. Carrying every direction around the loop A to B to C and back returns it rotated: the holonomy. Each loop's twist leaves a footprint, and the footprints of all loops add up to the holonomy Laplacian. Its eigenvectors split the space into a flat V Platonic axis and a twisted V curved plane, followed by the measured spectrum: 14 of 64 directions are flat. Along V Platonic every model gives the same reading for each prompt: a consensus. Along V curved the readings disagree, but a stretch-and-shear map and then a smooth bend line much of one model up with another; what no map recovers is model-private. Measured on SWE-bench, the most curved band splits into 36 percent stretch and shear, 13 percent bend and 51 percent model-private."
};
