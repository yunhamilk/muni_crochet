# Crochet Designer

A web app that helps crocheters design their own amigurumi-style pieces.

## The 5 stages
1. **Scan**: upload or photograph a line drawing of the idea (file upload first, camera later)
2. **3D model**: convert the drawing into a 3D mesh (approach being researched: single-image-to-3D, likely sketch → shaded image → 3D via a hosted API)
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
