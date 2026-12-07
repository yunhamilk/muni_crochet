# Muni Crochet (crochet designer)

A web app that helps crocheters design their own amigurumi-style pieces.

## The 5 stages
1. **Scan**: upload or photograph a line drawing of the idea (file upload first, camera later)
2. **3D model**: convert the drawing into a 3D mesh (see docs/sketch-to-3d-research.md)
3. **Model review**: user rotates and adjusts the model to match their vision
4. **Pattern**: slice the mesh into horizontal rounds; stitch count per round comes from circumference ÷ stitch width; output increases/decreases in standard notation (sc, inc, dec, "Rnd 3: (sc, inc) x6 (18)")
5. **Follow Along**: highlight the current round on the 3D model and show how each stitch is made

## Tech
- Vite + React + TypeScript
- three.js via @react-three/fiber and @react-three/drei
- Vitest for tests (`npm test`)
- Runs locally with `npm run dev` → http://localhost:5173

## Layout
- `src/stages/`: one component per stage's UI
- `src/lib/`: pure logic (geometry, stitch math) with no React, so it can be unit-tested

## Conventions
- Keep pattern math in `src/lib/` with tests that check against known real patterns (e.g. a standard 6-sc magic-ring sphere).
- The owner is new to coding: explain changes plainly and commit after each working feature.

## Status (2026-11-26): exploring 3 approaches for stages 1–3, each on its own branch
1. `explore/vlm`: AI sketch → 3D mesh (TripoSG-scribble via the free Hugging Face Space)
2. `explore/cadquery`: sketch → CadQuery code (parametric CAD), run locally → mesh
3. `explore/primitives`: user builds the model from spheres/cylinders/cones in the app; exact per-piece stitch math
Findings for each go in `docs/explore-<name>.md`. Budget is $0, and the dev Mac is an M3 with 8 GB RAM (no local GPU models).
