# Exploration: AI sketch → 3D mesh → pattern (`explore/vlm`)

Tested 2026-11-26 with the free Hugging Face Space `VAST-AI/TripoSG-scribble`.

## What's built

The whole flow runs in the app: **Scan → 3D Model → Review → Pattern**.

1. **3D Model**: sends the cleaned-up drawing (resized to 512×512) with a short description
   ("a round plush bear"), a "follow my drawing" slider (scribble confidence, default 0.4) and a seed
   to the Space through `@gradio/client`, straight from the browser. Shows queue/progress, a timer,
   Cancel, and plain-English errors. There's an optional Hugging Face token box (see limits below),
   a **load a .glb file** fallback, and **Save .glb**.
2. **Review**: which way is up (±X/±Y/±Z), small tilts, finished height in cm, stitch size
   (default sc 0.5 cm wide × 0.45 cm tall), and "tidy counts to multiples of 6".
3. **Pattern**: the model is cut into pieces and rounds automatically, with warnings.

![The app with a generated bear](explore-vlm/app-3d-model.png)

Code: `src/lib/tripoSpace.ts` (Space calls), `src/lib/meshPrep.ts` (merge the .glb, stand it up, size it),
`src/lib/crossSection.ts` (outlines at each height), `src/lib/pieces.ts` (pieces and rounds).
The stage UIs are `src/stages/ModelStage.tsx` and `src/stages/ReviewStage.tsx`.

## Real generation results

| Sketch | Prompt | Time (Space) | + download | Triangles | Closed surface? |
|---|---|---|---|---|---|
| ![](explore-vlm/sketch-bear-head.png) bear head | "a round plush bear head", seed 0 | **9 s** | 5 s (8.7 MB) | 485k | yes* |
| same | *(empty: the Space guessed "solid circle…")*, conf 0.6, seed 42 | 16 s | 11 s (4.5 MB) | 249k | yes* |
| ![](explore-vlm/sketch-standing-bear.png) standing bear | "a cute plush teddy bear standing" | **10 s** | 2 s (4.3 MB) | 237k | yes |

\* 2 edges were shared by 4 triangles. After joining duplicate points the mesh is fully closed.

- **Does it follow the sketch?** Yes, closely. The outline from the front matches the drawing: the head
  is round, the ears sit where they were drawn, and the legs are where they were drawn. It also *invents*
  the parts a front drawing can't show: depth, a snout bump, and **arms the standing-bear sketch didn't
  have**. Output always comes out Y-up, facing +Z, and scaled to about −1…1, so the "up" control was never
  needed for these tests. It's still there for files from elsewhere.
- **Mesh quality**: one connected, watertight surface every time, smooth, with no noise or holes. It's very
  dense (240k–485k triangles, 4–9 MB). Our slicing still handles that in about 0.1 s.
- **Queue**: no waiting at all (position 0, the Space's own estimate is ~10 s).
- **Free-tier limit, the big finding**: after **3 generations** from this computer without logging in, the
  4th failed immediately with *"You have exceeded your ZeroGPU runs limit. Authenticate with a Hugging Face
  token for more quota."* The app shows this as a readable message. A free Hugging Face account token
  (pasted into the optional box, kept only in this browser) should raise the limit, but this **wasn't
  tested** (no account was used). Expect to wait a day, or until the limit resets, otherwise.
- The browser path was checked up to the Space accepting the job. It answered with the quota error above,
  and the GLB download URL sends the right CORS headers. A full in-browser success wasn't seen because the
  quota had already run out from the Node tests. The same GLBs, loaded through the app's .glb fallback,
  went all the way to a pattern.

## How sensible are the stitch counts?

At 10 cm tall, the standing bear gives (tidy on):

```
Main body: 6, 12, 18, 18, 24, 24, 24, 30 ×5, 24, 18, 18, 18, 24 ×8, 12, 6   (26 rounds: belly, neck, head)
Lower part (make 2; leave open, sew on): 6, 12, 12                        (legs)
```

The 12 cm bear head gives a classic ball (6, 12, 18, 24 … 66 … 54, 30, 18, 12, 6), plus two ears worked
from the tip down (6, 12, 12, 18, 18). It also splits off a third small "upper part" (6, 12, 18): a
bump on the AI's head that wasn't in the drawing. Apart from that, it reads like a real amigurumi pattern. The method:

- Rounds are spaced one row apart **along the surface**, not straight up. Without this, flat tops and
  bottoms jumped 6 → 24 → 48 in two rounds, which you can't crochet. A test checks that a 36-stitch ball
  comes out as 6, 12, 18 … 36 … 12, 6.
- Where an outline splits or joins (legs, ears), the model is **split into separate pieces**. Matching
  left/right pieces become "make 2", and parts that hang down are worked from the tip. Bumps under 2 rounds
  are dropped, with a warning.
- **Tidy** snaps counts to multiples of 6 and ignores small wobbles, so you get "(sc 4, inc) x6"
  instead of "sc 23, inc".

Weak spots:
- **Arms that hang beside the body** are only separate for a round or two at their tips, so they get
  dropped as "tiny bumps". The arm is really part of the body's outline higher up. This needs a smarter
  split (e.g. cutting along concave creases rather than horizontal slices).
- Legs come out short (3 rounds at 10 cm) because only the part *below* where they join the body counts
  as leg.
- The very top of a head with ears closes quickly (54 → 30 → 18), because between the ears the head is
  fairly flat.
- Small pieces lose detail when tidying to multiples of 6. Turn tidy off for those.
- Face details (snout, eyes) are ignored. That's correct for the shape, but the pattern says nothing
  about embroidery or safety eyes.

## Main risks

1. **Free quota**: ~3 runs/day anonymously. A free HF token probably helps, but this is a shared demo GPU.
   The Space can be paused, changed or removed by its owner at any time. **Not OK for a public app.**
2. **The AI adds things** (arms, depth, snout) and may not match what the user imagined from the side.
   The user can only re-roll (seed) or reword. There's no way to edit the shape.
3. **Single-surface output**: the AI never gives separate parts. Turning one blob into crochetable pieces
   depends on our split heuristics, which work for legs and ears and are weak for arms and tails.
4. Downloads are 4–9 MB per model.

## Next steps

- Test with a free HF token to measure the real logged-in limit.
- Try more sketches (animal with tail, ghost, mushroom) and side-view drawings.
- Better part splitting (arms), maybe by letting the user click a part on the model to make it its own piece.
- Decimate the mesh before display/download (240k triangles is far more than needed).
- Combine with `explore/primitives`: let the AI propose the shape, then fit spheres/cylinders to it so
  each piece gets exact, editable stitch math.
- PatternStage always prints "Stuff firmly, then fasten off." This is wrong for pieces whose note says to
  leave the last round open.

## Cleanup for whiskers and other thin lines (2026-11-27)
Thin, pixelly lines in a drawing (whiskers especially) make TripoSG leave spikes and dozens of tiny floating bits. A real bunny sketch gave 44 floaters. Two fixes:
- **Before generating** (Scan step, "Remove loose lines" slider, off by default): erases strokes with a free end (whiskers, fur flicks, stray marks) up to the chosen length. Closed outlines are never erased, however thin. Filled blobs like eyes are kept. Lines to be erased show in red. Code: `src/lib/looseLines.ts`; about 50 ms on a 1024 px drawing.
  - Small open strokes inside the face, like a "w" mouth, also count as loose lines and get erased at higher settings. That's usually fine for the 3D shape, since faces get embroidered anyway.
- **After generating** (automatic): loose pieces smaller than 2% of the main shape are removed before the model is shown (`removeFloaters` in `src/lib/meshPrep.ts`). A checkbox on the 3D Model page brings them back.

## Splitting the model into parts with AI (tested 2026-11-29)
Goal: split the one-piece AI model into crochet pieces (head, body, ears, arms) instead of relying on horizontal slices.
- **Meta's SAM 3D can't do this.** It goes the other way: photo → 3D model. It doesn't split an existing model.
- **Tencent P3-SAM** (in the `tencent/Hunyuan3D-Part` Space) is the right kind of tool: you give it a mesh and it splits it into parts automatically. **The free Space is broken.** Its own example model fails within ~8 s with an empty error. A "not working" thread has been open since 2026-01, and the Space hasn't changed since 2025-09. Our bunny (simplified from 343k to 20k triangles) failed the same way. Through `@gradio/client` the call just hung for 45 min with no queue updates, so call the plain HTTP API (`/gradio_api/upload` → `/call/segment`) instead. It at least fails fast.
- Other free Spaces checked: HoloPart (running, but it needs a mesh that's **already** split), OmniPart, PartCrafter and PartPacker (paused or crashing). Hunyuan3D-PartSegmentation copies fail to build. None of these run on an 8 GB Mac (they need an NVIDIA GPU).
- **Concern even if it worked:** these models learned "parts" from game and CAD assets (car doors, sword hilts). On a smooth plush blob it's unclear whether it would cut where a crocheter would: a snout, the cheeks, the muzzle?
- **Simplify before uploading:** `meshoptimizer` (already installed) takes the bunny from 343k to 20k triangles with no visible change (error 0.06%), so the file drops from 6 MB to under 1 MB.

## Shaping pieces one at a time, and the flat chart (2026-12-02)
Tested on four models: the ball bear and blob bear (test shapes), and the AI standing bear and bunny.
- **Reshaping a piece** (`src/lib/pose.ts`, Review step): select a piece (or the body) to change its size, length (more rounds) or width (more stitches per round), or to turn or move it. Pieces sewn onto it go along with it. Only the size changes the pattern; turning and moving change where it's sewn on. The pattern updates live: e.g. standing-bear head at 130% size and 120% width goes from 14 rounds / 30 stitches to 20 rounds / 42 stitches.
- **Flat chart** (`src/lib/chart.ts`, Pattern step, "Show the flat chart"): each piece is cut open along one seam at the back, where rounds start, and unrolled. One row per round, as wide as that round's ring. Symbols: × sc, V inc, Λ dec.
- **Where incs and decs go:** for each stitch we measure how much of the next ring sits above it. Incs go where there's extra room, decs where there's too little. A round is only "shaped" if that moves at least one inc or dec from the classic even spread. Otherwise it's written the classic way, so a plain ball is word for word the standard pattern (tested).
- **What we learned:**
  - A snout on a head barely changes the rounds: about 1 extra stitch per round at the front. A big snout pinches off into its own ring, which is a separate piece, as most amigurumi designers make it. Shaping inside a piece matters for broad lopsidedness, like a belly bulging at the front.
  - Rounds that grow on one side and shrink on the other ("inc here, dec there") were tried and removed. On the AI bodies they fired in most rounds and were really fitting surface lumps. Worth revisiting once the body split is cleaner.
- **Weak spots:**
  - The chart is only as good as the split. When arms or the neck stay on the body, the body's rings jump onto them, and you get rounds like "sc 16, inc x6, sc 2" and a ragged outline. Cutting the arms off (click them) fixes it.
  - Automatic split: on the ball bear it misses one leg and cuts a lump off the back ("Tail"). On the standing bear the head reaches down into the shoulders.
  - "Smaller" on that head jumps all the way to a thin cap on top, and then the names get re-guessed (the ears get called "Arm").
  - "Make 2" pieces use the first one's chart; the mirror twin's shaping should be flipped left to right.
